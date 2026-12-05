import React, { useEffect, useState } from 'react';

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
function loadProgress() {
  try { const data = JSON.parse(localStorage.getItem(storageKey)); return data && Array.isArray(data.exercises) && data.exercises.length ? data : null; }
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
  const [generating, setGenerating] = useState(false);
  const [hint, setHint] = useState(false);
  const exercise = exercises.find(item => item.id === selectedId) || exercises[0];
  const code = codes[exercise.id] ?? exercise.initialCode;
  useEffect(() => { localStorage.setItem(storageKey, JSON.stringify({ exercises, selectedId, codes, completed })); }, [exercises, selectedId, codes, completed]);

  function updateCode(value) { setCodes(current => ({ ...current, [exercise.id]: value })); }
  function selectExercise(id) { setSelectedId(id); setFeedback(''); setHint(false); }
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
  async function reviewCode() {
    setLoading(true); setFeedback('');
    try {
      const response = await fetch('/api/code-lab/review', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, exerciseId: exercise.id, baseId: exercise.baseId, objective: exercise.objective }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Impossible de contacter le mentor.');
      setFeedback((result.correct ? 'Correct — ' : 'À revoir — ') + result.feedback);
      if (result.correct) {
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
    <header className="topbar"><div className="brand"><span className="brand-mark">Q</span><strong>Quantum Run</strong><span className="divider"/><span className="subbrand">Code Lab</span></div><span className="top-meta">APPRENDRE PAR LA PRATIQUE</span></header>
    <main className="layout">
      <aside className="sidebar"><div className="side-heading">PARCOURS</div><div className="project-selected"><span className="project-icon">⌘</span><div><strong>Linux Kernel</strong><small>Listes chaînées · C</small></div></div><div className="side-heading lessons-heading">EXERCICE</div>{exercises.map((item, index) => <button key={item.id} className={'lesson-selected lesson-button' + (item.id === exercise.id ? ' active' : '')} onClick={() => selectExercise(item.id)}><span>{String(index + 1).padStart(2, '0')}</span>{item.title}{completed.includes(item.id) ? ' ✓' : ''}</button>)}<button className="generate-button" onClick={generateExercise} disabled={generating}>{generating ? 'Préparation…' : '+ Exercice suivant'}</button></aside>
      <section className="workspace">
        <div className="breadcrumb">PARCOURS <span>/</span> LINUX KERNEL <span>/</span> LISTES CHAÎNÉES</div>
        <div className="page-title"><div><div className="eyebrow">EXERCICE {String(exercises.findIndex(item => item.id === exercise.id) + 1).padStart(2, '0')} <span>•</span> C</div><h1>{exercise.title}</h1><p>Comprendre une fonction utilisée dans le noyau Linux.</p></div><span className="level">Fondamentaux</span></div>
        <div className="panels"><section className="instructions"><div className="panel-heading">L’exercice</div><h2>{exercise.title}</h2><p>{exercise.lesson}</p><div className="task"><strong>À toi de jouer</strong><p>{exercise.objective}</p></div><button className="hint-button" onClick={() => setHint(!hint)}>{hint ? 'Masquer l’indice' : 'Afficher un indice'} <span>{hint ? '−' : '+'}</span></button>{hint && <p className="hint">{exercise.hint}</p>}<a className="source" href={exercise.sourceUrl} target="_blank" rel="noreferrer">Voir la source Linux v6.12 ↗</a><p className="source-note">Extrait adapté de <code>include/linux/list.h</code> · GPL-2.0</p></section>
        <section className="editor-panel"><div className="editor-header"><div><span className="file-dot"/> list.h <span className="file-tag">C</span></div><button onClick={() => { updateCode(exercise.initialCode); setFeedback(''); }}>Réinitialiser</button></div><label className="sr-only" htmlFor="editor">Éditeur de code C</label><textarea id="editor" className="editor" spellCheck="false" value={code} onChange={event => updateCode(event.target.value)} /><div className="editor-footer"><span>Sauvegarde locale automatique</span><button className="review-button" onClick={reviewCode} disabled={loading}>{loading ? 'Analyse en cours…' : 'Demander un retour'} <span>→</span></button></div></section></div>
        <section className="feedback"><div className="feedback-top"><div><span className="mentor-icon">✳</span><strong>Mentor IA</strong><span className="mentor-label">PROPULSÉ PAR GMI CLOUD</span></div></div><p>{feedback || 'Quand tu as terminé, demande un retour sur ton code. Le mentor t’aidera à comprendre ta réponse.'}</p></section>
      </section>
    </main>
  </div>;
}
