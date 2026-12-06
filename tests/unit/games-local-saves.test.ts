import test from 'node:test';
import assert from 'node:assert/strict';
import { getDailyBitsKey, getDailyBitsPuzzle } from '../../src/lib/bits-daily';
import { parseBitsState, serializeBitsState, type SavedBits } from '../../src/lib/bits-storage';
import { getDailySudoku, getScheduledSudoku, isSolvedSudoku, type SudokuMode } from '../../src/lib/daily-sudoku';
import { decodeSudoku, encodeSudoku, moveSudoku, startSudoku, sudokuStorageKey } from '../../src/lib/sudoku-play-state';
import { createDailyGame } from '../../src/lib/wikiland-engine';
import { decodeDailyWikiProgress, encodeDailyWikiProgress, serializeWikiGame, wikiDayKey } from '../../src/lib/wikiland-storage';
import { WORTHAFT_BACKUP_KEYS as word } from '../../src/lib/worthaft-backup';
import {
  applyCloudGameSaveInStorage, getLocalGameSaveFromStorage, mergeGamesUpload,
  restoreLocalGameSaveInStorage, validateLocalGameSave,
} from '../../src/lib/games-account/local-saves';
import type { GameId } from '../../src/lib/games-account/cloud-saves';

const today = '2026-12-12';
const yesterday = '2026-12-11';
const before = '2026-12-04';
const hyper = '2026-12-06';
const knight = '2026-12-10';

