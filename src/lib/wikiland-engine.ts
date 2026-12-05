import { WIKI_ARTICLES } from './wikiland-data';

/** `lemmas` maps a normalized word form to its normalized base form (Autos -> auto, kennst -> kennen). Optional: without it only exact forms match. */
export type WikiArticle = { id: string; title: string; paragraphs: string[]; sourceUrl: string; revisionId: number; category: string; lemmas?: Readonly<Record<string, string>> };
export type WikiGame = { version: 1; puzzleId: string; mode: 'daily' | 'free'; date: string; guesses: string[]; hints: string[]; elapsed: number; givenUp: boolean; revisionAware?: boolean; legacyWon?: boolean; starterReveal?: 1 };
export type WikiToken = { text: string; word: boolean; key: string };
export type GuessOutcome = 'hit' | 'miss' | 'duplicate' | 'invalid' | 'finished';

/** Exact normalized spellings; no speculative stemming or substring matching. */
export function normalizeWord(text: string): string {
  return text.trim().toLocaleLowerCase('de').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').normalize('NFKD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ');
}

/** Count letters, not combining accents, punctuation, or UTF-16 code units. */
export function countLetters(text: string): number {
  return (text.normalize('NFC').match(/\p{L}/gu) ?? []).length;
}

export function tokenize(text: string): WikiToken[] {
  return (text.match(/[\p{L}\p{M}]+|[^\p{L}\p{M}]+/gu) ?? []).map(text => ({ text, word: /^[\p{L}\p{M}]+$/u.test(text), key: /^[\p{L}\p{M}]+$/u.test(text) ? normalizeWord(text) : '' }));
}

const COMMON_WORDS = new Set('der die das des dem den ein eine einer eines einem einen und oder aber als auch an am auf aus bei bis da dass denn durch ein für gegen im in ins ist mit nach nicht noch nur ob ohne seit so um und vom von vor war waren was wie wird zu zum zur sind wurde werden sich es er sie ihr ihre seiner sein dessen sowie'.split(' ').map(normalizeWord));
export const isCommonWord = (key: string): boolean => COMMON_WORDS.has(key);

/** Standard form of a normalized word. Base forms that are common words are ignored, so no hidden word can collapse into an always-visible one. */
export function canonKey(article: WikiArticle | undefined, key: string): string {
  const lemma = article?.lemmas && Object.prototype.hasOwnProperty.call(article.lemmas, key) ? article.lemmas[key] : undefined;
  return lemma && !isCommonWord(lemma) ? lemma : key;
}
export const getArticle = (id: string): WikiArticle | undefined => WIKI_ARTICLES.find(article => article.id === id);

