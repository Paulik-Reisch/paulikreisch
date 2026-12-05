import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advanceSudokuClock, decodeSudoku, encodeSudoku, formatSudokuClock, moveSudoku, startSudoku, sudokuStorageKey, undoSudoku } from '../../src/lib/sudoku-play-state';

const board = [5, ...Array(80).fill(0)];

test('never edits an immutable clue and ignores invalid moves', () => {
  const state = startSudoku(board);
  assert.equal(moveSudoku(state, board, { index: 0, digit: 1, note: false }), state);
  assert.equal(moveSudoku(state, board, { index: -1, digit: 1, note: true }), state);
  assert.equal(moveSudoku(state, board, { index: 1, digit: 10, note: false }), state);
  assert.equal(moveSudoku(state, board, { index: 1, digit: 0, note: false }), state);
});

test('notes toggle in place, entries clear them and undo restores the matching cells and notes', () => {
  const move = (state: ReturnType<typeof startSudoku>, digit: number, note = false) => moveSudoku(state, board, { index: 1, digit, note });
  let state = move(startSudoku(board), 7, true);
  state = move(state, 9, true);
  state = move(state, 7, true);
  assert.equal(state.notes[1], 256);
  assert.equal(state.cells[1], 0);
  state = move(state, 3);
  assert.equal(state.notes[1], 0);
  assert.equal(state.cells[1], 3);
  assert.equal(move(state, 9, true), state);
  state = undoSudoku(state);
  assert.equal(state.cells[1], 0);
  assert.equal(state.notes[1], 256);
  state = move(state, 0, true);
  assert.equal(state.notes[1], 0);
});

test('restores validated browser data without sharing it between days or modes, and rejects altered clues', () => {
  const state = advanceSudokuClock(moveSudoku(startSudoku(board), board, { index: 2, digit: 7, note: false }), 41);
  assert.deepEqual(decodeSudoku(encodeSudoku(state, board), board), { ...state, previous: [] });
  assert.equal(decodeSudoku(encodeSudoku(state, board), [...Array(81).fill(0)]), null);
  const tampered = { ...state, cells: [3, ...state.cells.slice(1)] };
  assert.equal(decodeSudoku(encodeSudoku(tampered, board), board), null);
  assert.equal(decodeSudoku(encodeSudoku({ ...state, notes: [0, 0, 1, ...state.notes.slice(3)] }, board), board), null);
  assert.equal(decodeSudoku('invalid JSON', board), null);
  assert.notEqual(sudokuStorageKey('2026-12-05', 'easy'), sudokuStorageKey('2026-12-05', 'medium'));
  assert.notEqual(sudokuStorageKey('2026-12-05', 'medium'), sudokuStorageKey('2026-12-06', 'medium'));
});

test('clock starts on the first real edit and formats long sessions', () => {
  const init = startSudoku(board);
  assert.equal(advanceSudokuClock(init, 5), init);
  const started = moveSudoku(init, board, { index: 1, digit: 7, note: false });
  assert.equal(advanceSudokuClock(started, 0), started);
  assert.equal(advanceSudokuClock(started, 5).seconds, 5);
  assert.equal(formatSudokuClock(0), '00:00');
  assert.equal(formatSudokuClock(70), '01:10');
  assert.equal(formatSudokuClock(3665), '1:01:05');
});
