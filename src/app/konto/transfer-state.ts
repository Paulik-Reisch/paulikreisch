import type { CloudGameSave, GameId } from '@/lib/games-account/cloud-saves';

export type SaveStatus = 'same' | 'different' | 'local' | 'cloud' | 'empty';
export type TransferDirection = 'upload' | 'restore';
export type TransferPreview = {
  uid: string;
  game: GameId;
  direction: TransferDirection;
  local: string | null;
  cloud: CloudGameSave | null;
};

export function describeSave(local: string | null, cloud: CloudGameSave | null): SaveStatus {
  const saved = cloud?.payload || null;
  if (local && saved) return local === saved ? 'same' : 'different';
  if (local) return 'local';
  return saved ? 'cloud' : 'empty';
}

export function previewTransfer(
  uid: string, game: GameId, direction: TransferDirection, local: string | null, cloud: CloudGameSave | null,
): TransferPreview | null {
  const status = describeSave(local, cloud);
  if (!uid || (cloud && cloud.game !== game) ||
    !(status === 'different' || status === (direction === 'upload' ? 'local' : 'cloud'))) return null;
  return { uid, game, direction, local, cloud };
}

export function isCurrentTransfer(
  preview: TransferPreview, uid: string | null, local: string | null, cloud: CloudGameSave | null,
): boolean {
  return preview.uid === uid && preview.local === local &&
    preview.cloud?.game === cloud?.game && preview.cloud?.revision === cloud?.revision &&
    preview.cloud?.payload === cloud?.payload;
}
