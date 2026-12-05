import test from 'node:test';
import assert from 'node:assert/strict';
import { generatePuzzle } from '../../src/lib/bits-engine';
import { serializeBitsState } from '../../src/lib/bits-storage';
import { getDailySudoku } from '../../src/lib/daily-sudoku';
import { encodeSudoku, moveSudoku, startSudoku, sudokuStorageKey } from '../../src/lib/sudoku-play-state';
import { createGame } from '../../src/lib/wikiland-engine';
import { serializeWikiGame } from '../../src/lib/wikiland-storage';
import { WORTHAFT_BACKUP_KEYS as word } from '../../src/lib/worthaft-backup';
import { cookieMirrorKey, cookieRestoreKey, stageCookieGameRestore, takeCookieGameRestore } from '../../src/lib/games-account/cookie-game-bridge';
import { getLocalGameSaveFromStorage, restoreLocalGameSaveInStorage, validateLocalGameSave } from '../../src/lib/games-account/local-saves';

const day = '2026-12-05';
const earlier = '2026-12-03';
const yesterday = '2026-12-04';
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

test('Worthaft backup excludes today’s guesses, answer, results and timer and never overwrites a local board', () => {
  const finished = { date: yesterday, outcome: 'won', guesses: 2, rowTimes: [2500, 3000] };
  const upload = storage({
    [word.history]: JSON.stringify([finished, { ...finished, date: day }]),
    [word.stats]: JSON.stringify({ games: 3, wins: 3, streak: 2, maxStreak: 2 }),
    [word.board]: 'not shared even if stale or malformed',
    [word.timer]: JSON.stringify({ elapsedMs: 2345 }),
    analytics: 'not shared',
  });
  const result = getLocalGameSaveFromStorage('worthaft', upload, day)!;
  assert.equal(validateLocalGameSave('worthaft', result, day), true);
  assert.doesNotMatch(result, /not shared|2345|2026-12-05/);
  const ownBoard = JSON.stringify({ date: day, status: 'playing', guesses: [], letterStatuses: {}, rowTimes: [] });
  const destination = storage({ [word.board]: ownBoard, analytics: 'keep' });
  assert.equal(restoreLocalGameSaveInStorage('worthaft', result, destination, day), true);
  assert.deepEqual(JSON.parse(destination.getItem(word.history)!), [finished]);
  assert.equal(JSON.parse(destination.getItem(word.stats)!).wins, 2);
  assert.equal(destination.getItem(word.board), ownBoard);
  assert.equal(destination.getItem('analytics'), 'keep');
  const peek = JSON.parse(result);
  peek.data.board = { secret: true };
  assert.equal(validateLocalGameSave('worthaft', JSON.stringify(peek), day), false);
});

function sudokuSave(date: string, mode: 'easy'|'hard' = 'easy') {
  const { givens } = getDailySudoku(date, mode);
  const played = moveSudoku(startSudoku(givens), givens, { index: givens.indexOf(0), digit: 8, note: true });
  return encodeSudoku({ ...played, seconds: 21 }, givens);
}

test('Sudoku validates the daily grid, preserves independent days, and refuses corrupted data', () => {
  const key = sudokuStorageKey(yesterday, 'easy');
  const other = sudokuStorageKey(earlier, 'hard');
  const saved = sudokuSave(yesterday);
  const source = storage({ [key]: saved, 'paulik-reisch:sudoku:mode:v1': 'easy' });
  const payload = getLocalGameSaveFromStorage('sudoku', source, day)!;
  assert.equal(validateLocalGameSave('sudoku', payload, day), true);
  const target = storage({ [other]: sudokuSave(earlier, 'hard'), unrelated: 'keep' });
  const targetSave = target.getItem(other);
  assert.equal(restoreLocalGameSaveInStorage('sudoku', payload, target, day), true);
  assert.equal(target.getItem(key), saved);
  assert.equal(target.getItem(other), targetSave);
  assert.equal(target.getItem('unrelated'), 'keep');
  const malformed = storage({ [key]: '{"puzzle":"spoofed"}' });
  assert.throws(() => getLocalGameSaveFromStorage('sudoku', malformed, day), /corrupt/);
  const fake = JSON.parse(payload);
  fake.data.saves.push(fake.data.saves[0]);
  assert.equal(validateLocalGameSave('sudoku', JSON.stringify(fake), day), false);
});

