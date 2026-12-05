import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GAMES_EMULATOR_PROJECT_ID, resolveGamesFirebaseConfig,
} from '../../src/lib/games-account/firebase';

const projectId = 'paulik-reisch-games-stage';
const remoteOptions = {
  // Synthetic SDK config only; no actual API key/production credentials.
  apiKey: 'AIzaAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  authDomain: `${projectId}.firebaseapp.com`,
  projectId,
  messagingSenderId: '123456789012',
  appId: '1:123456789012:web:0123456789abcdef012345',
};
const remote = {
  enabled: true, emulator: false, development: false,
  hostname: 'games.paulikreisch.de', options: remoteOptions,
};
const emulator = {
  enabled: true, emulator: true, development: true, hostname: '127.0.0.1', options: {},
};

test('Games config needs explicit opt-in, a full dedicated app and a matching host', () => {
  assert.deepEqual(resolveGamesFirebaseConfig(remote), { mode: 'remote', options: remoteOptions });
  assert.equal(resolveGamesFirebaseConfig({ ...remote, enabled: false }), null);
  assert.equal(resolveGamesFirebaseConfig({ ...remote, options: {} }), null);
  assert.equal(resolveGamesFirebaseConfig({ ...remote, options: { ...remoteOptions, authDomain: 'other.example.com' } }), null);
  assert.equal(resolveGamesFirebaseConfig({ ...remote, options: { ...remoteOptions, appId: '1:000000000000:web:0123456789abcdef012345' } }), null);
  assert.equal(resolveGamesFirebaseConfig({ ...remote, hostname: 'elsewhere.example.com' }), null);
  assert.equal(resolveGamesFirebaseConfig({
    ...remote, hostname: 'admin.paulikreisch.de', allowedHost: 'admin.paulikreisch.de',
  }), null);
  const old = 'hallo-welt-paulik-reisch';
  assert.equal(resolveGamesFirebaseConfig({
    ...remote, options: { ...remoteOptions, projectId: old, authDomain: `${old}.firebaseapp.com` },
  }), null);
});

test('the emulator always uses a Demo project and never falls back to remote Firebase', () => {
  const local = resolveGamesFirebaseConfig(emulator);
  assert.equal(local?.mode, 'emulator');
  assert.equal(local?.options.projectId, GAMES_EMULATOR_PROJECT_ID);
  assert.equal(resolveGamesFirebaseConfig({ ...emulator, development: false }), null);
  assert.equal(resolveGamesFirebaseConfig({ ...emulator, hostname: 'games.paulikreisch.de' }), null);
  assert.equal(resolveGamesFirebaseConfig({ ...emulator, options: remoteOptions }), null);
  assert.equal(resolveGamesFirebaseConfig({ ...emulator, options: { projectId } }), null);
});
