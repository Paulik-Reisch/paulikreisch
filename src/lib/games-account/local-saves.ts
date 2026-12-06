import { getDailyBitsKey, getDailyBitsPuzzle } from '../bits-daily';
import type { Cell } from '../bits-engine';
import { parseBitsState, serializeBitsState, type SavedBits } from '../bits-storage';
import { getDailySudoku, getScheduledSudoku, getSudokuDate, type SudokuMode } from '../daily-sudoku';
import { decodeSudoku, encodeSudoku, sudokuStorageKey } from '../sudoku-play-state';
import { dailyArticle } from '../wikiland-engine';
import { decodeDailyWikiProgress, encodeDailyWikiProgress, parseWikiGame, wikiDayKey } from '../wikiland-storage';
import { applyWorthaftImport, exportWorthaftBackup, prepareWorthaftImport, readWorthaftBackupFile, WORTHAFT_BACKUP_KEYS } from '../worthaft-backup';
import { computePlayerStats } from '../worthaft-player-stats';
import type { GameId } from './cloud-saves';

type LocalStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
type DatedGame = Exclude<GameId, 'worthaft'>;
type DatedData = { saves: [string, string][]; mode?: SudokuMode | null };
type WireDatedData = DatedData & { game: DatedGame };
type SaveValue = { wire: string; local: string; placeholder?: boolean };
type Codec = {
  key: RegExp;
  version: 1 | 2;
  fromLocal: (key: string, raw: string, today: string) => SaveValue | null;
  fromWire: (key: string, raw: string, today: string) => SaveValue | null;
};

const maxPayload = 150_000;
const maxDatedSaves = 1_000;
const sudokuModeKey = 'paulik-reisch:sudoku:mode:v1';
const sudokuModes = new Set<unknown>(['easy', 'medium', 'hard', 'diagonal', 'hyper', 'knight']);
const sudokuKey = /^paulik-reisch:sudoku:v([12]):(\d{4}-\d{2}-\d{2}):([a-z]+)$/;
const wikiKey = /^pr_wikiland_v2:day:(\d{4}-\d{2}-\d{2})$/;
const bitsKey = /^pr-bits-daily-v1:(\d{4}-\d{2}-\d{2})$/;
const utf8 = new TextEncoder();
const wordKeys = WORTHAFT_BACKUP_KEYS;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const fits = (value: string) => value.length <= maxPayload && utf8.encode(value).length <= maxPayload;
const envelope = (game: GameId, data: unknown, version = 1) => JSON.stringify({ version, game, data });
const missingOrBroken = () => new Error('Games save is unavailable, corrupt or too large to sync.');
const alphabetical = ([a]: [string, string], [b]: [string, string]) => a < b ? -1 : a > b ? 1 : 0;

function asDate(date: string | undefined, today: string): date is string {
  if (!date || date.startsWith('0000-') || date > today) return false;
  const timestamp = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === date;
}

function readEnvelope(game: GameId, raw: string): { version: number; data: unknown } | null {
  if (!fits(raw)) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return isObject(value) && value.game === game && (value.version === 1 || value.version === 2)
      ? { version: value.version, data: value.data } : null;
  } catch { return null; }
}

function sudokuSave(key: string, raw: string, today: string): SaveValue | null {
  const match = sudokuKey.exec(key);
  if (!match) return null;
  const [, version, date, modeRaw] = match;
  if (!asDate(date, today) || !sudokuModes.has(modeRaw)) return null;
  const mode = modeRaw as SudokuMode;
  if (key !== sudokuStorageKey(date, mode) || (version === '2' && getScheduledSudoku(date).mode !== mode)) return null;
  const { givens } = getDailySudoku(date, mode);
  const saved = decodeSudoku(raw, givens);
  if (!saved?.started) return null;
  const canonical = encodeSudoku(saved, givens);
  return { wire: canonical, local: canonical };
}

