import { SHORT_LINK_HOSTS, SHORT_LINK_CODE } from './lib/short-links';
import { legacyGuideRedirect } from './lib/legacy-guide-redirects';
import { NextResponse, type NextRequest } from 'next/server';
import {
  GAMES_ACCOUNT_API_PATH, GAMES_HOST, GAMES_INDEXABLE_PATHS, GAMES_ORIGIN, gamesUrl, GAMES_WORD_DEFINITION_PATH, WORTHAFT_ENDGEGNER_PATH, WORTHAFT_CANONICAL, WORTHAFT_PATH, WORTHAFT_TRANSFER_PATH, isGamesAsset, isGamesCatalogAlias, isGamesPage, isGamesPlayerPath, isGamesSudokuAlias,
} from './lib/games-host-policy';
import { ANALYTICS_HOST, ANALYTICS_ORIGIN, MANAGER_HOST, STATIC_HOST, isHiddenManagementPath } from './lib/management-hosts';
import {
  ADMIN_HOST, ADMIN_ORIGIN, PUBLIC_HOST, PUBLIC_ORIGIN,
  isAdminPath as isAdminBookmark, isPrivilegedPath, isLocalHost, isSafeMethod, isSameOrigin, isSiteHost, normalizeHost, requestHost,
} from './lib/admin-host-policy';

import {
  oldAdminWorthaftBookmark, WORTHAFT_MANAGEMENT_INTERNAL_PATH, WORTHAFT_MANAGEMENT_PATH, worthaftManagementPhase,
} from './lib/worthaft-management-policy';

function privateResponse(response: NextResponse) {
  response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  response.headers.set('Cache-Control', 'private, no-store, max-age=0');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  return response;
}

