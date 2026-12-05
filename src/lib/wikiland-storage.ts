import { dailyArticle, getArticle, isCommonWord, isWikiDate, normalizeWord, type WikiGame } from './wikiland-engine';

export const WIKI_COOKIE = 'pr_wikiland_v1';
export const WIKI_LOCAL = 'pr_wikiland_v2:';
const LEGACY_PATH = '/game-labs/wikiland';
const MIGRATED_KEY = `${WIKI_LOCAL}legacy-checked`;
const MAX_COOKIE_RAW = 3450 * 4;
// Bound parsing of a corrupted entry without the previous 13.8KB cookie ceiling.
const MAX_LOCAL_RAW = 1024 * 1024;

function encodeWikiGame(game: WikiGame): string {
  return JSON.stringify({ v: game.version, i: game.puzzleId, m: game.mode, d: game.date, g: game.guesses, h: game.hints, t: game.elapsed, x: game.givenUp, r: game.revisionAware || undefined, w: game.legacyWon || undefined, s: game.starterReveal });
}

function decodeWikiGame(raw: string): WikiGame | null {
  try {
    if (!raw || raw.length > MAX_LOCAL_RAW) return null;
    const data = JSON.parse(raw);
    if (!data || data.v !== 1 || typeof data.i !== 'string' || !['daily', 'free'].includes(data.m) || typeof data.d !== 'string' || !isWikiDate(data.d)) return null;
    const article = getArticle(data.i);
    if (!article || (data.m === 'daily' && dailyArticle(data.d).id !== article.id)) return null;
    if ((data.r !== undefined && data.r !== true) || (data.w !== undefined && (data.w !== true || data.r !== true)) || (data.s !== undefined && (data.s !== 1 || data.m !== 'daily'))) return null;
    if (!Number.isSafeInteger(data.t) || data.t < 0 || data.t > 31536000 || typeof data.x !== 'boolean') return null;
    if (!Array.isArray(data.g) || !Array.isArray(data.h)) return null;
    const validGuess = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 160 && normalizeWord(value) === value && ((/^[\p{L}\p{N}]+(?: [\p{L}\p{N}]+)*$/u.test(value) && value.includes(' ')) || (/^[\p{L}]+$/u.test(value) && value.length <= 80)) && !isCommonWord(value);
    const guesses = new Set(data.g);
    if (!data.g.every(validGuess) || guesses.size !== data.g.length) return null;
    // Full revision text is loaded asynchronously and is not available here.
    if (!data.h.every((value: unknown) => validGuess(value) && !guesses.has(value)) || new Set(data.h).size !== data.h.length) return null;
    return { version: 1, puzzleId: data.i, mode: data.m, date: data.d, guesses: data.g, hints: data.h, elapsed: data.t, givenUp: data.x, ...(data.r ? { revisionAware: true } : {}), ...(data.w ? { legacyWon: true } : {}), ...(data.s ? { starterReveal: 1 } : {}) };
  } catch { return null; }
}

/** Canonical progress used by local browser saves and opt-in transfer. */
export function encodeDailyWikiProgress(game: WikiGame): string | null {
  if (game.mode !== 'daily') return null;
  const raw = encodeWikiGame(game);
  return decodeDailyWikiProgress(game.date, raw) ? raw : null;
}

export function decodeDailyWikiProgress(date: string, raw: string): WikiGame | null {
  const game = decodeWikiGame(raw);
  return game?.mode === 'daily' && game.date === date ? game : null;
}

