import { test, expect } from '@playwright/test';

const seedSettings = (settings: Record<string, unknown>) => {
  // Runs in the page context before app scripts.
  (globalThis as { localStorage: Storage }).localStorage.setItem('hallowelt_cookie_consent', JSON.stringify({ necessary: true, analytics: false, marketing: false }));
  (globalThis as { localStorage: Storage }).localStorage.setItem('worthaft-settings', JSON.stringify(settings));
};

test('desktop can hide the on-screen keyboard; the hot tip flame follows the active row', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(seedSettings, { hideKeyboard: true, animationsEnabled: false });
  await page.goto('/worthaft');

  // Keine Bildschirmtastatur, Eingabe laeuft ueber die echte Tastatur.
  await expect(page.getByTestId('worthaft-keyboard')).toHaveCount(0);
  const grid = page.getByTestId('worthaft-grid');
  await page.keyboard.type('s');
  await expect(grid.locator('div').filter({ hasText: /^S$/ }).first()).toBeVisible();

  // Flamme schwebt rechts neben der ersten (aktiven) Zeile.
  const tip = page.getByTestId('worthaft-hidden-keyboard-tip');
  await expect(tip).toBeVisible();
  const flame = page.getByRole('button', { name: 'Heißer Tipp – einen Buchstaben verraten' });
  await expect(flame).toBeVisible();
  const firstRowBox = await grid.locator('> div').first().boundingBox();
  const tipBox = await tip.boundingBox();
  expect(Math.abs((tipBox!.y + tipBox!.height / 2) - (firstRowBox!.y + firstRowBox!.height / 2))).toBeLessThan(8);
  expect(tipBox!.x).toBeGreaterThan(firstRowBox!.x + firstRowBox!.width);

  // Nach der Nutzung zeigt ein Kästchen den Buchstaben an derselben Stelle.
  await flame.click();
  await page.getByRole('button', { name: 'Tipp verwenden' }).click();
  await expect(flame).toHaveCount(0);
  const chip = tip.locator('.worthaft-tip-key');
  await expect(chip).toHaveText(/^[A-ZÄÖÜẞ]$/u);

  // Nach einem abgeschickten Versuch wandert das Kästchen zur neuen aktiven Zeile.
  await page.keyboard.type('tern');
  await page.keyboard.press('Enter');
  const skip = page.getByRole('button', { name: 'Überspringen', exact: true });
  if (await skip.isVisible().catch(() => false)) await skip.click();
  const secondRowBox = await grid.locator('> div').nth(1).boundingBox();
  const movedTipBox = await tip.boundingBox();
  expect(Math.abs((movedTipBox!.y + movedTipBox!.height / 2) - (secondRowBox!.y + secondRowBox!.height / 2))).toBeLessThan(8);

  await page.reload();
  await expect(page.getByTestId('worthaft-keyboard')).toHaveCount(0);
  await expect(tip.locator('.worthaft-tip-key')).toHaveText(/^[A-ZÄÖÜẞ]$/u);
});

test('mobile keeps the on-screen keyboard even with the desktop setting saved', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.addInitScript(seedSettings, { hideKeyboard: true });
  await page.goto('/worthaft');
  await expect(page.getByTestId('worthaft-keyboard')).toBeVisible();
  await expect(page.getByTestId('worthaft-hidden-keyboard-tip')).toHaveCount(0);
});

test('the hide-keyboard setting appears in the desktop settings dialog and applies immediately', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(seedSettings, {});
  await page.goto('/worthaft');
  await expect(page.getByTestId('worthaft-keyboard')).toBeVisible();

  await page.getByRole('button', { name: 'Einstellungen öffnen' }).click();
  const dialog = page.getByRole('dialog', { name: 'Einstellungen' });
  await dialog.getByRole('tab', { name: 'Spiel' }).click();
  const checkbox = dialog.getByRole('checkbox', { name: 'Bildschirmtastatur ausblenden' });
  await expect(checkbox).toBeVisible();
  await checkbox.click();
  await page.keyboard.press('Escape');

  await expect(page.getByTestId('worthaft-keyboard')).toHaveCount(0);
  await expect(page.getByTestId('worthaft-hidden-keyboard-tip')).toBeVisible();
});
