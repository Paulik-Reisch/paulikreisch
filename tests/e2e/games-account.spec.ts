import { test, expect } from '@playwright/test';

test('unconfigured Games account is not indexed and does not sign in or transfer saves', async ({ page }) => {
  test.skip(process.env.NEXT_PUBLIC_GAMES_FIREBASE_ENABLED === '1', 'Run on the unconfigured preview, with no credential provider.');
  const network: string[] = [];
  await page.route(/(identitytoolkit|firestore|securetoken).googleapis.com/, route => {
    network.push(route.request().url());
    return route.abort();
  });
  await page.addInitScript(() => {
    window.localStorage.setItem('test-account-fixture', 'stay-local');
  });
  await page.goto('/konto');
  await expect(page.getByRole('heading', { name: /Ein Konto.*Vier Spiele/ })).toBeVisible();
  await expect(page.getByText('Der Konto-Zugang ist auf dieser Umgebung noch deaktiviert.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mit Google anmelden' })).toHaveCount(0);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  expect(await page.evaluate(() => localStorage.getItem('test-account-fixture'))).toBe('stay-local');
  expect(network).toEqual([]);

  for (const width of [320, 375, 414, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await expect(page.getByRole('link', { name: 'Alle Spiele' })).toHaveAttribute('href', '/games');
});