function wikiFromLocal(key: string, raw: string, today: string): SaveValue | null {
  const date = wikiKey.exec(key)?.[1];
  if (!asDate(date, today)) return null;
  const game = decodeDailyWikiProgress(date, raw);
  const local = game && encodeDailyWikiProgress(game);
  if (!game || local === null) return null;
  // An open tab can persist a timer without a guess, hint or finished result.
  const placeholder = !game.guesses.length && !game.hints.length && !game.givenUp && !game.legacyWon;
  // Bind the saved guesses to the frozen article revision as well as the date.
  return { local, wire: JSON.stringify({ revision: dailyArticle(date).revisionId, progress: local }), placeholder };
}

function wikiFromWire(key: string, raw: string, today: string): SaveValue | null {
  const date = wikiKey.exec(key)?.[1];
  if (!asDate(date, today) || !fits(raw)) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return isObject(value) && value.revision === dailyArticle(date).revisionId && typeof value.progress === 'string'
      ? wikiFromLocal(key, value.progress, today) : null;
  } catch { return null; }
}

const packBits = (board: readonly Cell[]) => board.map(value => value === -1 ? '.' : String(value)).join('');
function unpackBits(value: unknown, length: number): Cell[] | null {
  if (typeof value !== 'string' || value.length !== length || /[^.01]/.test(value)) return null;
  return [...value].map(cell => cell === '.' ? -1 : cell === '0' ? 0 : 1);
}

function bitsProgress(state: SavedBits): SaveValue {
  const wire = JSON.stringify({
    puzzleId: state.puzzle.id, board: packBits(state.board), elapsed: state.elapsed, hints: state.hints,
    history: state.history.map(packBits), completed: state.completed,
  });
  const placeholder = !state.completed && !state.hints && !state.history.length &&
    state.board.every((cell, index) => cell === state.puzzle.givens[index]);
  return { wire, local: serializeBitsState(state), placeholder };
}

function bitsFromLocal(key: string, raw: string, today: string): SaveValue | null {
  const date = bitsKey.exec(key)?.[1];
  if (!asDate(date, today) || key !== getDailyBitsKey(date)) return null;
  const saved = parseBitsState(raw);
  if (!saved) return null;
  const puzzle = getDailyBitsPuzzle(date);
  if (saved.puzzle.id !== puzzle.id || saved.puzzle.size !== puzzle.size ||
    packBits(saved.puzzle.givens) !== packBits(puzzle.givens) ||
    packBits(saved.puzzle.solution) !== packBits(puzzle.solution)) return null;
  return bitsProgress(saved);
}

function bitsFromWire(key: string, raw: string, today: string): SaveValue | null {
  const date = bitsKey.exec(key)?.[1];
  if (!asDate(date, today) || key !== getDailyBitsKey(date) || !fits(raw)) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!isObject(value) || typeof value.elapsed !== 'number' || !Number.isSafeInteger(value.elapsed) ||
      typeof value.hints !== 'number' || typeof value.completed !== 'boolean' ||
      !Array.isArray(value.history) || value.history.length > 20) return null;
    const puzzle = getDailyBitsPuzzle(date);
    if (value.puzzleId !== puzzle.id) return null;
    const length = puzzle.givens.length;
    const board = unpackBits(value.board, length);
    const history = value.history.map(entry => unpackBits(entry, length));
    if (!board || !history.every((entry): entry is Cell[] => entry !== null)) return null;
    const restored = parseBitsState(serializeBitsState({
      version: 1, puzzle, board, history, elapsed: value.elapsed, hints: value.hints, completed: value.completed,
    }));
    return restored && bitsProgress(restored);
  } catch { return null; }
}

const dated: Record<DatedGame, Codec> = {
  sudoku: { key: sudokuKey, version: 1, fromLocal: sudokuSave, fromWire: sudokuSave },
  wikiland: { key: wikiKey, version: 2, fromLocal: wikiFromLocal, fromWire: wikiFromWire },
  bits: { key: bitsKey, version: 2, fromLocal: bitsFromLocal, fromWire: bitsFromWire },
};

