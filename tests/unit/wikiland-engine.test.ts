import test from 'node:test';
import assert from 'node:assert/strict';
import { WIKI_ARTICLES } from '../../src/lib/wikiland-data';
import { getArticle, starterWords, STARTER_WORDS, applyHint, berlinDate, createDailyGame, dailyArticle, getGuessHits, hasValidHints, isCommonWord, isRevealed, isWikiDate, isWon, normalizeWord, starterOccurrences, submitGuess, tokenize, upgradeLegacyGame, type WikiArticle, type WikiGame } from '../../src/lib/wikiland-engine';

const fixture: WikiArticle = { id: 'wikiland-engine-fixture', title: 'Die blaue Brücke', paragraphs: ['Die blaue Brücke ist eine Brücke über einen Fluss. Der Fluss ist 42 Kilometer lang.', 'Brücken verbinden Orte. Am Fluss wachsen Bäume. Ein Café liegt am Fluss.'], sourceUrl: 'https://de.wikipedia.org/wiki/Br%C3%BCcke', revisionId: 1, category: 'Test' };
WIKI_ARTICLES.push(fixture);
const game = (): WikiGame => ({ version: 1, puzzleId: fixture.id, mode: 'free', date: '2026-11-01', guesses: [], hints: [], elapsed: 0, givenUp: false });

test('Unicode tokens preserve punctuation and normalize German spellings without substring matches', () => {
  const text = 'Bäume, STRAẞE – Café: 42!';
  const tokens = tokenize(text);
  assert.equal(tokens.map(token => token.text).join(''), text);
  assert.deepEqual(tokens.filter(token => token.word).map(token => token.key), ['baeume', 'strasse', 'cafe']);
  assert.equal(normalizeWord('  ÜBER  '), normalizeWord('ueber'));
  assert.equal(isCommonWord('die'), true);
  assert.equal(isCommonWord('bruecke'), false);
  assert.equal(getGuessHits(fixture, 'Bruecke'), 3);
  assert.equal(getGuessHits(fixture, 'Brücken'), 1);
  assert.equal(getGuessHits(fixture, 'Brueck'), 0);
});

test('the single daily schedule uses Berlin dates and is deterministic', () => {
  assert.equal(berlinDate(new Date('2026-10-31T23:30:00Z')), '2026-11-01');
  assert.equal(berlinDate(new Date('2026-07-01T22:30:00Z')), '2026-07-02');
  assert.equal(isWikiDate('2026-02-30'), false);
  assert.equal(isWikiDate('2026-11-01'), true);
  assert.throws(() => dailyArticle('invalid'));
  assert.equal(createDailyGame('2026-11-01').puzzleId, dailyArticle('2026-11-01').id);
  assert.equal(dailyArticle('2026-11-01'), dailyArticle('2026-11-01'));
  assert.deepEqual(createDailyGame('2026-11-01'), createDailyGame('2026-11-01'));
  assert.notEqual(createDailyGame('2026-11-01').puzzleId, createDailyGame('2026-11-02').puzzleId);
});

test('single guesses reveal every exact occurrence and count misses without mutating previous state', () => {
  const initial = game();
  const result = submitGuess(initial, 'BRÜCKE');
  assert.equal(result.outcome, 'hit');
  assert.equal(result.hits, 3);
  assert.deepEqual(initial.guesses, []);
  assert.deepEqual(result.game.guesses, ['bruecke']);
  assert.equal(isWon(result.game), false);
  assert.equal(isRevealed(tokenize('Brücke')[0], result.game), true);
  assert.equal(isRevealed(tokenize('Brücken')[0], result.game), false);
  const miss = submitGuess(result.game, 'Unbekannt');
  assert.equal(miss.outcome, 'miss');
  assert.equal(miss.hits, 0);
  assert.deepEqual(miss.game.guesses, ['bruecke', 'unbekannt']);
});