function storage(seed: Record<string, string> = {}) {
  const values = new Map(Object.entries(seed));
  return {
    values,
    get length() { return values.size; },
    key(index: number) { return [...values.keys()][index] ?? null; },
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
}

function snapshot(game: GameId, values: Record<string, string>): string {
  const payload = getLocalGameSaveFromStorage(game, storage(values), today);
  assert.ok(payload);
  return payload;
}

function sudoku(date: string, mode: SudokuMode, completed = false) {
  const puzzle = getDailySudoku(date, mode);
  const started = moveSudoku(startSudoku(puzzle.givens), puzzle.givens,
    { index: puzzle.givens.indexOf(0), digit: 8, note: true });
  const state = completed ? { ...startSudoku(puzzle.givens), cells: puzzle.solution, started: true } : started;
  return encodeSudoku({ ...state, seconds: 21 }, puzzle.givens);
}

function wiki(date: string, givenUp = false, hint = 'nebelpferd') {
  const raw = encodeDailyWikiProgress({ ...createDailyGame(date), guesses: ['sonnenfeld'], hints: [hint], givenUp, elapsed: 42 });
  assert.ok(raw);
  return raw;
}

function bits(date: string, completed = false) {
  const puzzle = getDailyBitsPuzzle(date);
  const board = [...(completed ? puzzle.solution : puzzle.givens)];
  if (!completed) board[board.indexOf(-1)] = 1;
  const state: SavedBits = {
    version: 1, puzzle, board, elapsed: 56, hints: 1, history: [puzzle.givens], completed,
  };
  return serializeBitsState(state);
}

test('Worthaft transfer excludes current puzzle details and preserves divergent dated results in both directions', () => {
  const record = { date: yesterday, outcome: 'won', guesses: 2, rowTimes: [2500, 3000] };
  const upload = snapshot('worthaft', {
    [word.history]: JSON.stringify([record, { ...record, date: today }]),
    [word.stats]: JSON.stringify({ games: 3, wins: 3, streak: 2, maxStreak: 2 }),
    [word.board]: 'not shared even if stale or malformed',
    [word.timer]: JSON.stringify({ elapsedMs: 2345 }),
    analytics: 'not shared',
  });
  assert.equal(validateLocalGameSave('worthaft', upload, today), true);
  assert.doesNotMatch(upload, /not shared|2345|2026-12-12/);
  const ownBoard = JSON.stringify({ date: today, status: 'playing', guesses: [], letterStatuses: {}, rowTimes: [] });
  const conflict = { ...record, outcome: 'lost', guesses: 6, rowTimes: [900] };
  const target = storage({ [word.board]: ownBoard, [word.history]: JSON.stringify([conflict]), analytics: 'keep' });
  assert.deepEqual(applyCloudGameSaveInStorage('worthaft', upload, target, today), { ok: true, added: 0, conflicts: 1 });
  assert.deepEqual(JSON.parse(target.getItem(word.history)!), [conflict]);
  assert.equal(target.getItem(word.board), ownBoard);
  assert.equal(target.getItem('analytics'), 'keep');
  const remote = snapshot('worthaft', { [word.history]: JSON.stringify([conflict, { ...record, date: before }]) });
  const merge = mergeGamesUpload('worthaft', upload, remote, today);
  assert.ok(merge.ok);
  assert.equal(merge.conflicts, 1);
  assert.deepEqual(JSON.parse(merge.payload).data.history, [{ ...record, date: before }, conflict]);
});

test('legacy Sudoku v1 and scheduled v2 snapshots survive together, including completed puzzles', () => {
  const keys = [sudokuStorageKey(before, 'easy'), sudokuStorageKey(hyper, 'hyper'), sudokuStorageKey(knight, 'knight')];
  assert.equal(getScheduledSudoku(hyper).mode, 'hyper');
  assert.equal(getScheduledSudoku(knight).mode, 'knight');
  const upload = snapshot('sudoku', {
    [keys[0]]: sudoku(before, 'easy', true), [keys[1]]: sudoku(hyper, 'hyper'), [keys[2]]: sudoku(knight, 'knight', true),
  });
  const localDone = sudoku(hyper, 'hyper', true);
  const target = storage({ [keys[1]]: localDone, unrelated: 'keep' });
  assert.deepEqual(applyCloudGameSaveInStorage('sudoku', upload, target, today), { ok: true, added: 2, conflicts: 1 });
  assert.equal(target.getItem(keys[1]), localDone);
  for (const [date, mode, key] of [[before, 'easy', keys[0]], [knight, 'knight', keys[2]]] as const) {
    const puzzle = getDailySudoku(date, mode);
    const saved = decodeSudoku(target.getItem(key)!, puzzle.givens);
    assert.ok(saved && isSolvedSudoku(saved.cells, puzzle));
    assert.equal(saved.seconds, 21);
  }
  assert.equal(target.getItem('unrelated'), 'keep');

  const wrongVersion = JSON.parse(upload);
  wrongVersion.data.saves[1][0] = wrongVersion.data.saves[1][0].replace(':v2:', ':v1:');
  assert.equal(validateLocalGameSave('sudoku', JSON.stringify(wrongVersion), today), false);
  const unscheduled = '2026-12-07';
  assert.throws(() => snapshot('sudoku', { [sudokuStorageKey(unscheduled, 'hyper')]: sudoku(unscheduled, 'hyper') }), /corrupt/);
});

test('Sudoku handles legacy preference, skips unreadable conflicts, and rolls back only new keys on failure', () => {
  const k1 = sudokuStorageKey(before, 'easy');
  const k2 = sudokuStorageKey(hyper, 'hyper');
  const modeKey = 'paulik-reisch:sudoku:mode:v1';
  const cloud = snapshot('sudoku', { [k1]: sudoku(before, 'easy'), [k2]: sudoku(hyper, 'hyper'), [modeKey]: 'easy' });
  const target = storage({ [k1]: 'keep unreadable', [modeKey]: 'medium', unrelated: 'keep' });
  assert.deepEqual(applyCloudGameSaveInStorage('sudoku', cloud, target, today), { ok: true, added: 1, conflicts: 2 });
  assert.equal(target.getItem(k1), 'keep unreadable');
  assert.equal(target.getItem(modeKey), 'medium');

  const failing = storage({ unrelated: 'keep' });
  const set = failing.setItem;
  failing.setItem = (key, value) => { if (key === k2) throw Error('quota'); set(key, value); };
  assert.deepEqual(applyCloudGameSaveInStorage('sudoku', cloud, failing, today), { ok: false, reason: 'write' });
  assert.deepEqual([...failing.values], [['unrelated', 'keep']]);
});

test('dated Wikiland localStorage keeps completed rounds, pins article revision and never changes legacy archives', () => {
  const k1 = wikiDayKey(before), k2 = wikiDayKey(yesterday);
  const data = wiki(before, true), cloud = snapshot('wikiland', { [k1]: data, [k2]: wiki(yesterday) });
  const already = wiki(yesterday, true, 'mondpferd');
  const legacy = 'pr_wikiland_v2:legacy:free:earlier';
  const target = storage({ [k2]: already, [legacy]: 'archived' });
  assert.deepEqual(applyCloudGameSaveInStorage('wikiland', cloud, target, today), { ok: true, added: 1, conflicts: 1 });
  assert.equal(target.getItem(legacy), 'archived');
  assert.equal(target.getItem(k2), already);
  assert.equal(decodeDailyWikiProgress(before, target.getItem(k1)!)?.givenUp, true);
  const edited = JSON.parse(cloud);
  const wire = JSON.parse(edited.data.saves[0][1]);
  edited.data.saves[0][1] = JSON.stringify({ ...wire, revision: wire.revision + 1 });
  assert.equal(validateLocalGameSave('wikiland', JSON.stringify(edited), today), false);
  // A v1 preview can recover a recognizable daily round, never a free game.
  const legacyDaily = JSON.stringify({ game: 'wikiland', version: 1, data: serializeWikiGame(createDailyGame(before)) });
  assert.equal(restoreLocalGameSaveInStorage('wikiland', legacyDaily, storage(), today), true);
  const legacyFree = JSON.stringify({ game: 'wikiland', version: 1,
    data: serializeWikiGame({ ...createDailyGame(before), mode: 'free', starterReveal: undefined }) });
  assert.equal(restoreLocalGameSaveInStorage('wikiland', legacyFree, storage(), today), false);
});

test('dated Bits restores seed-bound progress and undo history without uploading the solution or accepting free rounds', () => {
  const k1 = getDailyBitsKey(before), k2 = getDailyBitsKey(yesterday);
  const cloud = snapshot('bits', { [k1]: bits(before, true), [k2]: bits(yesterday) });
  const target = storage({ [k2]: bits(yesterday, true), pr_bits_v1: 'legacy marker' });
  assert.doesNotMatch(cloud, /solution|givens|legacy marker/);
  assert.deepEqual(applyCloudGameSaveInStorage('bits', cloud, target, today), { ok: true, added: 1, conflicts: 1 });
  const restored = parseBitsState(target.getItem(k1)!);
  assert.ok(restored?.completed);
  assert.equal(restored.history.length, 1);
  assert.equal(restored.elapsed, 56);
  assert.equal(target.getItem(k2), bits(yesterday, true));
  assert.equal(target.getItem('pr_bits_v1'), 'legacy marker');
  assert.equal(getLocalGameSaveFromStorage('bits', storage({ pr_bits_v1: 'legacy marker' }), today), null);

  const changed = JSON.parse(cloud);
  changed.data.saves[0][0] = getDailyBitsKey(hyper);
  assert.equal(validateLocalGameSave('bits', JSON.stringify(changed), today), false);
  const legacyFree = JSON.stringify({ game: 'bits', version: 1, data: { seed: 'free-001' } });
  assert.deepEqual(mergeGamesUpload('bits', cloud, legacyFree, today), { ok: false, reason: 'invalid' });
});

test('upload unions dates per title but keeps cloud copies of conflicting rounds unchanged', () => {
  const cases = [
    { game: 'sudoku', dates: [before, yesterday, hyper], key: (date: string) => sudokuStorageKey(date, 'medium'), save: (date: string, done: boolean) => sudoku(date, 'medium', done) },
    { game: 'wikiland', dates: [before, yesterday, hyper], key: wikiDayKey, save: wiki },
    { game: 'bits', dates: [before, yesterday, hyper], key: getDailyBitsKey, save: bits },
  ] as const;
  for (const { game, dates: [a, b, c], key, save } of cases) {
    const current = snapshot(game, { [key(a)]: save(a, true), [key(b)]: save(b, true) });
    const incoming = snapshot(game, { [key(b)]: save(b, false), [key(c)]: save(c, false) });
    const merged = mergeGamesUpload(game, incoming, current, today);
    assert.ok(merged.ok);
    assert.equal(merged.conflicts, 1);
    assert.equal(merged.added, 1);
    const destination = storage();
    assert.equal(restoreLocalGameSaveInStorage(game, merged.payload, destination, today), true);
    assert.deepEqual([...destination.values.keys()].sort(), [key(a), key(b), key(c)].sort());
    assert.equal(destination.getItem(key(b)), save(b, true));
  }
});

test('two individually valid long snapshots refuse an oversized union without a truncated replacement', () => {
  function longWiki(date: string) {
    const guesses = Array.from({ length: 1_000 }, (_, i) =>
      `fremdwort${String.fromCharCode(97 + Math.floor(i / 676), 97 + Math.floor(i / 26) % 26, 97 + i % 26)}${'x'.repeat(65)}`);
    const value = encodeDailyWikiProgress({ ...createDailyGame(date), guesses });
    assert.ok(value);
    return snapshot('wikiland', { [wikiDayKey(date)]: value });
  }
  const current = longWiki(before), incoming = longWiki(yesterday);
  assert.equal(validateLocalGameSave('wikiland', current, today), true);
  assert.equal(validateLocalGameSave('wikiland', incoming, today), true);
  assert.deepEqual(mergeGamesUpload('wikiland', incoming, current, today), { ok: false, reason: 'size' });
});

test('opening Wikiland or Bits on the receiving device does not block actual cloud progress', () => {
  const puzzle = getDailyBitsPuzzle(yesterday);
  const emptyBits = serializeBitsState({ version: 1, puzzle, board: puzzle.givens, history: [], elapsed: 13, hints: 0, completed: false });
  const emptyWiki = encodeDailyWikiProgress({ ...createDailyGame(yesterday), elapsed: 16 });
  assert.ok(emptyWiki);
  const cases = [
    { game: 'wikiland', key: wikiDayKey(yesterday), empty: emptyWiki, played: wiki(yesterday) },
    { game: 'bits', key: getDailyBitsKey(yesterday), empty: emptyBits, played: bits(yesterday) },
  ] as const;
  for (const { game, key, empty, played } of cases) {
    const target = storage({ [key]: empty });
    const cloud = snapshot(game, { [key]: played });
    assert.equal(getLocalGameSaveFromStorage(game, target, today), null, game + ' timer-only local copy');
    assert.deepEqual(applyCloudGameSaveInStorage(game, cloud, target, today), { ok: true, added: 1, conflicts: 0 });
    assert.equal(target.getItem(key), played);

    // Backups from the former client could have seeded a timer-only cloud copy.
    const real = JSON.parse(cloud);
    const wire = JSON.parse(real.data.saves[0][1]);
    const old = game === 'wikiland'
      ? { revision: wire.revision, progress: empty }
      : { ...wire, board: puzzle.givens.map(cell => cell === -1 ? '.' : String(cell)).join(''), elapsed: 13, hints: 0, history: [] };
    real.data.saves[0][1] = JSON.stringify(old);
    const merged = mergeGamesUpload(game, cloud, JSON.stringify(real), today);
    assert.deepEqual(merged, { ok: true, payload: cloud, added: 1, conflicts: 0 });
  }
});

test('replacing timer-only progress checks for later moves and rolls back the original placeholder', () => {
  const first = wikiDayKey(before), second = wikiDayKey(yesterday);
  const placeholder = encodeDailyWikiProgress({ ...createDailyGame(before), elapsed: 16 });
  assert.ok(placeholder);
  const original = storage({ [first]: placeholder });
  const cloud = snapshot('wikiland', { [first]: wiki(before), [second]: wiki(yesterday) });
  const save = original.setItem;
  original.setItem = (key, value) => {
    if (key === second) throw new Error('device storage quota');
    save(key, value);
  };
  assert.deepEqual(applyCloudGameSaveInStorage('wikiland', cloud, original, today), { ok: false, reason: 'write' });
  assert.deepEqual([...original.values], [[first, placeholder]]);

  const changed = storage({ [first]: placeholder });
  const read = changed.getItem;
  const lateMove = wiki(before, true, 'mondpferd');
  changed.getItem = key => {
    if (key !== second) return read(key);
    changed.setItem(first, lateMove);
    return read(key);
  };
  assert.deepEqual(applyCloudGameSaveInStorage('wikiland', cloud, changed, today), { ok: true, added: 1, conflicts: 1 });
  assert.equal(changed.getItem(first), lateMove);
});
