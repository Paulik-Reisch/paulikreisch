import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyWorthaftImport, exportWorthaftBackup, prepareWorthaftImport, readWorthaftBackupFile,
  WORTHAFT_BACKUP_KEYS as keys, WORTHAFT_BACKUP_MAX_BYTES,
} from '../../src/lib/worthaft-backup';
import { scoreWorthaftGuess } from '../../src/lib/worthaft-game-state';
import { DEFAULT_WORTHAFT_SETTINGS } from '../../src/lib/worthaft-settings';

const TODAY = '2026-12-05';
const solution = 'BIRNE';
const settings = { ...DEFAULT_WORTHAFT_SETTINGS, palette: 'classic' };
const emptyStats = { games: 0, wins: 0, streak: 0, maxStreak: 0 };
const fixture = { format: 'worthaft-backup', version: 1, stats: emptyStats, board: null, history: [], settings: null };
const won = (date: string, guesses = 2, rowTimes = [1000, 2000]) => ({ date, outcome: 'won', guesses, rowTimes });
const lost = (date: string) => ({ date, outcome: 'lost', guesses: 6, rowTimes: [] });
const playing = (words: string[], rowTimes: number[], status = 'playing') => ({
  date: TODAY, guesses: words.map(guess => ({ guess, statuses: scoreWorthaftGuess(guess, solution) })),
  status, letterStatuses: {}, rowTimes,
});

function storage(entries: Record<string, unknown> = {}) {
  const values = new Map(Object.entries(entries).map(([key, value]) => [key, JSON.stringify(value)]));
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
}

function value<T>(result: { ok: true; value: T } | { ok: false; error: string }): T {
  assert(result.ok, result.ok ? undefined : result.error);
  return result.value;
}

function read(input: unknown) {
  return readWorthaftBackupFile(JSON.stringify(input), TODAY);
}

test('exports only allowlisted Worthaft values, not other preferences or embedded fields', () => {
  const source = storage({
    unrelated_token: 'do not export',
    [keys.board]: { ...playing(['STERN'], [2000]), notPartOfBoard: 'do not export' },
    [keys.stats]: { games: 7, wins: 5, streak: 0, maxStreak: 3 },
    [keys.history]: [won('2026-12-03')],
    [keys.settings]: settings,
    [keys.timer]: { elapsedMs: 1200 },
    'worthaft-feedback-2026-12-05': 'skipped',
  });
  const result = value(exportWorthaftBackup(source, TODAY));
  assert.doesNotMatch(result, /token|do not export|feedback|elapsedMs/);
  const decoded = value(readWorthaftBackupFile(result, TODAY));
  assert.equal(decoded.board?.guesses[0].guess, 'STERN');
  assert.equal(decoded.stats.games, 7);
  assert.deepEqual(decoded.history, [won('2026-12-03')]);
  assert.deepEqual(decoded.settings, settings);
});

test('rejects malformed or oversized contents instead of importing a filtered subset', () => {
  assert.deepEqual(read({ ...fixture, version: 2 }), { ok: false, error: 'version' });
  assert.deepEqual(readWorthaftBackupFile('x'.repeat(WORTHAFT_BACKUP_MAX_BYTES + 1), TODAY), { ok: false, error: 'size' });
  for (const input of [
    { ...fixture, history: [won('2026-02-31')] },
    { ...fixture, history: [won('2026-12-06')] },
    { ...fixture, history: [won('2026-12-03'), won('2026-12-03')] },
    { ...fixture, history: [won('2026-12-03', 2, [100000000])] },
    { ...fixture, stats: { ...emptyStats, wins: 5 } },
    { ...fixture, board: playing(['STERN'], [1000], 'won') },
    { ...fixture, settings: { ...settings, keyWidth: -1 } },
  ]) assert.deepEqual(read(input), { ok: false, error: 'format' });
});

