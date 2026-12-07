'use client';
import { useState } from 'react';
import { items, kinds, scoreOf, type Kind } from './data';
import styles from './quiz.module.css';

export function Quiz() {
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<(Kind | null)[]>(() => items.map(() => null));
  const finished = index >= items.length;
  const current = items[index];
  const picked = finished ? null : answers[index];

  const choose = (k: Kind) => {
    if (picked) return;
    setAnswers((a) => a.map((v, i) => (i === index ? k : v)));
  };
  const restart = () => { setIndex(0); setAnswers(items.map(() => null)); };

  if (finished) {
    const score = scoreOf(answers);
    return (
      <div className={styles.card}>
        <h2>Ergebnis: {score} von {items.length}</h2>
        <p className={styles.focus}>{score >= 6 ? 'Sehr gut. Sie erkennen die Unterschiede sicher.' : score >= 4 ? 'Solide. Ein Blick in den Ratgeber schärft die Unterscheidung.' : 'Kein Problem, die Grenzen sind wirklich fließend. Der Ratgeber hilft weiter.'}</p>
        <div className={styles.actions}><button type="button" onClick={restart}>Noch einmal</button></div>
      </div>
    );
  }

  return (
    <div className={styles.card}>
      <p className={styles.focus}>Frage {index + 1} von {items.length}</p>
      <p className={styles.twister}>{current.text}</p>
      <div role="group" aria-label="Antwort wählen" className={styles.levels}>
        {kinds.map((k) => (
          <button key={k} type="button" aria-pressed={picked === k} disabled={!!picked && picked !== k} onClick={() => choose(k)}>{k}</button>
        ))}
      </div>
      <div aria-live="polite">
        {picked && (
          <p className={styles.tip}>
            <strong>{picked === current.answer ? 'Richtig.' : `Nicht ganz. Gemeint war: ${current.answer}.`}</strong> {current.why}
          </p>
        )}
      </div>
      <div className={styles.actions}>
        <button type="button" disabled={!picked} onClick={() => setIndex((i) => i + 1)}>{index === items.length - 1 ? 'Ergebnis zeigen' : 'Nächste Frage'}</button>
      </div>
    </div>
  );
}
