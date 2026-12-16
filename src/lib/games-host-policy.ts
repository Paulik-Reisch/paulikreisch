import { PUBLIC_HOST } from './admin-host-policy';

export const GAMES_HOST = `games.${PUBLIC_HOST}`;
export const GAMES_ORIGIN = `https://${GAMES_HOST}`;
export const WORTHAFT_PATH = '/worthaft';
export const WORTHAFT_ENDGEGNER_PATH = '/experiment/worthaft-endgegner';
export const WORTHAFT_CANONICAL = `${GAMES_ORIGIN}${WORTHAFT_PATH}`;
export const GAMES_SOCIAL_IMAGE = { url: `${GAMES_ORIGIN}/games-og.jpg`, width: 1200, height: 630, alt: 'Worthaft, Wikiland, Sudoku und Bits: tägliche Rätsel von Paulik & Reisch' };
/** Indexable game pages on the games host, in sitemap order. Account and stats pages stay out. */
export const GAMES_INDEXABLE_PATHS = ['/', '/worthaft', '/worthaft/ueber', '/wikiland', '/sudoku', '/game-labs/bits'] as const;
export const gamesUrl = (path: string) => `${GAMES_ORIGIN}${path === '/' ? '/' : path}`;
export const WORTHAFT_TRANSFER_PATH = '/worthaft/spielstand-uebertragen';
export const GAMES_PLAYER_PATHS = { account: '/konto', stats: '/stats' } as const;

export function isGamesPlayerPath(path: string): boolean {
  return path === GAMES_PLAYER_PATHS.account || path === GAMES_PLAYER_PATHS.stats;
}

const gamePages = new Set([
  '/worthaft', '/worthaft/ueber', '/wikiland', '/sudoku',
  '/game-labs/bits', '/game-labs/wikiland', '/game-labs/wikiland/saved-game',
]);
const assets = new Set([
  '/_next/image', '/favicon.ico', '/favicon-32x32.png', '/icon.svg',
  '/logo.png', '/site.webmanifest', '/android-chrome-192x192.png', '/android-chrome-512x512.png',
  '/web-app-manifest-192x192.png', '/web-app-manifest-512x512.png',
  '/wikipedia-logo.png', '/wikipedia-logo.LICENSE.txt', '/worthaft-sunshine.png',
  '/worthaft-og-256.png', '/worthaft_favicon.ico',
]);

export const GAMES_ACCOUNT_API_PATH = '/api/games/account';
export const GAMES_WORD_DEFINITION_PATH = '/api/worthaft/definition';

export function isGamesCatalogAlias(path: string): boolean {
  return path === '/game-labs' || path === '/game-labs/' || path === '/gamelabs' || path === '/gamelabs/';
}

export function isGamesSudokuAlias(path: string): boolean {
  return /^\/game-?labs\/sudoku\/?$/.test(path);
}

export function isGamesPage(path: string): boolean {
  return isGamesPlayerPath(path) || gamePages.has(path);
}

export function isGamesAsset(path: string): boolean {
  return assets.has(path) || path.startsWith('/_next/static/')
    || /^\/wikiland-lemmas\/[a-z0-9-]+\.json$/.test(path)
    || /^\/games-[a-z0-9-]+\.(?:png|webp|svg|jpg)$/.test(path);
}

export function isGamesPreviewOnlyPath(path: string): boolean {
  return path === WORTHAFT_ENDGEGNER_PATH || path === WORTHAFT_ENDGEGNER_PATH + '/' || isGamesPlayerPath(path) || path === WORTHAFT_TRANSFER_PATH || path === '/games' || /^\/sudoku(?:\/|$)/.test(path);
}
