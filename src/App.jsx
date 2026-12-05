import React, { useEffect, useRef, useState } from 'react';

const initialExercise = {
  id: 'init', title: 'Initialiser une liste', lesson: 'Une liste vide pointe vers sa propre tête dans les deux sens.',
  objective: 'Complète l’initialisation du pointeur prev avec WRITE_ONCE.', hint: 'Inspire-toi de la ligne qui initialise next.',
  initialCode: `static inline void INIT_LIST_HEAD(struct list_head *list)
{
    WRITE_ONCE(list->next, list);
    // Initialise prev ici.
}`,
  sourceUrl: 'https://github.com/torvalds/linux/blob/v6.12/include/linux/list.h#L27-L38',
};
const storageKey = 'quantum-code-lab-progress-v1';
function loadProgress(key = storageKey) {
  try { const data = JSON.parse(localStorage.getItem(key)); return data && Array.isArray(data.exercises) && data.exercises.length ? data : null; }
  catch { return null; }
}

export default function App() {
  const [saved] = useState(loadProgress);
  const [exercises, setExercises] = useState(saved?.exercises || [initialExercise]);
  const [selectedId, setSelectedId] = useState(saved?.selectedId || 'init');
  const [codes, setCodes] = useState(saved?.codes || {});
  const [completed, setCompleted] = useState(saved?.completed || []);
  const [feedback, setFeedback] = useState('');
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [consoleOutput, setConsoleOutput] = useState('');
  const [generating, setGenerating] = useState(false);
  const [hint, setHint] = useState(false);
  const [account, setAccount] = useState(null);
  const [accountInput, setAccountInput] = useState('');
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountStatus, setAccountStatus] = useState('');
  const [message, setMessage] = useState('');
  const [chat, setChat] = useState([]);
  const [chatLoading, setChatLoading] = useState(false);
  const syncQueue = useRef(Promise.resolve());
  const exercise = exercises.find(item => item.id === selectedId) || exercises[0];
  const code = codes[exercise.id] ?? exercise.initialCode;
  useEffect(() => {
    const progress = { exercises, selectedId, codes, completed, updatedAt: new Date().toISOString() };
    try { localStorage.setItem(account ? `${storageKey}:${account.username}` : storageKey, JSON.stringify(progress)); } catch { setAccountStatus('Sauvegarde locale impossible.'); }
    if (!account) return;
    const timer = setTimeout(() => {
      syncQueue.current = syncQueue.current.catch(() => {}).then(async () => {
        const response = await fetch('/api/user/save-progress', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: account.syncKey, codeLabProgress: progress }) });
        if (!response.ok) throw new Error('Synchronisation impossible.');
        setAccountStatus('Progression synchronisée');
      }).catch(() => setAccountStatus('Synchronisation impossible. Progression conservée localement.'));
    }, 800);
    return () => clearTimeout(timer);
  }, [exercises, selectedId, codes, completed, account]);

  async function login(event, identity = accountInput) {
    event?.preventDefault();
    if (!identity.trim()) return;
    try {
      await syncQueue.current;
      const response = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: identity.trim() }) });
      const result = await response.json();
      if (!response.ok || !result.user) throw new Error(result.error || 'Connexion impossible.');
      const local = loadProgress(`${storageKey}:${result.user.username}`);
      const remote = result.user.codeLabProgress;
      const chosen = remote && Array.isArray(remote.exercises) && (!local || Date.parse(remote.updatedAt || 0) > Date.parse(local.updatedAt || 0)) ? remote : (local || loadProgress());
      if (chosen) {
        setExercises(chosen.exercises); setSelectedId(chosen.selectedId || 'init'); setCodes(chosen.codes || {}); setCompleted(chosen.completed || []);
      } else {
        setExercises([initialExercise]); setSelectedId('init'); setCodes({}); setCompleted([]);
      }
      setAccount({ username: result.user.username, syncKey: result.user.syncKey });
      try { localStorage.setItem('quantum-code-lab-session', result.user.syncKey); } catch { /* Le compte reste actif pour cette session. */ }
      setAccountStatus('Compte connecté'); setAccountInput('');
    } catch (error) { setAccountStatus(error.message); }
  }
  useEffect(() => {
    try { const savedSession = localStorage.getItem('quantum-code-lab-session'); if (savedSession) login(null, savedSession); } catch { /* Le mode local reste disponible. */ }
  }, []);
  function logout() {
    try { localStorage.removeItem('quantum-code-lab-session'); } catch { /* La session est fermée dans l’interface. */ }
    setAccount(null); setExercises([initialExercise]); setSelectedId('init'); setCodes({}); setCompleted([]); setChat([]); setAccountStatus('Déconnecté.');
  }
  async function sendMessage(event) {
    event.preventDefault();
    const question = message.trim();
    if (!question || chatLoading) return;
    setMessage(''); setChat(current => [...current, { role: 'user', text: question }]); setChatLoading(true);
    try {
      const response = await fetch('/api/code-lab/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: question, code, exerciseId: exercise.id, baseId: exercise.baseId, objective: exercise.objective }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Impossible de contacter le mentor.');
      setChat(current => [...current, { role: 'mentor', text: result.reply }]);
    } catch (error) { setChat(current => [...current, { role: 'mentor', text: error.message }]); }
    finally { setChatLoading(false); }
  }

  function updateCode(value) { setCodes(current => ({ ...current, [exercise.id]: value })); }
  function selectExercise(id) { setSelectedId(id); setFeedback(''); setConsoleOutput(''); setHint(false); }
  async function generateExercise(previousId = exercise.id) {
    setGenerating(true);
    try {
      const response = await fetch('/api/code-lab/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ previousId, previousBaseId: exercise.baseId, previousTitle: exercise.title }) });
      const result = await response.json();
      if (!response.ok || !result.exercise) throw new Error(result.error || 'Impossible de préparer un exercice.');
      setExercises(current => current.some(item => item.id === result.exercise.id) ? current : [...current, result.exercise]);
      setSelectedId(result.exercise.id);
      setFeedback(result.source === 'Parcours intégré' ? 'Exercice préparé à partir du parcours intégré.' : 'Exercice préparé avec GMI Cloud.');
      setHint(false);
    } catch (error) { setFeedback(error.message); }
    finally { setGenerating(false); }
  }
  async function runCode() {
    setRunning(true); setConsoleOutput('Compilation et exécution en cours…');
    try {
      const response = await fetch('/api/code-lab/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, exerciseId: exercise.id, baseId: exercise.baseId }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Exécution impossible.');
      setConsoleOutput((result.compiledOnly && result.success ? 'Compilation réussie. Demande au mentor de vérifier la solution.\n' : '') + result.output);
      if (result.success && !result.compiledOnly && !completed.includes(exercise.id)) {
        setCompleted(current => [...current, exercise.id]);
        try {
          const generated = await fetch('/api/code-lab/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ previousId: exercise.id }) });
          if (generated.ok) {
            const next = await generated.json();
            if (next.exercise) setExercises(current => current.some(item => item.id === next.exercise.id) ? current : [...current, next.exercise]);
          }
        } catch { /* La réussite reste enregistrée si la génération échoue. */ }
      }
    } catch (error) { setConsoleOutput(error.message); }
    finally { setRunning(false); }
  }
  async function reviewCode() {
    setLoading(true); setFeedback('');
    try {
      const response = await fetch('/api/code-lab/review', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, exerciseId: exercise.id, baseId: exercise.baseId, objective: exercise.objective }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Impossible de contacter le mentor.');
      setFeedback((result.correct ? 'Correct — ' : 'À revoir — ') + result.feedback);
      if (result.correct && !completed.includes(exercise.id)) {
        setCompleted(current => current.includes(exercise.id) ? current : [...current, exercise.id]);
        try {
          const generated = await fetch('/api/code-lab/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ previousId: exercise.id, previousBaseId: exercise.baseId, previousTitle: exercise.title }) });
          if (generated.ok) {
            const next = await generated.json();
            if (next.exercise) setExercises(current => current.some(item => item.id === next.exercise.id) ? current : [...current, next.exercise]);
          }
        } catch {
          // Le retour de correction reste disponible si la génération échoue.
        }
      }
    } catch (error) { setFeedback(error.message); }
    finally { setLoading(false); }
  }

  return <div className="app-shell">
    <header className="topbar"><div className="brand"><span className="brand-mark">Q</span><strong>Quantum Run</strong><span className="divider"/><span className="subbrand">Code Lab</span></div><div className="account-actions"><span className="top-meta">{completed.length} EXERCICE{completed.length !== 1 ? 'S' : ''} · {completed.length * 16} XP</span><button className="account-button" onClick={() => setAccountOpen(!accountOpen)}>{account ? account.username : 'Mon profil'}</button></div></header>
    {accountOpen && <section className="account-panel"><strong>Profil et synchronisation</strong>{account ? <><p>Connecté : {account.username}</p><p>Code de synchronisation : <code>{account.syncKey}</code></p><button className="generate-button" onClick={() => navigator.clipboard.writeText(account.syncKey).then(() => setAccountStatus('Code copié.')).catch(() => setAccountStatus('Copie impossible.'))}>Copier le code</button><button className="generate-button" onClick={logout}>Se déconnecter</button></> : <form onSubmit={login}><p>Retrouve ta progression avec ton nom ou ton code de synchronisation.</p><input value={accountInput} onChange={event => setAccountInput(event.target.value)} placeholder="Nom ou code de synchronisation" aria-label="Nom ou code de synchronisation"/><button className="review-button" type="submit">Continuer</button></form>}<small>{accountStatus}</small></section>}<main className="layout">
      <aside className="sidebar"><div className="side-heading">PARCOURS</div><div className="project-selected"><span className="project-icon">⌘</span><div><strong>Linux Kernel</strong><small>Listes chaînées · C</small></div></div><div className="side-heading lessons-heading">EXERCICE</div>{exercises.map((item, index) => <button key={item.id} className={'lesson-selected lesson-button' + (item.id === exercise.id ? ' active' : '')} onClick={() => selectExercise(item.id)}><span>{String(index + 1).padStart(2, '0')}</span>{item.title}{completed.includes(item.id) ? ' ✓' : ''}</button>)}<button className="generate-button" onClick={() => generateExercise()} disabled={generating}>{generating ? 'Préparation…' : '+ Exercice suivant'}</button></aside>
      <section className="workspace">
        <div className="breadcrumb">PARCOURS <span>/</span> LINUX KERNEL <span>/</span> LISTES CHAÎNÉES</div>
        <div className="page-title"><div><div className="eyebrow">EXERCICE {String(exercises.findIndex(item => item.id === exercise.id) + 1).padStart(2, '0')} <span>•</span> C</div><h1>{exercise.title}</h1><p>Comprendre une fonction utilisée dans le noyau Linux.</p></div><span className="level">Fondamentaux</span></div>
        <div className="mobile-exercises"><label htmlFor="exercise-select">Exercice </label><select id="exercise-select" value={exercise.id} onChange={event => selectExercise(event.target.value)}>{exercises.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select><button className="generate-button" onClick={() => generateExercise()} disabled={generating}>+ Exercice</button></div><div className="panels"><section className="instructions"><div className="panel-heading">L’exercice</div><h2>{exercise.title}</h2><p>{exercise.lesson}</p><div className="task"><strong>À toi de jouer</strong><p>{exercise.objective}</p></div><button className="hint-button" onClick={() => setHint(!hint)}>{hint ? 'Masquer l’indice' : 'Afficher un indice'} <span>{hint ? '−' : '+'}</span></button>{hint && <p className="hint">{exercise.hint}</p>}<a className="source" href={exercise.sourceUrl} target="_blank" rel="noreferrer">Voir la source Linux v6.12 ↗</a><p className="source-note">Extrait adapté de <code>include/linux/list.h</code> · GPL-2.0</p></section>
        <section className="editor-panel"><div className="editor-header"><div><span className="file-dot"/> list.h <span className="file-tag">C</span></div><div><button onClick={() => navigator.clipboard.writeText(code).then(() => setFeedback('Code copié.')).catch(() => setFeedback('Copie impossible.'))}>Copier</button> <button onClick={() => { updateCode(exercise.initialCode); setFeedback(''); }}>Réinitialiser</button></div></div><label className="sr-only" htmlFor="editor">Éditeur de code C</label><textarea id="editor" className="editor" spellCheck="false" value={code} onChange={event => updateCode(event.target.value)} onKeyDown={event => { if (event.key === 'Tab') { event.preventDefault(); const target = event.currentTarget; const start = target.selectionStart; const end = target.selectionEnd; updateCode(code.slice(0, start) + '    ' + code.slice(end)); requestAnimationFrame(() => { target.selectionStart = target.selectionEnd = start + 4; }); } }} /><div className="editor-footer"><span>{account ? 'Sauvegarde et synchronisation' : 'Sauvegarde locale automatique'}</span><div className="editor-actions"><button className="run-button" onClick={runCode} disabled={running}>{running ? 'Exécution…' : 'Exécuter'}</button><button className="review-button" onClick={reviewCode} disabled={loading}>{loading ? 'Analyse en cours…' : 'Demander un retour'} <span>→</span></button></div></div>{consoleOutput && <pre className="console-output" aria-live="polite">{consoleOutput}</pre>}</section></div>
        <section className="feedback"><div className="feedback-top"><div><span className="mentor-icon">✳</span><strong>Mentor IA</strong><span className="mentor-label">PROPULSÉ PAR GMI CLOUD</span></div></div><p>{feedback || 'Quand tu as terminé, demande un retour sur ton code. Le mentor t’aidera à comprendre ta réponse.'}</p><div className="chat-messages" aria-live="polite">{chat.map((item, index) => <p key={index}><strong>{item.role === 'user' ? 'Toi' : 'Mentor'} · </strong>{item.text}</p>)}</div><form className="chat-form" onSubmit={sendMessage}><input value={message} onChange={event => setMessage(event.target.value)} placeholder="Pose une question sur cet exercice…" aria-label="Question au mentor" maxLength={2000}/><button className="review-button" type="submit" disabled={chatLoading || !message.trim()}>{chatLoading ? 'Envoi…' : 'Envoyer'}</button></form></section>
      </section>
    </main>
  </div>;
}