test('duplicate and already-visible guesses cost no attempt; malformed guesses are rejected', () => {
  const state = submitGuess(game(), 'Bäume').game;
  assert.equal(submitGuess(state, 'BAEUME').outcome, 'duplicate');
  assert.equal(submitGuess(state, 'die').outcome, 'duplicate');
  assert.equal(submitGuess(state, 'BAEUME').game, state);
  for (const input of ['', 'nicht der titel', 'a'.repeat(81), '123', '<script>alert(1)</script>']) {
    assert.equal(submitGuess(state, input).outcome, 'invalid');
    assert.equal(submitGuess(state, input).game, state);
  }
});

test('finding all meaningful title words or the full title wins and reveals the article', () => {
  const partial = submitGuess(game(), 'blaue').game;
  assert.equal(isWon(partial), false);
  const won = submitGuess(partial, 'Bruecke').game;
  assert.equal(isWon(won), true);
  assert.equal(isRevealed(tokenize('Kilometer')[0], won), true);
  assert.equal(submitGuess(won, 'Fluss').outcome, 'finished');
  assert.equal(isWon(submitGuess(game(), 'Die blaue Bruecke').game), true);
  assert.equal(isRevealed(tokenize('die')[0], game(), true), true);
  assert.equal(isRevealed(tokenize('42!')[0], game()), true);
});

test('hints reveal recurring non-title words, remain distinct, and stop after finishing', () => {
  const initial = game();
  const hinted = applyHint(initial);
  assert.deepEqual(hinted.hints, ['fluss']);
  assert.deepEqual(initial.hints, []);
  assert.equal(submitGuess(hinted, 'Fluss').outcome, 'duplicate');
  let current = hinted;
  for (let i = 0; i < 30; i++) current = applyHint(current);
  // Hints run out before the title: its words and their word family are never given away.
  assert.equal(isWon(current), false);
  assert.ok(current.hints.every(hint => !hint.startsWith('bruecke') && !hint.startsWith('blau')));
  assert.equal(new Set(current.hints).size, current.hints.length);
  assert.equal(applyHint(current), current);
  const givenUp = { ...game(), givenUp: true };
  assert.equal(isWon(givenUp), false);
  assert.equal(isRevealed(tokenize('Brücke')[0], givenUp), true);
  assert.equal(applyHint(givenUp), givenUp);
  assert.equal(submitGuess(givenUp, 'Brücke').outcome, 'finished');
});

test('every bundled article can be solved by entering its complete title', () => {
  for (const article of WIKI_ARTICLES) {
    const current = { ...game(), puzzleId: article.id };
    const result = submitGuess(current, article.title);
    assert.equal(result.outcome, 'hit', article.title);
    assert.equal(isWon(result.game), true, article.title);
  }
});

import { countLetters } from '../../src/lib/wikiland-engine';

test('letter counts ignore decomposed accents and punctuation', () => {
  assert.equal(countLetters('A\u0308pfel'), 5);
  assert.equal(countLetters('Straße'), 6);
  assert.equal(countLetters('é-2'), 1);
});


test('full revision drives guesses, repeated words, hints and title matching', () => {
  const full = { ...fixture, title: 'Die blaue Brücke (Bauwerk)', paragraphs: ['Quarz Quarz an einem Fluss.', 'Ein Abschnitt mit Quarz und einer Brücke.'] };
  const result = submitGuess(game(), 'Quarz', full);
  assert.equal(result.hits, 3);
  assert.equal(isRevealed(tokenize('Quarz')[0], result.game, false, full), true);
  const hinted = applyHint(game(), full);
  assert.deepEqual(hinted.hints, ['quarz']);
  assert.equal(hasValidHints(hinted, full), true);
  assert.equal(hasValidHints({ ...hinted, hints: ['fehlt'] }, full), false);
  const solved = submitGuess(game(), 'Die blaue Brücke Bauwerk', full);
  assert.equal(isWon(solved.game, full), true);
});


