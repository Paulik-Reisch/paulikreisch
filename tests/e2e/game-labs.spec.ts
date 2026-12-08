import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

for (const width of [320, 390, 1440]) {
  test(`Games cards and Sudoku render at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => localStorage.setItem('hallowelt_cookie_consent', '{}'));
    await page.route(/identitytoolkit|firestore.googleapis.com|securetoken/, route => route.abort());
    await page.goto('/games');
    for (const [title, href] of [['Wikiland', '/wikiland'], ['Bits', '/game-labs/bits'], ['Worthaft', '/worthaft'], ['Sudoku', '/sudoku']]) {
      const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
      await expect(card.getByRole('link')).toHaveAttribute('href', href);
    }
    const daily = page.getByRole('region', { name: 'Spiele', exact: true });
    await expect(daily.getByRole('article')).toHaveCount(4);
    await expect(page.getByRole('heading', { name: /Tägliche Rätsel|Freies Spiel/ })).toHaveCount(0);
    const hero = page.getByRole('region', { name: /Zeit für eine Denkpause/ });
    const heroBox = await hero.boundingBox();
    expect(heroBox?.x).toBe(0);
    expect(heroBox?.width).toBe(width);
    await page.getByRole('button', { name: 'Menü öffnen' }).click();
    const navigation = page.getByRole('dialog', { name: 'Navigation' }).getByRole('navigation', { name: 'Hauptnavigation' });
    await expect(navigation.getByRole('link', { name: 'Startseite' })).toHaveAttribute('href', 'https://paulikreisch.de/');
    await expect(navigation.getByRole('link', { name: 'Über Paulik & Reisch' })).toHaveAttribute('href', 'https://paulikreisch.de/ueber/autoren');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('contentinfo').getByRole('heading', { name: 'Kontakt' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width === 390) {
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      expect(results.violations).toEqual([]);
    }
    await page.screenshot({ path: `test-results/game-labs-${width}.png`, fullPage: true });
  });
}

test('the previous catalog names redirect without leaving the same host', async ({ page }) => {
  for (const route of ['/game-labs', '/gamelabs']) {
    await page.goto(`${route}?test=bookmark`);
    await expect(page).toHaveURL(/\/games\?test=bookmark$/);
  }
});

test('Wikiland logo loads and its shimmer respects reduced motion', async ({ page }) => {
  await page.goto('/game-labs/wikiland');
  const logo = page.locator('header img[src*="wikipedia-logo"]');
  await expect(logo).toBeVisible();
  await expect.poll(() => logo.evaluate(image => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0)).toBe(true);
  expect(await logo.evaluate(image => getComputedStyle(image.parentElement!, '::after').animationName)).not.toBe('none');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await logo.evaluate(image => getComputedStyle(image.parentElement!, '::after').animationName)).toBe('none');
});

test('retired game routes return 404 and are absent from the catalog', async ({ page, request }) => {
  for (const route of ['/game-labs/hangman', '/game-labs/worthaft-classic']) {
    const response = await request.get(route);
    expect(response.status()).toBe(404);
  }
  await page.addInitScript(() => localStorage.setItem('hallowelt_cookie_consent', '{}'));
  await page.goto('/games');
  await expect(page.getByRole('article')).toHaveCount(4);
  await expect(page.getByRole('heading', { name: 'Hangman', exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Worthaft Classic', exact: true })).toHaveCount(0);
});
