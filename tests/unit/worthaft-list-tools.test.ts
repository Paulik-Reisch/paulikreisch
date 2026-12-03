import test from 'node:test';
import assert from 'node:assert/strict';
import { addWords, parseWordInput, removeWords, shuffleWords } from '../../src/lib/worthaft-list-tools';
import { getWorthaftWordOfTheDay } from '../../src/lib/worthaft-daily-word';

const list = ['birne', 'apfel', 'fähre', 'wolke', 'spree', 'mainz', 'basel'];

test('parses comma, semicolon, space and line separated input in lower case', () => {
  assert.deepEqual(parseWordInput('Mainz, BASEL;\nTrier  Worms'), ['mainz', 'basel', 'trier', 'worms']);
});

test('adds new words at the end and reports skipped and invalid entries', () => {
  const result = addWords(list, 'Trier, birne, zu, Worms, trier');
  assert.deepEqual(result.words, [...list, 'trier', 'worms']);
  assert.deepEqual(result.applied, ['trier', 'worms']);
  assert.deepEqual(result.skipped, ['birne']);
  assert.deepEqual(result.invalid, ['zu']);
});

test('removes only words that are present', () => {
  const result = removeWords(list, 'apfel, spree, zebra, ab');
  assert.deepEqual(result.words, ['birne', 'fähre', 'wolke', 'mainz', 'basel']);
  assert.deepEqual(result.applied, ['apfel', 'spree']);
  assert.deepEqual(result.skipped, ['zebra']);
  assert.deepEqual(result.invalid, ['ab']);
});

test('shuffle keeps all words and does not mutate the input', () => {
  const copy = [...list];
  const result = shuffleWords(list, { random: () => 0.3 });
  assert.deepEqual([...result].sort(), [...list].sort());
  assert.deepEqual(list, copy);
});

test('shuffle can keep the word of the day', () => {
  const date = '2026-12-03';
  const long = Array.from({ length: 200 }, (_, i) => `w${String(i).padStart(3, '0')}x`.replace(/\d/g, d => 'abcdefghij'[Number(d)]));
  for (const seed of [0.1, 0.5, 0.9]) {
    let state = seed;
    const random = () => (state = (state * 9301 + 49297) % 233280 / 233280 + 0.0001) % 1;
    const shuffled = shuffleWords(long, { pin: { word: getWorthaftWordOfTheDay(long, date).toLowerCase(), date }, random });
    assert.equal(getWorthaftWordOfTheDay(shuffled, date), getWorthaftWordOfTheDay(long, date));
    assert.notDeepEqual(shuffled, long);
  }
});

test('shuffle pin survives a changed list length', () => {
  const date = '2026-12-03';
  const base = Array.from({ length: 50 }, (_, i) => `a${'abcdefghijklmnopqrstuvwxyz'[i % 26]}${'abcdefghijklmnopqrstuvwxyz'[Math.floor(i / 26)]}xx`);
  const pinned = base[7];
  const grown = [...base, 'trier', 'worms', 'basel'];
  const shuffled = shuffleWords(grown, { pin: { word: pinned, date } });
  assert.equal(shuffled[(shuffled.length + (Math.floor((Date.UTC(2026, 11, 3) - Date.UTC(2024, 0, 1)) / 86400000) % shuffled.length)) % shuffled.length], pinned);
});
