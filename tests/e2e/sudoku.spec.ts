import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { getScheduledSudoku } from '../../src/lib/daily-sudoku';
import { encodeSudoku, startSudoku, sudokuStorageKey } from '../../src/lib/sudoku-play-state';

const today = '2026-12-06'; // First Hyper day, pinned independently of CI's clock.
const pinnedClues = getScheduledSudoku(today).givens.filter(Boolean).map(String);

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(`${today}T12:00:00Z`));
  await page.addInitScript(() => {
    localStorage.setItem('hallowelt_cookie_consent', JSON.stringify({ necessary: true, analytics: false, marketing: false }));
  });
});

for (const width of [320, 375, 414, 768, 1440]) {
  test(`daily Sudoku fits ${width}px, accepts touch and is deterministic after reload`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/sudoku');
    const board = page.getByRole('grid', { name: /Sudoku-Spielfeld Hyper/ });
    await expect(board).toBeVisible();
    await expect(board.getByRole('gridcell')).toHaveCount(81);
    // The browser clock is pinned, but SSR may show a different Hyper
    // puzzle until the client switches to the pinned day on hydration.
    expect(pinnedClues.length).toBeGreaterThan(20);
    const fixed = board.locator('[data-fixed]');
    await expect(fixed).toHaveText(pinnedClues);
    const selected = board.locator('[aria-selected="true"]');
    await expect(selected).toHaveAttribute('aria-readonly', 'false');
    if (width === 1440) {
      await page.screenshot({ path: testInfo.outputPath('daily-sudoku-desktop.png'), fullPage: true, animations: 'disabled', style: 'nextjs-portal { visibility: hidden !important; }' });
    }
    await page.getByRole('button', { name: 'Zahl 7 eingeben', exact: true }).click();
    await expect(selected).toContainText('7');
    await page.reload();
    await expect(selected).toContainText('7');
    await expect(fixed).toHaveText(pinnedClues);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://games.paulikreisch.de/sudoku');

  });
}