test('preview leaves data alone, merges dated games and overlapping undated totals without double counting', () => {
  const target = storage({
    [keys.history]: [won('2026-12-03'), lost('2026-12-02')],
    [keys.stats]: { games: 8, wins: 5, streak: 1, maxStreak: 3 },
    [keys.settings]: { ...settings, palette: 'original' },
    unrelated: { keep: true },
  });
  const before = [...target.values];
  const file = value(read({
    ...fixture, history: [won('2026-12-02'), won('2026-12-01')],
    stats: { games: 7, wins: 6, streak: 2, maxStreak: 2 }, settings,
  }));
  const preview = value(prepareWorthaftImport(target, file, TODAY, solution));
  assert.deepEqual([...target.values], before);
  assert.deepEqual([preview.newDays, preview.conflicts, preview.games, preview.wins, preview.settings], [1, 1, 9, 6, true]);
  value(applyWorthaftImport(target, preview, false));
  assert.equal(JSON.parse(target.getItem(keys.settings)!).palette, 'original');
  assert.deepEqual(JSON.parse(target.getItem(keys.history)!), [won('2026-12-01'), lost('2026-12-02'), won('2026-12-03')]);
  assert.equal(target.getItem('unrelated'), '{"keep":true}');
  const repeat = value(prepareWorthaftImport(target, file, TODAY, solution));
  assert.deepEqual([repeat.newDays, repeat.games, repeat.wins], [0, 9, 6]);
  value(applyWorthaftImport(target, repeat, true));
  assert.deepEqual(JSON.parse(target.getItem(keys.settings)!), settings);
  const exported = value(exportWorthaftBackup(target, TODAY));
  const same = value(prepareWorthaftImport(target, value(readWorthaftBackupFile(exported, TODAY)), TODAY, solution));
  assert.deepEqual(same.writes, {});
});

test('moves progress for the same puzzle and keeps a divergent local board and timing intact', () => {
  const file = value(read({ ...fixture, board: playing(['STERN', 'BIRNE'], [1000, 2000], 'won') }));
  const first = storage({ [keys.board]: playing(['STERN'], [1000]), [keys.timer]: { elapsedMs: 1800 } });
  const preview = value(prepareWorthaftImport(first, file, TODAY, solution));
  assert.deepEqual([preview.board, preview.newDays, preview.wins], ['adopt', 1, 1]);
  value(applyWorthaftImport(first, preview, false));
  assert.equal(JSON.parse(first.getItem(keys.board)!).status, 'won');
  assert.equal(first.getItem(keys.timer), null);
  const fork = storage({ [keys.board]: playing(['BRUCH'], [2200]), [keys.timer]: { elapsedMs: 4400 } });
  const conflict = value(prepareWorthaftImport(fork, file, TODAY, solution));
  assert.deepEqual([conflict.board, conflict.newDays, conflict.conflicts, conflict.wins], ['keep', 0, 1, 0]);
  value(applyWorthaftImport(fork, conflict, false));
  assert.equal(JSON.parse(fork.getItem(keys.board)!).guesses[0].guess, 'BRUCH');
  assert.equal(JSON.parse(fork.getItem(keys.timer)!).elapsedMs, 4400);
  assert.equal(value(prepareWorthaftImport(storage(), file, TODAY, 'STERN')).board, 'incompatible');
});

test('does not replace a retained today result with an incompatible imported board', () => {
  const target = storage({ [keys.history]: [lost(TODAY)] });
  const file = value(read({ ...fixture, board: playing(['BIRNE'], [1000], 'won') }));
  const result = value(prepareWorthaftImport(target, file, TODAY, solution));
  assert.equal(result.board, 'keep');
  assert.equal(result.wins, 0);
});

test('rejects stale confirmation and rolls back a quota failure without touching unrelated data', () => {
  const target = storage({ [keys.board]: playing(['STERN'], [1000]), unrelated: 5 });
  const file = value(read({ ...fixture, board: playing(['STERN', 'BIRNE'], [1000, 2000], 'won') }));
  const preview = value(prepareWorthaftImport(target, file, TODAY, solution));
  target.setItem(keys.stats, JSON.stringify({ ...emptyStats, games: 2 }));
  assert.deepEqual(applyWorthaftImport(target, preview, false), { ok: false, error: 'changed' });
  const fresh = value(prepareWorthaftImport(target, file, TODAY, solution));
  const before = [...target.values].sort();
  const flakyStorage = { ...target, setItem(key: string, raw: string) {
    if (key === keys.stats) throw new Error('test quota');
    target.setItem(key, raw);
  } };
  assert.deepEqual(applyWorthaftImport(flakyStorage, fresh, false), { ok: false, error: 'write' });
  assert.deepEqual([...target.values].sort(), before);
});