export function middleware(request: NextRequest) {
  const host = requestHost(request.headers);
  const path = request.nextUrl.pathname;
  const search = request.nextUrl.search;
  const protectedPath = isPrivilegedPath(path);
  const safe = isSafeMethod(request.method);
  const local = process.env.NODE_ENV !== 'production' && isLocalHost(host);
  const reject = () => privateResponse(new NextResponse('Forbidden', { status: 403 }));
  // The path comes from NextURL, but assigning pathname separately also prevents
  // protocol-relative paths from replacing our fixed destination's authority.
  const move = (origin: string, destinationPath = path) => {
    const url = new URL(origin);
    url.pathname = destinationPath;
    url.search = search;
    return NextResponse.redirect(url, 301);
  };

  // Folded single articles: permanent redirect to the hub that now owns the topic.
  const legacyGuide = safe ? legacyGuideRedirect(path) : undefined;
  if (legacyGuide && (host === PUBLIC_HOST || local)) {
    return NextResponse.redirect(new URL(legacyGuide, local ? request.nextUrl.origin : PUBLIC_ORIGIN), 308);
  }

  if (path === WORTHAFT_ENDGEGNER_PATH || path === WORTHAFT_ENDGEGNER_PATH + '/') {
    if (!safe) return reject();
    if (host === GAMES_HOST || local) return privateResponse(NextResponse.next());
    return privateResponse(new NextResponse('Not found', { status: 404 }));
  }

  if (path === GAMES_ACCOUNT_API_PATH) {
    if (process.env.GAMES_ACCOUNT_RELEASE !== '1' || host !== GAMES_HOST) {
      return privateResponse(new NextResponse('Not found', { status: 404 }));
    }
    const methodAllowed = request.method === 'POST' || request.method === 'DELETE';
    return methodAllowed && request.headers.get('origin') === GAMES_ORIGIN
      ? privateResponse(NextResponse.next())
      : reject();
  }

  if (host === GAMES_HOST) {
    // Serve only the games shell, its exact game routes and their dependencies.
    // In particular, do not expose the main site's login, admin or other APIs.
    if (!safe) {
      return request.method === 'POST' && path === GAMES_WORD_DEFINITION_PATH &&
        isSameOrigin(request.headers.get('origin'), GAMES_HOST, true)
        ? NextResponse.next() : reject();
    }
    if (path === '/robots.txt') {
      return new NextResponse(`User-agent: *\nAllow: /\nSitemap: ${GAMES_ORIGIN}/sitemap.xml\n`, {
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
      });
    }
    if (path === '/sitemap.xml') {
      return new NextResponse(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${GAMES_INDEXABLE_PATHS.map((gamePath) => `<url><loc>${gamesUrl(gamePath)}</loc></url>`).join('')}</urlset>\n`, {
        headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
      });
    }
    // Redirect shells and player-only pages are not search landing pages. The
    // game pages themselves are indexable here; the apex copies (kept so guest
    // saves in the old origin stay reachable) point their canonical to this host.
    const staged = (response: NextResponse) => {
      response.headers.set('X-Robots-Tag', 'noindex, follow');
      return response;
    };
    // Preserve the authority already validated above through the internal
    // rewrite; Next may otherwise replace the forwarded host with its backend.
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set('x-forwarded-host', GAMES_HOST);
    const gameRequest = { request: { headers: requestHeaders } };
    if (path === '/') {
      const url = request.nextUrl.clone();
      url.pathname = '/games';
      return NextResponse.rewrite(url, gameRequest);
    }
    if (path === '/games' || path === '/games/' || isGamesCatalogAlias(path)) return staged(move(GAMES_ORIGIN, '/'));
    // Keep the existing cookie path and permit a human-friendly bookmark.
    if (path === '/bits') return staged(move(GAMES_ORIGIN, '/game-labs/bits'));
    if (isGamesSudokuAlias(path)) return staged(move(GAMES_ORIGIN, '/sudoku'));
    if (path === WORTHAFT_PATH) return NextResponse.next(gameRequest);
    if (path === WORTHAFT_PATH + '/') return move(GAMES_ORIGIN, WORTHAFT_PATH);
    if (isGamesPage(path)) return isGamesPlayerPath(path) || path.endsWith('/saved-game') ? staged(NextResponse.next(gameRequest)) : NextResponse.next(gameRequest);
    if (isGamesAsset(path)) return NextResponse.next();
    return privateResponse(new NextResponse('Not found', { status: 404 }));
  }

  if (path === WORTHAFT_TRANSFER_PATH || path === WORTHAFT_TRANSFER_PATH + '/') {
    // Serve the read-only export on the original origin, never on a game,
    // admin or marketing authority. It is not a public search landing page.
    if (!safe) return reject();
    if (host === PUBLIC_HOST || local) return privateResponse(NextResponse.next());
    return privateResponse(new NextResponse('Not found', { status: 404 }));
  }
  if ((host === PUBLIC_HOST || host === `www.${PUBLIC_HOST}`) &&
    (path === WORTHAFT_PATH || path === WORTHAFT_PATH + '/')) {
    return safe ? move(GAMES_ORIGIN, WORTHAFT_PATH) : reject();
  }

  const localCatalog = process.env.NODE_ENV !== 'production' &&
    isLocalHost(normalizeHost(request.headers.get('host')));
  const publicGamesAlias = isGamesCatalogAlias(path) ? '/games' : isGamesSudokuAlias(path) ? '/sudoku' : null;
  if (publicGamesAlias && (host === PUBLIC_HOST || localCatalog)) {
    if (!safe) return reject();
    const url = new URL(publicGamesAlias, localCatalog ? request.nextUrl.origin : PUBLIC_ORIGIN);
    url.search = search;
    return NextResponse.redirect(url, 308);
  }

  const worthaftManagement = worthaftManagementPhase();
  // Never serve or redirect a direct request to implementation pages.
  if (path === WORTHAFT_MANAGEMENT_INTERNAL_PATH || path.startsWith(WORTHAFT_MANAGEMENT_INTERNAL_PATH + '/')) {
    return privateResponse(new NextResponse('Not found', { status: 404 }));
  }
  if (host === MANAGER_HOST && worthaftManagement !== 'legacy') {
    // Next normalizes old Pages Router data aliases to page paths. This app
    // uses App Router, so none of those aliases belongs on the private editor.
    if (request.nextUrl.buildId || path.startsWith('/_next/data/')) {
      return privateResponse(new NextResponse('Not found', { status: 404 }));
    }
    if (path === WORTHAFT_MANAGEMENT_PATH || path === WORTHAFT_MANAGEMENT_PATH + '/') {
      if (!safe && (request.method !== 'POST' || !isSameOrigin(request.headers.get('origin'), MANAGER_HOST, true))) return reject();
      const url = request.nextUrl.clone();
      url.pathname = WORTHAFT_MANAGEMENT_INTERNAL_PATH;
      const requestHeaders = new Headers(request.headers);
      requestHeaders.set('x-forwarded-host', MANAGER_HOST);
      const response = privateResponse(NextResponse.rewrite(url, { request: { headers: requestHeaders } }));
      response.headers.set('X-Frame-Options', 'DENY');
      return response;
    }
    // Only the Next chunks required by the Worthaft editor. No data or API bypass.
    if (safe && path.startsWith('/_next/static/')) return privateResponse(NextResponse.next());
  }
  const marketingHosts = [MANAGER_HOST,'lp.paulikreisch.de','ads.paulikreisch.de'];
  if (host && marketingHosts.includes(host)) {
    if (!safe && !isSameOrigin(request.headers.get('origin'), host, true)) return reject();
    const url = request.nextUrl.clone();
    url.pathname = '/marketing-private' + (path === '/' ? '' : path);
    return NextResponse.rewrite(url);
  }
  if (path === '/marketing-private' || path.startsWith('/marketing-private/')) {
    return privateResponse(new NextResponse('Not found', {status:404}));
  }

  // The legacy apex entry is an explicit entry link. Static itself never changes host.
  if (host === PUBLIC_HOST && (path === '/upload' || path === '/upload/')) {
    return safe ? privateResponse(move('https://' + STATIC_HOST, '/')) : reject();
  }
  if (host === STATIC_HOST) {
    if (!safe && !isSameOrigin(request.headers.get('origin'), STATIC_HOST, true)) return reject();
    let destination: string | null = null;
    if (path === '/') destination = '/static-private/manage';
    else if (path === '/login') destination = '/login';
    else if (path === '/acceptance') destination = '/static-private/acceptance';
    else if (/^\/file\/[a-f0-9-]{36}$/.test(path)) destination = '/admin/upload' + path;
    else if (safe && /^\/f\/[a-f0-9-]{36}$/.test(path)) destination = '/static-private' + path;
    else if (['/upload', '/upload/', '/_upload'].includes(path)) return safe ? privateResponse(move('https://' + STATIC_HOST, '/')) : reject();
    if (destination) {
      const url = request.nextUrl.clone(); url.pathname = destination; url.search = '';
      return privateResponse(NextResponse.rewrite(url));
    }
    if (safe && (path.startsWith('/_next/') || path === '/favicon.ico' || path === '/icon.svg')) return privateResponse(NextResponse.next());
    return privateResponse(new NextResponse('Not found', {status:404}));
  }
  if (SHORT_LINK_HOSTS.some(value => value === host)) {
    const shortResponse = (response: NextResponse) => { const result = privateResponse(response); result.headers.set('Referrer-Policy', 'no-referrer'); return result; };
    if (safe && SHORT_LINK_CODE.test(path.slice(1)) && path === '/' + path.slice(1)) {
      const url = request.nextUrl.clone(); url.pathname = '/link-private' + path; url.search = '';
      return shortResponse(NextResponse.rewrite(url));
    }
    return shortResponse(new NextResponse('Not found', {status:404}));
  }
  // Dedicated analytics surface: no content mutation routes or ambient admin cookie.
  if (host === ANALYTICS_HOST) {
    const destination = path === '/' ? '/analytics-private' : path === '/login' ? '/analytics-private/login' : path === '/links' ? '/analytics-private/links' : null;
    if (destination) {
      if (!safe && !isSameOrigin(request.headers.get('origin'), ANALYTICS_HOST, true)) return reject();
      const url = request.nextUrl.clone(); url.pathname = destination; if(path !== '/links') url.search = '';
      return privateResponse(NextResponse.rewrite(url));
    }
    if (safe && (path.startsWith('/_next/') || path === '/favicon.ico')) return privateResponse(NextResponse.next());
    return privateResponse(new NextResponse('Not found', {status:404}));
  }
  // Never expose implementation paths on apex, default backend, admin or another subdomain.
  if (isHiddenManagementPath(path)) return privateResponse(new NextResponse('Not found',{status:404}));
  if (worthaftManagement === 'live' && (host === ADMIN_HOST || (host === PUBLIC_HOST && isAdminBookmark(path)))) {
    const destination = oldAdminWorthaftBookmark(path);
    if (destination) {
      return safe ? privateResponse(move(destination.origin, destination.pathname)) : reject();
    }
  }
  if (host === ADMIN_HOST && (path === '/admin/analytics' || path.startsWith('/admin/analytics/'))) {
    return safe ? privateResponse(move(ANALYTICS_ORIGIN, '/')) : reject();
  }

  if (host === ADMIN_HOST) {
    // A fixed route allowlist keeps public game/content paths off the admin surface.
    const roots = ['authors','lp','worthaft','upload','seo','database','chistes','excerpts','storage','feedback','nle','genkit','logs','marketing','exzerpt'];
    const first = path.split('/')[1];
    const clean = path === '/' ? '/admin/worthaft' : roots.includes(first) ? '/admin' + path : null;
    if (clean) {
      if (!safe && !isSameOrigin(request.headers.get('origin'), ADMIN_HOST, true)) return reject();
      const url = request.nextUrl.clone(); url.pathname = clean;
      return privateResponse(NextResponse.rewrite(url));
    }
    if (safe && (path === '/admin' || path === '/admin/')) return privateResponse(move(ADMIN_ORIGIN, '/'));
    if (safe && path.startsWith('/admin/')) return privateResponse(move(ADMIN_ORIGIN, path.slice('/admin'.length)));
  }

  // Do not leak player pages onto the publisher or default backend host.
  if (isGamesPlayerPath(path)) return privateResponse(new NextResponse('Not found', { status: 404 }));

  if (host === ADMIN_HOST || local) {
    if (!safe && ((!local && !protectedPath) || (protectedPath && !isSameOrigin(request.headers.get('origin'), host!, !local)))) return reject();
    if (local) return protectedPath ? privateResponse(NextResponse.next()) : NextResponse.next();
    if (protectedPath) return privateResponse(NextResponse.next());
    // Assets are shared by both surfaces. Never let an extension bypass the
    // /admin and /login decisions above.
    if (path.startsWith('/_next/') || /\.(?:png|jpg|jpeg|gif|webp|avif|svg|ico|woff2?|css|js|webmanifest)$/.test(path)) {
      return privateResponse(NextResponse.next());
    }
    return safe ? privateResponse(move(PUBLIC_ORIGIN)) : reject();
  }

  // An action POST must never be redirected across hosts with its body intact.
  if (protectedPath) return safe ? privateResponse(move(ADMIN_ORIGIN)) : reject();
  if (!host || !isSiteHost(host)) {
    // App Hosting health/default-backend public routes remain unchanged, but
    // no privileged route is served on those authorities.
    return NextResponse.next();
  }
  if (host !== PUBLIC_HOST) return safe ? move(PUBLIC_ORIGIN) : reject();
  return NextResponse.next();
}

// Include assets and metadata so admin-host responses all receive noindex.
export const config = { matcher: ['/:path*'] };
