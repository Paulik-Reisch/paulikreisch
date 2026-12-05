import { generatePuzzle, type Cell, type Puzzle, type Size } from '../bits-engine';
import { parseBitsState, serializeBitsState, type SavedBits } from '../bits-storage';
import { getDailySudoku, getSudokuDate, type SudokuMode } from '../daily-sudoku';
import { decodeSudoku, encodeSudoku, sudokuStorageKey } from '../sudoku-play-state';
import { parseWikiGame, serializeWikiGame } from '../wikiland-storage';
import { applyWorthaftImport, exportWorthaftBackup, prepareWorthaftImport, readWorthaftBackupFile, WORTHAFT_BACKUP_KEYS } from '../worthaft-backup';
import { computePlayerStats } from '../worthaft-player-stats';
import { cookieMirrorKey, stageCookieGameRestore } from './cookie-game-bridge';
import type { GameId } from './cloud-saves';

type LocalStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

const maxPayload = 150_000;
const maxSudokuDays = 350;
const sudokuModeKey = 'paulik-reisch:sudoku:mode:v1';
const sudokuPrefix = 'paulik-reisch:sudoku:v1:';
const sudokuModes = new Set<string>(['easy', 'medium', 'hard', 'diagonal']);
const sudokuKey = /^paulik-reisch:sudoku:v1:(\d{4}-\d{2}-\d{2}):(easy|medium|hard|diagonal)$/;
const bitsSeed = /^[A-Za-z0-9._-]{1,105}$/;
const version = 1;

type BitsData = { size: Size; seed: string; board: Cell[]; elapsed: number; hints: number; history: Cell[][]; completed: boolean };
type SudokuData = { mode: SudokuMode | null; saves: [string, string][] };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const fits = (value: string) => value.length <= maxPayload && new TextEncoder().encode(value).length <= maxPayload;
const envelope = (game: GameId, data: unknown) => JSON.stringify({ version, game, data });
const missingOrBroken = () => new Error('Games save is unavailable, corrupt or too large to sync.');

function decodeEnvelope(game: GameId, payload: string): unknown {
  if (!fits(payload)) return null;
  try {
    const value: unknown = JSON.parse(payload);
    return isObject(value) && value.game === game && value.version === version ? value.data : null;
  } catch { return null; }
}

const puzzles = new Map<string, Puzzle>();
function bitsPuzzle(size: Size, seed: string): Puzzle {
  const key = `${size}:${seed}`;
  const cached = puzzles.get(key);
  if (cached) return cached;
  const puzzle = generatePuzzle(size, seed);
  if (puzzles.size >= 8) puzzles.delete(puzzles.keys().next().value!);
  puzzles.set(key, puzzle);
  return puzzle;
}

function bitsData(saved: SavedBits): BitsData | null {
  const { size, id, givens, solution } = saved.puzzle;
  const prefix = `bits-v1-${size}-`;
  const seed = id.startsWith(prefix) ? id.slice(prefix.length) : '';
  if (!bitsSeed.test(seed)) return null;
  const rebuilt = bitsPuzzle(size, seed);
  if (rebuilt.givens.join(',') !== givens.join(',') || rebuilt.solution.join(',') !== solution.join(',')) return null;
  return { size, seed, board: saved.board, elapsed: saved.elapsed, hints: saved.hints, history: saved.history, completed: saved.completed };
}

const isCell = (value: unknown): value is Cell => value === -1 || value === 0 || value === 1;
const cellList = (value: unknown, length: number): value is Cell[] =>
  Array.isArray(value) && value.length === length && value.every(isCell);
function decodeBits(value: unknown): SavedBits | null {
  if (!isObject(value) || (value.size !== 4 && value.size !== 6 && value.size !== 8)
    || typeof value.seed !== 'string' || !bitsSeed.test(value.seed)) return null;
  const length = value.size * value.size;
  if (!cellList(value.board, length) || !Array.isArray(value.history) || value.history.length > 20
    || !value.history.every(board => cellList(board, length)) || typeof value.completed !== 'boolean'
    || typeof value.elapsed !== 'number' || !Number.isSafeInteger(value.elapsed)
    || typeof value.hints !== 'number' || !Number.isSafeInteger(value.hints)) return null;
  return parseBitsState(serializeBitsState({
    version: 1, puzzle: bitsPuzzle(value.size, value.seed), board: value.board, history: value.history,
    elapsed: value.elapsed, hints: value.hints, completed: value.completed,
  }));
}

function sanitizeSudokuSave(key: string, value: string, today: string): [string, string] | null {
  const match = sudokuKey.exec(key);
  if (!match || match[1] > today) return null;
  const mode = match[2] as SudokuMode;
  try {
    const { givens } = getDailySudoku(match[1], mode);
    const saved = decodeSudoku(value, givens);
    return saved?.started ? [sudokuStorageKey(match[1], mode), encodeSudoku(saved, givens)] : null;
  } catch { return null; }
}

function decodeSudokuData(value: unknown, today: string): SudokuData | null {
  if (!isObject(value) || !Array.isArray(value.saves) || value.saves.length > maxSudokuDays
    || (value.mode !== null && (typeof value.mode !== 'string' || !sudokuModes.has(value.mode)))) return null;
  const saves: SudokuData['saves'] = [];
  const seen = new Set<string>();
  for (const pair of value.saves) {
    if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== 'string' || typeof pair[1] !== 'string' || seen.has(pair[0])) return null;
    const valid = sanitizeSudokuSave(pair[0], pair[1], today);
    if (!valid) return null;
    saves.push(valid);
    seen.add(pair[0]);
  }
  saves.sort(([a], [b]) => a.localeCompare(b, 'en'));
  return { mode: value.mode as SudokuMode | null, saves };
}

