'use client';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Check, Eraser, Grid3X3, Pencil, Share2, Timer, Undo2 } from 'lucide-react';
import { GameHeader, GameSettingsButton } from '@/components/games/game-chrome';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { getScheduledSudoku, getSudokuDate, isSolvedSudoku, type DailySudoku, type SudokuMode } from '@/lib/daily-sudoku';
import { getSudokuHyperRegion, isSudokuPeer, isSudokuKnightPeer } from '@/lib/sudoku-constraints';
import { advanceSudokuClock, decodeSudoku, encodeSudoku, formatSudokuClock, moveSudoku, startSudoku, sudokuStorageKey, undoSudoku } from '@/lib/sudoku-play-state';
import mobileDialog from '@/components/games/mobile-game-dialog.module.css';
import styles from './sudoku.module.css';

const rules = {
  diagonal: { title: 'Diagonal', description: 'Auch auf beiden gelb markierten Diagonalen kommt jede Ziffer von 1 bis 9 genau einmal vor.' },
  hyper: { title: 'Hyper', description: 'Auch in den vier gepunktet markierten 3×3-Fenstern kommt jede Ziffer von 1 bis 9 genau einmal vor.' },
  knight: { title: 'Anti-Springer', description: 'Zwei Felder im Springerabstand dürfen nicht dieselbe Zahl haben: zwei Schritte in eine Richtung, dann einer im rechten Winkel. Wählst du ein Feld aus, zeigen goldene Ringe seine Springer-Nachbarn.' },
} as const;

const titles = {
  easy: 'Klassisch · Leicht',
  medium: 'Klassisch · Mittel',
  hard: 'Klassisch · Schwer',
  diagonal: rules.diagonal.title,
  hyper: rules.hyper.title,
  knight: rules.knight.title,
} satisfies Record<SudokuMode, string>;

const classicRule = 'In jeder Reihe, jeder Spalte und jedem 3×3-Block kommen die Ziffern 1 bis 9 genau einmal vor. Vorgegebene Zahlen bleiben stehen.';
const digits = Array.from({ length: 9 }, (_, i) => i + 1);
const rows = Array.from({ length: 9 }, (_, i) => i);
const puzzleNumber = (date: string) => date.slice(5).split('-').reverse().join('.');
function iconProps() { return { size: 18, 'aria-hidden': true } as const; }

export default function SudokuGame({ initialDate }: { initialDate: string }) {
  const [date, setDate] = useState(initialDate);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const puzzle = useMemo(() => getScheduledSudoku(date), [date]);
  const activeRule = puzzle.mode === 'diagonal' || puzzle.mode === 'hyper' || puzzle.mode === 'knight'
    ? rules[puzzle.mode].description : classicRule;

  useEffect(() => {
    const checkDate = () => setDate(getSudokuDate());
    checkDate();
    const interval = window.setInterval(checkDate, 15000);
    window.addEventListener('focus', checkDate);
    document.addEventListener('visibilitychange', checkDate);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', checkDate);
      document.removeEventListener('visibilitychange', checkDate);
    };
  }, []);

  return (
    <div className={styles.page}>
      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <GameHeader title="Sudoku" icon={<Grid3X3 />}>
          <DialogTrigger asChild><GameSettingsButton /></DialogTrigger>
        </GameHeader>
        <DialogContent className={`${styles.settings} ${mobileDialog.floating}`}>
          <DialogHeader className={styles.settingsHeader}>
            <DialogTitle>Sudoku-Einstellungen</DialogTitle>
            <DialogDescription className={styles.settingsDescription}>
              Jeden Tag ein Rätsel für alle. Schwierigkeit und Variante wechseln automatisch.
            </DialogDescription>
          </DialogHeader>
          <div className={styles.settingsBody}>
            <section className={styles.todaysRule} aria-labelledby="sudoku-todays-rule">
              <h3 id="sudoku-todays-rule">{titles[puzzle.mode]}</h3>
              <p>{activeRule}</p>
            </section>
            <details className={styles.rules}>
              <summary>So geht’s</summary>
              <p>{classicRule}</p>
              <p>Wähle ein Feld und setze eine Zahl. Notizen markieren mögliche Ziffern. „Prüfen“ zeigt Fehler, ohne die Lösung zu verraten.</p>
              <p>Mit Tastatur: Pfeiltasten zum Navigieren, 1–9 zum Eingeben, N für Notizen, Entf zum Löschen.</p>
            </details>
            <details className={styles.rules}>
              <summary>Die Varianten im Überblick</summary>
              <dl className={styles.variantGuide}>
                {Object.values(rules).map(rule => <div key={rule.title}><dt>{rule.title}</dt><dd>{rule.description}</dd></div>)}
              </dl>
            </details>
          </div>
        </DialogContent>
      </Dialog>
      <main className={styles.wrap}>
        <PlayBoard key={date} puzzle={puzzle} paused={settingsOpen} />
      </main>
    </div>
  );
}

