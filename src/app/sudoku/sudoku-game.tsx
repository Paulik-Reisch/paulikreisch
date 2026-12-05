'use client';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { ArrowDownLeft, ArrowLeft, ArrowUpRight, Check, ChevronDown, CircleHelp, Eraser, Gauge, Grid3X3, Pencil, RotateCcw, Share2, Timer, Undo2, X } from 'lucide-react';
import { Logo } from '@/components/ui/logo';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { getDailySudoku, getSudokuDate, isSolvedSudoku, type SudokuMode } from '@/lib/daily-sudoku';
import { advanceSudokuClock, decodeSudoku, encodeSudoku, formatSudokuClock, moveSudoku, startSudoku, sudokuStorageKey, undoSudoku } from '@/lib/sudoku-play-state';
import styles from './sudoku.module.css';

const modes = [
  { id: 'easy', title: 'Leicht', type: 'Klassisch', intro: 'Mehr vorgegebene Zahlen für einen entspannten Einstieg.' },
  { id: 'medium', title: 'Mittel', type: 'Klassisch', intro: 'Ein paar sichere Züge zum Start. Den Rest kombinierst du.' },
  { id: 'hard', title: 'Schwer', type: 'Klassisch', intro: 'Weniger Anhaltspunkte. Nutze Notizen, um Kandidaten zu vergleichen.' },
  { id: 'diagonal', title: 'Diagonal', type: 'Variante X', intro: 'Zusätzlich zu Reihen, Spalten und Blöcken enthalten beide markierten Diagonalen die Zahlen 1 bis 9.' },
] as const satisfies readonly { id: SudokuMode; title: string; type: string; intro: string }[];

const modeKey = 'paulik-reisch:sudoku:mode:v1';
const germanDate = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Berlin' });
const digits = Array.from({ length: 9 }, (_, i) => i + 1);
const rows = Array.from({ length: 9 }, (_, i) => i);
const puzzleNumber = (date: string) => date.slice(5).split('-').reverse().join('.');
type Puzzle = ReturnType<typeof getDailySudoku>;

function iconProps() { return { size: 18, 'aria-hidden': true } as const; }
function formatDate(date: string) { return germanDate.format(new Date(`${date}T12:00:00Z`)); }
function isMode(value: string | null): value is SudokuMode { return modes.some(mode => mode.id === value); }

