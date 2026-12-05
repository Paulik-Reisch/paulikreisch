import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import {
  countSudokuSolutions,
  getDailySudoku,
  getScheduledSudoku,
  getSudokuDate,
  isSolvedSudoku,
  rateSudoku,
  type SudokuMode,
} from '../../src/lib/daily-sudoku';
import { SUDOKU_TEMPLATES } from '../../src/lib/sudoku-templates';
import { SUDOKU_VARIANT_TEMPLATES } from '../../src/lib/sudoku-variant-templates';
import { sudokuStorageKey } from '../../src/lib/sudoku-play-state';

const MODES = ['easy', 'medium', 'hard', 'diagonal'] as const;
const NINE = '123456789';
const indexes = Array.from({ length: 9 }, (_, i) => i);

function independentUnits(mode: SudokuMode): number[][] {
  const rows = indexes.map(row => indexes.map(col => row * 9 + col));
  const columns = indexes.map(col => indexes.map(row => row * 9 + col));
  const boxes = indexes.map(box => {
    const top = 27 * Math.floor(box / 3) + 3 * (box % 3);
    return indexes.map(i => top + 9 * Math.floor(i / 3) + i % 3);
  });
  const units = [...rows, ...columns, ...boxes];
  if (mode === 'diagonal') units.push(indexes.map(i => 10 * i), indexes.map(i => 8 * (i + 1)));
  if (mode === 'hyper') {
    for (const [top, left] of [[1, 1], [1, 5], [5, 1], [5, 5]]) {
      units.push(indexes.map(i => 9 * (top + Math.floor(i / 3)) + left + i % 3));
    }
  }
  return units;
}

function independentPeers(mode: SudokuMode, cell: number, units = independentUnits(mode)) {
  const peers = new Set(units.filter(unit => unit.includes(cell)).flat());
  if (mode === 'knight') {
    const row = Math.floor(cell / 9), col = cell % 9;
    for (const [dr, dc] of [[1, 2], [1, -2], [-1, 2], [-1, -2], [2, 1], [2, -1], [-2, 1], [-2, -1]]) {
      const r = row + dr, c = col + dc;
      if (r >= 0 && r < 9 && c >= 0 && c < 9) peers.add(9 * r + c);
    }
  }
  peers.delete(cell);
  return [...peers];
}

function verifyRules(board: readonly number[], mode: SudokuMode) {
  for (const unit of independentUnits(mode)) {
    assert.equal(unit.map(i => board[i]).sort().join(''), NINE);
  }
  if (mode === 'knight') board.forEach((value, cell) => {
    assert.ok(independentPeers('knight', cell).every(peer => board[peer] !== value));
  });
}

// Independent Set-based solver, deliberately separate from the production
// bit-mask implementation so a mistake in the masks cannot validate itself.
function findUpToTwo(givens: readonly number[], mode: SudokuMode): number[][] {
  const board = [...givens];
  const units = independentUnits(mode);
  const related = Array.from({ length: 81 }, (_, cell) => independentPeers(mode, cell, units));
  const completions: number[][] = [];
  function search() {
    let pick = -1;
    let options: number[] = [];
    for (let cell = 0; cell < 81; cell++) {
      if (board[cell] !== 0) continue;
      const used = new Set(related[cell].map(i => board[i]));
      const available = indexes.map(i => i + 1).filter(digit => !used.has(digit));
      if (available.length === 0) return;
      if (pick < 0 || available.length < options.length) {
        pick = cell;
        options = available;
        if (options.length === 1) break;
      }
    }
    if (pick < 0) {
      completions.push([...board]);
      return;
    }
    for (const digit of options) {
      board[pick] = digit;
      search();
      if (completions.length >= 2) break;
    }
    board[pick] = 0;
  }
  search();
  return completions;
}

