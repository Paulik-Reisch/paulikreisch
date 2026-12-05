import test from 'node:test';
import assert from 'node:assert/strict';
import { getDailySudoku, type SudokuMode } from '../../src/lib/daily-sudoku';
import { encodeSudoku, startSudoku, sudokuStorageKey } from '../../src/lib/sudoku-play-state';
import { WORTHAFT_BACKUP_KEYS } from '../../src/lib/worthaft-backup';
import { readLocalGamesStats } from '../../src/lib/games-local-stats';

const today = '2026-12-05';

function board(date: string, mode: SudokuMode, status: 'solved' | 'started' | 'untouched') {
  const puzzle = getDailySudoku(date, mode);
  const state = startSudoku(puzzle.givens);
  if (status !== 'untouched') state.started = true;
  if (status === 'solved') state.cells = puzzle.solution;
  return [sudokuStorageKey(date, mode), encodeSudoku(state, puzzle.givens)] as const;
}

test('Games stats count only valid date/mode Sudoku records and reuse the Worthaft history', () => {
  const records = new Map<string, string>([
    board(today, 'easy', 'solved'), board('2026-12-04', 'easy', 'started'),
    board(today, 'hard', 'untouched'), board('2026-12-06', 'medium', 'solved'),
    ['paulik-reisch:sudoku:v1:2026-02-31:diagonal', 'garbage'],
    ['paulik-reisch:sudoku:v1:2026-12-04:diagonal', 'garbage'],
    ['unrelated', 'untouched'],
    [WORTHAFT_BACKUP_KEYS.history, JSON.stringify([
      { date: today, outcome: 'won', guesses: 3, rowTimes: [1000, 1000, 1000] },
      { date: '2026-12-06', outcome: 'won', guesses: 3, rowTimes: [] },
    ])],
    [WORTHAFT_BACKUP_KEYS.stats, JSON.stringify({ games: 3, wins: 2, streak: 1, maxStreak: 1 })],
  ]);
  const keys = [...records.keys(), sudokuStorageKey(today, 'easy')];
  const accessed = new Set<string>();
  const result = readLocalGamesStats({
    length: keys.length, key: index => keys[index] ?? null, getItem: key => {
      accessed.add(key);
      return records.get(key) ?? null;
    },
  }, today);
  assert.deepEqual(result.sudoku, {
    easy: { started: 2, solved: 1 },
    medium: { started: 0, solved: 0 },
    hard: { started: 0, solved: 0 },
    diagonal: { started: 0, solved: 0 },
    hyper: { started: 0, solved: 0 },
    knight: { started: 0, solved: 0 },
  });
  assert.equal(result.worthaft.played, 3);
  assert.equal(result.worthaft.wins, 2);
  assert.deepEqual(result.worthaft.history.map(record => record.date), [today]);
  assert.equal(accessed.has('unrelated'), false);
  assert.equal(accessed.has('paulik-reisch:sudoku:v1:2026-02-31:diagonal'), false);
  assert.equal(accessed.has(sudokuStorageKey('2026-12-06', 'medium')), false);
});


test('Games stats recognize the new scheduled Sudoku versions and ignore non-scheduled v2 rounds', () => {
  const valid = board('2026-12-06', 'hyper', 'solved');
  const records = new Map<string, string>([
    valid, board('2026-12-10', 'knight', 'started'),
    board('2026-12-07', 'hyper', 'solved'),
    [valid[0].replace(':v2:', ':v1:'), valid[1]],
  ]);
  const keys = [...records.keys()];
  const result = readLocalGamesStats({ length: keys.length, key: i => keys[i] ?? null, getItem: key => records.get(key) ?? null }, '2026-12-10');
  assert.deepEqual(result.sudoku.hyper, { started: 1, solved: 1 });
  assert.deepEqual(result.sudoku.knight, { started: 1, solved: 0 });
});
