import { expect, test } from '@playwright/test';

const route = '/experiment/worthaft-endgegner';

test('Endgegner starts explicitly, preserves guesses and times out after reload', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install({ time: new Date('2026-12-16T12:00:00Z') });
  const response = await page.goto(route);
  expect(response?.headers()['x-robots-tag']).toContain('noindex');
  await expect(page.getByRole('timer')).toHaveText('6:00');
  await expect(page.getByRole('group', { name: /^Versuch \d/ })).toHaveCount(12);
  await page.getByRole('button', { name: 'Runde starten' }).click();
  await page.keyboard.type('XXXXX');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Das Wort steht nicht in der Worthaft-Liste.')).toBeVisible();
  for (let i = 0; i < 5; i++) await page.keyboard.press('Backspace');
  await page.keyboard.type('AXIOM');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('group', { name: 'Versuch 1', exact: true })).toHaveText(/AXIOM|A.*X.*I.*O.*M/);
  await page.clock.fastForward(30_000);
  await page.reload();
  await expect(page.getByRole('group', { name: 'Versuch 1', exact: true })).toHaveText(/A.*X.*I.*O.*M/);
  await expect(page.getByRole('timer')).toHaveText(/^5:[23]\d$/);
  await page.clock.fastForward(360_000);
  await expect(page.getByText('Zeit abgelaufen')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Wort prüfen' })).toBeDisabled();
});

test('Endgegner is not an indexable Games page', async ({ request }) => {
  const games = { headers: { 'x-forwarded-host': 'games.paulikreisch.de' } };
  const page = await request.get(route, games);
  expect(page.status()).toBe(200);
  expect(page.headers()['x-robots-tag']).toContain('noindex');
  const sitemap = await request.get('/sitemap.xml', games);
  expect(await sitemap.text()).not.toContain('worthaft-endgegner');
  const apex = await request.get(route, { headers: { 'x-forwarded-host': 'paulikreisch.de' } });
  expect(apex.status()).toBe(404);
});