test('the puzzle rolls over at Berlin midnight, including the summer offset', () => {
  assert.equal(getSudokuDate(new Date('2026-07-14T21:59:59Z')), '2026-07-14');
  assert.equal(getSudokuDate(new Date('2026-07-14T22:00:00Z')), '2026-07-15');
  assert.equal(getSudokuDate(new Date('2026-12-05T22:59:59Z')), '2026-12-05');
  assert.equal(getSudokuDate(new Date('2026-12-05T23:00:00Z')), '2026-12-06');
});

test('rejects invalid dates and modes without silently choosing another puzzle', () => {
  for (const input of ['2026-02-29', '2026-04-31', '2026-13-01', '2026-1-01', '0000-01-01', '2026-12-05Z']) {
    assert.throws(() => getDailySudoku(input, 'medium'), RangeError);
  }
  assert.throws(() => getDailySudoku('2026-12-05', 'toString' as SudokuMode), RangeError);
  assert.equal(getDailySudoku('2024-02-29', 'easy').givens.length, 81);
  assert.equal(getDailySudoku('1969-12-31', 'easy').givens.length, 81);
});

test('pins puzzle identity for existing dates and keeps returned save data independent', () => {
  const solutionHashes = ['90c517f9dc0521d6', '5619ec9baafd8319', '5f039f8b36e70634', '524d527e1286ece6'];
  const givenHashes = ['f4afc9c196416876', '618749f515030832', '4425ad256c25a8a5', '8ced0283f209ff32'];
  const examples = MODES.map(mode => getDailySudoku('2026-12-05', mode));
  const hash = (digits: number[]) => createHash('sha256').update(digits.join('')).digest('hex').slice(0, 16);
  assert.deepEqual(examples.map(p => hash(p.solution)), solutionHashes);
  assert.deepEqual(examples.map(p => hash(p.givens)), givenHashes);
  for (const puzzle of examples) {
    const same = getDailySudoku(puzzle.date, puzzle.mode);
    assert.deepEqual(same, puzzle);
    puzzle.givens.fill(0);
    puzzle.solution.fill(0);
    assert.deepEqual(getDailySudoku(same.date, same.mode), same);
  }
});

test('every one of the offline templates has one independently verified solution', () => {
  for (const mode of MODES) {
    assert.ok(SUDOKU_TEMPLATES[mode].length >= 14);
    for (const [clues, answer] of SUDOKU_TEMPLATES[mode]) {
      const givens = [...clues].map(Number);
      const solution = [...answer].map(Number);
      assert.equal(givens.length, 81);
      assert.equal(solution.length, 81);
      verifyRules(solution, mode);
      assert.ok(givens.every((digit, i) => digit === 0 || digit === solution[i]));
      assert.deepEqual(findUpToTwo(givens, mode), [solution]);
      assert.equal(rateSudoku(givens, mode), mode === 'diagonal' ? 'medium' : mode);
    }
  }
});

test('64 consecutive dates in all four modes preserve distinct boards, uniqueness and technique tiers', () => {
  const seen = new Set<string>();
  for (let day = 0; day < 64; day++) {
    const date = new Date(Date.UTC(2026, 9, 15 + day)).toISOString().slice(0, 10);
    for (const mode of MODES) {
      const puzzle = getDailySudoku(date, mode);
      const board = puzzle.givens.join('');
      assert.ok(!seen.has(board), `Duplicated board on ${date} / ${mode}`);
      seen.add(board);
      assert.ok(puzzle.givens.every((digit, i) => digit === 0 || digit === puzzle.solution[i]));
      verifyRules(puzzle.solution, mode);
      assert.equal(countSudokuSolutions(puzzle.givens, mode), 1);
      assert.equal(rateSudoku(puzzle.givens, mode), mode === 'diagonal' ? 'medium' : mode);
      assert.ok(isSolvedSudoku(puzzle.solution, puzzle));
      assert.ok(!isSolvedSudoku(puzzle.givens, puzzle));
    }
  }
});

