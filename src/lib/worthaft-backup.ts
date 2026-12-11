import { scoreWorthaftGuess, WORTHAFT_ROW_START_KEY } from './worthaft-game-state';
import { computePlayerStats, parseWorthaftHistory, upsertWorthaftRecord, type WorthaftGameRecord } from './worthaft-player-stats';
import { EMPTY_WORTHAFT_STATS, parseWorthaftDailyGame, parseWorthaftStats, type SavedDailyGame } from './worthaft-saved-state';
import { normalizeWorthaftSettings, type WorthaftSettings } from './worthaft-settings';

export const WORTHAFT_BACKUP_MAX_BYTES = 2 * 1024 * 1024;
const MAX_RECORDS = 10000;
const MAX_COUNT = 1000000;
const MAX_ROW_MS = 86400000;
export const WORTHAFT_BACKUP_KEYS = {
  board: 'worthaft-daily-game',
  history: 'worthaft-history-v1',
  stats: 'worthaft-stats',
  settings: 'worthaft-settings',
  timer: WORTHAFT_ROW_START_KEY,
} as const;
const storageKeys = Object.values(WORTHAFT_BACKUP_KEYS);
type StorageKey = (typeof storageKeys)[number];
type StorageSnapshot = Record<StorageKey, string | null>;
type LocalStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Stats = typeof EMPTY_WORTHAFT_STATS;
type BackupData = { board: SavedDailyGame | null; history: WorthaftGameRecord[]; stats: Stats; settings: WorthaftSettings | null };
type BackupFile = BackupData & { format: 'worthaft-backup'; version: 1 };
// Einstellungen, die ein Backup weglassen darf, weil es sie bei Version 1
// noch nicht gab. Ein fehlender Wert darf die Datei weder ungültig machen
// noch die Wahl auf dem Zielgerät überschreiben.
const optionalSettingsKeys = ['desktopResultLayout', 'mobileResultLayout', 'hideKeyboard'] as const;
type OptionalSettingsKey = (typeof optionalSettingsKeys)[number];
const isOptionalSettingsKey = (key: string): key is OptionalSettingsKey =>
  optionalSettingsKeys.some(candidate => candidate === key);
type DecodedBackupData = BackupData & { absentSettingsKeys: OptionalSettingsKey[] };

type BackupError = 'format' | 'version' | 'size' | 'local' | 'changed' | 'write' | 'rollback';
type Failure = { ok: false; error: BackupError };
type Result<T> = { ok: true; value: T } | Failure;
type BoardPlan = 'adopt' | 'keep' | 'same' | 'incompatible' | 'old' | 'none';
export type WorthaftImportPlan = {
  before: StorageSnapshot;
  writes: Partial<StorageSnapshot>;
  board: BoardPlan;
  adoptedGuesses: number | null;
  newDays: number;
  conflicts: number;
  games: number;
  wins: number;
  settings: boolean;
};

const fail = (error: BackupError): Failure => ({ ok: false, error });
const success = <T>(value: T): Result<T> => ({ ok: true, value });
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isDate = (s: unknown): s is string => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const ms = Date.parse(s + 'T00:00:00Z');
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === s;
};
const isTime = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= MAX_ROW_MS;
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function cleanBoard(v: SavedDailyGame): SavedDailyGame {
  const { date, guesses, status, hotTip, hotTipUsed, jokerPosition, rowTimes } = v;
  const letterStatuses: SavedDailyGame['letterStatuses'] = {};
  const rank = { empty: 0, tbd: 0, absent: 1, present: 2, correct: 3 };
  for (const row of guesses) {
    row.statuses.forEach((tile, index) => {
      const letter = row.guess[index];
      if (rank[tile] > rank[letterStatuses[letter] ?? 'empty']) letterStatuses[letter] = tile;
    });
  }
  return {
    date, guesses: guesses.map(g => ({ guess: g.guess, statuses: g.statuses })), status, letterStatuses,
    hotTip: hotTip && { letter: hotTip.letter, attempt: hotTip.attempt }, hotTipUsed,
    jokerPosition: jokerPosition && { guessIndex: jokerPosition.guessIndex, letterIndex: jokerPosition.letterIndex },
    rowTimes,
  };
}

