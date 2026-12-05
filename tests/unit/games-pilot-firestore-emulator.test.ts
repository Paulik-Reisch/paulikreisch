import test from 'node:test';
import assert from 'node:assert/strict';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  collection, connectFirestoreEmulator, doc, getDocFromServer, getDocsFromServer, getFirestore, serverTimestamp, setDoc,
} from 'firebase/firestore';

const enabled = process.env.GAMES_TEST_PILOT_RULES_EMULATOR === '1';
const host = '127.0.0.1';
const port = 8098;
const project = 'demo-paulikreisch-pilot';

test('pilot membership is owner-managed and required before any save operations', {
  skip: !enabled && 'Run against the isolated loopback pilot emulator explicitly',
}, async () => {
  const apps: FirebaseApp[] = [];
  const stamp = Date.now(), uid = `pilot-${stamp}`, email = `pilot-${stamp}@example.test`;
  const otherId = `other-${stamp}`, otherEmail = `other-${stamp}@example.test`;
  function client(name: string, id: string, address: string, verified = true, provider: 'google.com' | 'password' = 'google.com') {
    const app = initializeApp({ projectId: project, apiKey: 'demo-api-key' }, name);
    apps.push(app);
    const db = getFirestore(app);
    connectFirestoreEmulator(db, host, port, { mockUserToken: {
      sub: id, email: address, email_verified: verified, firebase: { sign_in_provider: provider, identities: {} },
    } });
    return db;
  }
  async function seed(enabledValue: boolean) {
    // Only the local emulator accepts this synthetic admin header.
    const response = await fetch(`http://${host}:${port}/v1/projects/${project}/databases/(default)/documents/playtestMembers/${encodeURIComponent(email)}`, {
      method: 'PATCH', headers: { authorization: 'Bearer owner', 'content-type': 'application/json' },
      body: JSON.stringify({ fields: { enabled: { booleanValue: enabledValue } } }),
    });
    assert.equal(response.status, 200);
  }
  const own = client('invited', uid, email);
  const other = client('not-invited', otherId, otherEmail);
  const unverified = client('unverified-invite', uid, email, false);
  const differentProvider = client('different-provider', uid, email, true, 'password');
  const save = { game: 'sudoku', payload: '{"demo":true}', revision: 1, updatedAt: serverTimestamp() };
  const path = ['players', uid, 'saves', 'sudoku'] as const;
  const denied = { code: 'permission-denied' };
  try {
    assert.equal((await getDocFromServer(doc(own, 'playtestMembers', email))).exists(), false);
    await assert.rejects(getDocFromServer(doc(own, ...path)), denied);
    await assert.rejects(setDoc(doc(own, ...path), save), denied);
    await assert.rejects(setDoc(doc(own, 'playtestMembers', email), { enabled: true }), denied);
    await seed(true);
    assert.equal((await getDocFromServer(doc(own, 'playtestMembers', email))).data()?.enabled, true);
    await assert.rejects(getDocsFromServer(collection(own, 'playtestMembers')), denied);
    for (const db of [other, unverified, differentProvider]) {
      await assert.rejects(getDocFromServer(doc(db, 'playtestMembers', email)), denied);
      await assert.rejects(getDocFromServer(doc(db, ...path)), denied);
    }
    await assert.rejects(setDoc(doc(other, 'players', otherId, 'saves', 'sudoku'), save), denied);
    await setDoc(doc(own, ...path), save);
    assert.equal((await getDocFromServer(doc(own, ...path))).data()?.revision, 1);
    await seed(false);
    await assert.rejects(getDocFromServer(doc(own, ...path)), denied);
    await assert.rejects(setDoc(doc(own, ...path), { ...save, revision: 2 }), denied);
  } finally {
    await Promise.all(apps.map(app => deleteApp(app)));
  }
});