const BERLIN_DATE = new Intl.DateTimeFormat('en', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' });
export function berlinDate(now = new Date()): string {
  const parts = BERLIN_DATE.formatToParts(now);
  const part = (name: string) => parts.find(value => value.type === name)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function isWikiDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

export function dailyArticle(date: string): WikiArticle {
  if (!isWikiDate(date)) throw new Error('Invalid Wikiland date.');
  if (!WIKI_ARTICLES.length) throw new Error('Wikiland needs at least one article.');
  const day = Math.floor(Date.parse(`${date}T00:00:00Z`) / 86400000);
  return WIKI_ARTICLES[((day % WIKI_ARTICLES.length) + WIKI_ARTICLES.length) % WIKI_ARTICLES.length];
}

export function createDailyGame(date = berlinDate()): WikiGame {
  const article = dailyArticle(date);
  return { version: 1, puzzleId: article.id, mode: 'daily', date, guesses: [], hints: [], elapsed: 0, givenUp: false, revisionAware: true, starterReveal: 1 };
}

function titleKey(article: WikiArticle): string {
  return normalizeWord(article.title).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function titleWords(article: WikiArticle): WikiToken[] {
  return tokenize(article.title).filter(token => token.word && !isCommonWord(token.key)).map(token => ({ ...token, key: canonKey(article, token.key) }));
}

/** Free starter words: the most frequent non-title words are open from the start, so a round never begins blind. */
export const STARTER_WORDS = 6;
const STARTER_MIN_WORDS = 200;
/** Same word family as a title word: compounds (Vulkanausbruch), inflections (Vulkans, Bienen/Biene) and prefixes. */
function relatedToTitle(key: string, title: Set<string>): boolean {
  return [...title].some(word => {
    if (word.length >= 4 && (key.includes(word) || word.includes(key))) return true;
    let shared = 0;
    while (shared < key.length && shared < word.length && key[shared] === word[shared]) shared++;
    return shared >= 6 || shared >= Math.max(4, Math.min(key.length, word.length) - 2);
  });
}
const starterCache = new WeakMap<WikiArticle, string[]>();
export function starterWords(article: WikiArticle): string[] {
  const cached = starterCache.get(article);
  if (cached) return cached;
  const title = new Set(titleWords(article).map(token => token.key));
  const counts = new Map<string, number>();
  const tokens = article.paragraphs.flatMap(tokenize);
  // Short texts stay fully hidden: starter words only make sense for a real article.
  if (tokens.filter(token => token.word).length < STARTER_MIN_WORDS) { starterCache.set(article, []); return []; }
  tokens.forEach(token => {
    const key = canonKey(article, token.key);
    if (token.word && key.length > 3 && !isCommonWord(token.key) && !isCommonWord(key) && !relatedToTitle(key, title)) counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  const words = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'de')).slice(0, STARTER_WORDS).map(([key]) => key);
  starterCache.set(article, words);
  return words;
}

/** New daily rounds show ~10% of previously masked body occurrences, not
 * 10% of unique words. The title and its word families are never sampled. */
export function starterOccurrences(date: string, version: WikiGame['starterReveal'], article: WikiArticle, tokens: readonly WikiToken[]): Set<WikiToken> {
  if (version !== 1) return new Set();
  const previous = new Set(starterWords(article));
  const title = new Set(titleWords(article).map(token => token.key));
  let hidden = 0;
  let seed = 2166136261;
  for (const char of `${date}:${article.id}:${article.revisionId}`) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619);
  const candidates: { token: WikiToken; index: number; score: number }[] = [];
  tokens.forEach((token, index) => {
    if (!token.word || isCommonWord(token.key)) return;
    const key = canonKey(article, token.key);
    if (previous.has(key)) return;
    hidden++;
    if (relatedToTitle(key, title) || relatedToTitle(token.key, title)) return;
    // A stable mixed index avoids locale-dependent ordering and clustering
    // repeated words. No interaction, time of day or browser RNG affects it.
    let score = (seed ^ index) >>> 0;
    score = Math.imul(score ^ (score >>> 16), 0x7feb352d);
    score = Math.imul(score ^ (score >>> 15), 0x846ca68b);
    candidates.push({ token, index, score: (score ^ (score >>> 16)) >>> 0 });
  });
  candidates.sort((a, b) => a.score - b.score || a.index - b.index);
  return new Set(candidates.slice(0, Math.round(hidden * 0.1)).map(candidate => candidate.token));
}

function alreadyFound(game: WikiGame, article: WikiArticle): Set<string> {
  const found = new Set([...game.guesses, ...game.hints, ...starterWords(article)].map(key => canonKey(article, key)));
  if (found.has(titleKey(article))) titleWords(article).forEach(token => found.add(token.key));
  return found;
}

type GameFacts = { article: WikiArticle | undefined; found: Set<string>; won: boolean };
// Engine transitions return new states. Share derived sets across thousands of tokens
// during a render instead of rebuilding the complete guess history for each token.
const factsCache = new WeakMap<WikiGame, GameFacts>();
function gameFacts(game: WikiGame, override?: WikiArticle): GameFacts {
  const cached = factsCache.get(game);
  const article = override ?? getArticle(game.puzzleId);
  if (cached && cached.article === article) return cached;
  const found = article ? alreadyFound(game, article) : new Set<string>();
  const required = article ? titleWords(article) : [];
  const facts = { article, found, won: !game.givenUp && (game.legacyWon === true || (required.length > 0 && required.every(token => found.has(token.key)))) };
  factsCache.set(game, facts);
  return facts;
}

export const isWon = (game: WikiGame, article?: WikiArticle): boolean => gameFacts(game, article).won;

/** Preserve a solved v1 round when the full Wikipedia title has a suffix. */
export function upgradeLegacyGame(game: WikiGame): WikiGame {
  if (game.revisionAware) return game;
  return { ...game, revisionAware: true, ...(isWon(game) ? { legacyWon: true } : {}) };
}

export function isRevealed(token: WikiToken, game: WikiGame, _inTitle = false, article?: WikiArticle): boolean {
  if (!token.word || isCommonWord(token.key) || game.givenUp) return true;
  const facts = gameFacts(game, article);
  return facts.won || facts.found.has(canonKey(facts.article, token.key));
}

const tokenCache = new WeakMap<WikiArticle, WikiToken[]>();
const allTokens = (article: WikiArticle) => {
  const cached = tokenCache.get(article);
  if (cached) return cached;
  const tokens = [article.title, ...article.paragraphs].flatMap(tokenize);
  tokenCache.set(article, tokens);
  return tokens;
};

const frequencyCache = new WeakMap<WikiArticle, Map<string, number>>();
function frequencies(article: WikiArticle): Map<string, number> {
  const cached = frequencyCache.get(article);
  if (cached) return cached;
  const counts = new Map<string, number>();
  allTokens(article).forEach(token => {
    if (token.word) counts.set(canonKey(article, token.key), (counts.get(canonKey(article, token.key)) ?? 0) + 1);
  });
  frequencyCache.set(article, counts);
  return counts;
}

/** Validate hints only once the complete pinned article has been loaded. */
export function hasValidHints(game: WikiGame, article: WikiArticle, legacyArticle?: WikiArticle): boolean {
  const counts = frequencies(article);
  const title = titleKey(article);
  return game.hints.every(hint => counts.has(canonKey(article, hint))) && game.guesses.every(guess => !guess.includes(' ') || guess === title || ((!game.revisionAware || game.legacyWon) && !!legacyArticle && guess === titleKey(legacyArticle)));
}

export function getGuessMatchKeys(article: WikiArticle, guess: string): Set<string> {
  const key = normalizeWord(guess);
  return new Set(key === titleKey(article) ? titleWords(article).map(token => token.key) : [canonKey(article, key)]);
}

export function getGuessHits(article: WikiArticle, guess: string): number {
  const counts = frequencies(article);
  return [...getGuessMatchKeys(article, guess)].reduce((total, word) => total + (counts.get(word) ?? 0), 0);
}

export function submitGuess(game: WikiGame, input: string, override?: WikiArticle): { game: WikiGame; outcome: GuessOutcome; hits: number } {
  const article = override ?? getArticle(game.puzzleId);
  if (!article || game.givenUp || isWon(game, article)) return { game, outcome: 'finished', hits: 0 };
  const key = normalizeWord(input);
  const phrase = key.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const fullTitle = phrase === titleKey(article);
  if (!key || key.length > 160 || (!fullTitle && (!/^[\p{L}]+$/u.test(key) || key.length > 80))) return { game, outcome: 'invalid', hits: 0 };
  const canonical = fullTitle ? phrase : canonKey(article, key);
  const found = alreadyFound(game, article);
  if (game.guesses.includes(canonical) || found.has(canonical) || isCommonWord(canonical) || isCommonWord(key)) return { game, outcome: 'duplicate', hits: 0 };
  const matches = new Set(fullTitle ? titleWords(article).map(token => token.key) : [canonical]);
  const counts = frequencies(article);
  const hits = [...matches].reduce((total, word) => total + (!isCommonWord(word) && !found.has(word) ? counts.get(word) ?? 0 : 0), 0);
  return { game: { ...game, guesses: [...game.guesses, canonical] }, outcome: hits ? 'hit' : 'miss', hits };
}

export function applyHint(game: WikiGame, override?: WikiArticle): WikiGame {
  const article = override ?? getArticle(game.puzzleId);
  if (!article || game.givenUp || isWon(game, article)) return game;
  const found = alreadyFound(game, article);
  const title = new Set(titleWords(article).map(token => token.key));
  const frequency = new Map<string, number>();
  allTokens(article).forEach(token => {
    const key = canonKey(article, token.key);
    if (token.word && !isCommonWord(token.key) && !isCommonWord(key) && !found.has(key) && !relatedToTitle(key, title)) frequency.set(key, (frequency.get(key) ?? 0) + 1);
  });
  const key = [...frequency].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'de'))[0]?.[0];
  // A hint never reveals the title or its word family; without other words it gives nothing.
  return key ? { ...game, hints: [...game.hints, key] } : game;
}
