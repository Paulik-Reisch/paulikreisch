import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

for (const width of [320, 375, 414, 768, 1440]) {
  test(`Worthaft previews, restores and exports a browser-local backup at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.route(/identitytoolkit|firestore.googleapis.com|securetoken/, route => route.abort());
    await page.addInitScript(() => {
      localStorage.setItem('hallowelt_cookie_consent', JSON.stringify({ necessary: true, analytics: false, marketing: false }));
      localStorage.setItem('unrelated-backup-test', 'must not be exported');
    });
    const date = '2024-01-03';
    const uploaded = {
      format: 'worthaft-backup', version: 1, board: null,
      history: [{ date, outcome: 'won', guesses: 2, rowTimes: [13000, 25000] }],
      stats: { games: 1, wins: 1, streak: 0, maxStreak: 1 },
      settings: { palette: 'classic', keyWidth: 4, keyHeight: 2, keySize: 2, keyRadius: 1,
        tileWidth: 1, tileHeight: 1, tileRadius: 1, hotTipEnabled: true,
        musicEnabled: false, animationsEnabled: false, repeatConfirmedLetters: false },
    };
    await page.goto('/worthaft');
    const open = async () => {
      await page.getByRole('button', { name: 'Einstellungen öffnen' }).click();
      const dialog = page.getByRole('dialog', { name: 'Einstellungen' });
      await dialog.getByRole('tab', { name: 'Spiel', exact: true }).click();
      return dialog.getByRole('region', { name: 'Spielstand sichern' });
    };
    const storageHistory = () => page.evaluate(() => localStorage.getItem('worthaft-history-v1'));
    const controls = await open();
    const file = controls.locator('input[type=file]');
    await file.setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{') });
    await expect(controls.getByRole('status')).toContainText('keine gültige Worthaft-Sicherung');
    const data = { name: 'worthaft.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(uploaded)) };
    await file.setInputFiles(data);
    await expect(controls.getByRole('heading', { name: 'Import-Vorschau' })).toBeVisible();
    await expect(controls.getByText('Ein neues datiertes Spiel.', { exact: false })).toBeVisible();
    expect(await storageHistory()).toBe(null);
    const dialog = page.getByRole('dialog', { name: 'Einstellungen' });
    expect(await dialog.evaluate(el => el.scrollWidth)).toBeLessThanOrEqual((await dialog.boundingBox())!.width);
    await controls.getByRole('button', { name: 'Abbrechen' }).click();
    expect(await storageHistory()).toBe(null);
    await file.setInputFiles(data);
    await controls.getByRole('checkbox', { name: /Einstellungen aus der Datei/ }).check();
    await Promise.all([
      page.waitForEvent('load'),
      controls.getByRole('button', { name: 'Import bestätigen' }).click(),
    ]);
    await expect.poll(storageHistory).toBe(JSON.stringify(uploaded.history));
    expect(await page.evaluate(() => JSON.parse(localStorage['worthaft-settings']).palette)).toBe('classic');
    const after = await open();
    const downloadPromise = page.waitForEvent('download');
    await after.getByRole('button', { name: 'Exportieren' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^worthaft-spielstand-\d{4}-\d{2}-\d{2}\.json$/);
    const raw = await readFile((await download.path())!, 'utf8');
    expect(JSON.parse(raw)).toMatchObject({ format: 'worthaft-backup', version: 1, history: uploaded.history, settings: uploaded.settings });
    expect(raw).not.toContain('unrelated-backup-test');
    expect(await page.evaluate(() => localStorage['unrelated-backup-test'])).toBe('must not be exported');
    await after.locator('input[type=file]').setInputFiles({
      name: download.suggestedFilename(), mimeType: 'application/json', buffer: Buffer.from(raw),
    });
    await expect(after.getByText('0 neue datierte Spiele.', { exact: false })).toBeVisible();
    await expect(after.getByRole('button', { name: 'Import bestätigen' })).toBeDisabled();
  });
}
