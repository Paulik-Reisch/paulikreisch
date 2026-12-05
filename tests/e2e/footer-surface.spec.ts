import { expect, test } from '@playwright/test';

for (const host of ['paulikreisch.de', 'games.paulikreisch.de']) {
  test(`The shared footer has one background in both themes on ${host}`, async ({ page, baseURL }) => {
    const preview = new URL(baseURL!);
    // Keep Next's internal rewrite on the original dev authority.
    preview.hostname = 'localhost';
    await page.setExtraHTTPHeaders({ 'x-forwarded-host': host });
    await page.route('**/*', route =>
      new URL(route.request().url()).origin === preview.origin && route.request().resourceType() !== 'image'
        ? route.continue() : route.abort());
    await page.addInitScript(() => localStorage.setItem('hallowelt_cookie_consent', '{}'));
    await page.setViewportSize({ width: 375, height: 900 });
    await page.goto(preview.origin, { waitUntil: 'domcontentloaded' });
    const main = page.getByRole('contentinfo');
    const bar = page.getByTestId('footer-legal-bar');
    const readColor = () => main.evaluate(el => getComputedStyle(el).backgroundColor);
    await expect(bar).toContainText('Paulik & Reisch. Alle Rechte vorbehalten.');
    await expect(main).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(bar).toHaveCSS('background-color', await readColor());
    await page.setViewportSize({ width: 1440, height: 900 });
    const toggle = bar.getByRole('switch', { name: 'Dunkelmodus' });
    await toggle.click();
    await expect(page.locator('html')).toHaveClass(/\bdark\b/);
    const dark = await readColor();
    expect(dark).not.toBe('rgb(255, 255, 255)');
    await expect(bar).toHaveCSS('background-color', dark);
  });
}
