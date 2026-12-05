import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { NextRequest } from 'next/server';
import { middleware } from '../../src/middleware';
import { acceptsWorthaftMutation, worthaftManagementPhase } from '../../src/lib/worthaft-management-policy';

const admin = 'admin.paulikreisch.de';
const manager = 'm.paulikreisch.de';
const publisher = 'paulikreisch.de';
const game = 'games.paulikreisch.de';
const target = '/worthaft-management-private';
const authority = (host: string) => 'https://' + host;
const request = (host: string, path: string, method = 'GET', origin?: string, forwardedHost?: string) =>
  new NextRequest(authority(host) + path, { method, headers: { host, ...(origin && { origin }), ...(forwardedHost && { 'x-forwarded-host': forwardedHost }) } });
const rewrite = (host: string, path: string, method?: string, origin?: string) =>
  middleware(request(host, path, method, origin)).headers.get('x-middleware-rewrite');

function release(t: TestContext, mode: string) {
  const values = [process.env.MARKETING_STUDIO_RELEASE, process.env.WORTHAFT_MANAGEMENT_RELEASE];
  process.env.MARKETING_STUDIO_RELEASE = 'structured-v1-accepted';
  process.env.WORTHAFT_MANAGEMENT_RELEASE = mode;
  t.after(() => {
    for (const [index, key] of ['MARKETING_STUDIO_RELEASE', 'WORTHAFT_MANAGEMENT_RELEASE'].entries()) {
      if (values[index] === undefined) delete process.env[key];
      else process.env[key] = values[index];
    }
  });
}

test('the staged editor is exact-m only, private, and keeps the legacy editor usable', t => {
  release(t, 'studio-v1-staged');
  assert.equal(worthaftManagementPhase(), 'staged');
  const response = middleware(request(manager, '/worthaft?refreshed=1'));
  assert.equal(response.headers.get('x-middleware-rewrite'), authority(manager) + target + '?refreshed=1');
  assert.equal(response.headers.get('x-frame-options'), 'DENY');
  assert.match(response.headers.get('x-robots-tag') ?? '', /noindex/);
  assert.match(response.headers.get('cache-control') ?? '', /no-store/);
  assert.equal(rewrite(admin, '/worthaft'), authority(admin) + '/admin/worthaft');
  for (const host of [manager, admin, publisher, game, 'lp.paulikreisch.de', 'ads.paulikreisch.de', 'backend.run.app']) {
    assert.equal(middleware(request(host, target)).status, 404, host);
    assert.equal(middleware(request(host, target + '/editor')).status, 404, host);
  }
  for (const host of ['lp.paulikreisch.de', 'ads.paulikreisch.de']) {
    assert.equal(rewrite(host, '/worthaft'), authority(host) + '/marketing-private/worthaft');
  }
  assert.equal(middleware(request(publisher, '/worthaft')).headers.get('location'), authority(game) + '/worthaft');
  assert.equal(middleware(request('backend.run.app', '/worthaft', 'GET', undefined, manager)).headers.get('x-middleware-request-x-forwarded-host'), manager);
  assert.notEqual(middleware(request(publisher, '/worthaft', 'GET', undefined, manager)).headers.get('x-middleware-rewrite'), authority(publisher) + target);
});

test('studio routes remain intact; the staged m editor permits only same-origin actions and Next chunks', t => {
  release(t, 'studio-v1-staged');
  for (const host of [manager, 'lp.paulikreisch.de', 'ads.paulikreisch.de']) {
    assert.equal(rewrite(host, '/'), authority(host) + '/marketing-private');
    assert.equal(rewrite(host, '/api/marketing/files?cursor=abc'), authority(host) + '/marketing-private/api/marketing/files?cursor=abc');
    assert.equal(rewrite(host, '/api/marketing/links', 'POST', authority(host)), authority(host) + '/marketing-private/api/marketing/links');
  }
  assert.equal(rewrite(manager, '/worthaft', 'POST', authority(manager)), authority(manager) + target);
  for (const origin of [undefined, authority(admin), authority(game), 'http://' + manager]) {
    const req = request(manager, '/worthaft', 'POST', origin);
    assert.equal(middleware(req).status, 403);
    assert.equal(acceptsWorthaftMutation(req.headers), false);
  }
  assert.equal(middleware(request(manager, '/worthaft', 'DELETE', authority(manager))).status, 403);
  assert.equal(acceptsWorthaftMutation(request(manager, '/worthaft', 'POST', authority(manager)).headers), true);
  assert.equal(middleware(request(manager, '/_next/static/editor.js')).headers.get('x-middleware-next'), '1');
  assert.equal(middleware(request(manager, '/_next/data/editor.json')).status, 404);
});

test('cutover redirects only safe allowlisted bookmarks, keeping unrelated and unresolved admin tools', t => {
  release(t, 'studio-v1-live');
  for (const method of ['GET', 'HEAD']) for (const path of ['/', '/admin', '/worthaft', '/admin/worthaft']) {
    const moved = middleware(request(admin, path + '?refreshed=1', method));
    assert.equal(moved.status, 301);
    assert.equal(moved.headers.get('location'), authority(manager) + '/worthaft?refreshed=1');
  }
  assert.equal(middleware(request(publisher, '/admin/worthaft?from=bookmark')).headers.get('location'), authority(manager) + '/worthaft?from=bookmark');
  assert.equal(rewrite(admin, '/lp'), authority(admin) + '/admin/lp');
  assert.equal(middleware(request(admin, '/admin/analytics')).headers.get('location'), 'https://analytics.paulikreisch.de/');
  assert.equal(rewrite(admin, '/upload/acceptance'), authority(admin) + '/admin/upload/acceptance');
  assert.equal(rewrite(admin, '/authors'), authority(admin) + '/admin/authors');
  assert.equal(middleware(request(admin, '/admin/authors')).headers.get('location'), authority(admin) + '/authors');
  assert.equal(rewrite(admin, '/database'), authority(admin) + '/admin/database');
  assert.equal(rewrite(admin, '/exzerpt/old-book'), authority(admin) + '/admin/exzerpt/old-book');
  assert.equal(middleware(request(admin, '/login')).headers.get('x-middleware-next'), '1');
  for (const method of ['POST', 'PUT', 'DELETE']) {
    const response = middleware(request(admin, '/worthaft', method, authority(admin)));
    assert.equal(response.status, 403);
    assert.equal(response.headers.get('location'), null);
  }
  assert.equal(acceptsWorthaftMutation(request(admin, '/worthaft', 'POST', authority(admin)).headers), false);
});

test('the cutover and the new action origin stay disabled if the Studio release is not enabled', t => {
  release(t, 'studio-v1-live');
  delete process.env.MARKETING_STUDIO_RELEASE;
  assert.equal(worthaftManagementPhase(), 'legacy');
  assert.equal(rewrite(admin, '/worthaft'), authority(admin) + '/admin/worthaft');
  assert.equal(rewrite(manager, '/worthaft'), authority(manager) + '/marketing-private/worthaft');
  assert.equal(acceptsWorthaftMutation(request(manager, '/worthaft', 'POST', authority(manager)).headers), false);
});