function PlayBoard({ puzzle, paused }: { puzzle: DailySudoku; paused: boolean }) {
  const modeTitle = titles[puzzle.mode];
  const { givens, solution, date } = puzzle;
  const key = sudokuStorageKey(date, puzzle.mode);
  const [state, setState] = useState(() => startSudoku(givens));
  const [loaded, setLoaded] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);
  const [storageUncertain, setStorageUncertain] = useState(false);
  const [storageChange, setStorageChange] = useState(0);
  const lastSeenSave = useRef<string | null>(null);
  const [selected, setSelected] = useState(() => Math.max(0, givens.findIndex(cell => cell === 0)));
  const [notesMode, setNotesMode] = useState(false);
  const [wrongCells, setWrongCells] = useState<number[]>([]);
  const [notice, setNotice] = useState('');
  const [visible, setVisible] = useState(true);
  const cellRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const solved = isSolvedSudoku(state.cells, puzzle);
  const givenCount = givens.filter(Boolean).length;
  const target = 81 - givenCount;
  const filled = state.cells.filter(Boolean).length - givenCount;
  const selectedNumber = state.cells[selected];

  useEffect(() => {
    try {
      const saved = localStorage.getItem(key);
      lastSeenSave.current = saved;
      if (saved !== null) {
        const restored = decodeSudoku(saved, givens);
        if (restored) setState(restored);
        else setStorageUncertain(true);
      }
    } catch {
      setStorageFailed(true);
    }
    setLoaded(true);
    const onVisibility = () => setVisible(!document.hidden);
    onVisibility();
    document.addEventListener('visibilitychange', onVisibility);
    function onStorage(event: StorageEvent) {
      if (event.storageArea === localStorage && (event.key === key || event.key === null)) {
        setStorageChange(change => change + 1);
      }
    }
    window.addEventListener('storage', onStorage);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('storage', onStorage);
    };
  }, [givens, key, puzzle]);

  useEffect(() => {
    if (!loaded || storageFailed || storageUncertain) return;
    try {
      const saved = localStorage.getItem(key);
      // An account restore or another tab may have persisted progress since
      // this board was shown, even before a storage event reaches this tab.
      if (saved !== lastSeenSave.current) {
        const incoming = saved !== null ? decodeSudoku(saved, givens) : null;
        if (!incoming) {
          setStorageUncertain(true);
          return;
        }
        lastSeenSave.current = saved;
        setState(incoming);
        setWrongCells([]);
        setNotice('Gespeicherten Sudoku-Stand übernommen.');
        return;
      }
      if (!state.started) return;
      const next = encodeSudoku(state, givens);
      if (saved === next) return;
      // Preserve a completed board if a stale timer/input update is pending.
      const existing = saved !== null ? decodeSudoku(saved, givens) : null;
      if (existing && isSolvedSudoku(existing.cells, puzzle)) {
        if (!solved) setState(existing);
        return;
      }
      localStorage.setItem(key, next);
      lastSeenSave.current = next;
    } catch {
      setStorageFailed(true);
    }
  }, [givens, key, loaded, puzzle, solved, state, storageChange, storageFailed, storageUncertain]);

  useEffect(() => {
    if (!loaded || !visible || !state.started || solved || paused) return;
    let last = performance.now();
    const interval = window.setInterval(() => {
      if (document.hidden) return;
      const now = performance.now();
      const elapsed = Math.floor((now - last) / 1000);
      if (elapsed < 1) return;
      last += elapsed * 1000;
      setState(previous => isSolvedSudoku(previous.cells, puzzle) ? previous : advanceSudokuClock(previous, elapsed));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [loaded, paused, puzzle, solved, state.started, visible]);

  function enter(digit: number, index = selected) {
    if (!loaded || solved) return;
    if (givens[index]) { setNotice('Diese Zahl ist vorgegeben.'); return; }
    if (notesMode && digit && state.cells[index]) { setNotice('Lösche zuerst die Zahl, um hier Notizen zu setzen.'); return; }
    setWrongCells([]);
    setNotice('');
    setState(previous => moveSudoku(previous, givens, { index, digit, note: notesMode }));
  }

  function undo() {
    if (solved) return;
    setWrongCells([]);
    setNotice('Letzte Eingabe zurückgenommen.');
    setState(undoSudoku);
  }

  function check() {
    const wrong = state.cells.flatMap((digit, index) => digit && digit !== solution[index] ? [index] : []);
    setWrongCells(wrong);
    setNotice(wrong.length
      ? (wrong.length === 1 ? 'Ein Feld stimmt noch nicht.' : `${wrong.length} Felder stimmen noch nicht.`)
      : (filled > 0 ? 'Alle eingetragenen Zahlen stimmen.' : 'Trag zuerst eine Zahl ein.'));
  }

  async function share() {
    const message = `Sudoku ${puzzleNumber(date)}. · ${modeTitle} · ${formatSudokuClock(state.seconds)}\nhttps://paulikreisch.de/sudoku`;
    try {
      if (typeof navigator.share === 'function') { await navigator.share({ title: 'Sudoku des Tages', text: message }); return; }
      await navigator.clipboard.writeText(message);
      setNotice('Ergebnis kopiert.');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setNotice('Teilen ist in diesem Browser gerade nicht möglich.');
    }
  }

  function keyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.altKey || event.metaKey || event.ctrlKey) {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'z') { event.preventDefault(); undo(); }
      return;
    }
    const row = Math.floor(index / 9), col = index % 9;
    const movement: Record<string, number> = {
      ArrowUp: row > 0 ? index - 9 : index,
      ArrowDown: row < 8 ? index + 9 : index,
      ArrowLeft: col > 0 ? index - 1 : index,
      ArrowRight: col < 8 ? index + 1 : index,
      Home: row * 9,
      End: row * 9 + 8,
    };
    if (Object.prototype.hasOwnProperty.call(movement, event.key)) {
      event.preventDefault();
      cellRefs.current[movement[event.key]]?.focus();
    } else if (/^[1-9]$/.test(event.key)) {
      event.preventDefault(); enter(Number(event.key), index);
    } else if (['Backspace', 'Delete', '0'].includes(event.key)) {
      event.preventDefault(); enter(0, index);
    } else if (event.key.toLowerCase() === 'n') {
      event.preventDefault();
      if (!solved) setNotesMode(value => !value);
    }
  }

  function tile(index: number) {
    const row = Math.floor(index / 9), col = index % 9;
    const peer = isSudokuPeer(puzzle.mode, index, selected);
    const fixed = givens[index] !== 0;
    const diagonal = puzzle.mode === 'diagonal' ? (row === col && row + col === 8 ? 'both' : row === col ? 'down' : row + col === 8 ? 'up' : undefined) : undefined;
    const hyper = puzzle.mode === 'hyper' ? getSudokuHyperRegion(index) : -1;
    const knightPeer = puzzle.mode === 'knight' && isSudokuKnightPeer(index, selected);
    const value = state.cells[index];
    const notes = digits.filter(digit => (state.notes[index] & (1 << (digit - 1))) !== 0);
    const label = `Zeile ${row + 1}, Spalte ${col + 1}, ${value ? `Zahl ${value}${fixed ? ', vorgegeben' : ''}` : notes.length ? `Notizen ${notes.join(', ')}` : 'leer'}${diagonal ? ', Diagonale' : ''}${hyper >= 0 ? `, Hyper-Fenster ${hyper + 1}` : ''}${knightPeer ? ', Springer-Nachbar' : ''}${wrongCells.includes(index) ? ', Zahl stimmt nicht' : ''}`;
    return (
      <button key={index} ref={element => { cellRefs.current[index] = element; }} className={styles.tile} type="button" role="gridcell" tabIndex={selected === index ? 0 : -1}
        aria-label={label} aria-selected={selected === index} aria-readonly={fixed || solved}
        data-fixed={fixed || undefined} data-peer={peer || undefined} data-match={(value !== 0 && value === selectedNumber) || undefined}
        data-wrong={wrongCells.includes(index) || undefined} data-diagonal={diagonal}
        data-hyper={hyper >= 0 || undefined} data-knight-peer={knightPeer || undefined}
        data-rline={(row === 2 || row === 5) || undefined} data-cline={(col === 2 || col === 5) || undefined}
        onFocus={() => setSelected(index)} onClick={() => setSelected(index)} onKeyDown={event => keyDown(event, index)}
        >
        {value ? <span className={styles.digit}>{value}</span> : notes.length > 0 ? <span className={styles.notes} aria-hidden="true">{digits.map(digit => <span key={digit}>{notes.includes(digit) ? digit : ''}</span>)}</span> : null}
      </button>
    );
  }

  return (
      <section className={styles.boardShell} aria-label="Tagesrätsel lösen">
        <div className={styles.boardTop}>
          <div className={styles.boardMode}>{modeTitle}</div>
          <p className={styles.timer} role="timer" aria-label={`Spielzeit ${formatSudokuClock(state.seconds)}`}><Timer size={17} aria-hidden="true" /><span>{formatSudokuClock(state.seconds)}</span></p>
        </div>
        <p id="sudoku-controls" className="sr-only">Pfeiltasten zum Navigieren, 1–9 zum Eingeben, N für Notizen, Entf zum Löschen.</p>
        <div className={styles.board} role="grid" aria-label={`Sudoku-Spielfeld ${modeTitle}`} aria-describedby="sudoku-controls" data-testid="sudoku-board">
          {rows.map(row => <div key={row} role="row" className={styles.boardRow}>{rows.map(col => tile(row * 9 + col))}</div>)}
        </div>
        <div className={styles.keypad} role="group" aria-label="Ziffern eingeben">
          {digits.map(digit => <button key={digit} type="button" aria-label={`Zahl ${digit} eingeben`} onClick={() => enter(digit)} disabled={!loaded || solved}>{digit}</button>)}
        </div>
        <div className={styles.toolRow} role="group" aria-label="Spielwerkzeuge">
          <button type="button" aria-pressed={notesMode} disabled={solved} onClick={() => setNotesMode(value => !value)}><Pencil {...iconProps()} />Notizen</button>
          <button type="button" disabled={!state.previous.length || solved} onClick={undo}><Undo2 {...iconProps()} />Zurück</button>
          <button type="button" disabled={solved} onClick={() => enter(0)}><Eraser {...iconProps()} />Löschen</button>
          <button type="button" className={styles.primaryTool} disabled={!loaded || solved} onClick={check}><Check {...iconProps()} />Prüfen</button>
        </div>
        <p className={styles.message} role="status">{notice || (!solved && filled === target ? 'Das Feld ist voll. Prüfe, welche Zahlen noch nicht stimmen.' : '')}</p>
        {solved && <div className={styles.result}><h2>Gelöst!</h2><button className={styles.share} type="button" onClick={share}><Share2 {...iconProps()} />Ergebnis teilen</button></div>}
        {storageFailed && <p className={styles.storage} role="status">Dieser Browser speichert gerade nicht. Du kannst im offenen Tab weiterspielen.</p>}
        {storageUncertain && <p className={styles.storage} role="status">Der vorhandene Spielstand konnte nicht gelesen werden und bleibt unverändert. Züge in diesem Tab werden nicht gespeichert.</p>}
      </section>
  );
}