test('legacy solved games stay solved with a newly restored title suffix', () => {
  const legacy = { ...game(), guesses: ['die blaue bruecke'] };
  const full = { ...fixture, title: 'Die blaue Brücke (Bauwerk)' };
  assert.equal(isWon(legacy, full), false);
  const migrated = upgradeLegacyGame(legacy);
  assert.equal(isWon(migrated, full), true);
  assert.deepEqual(migrated.guesses, legacy.guesses);
  assert.deepEqual(migrated.hints, legacy.hints);
});

test('new games do not acquire legacy win status on reload', () => {
  const current = { ...game(), revisionAware: true, guesses: ['blaue', 'bruecke'] };
  const full = { ...fixture, title: 'Die blaue Brücke (Bauwerk)' };
  assert.equal(isWon(upgradeLegacyGame(current), full), false);
});

test('long articles start with a few free frequent non-title words; short ones do not', () => {
  const long: WikiArticle = { ...fixture, id: 'starter-long', title: 'Quellfluss', paragraphs: [`${'Gletscher Wasser Gestein Tal Berg Schnee '.repeat(40)}Quellfluss`] };
  const words = starterWords(long);
  assert.ok(words.length > 0 && words.length <= STARTER_WORDS);
  assert.ok(!words.includes('quellfluss'));
  const started: WikiGame = { ...game(), puzzleId: long.id };
  assert.equal(isRevealed(tokenize('Gletscher')[0], started, false, long), true);
  assert.equal(submitGuess(started, 'Gletscher', long).outcome, 'duplicate');
  assert.equal(isWon(started, long), false);
  assert.deepEqual(starterWords(fixture), []);
});

test('starter words never contain, extend or inflect a title word', () => {
  const body = 'Vulkan Vulkans Vulkanausbruch Ausbruch Magma Lava Asche Krater Gestein '.repeat(30);
  const article: WikiArticle = { ...fixture, id: 'starter-vulkan', title: 'Vulkan', paragraphs: [body] };
  const words = starterWords(article);
  assert.ok(words.includes('magma'));
  for (const word of words) assert.ok(!word.includes('vulkan'), word);
  const bees: WikiArticle = { ...fixture, id: 'starter-bienen', title: 'Bienen', paragraphs: ['Biene Bienenstock Bienen Honig Nektar Blüte Königin Wabe '.repeat(30)] };
  for (const word of starterWords(bees)) assert.ok(!word.startsWith('bien'), word);
  assert.ok(starterWords(bees).includes('honig'));
});

test('starter words skip derived adjectives of the title (Magnetismus, magnetische)', () => {
  const article: WikiArticle = { ...fixture, id: 'starter-magnet', title: 'Magnetismus', paragraphs: ['magnetische magnetischen Magnetfeld Eisen Pol Kraft Strom '.repeat(30)] };
  const words = starterWords(article);
  for (const word of words) assert.ok(!word.startsWith('magnet'), word);
  assert.ok(words.includes('eisen'));
});

test('hints never reveal a derivative of the title', () => {
  const article: WikiArticle = { ...fixture, id: 'hint-vulkan', title: 'Vulkan', paragraphs: ['Vulkanausbruch Vulkans Vulkanismus Vulkanausbruch Vulkanausbruch Magma Magma Lava'] };
  let current: WikiGame = { ...game(), puzzleId: article.id };
  for (let i = 0; i < 10; i++) current = applyHint(current, article);
  assert.deepEqual(current.hints, ['magma', 'lava']);
  assert.equal(isWon(current, article), false);
});

const formsArticle: WikiArticle = { ...fixture, id: 'forms-fixture', title: 'Das alte Haus', paragraphs: ['Das Auto steht vor dem Haus. Viele Autos und Häuser stehen hier. Ich kenne es, du kennst es, wir wollen es kennen. Ihm gehört nichts.'], lemmas: { autos: 'auto', haeuser: 'haus', hauses: 'haus', kenne: 'kennen', kennst: 'kennen', ihm: 'er' } };
WIKI_ARTICLES.push(formsArticle);
const formsGame = (): WikiGame => ({ ...game(), puzzleId: formsArticle.id });