function getSudokuData(storage: LocalStorage, today: string): SudokuData | null {
  const mode = storage.getItem(sudokuModeKey);
  const saves: SudokuData['saves'] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(sudokuPrefix)) continue;
    const raw = storage.getItem(key);
    if (raw === null) throw missingOrBroken();
    saves.push([key, raw]);
    if (saves.length > maxSudokuDays) throw missingOrBroken();
  }
  if (saves.length === 0 && mode === null) return null;
  const result = decodeSudokuData({ mode, saves }, today);
  if (!result) throw missingOrBroken();
  return result;
}

function decodedWorthaft(value: unknown, today: string) {
  if (!isObject(value) || value.board !== null) return null;
  const success = readWorthaftBackupFile(JSON.stringify(value), today);
  return success.ok && success.value.history.every(row => row.date < today) ? success.value : null;
}

function getWorthaftData(storage: LocalStorage, today: string) {
  const keys = WORTHAFT_BACKUP_KEYS;
  if ([keys.history, keys.stats, keys.settings].every(key => storage.getItem(key) === null)) return null;
  // Do not upload a guess grid, daily answer, hint or running timer.
  const source = { getItem: (key: string) => key === keys.board || key === keys.timer ? null : storage.getItem(key) };
  const exported = exportWorthaftBackup(source, today);
  if (!exported.ok) throw missingOrBroken();
  const checked = readWorthaftBackupFile(exported.value, today);
  if (!checked.ok) throw missingOrBroken();
  const { history, settings, stats } = checked.value;
  const past = history.filter(row => row.date < today);
  // Remove today's known result from the exported totals while retaining undated legacy results.
  const current = history.find(row => row.date === today);
  const wins = Math.max(0, stats.wins - (current?.outcome === 'won' ? 1 : 0));
  const games = Math.max(0, stats.games - (current ? 1 : 0));
  const summary = computePlayerStats(past, today, { wins, games, streak: 0, maxStreak: stats.maxStreak });
  if (summary.played === 0 && settings === null) return null;
  return { format: 'worthaft-backup', version, board: null, history: past, settings,
    stats: { games: summary.played, wins: summary.wins, streak: summary.metrics.streak.value ?? 0, maxStreak: summary.longestStreak } };
}

export function getLocalGameSaveFromStorage(game: GameId, storage: LocalStorage, today: string): string | null {
  if (game === 'worthaft' || game === 'sudoku') {
    const data = game === 'worthaft' ? getWorthaftData(storage, today) : getSudokuData(storage, today);
    if (!data) return null;
    const string = envelope(game, data);
    if (!fits(string)) throw missingOrBroken();
    return string;
  }
  const mirrored = storage.getItem(cookieMirrorKey(game));
  if (mirrored === null) return null;
  if (game === 'bits') {
    const saved = parseBitsState(mirrored);
    const data = saved && bitsData(saved);
    if (!data) throw missingOrBroken();
    return envelope(game, data);
  }
  const saved = parseWikiGame(mirrored);
  if (!saved) throw missingOrBroken();
  return envelope(game, serializeWikiGame(saved));
}

export function getLocalGameSave(game: GameId): string | null {
  return getLocalGameSaveFromStorage(game, window.localStorage, getSudokuDate());
}

export function validateLocalGameSave(game: GameId, payload: string, today = getSudokuDate()): boolean {
  const data = decodeEnvelope(game, payload);
  switch (game) {
    case 'worthaft': return decodedWorthaft(data, today) !== null;
    case 'sudoku': return decodeSudokuData(data, today) !== null;
    case 'bits': return decodeBits(data) !== null;
    case 'wikiland': return typeof data === 'string' && parseWikiGame(data) !== null;
  }
}

/** On failure, roll back initial keys in the reverse order, never touching unrelated storage. */
function writeSudokuData(storage: LocalStorage, data: SudokuData): boolean {
  const pending = [...data.saves];
  if (data.mode !== null) pending.push([sudokuModeKey, data.mode]);
  const changed: [string, string | null][] = [];
  try {
    for (const [key, newValue] of pending) {
      const current = storage.getItem(key);
      if (current === newValue) continue;
      storage.setItem(key, newValue);
      changed.push([key, current]);
    }
    return true;
  } catch {
    for (const [key, original] of changed.reverse()) {
      try { if (original === null) storage.removeItem(key); else storage.setItem(key, original); }
      catch { /* Continue restoring remaining keys, return failure to account UI. */ }
    }
    return false;
  }
}

export function restoreLocalGameSaveInStorage(game: GameId, payload: string, storage: LocalStorage, today: string): boolean {
  const data = decodeEnvelope(game, payload);
  if (game === 'worthaft') {
    const parsed = decodedWorthaft(data, today);
    if (!parsed) return false;
    // This sync format forbids any substitution of the current daily board.
    const plan = prepareWorthaftImport(storage, parsed, today, '');
    return plan.ok && applyWorthaftImport(storage, plan.value, true).ok;
  }
  if (game === 'sudoku') {
    const parsed = decodeSudokuData(data, today);
    return parsed !== null && writeSudokuData(storage, parsed);
  }
  if (game === 'bits') {
    const parsed = decodeBits(data);
    return parsed !== null && stageCookieGameRestore(storage, game, serializeBitsState(parsed));
  }
  const parsed = typeof data === 'string' ? parseWikiGame(data) : null;
  return parsed !== null && (parsed.mode === 'free' || parsed.date === today)
    && stageCookieGameRestore(storage, game, serializeWikiGame(parsed));
}

export function restoreLocalGameSave(game: GameId, payload: string): boolean {
  try {
    return restoreLocalGameSaveInStorage(game, payload, window.localStorage, getSudokuDate());
  } catch { return false; }
}