function validBoardShape(board: SavedDailyGame, today: string) {
  const { guesses, rowTimes, status, date, hotTip, jokerPosition } = board;
  if (!isDate(date) || date > today ||
      (rowTimes && (rowTimes.length > guesses.length || !rowTimes.every(isTime))) ||
      (hotTip?.attempt != null && hotTip.attempt > guesses.length + (status === 'playing' ? 1 : 0)) ||
      (jokerPosition && jokerPosition.guessIndex > guesses.length)) return false;
  const wonAt = guesses.findIndex(g => g.statuses.every(tile => tile === 'correct'));
  if (!guesses.every(g => g.statuses.every(tile => ['correct', 'present', 'absent'].includes(tile)))) return false;
  if (status === 'won') return guesses.length > 0 && wonAt === guesses.length - 1;
  return wonAt === -1 && (status === 'lost' ? guesses.length === 6 : guesses.length < 6);
}

function validHistory(raw: unknown, today: string) {
  if (!Array.isArray(raw) || raw.length > MAX_RECORDS) return null;
  const history = parseWorthaftHistory(JSON.stringify(raw));
  // The tolerant local parser filters duplicate/invalid records or clears
  // damaged timings; an import must instead acknowledge such data loss.
  if (history.length !== raw.length || !raw.every(row => isObject(row) && typeof row.date === 'string' &&
    row.date <= today && Array.isArray(row.rowTimes) && row.rowTimes.every(isTime) &&
    typeof row.guesses === 'number' && row.rowTimes.length <= row.guesses)) return null;
  return history;
}

function validStats(value: Stats) {
  return Object.values(value).every(n => Number.isSafeInteger(n) && n >= 0 && n <= MAX_COUNT)
    && value.wins <= value.games;
}

export function readWorthaftBackupFile(raw: string, today: string): Result<DecodedBackupData> {
  if (new TextEncoder().encode(raw).byteLength > WORTHAFT_BACKUP_MAX_BYTES) return fail('size');
  try {
    const data: unknown = JSON.parse(raw);
    if (!isObject(data) || data.format !== 'worthaft-backup') return fail('format');
    if (data.version !== 1) return fail('version');
    const history = validHistory(data.history, today);
    const stats = isObject(data.stats) &&
      Object.keys(EMPTY_WORTHAFT_STATS).every(key => typeof (data.stats as Record<string, unknown>)[key] === 'number')
      ? parseWorthaftStats(JSON.stringify(data.stats)) : null;
    const board = data.board === null ? null : parseWorthaftDailyGame(JSON.stringify(data.board));
    const rawSettings = data.settings;
    const settings = rawSettings === null ? null : normalizeWorthaftSettings(rawSettings);
    if (!history || !stats || !validStats(stats) ||
      (data.board !== null && (!board || !validBoardShape(board, today))) ||
      (rawSettings !== null && (!isObject(rawSettings) || !settings ||
        !Object.entries(settings).every(([key, value]) => rawSettings[key] === value ||
          (isOptionalSettingsKey(key) && !Object.prototype.hasOwnProperty.call(rawSettings, key)))))) return fail('format');
    // Version 1 was shipped before the layout fields and hideKeyboard existed.
    // Missing options must not overwrite the choices made on the destination device.
    const absentSettingsKeys = isObject(rawSettings)
      ? optionalSettingsKeys.filter(key => !Object.prototype.hasOwnProperty.call(rawSettings, key)) : [];
    return success({ board: board && cleanBoard(board), history, stats, settings, absentSettingsKeys });
  } catch { return fail('format'); }
}

function snapshot(storage: Pick<LocalStorage, 'getItem'>): StorageSnapshot {
  return Object.fromEntries(storageKeys.map(key => [key, storage.getItem(key)])) as StorageSnapshot;
}

