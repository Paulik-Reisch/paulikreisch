import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { applyHint, createDailyGame, normalizeWord, type WikiGame } from '../../src/lib/wikiland-engine';
import { archiveLegacyWikiGame, loadWikiGame, migrateLegacyWikiGame, parseWikiGame, readWikiGameCookies, saveWikiGame, serializeWikiGame, wikiDayKey, WIKI_COOKIE, WIKI_LOCAL } from '../../src/lib/wikiland-storage';

function saved(): WikiGame { return createDailyGame('2026-11-01'); }
function miss(index: number): string {
  let letters = '';
  do { letters = String.fromCharCode(97 + index % 26) + letters; index = Math.floor(index / 26) - 1; } while (index >= 0);
  return `unbekannt${letters}`;
}

function legacyCookies(game: WikiGame): Map<string, string> {
  const raw = serializeWikiGame(game);
  let hash = 2166136261;
  for (const char of raw) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  const count = Math.ceil(raw.length / 3450);
  const parts = new Map<string, string>();
  for (let i = 0; i < count; i++) parts.set(`${WIKI_COOKIE}_${i}`, `${(hash >>> 0).toString(16).padStart(8, '0')}.${count}.${i}.${raw.slice(i * 3450, (i + 1) * 3450)}`);
  return parts;
}

function localHarness(t: TestContext) {
  const store = new Map<string, string>();
  const control = { write: 'ok' as 'ok' | 'throw' | 'ignore' };
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem(key: string, value: string) {
      if (control.write === 'throw') throw new DOMException('Quota exceeded', 'QuotaExceededError');
      if (control.write === 'ok') store.set(key, value);
    },
  };
  setGlobal(t, 'localStorage', storage);
  return { store, control };
}

function setGlobal(t: TestContext, key: string, value: unknown) {
  const prior = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, { configurable: true, value });
  t.after(() => prior ? Object.defineProperty(globalThis, key, prior) : Reflect.deleteProperty(globalThis, key));
}

test('compact legacy serialization roundtrips guesses, hints and timing', () => {
  const state = applyHint(saved());
  state.elapsed = 125;
  state.guesses = ['unbekannt'];
  assert.deepEqual(parseWikiGame(serializeWikiGame(state)), state);
});

test('legacy cookies restore 500 guesses and reject partial, mixed and corrupted chunks', () => {
  const state = { ...saved(), starterReveal: undefined, guesses: Array.from({ length: 500 }, (_, index) => miss(index)) };
  const { starterReveal: _legacy, ...old } = state;
  const jar = legacyCookies(old);
  assert.ok(jar.size > 1 && jar.size <= 4);
  assert.deepEqual(readWikiGameCookies(jar), old);
  const name = `${WIKI_COOKIE}_1`;
  const original = jar.get(name)!;
  jar.delete(name);
  assert.equal(readWikiGameCookies(jar), null);
  jar.set(name, original.replace(/^./, original[0] === 'a' ? 'b' : 'a'));
  assert.equal(readWikiGameCookies(jar), null);
  jar.set(name, `${original.slice(0, -1)}${original.endsWith('A') ? 'B' : 'A'}`);
  assert.equal(readWikiGameCookies(jar), null);
});

test('per-day storage handles long rounds, past days and verified read-back without cookies', t => {
  const { store, control } = localHarness(t);
  const state = { ...saved(), guesses: Array.from({ length: 3000 }, (_, index) => miss(index).repeat(5)) };
  assert.equal(parseWikiGame(serializeWikiGame(state)), null); // Demonstrates the previous ceiling.
  assert.equal(saveWikiGame(state), true);
  assert.deepEqual(loadWikiGame(state.date), state);
  const tomorrow = createDailyGame('2026-11-02');
  assert.equal(saveWikiGame(tomorrow), true);
  assert.deepEqual(loadWikiGame(tomorrow.date), tomorrow);
  assert.deepEqual(loadWikiGame(state.date), state);
  for (const mode of ['throw', 'ignore'] as const) {
    control.write = mode;
    assert.equal(saveWikiGame({ ...state, elapsed: 10 }), false);
    assert.deepEqual(loadWikiGame(state.date), state);
  }
  store.set(wikiDayKey(tomorrow.date), 'corrupt');
  assert.equal(saveWikiGame(tomorrow), false);
  assert.equal(store.get(wikiDayKey(tomorrow.date)), 'corrupt');
});

