import { getDailySudoku, getScheduledSudoku, isSolvedSudoku, type SudokuMode } from './daily-sudoku';
import { decodeSudoku, sudokuStorageKey } from './sudoku-play-state';
import { WORTHAFT_BACKUP_KEYS } from './worthaft-backup';
import { computePlayerStats, parseWorthaftHistory, type WorthaftPlayerStats } from './worthaft-player-stats';
import { parseWorthaftStats } from './worthaft-saved-state';

export const SUDOKU_STAT_MODES = {
  easy: 'Leicht', medium: 'Mittel', hard: 'Schwer', diagonal: 'Diagonal',
  hyper: 'Hyper', knight: 'Anti-Springer',
} as const satisfies Record<SudokuMode, string>;

type SudokuModeStats = { started: number; solved: number };
type SudokuStats = Record<SudokuMode, SudokuModeStats>;
type ReadStorage = Pick<Storage, 'getItem' | 'key' | 'length'>;

export type LocalGamesStats = {
  worthaft: WorthaftPlayerStats;
  sudoku: SudokuStats;
};

const sudokuKey = /^paulik-reisch:sudoku:v([12]):(\d{4}-\d{2}-\d{2}):([a-z]+)$/;

function isMode(value: string): value is SudokuMode {
  return Object.prototype.hasOwnProperty.call(SUDOKU_STAT_MODES, value);
}

function isDate(value: string): boolean {
  const ms = Date.parse(`${value}T00:00:00.000Z`);
  return !value.startsWith('0000-') && Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

export function readLocalGamesStats(storage: ReadStorage, today: string): LocalGamesStats {
  const counts: SudokuStats = {
    easy: { started: 0, solved: 0 }, medium: { started: 0, solved: 0 },
    hard: { started: 0, solved: 0 }, diagonal: { started: 0, solved: 0 },
    hyper: { started: 0, solved: 0 }, knight: { started: 0, solved: 0 },
  };
  const counted = new Set<string>();
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    const match = key?.match(sudokuKey);
    if (!match || counted.has(match[0])) continue;
    const [, version, date, mode] = match;
    if (!isMode(mode) || date > today || !isDate(date) || sudokuStorageKey(date, mode) !== match[0]) continue;
    if (version === '2' && getScheduledSudoku(date).mode !== mode) continue;
    const raw = storage.getItem(match[0]);
    if (raw === null) continue;
    const puzzle = getDailySudoku(date, mode);
    const saved = decodeSudoku(raw, puzzle.givens);
    if (!saved?.started) continue;
    counted.add(match[0]);
    counts[mode].started++;
    if (isSolvedSudoku(saved.cells, puzzle)) counts[mode].solved++;
  }
  const history = parseWorthaftHistory(storage.getItem(WORTHAFT_BACKUP_KEYS.history));
  const legacy = parseWorthaftStats(storage.getItem(WORTHAFT_BACKUP_KEYS.stats));
  return { worthaft: computePlayerStats(history, today, legacy ?? undefined), sudoku: counts };
}
