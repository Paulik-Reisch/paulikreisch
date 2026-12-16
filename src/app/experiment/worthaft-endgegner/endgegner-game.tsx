'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { getWorthaftDateString } from '@/lib/worthaft-daily-word';
import { scoreWorthaftGuess } from '@/lib/worthaft-game-state';
import { getWorthaftKeyboardLetter } from '@/lib/worthaft-letters';
import {
  ENDGEGNER_ATTEMPTS, ENDGEGNER_STORAGE, ENDGEGNER_TIME, endgegnerStatus,
  getEndgegnerSolution, isEndgegnerGuess, parseEndgegner, remainingEndgegner,
  startEndgegner, submitEndgegner, type EndgegnerRound,
} from '@/lib/worthaft-endgegner';
import EndFire from './end-fire';
import { EndgegnerIcon } from './endgegner-icon';
import s from './endgegner.module.css';

const keyboard = ['QWERTZUIOPÜ', 'ASDFGHJKLÖÄ', '↵YXCVBNMẞ⌫'];
const resultText = { correct: 'richtige Stelle', present: 'falsche Stelle', absent: 'nicht im Wort' };
const priority = { absent: 1, present: 2, correct: 3 };
type TileResult = keyof typeof resultText;

function save(round: EndgegnerRound) {
  try { localStorage.setItem(ENDGEGNER_STORAGE, JSON.stringify(round)); } catch { /* Play remains available without storage. */ }
}

function load(day: string) {
  try { return parseEndgegner(localStorage.getItem(ENDGEGNER_STORAGE), day); } catch { return null; }
}

