import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { MarketingAuth } from '../../src/marketing/auth.mjs';
import * as hostPolicy from '../../src/lib/admin-host-policy';
import * as managementHosts from '../../src/lib/management-hosts';
import * as managementPolicy from '../../src/lib/worthaft-management-policy';

const source = readFileSync(new URL('../../src/lib/worthaft-management-session.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const secret = 'fixture key, never for a real deployment';
const email = 'fixture@example.invalid';
const newHost = managementHosts.MANAGER_HOST;
const oldHost = hostPolicy.ADMIN_HOST;
const otherHost = 'lp.paulikreisch.de';
const allowed = (value: string) => value === email;
const cookieSigner = new MarketingAuth({ secret, allowedEmail: allowed, limit: () => false, currentUser: () => undefined, verifyPassword: () => undefined });
function token(host: string, issued = Date.now() - 1500, expires = Date.now() + 100000) {
  return cookieSigner.sign({ aud: host, email, csrf: 'a'.repeat(64), issued, expires, uid: 'untrusted' });
}
const user = { uid: 'verified-uid', email, emailVerified: true, disabled: false };
function fixture(host: string, cookie: string | null, phase = 'staged', identity = user, origin = 'https://' + host) {
  const headers = new Headers({ host, origin });
  if (cookie) headers.set('cookie', cookie);
  const calls = { firebase: 0, legacySession: 0 };
  const module = { exports: {} as Record<string, unknown> };
  const env = { SESSION_SECRET: secret, NODE_ENV: 'production' };
  const actualPolicy = { ...managementPolicy, acceptsWorthaftMutation: (h: Headers) => managementPolicy.acceptsWorthaftMutation(h, phase as 'legacy' | 'staged' | 'live'), worthaftManagementPhase: () => phase };
  const mocks: Record<string, unknown> = {
    'react': { cache: (value: unknown) => value },
    'next/headers': { headers: () => headers },
    '@/marketing/auth.mjs': { MarketingAuth },
    './admin-allowlist': { isAdminEmail: allowed },
    './admin-host-policy': hostPolicy,
    './management-hosts': managementHosts,
    './worthaft-management-policy': actualPolicy,
    './session': { getSession: () => { calls.legacySession++; return { user: { id: 'legacy-id' } }; } },
    './firebase-admin': { getAdminAuth: () => ({ getUserByEmail: (addr: string) => { calls.firebase++; assert.equal(addr, email); return identity; } }) },
  };
  vm.runInNewContext(compiled, { module, exports: module.exports, require: (name: string) => mocks[name] ?? {}, process: { env } });
  return { calls, read: module.exports.getWorthaftManagementSession as () => Promise<{ user: { id: string } } | null>, assertOrigin: module.exports.assertWorthaftMutationOrigin as () => Promise<void> };
}

test('m accepts only a valid Studio host cookie and audits as the current verified UID', async () => {
  const f = fixture(newHost, '__Host-pr-marketing=' + token(newHost));
  assert.equal((await f.read())?.user.id, 'verified-uid');
  assert.deepEqual(f.calls, { firebase: 1, legacySession: 0 });
  for (const cookie of [null, '__Host-admin-session=' + token(newHost), '__Host-pr-marketing=' + token(otherHost), '__Host-pr-marketing=' + token(newHost, Date.now() - 20000, Date.now() - 1000)]) {
    const denied = fixture(newHost, cookie);
    assert.equal(await denied.read(), null);
    assert.deepEqual(denied.calls, { firebase: 0, legacySession: 0 });
  }
  const disabled = fixture(newHost, '__Host-pr-marketing=' + token(newHost), 'staged', { ...user, disabled: true });
  assert.equal(await disabled.read(), null);
  const wrongAccount = fixture(newHost, '__Host-pr-marketing=' + token(newHost), 'staged', { ...user, email: 'another@example.invalid' });
  assert.equal(await wrongAccount.read(), null);
});

test('release and host gates also apply directly to the repository session and action origin', async () => {
  const legacy = fixture(oldHost, null);
  assert.equal((await legacy.read())?.user.id, 'legacy-id');
  assert.equal(legacy.calls.firebase, 0);
  assert.equal(await fixture(oldHost, null, 'live').read(), null);
  assert.equal(await fixture(newHost, '__Host-pr-marketing=' + token(newHost), 'legacy').read(), null);
  assert.equal(await fixture(otherHost, '__Host-pr-marketing=' + token(otherHost)).read(), null);
  await assert.rejects(() => fixture(newHost, null, 'staged', user, 'https://' + oldHost).assertOrigin(), /Verwaltungsadresse/);
  await assert.rejects(() => fixture(oldHost, null, 'live').assertOrigin(), /Verwaltungsadresse/);
  await fixture(newHost, null).assertOrigin();
});
