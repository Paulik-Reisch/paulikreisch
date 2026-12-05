import { GAMES_HOST } from '../games-host-policy';

/**
 * Account pages cannot read path-scoped game cookies. A game can mirror its
 * valid save after opening on the same origin. A deliberate account restore
 * is staged and checked against the real cookie on the next game visit.
 */
export type CookieGameId = 'bits' | 'wikiland';
type BridgeStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Restore = { kind: 'none' | 'blocked' } | { kind: 'restored'; raw: string };

const maxRaw = 14_000;
const prefix = 'paulik-reisch:games-account:save:v1:';
export const cookieMirrorKey = (game: CookieGameId) => `${prefix}${game}:mirror`;
export const cookieRestoreKey = (game: CookieGameId) => `${prefix}${game}:restore`;

export function isCookieGameBridgeOrigin(hostname: string): boolean {
  return hostname === GAMES_HOST || hostname === 'localhost'
    || hostname === '127.0.0.1' || hostname === '[::1]';
}

function storageForGame(): BridgeStorage | null {
  if (typeof window === 'undefined' || process.env.NEXT_PUBLIC_GAMES_FIREBASE_ENABLED !== '1') return null;
  const host = window.location.hostname;
  if (!isCookieGameBridgeOrigin(host) || (host !== GAMES_HOST &&
      (process.env.NODE_ENV !== 'development' || process.env.NEXT_PUBLIC_GAMES_FIREBASE_EMULATOR !== '1'))) return null;
  return window.localStorage;
}

function validRaw(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.length > 0 && raw.length <= maxRaw;
}

/** Invoked only after an existing game has successfully saved a valid cookie. */
export function mirrorCookieGameSave(game: CookieGameId, raw: string): void {
  if (!validRaw(raw)) return;
  try {
    const storage = storageForGame();
    const key = cookieMirrorKey(game);
    if (storage && storage.getItem(key) !== raw) storage.setItem(key, raw);
  } catch {
    // The existing game cookie remains authoritative if local storage is unavailable.
  }
}

export function stageCookieGameRestore(storage: BridgeStorage, game: CookieGameId, raw: string): boolean {
  if (!validRaw(raw)) return false;
  try {
    const before = storage.getItem(cookieMirrorKey(game));
    if (before !== null && !validRaw(before)) return false;
    storage.setItem(cookieRestoreKey(game), JSON.stringify({ before, raw }));
    return true;
  } catch { return false; }
}

/** A missing mirror never authorizes replacing a pre-existing, unreadable-from-/konto cookie. */
export function takeCookieGameRestore(
  storage: BridgeStorage, game: CookieGameId, actual: string | null, validate: (raw: string) => boolean,
): Restore {
  try {
    const key = cookieRestoreKey(game);
    const pending = storage.getItem(key);
    if (pending === null) return { kind: 'none' };
    // It is a one-shot command, not a save that should be applied repeatedly.
    storage.removeItem(key);
    if (pending.length > maxRaw * 2 + 64) return { kind: 'blocked' };
    const value: unknown = JSON.parse(pending);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return { kind: 'blocked' };
    const { before, raw } = value as Record<string, unknown>;
    if (before !== actual || !validRaw(raw) || !validate(raw)) return { kind: 'blocked' };
    return { kind: 'restored', raw };
  } catch { return { kind: 'blocked' }; }
}

export function resolveCookieGameRestore(game: CookieGameId, actual: string | null, validate: (raw: string) => boolean): Restore {
  try {
    const storage = storageForGame();
    return storage ? takeCookieGameRestore(storage, game, actual, validate) : { kind: 'none' };
  } catch { return { kind: 'blocked' }; }
}
