import { expect, test, type Page } from '@playwright/test';

// Simulate the App Hosting gateway while keeping browser requests on local Next.
async function useLocalGamesOrigin(page: Page, baseURL: string) {
  const url = new URL(baseURL);
  // Match Next's default dev rewrite authority to keep the forwarded host.
  url.hostname = 'localhost';
  const localOrigin = url.origin;
  await page.setExtraHTTPHeaders({ 'x-forwarded-host': 'games.paulikreisch.de' });
  await page.route('**/*', route =>
    new URL(route.request().url()).origin === localOrigin ? route.continue() : route.abort());
  return localOrigin;
}

for (const width of [320, 375, 414, 768, 1440]) {
  test(`Games mobile navigation behaves at ${width}px`, async ({ page, baseURL }) => {
    const origin = await useLocalGamesOrigin(page, baseURL!);
    await page.setViewportSize({ width, height: 735 });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const nav = page.getByRole('navigation', { name: 'Games-Navigation' });
    if (width >= 768) {
      await expect(nav).toBeHidden();
      return;
    }
    await expect(nav).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Startseite' })).toHaveAttribute('aria-current', 'page');
    await nav.getByRole('link', { name: 'Konto' }).click();
    await expect(page).toHaveURL(origin + '/konto');
    await expect(page.getByRole('heading', { name: 'Du spielst als Gast' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Konto' })).toHaveAttribute('aria-current', 'page');
    await nav.getByRole('link', { name: 'Stats' }).click();
    await expect(page).toHaveURL(origin + '/stats');
    await expect(nav.getByRole('link', { name: 'Stats' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { name: 'Sudoku' })).toBeVisible();
    await expect(page.getByText('Hier ist noch kein begonnenes Sudoku gespeichert.')).toBeVisible();
    await nav.getByRole('link', { name: 'Startseite' }).click();
    await expect(page).toHaveURL(origin + '/');
  });
}

test('The local stats page shows real history without writing browser storage', async ({ page, baseURL }) => {
  const origin = await useLocalGamesOrigin(page, baseURL!);
  const saved = '[{"date":"2026-01-01","outcome":"won","guesses":2,"rowTimes":[1000,1000]}]';
  await page.addInitScript(record => localStorage.setItem('worthaft-history-v1', record), saved);
  await page.goto(origin + '/stats', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('button', { name: /Gewinnrate/ })).toContainText('100 %');
  await expect(page.getByText('Hier ist noch kein begonnenes Sudoku gespeichert.')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('worthaft-history-v1'))).toEqual(saved);
});

test('An open Stats tab rolls the current streak over at Berlin midnight without losing history', async ({ page, baseURL }) => {
  const origin = await useLocalGamesOrigin(page, baseURL!);
  await page.clock.install({ time: new Date('2026-01-02T22:59:30.000Z') });
  const won = '[{"date":"2026-01-01","outcome":"won","guesses":2,"rowTimes":[1000,1000]}]';
  await page.addInitScript(saved => localStorage.setItem('worthaft-history-v1', saved), won);
  await page.goto(origin + '/stats', { waitUntil: 'domcontentloaded' });
  const streak = page.getByRole('button', { name: /Streak/ });
  await expect(streak.getByText('Tag', { exact: true }).locator('..')).toHaveText(/^1\s*Tag$/);
  await page.clock.fastForward(31_000);
  await expect(streak.getByText('Tage', { exact: true }).locator('..')).toHaveText(/^0\s*Tage$/);
  await expect(page.getByRole('button', { name: /Gewinnrate/ })).toContainText('100 %');
  expect(await page.evaluate(() => localStorage.getItem('worthaft-history-v1'))).toEqual(won);
});

test('The mobile dock stays below Sudoku dialogs and the playing surface remains scrollable', async ({ page, baseURL }) => {
  const origin = await useLocalGamesOrigin(page, baseURL!);
  await page.setViewportSize({ width: 375, height: 690 });
  await page.goto(origin + '/sudoku', { waitUntil: 'domcontentloaded' });
  const nav = page.getByRole('navigation', { name: 'Games-Navigation' });
  await expect(nav).toBeVisible();
  const button = page.getByRole('button', { name: 'Einstellungen öffnen' });
  await button.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const bounds = await dialog.boundingBox();
  expect(bounds).not.toBeNull();
  expect(await dialog.evaluate(el => Number(window.getComputedStyle(el).zIndex))).toBeGreaterThan(30);
  await page.keyboard.press('Escape');
  await expect(button).toBeFocused();
  await expect(nav).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const box = await nav.boundingBox();
  const footer = await page.getByRole('contentinfo').boundingBox();
  expect(footer!.y + footer!.height).toBeLessThan(box!.y);
});

test('The Paulik & Reisch apex does not get the mobile Games dock', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 735 });
  await page.goto('/sudoku');
  await expect(page.getByRole('navigation', { name: 'Games-Navigation' })).toHaveCount(0);
});
