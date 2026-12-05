import test from 'node:test';
import assert from 'node:assert/strict';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, GoogleAuthProvider, signInWithCredential } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getDocFromServer, getFirestore, serverTimestamp, setDoc } from 'firebase/firestore';
import { getApps as getAdminApps, deleteApp as deleteAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';

const enabled = process.env.GAMES_RELEASE_TEST_MODE === '1';
const project = 'demo-paulikreisch-games';
test('the release provisions and erases one synthetic user, fences old tokens and keeps another user unchanged', {
  skip: !enabled && 'Run against the loopback release emulators explicitly',
}, async () => {
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9098');
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8088');
  assert.equal(process.env.GAMES_SERVER_PROJECT_ID, project);
  const { administerGamesAccount } = await import('../../src/lib/games-account/release-admin');
  const appList: FirebaseApp[] = [];
  function viewer(name: string) {
    const app = initializeApp({ projectId: project, apiKey: 'demo-api-key' }, name);
    appList.push(app);
    const auth = getAuth(app);
    const db = getFirestore(app);
    connectAuthEmulator(auth, 'http://127.0.0.1:9098', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8088);
    return { auth, db };
  }
  async function login(view: ReturnType<typeof viewer>, email: string) {
    const token = JSON.stringify({ sub: email, email, email_verified: true });
    return (await signInWithCredential(view.auth, GoogleAuthProvider.credential(token))).user;
  }
  try {
    const a=viewer('release-a'), b=viewer('release-b'), c=viewer('release-c');
    const owner=await login(a,'own@example.invalid'), second=await login(b,'second@example.invalid');
    const same=await login(c,'own@example.invalid');
    assert.equal(same.uid, owner.uid);
    const id=await owner.getIdToken(), otherId=await second.getIdToken();
    const oldToken=await same.getIdToken();
    const left=doc(a.db,'players',owner.uid,'saves','sudoku');
    const right=doc(b.db,'players',second.uid,'saves','sudoku');
    const save={ game:'sudoku',revision:1,payload:'{"test":true}',updatedAt:serverTimestamp() };
    await assert.rejects(setDoc(left,save),{ code:'permission-denied' });
    await administerGamesAccount('activate',id);
    await administerGamesAccount('activate',otherId);
    await setDoc(left,save); await setDoc(right,save);
    await assert.rejects(getDocFromServer(doc(b.db,'players',owner.uid,'saves','sudoku')),{code:'permission-denied'});
    assert.equal((await getDocFromServer(doc(c.db,'players',owner.uid,'saves','sudoku'))).data()?.payload, save.payload);
    await administerGamesAccount('erase',id);
    const admin=getAdminApps().find(app=>app.name==='paulik-reisch-games-release');
    assert.ok(admin);
    assert.equal((await getAdminFirestore(admin).doc(left.path).get()).exists,false);
    assert.equal((await getAdminFirestore(admin).doc(`players/${owner.uid}`).get()).exists,false);
    await assert.rejects(getAdminAuth(admin).getUser(owner.uid),{code:'auth/user-not-found'});
    await assert.rejects(administerGamesAccount('activate',oldToken),{code:'unauthorized'});
    await assert.rejects(setDoc(doc(c.db,'players',owner.uid,'saves','sudoku'),save));
    assert.equal((await getDocFromServer(right)).data()?.payload,save.payload);
  } finally {
    await Promise.all(appList.map(app=>deleteApp(app)));
    await Promise.all(getAdminApps().map(app=>deleteAdminApp(app)));
  }
});
