import { getSudokuPuzzleVersion, type SudokuMode } from './daily-sudoku';

export const SUDOKU_CELL_COUNT = 81;
const ALL_NOTES = 0b111111111;
const MAX_SECONDS = 359999;
const MAX_UNDO = 160;

export type SudokuSnapshot = { cells: number[]; notes: number[] };
export type SudokuPlayState = SudokuSnapshot & { seconds: number; started: boolean; previous: SudokuSnapshot[] };
type SudokuMove = { index: number; digit: number; note: boolean };

export function sudokuStorageKey(date: string, mode: SudokuMode): string {
  return `paulik-reisch:sudoku:v${getSudokuPuzzleVersion(mode)}:${date}:${mode}`;
}

export function startSudoku(givens: readonly number[]): SudokuPlayState {
  return { cells: [...givens], notes: Array(SUDOKU_CELL_COUNT).fill(0), seconds: 0, started: false, previous: [] };
}

const integerIn = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;

function isNumberList(value: unknown, max: number): value is number[] {
  return Array.isArray(value) && value.length === SUDOKU_CELL_COUNT && value.every(n => integerIn(n, 0, max));
}

export function decodeSudoku(raw: string, givens: readonly number[]): SudokuPlayState | null {
  if (raw.length > 4096) return null;
  try {
    const saved: unknown = JSON.parse(raw);
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return null;
    const { puzzle, cells, notes, seconds, started } = saved as Record<string, unknown>;
    if (puzzle !== givens.join('') || !isNumberList(cells, 9) || !isNumberList(notes, ALL_NOTES)
      || !integerIn(seconds, 0, MAX_SECONDS) || typeof started !== 'boolean'
      || cells.some((digit, index) => givens[index] !== 0 && givens[index] !== digit)
      || notes.some((mask, index) => mask !== 0 && cells[index] !== 0)
      || (!started && (seconds !== 0 || notes.some(Boolean) || cells.some((n, i) => n !== givens[i])))) {
      return null;
    }
    return { cells, notes, seconds, started, previous: [] };
  } catch {
    // Invalid browser storage must not block opening a fresh board.
    return null;
  }
}

export function encodeSudoku(state: SudokuPlayState, givens: readonly number[]): string {
  return JSON.stringify({ puzzle: givens.join(''), cells: state.cells, notes: state.notes, seconds: state.seconds, started: state.started });
}

export function moveSudoku(state: SudokuPlayState, givens: readonly number[], move: SudokuMove): SudokuPlayState {
  const { index, digit, note } = move;
  if (!integerIn(index, 0, SUDOKU_CELL_COUNT - 1) || !integerIn(digit, 0, 9) || givens[index] !== 0) return state;
  if (note && digit !== 0 && state.cells[index] !== 0) return state;
  const cells = [...state.cells];
  const notes = [...state.notes];
  if (note && digit !== 0) {
    notes[index] ^= 1 << (digit - 1);
  } else {
    cells[index] = digit;
    notes[index] = 0;
  }
  if (cells[index] === state.cells[index] && notes[index] === state.notes[index]) return state;
  return { ...state, cells, notes, started: true, previous: [...state.previous.slice(-(MAX_UNDO - 1)), { cells: state.cells, notes: state.notes }] };
}

export function undoSudoku(state: SudokuPlayState): SudokuPlayState {
  const last = state.previous.at(-1);
  return last ? { ...state, ...last, previous: state.previous.slice(0, -1) } : state;
}

export function advanceSudokuClock(state: SudokuPlayState, seconds: number): SudokuPlayState {
  if (!state.started || seconds <= 0 || state.seconds >= MAX_SECONDS) return state;
  return { ...state, seconds: Math.min(MAX_SECONDS, state.seconds + seconds) };
}

export function formatSudokuClock(seconds: number): string {
  const clockPart = (n: number) => String(n).padStart(2, '0');
  if (seconds >= 3600) return `${Math.floor(seconds / 3600)}:${clockPart(Math.floor(seconds / 60) % 60)}:${clockPart(seconds % 60)}`;
  return `${clockPart(Math.floor(seconds / 60))}:${clockPart(seconds % 60)}`;
}
