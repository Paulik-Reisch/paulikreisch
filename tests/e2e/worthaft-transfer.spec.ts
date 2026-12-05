import { expect, test } from '@playwright/test';

const apex = 'paulikreisch.de';
const games = 'games.paulikreisch.de';
const path = '/worthaft/spielstand-uebertragen';

test('Worthaft uses the canonical Games host without redirecting the old export tool', async ({ request }) => {
  const moved = await request.get('/worthaft?from=bookmark', { maxRedirects: 0, headers: { 'x-forwarded-host': apex } });
  expect(moved.status()).toBe(301);
  expect(moved.headers().location).toBe(`https://${games}/worthaft?from=bookmark`);
  const game = await request.get('/worthaft', { headers: { 'x-forwarded-host': games } });
  expect(game.status()).toBe(200);
  expect(game.headers()['x-robots-tag']).toBeUndefined();
  expect(await game.text()).toContain(`rel="canonical" href="https://${games}/worthaft"`);
  const transfer = await request.get(path, { headers: { 'x-forwarded-host': apex } });
  expect(transfer.status()).toBe(200);
  expect(transfer.headers()['x-robots-tag']).toContain('noindex');
  const hidden = await request.get(path, { headers: { 'x-forwarded-host': games } });
  expect(hidden.status()).toBe(404);
});

test('the previous origin can download the old result without changing it or calling Firebase', async ({ page }) => {
  const requests: string[] = [];
  await page.route(/identitytoolkit|firestore.googleapis.com|securetoken/, route => {
    requests.push(route.request().url());
    return route.abort();
  });
  const seed = '[{"date":"2026-01-01","outcome":"won","guesses":2,"rowTimes":[12000,15000]}]';
  await page.addInitScript(saved => localStorage.setItem('worthaft-history-v1', saved), seed);
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  const downloadWait = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Alten Spielstand herunterladen' }).click();
  const download = await downloadWait;
  expect(download.suggestedFilename()).toMatch(/^worthaft-spielstand-\d{4}-\d{2}-\d{2}\.json$/);
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream!) chunks.push(chunk);
  expect(JSON.parse(Buffer.concat(chunks).toString())).toMatchObject({ format: 'worthaft-backup', history: JSON.parse(seed) });
  expect(await page.evaluate(() => localStorage.getItem('worthaft-history-v1'))).toBe(seed);
  await expect(page.getByRole('link', { name: 'Worthaft auf Games' })).toHaveAttribute('href', `https://${games}/worthaft`);
  expect(requests).toEqual([]);
});
