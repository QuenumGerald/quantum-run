const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { exercises } = require("../exercises");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "quantum-run-test-"));
process.env.QUANTUM_USERS_FILE = path.join(tmp, "users.json");
process.env.GMI_API_KEY = "test-key";
fs.writeFileSync(
  process.env.QUANTUM_USERS_FILE,
  JSON.stringify({ legacy: { username: "Ancien", syncKey: "Ancien#1234" } }),
);
const realFetch = global.fetch;
let upstreamCalls = 0;
let invalidGeneratedExercise = false;
let generateDifferentFunction = false;
let lastHistory = [];
global.fetch = async (url, options) => {
  if (!String(url).startsWith("https://api.gmi-serving.com/"))
    return realFetch(url, options);
  upstreamCalls += 1;
  const request = JSON.parse(options.body);
  const system = request.messages[0].content;
  let content = "Le pointeur fait référence à la tête de liste.";
  if (system.includes("crées un nouvel exercice")) {
    const requestBody = JSON.parse(request.messages[1].content);
    lastHistory = requestBody.exercices_precedents;
    const exercise = exercises.find(
      (item) => item.solution === requestBody.fonction_linux,
    );
    content = generateDifferentFunction
      ? JSON.stringify({
          title: "Compter les éléments",
          lesson: "Une liste circulaire se parcourt jusqu’à sa tête.",
          objective: "Compte les éléments de la liste.",
          hint: "Avance jusqu’à retrouver la tête.",
          initialCode:
            "int list_count(struct list_head *head) { (void)head; return 0; }",
          solutionCode:
            "int list_count(struct list_head *head) { int n = 0; struct list_head *p = head->next; while (p != head) { n++; p = p->next; } return n; }",
          testCode:
            "int main(void) { struct list_head h, item; h.next = &h; h.prev = &h; assert(list_count(&h) == 0); h.next = &item; h.prev = &item; item.next = &h; item.prev = &h; assert(list_count(&h) == 1); return 0; }",
        })
      : JSON.stringify({
          title: exercise.title,
          lesson: exercise.lesson,
          objective: exercise.objective,
          hint: exercise.hint,
          initialCode: invalidGeneratedExercise
            ? exercise.solution
            : exercise.initialCode,
          solutionCode: exercise.solution,
          testCode: exercise.test.replace("puts(", "assert(1); puts("),
        });
  } else if (system.includes("Évalue la réponse"))
    content = JSON.stringify({ correct: true, feedback: "Bien joué." });
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
};
const app = require("../server");
let server;
let base;
async function post(route, data) {
  const response = await realFetch(base + route, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  return { status: response.status, data: await response.json() };
}
before(async () => {
  server = await new Promise((resolve) => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  global.fetch = realFetch;
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("profil, secret de synchronisation et migration des anciens comptes", async () => {
  const created = await post("/api/auth/login", { username: "Alice" });
  assert.equal(created.status, 200);
  assert.match(created.data.user.syncKey, /^QR-/);
  assert.equal(
    (await post("/api/auth/login", { username: "Alice" })).status,
    409,
  );
  assert.equal(
    (
      await post("/api/user/save-progress", {
        username: "Alice",
        codeLabProgress: { exercises: [], completed: [], codes: {} },
      })
    ).status,
    401,
  );
  const progress = {
    exercises: [{ id: "init" }],
    selectedId: "init",
    codes: { init: "hello" },
    completed: ["init"],
    updatedAt: new Date().toISOString(),
  };
  assert.equal(
    (
      await post("/api/user/save-progress", {
        username: created.data.user.syncKey,
        codeLabProgress: progress,
      })
    ).status,
    200,
  );
  const restored = await post("/api/auth/login", {
    username: created.data.user.syncKey,
  });
  assert.deepEqual(restored.data.user.codeLabProgress, progress);
  const staleDevice = {
    exercises: [{ id: "empty" }],
    selectedId: "empty",
    codes: { init: "ancien", empty: "nouveau" },
    completed: ["empty"],
    updatedAt: "2000-01-01T00:00:00.000Z",
  };
  await post("/api/user/save-progress", {
    username: created.data.user.syncKey,
    codeLabProgress: staleDevice,
  });
  const merged = (
    await post("/api/auth/login", { username: created.data.user.syncKey })
  ).data.user.codeLabProgress;
  assert.equal(merged.codes.init, "hello");
  assert.equal(merged.codes.empty, "nouveau");
  assert.deepEqual(new Set(merged.completed), new Set(["init", "empty"]));
  assert.deepEqual(
    new Set(merged.exercises.map((item) => item.id)),
    new Set(["init", "empty"]),
  );
  await post("/api/user/save-progress", {
    username: created.data.user.syncKey,
    codeLabProgress: {
      ...staleDevice,
      updatedAt: "2099-01-01T00:00:00.000Z",
      codeUpdatedAt: {
        init: "2000-01-01T00:00:00.000Z",
        empty: "2099-01-01T00:00:00.000Z",
      },
    },
  });
  const secondMerge = (
    await post("/api/auth/login", { username: created.data.user.syncKey })
  ).data.user.codeLabProgress;
  assert.equal(secondMerge.codes.init, "hello");
  assert.equal(
    (await post("/api/auth/login", { username: "QR-incorrect" })).status,
    401,
  );
  assert.equal(
    (await post("/api/auth/login", { username: "Alice#0000" })).status,
    401,
  );
  assert.equal(
    (await post("/api/auth/login", { username: "Ancien" })).status,
    409,
  );
  assert.equal(
    (await post("/api/auth/login", { username: "Ancien#1234" })).status,
    200,
  );
  const stored = fs.readFileSync(process.env.QUANTUM_USERS_FILE, "utf8");
  assert.equal(stored.includes(created.data.user.syncKey), false);
  assert.equal(stored.includes("Ancien#1234"), false);
  const exposed = await realFetch(base + "/data_users.json");
  assert.equal((await exposed.text()).includes("Ancien#1234"), false);
  assert.equal(
    (await realFetch(base + "/api/transmute", { method: "POST" })).status,
    404,
  );
});

test("le catalogue cache les solutions et les variantes restent associées aux tests", async () => {
  const response = await realFetch(base + "/api/code-lab/exercises");
  const catalog = await response.json();
  assert.equal(catalog.exercises.length, 6);
  assert.equal("solution" in catalog.exercises[0], false);
  const generated = await post("/api/code-lab/generate", {
    previousId: "init",
  });
  assert.equal(generated.status, 200);
  assert.equal(generated.data.source, "GMI Cloud");
  assert.equal(generated.data.exercise.baseId, "empty");
  assert.equal(generated.data.exercise.variantVersion, 3);
  assert.equal("solution" in generated.data.exercise, false);
  assert.equal("test" in generated.data.exercise, false);
  const generatedSolution = await realFetch(
    base + "/api/code-lab/solution/" + generated.data.exercise.id,
  );
  assert.match((await generatedSolution.json()).solution, /READ_ONCE/);
  assert.ok(upstreamCalls > 0);
  const solution = await realFetch(base + "/api/code-lab/solution/empty");
  assert.match((await solution.json()).solution, /READ_ONCE/);
  assert.equal(
    (await realFetch(base + "/api/code-lab/solution/unknown")).status,
    404,
  );
  assert.equal(
    (
      await post("/api/code-lab/run", {
        exerciseId: "missing-generated-id",
        baseId: "init",
        variantVersion: 3,
        code: "code",
      })
    ).status,
    400,
  );
  generateDifferentFunction = true;
  const history = [
    { title: "Initialiser une liste", objective: "Initialiser les pointeurs" },
  ];
  const firstNew = await post("/api/code-lab/generate", {
    phase: 1,
    previousExercises: history,
  });
  const secondNew = await post("/api/code-lab/generate", {
    phase: 1,
    previousExercises: history,
  });
  assert.equal(firstNew.data.source, "GMI Cloud");
  assert.notEqual(firstNew.data.exercise.id, secondNew.data.exercise.id);
  assert.deepEqual(lastHistory, history);
  const newSolution = await realFetch(
    base + "/api/code-lab/solution/" + firstNew.data.exercise.id,
  );
  const newCode = (await newSolution.json()).solution;
  assert.match(newCode, /list_count/);
  const execution = await post("/api/code-lab/run", {
    exerciseId: firstNew.data.exercise.id,
    baseId: "init",
    variantVersion: 3,
    code: newCode,
  });
  assert.equal(execution.data.success, true);
  generateDifferentFunction = false;
  invalidGeneratedExercise = true;
  const invalid = await post("/api/code-lab/generate", { previousId: "init" });
  assert.equal(invalid.data.source, "Parcours intégré");
  invalidGeneratedExercise = false;
  delete process.env.GMI_API_KEY;
  const fallback = await post("/api/code-lab/generate", { previousId: "init" });
  assert.equal(fallback.data.source, "Parcours intégré");
  assert.equal(fallback.data.exercise.baseId, "empty");
  process.env.GMI_API_KEY = "test-key";
});

test("le mentor et ses erreurs sont accessibles sans valider la progression", async () => {
  const reviewed = await post("/api/code-lab/review", {
    exerciseId: "init",
    code: "code",
  });
  assert.equal(reviewed.status, 200);
  assert.ok(reviewed.data.feedback);
  assert.equal("correct" in reviewed.data, false);
  const chat = await post("/api/code-lab/chat", {
    exerciseId: "init",
    code: "code",
    message: "Aide-moi",
  });
  assert.equal(chat.status, 200);
  assert.ok(chat.data.reply);
  assert.equal(
    (
      await post("/api/code-lab/chat", {
        exerciseId: "unknown",
        code: "",
        message: "Aide",
      })
    ).status,
    400,
  );
});

const dockerAvailable =
  spawnSync("docker", ["image", "inspect", "gcc:14"], { stdio: "ignore" })
    .status === 0;
test(
  "les six solutions et les variantes passent leurs tests C, les codes incomplets échouent",
  {
    skip: dockerAvailable ? false : "Docker et gcc:14 sont nécessaires.",
    timeout: 90000,
  },
  async () => {
    for (const exercise of exercises) {
      const correct = await post("/api/code-lab/run", {
        exerciseId: exercise.id,
        code: exercise.solution,
      });
      assert.equal(correct.status, 200, exercise.id);
      assert.equal(
        correct.data.success,
        true,
        `${exercise.id}: ${correct.data.output}`,
      );
      const incomplete = await post("/api/code-lab/run", {
        exerciseId: exercise.id,
        code: exercise.initialCode,
      });
      assert.equal(
        incomplete.data.success,
        false,
        `Code incomplet accepté : ${exercise.id}`,
      );
      const generated = await post("/api/code-lab/generate", {
        phase: exercise.phase,
      });
      assert.equal(generated.data.exercise.baseId, exercise.id);
      const variantExercise = generated.data.exercise;
      const variant = await post("/api/code-lab/run", {
        exerciseId: variantExercise.id,
        baseId: variantExercise.baseId,
        code: exercise.solution,
      });
      assert.equal(
        variant.data.success,
        true,
        `${exercise.id} variante: ${variant.data.output}`,
      );
      assert.equal(variant.data.compiledOnly, false);
      const unfinishedVariant = await post("/api/code-lab/run", {
        exerciseId: variantExercise.id,
        baseId: variantExercise.baseId,
        code: variantExercise.initialCode,
      });
      assert.equal(
        unfinishedVariant.data.success,
        false,
        `Variante incomplète acceptée : ${exercise.id}`,
      );
    }
  },
);

test("la reprise locale et distante conserve les dernières modifications de chaque exercice", async () => {
  const { mergeProgress } = await import("../src/progress.mjs");
  const local = {
    exercises: [{ id: "init" }],
    completed: ["init"],
    selectedId: "init",
    updatedAt: "2026-01-03T00:00:00Z",
    codes: { init: "local", empty: "ancien" },
    codeUpdatedAt: {
      init: "2026-01-03T00:00:00Z",
      empty: "2026-01-01T00:00:00Z",
    },
  };
  const remote = {
    exercises: [{ id: "empty" }],
    completed: ["empty"],
    selectedId: "empty",
    updatedAt: "2026-01-02T00:00:00Z",
    codes: { init: "ancien", empty: "distant" },
    codeUpdatedAt: {
      init: "2026-01-01T00:00:00Z",
      empty: "2026-01-02T00:00:00Z",
    },
  };
  const result = mergeProgress(local, remote);
  assert.equal(result.codes.init, "local");
  assert.equal(result.codes.empty, "distant");
  assert.equal(result.selectedId, "init");
  assert.deepEqual(new Set(result.completed), new Set(["init", "empty"]));
  assert.deepEqual(
    new Set(result.exercises.map((item) => item.id)),
    new Set(["init", "empty"]),
  );
});
