import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { getDailySudoku, getSudokuDate } from '../../src/lib/daily-sudoku';
import { encodeSudoku, startSudoku, sudokuStorageKey } from '../../src/lib/sudoku-play-state';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('hallowelt_cookie_consent', JSON.stringify({ necessary: true, analytics: false, marketing: false }));
  });
});

for (const width of [320, 375, 414, 768, 1440]) {
  test(`daily Sudoku fits ${width}px, accepts touch and is deterministic after reload`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/sudoku');
    const board = page.getByRole('grid', { name: /Sudoku-Spielfeld Mittel/ });
    await expect(board).toBeVisible();
    await expect(board.getByRole('gridcell')).toHaveCount(81);
    const clues = await board.locator('[data-fixed]').allTextContents();
    expect(clues.length).toBeGreaterThan(20);
    const selected = board.locator('[aria-selected="true"]');
    await expect(selected).toHaveAttribute('aria-readonly', 'false');
    if (width === 1440) {
      await page.screenshot({ path: testInfo.outputPath('daily-sudoku-desktop.png'), fullPage: true, animations: 'disabled', style: 'nextjs-portal { visibility: hidden !important; }' });
    }
    await page.getByRole('button', { name: 'Zahl 7 eingeben', exact: true }).click();
    await expect(selected).toContainText('7');
    await page.reload();
    await expect(selected).toContainText('7');
    expect(await board.locator('[data-fixed]').allTextContents()).toEqual(clues);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://paulikreisch.de/sudoku');

  });
}

test('keyboard, notes, undo, checks and switching difficulty preserve separate daily progress', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto('/sudoku');
  const board = page.getByRole('grid', { name: /Sudoku-Spielfeld Mittel/ });
  const selected = board.locator('[aria-selected="true"]');
  await selected.focus();
  await page.keyboard.press('N');
  await page.keyboard.press('2');
  await page.keyboard.press('7');
  await expect(selected).toHaveAccessibleName(/Notizen 2, 7/);
  await page.keyboard.press('Control+z');
  await expect(selected).toHaveAccessibleName(/Notizen 2$/);
  await page.keyboard.press('N');
  const puzzle = getDailySudoku(getSudokuDate(), 'medium');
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
  await page.getByRole('button', { name: /Diagonal/ }).click();
  const variant = page.getByRole('grid', { name: /Sudoku-Spielfeld Diagonal/ });
  await expect(variant.locator('[data-diagonal]')).toHaveCount(17);
  await expect(page.getByRole('button', { name: 'Einstellungen öffnen' })).toBeFocused();
  await page.screenshot({ path: testInfo.outputPath('daily-sudoku-diagonal-mobile.png'), fullPage: true, animations: 'disabled', style: 'nextjs-portal { visibility: hidden !important; }' });
  await page.reload();
  await expect(variant).toBeVisible();
  await page.getByRole('button', { name: 'Einstellungen öffnen' }).click();
  await page.getByRole('button', { name: /Mittel/ }).click();
  await expect(board.getByRole('gridcell').nth(blankIndex)).toHaveText(String(wrong));
});

test('finishing a daily Sudoku freezes the timer and restores the solved state after reload', async ({ page }) => {
  const puzzle = getDailySudoku(getSudokuDate(), 'medium');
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

test('Sudoku’s main controls pass an accessibility scan on the diagonal board', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto('/sudoku');
  await page.getByRole('button', { name: 'Einstellungen öffnen' }).click();
  await page.getByRole('button', { name: /Diagonal/ }).click();
  await expect(page.getByRole('grid', { name: /Sudoku-Spielfeld Diagonal/ })).toBeVisible();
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
  await expect(dialog.getByText(/gelb markierten Diagonalen/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(gear).toBeFocused();
});
