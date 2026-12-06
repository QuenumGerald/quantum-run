require("dotenv").config();
const express = require("express");
const path = require("path");
const fs = require("fs");
const {
  createHash,
  randomBytes,
  randomInt,
  randomUUID,
  timingSafeEqual,
} = require("crypto");
const { spawn } = require("child_process");
const { exercises, holes, harness, publicExercise } = require("./exercises");
const cloudStorage = require("./cloud-storage");
const useCloudStorage = Boolean(process.env.VERCEL || process.env.OPENRUN_STORAGE === "blob");
const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

const app = express();
const PORT = process.env.PORT || 3000;
const USERS_FILE =
  process.env.QUANTUM_USERS_FILE ||
  (process.env.VERCEL || process.env.TMPDIR
    ? "/tmp/quantum-run/users.json"
    : path.join(__dirname, "data", "users.json"));
const LEGACY_USERS_FILE = path.join(__dirname, "data_users.json");
const distPath = path.join(__dirname, "dist");
const GENERATED_FILE =
  process.env.QUANTUM_EXERCISES_FILE ||
  path.join(path.dirname(USERS_FILE), "data_exercises.json");
app.use(express.json({ limit: "1mb" }));
if (fs.existsSync(distPath)) app.use(express.static(distPath));

function loadUsers() {
  try {
    return JSON.parse(fs.readFileSync(USERS_FILE, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    if (process.env.QUANTUM_USERS_FILE || !fs.existsSync(LEGACY_USERS_FILE))
      return {};
    const users = JSON.parse(fs.readFileSync(LEGACY_USERS_FILE, "utf8"));
    for (const user of Object.values(users)) {
      if (typeof user.syncKey === "string") {
        user.syncHash = hashToken(user.syncKey);
        delete user.syncKey;
      }
    }
    return users;
  }
}
function saveUsers(users) {
  fs.mkdirSync(path.dirname(USERS_FILE), { recursive: true });
  const temporary = `${USERS_FILE}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporary, JSON.stringify(users, null, 2), {
      mode: 0o600,
    });
    fs.renameSync(temporary, USERS_FILE);
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}
async function updateUsers(mutate) {
  if (useCloudStorage) return cloudStorage.updateJson("openrun/users.json", mutate);
  const users = loadUsers();
  const result = mutate(users);
  if (result.write) saveUsers(result.document);
  return result.value;
}
function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}
function matches(user, token) {
  if (typeof token !== "string" || !token) return false;
  const storedHash =
    user.syncHash ||
    (typeof user.syncKey === "string" ? hashToken(user.syncKey) : "");
  const candidate = hashToken(token);
  return (
    storedHash.length === candidate.length &&
    timingSafeEqual(Buffer.from(storedHash), Buffer.from(candidate))
  );
}
function findUser(users, token) {
  return Object.values(users).find((user) => matches(user, token));
}
function safeUser(user, token) {
  return {
    username: user.username,
    syncKey: token,
    codeLabProgress: user.codeLabProgress || null,
  };
}
function mergeCodeLabProgress(previous, incoming) {
  if (!previous) return incoming;
  const previousDate = Date.parse(previous.updatedAt) || 0;
  const incomingDate = Date.parse(incoming.updatedAt) || 0;
  const latest = incomingDate >= previousDate ? incoming : previous;
  const items = new Map();
  for (const item of [
    ...(previous.exercises || []),
    ...(incoming.exercises || []),
  ]) {
    if (item && typeof item.id === "string") items.set(item.id, item);
  }
  const codes = { ...(previous.codes || {}) };
  const codeUpdatedAt = { ...(previous.codeUpdatedAt || {}) };
  for (const id of Object.keys(codes))
    if (!codeUpdatedAt[id]) codeUpdatedAt[id] = previous.updatedAt;
  for (const [id, value] of Object.entries(incoming.codes || {})) {
    const oldTime = Date.parse(codeUpdatedAt[id] || previous.updatedAt) || 0;
    const newTime =
      Date.parse(incoming.codeUpdatedAt?.[id] || incoming.updatedAt) || 0;
    if (!(id in codes) || newTime >= oldTime) {
      codes[id] = value;
      codeUpdatedAt[id] = incoming.codeUpdatedAt?.[id] || incoming.updatedAt;
    }
  }
  return {
    ...latest,
    exercises: [...items.values()],
    completed: [
      ...new Set([
        ...(previous.completed || []),
        ...(incoming.completed || []),
      ]),
    ],
    codes,
    codeUpdatedAt,
  };
}

// Les codes de synchronisation sont des secrets : un nom seul ne donne pas accès à un compte existant.
app.post("/api/auth/login", async (req, res) => {
  const identity = typeof req.body?.username === "string" ? req.body.username.trim() : "";
  if (!identity || identity.length > 200) return res.status(400).json({ error: "Saisis un nom ou un code de synchronisation valide." });
  const token = `QR-${randomBytes(24).toString("base64url")}`;
  const userId = randomUUID();
  try {
    const result = await updateUsers(users => {
      const found = findUser(users, identity);
      if (found) {
        const needsMigration = !found.syncHash;
        if (needsMigration) { found.syncHash = hashToken(identity); delete found.syncKey; }
        return { write: needsMigration, document: users, value: { status: 200, body: { success: true, user: safeUser(found, identity) } } };
      }
      if (identity.startsWith("QR-") || identity.includes("#")) return { write: false, value: { status: 401, body: { error: "Code de synchronisation incorrect." } } };
      if (identity.length > 40 || !/^[\p{L}\p{N} _.-]+$/u.test(identity)) return { write: false, value: { status: 400, body: { error: "Utilise un nom de 40 caractères maximum." } } };
      if (Object.values(users).some(user => user.username?.toLowerCase() === identity.toLowerCase())) return { write: false, value: { status: 409, body: { error: "Ce nom existe déjà. Utilise son code de synchronisation." } } };
      const user = { username: identity, syncHash: hashToken(token), createdAt: new Date().toISOString(), codeLabProgress: null };
      users[userId] = user;
      return { write: true, document: users, value: { status: 200, body: { success: true, user: safeUser(user, token) } } };
    });
    return res.status(result.status).json(result.body);
  } catch (error) { console.error("Erreur de stockage des profils", error.message); return res.status(500).json({ error: "Impossible d’accéder aux profils." }); }
});
app.post("/api/user/save-progress", async (req, res) => {
  const { username, codeLabProgress } = req.body || {};
  if (typeof username !== "string") return res.status(401).json({ error: "Code de synchronisation requis." });
  if (!codeLabProgress || typeof codeLabProgress !== "object" || !Array.isArray(codeLabProgress.exercises) || !Array.isArray(codeLabProgress.completed) || typeof codeLabProgress.codes !== "object" || codeLabProgress.exercises.length > 1000 || codeLabProgress.completed.length > 1000) return res.status(400).json({ error: "Progression invalide." });
  try {
    const result = await updateUsers(users => {
      const user = findUser(users, username);
      if (!user) return { write: false, value: { status: 401, body: { error: "Code de synchronisation incorrect." } } };
      user.codeLabProgress = mergeCodeLabProgress(user.codeLabProgress, codeLabProgress);
      user.updatedAt = new Date().toISOString();
      return { write: true, document: users, value: { status: 200, body: { success: true } } };
    });
    return res.status(result.status).json(result.body);
  } catch (error) { console.error("Erreur de sauvegarde", error.message); return res.status(500).json({ error: "Impossible de sauvegarder la progression." }); }
});

function loadGenerated() {
  try {
    return JSON.parse(fs.readFileSync(GENERATED_FILE, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }
}
function saveGenerated(generated) {
  fs.mkdirSync(path.dirname(GENERATED_FILE), { recursive: true });
  const temporary = `${GENERATED_FILE}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporary, JSON.stringify(generated), { mode: 0o600 });
    fs.renameSync(temporary, GENERATED_FILE);
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}
async function getExercise(id) {
  const builtIn = exercises.find(exercise => exercise.id === id);
  if (builtIn) return builtIn;
  if (useCloudStorage) {
    if (typeof id !== "string" || !/^[a-f0-9-]{36}$/i.test(id)) return undefined;
    const result = await cloudStorage.readJson(`openrun/exercises/${id}.json`);
    return result.value || undefined;
  }
  return loadGenerated()[id];
}
async function resolveExercise(id, baseId, variantVersion) {
  return (await getExercise(id)) || (variantVersion === 3 ? undefined : await getExercise(baseId));
}
async function storeGenerated(candidate) {
  if (useCloudStorage) return cloudStorage.writeJson(`openrun/exercises/${candidate.id}.json`, candidate, null);
  const generated = loadGenerated(); generated[candidate.id] = candidate; saveGenerated(generated);
}
async function codeLabCompletion(
  messages,
  json = false,
  maxTokens = 1500,
  model = null,
) {
  const response = await fetch(
    "https://api.gmi-serving.com/v1/chat/completions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.GMI_API_KEY}`,
      },
      signal: AbortSignal.timeout(process.env.VERCEL ? 20000 : 30000),
      body: JSON.stringify({
        model:
          model ||
          process.env.GMI_MODEL ||
          process.env.GMI_LLM_MODEL ||
          "deepseek-ai/DeepSeek-V4-Pro",
        messages,
        max_tokens: maxTokens,
        ...(json ? { response_format: { type: "json_object" } } : {}),
      }),
    },
  );
  if (!response.ok)
    throw new Error(
      `Le service GMI a répondu avec le statut ${response.status}. Vérifie la clé et le modèle.`,
    );
  const result = await response.json();
  const content = result.choices?.[0]?.message?.content;
  if (!content) throw new Error("Le service GMI n’a pas renvoyé de réponse.");
  return content;
}
function parseJson(content) {
  return JSON.parse(
    content.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, ""),
  );
}
app.get("/api/code-lab/exercises", (req, res) =>
  res.json({ exercises: exercises.map(publicExercise) }),
);
app.get("/api/code-lab/solution/:id", asyncRoute(async (req, res) => {
  const exercise = await getExercise(req.params.id);
  if (!exercise) return res.status(404).json({ error: "Exercice inconnu." });
  res.json({ solution: exercise.solution });
}));
app.post("/api/code-lab/generate", async (req, res) => {
  const previous = exercises.findIndex(
    (item) => item.id === (req.body?.previousBaseId || req.body?.previousId),
  );
  const chosenPhase = Number(req.body?.phase);
  const next =
    exercises.find((item) => item.phase === chosenPhase) ||
    exercises[(previous + 1) % exercises.length];
  const missing = holes[next.id][randomInt(holes[next.id].length)];
  const exercise = {
    ...publicExercise(next),
    id: randomUUID(),
    baseId: next.id,
    variantVersion: 2,
    initialCode: next.solution.replace(missing.fragment, "    // À compléter."),
    objective: missing.objective,
    hint: missing.hint,
  };
  const history = Array.isArray(req.body?.previousExercises)
    ? req.body.previousExercises.slice(-30).map((item) => ({
        title: typeof item?.title === "string" ? item.title.slice(0, 160) : "",
        objective:
          typeof item?.objective === "string"
            ? item.objective.slice(0, 400)
            : "",
      }))
    : [];
  if (process.env.GMI_API_KEY) {
    let previousAttempt = null;
    let validationError = "";
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const content = await codeLabCompletion(
          [
            {
              role: "system",
              content:
                "Tu crées un nouvel exercice de programmation C inspiré du code Linux fourni. Évite de répéter les exercices précédents. Tu peux demander une nouvelle fonction qui manipule une liste chaînée, par exemple compter, rechercher, parcourir ou vérifier une propriété, ou explorer une autre partie de la fonction Linux. Réponds uniquement en JSON avec title, lesson, objective, hint, initialCode, solutionCode et testCode. Écris en français. initialCode contient une fonction C incomplète à compléter. solutionCode contient la même fonction complétée avec le même nom et la même signature, sans main. testCode contient uniquement int main(void), appelle la fonction créée et utilise au moins deux assert testant des cas différents ; il doit réussir avec solutionCode et échouer avec initialCode. La structure list_head, assert, READ_ONCE, WRITE_ONCE, __list_add, __list_del_entry, INIT_LIST_HEAD, list_add, list_add_tail, list_empty, list_del_init et list_move sont déjà définis, sauf la fonction que tu écris toi-même. Ne redéfinis aucune autre fonction fournie. Pas de includes, pas de fonctions auxiliaires et pas de Markdown. Limite chaque champ à 3000 caractères.",
            },
            {
              role: "user",
              content: JSON.stringify({
                fonction_linux: next.solution,
                notion: next.lesson,
                exercices_precedents: history,
                tentative_a_corriger: previousAttempt,
                erreur_a_corriger: validationError,
                exercice_precedent: String(req.body?.previousTitle || "").slice(
                  0,
                  200,
                ),
              }),
            },
          ],
          true,
          2800,
          process.env.GMI_GENERATION_MODEL ||
            process.env.GMI_MODEL ||
            "google/gemini-3.5-flash-lite",
        );
        const parsed = parseJson(content);
        previousAttempt = parsed;
        const fields = [
          "title",
          "lesson",
          "objective",
          "hint",
          "initialCode",
          "solutionCode",
          "testCode",
        ];
        if (
          fields.some(
            (key) =>
              typeof parsed[key] !== "string" ||
              !parsed[key].trim() ||
              parsed[key].length > 3000,
          )
        )
          throw new Error("Exercice incomplet.");
        const normalize = (value) => value.trim().toLocaleLowerCase("fr");
        if (
          history.some(
            (item) =>
              item.title &&
              item.objective &&
              normalize(item.title) === normalize(parsed.title) &&
              normalize(item.objective) === normalize(parsed.objective),
          )
        ) {
          throw new Error(
            "Cet exercice figure déjà dans l’historique ; propose un défi différent.",
          );
        }
        const functionName = parsed.solutionCode.match(
          /(?:^|\n)\s*(?:static\s+)?(?:inline\s+)?(?:const\s+)?(?:void|int|long|short|unsigned(?:\s+int)?|size_t|bool|struct\s+list_head)\s*\**\s*([A-Za-z_][A-Za-z_0-9]*)\s*\(/,
        )?.[1];
        if (
          !functionName ||
          !parsed.initialCode.includes(functionName) ||
          !parsed.solutionCode.includes(functionName) ||
          !new RegExp(`\\b${functionName}\\s*\\(`).test(parsed.testCode) ||
          !/\bmain\s*\(/.test(parsed.testCode) ||
          (parsed.testCode.match(/\bassert\s*\(/g) || []).length < 2
        )
          throw new Error("L’exercice ne respecte pas le format attendu.");
        const candidate = {
          ...exercise,
          variantVersion: 3,
          title: parsed.title.trim(),
          lesson: parsed.lesson.trim(),
          objective: parsed.objective.trim(),
          hint: parsed.hint.trim(),
          initialCode: parsed.initialCode,
          solution: parsed.solutionCode,
          test: parsed.testCode,
        };
        const solved = await runSandbox(
          candidate,
          candidate.solution,
          candidate.test,
        );
        if (solved.status !== 200 || !solved.success)
          throw new Error(
            "La solution générée ne passe pas ses tests : " +
              (solved.error || solved.output || "").slice(0, 1000),
          );
        const unsolved = await runSandbox(
          candidate,
          candidate.initialCode,
          candidate.test,
        );
        if (unsolved.status !== 200 || unsolved.success)
          throw new Error(
            "Le code initial ne produit pas un exercice vérifiable.",
          );
        await storeGenerated(candidate);
        return res.json({
          exercise: publicExercise(candidate),
          source: "GMI Cloud",
        });
      } catch (error) {
        console.warn("Génération GMI indisponible:", error.message);
        validationError = error.message.slice(0, 1000);
        if (/statut (401|403)/.test(error.message)) break;
      }
    }
  }
  return res.json({ exercise, source: "Parcours intégré" });
});
app.post("/api/code-lab/review", asyncRoute(async (req, res) => {
  const { code, exerciseId, baseId, objective, legacy, variantVersion } =
    req.body || {};
  const exercise = await resolveExercise(exerciseId, baseId, variantVersion);
  if (
    !exercise ||
    typeof code !== "string" ||
    !code.trim() ||
    code.length > 12000
  )
    return res
      .status(400)
      .json({ error: "Exercice inconnu ou code invalide." });
  if (!process.env.GMI_API_KEY)
    return res.status(503).json({
      error: "Configure GMI_API_KEY sur le serveur pour utiliser le mentor.",
    });
  try {
    const content = await codeLabCompletion(
      [
        {
          role: "system",
          content: legacy
            ? "Tu es un mentor C. Évalue la réponse pour la consigne fournie et réponds en JSON avec correct (booléen) et feedback (texte). Ne révèle pas la solution en cas d’erreur et ne prétends pas avoir exécuté le code."
            : "Tu es un mentor C. Analyse la réponse et aide l’élève en français en 2 ou 3 phrases. Ne révèle pas la solution en cas d’erreur. Ne prétends pas avoir compilé le code.",
        },
        {
          role: "user",
          content: JSON.stringify({
            objective:
              typeof objective === "string"
                ? objective.slice(0, 500)
                : exercise.objective,
            reference: exercise.solution,
            answer: code,
          }),
        },
      ],
      Boolean(legacy),
    );
    if (legacy) {
      const result = parseJson(content);
      if (
        typeof result.correct !== "boolean" ||
        typeof result.feedback !== "string"
      )
        throw new Error("Réponse du mentor invalide.");
      return res.json({ correct: result.correct, feedback: result.feedback });
    }
    return res.json({ feedback: content });
  } catch (error) {
    return res
      .status(502)
      .json({ error: error.message || "Impossible de contacter GMI Cloud." });
  }
}));
app.post("/api/code-lab/chat", asyncRoute(async (req, res) => {
  const { message, code, baseId, exerciseId, variantVersion } = req.body || {};
  const exercise = await resolveExercise(exerciseId, baseId, variantVersion);
  if (
    !exercise ||
    typeof message !== "string" ||
    !message.trim() ||
    message.length > 2000 ||
    typeof code !== "string" ||
    code.length > 12000
  )
    return res.status(400).json({ error: "Question ou exercice invalide." });
  if (!process.env.GMI_API_KEY)
    return res.status(503).json({
      error: "Configure GMI_API_KEY sur le serveur pour utiliser le mentor.",
    });
  try {
    const reply = await codeLabCompletion([
      {
        role: "system",
        content:
          "Tu es un mentor de programmation C. Réponds en français, de manière concise et pédagogique. Aide l’élève à résoudre son exercice sans donner directement la solution sauf s’il la demande. Le code est analysé sans être exécuté.",
      },
      {
        role: "user",
        content: JSON.stringify({
          objective: exercise.objective,
          reference: exercise.solution,
          code,
          question: message,
        }),
      },
    ]);
    return res.json({ reply });
  } catch (error) {
    return res
      .status(502)
      .json({ error: error.message || "Impossible de contacter GMI Cloud." });
  }
}));

let activeRuns = 0;
async function runVercelSandbox(program) {
  if (!process.env.OPENRUN_SANDBOX_SNAPSHOT) return { status: 503, error: "L’environnement de compilation n’est pas configuré." };
  let sandbox;
  try {
    const { Sandbox } = await import("@vercel/sandbox");
    sandbox = await Sandbox.create({ source: { type: "snapshot", snapshotId: process.env.OPENRUN_SANDBOX_SNAPSHOT }, region: "cdg1", networkPolicy: "deny-all", persistent: false, resources: { vcpus: 1 }, timeout: 30000 });
    await sandbox.writeFiles([{ path: "exercise.c", content: Buffer.from(program) }]);
    const script = 'set +e; ulimit -f 64; ulimit -v 262144; timeout -k 1 8 gcc -std=c11 -Wall -Wextra -o /tmp/openrun-exercise /vercel/sandbox/exercise.c > /tmp/openrun-output 2>&1; status=$?; if [ "$status" -eq 0 ]; then timeout -k 1 5 /tmp/openrun-exercise >> /tmp/openrun-output 2>&1; status=$?; fi; head -c 12000 /tmp/openrun-output; exit "$status"';
    const result = await sandbox.runCommand({ cmd: "sh", args: ["-c", script] });
    const output = `${await result.stdout()}${await result.stderr()}`.slice(0, 12000).trim();
    return { status: 200, success: result.exitCode === 0, output: output || (result.exitCode === 0 ? "Tests réussis." : "La compilation ou l’exécution a échoué.") };
  } catch (error) {
    console.error("Erreur sandbox Vercel", error.message);
    return { status: 503, error: "L’environnement de compilation est temporairement indisponible." };
  } finally {
    if (sandbox) await sandbox.stop().catch(() => {});
  }
}
function runSandbox(exercise, code, test, response) {
  if (activeRuns >= 4)
    return Promise.resolve({
      status: 429,
      error: "Le service est occupé, réessaie dans un instant.",
    });
  activeRuns += 1;
  const program = `${harness(exercise)}\n${code}\n${test}\n`;
  if (process.env.VERCEL || process.env.OPENRUN_RUNNER === "vercel") {
    return runVercelSandbox(program).finally(() => { activeRuns -= 1; });
  }
  const name = `quantum-code-${randomUUID()}`;
  return new Promise((resolve) => {
    const runner = spawn(
      "docker",
      [
        "run",
        "--rm",
        "-i",
        "--name",
        name,
        "--pull=never",
        "--network=none",
        "--read-only",
        "--tmpfs",
        "/tmp:rw,exec,nosuid,nodev,size=32m",
        "--cap-drop=ALL",
        "--security-opt=no-new-privileges",
        "--pids-limit=64",
        "--memory=256m",
        "--cpus=1",
        "--user=65534:65534",
        "gcc:14",
        "sh",
        "-c",
        "cat > /tmp/exercise.c && gcc -std=c11 -Wall -Wextra -o /tmp/exercise /tmp/exercise.c && /tmp/exercise",
      ],
      { stdio: ["pipe", "pipe", "pipe"] },
    );
    let output = "";
    let finished = false;
    let timedOut = false;
    let spawnError = false;
    const collect = (chunk) => {
      if (output.length < 12000)
        output += chunk.toString().slice(0, 12000 - output.length);
    };
    const removeContainer = () => {
      const cleanup = spawn("docker", ["rm", "-f", name], { stdio: "ignore" });
      cleanup.on("error", () => {});
    };
    const timer = setTimeout(() => {
      if (!finished) {
        timedOut = true;
        removeContainer();
        runner.kill("SIGKILL");
      }
    }, 20000);
    if (response)
      response.on("close", () => {
        if (!response.writableEnded && !finished) {
          removeContainer();
          runner.kill("SIGKILL");
        }
      });
    runner.stdout.on("data", collect);
    runner.stderr.on("data", collect);
    runner.stdin.on("error", () => {});
    runner.stdin.end(program);
    runner.on("error", () => {
      spawnError = true;
    });
    runner.on("close", (exitCode) => {
      finished = true;
      activeRuns -= 1;
      clearTimeout(timer);
      if (timedOut)
        return resolve({ status: 408, error: "Temps d’exécution dépassé." });
      if (spawnError)
        return resolve({
          status: 503,
          error: "Docker est nécessaire pour exécuter le code.",
        });
      if (
        output.includes("No such image") ||
        output.includes("Unable to find image")
      )
        return resolve({
          status: 503,
          error: "Installe l’image Docker gcc:14 pour exécuter le code.",
        });
      return resolve({
        status: 200,
        success: exitCode === 0,
        output:
          output.trim() ||
          (exitCode === 0
            ? "Tests réussis."
            : "La compilation ou l’exécution a échoué."),
      });
    });
  });
}
app.post("/api/code-lab/run", asyncRoute(async (req, res) => {
  const { code, exerciseId, baseId, legacy, variantVersion } = req.body || {};
  const exercise = await resolveExercise(exerciseId, baseId, variantVersion);
  if (
    !exercise ||
    typeof code !== "string" ||
    !code.trim() ||
    code.length > 12000
  )
    return res
      .status(400)
      .json({ error: "Exercice inconnu ou code invalide." });
  const test = legacy ? "int main(void) { return 0; }" : exercise.test;
  const result = await runSandbox(exercise, code, test, res);
  if (res.destroyed || res.headersSent) return;
  return res.status(result.status).json(
    result.error
      ? { error: result.error }
      : {
          success: result.success,
          compiledOnly: Boolean(legacy),
          output: result.output,
        },
  );
}));
// Provisioning temporaire limité aux previews authentifiées du projet.
app.get("/api/internal/snapshot", async (req, res) => {
  const expected = process.env.OPENRUN_BOOTSTRAP_TOKEN;
  const supplied = typeof req.query.token === "string" ? req.query.token : "";
  if (process.env.VERCEL_ENV !== "preview" || !expected || supplied.length !== expected.length || !timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))) return res.status(404).end();
  let sandbox;
  try {
    const { Sandbox } = await import("@vercel/sandbox");
    sandbox = await Sandbox.create({ source: { type: "snapshot", snapshotId: process.env.OPENRUN_SANDBOX_SNAPSHOT }, region: "cdg1", networkPolicy: "deny-all", persistent: false, resources: { vcpus: 1 }, timeout: 60000 });
    const snapshot = await sandbox.snapshot({ expiration: 0 });
    sandbox = null;
    res.json({ snapshotId: snapshot.snapshotId });
  } catch (error) {
    console.error("Création de l’image permanente", error.message);
    res.status(500).json({ error: "Impossible de créer l’image permanente." });
  } finally { if (sandbox) await sandbox.stop().catch(() => {}); }
});
app.get("/api/health", (req, res) =>
  res.json({ status: "ok", hasGmiKey: Boolean(process.env.GMI_API_KEY) }),
);
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api")) return next();
  const indexHtml = path.join(distPath, "index.html");
  if (fs.existsSync(indexHtml)) return res.sendFile(indexHtml);
  return res
    .status(503)
    .send("L’application doit être compilée avec npm run build.");
});
app.use((error, req, res, next) => {
  console.error("Erreur du service", error.message);
  if (!res.headersSent) res.status(500).json({ error: "Le service est temporairement indisponible." });
});
if (require.main === module)
  app.listen(PORT, "0.0.0.0", () =>
    console.log(`OpenRun écoute sur le port ${PORT}`),
  );
module.exports = app;