function readDatedData(game: DatedGame, payload: string, today: string): WireDatedData | null {
  const wrapped = readEnvelope(game, payload);
  if (!wrapped) return null;
  const codec = dated[game];
  const { data } = wrapped;
  if (game === 'wikiland' && wrapped.version === 1 && typeof data === 'string') {
    // Migrate only old daily backups. Free games never become today's round.
    const save = parseWikiGame(data);
    const local = save && encodeDailyWikiProgress(save);
    if (!save || !local) return null;
    const key = wikiDayKey(save.date);
    const verified = wikiFromLocal(key, local, today);
    return verified && { game, saves: [[key, verified.wire]] };
  }
  if (wrapped.version !== codec.version || !isObject(data) ||
    !Array.isArray(data.saves) || data.saves.length > maxDatedSaves) return null;
  const mode = data.mode;
  if (game === 'sudoku' && mode !== undefined && mode !== null && !sudokuModes.has(mode)) return null;
  const saves: DatedData['saves'] = [];
  const seen = new Set<string>();
  for (const pair of data.saves) {
    if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== 'string' || typeof pair[1] !== 'string' ||
      seen.has(pair[0])) return null;
    const valid = codec.fromWire(pair[0], pair[1], today);
    if (!valid) return null;
    seen.add(pair[0]);
    saves.push([pair[0], valid.wire]);
  }
  return { game, saves: saves.sort(alphabetical), ...(game === 'sudoku' ? { mode: (mode ?? null) as SudokuMode | null } : {}) };
}

function localDatedData(game: DatedGame, storage: LocalStorage, today: string): DatedData | null {
  const codec = dated[game];
  const saves: DatedData['saves'] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key || !codec.key.test(key)) continue;
    const raw = storage.getItem(key);
    const verified = raw !== null && codec.fromLocal(key, raw, today);
    if (!verified) throw missingOrBroken();
    if (verified.placeholder) continue;
    if (saves.length === maxDatedSaves) throw missingOrBroken();
    saves.push([key, verified.wire]);
  }
  const mode = game === 'sudoku' ? storage.getItem(sudokuModeKey) : null;
  if (mode !== null && !sudokuModes.has(mode)) throw missingOrBroken();
  if (!saves.length && mode === null) return null;
  return { saves: saves.sort(alphabetical), ...(game === 'sudoku' ? { mode: mode as SudokuMode | null } : {}) };
}

function decodedWorthaft(payload: string, today: string) {
  const wrapped = readEnvelope('worthaft', payload);
  if (wrapped?.version !== 1 || !isObject(wrapped.data) || wrapped.data.board !== null) return null;
  const success = readWorthaftBackupFile(JSON.stringify(wrapped.data), today);
  return success.ok && success.value.history.every(row => row.date < today) ? success.value : null;
}

function getWorthaftData(storage: Pick<LocalStorage, 'getItem'>, today: string) {
  if ([wordKeys.history, wordKeys.stats, wordKeys.settings].every(key => storage.getItem(key) === null)) return null;
  const source = { getItem: (key: string) => key === wordKeys.board || key === wordKeys.timer ? null : storage.getItem(key) };
  const exported = exportWorthaftBackup(source, today);
  if (!exported.ok) throw missingOrBroken();
  const checked = readWorthaftBackupFile(exported.value, today);
  if (!checked.ok) throw missingOrBroken();
  const { history, settings, stats } = checked.value;
  const past = history.filter(row => row.date < today);
  const current = history.find(row => row.date === today);
  const wins = Math.max(0, stats.wins - (current?.outcome === 'won' ? 1 : 0));
  const games = Math.max(0, stats.games - (current ? 1 : 0));
  const summary = computePlayerStats(past, today, { wins, games, streak: 0, maxStreak: stats.maxStreak });
  if (summary.played === 0 && settings === null) return null;
  return { format: 'worthaft-backup', version: 1, board: null, history: past, settings,
    stats: { games: summary.played, wins: summary.wins, streak: summary.metrics.streak.value ?? 0, maxStreak: summary.longestStreak } };
}

