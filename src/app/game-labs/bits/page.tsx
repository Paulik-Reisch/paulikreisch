'use client';

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Check, Lightbulb, LockKeyhole, Undo2 } from 'lucide-react';
import { getConflicts, getHint, isSolved, type Cell } from '@/lib/bits-engine';
import { getBitsDate, getDailyBitsKey, loadDailyBits, readDailyBitsProgress, saveDailyBits } from '@/lib/bits-daily';
import { BITS_HISTORY_LIMIT, type SavedBits } from '@/lib/bits-storage';
import mobileDialog from '@/components/games/mobile-game-dialog.module.css';
import styles from './bits.module.css';
import { GameHeader, GameSettingsButton } from '@/components/games/game-chrome';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';

function clock(seconds: number) {
  return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
}

export default function BitsPage() {
  const [game, setGame] = useState<SavedBits | null>(null);
  const [message, setMessage] = useState('');
  const [storageFailed, setStorageFailed] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [conflicts, setConflicts] = useState<number[]>([]);
  const [hintCell, setHintCell] = useState<number | null>(null);
  const [focused, setFocused] = useState(0);
  const active = useRef<{ day: string; game: SavedBits; unsavedMoves: boolean } | null>(null);
  const cells = useRef<(HTMLButtonElement | null)[]>([]);
  const helpButton = useRef<HTMLButtonElement>(null);
  const currentRound = useCallback(() => {
    const day = getBitsDate();
    if (active.current?.day === day) return active.current;
    const restored = loadDailyBits(day);
    active.current = { day, game: restored.game, unsavedMoves: false };
    setGame(restored.game);
    setStorageFailed(!restored.saved);
    setConflicts([]);
    setHintCell(null);
    setFocused(0);
    setMessage('');
    return active.current;
  }, []);

  const commit = useCallback((day: string, next: SavedBits, timerOnly = false) => {
    const unsavedMoves = active.current?.unsavedMoves || !timerOnly;
    const persisted = saveDailyBits(day, next, !unsavedMoves);
    active.current = { day, game: persisted.game, unsavedMoves: unsavedMoves && !persisted.saved };
    setGame(persisted.game);
    setStorageFailed(!persisted.saved);
  }, []);

  useEffect(() => {
    const refresh = () => { currentRound(); };
    const onStorage = (event: StorageEvent) => {
      const round = currentRound();
      if (event.key !== getDailyBitsKey(round.day)) return;
      const saved = readDailyBitsProgress(round.day, round.game.puzzle);
      if (!saved || (round.unsavedMoves && !saved.completed)) return;
      if (saved.board.some((value, index) => value !== round.game.board[index])) {
        setConflicts([]);
        setHintCell(null);
        setMessage('');
      }
      active.current = { day: round.day, game: saved, unsavedMoves: false };
      setGame(saved);
      setStorageFailed(false);
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', onStorage);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', onStorage);
    };
  }, [currentRound]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const previousDay = active.current?.day;
      const round = currentRound();
      if (round.day !== previousDay || round.game.completed || document.hidden || rulesOpen) return;
      commit(round.day, { ...round.game, elapsed: round.game.elapsed + 1 }, true);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [commit, currentRound, rulesOpen]);

  function playableRound() {
    const round = currentRound();
    // An event from an about-to-roll-over board must not act on the new puzzle.
    return round.game.puzzle.id === game?.puzzle.id ? round : null;
  }

  function updateCell(index: number, value: Cell, explanation?: string) {
    const round = playableRound();
    const game = round?.game;
    if (!round || !game || game.completed || game.puzzle.givens[index] !== -1 || game.board[index] === value) return;
    const board = [...game.board];
    board[index] = value;
    const completed = isSolved(board, game.puzzle.size);
    commit(round.day, { ...game, board, completed, history: [...game.history, game.board].slice(-BITS_HISTORY_LIMIT), hints: game.hints + (explanation ? 1 : 0) });
    setConflicts([]);
    setHintCell(explanation ? index : null);
    setMessage(explanation ?? '');
  }

  function undo() {
    const round = playableRound();
    const game = round?.game;
    if (!round || !game || !game.history.length || game.completed) return;
    commit(round.day, { ...game, board: game.history[game.history.length - 1], history: game.history.slice(0, -1) });
    setConflicts([]);
    setHintCell(null);
    setMessage('Letzter Zug zurückgenommen.');
  }

  function hint() {
    const game = playableRound()?.game;
    if (!game || game.completed) return;
    const next = getHint(game.board, game.puzzle);
    if (next) {
      updateCell(next.index, next.value, next.reason);
      setFocused(next.index);
      cells.current[next.index]?.focus();
    } else setMessage('Im Moment gibt es keinen weiteren Hinweis. Prüfe Deine Einträge.');
  }

  function check() {
    const game = playableRound()?.game;
    if (!game || game.completed) return;
    const found = getConflicts(game.board, game.puzzle.size);
    setConflicts(found);
    setHintCell(null);
    setMessage(found.length ? 'Hier widersprechen sich Einträge. Die markierten Felder verletzen eine Regel.' : 'Bisher kein Regelverstoß. Das ist noch keine Garantie für die Lösung.');
  }

  function onKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (!game) return;
    const size = game.puzzle.size;
    const row = Math.floor(index / size);
    const column = index % size;
    const target = event.key === 'ArrowRight' ? row * size + (column + 1) % size
      : event.key === 'ArrowLeft' ? row * size + (column + size - 1) % size
        : event.key === 'ArrowDown' ? ((row + 1) % size) * size + column
          : event.key === 'ArrowUp' ? ((row + size - 1) % size) * size + column : null;
    if (target !== null) {
      event.preventDefault();
      setFocused(target);
      cells.current[target]?.focus();
    } else if (['0', '1', 'Backspace', 'Delete'].includes(event.key)) {
      event.preventDefault();
      updateCell(index, event.key === '0' ? 0 : event.key === '1' ? 1 : -1);
    }
  }

  return (
    <div className={styles.page}>
      <GameHeader title="Bits" icon={<span className={styles.titleMark}><i>0</i><i>1</i></span>}>
        <GameSettingsButton ref={helpButton} onClick={() => setRulesOpen(true)} />
      </GameHeader>

      <main className={styles.main}>
        <p id="bits-controls" className="sr-only">Felder antippen: leer, 0, 1, leer. Pfeiltasten zum Navigieren, 0 und 1 zum Setzen, Entf zum Leeren. Felder mit Schloss sind vorgegeben.</p>
        <section className={styles.play} aria-label="Bits spielen">
            {game ? <>
              <div className={`${styles.board} ${game.completed ? styles.solved : ''}`} style={{ gridTemplateColumns: `repeat(${game.puzzle.size}, minmax(0, 1fr))` }} role="group" aria-label={`${game.puzzle.size} mal ${game.puzzle.size} Spielfeld`} aria-describedby="bits-controls">
                {game.board.map((cell, index) => {
                  const locked = game.puzzle.givens[index] !== -1;
                  const invalid = conflicts.includes(index);
                  return <button
                    key={`${game.puzzle.id}-${index}`}
                    ref={element => { cells.current[index] = element; }}
                    type="button"
                    tabIndex={focused === index ? 0 : -1}
                    aria-label={`Zeile ${Math.floor(index / game.puzzle.size) + 1}, Spalte ${index % game.puzzle.size + 1}: ${cell === -1 ? 'leer' : cell}${locked ? ', Vorgabe' : ''}${invalid ? ', Regelverstoß' : ''}`}
                    aria-disabled={locked || game.completed}
                    data-invalid={invalid || undefined}
                    onFocus={() => setFocused(index)}
                    onKeyDown={event => onKey(event, index)}
                    onClick={() => updateCell(index, cell === -1 ? 0 : cell === 0 ? 1 : -1)}
                    className={`${styles.cell} ${cell === 0 ? styles.zero : cell === 1 ? styles.one : styles.empty} ${locked ? styles.locked : ''} ${invalid ? styles.invalid : ''} ${hintCell === index ? styles.hinted : ''}`}
                  ><span>{cell === -1 ? '' : cell}</span>{locked && <LockKeyhole className={styles.lock} size={10} aria-hidden="true" />}{invalid && <span className={styles.errorMark} aria-hidden="true">!</span>}</button>;
                })}
              </div>
            </> : <div className={styles.loading}>Dein Rätsel entsteht …</div>}

            <div className={styles.tools}>
              <button type="button" onClick={undo} disabled={!game?.history.length || game.completed}><Undo2 size={18} aria-hidden="true" /><span>Zurück</span></button>
              <button type="button" onClick={hint} disabled={!game || game.completed}><Lightbulb size={18} aria-hidden="true" /><span>Hinweis</span></button>
              <button type="button" onClick={check} disabled={!game || game.completed}><Check size={18} aria-hidden="true" /><span>Prüfen</span></button>
            </div>
            <div className={`${styles.message} ${game?.completed ? styles.win : ''}`} role="status" aria-live="polite" aria-atomic="true">{game?.completed ? <><strong>Gelöst!</strong>Das nächste Rätsel startet um Mitternacht.</> : message}</div>
        </section>
        {storageFailed && <p className={styles.storageNotice} role="status">Speichern ist in diesem Browser nicht möglich. Du kannst spielen; beim Schließen geht der Fortschritt verloren.</p>}
      </main>

      <Dialog open={rulesOpen} onOpenChange={setRulesOpen}>
        <DialogContent className={`${styles.rulesDialog} ${mobileDialog.floating}`} onCloseAutoFocus={event => { event.preventDefault(); helpButton.current?.focus(); }}>
          <DialogHeader><DialogTitle className={styles.rulesTitle}>Bits-Einstellungen</DialogTitle><DialogDescription>Jeden Tag gibt es für alle dasselbe Rätsel.</DialogDescription></DialogHeader>
          <p className={styles.time}>Spielzeit: {game ? clock(game.elapsed) : '00:00'} · Hinweise: {game?.hints ?? 0}</p>
          <details className={styles.helpDetails}><summary>So geht’s</summary>
            <ol className={styles.rules}>
              <li><span className={styles.ruleNumber}>01</span><div><h3>Halbe, halbe.</h3><p>Jede Zeile und jede Spalte enthält gleich viele Nullen und Einsen.</p><div className={styles.example} aria-hidden="true"><i>0</i><b>1</b><b>1</b><i>0</i></div></div></li>
              <li><span className={styles.ruleNumber}>02</span><div><h3>Aller guten Dinge sind zwei.</h3><p>Drei gleiche Zeichen direkt nebeneinander oder untereinander sind tabu.</p><div className={`${styles.example} ${styles.badExample}`} aria-hidden="true"><i>0</i><i>0</i><i>0</i><span>×</span></div></div></li>
              <li><span className={styles.ruleNumber}>03</span><div><h3>Jede Reihe ein Original.</h3><p>Keine zwei Zeilen und keine zwei Spalten dürfen identisch sein.</p></div></li>
            </ol>
            <div className={styles.instructions}><h3>Einfach antippen.</h3><p>Leer → <strong>0</strong> → <strong>1</strong> → leer. Felder mit Schloss sind vorgegeben.</p><p>Mit Tastatur: Pfeiltasten zum Navigieren, <kbd>0</kbd> / <kbd>1</kbd> zum Setzen, <kbd>Entf</kbd> zum Leeren.</p></div>
          </details>
        </DialogContent>
      </Dialog>
    </div>
  );
}
