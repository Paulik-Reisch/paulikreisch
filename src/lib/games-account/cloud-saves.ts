import {
  doc, getDocFromServer, runTransaction, serverTimestamp, Timestamp, type DocumentData,
} from 'firebase/firestore';
import { getGamesFirebase } from './firebase';

export const GAME_IDS = ['worthaft', 'sudoku', 'wikiland', 'bits'] as const;
export type GameId = (typeof GAME_IDS)[number];
export type CloudGameSave = {
  game: GameId;
  revision: number;
  /** Empty marks a revision-preserving tombstone, not playable data. */
  payload: string;
  updatedAtMs: number;
};

export const MAX_CLOUD_PAYLOAD_LENGTH = 150_000;
const MAX_REVISION = 2_147_483_647;
type CloudErrorCode = 'not-configured' | 'not-authorized' | 'invalid-save' | 'stale';

export class GamesCloudSaveError extends Error {
  constructor(public readonly code: CloudErrorCode) {
    super(code);
    this.name = 'GamesCloudSaveError';
  }
}

function ensureViewer(uid: string) {
  const games = getGamesFirebase();
  if (!games) throw new GamesCloudSaveError('not-configured');
  const user = games.auth.currentUser;
  // Rules are authoritative; this also keeps late reads from reaching a UI
  // after sign-out or an account switch.
  if (!uid || uid.length > 128 || uid.includes('/') || !user ||
      user.uid !== uid || user.isAnonymous || !user.emailVerified) {
    throw new GamesCloudSaveError('not-authorized');
  }
  return games;
}

function isGameId(value: unknown): value is GameId {
  return typeof value === 'string' && GAME_IDS.some(game => game === value);
}

function saveRef(uid: string, game: GameId) {
  if (!isGameId(game)) throw new GamesCloudSaveError('invalid-save');
  return doc(ensureViewer(uid).db, 'players', uid, 'saves', game);
}

function isRevision(revision: unknown): revision is number {
  return typeof revision === 'number' && Number.isSafeInteger(revision) &&
    revision >= 0 && revision <= MAX_REVISION;
}

function decodeSave(value: DocumentData, game: GameId): CloudGameSave {
  const { game: storedGame, revision, payload, updatedAt } = value;
  if (storedGame !== game || !isRevision(revision) || revision === 0 ||
      typeof payload !== 'string' || payload.length > MAX_CLOUD_PAYLOAD_LENGTH ||
      !(updatedAt instanceof Timestamp)) throw new GamesCloudSaveError('invalid-save');
  return { game, revision, payload, updatedAtMs: updatedAt.toMillis() };
}

export async function readCloudSave(uid: string, game: GameId): Promise<CloudGameSave | null> {
  const snapshot = await getDocFromServer(saveRef(uid, game));
  ensureViewer(uid);
  return snapshot.exists() ? decodeSave(snapshot.data(), game) : null;
}

/** Revision 0 means no document exists. Retries must never accept another device's newer revision. */
async function updateCloudSave(uid: string, game: GameId, payload: string, expectedRevision: number): Promise<number> {
  if (!isRevision(expectedRevision) || expectedRevision === MAX_REVISION ||
      typeof payload !== 'string' || payload.length > MAX_CLOUD_PAYLOAD_LENGTH) {
    throw new GamesCloudSaveError('invalid-save');
  }
  const ref = saveRef(uid, game);
  const { db } = ensureViewer(uid);
  try {
    return await runTransaction(db, async transaction => {
      ensureViewer(uid);
      const snapshot = await transaction.get(ref);
      ensureViewer(uid);
      const current = snapshot.exists() ? decodeSave(snapshot.data(), game) : null;
      if ((current?.revision ?? 0) !== expectedRevision) throw new GamesCloudSaveError('stale');
      if (!payload && (!current || !current.payload)) throw new GamesCloudSaveError('invalid-save');
      const revision = expectedRevision + 1;
      transaction.set(ref, { game, revision, payload, updatedAt: serverTimestamp() });
      return revision;
    });
  } catch (error) {
    // When the winner's update reaches the rules first, the revision check can
    // reject the second transaction as permission-denied instead of aborted.
    // Only classify it as stale if a fresh, authorized read proves it.
    if (error && typeof error === 'object' && 'code' in error &&
        (error.code === 'permission-denied' || error.code === 'aborted')) {
      const current = await readCloudSave(uid, game).catch(() => { throw error; });
      if ((current?.revision ?? 0) !== expectedRevision) throw new GamesCloudSaveError('stale');
    }
    throw error;
  }
}

/** Store an explicitly selected save. Game-schema validation remains the local adapter's job. */
export async function writeCloudSave(uid: string, game: GameId, payload: string, expectedRevision: number): Promise<CloudGameSave> {
  if (typeof payload !== 'string' || !payload.trim()) throw new GamesCloudSaveError('invalid-save');
  const revision = await updateCloudSave(uid, game, payload, expectedRevision);
  const committed = await readCloudSave(uid, game);
  // A concurrent write can already have superseded the commit; never return
  // a different device's payload as if it were the just-saved content.
  if (committed?.revision !== revision || committed.payload !== payload) {
    throw new GamesCloudSaveError('stale');
  }
  return committed;
}

/** Remove the cloud payload without reusing a revision (avoids stale restores after deletion). */
export async function deleteCloudSave(uid: string, game: GameId, expectedRevision: number): Promise<void> {
  await updateCloudSave(uid, game, '', expectedRevision);
  ensureViewer(uid);
}