function getLocalData(raw: StorageSnapshot, today: string): Result<BackupData> {
  try {
    const localHistory = raw[WORTHAFT_BACKUP_KEYS.history];
    const localStats = raw[WORTHAFT_BACKUP_KEYS.stats];
    const localBoard = raw[WORTHAFT_BACKUP_KEYS.board];
    const localSettings = raw[WORTHAFT_BACKUP_KEYS.settings];
    const history = localHistory === null ? [] : validHistory(JSON.parse(localHistory), today);
    const stats = localStats === null ? { ...EMPTY_WORTHAFT_STATS } : parseWorthaftStats(localStats);
    const board = parseWorthaftDailyGame(localBoard);
    const parsedSettings: unknown = localSettings === null ? null : JSON.parse(localSettings);
    if (!history || !stats || !validStats(stats) ||
      (localBoard !== null && (!board || !validBoardShape(board, today))) ||
      (localSettings !== null && !isObject(parsedSettings))) return fail('local');
    return success({
      board: board && cleanBoard(board), history, stats,
      settings: parsedSettings === null ? null : normalizeWorthaftSettings(parsedSettings),
    });
  } catch { return fail('local'); }
}

export function exportWorthaftBackup(storage: Pick<LocalStorage, 'getItem'>, today: string): Result<string> {
  try {
    const local = getLocalData(snapshot(storage), today);
    if (!local.ok) return local;
    const file: BackupFile = { format: 'worthaft-backup', version: 1, ...local.value };
    const raw = JSON.stringify(file);
    return new TextEncoder().encode(raw).byteLength <= WORTHAFT_BACKUP_MAX_BYTES ? success(raw) : fail('size');
  } catch { return fail('local'); }
}

function asHistoricBoard(board: SavedDailyGame | null): WorthaftGameRecord | null {
  if (!board || board.status === 'playing') return null;
  return { date: board.date, outcome: board.status, guesses: board.guesses.length, rowTimes: board.rowTimes ?? [] };
}

function knownResults(data: BackupData) {
  const board = asHistoricBoard(data.board);
  return board ? upsertWorthaftRecord(data.history, board) : data.history;
}

function resultCounts(history: WorthaftGameRecord[]) {
  const wins = history.filter(g => g.outcome === 'won').length;
  return { wins, losses: history.length - wins };
}

function anonymousTotals(data: BackupData, dated: WorthaftGameRecord[]) {
  const { wins, losses } = resultCounts(dated);
  return { wins: Math.max(0, data.stats.wins - wins), losses: Math.max(0, data.stats.games - data.stats.wins - losses) };
}

function compareBoards(local: SavedDailyGame | null, incoming: SavedDailyGame | null, today: string, solution: string): BoardPlan {
  if (!incoming) return 'none';
  if (incoming.date !== today) return 'old';
  if (!incoming.guesses.every(g => equal(g.statuses, scoreWorthaftGuess(g.guess, solution))) ||
     (incoming.hotTip?.letter && !solution.includes(incoming.hotTip.letter))) return 'incompatible';
  if (!local || local.date !== today) return 'adopt';
  if (equal(local, incoming)) return 'same';
  // Auto-advance only the same game path, never replace a different attempt,
  // disagreeing timing, or an already recorded hint.
  const isPrefix = local.status === 'playing' && local.guesses.length <= incoming.guesses.length &&
    local.guesses.every((g, index) => equal(g, incoming.guesses[index])) &&
    (local.rowTimes ?? []).every((n, index) => n === incoming.rowTimes?.[index]) &&
    (!local.hotTip || equal(local.hotTip, incoming.hotTip)) &&
    (!local.hotTipUsed || incoming.hotTipUsed) &&
    (!local.jokerPosition || equal(local.jokerPosition, incoming.jokerPosition));
  return isPrefix ? 'adopt' : 'keep';
}

