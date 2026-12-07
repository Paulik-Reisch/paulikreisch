import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { middleware } from '../../src/middleware';

const games = 'games.paulikreisch.de';
const main = 'paulikreisch.de';

function request(path: string, host = games, method = 'GET', origin?: string) {
  return new NextRequest(`https://${host}${path}`, { method, headers: { host, ...(origin ? { origin } : {}) } });
}

test('Games host serves the catalog at root without redirecting the browser and keeps it indexable', () => {
  const res = middleware(request('/?from=bookmark'));
  assert.equal(res.headers.get('x-middleware-rewrite'), `https://${games}/games?from=bookmark`);
  assert.equal(res.headers.get('location'), null);
  assert.equal(res.headers.get('x-robots-tag'), null);
  for (const route of ['/games', '/gamelabs', '/game-labs']) {
    assert.equal(middleware(request(route + '?x=1')).headers.get('location'), `https://${games}/?x=1`);
  }
});

test('legacy catalog links move only on the same origin; guest-save URLs remain reachable', () => {
  for (const path of ['/game-labs', '/game-labs/', '/gamelabs', '/gamelabs/']) {
    const res = middleware(request(path + '?x=1', main));
    assert.equal(res.headers.get('location'), `https://${main}/games?x=1`);
    assert.equal(res.status, 308);
    assert.equal(middleware(request(path, main, 'POST', `https://${main}`)).status, 403);
  }
  for (const host of [main, games]) {
    for (const path of ['/wikiland', '/sudoku', '/game-labs/bits', '/game-labs/wikiland/saved-game']) {
      const res = middleware(request(path, host));
      assert.equal(res.headers.get('location'), null);
      assert.equal(res.headers.get('x-middleware-next'), '1');
    }
  }
  assert.equal(middleware(request('/bits')).headers.get('location'), `https://${games}/game-labs/bits`);
  for (const host of [main, games]) {
    for (const legacySudoku of ['/game-labs/sudoku', '/gamelabs/sudoku/']) {
      assert.equal(middleware(request(legacySudoku + '?x=2', host)).headers.get('location'), `https://${host}/sudoku?x=2`);
    }
  }
});

test('Games host permits game dependencies and blocks other pages, APIs and private surfaces', () => {
  for (const path of ['/_next/static/chunk.js', '/_next/image', '/worthaft_favicon.ico', '/wikiland-lemmas/kurz-1.json', '/games-cover.png']) {
    assert.equal(middleware(request(path)).headers.get('x-middleware-next'), '1');
  }
  for (const path of ['/admin', '/admin/export.png', '/login', '/internal', '/shop', '/analytics-private', '/api/sudoku', '/game-labs/worthaft-classic', '/worthaft/admin', '/api/worthaft/definition', '/_next/server/test']) {
    const denied = middleware(request(path));
    assert.equal(denied.status, 404, path);
    assert.equal(denied.headers.get('location'), null);
  }
  for (const origin of [undefined, 'http://games.paulikreisch.de', 'https://paulikreisch.de', 'https://other.invalid']) {
    assert.equal(middleware(request('/api/worthaft/definition', games, 'POST', origin)).status, 403);
  }
  assert.equal(middleware(request('/api/worthaft/definition', games, 'POST', `https://${games}`)).headers.get('x-middleware-next'), '1');
  assert.equal(middleware(request('/api/anything', games, 'POST', `https://${games}`)).status, 403);
});

test('Games account and stats pages are exact, read-only Games-host surfaces', () => {
  for (const path of ['/konto', '/stats']) {
    for (const method of ['GET', 'HEAD']) {
      const shown = middleware(request(path, games, method));
      assert.equal(shown.headers.get('x-middleware-next'), '1');
      assert.match(shown.headers.get('x-robots-tag') ?? '', /noindex/);
      assert.equal(middleware(request(path, main, method)).status, 404);
    }
    assert.equal(middleware(request(path, games, 'POST', `https://${games}`)).status, 403);
    assert.equal(middleware(request(path + '/anything')).status, 404);
  }
});


test('the public Worthaft game moves permanently, while help and the read-only export stay on the apex', () => {
  for (const host of [main, `www.${main}`]) {
    for (const method of ['GET', 'HEAD']) {
      const moved = middleware(request('/worthaft?utm_source=saved', host, method));
      assert.equal(moved.status, 301);
      assert.equal(moved.headers.get('location'), `https://${games}/worthaft?utm_source=saved`);
    }
    assert.equal(middleware(request('/worthaft', host, 'POST', `https://${host}`)).status, 403);
  }
  const game = middleware(request('/worthaft', games));
  assert.equal(game.headers.get('x-middleware-next'), '1');
  assert.equal(game.headers.get('x-robots-tag'), null);
  const howto = middleware(request('/worthaft/ueber', main));
  assert.equal(howto.headers.get('location'), null);
  assert.equal(howto.headers.get('x-middleware-next'), '1');
  const transfer = '/worthaft/spielstand-uebertragen';
  assert.equal(middleware(request(transfer, main)).headers.get('x-middleware-next'), '1');
  assert.match(middleware(request(transfer, main)).headers.get('x-robots-tag') ?? '', /noindex/);
  assert.match(middleware(request(transfer, main)).headers.get('cache-control') ?? '', /no-store/);
  assert.equal(middleware(request(transfer, main, 'POST')).status, 403);
  for (const host of [games, 'admin.paulikreisch.de', 'm.paulikreisch.de', 'unknown.example']) {
    assert.equal(middleware(request(transfer, host)).status, 404);
  }
});

test('the Games sitemap lists every indexable game page on the Games host and no private page', async () => {
  const robots = middleware(request('/robots.txt'));
  assert.equal(robots.status, 200);
  assert.match(await robots.text(), /Sitemap: https:\/\/games\.paulikreisch\.de\/sitemap\.xml/);
  const sitemap = middleware(request('/sitemap.xml'));
  assert.equal(sitemap.status, 200);
  const body = await sitemap.text();
  const locs = [...body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  assert.deepEqual(locs, ['/', '/worthaft', '/worthaft/ueber', '/wikiland', '/sudoku', '/game-labs/bits'].map((path) => `https://${games}${path}`));
  for (const path of ['/', '/worthaft', '/worthaft/ueber', '/wikiland', '/sudoku', '/game-labs/bits']) {
    assert.equal(middleware(request(path)).headers.get('x-robots-tag'), null, path);
  }
  for (const path of ['/konto', '/stats', '/game-labs/wikiland/saved-game']) {
    assert.match(middleware(request(path)).headers.get('x-robots-tag') ?? '', /noindex/, path);
  }
});
