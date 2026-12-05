export interface GamesAccountLifecycleStore {
  freeze(uid: string): Promise<void>;
  removePlayerPayloads(uid: string): Promise<void>;
  deleteSignIn(uid: string): Promise<void>;
  eraseFence(uid: string): Promise<void>;
}

export async function eraseGamesAccount(store: GamesAccountLifecycleStore, uid: string): Promise<void> {
  if (!/^[\w-]{1,128}$/.test(uid)) throw new Error('Invalid Games identity.');
  await store.freeze(uid);
  await store.removePlayerPayloads(uid);
  await store.deleteSignIn(uid);
  await store.eraseFence(uid);
}

export function recentGamesLogin(authTime: number, nowMs: number): boolean {
  const nowSeconds = Math.floor(nowMs / 1000);
  return Number.isSafeInteger(authTime) && authTime <= nowSeconds && nowSeconds - authTime <= 300;
}
