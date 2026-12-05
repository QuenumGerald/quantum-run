import React, { useEffect, useRef, useState } from "react";
import { codeTimes, mergeProgress } from "./progress.mjs";

const initialExercise = {
  id: "init",
  phase: 1,
  title: "Initialiser une liste",
  difficulty: "Débutant",
  lesson: "Une liste vide pointe vers sa propre tête dans les deux sens.",
  objective: "Complète l’initialisation du pointeur prev avec WRITE_ONCE.",
  hint: "Inspire-toi de la ligne qui initialise next.",
  initialCode: `static inline void INIT_LIST_HEAD(struct list_head *list)
{
    WRITE_ONCE(list->next, list);
    // Initialise prev ici.
}`,
  sourceUrl:
    "https://github.com/torvalds/linux/blob/v6.12/include/linux/list.h#L27-L39",
};
const storageKey = "quantum-code-lab-progress-v1";
const sessionKey = "quantum-code-lab-session";
const emptyProgress = () => ({
  exercises: [initialExercise],
  selectedId: "init",
  codes: {},
  completed: [],
});

function loadProgress(key = storageKey) {
  try {
    const data = JSON.parse(localStorage.getItem(key));
    return data && Array.isArray(data.exercises) && data.exercises.length
      ? data
      : null;
  } catch {
    return null;
  }
}
function writeProgress(key, progress) {
  try {
    localStorage.setItem(key, JSON.stringify(progress));
    return true;
  } catch {
    return false;
  }
}
function rank(count) {
  if (count >= 22) return "Expert";
  if (count >= 15) return "Confirmé";
  if (count >= 10) return "Autonome";
  if (count >= 5) return "En progression";
  return "Débutant";
}
async function postJson(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Une erreur est survenue.");
  return result;
}