test('both Sudoku X diagonals have rules beyond the regular puzzle constraints', () => {
  const puzzle = getDailySudoku('2026-12-05', 'diagonal');
  assert.equal(countSudokuSolutions(puzzle.givens, 'easy'), 2);
  assert.equal(countSudokuSolutions(puzzle.givens, 'diagonal'), 1);
  const classic = getDailySudoku('2026-12-05', 'easy');
  assert.equal(countSudokuSolutions(classic.solution, 'diagonal'), 0);
});

test('incomplete, changed, sparse, and invalid boards do not pass completion or validation', () => {
  const puzzle = getDailySudoku('2026-12-05', 'medium');
  const incomplete = [...puzzle.solution];
  incomplete[0] = 0;
  const incorrect = [...puzzle.solution];
  incorrect[0] = puzzle.solution[1];
  const nonDigit = [...puzzle.solution];
  nonDigit[12] = Number.NaN;
  const sparse = [...puzzle.solution];
  delete sparse[12];
  const overlong = [...puzzle.solution, 1];

  for (const invalid of [incomplete, incorrect, nonDigit, sparse, overlong]) {
    assert.equal(isSolvedSudoku(invalid, puzzle), false);
  }
  for (const invalid of [incorrect, nonDigit, sparse, overlong]) {
    assert.equal(countSudokuSolutions(invalid, 'medium'), 0);
    assert.equal(rateSudoku(invalid, 'medium'), null);
  }
  assert.equal(countSudokuSolutions(Array<number>(81).fill(0), 'medium'), 2);
});

test('the Berlin calendar assigns exactly one immutable board on each day of the rollout', () => {
  const dates = ['2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'];
  assert.deepEqual(dates.map(date => getScheduledSudoku(date).mode), [
    'medium', 'hyper', 'medium', 'diagonal', 'easy', 'knight', 'hard', 'medium', 'hyper',
  ]);
  assert.deepEqual(getScheduledSudoku('2026-12-05'), getDailySudoku('2026-12-05', 'medium'));
  assert.deepEqual(getScheduledSudoku('2026-12-06'), getDailySudoku('2026-12-06', 'hyper'));
  assert.equal(sudokuStorageKey('2026-12-05', 'medium'), 'paulik-reisch:sudoku:v1:2026-12-05:medium');
  assert.equal(sudokuStorageKey('2026-12-06', 'hyper'), 'paulik-reisch:sudoku:v2:2026-12-06:hyper');
});

for (const mode of ['hyper', 'knight'] as const) {
  test(`every ${mode} template obeys its own extra rule and has exactly one solution`, () => {
    for (const [givens, solution] of SUDOKU_VARIANT_TEMPLATES[mode]) {
      const board = Array.from(givens, Number);
      const completion = Array.from(solution, Number);
      verifyRules(completion, mode);
      assert.deepEqual(findUpToTwo(board, mode), [completion]);
      assert.equal(countSudokuSolutions(board, mode), 1);
    }
  });

  test(`the scheduled ${mode} transforms keep the v2 board valid and unique`, () => {
    const seedDays = mode === 'hyper' ? ['06', '13', '20', '27'] : ['10', '17', '24', '31'];
    for (const day of seedDays) {
      const puzzle = getScheduledSudoku(`2026-12-${day}`);
      assert.equal(puzzle.mode, mode);
      verifyRules(puzzle.solution, mode);
      assert.deepEqual(findUpToTwo(puzzle.givens, mode), [puzzle.solution]);
      assert.ok(isSolvedSudoku(puzzle.solution, puzzle));
    }
  });
}

test('Hyper forbids equal clues in an overlapping region even across classic boxes', () => {
  const board = Array<number>(81).fill(0);
  board[10] = board[30] = 4;
  assert.equal(countSudokuSolutions(board, 'medium'), 2);
  assert.equal(countSudokuSolutions(board, 'hyper'), 0);
});

test('Anti-Knight forbids equal clues a knight move apart outside classic units', () => {
  const board = Array<number>(81).fill(0);
  board[2] = board[13] = 5;
  assert.equal(countSudokuSolutions(board, 'medium'), 2);
  assert.equal(countSudokuSolutions(board, 'knight'), 0);
});
