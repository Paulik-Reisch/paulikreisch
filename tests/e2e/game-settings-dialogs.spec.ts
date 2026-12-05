import { expect, test } from '@playwright/test';

const layouts = [
  { width: 320, height: 640 },
  { width: 375, height: 667 },
  { width: 414, height: 844 },
  { width: 768, height: 800 },
  { width: 1440, height: 900 },
];

for (const [name, path] of [
  ['Sudoku', '/sudoku'],
  ['Bits', '/game-labs/bits'],
  ['Wikiland', '/wikiland'],
] as const) {
  test(`${name} settings float above the bottom edge only on mobile`, async ({ page }) => {
    await page.route('https://**', route => route.abort());
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => localStorage.setItem('hallowelt_cookie_consent', '{}'));
    await page.goto(path);
    const settings = page.getByRole('button', { name: 'Einstellungen öffnen' });
    const dialog = page.getByRole('dialog', { name: `${name}-Einstellungen` });

    for (const viewport of layouts) {
      await page.setViewportSize(viewport);
      await settings.focus();
      await page.keyboard.press('Enter');
      await expect(dialog).toBeVisible();
      const bounds = (await dialog.boundingBox())!;
      expect(Math.abs(bounds.x + bounds.width / 2 - viewport.width / 2)).toBeLessThan(2);

      if (viewport.width < 640) {
        expect(bounds.x).toBeGreaterThanOrEqual(11);
        expect(viewport.width - bounds.x - bounds.width).toBeGreaterThanOrEqual(11);
        const bottomGap = viewport.height - bounds.y - bounds.height;
        expect(bottomGap).toBeGreaterThanOrEqual(11);
        expect(bottomGap).toBeLessThanOrEqual(17);
        expect(bounds.y).toBeGreaterThanOrEqual(11);
      } else {
        // The existing desktop dialog keeps its entry animation.
        await expect.poll(async () => {
          const centered = (await dialog.boundingBox())!;
          return Math.abs(centered.y + centered.height / 2 - viewport.height / 2);
        }).toBeLessThan(2);
      }

      await page.keyboard.press('Tab');
      await expect(dialog.locator(':focus')).toHaveCount(1);
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(settings).toBeFocused();
    }
  });
}

test('expanded settings can scroll inside a short mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 400 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('hallowelt_cookie_consent', '{}'));
  await page.goto('/game-labs/bits');
  const settings = page.getByRole('button', { name: 'Einstellungen öffnen' });
  await settings.click();
  const dialog = page.getByRole('dialog', { name: 'Bits-Einstellungen' });
  await dialog.getByText('So geht’s', { exact: true }).click();
  await expect.poll(() => dialog.evaluate(element => element.scrollHeight - element.clientHeight)).toBeGreaterThan(0);
  await dialog.getByText('Mit Tastatur:', { exact: false }).scrollIntoViewIfNeeded();
  await expect(dialog.getByText('Mit Tastatur:', { exact: false })).toBeInViewport();
  expect((await dialog.boundingBox())!.y).toBeGreaterThanOrEqual(11);
  await page.keyboard.press('Escape');
  await expect(settings).toBeFocused();
});