export function prepareWorthaftImport(
  storage: Pick<LocalStorage, 'getItem'>, incoming: DecodedBackupData, today: string, solution: string,
): Result<WorthaftImportPlan> {
  try {
    const before = snapshot(storage);
    const read = getLocalData(before, today);
    if (!read.ok) return read;
    const local = read.value;
    let board = compareBoards(local.board, incoming.board, today, solution);
    const localToday = local.history.find(row => row.date === today);
    if (board === 'adopt' && localToday &&
        (incoming.board?.status !== localToday.outcome || incoming.board.guesses.length !== localToday.guesses)) board = 'keep';
    const retainedBoard = board === 'adopt' ? incoming.board : local.board;
    const localHistory = knownResults(local);
    const incomingHistory = knownResults(incoming);
    const merged = new Map(localHistory.map(row => [row.date, row]));
    let conflicts = 0;
    for (const row of incomingHistory) {
      const current = merged.get(row.date);
      if (row.date === today &&
        ((board !== 'adopt' && board !== 'same') || retainedBoard?.date !== today ||
          retainedBoard.status !== row.outcome || retainedBoard.guesses.length !== row.guesses)) {
        if (!equal(current, row)) conflicts++;
        continue;
      }
      if (!current) merged.set(row.date, row);
      else if (current.outcome !== row.outcome || current.guesses !== row.guesses ||
        !current.rowTimes.slice(0, row.rowTimes.length).every((n, i) => n === row.rowTimes[i])) conflicts++;
      else if (row.rowTimes.length > current.rowTimes.length) merged.set(row.date, row);
    }
    const history = [...merged.values()].sort((a, b) => a.date.localeCompare(b.date));
    const counts = resultCounts(history);
    // Undated legacy records cannot be de-duplicated. Treat them as overlapping
    // and preserve the larger remainder of each outcome, rather than summing.
    const localRemainder = anonymousTotals(local, localHistory);
    const importedRemainder = anonymousTotals(incoming, incomingHistory);
    const wins = counts.wins + Math.max(localRemainder.wins, importedRemainder.wins);
    const losses = counts.losses + Math.max(localRemainder.losses, importedRemainder.losses);
    const summary = computePlayerStats(history, today, { games: wins + losses, wins, streak: 0,
      maxStreak: Math.max(local.stats.maxStreak, incoming.stats.maxStreak) });
    const stats = { games: summary.played, wins: summary.wins, streak: summary.metrics.streak.value ?? 0,
      maxStreak: summary.longestStreak };
    if (history.length > MAX_RECORDS || !validStats(stats)) return fail('size');
    const restoredSettings = incoming.settings && normalizeWorthaftSettings({
      ...incoming.settings,
      ...Object.fromEntries(incoming.absentSettingsKeys.flatMap(key =>
        local.settings ? [[key, local.settings[key]]] : [])),
    });
    const settings = restoredSettings !== null && !equal(local.settings, restoredSettings);
    const writes: WorthaftImportPlan['writes'] = {};
    if (!equal(local.history, history)) writes[WORTHAFT_BACKUP_KEYS.history] = JSON.stringify(history);
    if (!equal(local.stats, stats)) writes[WORTHAFT_BACKUP_KEYS.stats] = JSON.stringify(stats);
    if (settings) writes[WORTHAFT_BACKUP_KEYS.settings] = JSON.stringify(restoredSettings);
    if (board === 'adopt') {
      writes[WORTHAFT_BACKUP_KEYS.board] = JSON.stringify(retainedBoard);
      writes[WORTHAFT_BACKUP_KEYS.timer] = null;
    }
    return success({ before, writes, board, adoptedGuesses: board === 'adopt' ? retainedBoard!.guesses.length : null,
      newDays: history.length - localHistory.length, conflicts, games: stats.games, wins: stats.wins, settings });
  } catch { return fail('local'); }
}

export function applyWorthaftImport(storage: LocalStorage, plan: WorthaftImportPlan, includeSettings: boolean): Result<null> {
  const changed: StorageKey[] = [];
  const write = (key: StorageKey, value: string | null) =>
    value === null ? storage.removeItem(key) : storage.setItem(key, value);
  try {
    if (!equal(snapshot(storage), plan.before)) return fail('changed');
    for (const key of storageKeys) {
      if (!includeSettings && key === WORTHAFT_BACKUP_KEYS.settings) continue;
      const next = plan.writes[key];
      if (next === undefined) continue;
      write(key, next);
      changed.push(key);
    }
    return success(null);
  } catch {
    let fullyRestored = true;
    for (const key of changed.reverse()) {
      try { write(key, plan.before[key]); } catch { fullyRestored = false; }
    }
    return fail(fullyRestored ? 'write' : 'rollback');
  }
}
