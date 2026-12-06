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
  await page.setExtraHTTPHeaders({ 'x-forwarded-host': apex });
  const requests: string[] = [];
  await page.route(/identitytoolkit|firestore.googleapis.com|securetoken/, route => {
    requests.push(route.request().url());
    return route.abort();
  });
  const seed = '[{"date":"2026-01-01","outcome":"won","guesses":2,"rowTimes":[12000,15000]}]';
  await page.addInitScript(saved => {
    localStorage.setItem('hallowelt_cookie_consent', '{}');
    localStorage.setItem('worthaft-history-v1', saved);
  }, seed);
  const response = await page.goto(path);
  expect(response?.status()).toBe(200);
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

for (const width of [375, 1440]) {
  test(`Worthaft restores focus to the Games header after closing settings at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.setExtraHTTPHeaders({ 'x-forwarded-host': games });
    // Store an actual consent choice so the delayed banner cannot steal focus.
    await page.addInitScript(() => localStorage.setItem('hallowelt_cookie_consent', JSON.stringify({
      necessary: true, analytics: false, marketing: false, version: 2,
    })));
    await page.goto('/worthaft');
    const settings = page.getByRole('banner').getByRole('button', { name: 'Einstellungen öffnen' });
    await expect(settings).toBeVisible();
    const keyboard = page.getByTestId('worthaft-keyboard');
    await expect(keyboard.getByRole('button', { name: 'Einstellungen öffnen' })).toHaveCount(0);
    await expect(keyboard.getByRole('button', { name: /Heißer Tipp/ })).toBeVisible();
    await settings.click();
    const dialog = page.getByRole('dialog', { name: 'Einstellungen' });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator(':focus')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(settings).toBeFocused();
  });
}