export function getLocalGameSaveFromStorage(game: GameId, storage: LocalStorage, today: string): string | null {
  const data = game === 'worthaft' ? getWorthaftData(storage, today) : localDatedData(game, storage, today);
  if (!data) return null;
  const payload = envelope(game, data, game === 'worthaft' ? 1 : dated[game].version);
  if (!fits(payload)) throw missingOrBroken();
  return payload;
}

export function getLocalGameSave(game: GameId): string | null {
  return getLocalGameSaveFromStorage(game, window.localStorage, getSudokuDate());
}

export function validateLocalGameSave(game: GameId, payload: string, today = getSudokuDate()): boolean {
  return game === 'worthaft' ? decodedWorthaft(payload, today) !== null : readDatedData(game, payload, today) !== null;
}

type Applied = { ok: true; added: number; conflicts: number };
type Failure = { ok: false; reason: 'invalid' | 'size' | 'write' | 'rollback' };
type TransferResult = Applied | Failure;
type Upload = (Applied & { payload: string }) | Failure;
type Write = { key: string; value: string; before: string | null };

function backupSettingsConflict(current: unknown, incoming: unknown): number {
  return current !== null && incoming !== null && JSON.stringify(current) !== JSON.stringify(incoming) ? 1 : 0;
}

/** Write into empty or timer-only slots, without overwriting a later move from another tab. */
function writeTransfer(storage: LocalStorage, writes: Write[], conflicts: number): TransferResult {
  const applied: Write[] = [];
  try {
    for (const write of writes) {
      // A late incoming write from another tab is a conflict, not a reason to rewind it.
      const current = storage.getItem(write.key);
      if (current === write.value) continue;
      if (current !== write.before) {
        conflicts++;
        continue;
      }
      storage.setItem(write.key, write.value);
      applied.push(write);
      if (storage.getItem(write.key) !== write.value) throw missingOrBroken();
    }
    return { ok: true, added: applied.length, conflicts };
  } catch {
    let rolledBack = true;
    for (const { key, value, before } of applied.reverse()) {
      try {
        if (storage.getItem(key) === value) {
          if (before === null) storage.removeItem(key);
          else storage.setItem(key, before);
          if (storage.getItem(key) !== before) rolledBack = false;
        }
      } catch { rolledBack = false; }
    }
    return { ok: false, reason: rolledBack ? 'write' : 'rollback' };
  }
}

export function applyCloudGameSaveInStorage(game: GameId, payload: string, storage: LocalStorage, today: string): TransferResult {
  if (game === 'worthaft') {
    const incoming = decodedWorthaft(payload, today);
    if (!incoming) return { ok: false, reason: 'invalid' };
    const plan = prepareWorthaftImport(storage, incoming, today, '');
    if (!plan.ok) return { ok: false, reason: 'invalid' };
    const keepSettings = plan.value.before[wordKeys.settings] !== null;
    const restored = applyWorthaftImport(storage, plan.value, !keepSettings);
    if (!restored.ok) return { ok: false, reason: restored.error === 'rollback' ? 'rollback' : 'write' };
    return { ok: true, added: plan.value.newDays, conflicts: plan.value.conflicts + (keepSettings && plan.value.settings ? 1 : 0) };
  }
  const parsed = readDatedData(game, payload, today);
  if (!parsed) return { ok: false, reason: 'invalid' };
  try {
    let conflicts = 0;
    const writes: Write[] = [];
    for (const [key, wire] of parsed.saves) {
      const current = storage.getItem(key);
      const existing = current === null ? null : dated[game].fromLocal(key, current, today);
      const save = dated[game].fromWire(key, wire, today);
      if (!save) return { ok: false, reason: 'invalid' };
      if (existing?.wire === wire) continue;
      if (current === null || (existing?.placeholder && !save.placeholder)) {
        writes.push({ key, value: save.local, before: current });
      } else if (!save.placeholder) conflicts++;
    }
    if (game === 'sudoku' && parsed.mode) {
      const current = storage.getItem(sudokuModeKey);
      if (current === null) writes.push({ key: sudokuModeKey, value: parsed.mode, before: current });
      else if (current !== parsed.mode) conflicts++;
    }
    return writeTransfer(storage, writes, conflicts);
  } catch { return { ok: false, reason: 'write' }; }
}