test('Sudoku restore rolls back on partial write failure', () => {
  const k1 = sudokuStorageKey(yesterday, 'easy');
  const k2 = sudokuStorageKey(earlier, 'hard');
  const cloud = getLocalGameSaveFromStorage('sudoku', storage({ [k1]: sudokuSave(yesterday), [k2]: sudokuSave(earlier, 'hard') }), day)!;
  const target = storage({ unrelated: 'keep' });
  const before = [...target.values];
  const set = target.setItem;
  target.setItem = (key, value) => { if (key === k1) throw Error('quota'); set(key, value); };
  assert.equal(restoreLocalGameSaveInStorage('sudoku', cloud, target, day), false);
  assert.deepEqual([...target.values], before);
});

test('Bits sync stores its reproducible seed without a solution and stages a checked cookie restore', () => {
  const puzzle = generatePuzzle(4, 'test-account-1');
  const encoded = serializeBitsState({
    version: 1, puzzle, board: [...puzzle.givens], history: [], elapsed: 9, hints: 0, completed: false,
  });
  const source = storage({ [cookieMirrorKey('bits')]: encoded });
  const payload = getLocalGameSaveFromStorage('bits', source, day)!;
  assert.doesNotMatch(payload, /givens|solution/);
  assert.match(payload, /test-account-1/);
  assert.equal(validateLocalGameSave('bits', payload, day), true);
  assert.equal(restoreLocalGameSaveInStorage('bits', payload, source, day), true);
  assert.equal(source.getItem(cookieMirrorKey('bits')), encoded);
  assert.ok(source.getItem(cookieRestoreKey('bits')));
  assert.deepEqual(takeCookieGameRestore(source, 'bits', 'another local save', () => true), { kind: 'blocked' });
  assert.equal(source.getItem(cookieRestoreKey('bits')), null);
  assert.equal(restoreLocalGameSaveInStorage('bits', payload, source, day), true);
  assert.deepEqual(takeCookieGameRestore(source, 'bits', encoded, raw => raw === encoded), { kind: 'restored', raw: encoded });
  const edited = JSON.parse(payload);
  edited.data.board = 'short';
  assert.equal(validateLocalGameSave('bits', JSON.stringify(edited), day), false);
});

test('Wikiland saves the current round, never replacing an unseen cookie or reviving yesterday’s daily mode', () => {
  const current = serializeWikiGame(createGame('daily', day));
  const old = serializeWikiGame(createGame('daily', yesterday));
  const initial = storage({ [cookieMirrorKey('wikiland')]: current });
  const payload = getLocalGameSaveFromStorage('wikiland', initial, day)!;
  assert.equal(validateLocalGameSave('wikiland', payload, day), true);
  const withoutMirror = storage();
  assert.equal(restoreLocalGameSaveInStorage('wikiland', payload, withoutMirror, day), true);
  assert.deepEqual(takeCookieGameRestore(withoutMirror, 'wikiland', old, () => true), { kind: 'blocked' });
  const expired = getLocalGameSaveFromStorage('wikiland', storage({ [cookieMirrorKey('wikiland')]: old }), day)!;
  assert.equal(restoreLocalGameSaveInStorage('wikiland', expired, initial, day), false);
  assert.equal(initial.getItem(cookieMirrorKey('wikiland')), current);
  assert.equal(stageCookieGameRestore(initial, 'wikiland', 'x'.repeat(16_000)), false);
  assert.equal(validateLocalGameSave('wikiland', 'x'.repeat(150_001), day), false);
});
