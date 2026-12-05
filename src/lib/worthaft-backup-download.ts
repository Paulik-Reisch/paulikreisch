import { exportWorthaftBackup } from './worthaft-backup';

/** User-initiated download; no network request and no storage writes. */
export function downloadWorthaftBackup(today: string) {
  const result = exportWorthaftBackup(window.localStorage, today);
  if (!result.ok) return result;
  const url = URL.createObjectURL(new Blob([result.value], { type: 'application/json' }));
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  const link = document.createElement('a');
  link.href = url;
  link.download = `worthaft-spielstand-${today}.json`;
  link.click();
  return result;
}