export function applyCloudGameSave(game: GameId, payload: string): TransferResult {
  try {
    return applyCloudGameSaveInStorage(game, payload, window.localStorage, getSudokuDate());
  } catch { return { ok: false, reason: 'write' }; }
}

export function restoreLocalGameSaveInStorage(game: GameId, payload: string, storage: LocalStorage, today: string): boolean {
  return applyCloudGameSaveInStorage(game, payload, storage, today).ok;
}

/** Cloud upload is a non-destructive union into the revision explicitly shown to the player. */
export function mergeGamesUpload(game: GameId, incomingPayload: string, currentPayload: string | null, today = getSudokuDate()): Upload {
  if (game === 'worthaft') {
    const incoming = decodedWorthaft(incomingPayload, today);
    const current = currentPayload ? decodedWorthaft(currentPayload, today) : null;
    if (!incoming || (currentPayload && !current)) return { ok: false, reason: 'invalid' };
    if (!current) return { ok: true, payload: incomingPayload, added: incoming.history.length, conflicts: 0 };
    const values = new Map<string, string>([
      [wordKeys.history, JSON.stringify(current.history)],
      [wordKeys.stats, JSON.stringify(current.stats)],
    ]);
    if (current.settings !== null) values.set(wordKeys.settings, JSON.stringify(current.settings));
    const sandbox = { getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); }, removeItem: (key: string) => { values.delete(key); } };
    const plan = prepareWorthaftImport(sandbox, incoming, today, '');
    if (!plan.ok) return { ok: false, reason: 'invalid' };
    const merged = applyWorthaftImport(sandbox, plan.value, current.settings === null);
    if (!merged.ok) return { ok: false, reason: 'invalid' };
    const payload = envelope(game, {
      format: 'worthaft-backup', version: 1, board: null,
      history: JSON.parse(sandbox.getItem(wordKeys.history) ?? '[]'),
      stats: JSON.parse(sandbox.getItem(wordKeys.stats) ?? 'null'),
      settings: JSON.parse(sandbox.getItem(wordKeys.settings) ?? 'null'),
    });
    if (!fits(payload)) return { ok: false, reason: 'size' };
    if (!decodedWorthaft(payload, today)) return { ok: false, reason: 'invalid' };
    return { ok: true, payload, added: plan.value.newDays,
      conflicts: plan.value.conflicts + backupSettingsConflict(current.settings, incoming.settings) };
  }
  const incoming = readDatedData(game, incomingPayload, today);
  const current = currentPayload ? readDatedData(game, currentPayload, today) : null;
  if (!incoming || (currentPayload && !current)) return { ok: false, reason: 'invalid' };
  const versions = new Map(current?.saves ?? []);
  let conflicts = current?.mode && incoming.mode && current.mode !== incoming.mode ? 1 : 0;
  let added = 0;
  for (const [key, wire] of incoming.saves) {
    const prior = versions.get(key);
    if (prior === wire) continue;
    const save = dated[game].fromWire(key, wire, today);
    if (!save) return { ok: false, reason: 'invalid' };
    if (save.placeholder) continue;
    if (prior === undefined || dated[game].fromWire(key, prior, today)?.placeholder) {
      versions.set(key, wire);
      added++;
    } else conflicts++;
  }
  if (versions.size > maxDatedSaves) return { ok: false, reason: 'size' };
  const combined = { saves: [...versions].sort(alphabetical),
    ...(game === 'sudoku' ? { mode: current?.mode ?? incoming.mode ?? null } : {}) };
  const payload = envelope(game, combined, dated[game].version);
  return fits(payload) ? { ok: true, payload, added, conflicts } : { ok: false, reason: 'size' };
}
