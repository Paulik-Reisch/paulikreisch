import 'server-only';

import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { eraseGamesAccount, recentGamesLogin } from './account-lifecycle';

export type AccountAction = 'activate' | 'erase';
type Failure = 'disabled' | 'unauthorized' | 'recent-login' | 'deleting';
export class GamesReleaseError extends Error {
  constructor(public readonly code: Failure) { super(code); }
}
const appName = 'paulik-reisch-games-release';
const remoteProject = 'paulik-reisch-games';
const testProject = 'demo-paulikreisch-games';
function projectForRelease() {
  const local = process.env.NODE_ENV === 'development' && process.env.GAMES_RELEASE_TEST_MODE === '1' &&
    process.env.FIREBASE_AUTH_EMULATOR_HOST === '127.0.0.1:9098' &&
    process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8088';
  return local ? testProject : remoteProject;
}

function services() {
  const projectId = projectForRelease();
  if (process.env.GAMES_ACCOUNT_RELEASE !== '1' || process.env.GAMES_SERVER_PROJECT_ID !== projectId) {
    throw new GamesReleaseError('disabled');
  }
  const app = getApps().find(candidate => candidate.name === appName)
    ?? initializeApp({ projectId, credential: applicationDefault() }, appName);
  return { auth: getAuth(app), db: getFirestore(app), projectId };
}

export async function administerGamesAccount(action: AccountAction, bearer: string): Promise<void> {
  const { auth, db, projectId } = services();
  async function verified() {
    try {
      const claims = await auth.verifyIdToken(bearer, true);
      if (claims.aud !== projectId || claims.email_verified !== true ||
          !claims.email || claims.email.includes('/') || claims.email.length > 254 ||
          claims.firebase.sign_in_provider !== 'google.com' ||
          !/^[a-zA-Z0-9_-]{1,128}$/.test(claims.uid)) throw new GamesReleaseError('unauthorized');
      return { uid: claims.uid, email: claims.email, authTime: claims.auth_time };
    } catch (error) {
      if (error instanceof GamesReleaseError) throw error;
      const code = error && typeof error === 'object' && 'code' in error ? error.code : null;
      if (['auth/argument-error', 'auth/id-token-expired', 'auth/id-token-revoked',
        'auth/user-disabled', 'auth/user-not-found'].some(value => value === code)) throw new GamesReleaseError('unauthorized');
      throw error;
    }
  }

  const { uid, email, authTime } = await verified();
  const player = db.collection('players').doc(uid);
  const member = db.collection('playtestMembers').doc(email);
  if (action === 'activate') {
    await db.runTransaction(async tx => {
      const row = await tx.get(player);
      if (row.exists) {
        if (row.get('state') !== 'active') throw new GamesReleaseError('deleting');
        return;
      }
      if ((await verified()).uid !== uid) throw new GamesReleaseError('unauthorized');
      tx.create(player, { state: 'active', createdAt: FieldValue.serverTimestamp() });
    });
    return;
  }

  if (!recentGamesLogin(authTime, Date.now())) throw new GamesReleaseError('recent-login');
  await eraseGamesAccount({
    async freeze() {
      await db.runTransaction(async tx => {
        await tx.get(player);
        if ((await verified()).uid !== uid) throw new GamesReleaseError('unauthorized');
        tx.set(player, { state: 'deleting', requestedAt: FieldValue.serverTimestamp() });
        tx.delete(member);
      });
    },
    async removePlayerPayloads() {
      // All clients are fenced before these bounded batches are deleted.
      for (const child of ['rounds', 'saves'] as const) {
        const collection = player.collection(child);
        while (true) {
          const page = await collection.limit(200).get();
          if (page.empty) break;
          const batch = db.batch();
          for (const snapshot of page.docs) batch.delete(snapshot.ref);
          await batch.commit();
        }
      }
    },
    async deleteSignIn() { await auth.deleteUser(uid); },
    async eraseFence() { await player.delete(); },
  }, uid);
}
