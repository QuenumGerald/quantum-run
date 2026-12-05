import React, { useState } from 'react';

const initialCode = `static inline void INIT_LIST_HEAD(struct list_head *list)
{
    WRITE_ONCE(list->next, list);
    // Initialise le pointeur précédent ici.
}`;
const source = 'https://github.com/torvalds/linux/blob/v6.12/include/linux/list.h#L27-L38';

export default function App() {
  const [code, setCode] = useState(() => localStorage.getItem('code-lab-linux-list') ?? initialCode);
  const [feedback, setFeedback] = useState('');
  const [loading, setLoading] = useState(false);
  const [hint, setHint] = useState(false);

  function updateCode(value) {
    setCode(value);
    localStorage.setItem('code-lab-linux-list', value);
  }

  async function reviewCode() {
    setLoading(true);
    setFeedback('');
    try {
      const response = await fetch('/api/code-lab/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Impossible de contacter le mentor.');
      setFeedback(result.feedback);
    } catch (error) {
      setFeedback(error.message);
    } finally {
      setLoading(false);
    }
  }

  return <div className="app-shell">
    <header className="topbar"><div className="brand"><span className="brand-mark">Q</span><strong>Quantum Run</strong><span className="divider"/><span className="subbrand">Code Lab</span></div><span className="top-meta">APPRENDRE PAR LA PRATIQUE</span></header>
    <main className="layout">
      <aside className="sidebar"><div className="side-heading">PARCOURS</div><div className="project-selected"><span className="project-icon">⌘</span><div><strong>Linux Kernel</strong><small>Listes chaînées · C</small></div></div><div className="side-heading lessons-heading">EXERCICE</div><div className="lesson-selected"><span>01</span> Initialiser une liste</div></aside>
      <section className="workspace">
        <div className="breadcrumb">PARCOURS <span>/</span> LINUX KERNEL <span>/</span> LISTES CHAÎNÉES</div>
        <div className="page-title"><div><div className="eyebrow">EXERCICE 01 <span>•</span> C</div><h1>Initialiser une liste</h1><p>Comprendre une fonction utilisée dans le noyau Linux.</p></div><span className="level">Fondamentaux</span></div>
        <div className="panels"><section className="instructions"><div className="panel-heading">L’exercice</div><h2>Une liste vide se pointe elle-même</h2><p>Dans le noyau Linux, une liste doublement chaînée utilise un élément qui pointe vers le suivant et le précédent. Quand la liste est vide, ces deux pointeurs désignent la tête de liste.</p><div className="task"><strong>À toi de jouer</strong><p>Complète la fonction pour que <code>prev</code> pointe aussi vers <code>list</code>, en utilisant <code>WRITE_ONCE</code>.</p></div><button className="hint-button" onClick={() => setHint(!hint)}>{hint ? 'Masquer l’indice' : 'Afficher un indice'} <span>{hint ? '−' : '+'}</span></button>{hint && <p className="hint">Inspire-toi de la ligne qui initialise <code>next</code>.</p>}<a className="source" href={source} target="_blank" rel="noreferrer">Voir la source Linux v6.12 ↗</a><p className="source-note">Extrait adapté de <code>include/linux/list.h</code> · GPL-2.0</p></section>
        <section className="editor-panel"><div className="editor-header"><div><span className="file-dot"/> list.h <span className="file-tag">C</span></div><button onClick={() => { updateCode(initialCode); setFeedback(''); }}>Réinitialiser</button></div><label className="sr-only" htmlFor="editor">Éditeur de code C</label><textarea id="editor" className="editor" spellCheck="false" value={code} onChange={event => updateCode(event.target.value)} /><div className="editor-footer"><span>Sauvegarde locale automatique</span><button className="review-button" onClick={reviewCode} disabled={loading}>{loading ? 'Analyse en cours…' : 'Demander un retour'} <span>→</span></button></div></section></div>
        <section className="feedback"><div className="feedback-top"><div><span className="mentor-icon">✳</span><strong>Mentor IA</strong><span className="mentor-label">PROPULSÉ PAR GMI CLOUD</span></div></div><p>{feedback || 'Quand tu as terminé, demande un retour sur ton code. Le mentor t’aidera à comprendre ta réponse.'}</p></section>
      </section>
    </main>
  </div>;
}
