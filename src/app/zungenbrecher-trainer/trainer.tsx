'use client';
import { useEffect, useRef, useState } from 'react';
import { nextTwister, twisters } from './data';
import styles from './trainer.module.css';

export function Trainer() {
  const [level, setLevel] = useState<1 | 2 | 3>(1);
  const [index, setIndex] = useState(0);
  const [bpm, setBpm] = useState(60);
  const [running, setRunning] = useState(false);
  const [beat, setBeat] = useState(false);
  const [done, setDone] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const t = twisters[index];

  useEffect(() => {
    if (!running) return;
    timer.current = setInterval(() => setBeat((b) => !b), 60000 / bpm);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, [running, bpm]);

  const next = () => { setIndex((i) => nextTwister(level, i)); setBpm(60); setDone((d) => d + 1); };
  const pickLevel = (l: 1 | 2 | 3) => { setLevel(l); setIndex(nextTwister(l, -1)); setBpm(60); };

  return (
    <div className={styles.card}>
      <div role="group" aria-label="Schwierigkeit" className={styles.levels}>
        {([1, 2, 3] as const).map((l) => (
          <button key={l} type="button" aria-pressed={level === l} onClick={() => pickLevel(l)}>{['Leicht', 'Mittel', 'Schwer'][l - 1]}</button>
        ))}
      </div>
      <p className={styles.twister} aria-live="polite">{t.text}</p>
      <p className={styles.focus}>Übungsfokus: {t.focus}</p>
      <div className={styles.tempo}>
        <label htmlFor="bpm">Tempo: {bpm} Schläge pro Minute</label>
        <input id="bpm" type="range" min={40} max={160} step={10} value={bpm} onChange={(e) => setBpm(Number(e.target.value))} />
        <span className={`${styles.dot} ${running && beat ? styles.on : ''}`} aria-hidden="true" />
      </div>
      <div className={styles.actions}>
        <button type="button" onClick={() => setRunning((r) => !r)}>{running ? 'Taktgeber stoppen' : 'Taktgeber starten'}</button>
        <button type="button" onClick={() => setBpm((b) => Math.min(160, b + 20))}>Schneller</button>
        <button type="button" onClick={next}>Nächster Satz</button>
      </div>
      <p className={styles.tip}>Tipp: erst dreimal langsam, dann steigern. Wenn sich die Zunge verknotet, zurück zum langsamen Tempo. Geübt: {done}</p>
    </div>
  );
}