test('keyboard, notes, undo and checks keep the only daily board after reload', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto('/sudoku');
  const board = page.getByRole('grid', { name: /Sudoku-Spielfeld Hyper/ });
  const selected = board.locator('[aria-selected="true"]');
  // A server-rendered Hyper board can match the grid role before hydration
  // swaps it for the day pinned by the browser's test clock.
  await expect(board.locator('[data-fixed]')).toHaveText(pinnedClues);
  await selected.focus();
  await page.keyboard.press('N');
  await page.keyboard.press('2');
  await page.keyboard.press('7');
  await expect(selected).toHaveAccessibleName(/Notizen 2, 7/);
  await page.keyboard.press('Control+z');
  await expect(selected).toHaveAccessibleName(/Notizen 2(?:, Hyper-Fenster|$)/);
  await page.keyboard.press('N');
  const puzzle = getScheduledSudoku(today);
  const blankIndex = puzzle.givens.findIndex(cell => cell === 0);
  const wrong = puzzle.solution[blankIndex] === 9 ? 1 : puzzle.solution[blankIndex] + 1;
  await page.keyboard.press(String(wrong));
  await page.getByRole('button', { name: 'Prüfen' }).click();
  await expect(page.getByText('Ein Feld stimmt noch nicht.')).toBeVisible();
  await expect(selected).toHaveAccessibleName(/Zahl stimmt nicht/);
  await selected.focus();
  await page.keyboard.press('Home');
  await expect(board.getByRole('gridcell').nth(Math.floor(blankIndex / 9) * 9)).toBeFocused();
  await page.getByRole('button', { name: 'Einstellungen öffnen' }).click();
  const dialog = page.getByRole('dialog', { name: 'Sudoku-Einstellungen' });
  await expect(dialog.getByRole('heading', { name: 'Hyper' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Diagonal|Anti-Springer|Leicht|Mittel|Schwer/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Einstellungen öffnen' })).toBeFocused();
  await page.reload();
  await expect(board.getByRole('gridcell').nth(blankIndex)).toHaveText(String(wrong));
});

test('finishing a daily Sudoku freezes the timer and restores the solved state after reload', async ({ page }) => {
  const puzzle = getScheduledSudoku(today);
  const blank = puzzle.givens.findIndex(cell => cell === 0);
  const state = { ...startSudoku(puzzle.givens), cells: [...puzzle.solution], seconds: 58, started: true };
  state.cells[blank] = 0;
  await page.addInitScript(({ key, data }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, data);
  }, { key: sudokuStorageKey(puzzle.date, puzzle.mode), data: encodeSudoku(state, puzzle.givens) });
  await page.goto('/sudoku');
  await expect(page.getByRole('button', { name: 'Zahl 7 eingeben', exact: true })).toBeEnabled();
  const selected = page.getByRole('gridcell').nth(blank);
  await selected.focus();
  await page.keyboard.press(String(puzzle.solution[blank]));
  await expect(page.getByRole('heading', { name: 'Gelöst!' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ergebnis teilen' })).toBeEnabled();
  const timer = page.locator('p[aria-label^="Spielzeit"]');
  const value = await timer.innerText();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Gelöst!' })).toBeVisible();
  await expect(timer).toHaveText(value);
  await expect(page.getByRole('button', { name: 'Zahl 7 eingeben', exact: true })).toBeDisabled();
});

test('Sudoku’s main controls pass an accessibility scan on the Hyper board', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto('/sudoku');
  await expect(page.getByRole('grid', { name: /Sudoku-Spielfeld Hyper/ }).locator('[data-hyper]')).toHaveCount(36);
  const results = await new AxeBuilder({ page }).include('main').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(results.violations).toEqual([]);
});

test('the board has no intro, date or progress panel and the full footer and help remain reachable', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/sudoku');
  await expect(page.getByRole('banner').getByRole('heading', { name: 'Sudoku' })).toBeVisible();
  await expect(page.getByRole('contentinfo').getByRole('heading', { name: 'Newsletter' })).toBeVisible();
  await expect(page.getByText('Neun Zahlen.', { exact: false })).toHaveCount(0);
  await expect(page.locator('main time, main progress')).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Rätselmodi' })).toHaveCount(0);
  const gear = page.getByRole('button', { name: 'Einstellungen öffnen' });
  await gear.click();
  const dialog = page.getByRole('dialog', { name: 'Sudoku-Einstellungen' });
  await dialog.getByText('So geht’s', { exact: true }).click();
  await expect(dialog.getByText(/jeder Spalte und jedem 3×3-Block/)).toBeVisible();
  await dialog.getByText('Die Varianten im Überblick', { exact: true }).click();
  await expect(dialog.getByText(/gelb markierten Diagonalen/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(gear).toBeFocused();
});

for (const width of [320, 375, 414, 768, 1440]) {
  test(`Sudoku settings remain usable at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 520 });
    await page.goto('/sudoku');
    await expect(page.getByRole('grid', { name: /Sudoku-Spielfeld Hyper/ })).toBeVisible();
    await page.getByRole('button', { name: 'Einstellungen öffnen' }).click();
    const dialog = page.getByRole('dialog', { name: 'Sudoku-Einstellungen' });
    await dialog.getByText('So geht’s', { exact: true }).click();
    await dialog.getByText('Die Varianten im Überblick', { exact: true }).click();
    const knightHint = dialog.getByText(/Springerabstand/);
    await knightHint.scrollIntoViewIfNeeded();
    await expect(knightHint).toBeInViewport();
    const bounds = await dialog.boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds!.x).toBeGreaterThan(0);
    expect(bounds!.x + bounds!.width).toBeLessThan(width);
    expect(bounds!.y).toBeGreaterThanOrEqual(0);
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(520);
    if (width < 640) expect(520 - (bounds!.y + bounds!.height)).toBeCloseTo(14, 0);
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    if (width === 320 || width === 1440) {
      await page.screenshot({ path: testInfo.outputPath(`sudoku-settings-${width}.png`), animations: 'disabled' });
    }
  });
}

test('legacy mode preferences do not change the daily board across players', async ({ page, browser }) => {
  await page.addInitScript(() => localStorage.setItem('paulik-reisch:sudoku:mode:v1', 'easy'));
  const playerTwo = await browser.newPage();
  await playerTwo.addInitScript(() => localStorage.setItem('paulik-reisch:sudoku:mode:v1', 'hard'));
  await playerTwo.clock.setFixedTime(new Date(`${today}T12:00:00Z`));
  await Promise.all([page.goto('/sudoku'), playerTwo.goto('/sudoku')]);
  const first = page.getByRole('grid', { name: /Sudoku-Spielfeld Hyper/ });
  const second = playerTwo.getByRole('grid', { name: /Sudoku-Spielfeld Hyper/ });
  await expect(first).toBeVisible();
  await expect(second).toBeVisible();
  expect(await first.getByRole('gridcell').allTextContents()).toEqual(await second.getByRole('gridcell').allTextContents());
  await expect(page.getByRole('button', { name: 'Rätsel neu starten' })).toHaveCount(0);
  await playerTwo.close();
});

test('an Anti-Springer day marks eight knight peers of the middle cell', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-10T12:00:00Z'));
  await page.goto('/sudoku');
  const board = page.getByRole('grid', { name: /Sudoku-Spielfeld Anti-Springer/ });
  await board.getByRole('gridcell').nth(40).focus();
  await expect(board.locator('[data-knight-peer]')).toHaveCount(8);
});

test('finishing in one open tab locks the same daily board in another tab', async ({ page, context }) => {
  const puzzle = getScheduledSudoku(today);
  const blank = puzzle.givens.findIndex(cell => cell === 0);
  const state = { ...startSudoku(puzzle.givens), cells: [...puzzle.solution], seconds: 58, started: true };
  state.cells[blank] = 0;
  await page.addInitScript(({ key, data }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, data);
  }, { key: sudokuStorageKey(puzzle.date, puzzle.mode), data: encodeSudoku(state, puzzle.givens) });
  await page.goto('/sudoku');
  const second = await context.newPage();
  await second.clock.setFixedTime(new Date(`${today}T12:00:00Z`));
  await second.goto('/sudoku');
  await expect(second.getByRole('button', { name: 'Zahl 7 eingeben', exact: true })).toBeEnabled();
  await page.getByRole('grid', { name: /Sudoku-Spielfeld Hyper/ }).getByRole('gridcell').nth(blank).focus();
  await page.keyboard.press(String(puzzle.solution[blank]));
  await expect(second.getByRole('heading', { name: 'Gelöst!' })).toBeVisible();
  await expect(second.getByRole('button', { name: 'Zahl 7 eingeben', exact: true })).toBeDisabled();
});

test('an already-open Sudoku adopts an unfinished imported board before further play', async ({ page, context }) => {
  const puzzle = getScheduledSudoku(today);
  const blanks = puzzle.givens.flatMap((digit, index) => digit ? [] : [index]);
  const [first, second] = blanks;
  const key = sudokuStorageKey(puzzle.date, puzzle.mode);
  const input = {
    ...startSudoku(puzzle.givens),
    cells: puzzle.givens.map((given, index) => index === first ? puzzle.solution[first] : given),
    started: true, seconds: 17,
  };
  await page.goto('/sudoku');
  await expect(page.getByRole('button', { name: 'Zahl 7 eingeben', exact: true })).toBeEnabled();
  const cells = page.getByRole('gridcell');
  await expect(cells.nth(first)).toHaveText('');
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBeNull();
  const accountTab = await context.newPage();
  await accountTab.goto('/robots.txt');
  await accountTab.evaluate(({ key, raw }) => localStorage.setItem(key, raw), { key, raw: encodeSudoku(input, puzzle.givens) });
  await expect(cells.nth(first)).toHaveText(String(puzzle.solution[first]), { timeout: 5000 });
  await cells.nth(second).click();
  await page.keyboard.press(String(puzzle.solution[second]));
  await expect(cells.nth(second)).toHaveText(String(puzzle.solution[second]));
  expect(await page.evaluate(({ key, first }) => JSON.parse(localStorage.getItem(key)!).cells[first], { key, first }))
    .toBe(puzzle.solution[first]);
  await accountTab.close();
});

test('a late Sudoku import is not overwritten before a storage event arrives', async ({ page }) => {
  const puzzle = getScheduledSudoku(today);
  const [first, second] = puzzle.givens.flatMap((digit, index) => digit ? [] : [index]);
  const key = sudokuStorageKey(puzzle.date, puzzle.mode);
  const input = {
    ...startSudoku(puzzle.givens),
    cells: puzzle.givens.map((given, index) => index === first ? puzzle.solution[first] : given),
    started: true, seconds: 17,
  };
  await page.goto('/sudoku');
  await expect(page.getByRole('button', { name: 'Zahl 7 eingeben', exact: true })).toBeEnabled();
  const cells = page.getByRole('gridcell');
  await expect(cells.nth(first)).toHaveText('');
  // A local write in this page does not emit a storage event back to this page.
  await page.evaluate(({ key, raw }) => localStorage.setItem(key, raw), { key, raw: encodeSudoku(input, puzzle.givens) });
  await cells.nth(second).focus();
  await page.keyboard.press(String(puzzle.solution[second]));
  await expect(cells.nth(first)).toHaveText(String(puzzle.solution[first]), { timeout: 5000 });
  expect(await page.evaluate(({ key, first }) => JSON.parse(localStorage.getItem(key)!).cells[first], { key, first }))
    .toBe(puzzle.solution[first]);
});
