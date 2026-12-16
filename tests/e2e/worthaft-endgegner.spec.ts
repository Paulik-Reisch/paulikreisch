import { expect, test } from '@playwright/test';

const route = '/experiment/worthaft-endgegner';
const gamesHeaders = { 'x-forwarded-host': 'games.paulikreisch.de' };

test('Endgegner starts explicitly, preserves guesses and times out after reload', async ({ page }) => {
  // Next's localhost proxy is not the public Games host.
  await page.setExtraHTTPHeaders(gamesHeaders);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install({ time: new Date('2026-12-16T12:00:00Z') });
  const response = await page.goto(route);
  expect(response?.status()).toBe(200);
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
  const games = { headers: gamesHeaders };
  const page = await request.get(route, games);
  expect(page.status()).toBe(200);
  expect(page.headers()['x-robots-tag']).toContain('noindex');
  const sitemap = await request.get('/sitemap.xml', games);
  expect(await sitemap.text()).not.toContain('worthaft-endgegner');
  const apex = await request.get(route, { headers: { 'x-forwarded-host': 'paulikreisch.de' } });
  expect(apex.status()).toBe(404);
});

test('only six rows fit, the seventh follows the guesses and fresh hits ignite', async ({ page }) => {
  await page.setExtraHTTPHeaders(gamesHeaders);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.install({ time: new Date('2026-12-16T12:00:00Z') });
  expect((await page.goto(route))?.status()).toBe(200);
  await page.getByRole('button', { name: 'Runde starten' }).click();
  const board = page.getByRole('region', { name: /Spielfeld/ });
  const countVisibleRows = () => board.evaluate(view => {
    const box = view.getBoundingClientRect();
    return [...view.querySelectorAll('[data-row]')].filter(row => {
      const area = row.getBoundingClientRect();
      return area.top >= box.top - 1 && area.bottom <= box.bottom + 1;
    }).length;
  });
  expect(await countVisibleRows()).toBe(6);
  await board.evaluate(el => { el.scrollTop = el.scrollHeight; });
  expect(await countVisibleRows()).toBe(6);
  await expect(page.getByRole('group', { name: 'Versuch 12', exact: true })).toBeInViewport();
  await board.evaluate(el => { el.scrollTop = 0; });

  await page.keyboard.type('AXIOM');
  await page.keyboard.press('Enter');
  const first = board.locator('[data-row="0"]');
  await expect(first.locator('[data-ignite=true][data-mark=correct]')).toHaveCount(1);
  await expect(first.locator('[data-ignite=true]:not([data-mark=correct])')).toHaveCount(0);
  await page.reload();
  await expect(first.locator('[data-mark=correct]')).toHaveCount(1);
  await expect(first.locator('[data-ignite=true]')).toHaveCount(0);

  for (const word of ['EDIKT', 'FINTE', 'BARKE', 'KALIF', 'KIMME']) {
    await page.keyboard.type(word);
    await page.keyboard.press('Enter');
  }
  await expect.poll(() => board.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await expect(board.locator('[data-row="6"]')).toBeInViewport({ ratio: 0.9 });
});