test('a stale tab cannot overwrite saved moves or give-up', t => {
  localHarness(t);
  const state = { ...saved(), guesses: ['ausprobiert'], givenUp: true };
  assert.equal(saveWikiGame(state), true);
  assert.equal(saveWikiGame({ ...saved(), elapsed: 20 }), false);
  assert.equal(saveWikiGame({ ...state, givenUp: false }), false);
  assert.deepEqual(loadWikiGame(state.date), state);
});

test('archive preserves old daily rounds and free rounds without replacing local progress', t => {
  const { store } = localHarness(t);
  const current = { ...saved(), guesses: ['heutig'] };
  const prior = { ...createDailyGame('2026-10-31'), guesses: ['gestern'] };
  const duplicateDate = { ...saved(), guesses: ['aelter'] };
  const free = { ...saved(), starterReveal: undefined, mode: 'free' as const, guesses: ['freispiel'] };
  assert.equal(saveWikiGame(current), true);
  assert.equal(archiveLegacyWikiGame(prior), true);
  assert.equal(archiveLegacyWikiGame(duplicateDate), true);
  assert.equal(archiveLegacyWikiGame(free), true);
  assert.equal(archiveLegacyWikiGame(free), true);
  assert.deepEqual(loadWikiGame(current.date), current);
  assert.deepEqual(loadWikiGame(prior.date), prior);
  assert.equal([...store.keys()].filter(key => key.startsWith(`${WIKI_LOCAL}legacy:`)).length, 2);
});

test('short URL migrates a path-scoped legacy record; failed lookup never blocks new saves', async t => {
  localHarness(t);
  const { starterReveal: _starter, ...state } = saved();
  state.guesses = ['versuch'];
  setGlobal(t, 'document', { cookie: '' });
  setGlobal(t, 'location', { pathname: '/wikiland' });
  let healthy = false;
  setGlobal(t, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, '/game-labs/wikiland/saved-game');
    assert.equal(init.cache, 'no-store');
    return healthy ? new Response(serializeWikiGame(state)) : new Response(null, { status: 431 });
  });
  const { signal } = new AbortController();
  assert.deepEqual(await migrateLegacyWikiGame(signal), []);
  const anotherDay = createDailyGame('2026-11-02');
  assert.equal(saveWikiGame(anotherDay), true);
  healthy = true;
  assert.deepEqual(await migrateLegacyWikiGame(signal), [state]);
  assert.deepEqual(loadWikiGame(state.date), state);
  assert.deepEqual(await migrateLegacyWikiGame(signal), []);
});

test('malformed state and invalid dates, identities and duplicate guesses are rejected', () => {
  for (const raw of ['', '{}', '%', 'a'.repeat(15000)]) assert.equal(parseWikiGame(raw), null);
  const state = saved();
  for (const patch of [
    { version: 2 }, { starterReveal: 2 }, { puzzleId: 'missing' }, { date: '2026-02-30' }, { elapsed: -1 },
    { elapsed: 0.5 }, { givenUp: 'false' }, { guesses: ['Duplikat', 'duplikat'] },
    { guesses: ['unbekannt', 'unbekannt'] }, { guesses: ['die'] },
    { guesses: ['<script>'] }, { guesses: ['a'.repeat(81)] },
  ]) {
    assert.equal(parseWikiGame(serializeWikiGame({ ...state, ...patch } as WikiGame)), null, JSON.stringify(patch));
  }
  assert.equal(normalizeWord('Äpfel'), 'aepfel');
});

test('cookie parser retains hints outside the legacy excerpt, legacy wins and title phrases', () => {
  const state = { ...saved(), hints: ['unbekannteswort'], guesses: ['pyramide bauwerk'], revisionAware: true, legacyWon: true };
  assert.deepEqual(parseWikiGame(serializeWikiGame(state)), state);
});
