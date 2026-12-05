import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { getDailyBitsKey, getDailyBitsPuzzle } from '../../src/lib/bits-daily';
import { generatePuzzle } from '../../src/lib/bits-engine';
import { BITS_COOKIE, parseBitsState, serializeBitsState, type SavedBits } from '../../src/lib/bits-storage';

const DAY = '2026-12-05';
const DATE = `${DAY}T14:00:00Z`;

test('Game Labs links to Bits and client navigation restores the site providers', async ({ page }) => {
  const errors: string[] = [];
  // This test intentionally blocks the existing site's anonymous auth network calls.
  page.on('pageerror', error => { if (error.message !== 'Firebase: Error (auth/network-request-failed).') errors.push(error.message); });
  await page.route(/identitytoolkit|firestore.googleapis.com|securetoken/, route => route.abort());
  await page.addInitScript(() => localStorage.setItem('hallowelt_cookie_consent', '{}'));
  await page.goto('/games');
  await page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Bits', exact: true }) }).getByRole('link').click();
  await expect(page.getByRole('group', { name: '6 mal 6 Spielfeld' })).toBeVisible();
  await expect(page.getByText('Alles in Balance.', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Game Labs', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Paulik und Reisch Startseite' })).toHaveAttribute('href', 'https://paulikreisch.de');
  await expect(page.getByRole('banner').getByRole('heading', { name: 'Bits', exact: true })).toBeVisible();
  await expect(page.getByRole('contentinfo').getByRole('heading', { name: 'Newsletter' })).toBeVisible();
  await page.getByRole('link', { name: 'Alle Spiele', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(errors).toEqual([]);
});

test('cycles bits, protects clues, supports keyboard/undo and resumes locally without accounts', async ({ page, context }) => {
  await page.clock.setFixedTime(new Date(DATE));
  const external: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (/identitytoolkit|firestore.googleapis.com|securetoken|\/api\//.test(request.url())) external.push(request.url()); });
  await page.goto('/game-labs/bits');
  const board = page.getByRole('group', { name: '6 mal 6 Spielfeld' });
  await expect(board).toBeVisible();
  const clue = board.getByRole('button', { name: /Vorgabe/ }).first();
  const clueName = await clue.getAttribute('aria-label');
  await clue.press('0');
  await expect(clue).toHaveAttribute('aria-label', clueName!);
  const cell = board.getByRole('button', { name: /leer/ }).first();
  const coordinates = (await cell.getAttribute('aria-label'))!.split(':')[0];
  const target = board.getByRole('button', { name: new RegExp(`^${coordinates}:`) });
  await target.click();
  await expect(target).toHaveAttribute('aria-label', `${coordinates}: 0`);
  await target.click();
  await expect(target).toHaveAttribute('aria-label', `${coordinates}: 1`);
  await target.click();
  await expect(target).toHaveAttribute('aria-label', `${coordinates}: leer`);
  await target.press('1');
  await page.getByRole('button', { name: 'Zurück', exact: true }).click();
  await expect(target).toHaveAttribute('aria-label', `${coordinates}: leer`);
  await target.press('0');
  await expect.poll(() => page.evaluate(key => !!localStorage.getItem(key), getDailyBitsKey(DAY))).toBe(true);
  await page.reload();
  await expect(target).toHaveAttribute('aria-label', `${coordinates}: 0`);
  await target.focus();
  await target.press('ArrowRight');
  await expect(target).not.toBeFocused();
  expect(await page.evaluate(() => ({ local: Object.keys(localStorage), session: sessionStorage.length }))).toEqual({ local: [getDailyBitsKey(DAY)], session: 0 });
  expect((await context.cookies()).some(cookie => cookie.name === BITS_COOKIE)).toBe(false);
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});

for (const width of [320, 375, 414, 768, 1440]) {
  test(`daily Bits fits at ${width}px and exposes accessible controls`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/game-labs/bits');
    const board = page.getByRole('group', { name: '6 mal 6 Spielfeld' });
    await expect(board.getByRole('button')).toHaveCount(36);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width === 375) {
      const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      expect(accessibility.violations).toEqual([]);
    }
    await page.screenshot({ path: `test-results/bits-${width}.png`, fullPage: true });
  });
}