export default function SudokuGame({ initialDate }: { initialDate: string }) {
  const [date, setDate] = useState(initialDate);
  const [mode, setMode] = useState<SudokuMode>('medium');
  const puzzle = useMemo(() => getDailySudoku(date, mode), [date, mode]);

  useEffect(() => {
    try {
      const previousMode = localStorage.getItem(modeKey);
      if (isMode(previousMode)) setMode(previousMode);
    } catch {
      // The chooser still works for the open page when storage is disabled.
    }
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

  function chooseMode(next: SudokuMode) {
    setMode(next);
    try { localStorage.setItem(modeKey, next); } catch {
      // The board itself shows a storage warning if local storage is unavailable.
    }
  }

  return (
    <main className={styles.page}>
      <div className={styles.wrap}>
        <header className={styles.nav}>
          <Link className={styles.brand} href="/" aria-label="Paulik & Reisch, Startseite"><Logo className={styles.logo} /><span>Paulik <b>&amp;</b> Reisch</span></Link>
          <Link className={styles.back} href="/games"><ArrowLeft {...iconProps()} /><span>Alle Spiele</span></Link>
        </header>
        <section className={styles.intro} aria-labelledby="sudoku-title">
          <div className={styles.heading}>
            <h1 id="sudoku-title">Sudoku<span>.</span></h1>
            <p>Neun Zahlen. Jeden Tag ein neues Rätsel.</p>
          </div>
          <div className={styles.day} role="group" aria-label={`Tagesrätsel für den ${formatDate(date)}`}>
            <span className={styles.dayGlyph} aria-hidden="true"><Grid3X3 size={24} strokeWidth={2.25}/></span>
            <div><span className={styles.dayLabel}>Tagesrätsel</span><time dateTime={date}>{formatDate(date)}</time></div>
          </div>
        </section>

        <div className={styles.modeSelector} role="group" aria-label="Rätselmodi">
          {modes.map((item, index) => (
            <button type="button" className={styles.modeButton} key={item.id} aria-pressed={mode === item.id} onClick={() => chooseMode(item.id)}>
              <span className={styles.modeIcon} aria-hidden="true">{item.id === 'diagonal' ? <ArrowDownLeft size={17} /> : `0${index + 1}`}</span>
              <span><span className={styles.modeTitle}>{item.title}</span><small>{item.type}</small></span>
            </button>
          ))}
        </div>

        <PlayBoard key={`${date}:${mode}`} puzzle={puzzle} />

        <footer className={styles.footer}>
          <span>Ein Spiel von Paulik &amp; Reisch</span>
          <Link href="/worthaft">Worthaft spielen <ArrowUpRight size={14} aria-hidden="true" /></Link>
        </footer>
      </div>
    </main>
  );
}

function PlayBoard({ puzzle }: { puzzle: Puzzle }) {
  const mode = modes.find(item => item.id === puzzle.mode) ?? modes[1];
  const { givens, solution, date } = puzzle;
  const key = sudokuStorageKey(date, puzzle.mode);
  const [state, setState] = useState(() => startSudoku(givens));
  const [loaded, setLoaded] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);
  const [storageUncertain, setStorageUncertain] = useState(false);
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
  const progress = target ? Math.round((filled / target) * 100) : 0;
  const selectedNumber = state.cells[selected];

  useEffect(() => {
    try {
      const saved = localStorage.getItem(key);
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
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [givens, key]);

  useEffect(() => {
    if (!loaded || storageFailed || storageUncertain) return;
    try {
      if (state.started) localStorage.setItem(key, encodeSudoku(state, givens));
      else localStorage.removeItem(key);
    } catch {
      setStorageFailed(true);
    }
  }, [givens, key, loaded, state, storageFailed, storageUncertain]);

  useEffect(() => {
    if (!loaded || !visible || !state.started || solved) return;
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
  }, [loaded, puzzle, solved, state.started, visible]);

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

  function reset() {
    setState(startSudoku(givens));
    setWrongCells([]);
    setNotesMode(false);
    setNotice('Das Rätsel wurde zurückgesetzt.');
    setStorageUncertain(false);
    setStorageFailed(false);
  }

  async function share() {
    const message = `Sudoku ${puzzleNumber(date)}. · ${mode.title} · ${formatSudokuClock(state.seconds)}\nhttps://paulikreisch.de/sudoku`;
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
    const focusRow = Math.floor(selected / 9), focusCol = selected % 9;
    const peer = row === focusRow || col === focusCol ||
      (Math.floor(row / 3) === Math.floor(focusRow / 3) && Math.floor(col / 3) === Math.floor(focusCol / 3));
    const fixed = givens[index] !== 0;
    const diagonal = puzzle.mode === 'diagonal' ? (row === col && row + col === 8 ? 'both' : row === col ? 'down' : row + col === 8 ? 'up' : undefined) : undefined;
    const value = state.cells[index];
    const notes = digits.filter(digit => (state.notes[index] & (1 << (digit - 1))) !== 0);
    const label = `Zeile ${row + 1}, Spalte ${col + 1}, ${value ? `Zahl ${value}${fixed ? ', vorgegeben' : ''}` : notes.length ? `Notizen ${notes.join(', ')}` : 'leer'}${diagonal ? ', Diagonale' : ''}${wrongCells.includes(index) ? ', Zahl stimmt nicht' : ''}`;
    return (
      <button key={index} ref={element => { cellRefs.current[index] = element; }} className={styles.tile} type="button" role="gridcell" tabIndex={selected === index ? 0 : -1}
        aria-label={label} aria-selected={selected === index} aria-readonly={fixed || solved}
        data-fixed={fixed || undefined} data-peer={peer || undefined} data-match={(value !== 0 && value === selectedNumber) || undefined}
        data-wrong={wrongCells.includes(index) || undefined} data-diagonal={diagonal}
        data-rline={(row === 2 || row === 5) || undefined} data-cline={(col === 2 || col === 5) || undefined}
        onFocus={() => setSelected(index)} onClick={() => setSelected(index)} onKeyDown={event => keyDown(event, index)}
        >
        {value ? <span className={styles.digit}>{value}</span> : notes.length > 0 ? <span className={styles.notes} aria-hidden="true">{digits.map(digit => <span key={digit}>{notes.includes(digit) ? digit : ''}</span>)}</span> : null}
      </button>
    );
  }

  return (
    <div className={styles.play}>
      <section className={styles.boardShell} aria-label="Tagesrätsel lösen">
        <div className={styles.boardTop}>
          <div className={styles.boardMode}><span className={styles.liveDot} aria-hidden="true" />{mode.title}<span className={styles.boardType}>{mode.type}</span></div>
          <p className={styles.timer} role="timer" aria-label={`Spielzeit ${formatSudokuClock(state.seconds)}`}><Timer size={17} aria-hidden="true" /><span>{formatSudokuClock(state.seconds)}</span></p>
        </div>
        <div className={styles.board} role="grid" aria-label={`Sudoku-Spielfeld ${mode.title}`} aria-describedby="sudoku-controls" data-testid="sudoku-board">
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
        <p className={styles.message} data-solved={solved || undefined} role="status">{notice || (solved ? 'Rätsel gelöst!' : filled === target ? 'Das Feld ist voll. Prüfe, welche Zahlen noch nicht stimmen.' : '')}</p>
      </section>

      <aside className={styles.rail}>
        <section className={styles.statusCard} aria-labelledby="sudoku-status-title">
          <div className={styles.statusTop}><Gauge size={23} strokeWidth={2.2} aria-hidden="true" /><h2 id="sudoku-status-title">{solved ? 'Gelöst!' : 'Dein Fortschritt'}</h2></div>
          <div className={styles.progressNumbers}><strong>{solved ? '100' : progress}<span>%</span></strong><span>{filled} von {target}<br />freien Feldern</span></div>
          <progress value={filled} max={Math.max(1, target)} aria-label="Ausgefüllte freie Felder" />
          <p className={styles.statusDetail}>{solved ? `Tagesrätsel gelöst in ${formatSudokuClock(state.seconds)}.` : mode.intro}</p>
          {solved && <button className={styles.share} type="button" onClick={share}><Share2 {...iconProps()} />Ergebnis teilen</button>}
        </section>

        {puzzle.mode === 'diagonal' && <section className={styles.variant} aria-labelledby="sudoku-variant-title"><X size={20} aria-hidden="true" /><div><h2 id="sudoku-variant-title">Das X zählt mit</h2><p>Auf jeder der beiden gelben Diagonalen steht jede Ziffer genau einmal.</p></div></section>}

        <details className={styles.rules}>
          <summary><CircleHelp size={20} aria-hidden="true" /><span>So geht’s</span><ChevronDown size={16} aria-hidden="true" /></summary>
          <p>In jeder Reihe, jeder Spalte und jedem 3×3-Block kommen die Ziffern 1 bis 9 genau einmal vor. Vorgegebene Zahlen bleiben stehen.</p>
          <p>Tippe auf ein Feld und wähle eine Ziffer. Mit Notizen kannst du mehrere mögliche Ziffern markieren. „Prüfen“ zeigt Fehler, verrät aber keine Lösung.</p>
        </details>
        <p id="sudoku-controls" className={styles.keyboardHint}>Tastatur: Pfeile zum Navigieren, 1–9 zum Eingeben, N für Notizen, Entf zum Löschen.</p>

        {(state.started || storageUncertain) && !solved && <AlertDialog>
          <AlertDialogTrigger asChild><button type="button" className={styles.reset}><RotateCcw size={15} aria-hidden="true" />Rätsel neu starten</button></AlertDialogTrigger>
          <AlertDialogContent className="max-w-[calc(100%-2rem)] sm:max-w-md">
            <AlertDialogHeader><AlertDialogTitle>Dieses Rätsel neu starten?</AlertDialogTitle><AlertDialogDescription>Deine Einträge, Notizen und Zeit für diese Schwierigkeit heute werden gelöscht. Andere Rätsel bleiben unverändert.</AlertDialogDescription></AlertDialogHeader>
            <AlertDialogFooter><AlertDialogCancel>Weiterspielen</AlertDialogCancel><AlertDialogAction onClick={reset}>Neu starten</AlertDialogAction></AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>}
        {storageFailed && <p className={styles.storage} role="status">Dieser Browser speichert gerade nicht. Du kannst im offenen Tab weiterspielen.</p>}
        {storageUncertain && <p className={styles.storage} role="status">Der alte Spielstand konnte nicht gelesen werden und bleibt unverändert. Starte dieses Rätsel bewusst neu, wenn du wieder speichern möchtest.</p>}
      </aside>
    </div>
  );
}
