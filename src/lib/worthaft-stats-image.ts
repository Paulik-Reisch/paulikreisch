import { WORTHAFT_CANONICAL } from './games-host-policy';
import { formatWorthaftMetric, type WorthaftMetricKey, type WorthaftPlayerStats } from './worthaft-player-stats';

const W = 1080;
const H = 1200;
const ink = '#18243e';
const muted = '#4c607d';
const blue = '#2268ff';
const gold = '#f0c246';

function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number, fill: string) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function put(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, size: number, weight: number, color = ink, width?: number) {
  ctx.font = weight + ' ' + size + 'px Arial, sans-serif';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = color;
  if (width === undefined) ctx.fillText(value, x, y);
  else ctx.fillText(value, x, y, width);
}

// Same tile arrangement as the Wordhaft logo used in the header.
function drawLogo(ctx: CanvasRenderingContext2D, x: number, y: number, logo: HTMLImageElement | null) {
  if (logo && logo.naturalWidth && logo.naturalHeight) {
    ctx.drawImage(logo, x, y, 108, 108);
    return;
  }
  const tiles = [[gold, gold, blue], ['#686868', blue, blue], [gold, blue, blue]];
  tiles.forEach((row, r) => row.forEach((fill, c) => panel(ctx, x + c * 39, y + r * 39, 30, 30, 4, fill)));
}

function loadLogo(url: string | undefined): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const logoUrl = new URL(url, window.location.href);
      if (logoUrl.origin !== window.location.origin) return resolve(null);
      const img = new Image();
      const timeout = window.setTimeout(() => resolve(null), 1500);
      img.onload = () => { window.clearTimeout(timeout); resolve(img); };
      img.onerror = () => { window.clearTimeout(timeout); resolve(null); };
      img.src = logoUrl.href;
    } catch { resolve(null); }
  });
}

export async function createStatisticsImage(stats: WorthaftPlayerStats, logoUrl = '/worthaft_favicon.ico'): Promise<File> {
  const logo = await loadLogo(logoUrl);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Das Statistikbild lässt sich in diesem Browser nicht erstellen.');

  ctx.fillStyle = '#f4f7ff';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, 32, 32, W - 64, H - 64, 54, '#ffffff');
  ctx.save();
  ctx.globalAlpha = 0.1;
  for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) {
    panel(ctx, 685 + c * 57, 78 + r * 57, 44, 44, 9, (r + c) % 4 === 0 ? gold : blue);
  }
  ctx.restore();

  drawLogo(ctx, 80, 84, logo);
  put(ctx, 'Worthaft', 80, 272, 86, 800);
  put(ctx, 'MEINE SPIELSTATISTIK', 83, 325, 29, 700, '#2454bd');

  const items: { key: WorthaftMetricKey; label: string; caption: string; warm?: boolean }[] = [
    { key: 'streak', label: 'Siegesserie', caption: 'Rekord: ' + stats.longestStreak + ' Tage', warm: true },
    { key: 'winRate', label: 'Gewinnrate', caption: stats.wins + ' Siege' },
    { key: 'gameTime', label: 'Tempo pro Spiel', caption: 'Pro Zeile: ' + formatWorthaftMetric('rowTime', stats.metrics.rowTime.value) },
    { key: 'lossRate', label: 'Fehlerrate', caption: stats.losses + ' ungelöste Spiele', warm: true },
    { key: 'averageGuesses', label: 'Versuche bis zum Sieg', caption: 'Ø bei gelösten Spielen' },
    { key: 'cleanSolveRate', label: 'Schnell gelöst', caption: 'Siege in höchstens 3 Versuchen', warm: true },
  ];
  items.forEach((item, index) => {
    const x = 80 + (index % 2) * 470;
    const y = 377 + Math.floor(index / 2) * 204;
    panel(ctx, x, y, 450, 180, 28, item.warm ? '#fff6db' : '#eef3ff');
    put(ctx, item.label, x + 24, y + 44, 28, 700, ink, 402);
    const value = formatWorthaftMetric(item.key, stats.metrics[item.key].value) +
      (item.key === 'streak' ? (stats.metrics.streak.value === 1 ? ' Tag' : ' Tage') : '');
    put(ctx, value, x + 24, y + 111, 58, 800, item.warm ? '#73470f' : '#1f4eb5', 402);
    put(ctx, item.caption, x + 24, y + 150, 23, 400, muted, 402);
  });

  ctx.fillStyle = '#e0e7f2';
  ctx.fillRect(80, 1026, 920, 2);
  put(ctx, stats.played + (stats.played === 1 ? ' beendetes Spiel' : ' beendete Spiele'), 80, 1082, 27, 700);
  put(ctx, new URL(WORTHAFT_CANONICAL).host + new URL(WORTHAFT_CANONICAL).pathname, 80, 1128, 26, 400, muted);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Das Statistikbild konnte nicht als PNG gespeichert werden.');
  return new File([blob], 'worthaft-statistik.png', { type: 'image/png' });
}