export default function App() {
  const [saved] = useState(loadProgress);
  const [exercises, setExercises] = useState(
    saved?.exercises || [initialExercise],
  );
  const [selectedId, setSelectedId] = useState(saved?.selectedId || "init");
  const [codes, setCodes] = useState(saved?.codes || {});
  const [codeUpdatedAt, setCodeUpdatedAt] = useState(() => codeTimes(saved));
  const [completed, setCompleted] = useState(saved?.completed || []);
  const [catalog, setCatalog] = useState([initialExercise]);
  const [feedback, setFeedback] = useState("");
  const [consoleOutput, setConsoleOutput] = useState("");
  const [hint, setHint] = useState(false);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [nextReady, setNextReady] = useState(null);
  const [account, setAccount] = useState(null);
  const [accountInput, setAccountInput] = useState("");
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountStatus, setAccountStatus] = useState("");
  const [message, setMessage] = useState("");
  const [chat, setChat] = useState([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(() => {
    try {
      return localStorage.getItem("quantum-code-lab-sound") !== "off";
    } catch {
      return true;
    }
  });
  const syncQueue = useRef(Promise.resolve());
  const selectedRef = useRef(selectedId);
  const catalogRef = useRef([initialExercise]);
  const editorRef = useRef(null);
  const gutterRef = useRef(null);
  const accountEpoch = useRef(0);
  const exercise =
    exercises.find((item) => item.id === selectedId) || exercises[0];
  const code = codes[exercise.id] ?? exercise.initialCode;
  const legacy = Boolean(exercise.baseId && !exercise.variantVersion);
  selectedRef.current = selectedId;

  useEffect(() => {
    let mounted = true;
    fetch("/api/code-lab/exercises")
      .then((response) => response.json())
      .then((data) => {
        if (!mounted || !Array.isArray(data.exercises)) return;
        catalogRef.current = data.exercises;
        setCatalog(data.exercises);
        setExercises((current) => {
          const existing = new Set(current.map((item) => item.id));
          return [
            ...current,
            ...data.exercises.filter((item) => !existing.has(item.id)),
          ];
        });
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const progress = {
      exercises,
      selectedId,
      codes,
      codeUpdatedAt,
      completed,
      updatedAt: new Date().toISOString(),
    };
    const key = account ? `${storageKey}:${account.username}` : storageKey;
    if (!writeProgress(key, progress))
      setAccountStatus("Sauvegarde locale impossible.");
    if (!account) return undefined;
    const timer = setTimeout(() => {
      syncQueue.current = syncQueue.current
        .catch(() => {})
        .then(async () => {
          await postJson("/api/user/save-progress", {
            username: account.syncKey,
            codeLabProgress: progress,
          });
          setAccountStatus("Progression synchronisée");
        })
        .catch(() =>
          setAccountStatus(
            "Synchronisation impossible. Progression conservée localement.",
          ),
        );
    }, 800);
    return () => clearTimeout(timer);
  }, [exercises, selectedId, codes, codeUpdatedAt, completed, account]);

  function applyProgress(progress) {
    const savedExercises = progress.exercises || [initialExercise];
    const existing = new Set(savedExercises.map((item) => item.id));
    setExercises([
      ...savedExercises,
      ...catalogRef.current.filter((item) => !existing.has(item.id)),
    ]);
    setSelectedId(progress.selectedId || "init");
    setCodes(progress.codes || {});
    setCodeUpdatedAt(codeTimes(progress));
    setCompleted(progress.completed || []);
  }
  async function login(identity) {
    if (!identity.trim()) return;
    try {
      await syncQueue.current;
      const result = await postJson("/api/auth/login", {
        username: identity.trim(),
      });
      const user = result.user;
      const local = loadProgress(`${storageKey}:${user.username}`);
      const remote = user.codeLabProgress;
      const chosen =
        remote && Array.isArray(remote.exercises)
          ? mergeProgress(local, remote)
          : local || loadProgress();
      accountEpoch.current += 1;
      applyProgress(chosen || emptyProgress());
      setAccount({ username: user.username, syncKey: user.syncKey });
      setNextReady(null);
      try {
        localStorage.setItem(sessionKey, user.syncKey);
      } catch {
        /* Le compte reste actif pour cette session. */
      }
      setAccountStatus("Compte connecté");
      setAccountInput("");
    } catch (error) {
      setAccountStatus(error.message);
    }
  }
  useEffect(() => {
    try {
      const token = localStorage.getItem(sessionKey);
      if (token) login(token);
    } catch {
      /* Le mode local reste disponible. */
    }
  }, []);
  async function logout() {
    if (account) {
      const progress = {
        exercises,
        selectedId,
        codes,
        codeUpdatedAt,
        completed,
        updatedAt: new Date().toISOString(),
      };
      writeProgress(`${storageKey}:${account.username}`, progress);
      try {
        await syncQueue.current;
        await postJson("/api/user/save-progress", {
          username: account.syncKey,
          codeLabProgress: progress,
        });
      } catch {
        /* La sauvegarde locale reste disponible. */
      }
    }
    accountEpoch.current += 1;
    try {
      localStorage.removeItem(sessionKey);
    } catch {
      /* Le profil est fermé pour cette session. */
    }
    setAccount(null);
    applyProgress(loadProgress() || emptyProgress());
    setChat([]);
    setNextReady(null);
    setAccountStatus("Déconnecté.");
  }

  function updateCode(value) {
    setCodes((current) => ({ ...current, [exercise.id]: value }));
    setCodeUpdatedAt((current) => ({
      ...current,
      [exercise.id]: new Date().toISOString(),
    }));
  }
  function signalResult(success) {
    try {
      if (navigator.vibrate) navigator.vibrate(success ? [35, 30, 55] : [70]);
    } catch {
      /* La vibration est facultative. */
    }
    if (!soundEnabled) return;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      const context = new AudioContext();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const now = context.currentTime;
      oscillator.type = success ? "sine" : "triangle";
      oscillator.frequency.setValueAtTime(success ? 523 : 180, now);
      oscillator.frequency.exponentialRampToValueAtTime(
        success ? 784 : 110,
        now + 0.15,
      );
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.onended = () => context.close();
      oscillator.start(now);
      oscillator.stop(now + 0.2);
    } catch {
      /* Le navigateur peut bloquer le son. */
    }
  }
  function insertCode(text) {
    const editor = editorRef.current;
    if (!editor) return;
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    updateCode(code.slice(0, start) + text + code.slice(end));
    requestAnimationFrame(() => {
      editor.focus();
      editor.selectionStart = editor.selectionEnd = start + text.length;
    });
  }
  function selectExercise(id) {
    setSelectedId(id);
    setNextReady((current) => (current?.id === id ? null : current));
    setFeedback("");
    setConsoleOutput("");
    setHint(false);
    setChat([]);
  }
  async function prepareNext(from, open = false, phase) {
    const epoch = accountEpoch.current;
    setGenerating(true);
    try {
      const result = await postJson("/api/code-lab/generate", {
        previousId: from.id,
        previousBaseId: from.baseId,
        previousTitle: from.title,
        previousExercises: exercises.slice(-30).map((item) => ({
          title: item.title,
          objective: item.objective,
        })),
        phase,
      });
      if (epoch !== accountEpoch.current) return;
      setExercises((current) =>
        current.some((item) => item.id === result.exercise.id)
          ? current
          : [...current, result.exercise],
      );
      if (open && selectedRef.current === from.id) {
        setSelectedId(result.exercise.id);
        setHint(false);
        setConsoleOutput("");
        setFeedback(
          result.source === "GMI Cloud"
            ? "Exercice préparé avec GMI Cloud."
            : "Exercice préparé à partir du parcours intégré.",
        );
      } else if (!open) {
        setNextReady({
          fromId: from.id,
          id: result.exercise.id,
          title: result.exercise.title,
        });
      }
    } catch (error) {
      if (epoch === accountEpoch.current) setFeedback(error.message);
    } finally {
      setGenerating(false);
    }
  }
  async function runCode() {
    const current = exercise;
    const epoch = accountEpoch.current;
    setRunning(true);
    setConsoleOutput("Compilation et exécution en cours…");
    try {
      const result = await postJson("/api/code-lab/run", {
        code,
        exerciseId: current.id,
        baseId: current.baseId,
        variantVersion: current.variantVersion,
        legacy,
      });
      if (epoch !== accountEpoch.current) return;
      signalResult(result.success);
      if (selectedRef.current === current.id)
        setConsoleOutput(
          (result.compiledOnly && result.success
            ? "Compilation réussie. Cet ancien exercice ne dispose pas de tests automatiques.\n"
            : "") + result.output,
        );
      if (
        result.success &&
        !result.compiledOnly &&
        !completed.includes(current.id)
      ) {
        setCompleted((previous) =>
          previous.includes(current.id) ? previous : [...previous, current.id],
        );
        prepareNext(current);
      }
    } catch (error) {
      if (epoch === accountEpoch.current && selectedRef.current === current.id)
        setConsoleOutput(error.message);
    } finally {
      setRunning(false);
    }
  }
  async function reviewCode() {
    setLoading(true);
    setFeedback("");
    try {
      const result = await postJson("/api/code-lab/review", {
        code,
        exerciseId: exercise.id,
        baseId: exercise.baseId,
        variantVersion: exercise.variantVersion,
        objective: exercise.objective,
        legacy,
      });
      setFeedback(result.feedback);
      if (legacy && result.correct && !completed.includes(exercise.id)) {
        setCompleted((current) => [...current, exercise.id]);
        prepareNext(exercise);
      }
    } catch (error) {
      setFeedback(error.message);
    } finally {
      setLoading(false);
    }
  }
  async function showSolution() {
    if (legacy) {
      setFeedback(
        "Pour cet ancien exercice, consulte la source ou demande de l’aide au mentor.",
      );
      return;
    }
    try {
      const solutionId =
        exercise.variantVersion === 3
          ? exercise.id
          : exercise.baseId || exercise.id;
      const response = await fetch(
        `/api/code-lab/solution/${encodeURIComponent(solutionId)}`,
      );
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Solution indisponible.");
      updateCode(result.solution);
      setFeedback("Solution chargée dans l’éditeur.");
    } catch (error) {
      setFeedback(error.message);
    }
  }
  async function sendMessage(event) {
    event.preventDefault();
    const question = message.trim();
    if (!question || chatLoading) return;
    setMessage("");
    setChat((current) => [...current, { role: "user", text: question }]);
    setChatLoading(true);
    try {
      const result = await postJson("/api/code-lab/chat", {
        message: question,
        code,
        exerciseId: exercise.id,
        baseId: exercise.baseId,
        variantVersion: exercise.variantVersion,
        objective: exercise.objective,
      });
      setChat((current) => [
        ...current,
        { role: "mentor", text: result.reply },
      ]);
    } catch (error) {
      setChat((current) => [
        ...current,
        { role: "mentor", text: error.message },
      ]);
    } finally {
      setChatLoading(false);
    }
  }
  function choosePhase(item) {
    const selected = exercises.find((current) => current.id === item.id);
    if (selected) selectExercise(selected.id);
    else {
      setExercises((current) => [...current, item]);
      selectExercise(item.id);
    }
  }
  const currentIndex = exercises.findIndex((item) => item.id === exercise.id);
  const donePhases = new Set(
    exercises
      .filter((item) => completed.includes(item.id))
      .map(
        (item) =>
          item.phase ||
          catalog.find((entry) => entry.id === (item.baseId || item.id))?.phase,
      )
      .filter(Boolean),
  );

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">Q</span>
          <strong>Quantum Run</strong>
          <span className="divider" />
          <span className="subbrand">Code Lab</span>
        </div>
        <div className="account-actions">
          <span className="top-meta">
            {completed.length} EXERCICES · {completed.length * 16} XP ·{" "}
            {rank(completed.length).toUpperCase()}
          </span>
          <button
            className="account-button"
            onClick={() => setAccountOpen(!accountOpen)}
          >
            {account ? account.username : "Mon profil"}
          </button>
        </div>
      </header>
      {accountOpen && (
        <section className="account-panel">
          <strong>Profil et synchronisation</strong>
          {account ? (
            <>
              <p>
                Connecté : {account.username} · {rank(completed.length)}
              </p>
              <p>
                Code de synchronisation : <code>{account.syncKey}</code>
              </p>
              <p>
                Conserve ce code pour retrouver ton compte sur un autre
                appareil.
              </p>
              <button
                className="generate-button"
                onClick={() =>
                  navigator.clipboard
                    .writeText(account.syncKey)
                    .then(() => setAccountStatus("Code copié."))
                    .catch(() => setAccountStatus("Copie impossible."))
                }
              >
                Copier le code
              </button>
              <button className="generate-button" onClick={logout}>
                Se déconnecter
              </button>
            </>
          ) : (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                login(accountInput);
              }}
            >
              <p>
                Crée un profil avec un nom, ou retrouve-le avec son code de
                synchronisation.
              </p>
              <input
                value={accountInput}
                onChange={(event) => setAccountInput(event.target.value)}
                placeholder="Nom ou code de synchronisation"
                aria-label="Nom ou code de synchronisation"
              />
              <button className="review-button" type="submit">
                Continuer
              </button>
            </form>
          )}
          <button
            className="generate-button"
            onClick={() => {
              const enabled = !soundEnabled;
              setSoundEnabled(enabled);
              try {
                localStorage.setItem(
                  "quantum-code-lab-sound",
                  enabled ? "on" : "off",
                );
              } catch {
                /* Préférence valable pour cette session. */
              }
            }}
            aria-pressed={soundEnabled}
          >
            {soundEnabled ? "Son activé" : "Son désactivé"}
          </button>
          <small role="status">{accountStatus}</small>
        </section>
      )}
      <main className="layout">
        <aside className="sidebar">
          <div className="side-heading">PARCOURS</div>
          <div className="project-selected">
            <span className="project-icon">⌘</span>
            <div>
              <strong>Linux Kernel</strong>
              <small>Listes chaînées · C</small>
            </div>
          </div>
          <div className="course-progress">
            <span>
              {donePhases.size} / {catalog.length} thèmes explorés
            </span>
            <progress max={catalog.length || 6} value={donePhases.size} />
          </div>
          <div className="side-heading lessons-heading">THÈMES</div>
          {catalog.map((item, index) => (
            <button
              key={item.id}
              className={
                "lesson-selected lesson-button" +
                ((exercise.baseId || exercise.id) === item.id ? " active" : "")
              }
              onClick={() => choosePhase(item)}
            >
              <span>{String(index + 1).padStart(2, "0")}</span>
              {item.title}
              {donePhases.has(item.phase) ? " ✓" : ""}
            </button>
          ))}
          <div className="side-heading lessons-heading">MES EXERCICES</div>
          {exercises
            .filter((item) => item.baseId)
            .map((item, index) => (
              <button
                key={item.id}
                className={
                  "lesson-selected lesson-button" +
                  (item.id === exercise.id ? " active" : "")
                }
                onClick={() => selectExercise(item.id)}
              >
                <span>{String(index + 1).padStart(2, "0")}</span>
                {item.title}
                {completed.includes(item.id) ? " ✓" : ""}
              </button>
            ))}
          <button
            className="generate-button"
            onClick={() => prepareNext(exercise, true, exercise.phase)}
            disabled={generating}
          >
            {generating ? "Préparation…" : "+ Générer un exercice"}
          </button>
        </aside>
        <section className="workspace">
          <div className="breadcrumb">
            PARCOURS <span>/</span> LINUX KERNEL <span>/</span> LISTES CHAÎNÉES
          </div>
          <div className="page-title">
            <div>
              <div className="eyebrow">
                ÉTAPE {exercise.phase || "—"} <span>•</span> C · +16 XP
              </div>
              <h1>{exercise.title}</h1>
              <p>
                Entraîne-toi avec des exercices générés à partir du noyau Linux.
              </p>
            </div>
            <span className="level">
              {exercise.difficulty || "Fondamentaux"}
            </span>
          </div>
          <div className="mobile-progress">
            {donePhases.size} / {catalog.length} thèmes ·{" "}
            {completed.length * 16} XP · {rank(completed.length)}
          </div>
          <div className="mobile-exercises">
            <label htmlFor="exercise-select">Exercice </label>
            <select
              id="exercise-select"
              value={exercise.id}
              onChange={(event) => selectExercise(event.target.value)}
            >
              {exercises.map((item, index) => (
                <option key={item.id} value={item.id}>
                  {item.baseId ? `Variante ${index + 1} · ` : ""}
                  {item.title}
                  {completed.includes(item.id) ? " ✓" : ""}
                </option>
              ))}
            </select>
            <button
              className="generate-button"
              onClick={() => prepareNext(exercise, true, exercise.phase)}
              disabled={generating}
            >
              + Exercice
            </button>
          </div>
          <div className="exercise-nav">
            <button
              disabled={currentIndex <= 0}
              onClick={() => selectExercise(exercises[currentIndex - 1].id)}
            >
              ← Précédent
            </button>
            <button
              disabled={currentIndex >= exercises.length - 1}
              onClick={() => selectExercise(exercises[currentIndex + 1].id)}
            >
              Suivant →
            </button>
          </div>
          {generating && (
            <p className="next-status" role="status">
              Préparation d’un nouvel exercice…
            </p>
          )}
          {nextReady?.fromId === exercise.id && (
            <button
              className="next-ready"
              onClick={() => selectExercise(nextReady.id)}
            >
              Prochain exercice prêt : {nextReady.title} →
            </button>
          )}
          <div className="panels">
            <section className="instructions">
              <div className="panel-heading">L’exercice</div>
              <h2>{exercise.title}</h2>
              <p>{exercise.lesson}</p>
              <div className="task">
                <strong>À toi de jouer</strong>
                <p>{exercise.objective}</p>
              </div>
              <button className="hint-button" onClick={() => setHint(!hint)}>
                {hint ? "Masquer l’indice" : "Afficher un indice"}{" "}
                <span>{hint ? "−" : "+"}</span>
              </button>
              {hint && <p className="hint">{exercise.hint}</p>}
              <a
                className="source"
                href={exercise.sourceUrl}
                target="_blank"
                rel="noreferrer"
              >
                Voir la source Linux v6.12 ↗
              </a>
              <p className="source-note">
                {exercise.variantVersion === 3
                  ? "Inspiré de "
                  : "Extrait adapté de "}
                <code>include/linux/list.h</code> · GPL-2.0
              </p>
            </section>
            <section className="editor-panel">
              <div className="editor-header">
                <div>
                  <span className="file-dot" /> list.h{" "}
                  <span className="file-tag">C</span>
                </div>
                <div className="editor-links">
                  <button onClick={showSolution}>Solution</button>
                  <button
                    onClick={() =>
                      navigator.clipboard
                        .writeText(code)
                        .then(() => setFeedback("Code copié."))
                        .catch(() => setFeedback("Copie impossible."))
                    }
                  >
                    Copier
                  </button>
                  <button
                    onClick={() => {
                      updateCode(exercise.initialCode);
                      setFeedback("");
                    }}
                  >
                    Réinitialiser
                  </button>
                </div>
              </div>
              <label className="sr-only" htmlFor="editor">
                Éditeur de code C
              </label>
              <div className="code-area">
                <div className="line-gutter" ref={gutterRef} aria-hidden="true">
                  {Array.from(
                    { length: Math.max(6, code.split("\n").length) },
                    (_, index) => (
                      <div key={index}>{index + 1}</div>
                    ),
                  )}
                </div>
                <textarea
                  ref={editorRef}
                  id="editor"
                  className="editor"
                  spellCheck="false"
                  wrap="off"
                  value={code}
                  onScroll={(event) => {
                    if (gutterRef.current)
                      gutterRef.current.scrollTop =
                        event.currentTarget.scrollTop;
                  }}
                  onChange={(event) => updateCode(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Tab") {
                      event.preventDefault();
                      insertCode("    ");
                    }
                  }}
                />
              </div>
              <div className="code-tools" aria-label="Insertion de symboles">
                {[";", "(", ")", "{", "}", "->", "=", "&"].map((symbol) => (
                  <button
                    key={symbol}
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => insertCode(symbol)}
                    aria-label={`Insérer ${symbol}`}
                  >
                    {symbol}
                  </button>
                ))}
              </div>
              <div className="editor-footer">
                <span>
                  {account
                    ? "Sauvegarde et synchronisation"
                    : "Sauvegarde locale automatique"}
                </span>
                <div className="editor-actions">
                  <button
                    className="run-button"
                    onClick={runCode}
                    disabled={running}
                  >
                    {running ? "Exécution…" : "Exécuter"}
                  </button>
                  <button
                    className="review-button"
                    onClick={reviewCode}
                    disabled={loading}
                  >
                    {loading ? "Analyse en cours…" : "Demander un retour"}{" "}
                    <span>→</span>
                  </button>
                </div>
              </div>
              {consoleOutput && (
                <pre className="console-output" aria-live="polite">
                  {consoleOutput}
                </pre>
              )}
            </section>
          </div>
          <section className="feedback">
            <div className="feedback-top">
              <div>
                <span className="mentor-icon">✳</span>
                <strong>Mentor IA</strong>
                <span className="mentor-label">PROPULSÉ PAR GMI CLOUD</span>
              </div>
            </div>
            <p>
              {feedback ||
                "Quand tu as terminé, demande un retour sur ton code. Le mentor t’aidera à comprendre ta réponse."}
            </p>
            <div className="chat-messages" aria-live="polite">
              {chat.map((item, index) => (
                <p key={index}>
                  <strong>{item.role === "user" ? "Toi" : "Mentor"} · </strong>
                  {item.text}
                </p>
              ))}
            </div>
            <form className="chat-form" onSubmit={sendMessage}>
              <input
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="Pose une question sur cet exercice…"
                aria-label="Question au mentor"
                maxLength={2000}
              />
              <button
                className="review-button"
                type="submit"
                disabled={chatLoading || !message.trim()}
              >
                {chatLoading ? "Envoi…" : "Envoyer"}
              </button>
            </form>
          </section>
        </section>
      </main>
    </div>
  );
}