test('duplicate-letter scoring never credits more copies than the answer contains', () => {
  assert.deepEqual(scoreWorthaftGuess('EHEHE', 'HEBEN'), ['present', 'present', 'present', 'absent', 'absent']);
  assert.deepEqual(scoreWorthaftGuess('BIRNE', 'BIRNE'), Array(5).fill('correct'));
});

test('keeps damaged local save bytes intact rather than overwriting on invalid input', () => {
  const local = storage({ [keys.board]: { date: TODAY, unexpected: true } });
  const before = local.getItem(keys.board);
  assert.deepEqual(exportWorthaftBackup(local, TODAY), { ok: false, error: 'local' });
  assert.deepEqual(prepareWorthaftImport(local, value(read(fixture)), TODAY, solution), { ok: false, error: 'local' });
  assert.equal(local.getItem(keys.board), before);
});

test('never copies times from a different completed board even when the outcome and attempts match', () => {
  const localBoard = playing(['BRUCH', 'BIRNE'], [], 'won');
  const target = storage({ [keys.board]: localBoard, [keys.history]: [won(TODAY, 2, [])] });
  const file = value(read({ ...fixture, board: playing(['STERN', 'BIRNE'], [1000, 2000], 'won') }));
  const preview = value(prepareWorthaftImport(target, file, TODAY, solution));
  assert.equal(preview.board, 'keep');
  assert.equal(preview.conflicts, 1);
  value(applyWorthaftImport(target, preview, false));
  assert.deepEqual(JSON.parse(target.getItem(keys.history)!), [won(TODAY, 2, [])]);
  assert.deepEqual(JSON.parse(target.getItem(keys.board)!), localBoard);
});


test('older v1 backups leave destination layouts alone, but backups with explicit layout fields restore them', () => {
  const local = { ...DEFAULT_WORTHAFT_SETTINGS, desktopResultLayout: 'popup', mobileResultLayout: 'popup' };
  const oldSettings: Partial<typeof settings> = { ...settings };
  delete oldSettings.desktopResultLayout;
  delete oldSettings.mobileResultLayout;
  const target = storage({ [keys.settings]: local });
  const preview = value(prepareWorthaftImport(target, value(read({ ...fixture, settings: oldSettings })), TODAY, solution));
  assert.equal(preview.settings, true);
  value(applyWorthaftImport(target, preview, true));
  assert.deepEqual(JSON.parse(target.getItem(keys.settings)!), { ...settings, desktopResultLayout: 'popup', mobileResultLayout: 'popup' });

  assert.deepEqual(read({ ...fixture, settings: { ...settings, mobileResultLayout: 'banner' } }), { ok: false, error: 'format' });
  const explicit = value(prepareWorthaftImport(target, value(read({ ...fixture, settings })), TODAY, solution));
  value(applyWorthaftImport(target, explicit, true));
  assert.deepEqual(JSON.parse(target.getItem(keys.settings)!), settings);
});

test('backups from before hideKeyboard import cleanly and keep the destination choice', () => {
  const local = { ...DEFAULT_WORTHAFT_SETTINGS, palette: 'classic', hideKeyboard: true };
  const oldSettings: Partial<typeof settings> = { ...settings };
  delete oldSettings.hideKeyboard;
  const target = storage({ [keys.settings]: local });
  const preview = value(prepareWorthaftImport(target, value(read({ ...fixture, settings: oldSettings })), TODAY, solution));
  value(applyWorthaftImport(target, preview, true));
  assert.deepEqual(JSON.parse(target.getItem(keys.settings)!), { ...settings, hideKeyboard: true });

  const explicit = value(prepareWorthaftImport(target, value(read({ ...fixture, settings: { ...settings, hideKeyboard: false } })), TODAY, solution));
  value(applyWorthaftImport(target, explicit, true));
  assert.deepEqual(JSON.parse(target.getItem(keys.settings)!), { ...settings, hideKeyboard: false });
});