test('plural and conjugated forms count as one word, stored and shown as the standard form', () => {
  const plural = submitGuess(formsGame(), 'Autos', formsArticle);
  assert.equal(plural.outcome, 'hit');
  assert.equal(plural.hits, 2);
  assert.deepEqual(plural.game.guesses, ['auto']);
  assert.equal(isRevealed(tokenize('Auto')[0], plural.game, false, formsArticle), true);
  assert.equal(isRevealed(tokenize('Autos')[0], plural.game, false, formsArticle), true);
  assert.equal(submitGuess(plural.game, 'Auto', formsArticle).outcome, 'duplicate');
  const verb = submitGuess(formsGame(), 'kennst', formsArticle);
  assert.equal(verb.hits, 3);
  assert.deepEqual(verb.game.guesses, ['kennen']);
  assert.equal(getGuessHits(formsArticle, 'kenne'), 3);
});

test('a plural guess reveals the singular and a common base form never hides a word', () => {
  const result = submitGuess(formsGame(), 'Häuser', formsArticle);
  assert.equal(result.hits, 3);
  assert.deepEqual(result.game.guesses, ['haus']);
  assert.equal(isRevealed(tokenize('Haus')[0], result.game, false, formsArticle), true);
  const pronoun = submitGuess(formsGame(), 'ihm', formsArticle);
  assert.equal(pronoun.outcome, 'hit');
  assert.equal(isRevealed(tokenize('Ihm')[0], pronoun.game, false, formsArticle), true);
});

test('title forms win as the title, hints and old saves keep working with forms', () => {
  const won = submitGuess(submitGuess(formsGame(), 'Hauses', formsArticle).game, 'alte', formsArticle);
  assert.equal(isWon(won.game, formsArticle), true);
  let current = formsGame();
  for (let i = 0; i < 20; i++) current = applyHint(current, formsArticle);
  assert.ok(current.hints.every(hint => hint !== 'haus'));
  assert.equal(hasValidHints({ ...formsGame(), hints: ['autos', 'kenne'] }, formsArticle), true);
  assert.deepEqual(getArticle(formsArticle.id)?.lemmas?.autos, 'auto');
});

test('new rounds reveal about ten percent of formerly hidden occurrences without touching the title', () => {
  const full = { ...fixture, title: 'Vulkan (Geologie)', lemmas: { vulkanen: 'vulkan' },
    paragraphs: [`${'Magma Lava Asche Basalt Vulkan Vulkans Vulkanausbruch Vulkanen Geologie geologische Krater Schlot Geröll Sonne Wasser Forschung Höhenlage Dampf Gestein '.repeat(30)} und Der`] };
  const date = '2026-11-01';
  const tokens = full.paragraphs.flatMap(tokenize);
  const old = tokens.filter(token => token.word && !isRevealed(token, game(), false, full));
  const open = starterOccurrences(date, 1, full, tokens);
  assert.equal(open.size, Math.round(old.length * 0.1));
  const other = starterOccurrences(date, 1, { ...full }, tokens);
  assert.deepEqual(tokens.map(token => open.has(token)), tokens.map(token => other.has(token)));
  assert.equal(starterOccurrences(date, undefined, full, tokens).size, 0);
  for (const token of open) {
    assert.ok(old.includes(token));
    assert.ok(!/vulkan|geolog/.test(token.key));
  }
  assert.ok(old.some(token => open.has(token) && old.some(other => other.key === token.key && !open.has(other))));
  assert.equal(isWon({ ...game(), starterReveal: 1 }, full), false);
  assert.equal(submitGuess({ ...game(), starterReveal: 1 }, [...open][0].key, full).outcome, 'hit');
});
