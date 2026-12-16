import assert from 'node:assert/strict';
import test from 'node:test';
import { GAMES_INDEXABLE_PATHS, isGamesPreviewOnlyPath, WORTHAFT_ENDGEGNER_PATH } from '../../src/lib/games-host-policy';
import { ENDGEGNER_WORDS } from '../../src/lib/worthaft-endgegner-words';
import { ENDGEGNER_STORAGE, endgegnerStatus, getEndgegnerSolution, isEndgegnerGuess, parseEndgegner, startEndgegner, submitEndgegner } from '../../src/lib/worthaft-endgegner';
import { uppercaseWorthaftWord } from '../../src/lib/worthaft-letters';
import { scoreWorthaftGuess } from '../../src/lib/worthaft-game-state';

const day = '2026-12-16';
const started = startEndgegner(day, 1000);

test('the experiment stays out of the index and uses separate local storage', () => {
  assert.ok(!GAMES_INDEXABLE_PATHS.some(path => String(path) === WORTHAFT_ENDGEGNER_PATH));
  assert.equal(ENDGEGNER_STORAGE, 'worthaft-endgegner-v1');
  assert.ok(isGamesPreviewOnlyPath(WORTHAFT_ENDGEGNER_PATH));
});
test('all curated answers are distinct, playable five-letter dictionary words', () => {
  assert.equal(new Set(ENDGEGNER_WORDS).size, ENDGEGNER_WORDS.length);
  assert.ok(ENDGEGNER_WORDS.every(word => isEndgegnerGuess(uppercaseWorthaftWord(word))));
  assert.ok(!isEndgegnerGuess('PUTOS'));
  assert.notEqual(getEndgegnerSolution(day), getEndgegnerSolution('2026-12-17'));
});
test('six minutes elapse from start, including background time', () => {
  assert.equal(endgegnerStatus(started, 'GNEIS', 360999), 'playing');
  assert.equal(endgegnerStatus(started, 'GNEIS', 361000), 'timeout');
  assert.equal(submitEndgegner(started, 'GNEIS', 'GNEIS', 361000), started);
});
test('a valid hit on the twelfth attempt wins and stays won after the deadline', () => {
  const wins = submitEndgegner({ ...started, guesses: ['AXIOM', 'EDIKT', 'FINTE', 'BARKE', 'KALIF', 'KIMME', 'KOBEN', 'MALUS', 'PINNE', 'POLYP', 'RAMPE'] }, 'GNEIS', 'GNEIS', 2000);
  assert.equal(wins.guesses.length, 12);
  assert.equal(endgegnerStatus(wins, 'GNEIS', 900000), 'won');
});
test('the twelfth miss closes the round', () => {
  const misses = submitEndgegner({ ...started, guesses: ['AXIOM', 'EDIKT', 'FINTE', 'BARKE', 'KALIF', 'KIMME', 'KOBEN', 'MALUS', 'PINNE', 'POLYP', 'RAMPE'] }, 'GNEIS', 'TILDE', 2000);
  assert.equal(endgegnerStatus(misses, 'TILDE', 2000), 'spent');
  assert.equal(submitEndgegner(misses, 'TILDE', 'TILDE', 2001), misses);
});
test('invalid and duplicate guesses do not consume an attempt', () => {
  const round = { ...started, guesses: ['AXIOM'] };
  assert.equal(submitEndgegner(round, 'AXIOM', 'GNEIS', 5000), round);
  assert.equal(submitEndgegner(round, 'XXXXX', 'GNEIS', 5000), round);
});
test('reload restores an absolute deadline, but a different day does not restore', () => {
  assert.deepEqual(parseEndgegner(JSON.stringify(started), day), { day, guesses: [], deadline: 361000 });
  assert.equal(parseEndgegner(JSON.stringify(started), '2026-12-17'), null);
});
test('scoring does not count more duplicates than exist in the solution', () => {
  assert.deepEqual(scoreWorthaftGuess('KIMME', 'MITRA'), ['absent', 'correct', 'present', 'absent', 'absent']);
});
