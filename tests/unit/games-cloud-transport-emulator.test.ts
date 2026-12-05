import test from 'node:test';
import assert from 'node:assert/strict';
import { deleteApp, getApps } from 'firebase/app';
import { GoogleAuthProvider, signInWithCredential, signOut } from 'firebase/auth';
import { GAMES_EMULATOR_PROJECT_ID, getGamesFirebase, isGamesFirebaseAvailable } from '../../src/lib/games-account/firebase';
import { deleteCloudSave, readCloudSave, writeCloudSave } from '../../src/lib/games-account/cloud-saves';

const run = process.env.GAMES_TEST_CLOUD_TRANSPORT_EMULATOR === '1';

test('Games transport works with emulator-issued verified Google identities and rejects stale revisions', {
  skip: !run && 'Run against the loopback Games Auth and Firestore emulators explicitly',
}, async () => {
  // Initialization itself insists on all three safeguards before it can connect.
  assert.equal(process.env.NODE_ENV, 'development');
  assert.equal(process.env.NEXT_PUBLIC_GAMES_FIREBASE_ENABLED, '1');
  assert.equal(process.env.NEXT_PUBLIC_GAMES_FIREBASE_EMULATOR, '1');
  Object.defineProperty(globalThis, 'window', {
    configurable: true, value: { location: { hostname: '127.0.0.1' } },
  });

  assert.equal(isGamesFirebaseAvailable(), true);
  assert.equal(getApps().length, 0, 'availability check must not initialize Firebase');
  const games = getGamesFirebase();
  assert.ok(games);
  assert.equal(games.auth.app.options.projectId, GAMES_EMULATOR_PROJECT_ID);
  assert.equal(games.auth.emulatorConfig?.host, '127.0.0.1');

  async function mockGoogleIdentity(label: string) {
    const id = `${label}-${Date.now()}`;
    const mockIdToken = JSON.stringify({ sub: id, email: `${id}@example.invalid`, email_verified: true });
    const credential = await signInWithCredential(games!.auth, GoogleAuthProvider.credential(mockIdToken));
    assert.equal(credential.user.emailVerified, true);
    return credential.user.uid;
  }

  try {
    const first = await mockGoogleIdentity('first');
    assert.equal(await readCloudSave(first, 'worthaft'), null);
    const saved = await writeCloudSave(first, 'worthaft', '{"progress":1}', 0);
    assert.deepEqual({ game: saved.game, revision: saved.revision, payload: saved.payload },
      { game: 'worthaft', revision: 1, payload: '{"progress":1}' });
    assert.ok(saved.updatedAtMs > 0);

    const branches = await Promise.allSettled([
      writeCloudSave(first, 'worthaft', '{"progress":2}', 1),
      writeCloudSave(first, 'worthaft', '{"progress":3}', 1),
    ]);
    assert.equal(branches.filter(result => result.status === 'fulfilled').length, 1);
    const failed = branches.find(result => result.status === 'rejected');
    assert.equal(failed?.reason?.code, 'stale');
    assert.equal((await readCloudSave(first, 'worthaft'))?.revision, 2);

    await deleteCloudSave(first, 'worthaft', 2);
    const tombstone = await readCloudSave(first, 'worthaft');
    assert.equal(tombstone?.payload, '');
    assert.equal(tombstone?.revision, 3);
    await assert.rejects(writeCloudSave(first, 'worthaft', '{"progress":99}', 2), { code: 'stale' });
    assert.equal((await writeCloudSave(first, 'worthaft', '{"progress":4}', 3)).revision, 4);

    await signOut(games.auth);
    assert.notEqual(await mockGoogleIdentity('second'), first);
    await assert.rejects(readCloudSave(first, 'worthaft'), { code: 'not-authorized' });
  } finally {
    await signOut(games.auth);
    await deleteApp(games.auth.app);
    Reflect.deleteProperty(globalThis, 'window');
  }
});
