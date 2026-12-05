import test from 'node:test';
import assert from 'node:assert/strict';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  collection, connectFirestoreEmulator, deleteDoc, doc, getDocFromServer,
  getDocsFromServer, getFirestore, serverTimestamp, setDoc,
} from 'firebase/firestore';
import {
  GAMES_EMULATOR_HOST, GAMES_EMULATOR_PROJECT_ID, GAMES_FIRESTORE_EMULATOR_PORT,
} from '../../src/lib/games-account/firebase';

const run = process.env.GAMES_TEST_FIRESTORE_EMULATOR === '1';

test('isolated Games rules enforce own UID, verified identity, schema, revision and tombstones', {
  skip: !run && 'Run against the loopback Games emulator explicitly',
}, async () => {
  const apps: FirebaseApp[] = [];
  function client(name: string, uid?: string, verified = true, provider: 'google.com' | 'anonymous' = 'google.com') {
    const app = initializeApp({ projectId: GAMES_EMULATOR_PROJECT_ID, apiKey: 'demo-api-key' }, name);
    apps.push(app);
    const db = getFirestore(app);
    connectFirestoreEmulator(db, GAMES_EMULATOR_HOST, GAMES_FIRESTORE_EMULATOR_PORT, uid ? {
      mockUserToken: { sub: uid, email_verified: verified, firebase: { sign_in_provider: provider, identities: {} } },
    } : {});
    return db;
  }
  const uid = `owner-${Date.now()}`;
  const own = client('own', uid);
  const other = client('other', 'different-player');
  const unverified = client('unverified', uid, false);
  const anonymous = client('anonymous', uid, true, 'anonymous');
  const signedOut = client('signed-out');
  const path = ['players', uid, 'saves', 'sudoku'] as const;
  const valid = { game: 'sudoku', payload: '{"demo":true}', revision: 1, updatedAt: serverTimestamp() };
  const denied = { code: 'permission-denied' };
  try {
    assert.equal((await getDocFromServer(doc(own, ...path))).exists(), false);
    for (const db of [other, unverified, anonymous, signedOut]) {
      await assert.rejects(getDocFromServer(doc(db, ...path)), denied);
      await assert.rejects(setDoc(doc(db, ...path), valid), denied);
    }
    await assert.rejects(getDocsFromServer(collection(own, 'players', uid, 'saves')), denied);
    await assert.rejects(setDoc(doc(own, 'players', uid, 'saves', 'unknown'), { ...valid, game: 'unknown' }), denied);
    await assert.rejects(setDoc(doc(own, ...path), { ...valid, updatedAt: new Date(0) }), denied);
    await assert.rejects(setDoc(doc(own, ...path), { ...valid, extra: true }), denied);
    await assert.rejects(setDoc(doc(own, ...path), { ...valid, payload: '😀'.repeat(150001) }), denied);
    await assert.rejects(setDoc(doc(own, ...path), { ...valid, payload: '' }), denied);
    await setDoc(doc(own, ...path), valid);
    assert.equal((await getDocFromServer(doc(own, ...path))).data()?.revision, 1);
    await assert.rejects(setDoc(doc(own, ...path), valid), denied);
    await assert.rejects(setDoc(doc(own, ...path), { ...valid, revision: 3 }), denied);
    await assert.rejects(setDoc(doc(own, ...path), { ...valid, game: 'bits', revision: 2 }), denied);
    await assert.rejects(deleteDoc(doc(own, ...path)), denied);
    await setDoc(doc(own, ...path), { ...valid, revision: 2, payload: '' });
    assert.equal((await getDocFromServer(doc(own, ...path))).data()?.payload, '');
    await assert.rejects(setDoc(doc(own, ...path), { ...valid, revision: 2 }), denied);
    await assert.rejects(setDoc(doc(own, ...path), { ...valid, revision: 3, payload: '' }), denied);
    await setDoc(doc(own, ...path), { ...valid, revision: 3 });
    assert.equal((await getDocFromServer(doc(own, ...path))).data()?.payload, valid.payload);
    await assert.rejects(setDoc(doc(own, 'public', 'legacy-data'), { open: true }), denied);
  } finally {
    await Promise.all(apps.map(app => deleteApp(app)));
  }
});