test('two guest profiles see one board; solving closes it across tabs and reloads', async ({ page, browser, context }) => {
  await page.clock.setFixedTime(new Date(DATE));
  const otherContext = await browser.newContext({ timezoneId: 'America/New_York' });
  try {
    const otherGuest = await otherContext.newPage();
    await otherGuest.clock.setFixedTime(new Date(DATE));
    await otherGuest.goto('/game-labs/bits');
    await page.goto('/game-labs/bits');
    const board = page.getByRole('group', { name: '6 mal 6 Spielfeld' }).getByRole('button');
    const otherBoard = otherGuest.getByRole('group', { name: '6 mal 6 Spielfeld' }).getByRole('button');
    await expect(board).toHaveCount(36);
    await expect(otherBoard).toHaveCount(36);
    const labels = () => board.evaluateAll(cells => cells.map(cell => cell.getAttribute('aria-label')));
    expect(await otherBoard.evaluateAll(cells => cells.map(cell => cell.getAttribute('aria-label')))).toEqual(await labels());

    const sameBrowser = await context.newPage();
    await sameBrowser.clock.setFixedTime(new Date(DATE));
    await sameBrowser.goto('/game-labs/bits');
    await expect(sameBrowser.getByRole('group', { name: '6 mal 6 Spielfeld' })).toBeVisible();

    await page.getByRole('button', { name: 'Hinweis', exact: true }).click();
    await page.getByRole('button', { name: 'Einstellungen öffnen' }).click();
    const settings = page.getByRole('dialog', { name: 'Bits-Einstellungen' });
    await expect(settings.getByText(/Hinweise: 1$/)).toBeVisible();
    await expect(settings.getByRole('button', { name: /4 × 4|8 × 8|Neues Rätsel|Zurücksetzen/ })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Einstellungen öffnen' })).toBeFocused();
    const puzzle = getDailyBitsPuzzle(DAY);
    for (let index = 0; index < puzzle.givens.length; index++) {
      if (puzzle.givens[index] === -1) await board.nth(index).press(String(puzzle.solution[index]));
    }

    await expect(page.getByText('Gelöst!', { exact: true })).toBeVisible();
    await expect(sameBrowser.getByText('Gelöst!', { exact: true })).toBeVisible();
    await expect(otherGuest.getByText('Gelöst!', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Noch eine Runde' })).toHaveCount(0);
    await page.reload();
    await expect(page.getByText('Gelöst!', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Zurück', exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Hinweis', exact: true })).toBeDisabled();
    const finalLabels = await labels();
    await board.nth(puzzle.givens.indexOf(-1)).press('Delete');
    expect(await labels()).toEqual(finalLabels);
  } finally { await otherContext.close(); }
});

test('an open tab rolls over at Berlin midnight without replacing the old progress', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T22:59:59Z'));
  await page.goto('/game-labs/bits');
  const board = page.getByRole('group', { name: '6 mal 6 Spielfeld' }).getByRole('button');
  await expect(board).toHaveCount(36);
  await page.getByRole('button', { name: 'Hinweis', exact: true }).click();
  const readPrevious = async () => parseBitsState(await page.evaluate(key => localStorage.getItem(key) ?? '', getDailyBitsKey(DAY)));
  const saved = await readPrevious();
  expect(saved?.hints).toBe(1);

  await page.clock.setFixedTime(new Date('2026-12-05T23:00:00Z'));
  const tomorrow = getDailyBitsPuzzle('2026-12-06');
  const tomorrowLabels = tomorrow.givens.map((bit, index) =>
    `Zeile ${Math.floor(index / 6) + 1}, Spalte ${index % 6 + 1}: ${bit === -1 ? 'leer' : `${bit}, Vorgabe`}`);
  await expect.poll(() => board.evaluateAll(cells => cells.map(cell => cell.getAttribute('aria-label')))).toEqual(tomorrowLabels);
  await expect(page.getByRole('button', { name: 'Zurück', exact: true })).toBeDisabled();
  const retained = await readPrevious();
  expect(retained?.board).toEqual(saved?.board);
  expect(retained?.history).toEqual(saved?.history);
  expect(retained?.hints).toBe(1);
});

test('a legacy free round remains untouched and failed local writes still allow playing', async ({ page, context }) => {
  const puzzle = generatePuzzle(4, 'e2e-legacy');
  const state: SavedBits = { version: 1, puzzle, board: [...puzzle.givens], elapsed: 999, hints: 8, history: [], completed: false };
  const legacy = serializeBitsState(state);
  await context.addCookies([{ name: BITS_COOKIE, value: legacy, domain: '127.0.0.1', path: '/game-labs/bits' }]);
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => { throw new DOMException('Storage blocked', 'QuotaExceededError'); };
  });
  await page.goto('/game-labs/bits');
  await expect(page.getByRole('group', { name: '6 mal 6 Spielfeld' })).toBeVisible();
  expect((await context.cookies()).find(cookie => cookie.name === BITS_COOKIE)?.value).toBe(legacy);
  await page.getByRole('button', { name: 'Hinweis', exact: true }).click();
  await expect(page.getByText(/Speichern ist in diesem Browser nicht möglich/)).toBeVisible();
  await page.getByRole('button', { name: 'Einstellungen öffnen' }).click();
  await expect(page.getByText(/Hinweise: 1$/)).toBeVisible();
});