function timeText(ms: number) {
  const total = Math.ceil(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function EndgegnerResult({ outcome, solution }: { outcome: string; solution: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const panel = dialog.current;
    if (panel && !panel.open) panel.showModal();
  }, []);

  return (
    <>
      <button ref={trigger} type="button" className={s.resultTrigger}
        onClick={() => dialog.current?.showModal()}>Ergebnis anzeigen</button>
      <dialog ref={dialog} className={s.resultDialog} aria-labelledby="endgegner-result-title"
        aria-describedby="endgegner-result-copy" onClose={() => trigger.current?.focus({ preventScroll: true })}>
        <form method="dialog">
          <button type="submit" className={s.resultClose} aria-label="Ergebnis schließen">×</button>
        </form>
        <h2 id="endgegner-result-title">{outcome}</h2>
        <p id="endgegner-result-copy">Das Wort war <strong>{solution}</strong>. Morgen wird es noch heißer.</p>
      </dialog>
    </>
  );
}

export default function EndgegnerGame() {
  const [ready, setReady] = useState(false);
  const [round, setRound] = useState<EndgegnerRound | null>(null);
  const [draft, setDraft] = useState('');
  const [message, setMessage] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [now, setNow] = useState(0);
  const [ignitionRow, setIgnitionRow] = useState<number | null>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const clock = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const current = new Date();
    setRound(load(getWorthaftDateString(current)));
    setNow(current.getTime());
    setReady(true);
  }, []);

  const solution = round ? getEndgegnerSolution(round.day) : '';
  const status = round ? endgegnerStatus(round, solution, now) : 'idle';
  const playing = status === 'playing';
  const finished = status === 'won' || status === 'spent' || status === 'timeout';
  const remaining = !round ? ENDGEGNER_TIME : remainingEndgegner(round, now);
  const guesses = round?.guesses ?? [];

  const focusRow = Math.max(0, Math.min(ENDGEGNER_ATTEMPTS - 1, guesses.length - (finished && status !== 'timeout' ? 1 : 0)));
  useEffect(() => {
    const viewport = viewportRef.current;
    const row = viewport?.querySelector<HTMLElement>(`[data-row="${focusRow}"]`);
    if (!viewport || !row) return;
    const view = viewport.getBoundingClientRect();
    const rect = row.getBoundingClientRect();
    const shift = rect.top < view.top - 1 ? rect.top - view.top :
      rect.bottom > view.bottom + 1 ? rect.bottom - view.bottom : 0;
    if (shift) viewport.scrollBy({
      top: shift,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }, [focusRow]);

  useEffect(() => {
    if (!playing) return;
    const update = () => setNow(Date.now());
    const interval = window.setInterval(update, 200);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', update);
    };
  }, [playing]);

  useEffect(() => {
    const refresh = (storedEvent = false) => {
      const current = new Date();
      const day = getWorthaftDateString(current);
      if (storedEvent || (round && round.day !== day)) {
        const saved = load(day);
        if (!saved && (!round || round.day === day)) return;
        setRound(saved);
        setIgnitionRow(null);
        setDraft('');
        setMessage('');
        setAnnouncement('');
        setNow(current.getTime());
      }
    };
    const storage = (event: StorageEvent) => { if (event.key === ENDGEGNER_STORAGE) refresh(true); };
    const visible = () => refresh();
    const interval = window.setInterval(visible, 5_000);
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('storage', storage);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('storage', storage);
    };
  }, [round]);

  const start = () => {
    if (!ready || round) return;
    const current = new Date();
    const day = getWorthaftDateString(current);
    const saved = load(day);
    const next = saved ?? startEndgegner(day, current.getTime());
    setNow(current.getTime());
    setRound(next);
    if (!saved) save(next);
    clock.current?.focus();
  };

  const type = useCallback((key: string) => {
    if (!round || !playing) return;
    const at = Date.now();
    if (endgegnerStatus(round, solution, at) !== 'playing') { setNow(at); return; }
    if (key === '⌫') {
      setDraft(previous => previous.slice(0, -1));
      setMessage('');
    } else if (key === '↵') {
      const saved = load(round.day);
      if (saved && (round.deadline !== saved.deadline || round.guesses.join() !== saved.guesses.join())) {
        setRound(saved);
        setIgnitionRow(null);
        setNow(at);
        setDraft('');
        setMessage('Spielstand aus dem anderen Tab übernommen.');
        return;
      }
      if (draft.length !== 5) { setMessage('Du brauchst fünf Buchstaben.'); return; }
      if (!isEndgegnerGuess(draft)) { setMessage('Das Wort steht nicht in der Worthaft-Liste.'); return; }
      if (round.guesses.includes(draft)) { setMessage('Das Wort hast du schon versucht.'); return; }
      const next = submitEndgegner(round, draft, solution, at);
      if (next === round) return;
      setIgnitionRow(next.guesses.length - 1);
      setRound(next);
      setNow(at);
      save(next);
      const scored = scoreWorthaftGuess(draft, solution);
      setMessage('');
      setAnnouncement(`${draft}: ${scored.map((mark, i) => `${draft[i]} ${resultText[mark]}`).join(', ')}.`);
      setDraft('');
    } else {
      setDraft(previous => previous.length < 5 ? previous + key : previous);
      setMessage('');
    }
  }, [draft, playing, round, solution]);

  useEffect(() => {
    if (!playing) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
      if (event.target instanceof HTMLElement &&
        (event.target.isContentEditable || event.target.matches('input, textarea, select') ||
          (event.key === 'Enter' && event.target.closest('button, a')))) return;
      const key = event.key === 'Enter' ? '↵' : event.key === 'Backspace' ? '⌫' : getWorthaftKeyboardLetter(event.key);
      if (key) { event.preventDefault(); type(key); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [playing, type]);

  const marks: Record<string, TileResult> = {};
  const scored = guesses.map(guess => scoreWorthaftGuess(guess, solution));
  scored.forEach((row, r) => row.forEach((mark, col) => {
    const letter = guesses[r][col];
    if (!marks[letter] || priority[mark] > priority[marks[letter]]) marks[letter] = mark;
  }));
  const outcome = status === 'won' ? 'Endgegner besiegt' : status === 'timeout' ? 'Zeit abgelaufen' : 'Keine Versuche mehr';

  return (
    <main className={s.arena}>
      <div className={s.terrain} aria-hidden="true" />
      <EndFire className={s.fire} />
      <header className={s.header}>
        <div className={s.identity}><EndgegnerIcon className={s.sig} aria-hidden="true" focusable="false" /><strong>Worthaft</strong><span className={s.headerMode}>[Endgegner]</span></div>
        <span className={s.publisher}>Paulik &amp; Reisch</span>
      </header>
      <div className={s.layout}>
        <section className={s.intro} aria-labelledby="endgegner-title">
          <h1 id="endgegner-title">Worthaft <span>[Endgegner]</span></h1>
        </section>

        <section className={s.game} aria-label="Worthaft Endgegner spielen">
          <div className={s.hud} ref={clock} tabIndex={-1} aria-label="Spielstatus">
            <span>Versuche <strong>{guesses.length}<small> / {ENDGEGNER_ATTEMPTS}</small></strong></span>
            <div className={s.gauge} aria-hidden="true"><div style={{ width: `${100 * remaining / ENDGEGNER_TIME}%` }} /></div>
            <span className={s.time} data-urgent={playing && remaining <= 30_000}>Zeit <strong role="timer">{timeText(remaining)}</strong></span>
          </div>
          <div className={s.boardFrame}>
            <div ref={viewportRef} className={s.boardViewport} role="region" aria-label="Spielfeld, zwölf Zeilen, scrollbar" tabIndex={0}>
              <div className={s.board} data-idle={status === 'idle'}>
              {Array.from({ length: ENDGEGNER_ATTEMPTS }, (_, r) => {
                const guess = guesses[r];
                const editable = playing && r === guesses.length;
                const current = guess ?? (editable ? draft : '');
                return <div key={r} className={s.row} role="group" aria-label={`Versuch ${r + 1}`} data-active={editable} data-row={r}>
                  {Array.from({ length: 5 }, (_, c) => {
                    const mark = scored[r]?.[c];
                    return <span key={c} className={s.tile} data-mark={mark} data-ignite={mark === 'correct' && ignitionRow === r ? true : undefined} data-cursor={editable && c === current.length} aria-label={current[c] ? `${current[c]}${mark ? `, ${resultText[mark]}` : ''}` : 'Leer'}>
                      {current[c]}{mark && <small aria-hidden="true">{{ absent: '×', present: '~', correct: '✓' }[mark]}</small>}
                    </span>;
                  })}
                </div>;
              })}
              </div>
              <span className={s.scrollHint} aria-hidden="true"><span /> 12 Zeilen</span>
            </div>
            {status === 'idle' && <div className={s.gate}>
              <p>Die Uhr läuft erst, wenn du startest.</p>
              <button type="button" className={s.start} onClick={start} disabled={!ready}>Runde starten <span aria-hidden="true">↗</span></button>
              <small>Jeden Tag dasselbe Rätsel für alle.</small>
            </div>}
          </div>

          <div role="status" className={s.status}>{!finished && message}</div>
          {finished && round && <EndgegnerResult key={round.day} outcome={outcome} solution={solution} />}
          <span className={s.srOnly} role="status">{!finished && announcement}</span>
          <div className={s.keyboard} aria-label="Bildschirmtastatur">
            {keyboard.map(row => <div className={s.keys} key={row}>
              {[...row].map(key => <button key={key} type="button" data-mark={marks[key]} data-action={key === '↵' || key === '⌫'} disabled={!playing}
                aria-label={key === '↵' ? 'Wort prüfen' : key === '⌫' ? 'Buchstabe löschen' : `${key}${marks[key] ? `, ${resultText[marks[key]]}` : ''}`}
                onPointerDown={event => event.preventDefault()} onClick={() => type(key)}>{key}</button>)}
            </div>)}
          </div>
        </section>
      </div>
    </main>
  );
}
