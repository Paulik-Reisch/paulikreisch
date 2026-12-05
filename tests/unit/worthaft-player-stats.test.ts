import assert from 'node:assert/strict';
import test from 'node:test';
import { computePlayerStats, formatWorthaftMetric, parseWorthaftHistory, upsertWorthaftRecord, type WorthaftGameRecord } from '../../src/lib/worthaft-player-stats';

const game = (date: string, outcome: WorthaftGameRecord['outcome'], guesses: number, rowTimes: number[] = []): WorthaftGameRecord =>
  ({ date, outcome, guesses, rowTimes });

test('streak holds during the following day, then resets on a missed game or a loss', () => {
  const wins = [game('2026-10-24', 'won', 2), game('2026-10-25', 'won', 3)];
  assert.equal(computePlayerStats(wins, '2026-10-25').metrics.streak.value, 2);
  assert.equal(computePlayerStats(wins, '2026-10-26').metrics.streak.value, 2);
  assert.equal(computePlayerStats(wins, '2026-10-27').metrics.streak.value, 0);
  const lost = computePlayerStats([...wins, game('2026-10-26', 'lost', 6)], '2026-10-26');
  assert.equal(lost.metrics.streak.value, 0);
  assert.equal(lost.longestStreak, 2);
  const afterGap = computePlayerStats([...wins, game('2026-10-27', 'won', 2)], '2026-10-27');
  assert.deepEqual(afterGap.metrics.streak.samples.map(s => s.value), [1, 2, 1]);
});

test('legacy totals and best streak survive without inventing dated history', () => {
  const records = [game('2026-12-05', 'won', 3)];
  const totals = { games: 12, wins: 9, streak: 3, maxStreak: 6 };
  const stats = computePlayerStats(records, '2026-12-05', totals);
  assert.equal(stats.played, 12);
  assert.equal(stats.wins, 9);
  assert.equal(stats.losses, 3);
  assert.equal(stats.metrics.lossRate.value, 25);
  assert.equal(stats.metrics.winRate.value, 75);
  assert.equal(stats.longestStreak, 6);
  assert.equal(stats.metrics.streak.value, 1);
  assert.deepEqual(stats.metrics.winRate.samples, [{ date: '2026-12-05', value: 100 }]);
  assert.equal(stats.metrics.gameTime.value, null);
  assert.equal(stats.metrics.rowTime.value, null);
  const missing = computePlayerStats([], '2026-12-05');
  assert.equal(missing.metrics.winRate.value, null);
  assert.equal(missing.metrics.lossRate.value, null);
});

test('timing is weighted per row, uses only complete timings for game averages, and keeps unknown samples null', () => {
  const records = [
    game('2026-11-15', 'won', 2, [10000, 30000]),
    game('2026-11-16', 'won', 4, [20000, 40000, 50000, 10000]),
    game('2026-11-17', 'lost', 6, [60000]),
    game('2026-11-18', 'won', 3),
  ];
  const stats = computePlayerStats(records, '2026-11-18');
  assert.equal(stats.metrics.gameTime.value, 80000);
  assert.equal(stats.metrics.rowTime.value, 220000 / 7);
  assert.equal(stats.metrics.averageGuesses.value, 3);
  assert.equal(stats.metrics.cleanSolveRate.value, 200 / 3);
  assert.equal(stats.metrics.averageGuesses.samples[2].value, null);
  assert.equal(stats.metrics.gameTime.samples[2].value, null);
  assert.equal(stats.metrics.rowTime.samples[2].value, 60000);
  assert.equal(stats.metrics.rowTime.samples[3].value, null);
  assert.equal(formatWorthaftMetric('gameTime', 80000), '1:20 Min.');
  assert.equal(formatWorthaftMetric('rowTime', null), '—');
  assert.equal(formatWorthaftMetric('winRate', 66.667), '66,7 %');
});

test('stored records reject invalid dates and impossible losses, and allow idempotent backfill of row timings', () => {
  const older = game('2026-12-03', 'won', 2);
  const later = game('2026-12-04', 'won', 2, [1000, 2000]);
  const invalidDate = game('2026-02-29', 'won', 2);
  assert.deepEqual(parseWorthaftHistory('{"invalid":true}'), []);
  assert.deepEqual(parseWorthaftHistory('[null]'), []);
  const parsed = parseWorthaftHistory(JSON.stringify([later, older, invalidDate, game('2026-12-01', 'lost', 5), { ...later, rowTimes: [999] }]));
  assert.deepEqual(parsed, [older, later]);
  const complete = game('2026-12-03', 'won', 2, [100, 200]);
  assert.deepEqual(upsertWorthaftRecord(parsed, complete), [complete, later]);
  assert.deepEqual(upsertWorthaftRecord(parsed, later), parsed);
  assert.deepEqual(upsertWorthaftRecord(parsed, game('2026-12-03', 'lost', 6)), parsed);
});