test('rule check marks conflicting entries and a reload preserves timer and undo', async ({ page }) => {
  const puzzle = getDailyBitsPuzzle(DAY);
  const state: SavedBits = { version: 1, puzzle, board: [...puzzle.givens], elapsed: 125, hints: 0, history: [], completed: false };
  await page.clock.setFixedTime(new Date(DATE));
  await page.addInitScript(({ key, value }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, { key: getDailyBitsKey(DAY), value: serializeBitsState(state) });
  await page.goto('/game-labs/bits');
  await page.getByRole('button', { name: 'Einstellungen öffnen' }).click();
  await expect(page.getByText(/^Spielzeit: 02:/)).toBeVisible();
  await page.keyboard.press('Escape');
  const board = page.getByRole('group', { name: '6 mal 6 Spielfeld' });
  for (let index = 0; index < puzzle.givens.length; index++) {
    if (puzzle.givens[index] === -1) await board.getByRole('button').nth(index).press('0');
  }
  await page.getByRole('button', { name: 'Prüfen', exact: true }).click();
  await expect(board.locator('[data-invalid="true"]').first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Zurück', exact: true })).toBeEnabled();
});

test('rules open in a popup, close with Escape and retain keyboard focus', async ({ page }) => {
  await page.goto('/game-labs/bits');
  const help = page.getByRole('button', { name: 'Einstellungen öffnen' });
  await expect(page.getByText('Halbe, halbe.', { exact: true })).toHaveCount(0);
  await help.click();
  const popup = page.getByRole('dialog', { name: 'Bits-Einstellungen' });
  await expect(popup).toBeVisible();
  await popup.getByText('So geht’s', { exact: true }).click();
  await expect(popup.getByText('Halbe, halbe.', { exact: true })).toBeVisible();
  const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(accessibility.violations).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(popup).toHaveCount(0);
  await expect(help).toBeFocused();
  await expect(page.getByRole('button', { name: 'Spielstand löschen', exact: true })).toHaveCount(0);
  await expect(page.getByText(/Ein Takuzu-Spiel von/)).toHaveCount(0);
});
