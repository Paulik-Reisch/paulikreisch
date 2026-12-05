import test from 'node:test';
import assert from 'node:assert/strict';
import { getBitsDate, getDailyBitsKey, getDailyBitsPuzzle, loadDailyBits, saveDailyBits } from '../../src/lib/bits-daily';
import { countSolutions, generatePuzzle, isSolved } from '../../src/lib/bits-engine';
import { BITS_COOKIE, serializeBitsState, type SavedBits } from '../../src/lib/bits-storage';

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
}

test('the Bits day changes at Berlin midnight in winter and summer', () => {
  for (const [before, after, prev, next] of [
    ['2026-12-05T22:59:59Z', '2026-12-05T23:00:00Z', '2026-12-05', '2026-12-06'],
    ['2027-07-14T21:59:59Z', '2027-07-14T22:00:00Z', '2027-07-14', '2027-07-15'],
  ]) {
    assert.equal(getBitsDate(new Date(before)), prev);
    assert.equal(getBitsDate(new Date(after)), next);
  }
});

test('independent origin-local sessions get one stable, unique 6×6 board per date', () => {
  const boards: string[] = [];
  for (let day = 5; day <= 18; day++) {
    const date = `2026-12-${String(day).padStart(2, '0')}`;
    const { game } = loadDailyBits(date, memoryStorage());
    const { game: anotherGuest } = loadDailyBits(date, memoryStorage());
    assert.deepEqual(game, anotherGuest);
    assert.equal(game.puzzle.size, 6);
    assert.equal(countSolutions(game.puzzle.givens, 6), 1);
    assert.ok(isSolved(game.puzzle.solution, 6));
    boards.push(game.puzzle.givens.join(','));
  }
  assert.equal(new Set(boards).size, boards.length);
});

test('the published daily seed has a stable grid across engine changes', () => {
  const puzzle = getDailyBitsPuzzle('2026-12-05');
  assert.equal(puzzle.givens.map(cell => cell === -1 ? '.' : String(cell)).join(''), '....0.11....1..0.........1.1.....1..');
});

test('a guest reloads their exact date-keyed progress, and tomorrow leaves it intact', () => {
  const storage = memoryStorage();
  const day = '2026-12-05';
  const { game: fresh } = loadDailyBits(day, storage);
  const index = fresh.board.indexOf(-1);
  const board = [...fresh.board];
  board[index] = fresh.puzzle.solution[index];
  const played = { ...fresh, board, elapsed: 90, hints: 1, history: [fresh.board] };
  assert.equal(saveDailyBits(day, played, false, storage).saved, true);
  assert.deepEqual(loadDailyBits(day, storage).game, played);
  const tomorrow = loadDailyBits('2026-12-06', storage).game;
  assert.notEqual(tomorrow.puzzle.id, played.puzzle.id);
  assert.deepEqual(tomorrow.board, tomorrow.puzzle.givens);
  assert.equal(tomorrow.elapsed, 0);
  assert.deepEqual(loadDailyBits(day, storage).game, played);
});

test('finished Bits cannot reopen through a stale player tab or obsolete timer', () => {
  const storage = memoryStorage();
  const day = '2026-12-05';
  const { game: fresh } = loadDailyBits(day, storage);
  const played = { ...fresh, board: fresh.puzzle.solution, completed: true, elapsed: 18 };
  saveDailyBits(day, played, false, storage);
  assert.deepEqual(saveDailyBits(day, fresh, false, storage).game, played);
  assert.deepEqual(saveDailyBits(day, { ...fresh, elapsed: 99 }, true, storage).game, played);
  assert.deepEqual(loadDailyBits(day, storage).game, played);
});

test('a stale timer cannot overwrite another tab’s recent board or undo history', () => {
  const storage = memoryStorage();
  const day = '2026-12-05';
  const { game: fresh } = loadDailyBits(day, storage);
  const board = [...fresh.board];
  board[board.indexOf(-1)] = 0;
  const played = { ...fresh, board, history: [fresh.board] };
  saveDailyBits(day, played, false, storage);
  assert.deepEqual(saveDailyBits(day, { ...fresh, elapsed: 1 }, true, storage).game, { ...played, elapsed: 1 });
});

test('old free rounds and corrupt or mismatched daily snapshots are ignored', () => {
  const storage = memoryStorage();
  const day = '2026-12-05';
  const puzzle = generatePuzzle(4, 'old-free-game');
  const legacy: SavedBits = { version: 1, puzzle, board: puzzle.solution, elapsed: 10, hints: 4, completed: true, history: [] };
  const old = serializeBitsState(legacy);
  storage.setItem(BITS_COOKIE, old);
  storage.setItem(getDailyBitsKey(day), old);
  const loaded = loadDailyBits(day, storage).game;
  assert.deepEqual(loaded.puzzle, getDailyBitsPuzzle(day));
  assert.equal(loaded.completed, false);
  assert.equal(loaded.hints, 0);
  storage.setItem(getDailyBitsKey(day), '%not-a-snapshot');
  assert.deepEqual(loadDailyBits(day, storage).game, loaded);
  saveDailyBits(day, loaded, false, storage);
  assert.equal(storage.getItem(BITS_COOKIE), old);
});

test('blocked storage keeps Bits playable in memory and reports the failed save', () => {
  const blocked = () => { throw new Error('Storage disabled'); };
  const storage = { getItem: blocked, setItem: blocked };
  const day = '2026-12-05';
  const init = loadDailyBits(day, storage);
  assert.equal(init.saved, false);
  const round = { ...init.game, board: init.game.puzzle.solution, completed: true };
  assert.deepEqual(saveDailyBits(day, round, false, storage), { game: round, saved: false });
});