// Kept for the read-only migration endpoint and for legacy test fixtures.
export function serializeWikiGame(game: WikiGame): string {
  const bytes = new TextEncoder().encode(encodeWikiGame(game));
  let binary = '';
  bytes.forEach(byte => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function parseWikiGame(raw: string): WikiGame | null {
  try {
    if (!raw || raw.length > MAX_COOKIE_RAW || !/^[A-Za-z0-9_-]+$/.test(raw)) return null;
    const binary = atob(raw.replace(/-/g, '+').replace(/_/g, '/'));
    return decodeWikiGame(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(binary, char => char.charCodeAt(0))));
  } catch { return null; }
}

function checksum(value: string): string {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function readWikiGameCookies(cookies: Map<string, string>): WikiGame | null {
  const first = cookies.get(`${WIKI_COOKIE}_0`);
  const header = first?.match(/^([a-f0-9]{8})\.([1-4])\.0\.([A-Za-z0-9_-]+)$/);
  if (!header) return null;
  const count = Number(header[2]), hash = header[1];
  let raw = '';
  for (let index = 0; index < count; index++) {
    const value = cookies.get(`${WIKI_COOKIE}_${index}`);
    const prefix = `${hash}.${count}.${index}.`;
    if (!value?.startsWith(prefix) || value.length > 3500) return null;
    raw += value.slice(prefix.length);
  }
  if (checksum(raw) !== hash) return null;
  return parseWikiGame(raw);
}

export const wikiDayKey = (date: string) => `${WIKI_LOCAL}day:${date}`;

export function loadWikiGame(date: string): WikiGame | null {
  try {
    const game = decodeWikiGame(localStorage.getItem(wikiDayKey(date)) ?? '');
    return game?.mode === 'daily' && game.date === date ? game : null;
  } catch { return null; }
}

export function saveWikiGame(game: WikiGame): boolean {
  try {
    if (game.mode !== 'daily') return false;
    const key = wikiDayKey(game.date);
    const raw = encodeWikiGame(game);
    if (!decodeWikiGame(raw)) return false;
    const previous = localStorage.getItem(key);
    if (previous === raw) return true;
    if (previous !== null) {
      const current = decodeWikiGame(previous);
      // Do not wipe unreadable progress, or let a stale tab remove moves,
      // rewind elapsed time, or reopen a round another tab has finished.
      if (current?.mode !== 'daily' || current.date !== game.date || current.elapsed > game.elapsed || (current.givenUp && !game.givenUp) || (current.legacyWon && !game.legacyWon)) return false;
      const guesses = new Set(game.guesses);
      const hints = new Set(game.hints);
      if (current.guesses.some(word => !guesses.has(word)) || current.hints.some(word => !hints.has(word))) return false;
    }
    localStorage.setItem(key, raw);
    return localStorage.getItem(key) === raw;
  } catch { return false; }
}

export function archiveLegacyWikiGame(game: WikiGame): boolean {
  try {
    const raw = encodeWikiGame(game);
    if (!decodeWikiGame(raw)) return false;
    if (game.mode === 'daily') {
      const key = wikiDayKey(game.date);
      const old = localStorage.getItem(key);
      if (old === raw) return true;
      if (old === null) return saveWikiGame(game);
    }
    // Preserve the full legacy snapshot separately if it was a free round or
    // a same-date local round exists. Never present it as a new daily attempt.
    const key = `${WIKI_LOCAL}legacy:${game.mode}:${game.date}:${game.puzzleId}:${checksum(raw)}`;
    const previous = localStorage.getItem(key);
    if (previous !== null && previous !== raw) return false;
    localStorage.setItem(key, raw);
    return localStorage.getItem(key) === raw;
  } catch { return false; }
}

function localCookies(): Map<string, string> {
  return new Map(document.cookie.split(/;\s*/).filter(Boolean).map(entry => {
    const separator = entry.indexOf('=');
    return [entry.slice(0, separator), entry.slice(separator + 1)];
  }));
}

/** Check the scoped legacy cookie(s) once per origin. A failed lookup must
 * never disable normal local saving; it remains eligible for retry later. */
export async function migrateLegacyWikiGame(signal: AbortSignal): Promise<WikiGame[]> {
  try {
    if (localStorage.getItem(MIGRATED_KEY) === '1') return [];
  } catch { /* Legacy remains readable even when local storage is blocked. */ }

  let sourcesChecked = true;
  const games: WikiGame[] = [];
  try {
    const cookies = localCookies();
    const direct = readWikiGameCookies(cookies);
    if (direct) games.push(direct);
    else if (cookies.has(`${WIKI_COOKIE}_0`)) sourcesChecked = false;
  } catch { sourcesChecked = false; }

  if (location.pathname !== LEGACY_PATH) {
    try {
      const response = await fetch(`${LEGACY_PATH}/saved-game`, { signal, cache: 'no-store' });
      if (response.status !== 204) {
        const viaRoute = response.ok ? parseWikiGame(await response.text()) : null;
        if (viaRoute) games.push(viaRoute);
        else sourcesChecked = false;
      }
    } catch { sourcesChecked = false; }
  }
  if (signal.aborted) return games;
  const archived = games.map(archiveLegacyWikiGame).every(Boolean);
  if (sourcesChecked && archived && location.pathname !== LEGACY_PATH) {
    try { localStorage.setItem(MIGRATED_KEY, '1'); } catch { /* Retry later. */ }
  }
  return games;
}
