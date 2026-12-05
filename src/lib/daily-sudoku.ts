import { getWorthaftDateString } from './worthaft-daily-word';
import type { SudokuMode } from './sudoku-constraints';
import { SUDOKU_TEMPLATES } from './sudoku-templates';
import { SUDOKU_VARIANT_TEMPLATES } from './sudoku-variant-templates';

export type { SudokuMode } from './sudoku-constraints';
export { countSudokuSolutions, rateSudoku } from './sudoku-constraints';

export type DailySudoku = {
  date: string;
  mode: SudokuMode;
  /** Row-major digits; zero is an empty cell. */
  givens: number[];
  /** Row-major completion of the same board. */
  solution: number[];
};

const SIDE = 9;
const CELL_COUNT = SIDE * SIDE;
const MILLISECONDS_PER_DAY = 86_400_000;
const MODE_OFFSETS: Record<SudokuMode, number> = { easy: 0, medium: 5, hard: 11, diagonal: 16, hyper: 0, knight: 3 };
const PUZZLE_BANK = { ...SUDOKU_TEMPLATES, ...SUDOKU_VARIANT_TEMPLATES };
// The calendar epoch and cycle are immutable once published. Add any new
// rotation as another future epoch, never reinterpret an existing date.
const ROTATION_START = '2026-12-06';
const ROTATION_V2 = [
  'hyper', 'medium', 'diagonal', 'easy', 'knight', 'hard', 'medium',
] as const satisfies readonly SudokuMode[];

export function getSudokuDate(date = new Date()): string {
  return getWorthaftDateString(date);
}

function getCalendarOrdinal(date: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith('0000-')) {
    throw new RangeError(`Invalid daily Sudoku date: ${date}`);
  }
  const timestamp = Date.parse(`${date}T00:00:00.000Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date) {
    throw new RangeError(`Invalid daily Sudoku date: ${date}`);
  }
  return timestamp / MILLISECONDS_PER_DAY;
}

export function getSudokuPuzzleVersion(mode: SudokuMode): 1 | 2 {
  return mode === 'hyper' || mode === 'knight' ? 2 : 1;
}

export function getScheduledSudoku(date: string): DailySudoku {
  const elapsed = getCalendarOrdinal(date) - getCalendarOrdinal(ROTATION_START);
  const mode = elapsed < 0 ? 'medium' : ROTATION_V2[elapsed % ROTATION_V2.length];
  return getDailySudoku(date, mode);
}

function makeRandom(date: string, mode: SudokuMode) {
  // Stable unsigned 32-bit arithmetic with a frozen salt per version. Never use
  // Math.random, locale order or the current time to select a daily puzzle.
  const text = `sudoku-v${getSudokuPuzzleVersion(mode)}:${mode}:${date}`;
  let state = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    state = Math.imul(state ^ text.charCodeAt(i), 0x01000193);
  }
  if (state === 0) state = 0x9e3779b9;
  return (limit: number) => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return Math.floor((state >>> 0) / 2 ** 32 * limit);
  };
}

type RandomIndex = ReturnType<typeof makeRandom>;

function shuffled(values: number[], random: RandomIndex): number[] {
  for (let i = values.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}

function classicAxis(random: RandomIndex): number[] {
  return shuffled([0, 1, 2], random)
    .flatMap(group => shuffled([0, 1, 2], random).map(within => group * 3 + within));
}

function classicPositions(random: RandomIndex): number[] {
  const rows = classicAxis(random);
  const columns = classicAxis(random);
  const transpose = random(2) === 1;
  return Array.from({ length: CELL_COUNT }, (_, index) => {
    const row = rows[Math.floor(index / SIDE)];
    const column = columns[index % SIDE];
    return transpose ? column * SIDE + row : row * SIDE + column;
  });
}

function squareSymmetryPositions(random: RandomIndex): number[] {
  // The eight square symmetries preserve classical boxes, diagonal and
  // Hyper regions, and the relative positions of all knight moves.
  const turns = random(4);
  const reflected = random(2) === 1;
  return Array.from({ length: CELL_COUNT }, (_, index) => {
    let row = Math.floor(index / SIDE);
    let column = index % SIDE;
    if (reflected) column = SIDE - 1 - column;
    for (let i = 0; i < turns; i++) {
      [row, column] = [column, SIDE - 1 - row];
    }
    return row * SIDE + column;
  });
}

export function getDailySudoku(date: string, mode: SudokuMode): DailySudoku {
  const ordinal = getCalendarOrdinal(date);
  if (!Object.prototype.hasOwnProperty.call(PUZZLE_BANK, mode)) {
    throw new RangeError(`Unknown daily Sudoku mode: ${mode}`);
  }
  const bank = PUZZLE_BANK[mode];
  const index = ((ordinal + MODE_OFFSETS[mode]) % bank.length + bank.length) % bank.length;
  const [givens, solution] = bank[index];

  const random = makeRandom(date, mode);
  const digits = [0, ...shuffled([1, 2, 3, 4, 5, 6, 7, 8, 9], random)];
  const positions = mode === 'diagonal' || getSudokuPuzzleVersion(mode) === 2
    ? squareSymmetryPositions(random) : classicPositions(random);
  const permute = (board: string) => positions.map(i => digits[board.charCodeAt(i) - 48]);
  return { date, mode, givens: permute(givens), solution: permute(solution) };
}

export function isSolvedSudoku(board: readonly number[], puzzle: DailySudoku): boolean {
  if (board.length !== CELL_COUNT || puzzle.solution.length !== CELL_COUNT ||
      puzzle.givens.length !== CELL_COUNT) return false;
  for (let i = 0; i < CELL_COUNT; i++) {
    const digit = board[i];
    if (!Number.isInteger(digit) || digit < 1 || digit > SIDE || digit !== puzzle.solution[i] ||
        (puzzle.givens[i] !== 0 && digit !== puzzle.givens[i])) return false;
  }
  return true;
}
