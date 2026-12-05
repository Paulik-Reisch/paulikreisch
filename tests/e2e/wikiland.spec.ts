import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { dailyArticle, getGuessHits, isCommonWord, normalizeWord, tokenize } from '../../src/lib/wikiland-engine';
import { WIKI_COOKIE } from '../../src/lib/wikiland-storage';
import { WIKI_ARTICLES } from '../../src/lib/wikiland-data';

const fixtureParagraphs = ['Eine Himmelsblume wächst am Himmel. Die Himmelsblume ist sichtbar.', 'Andere Pflanzen wachsen an einem fernen Ort.'];

// Deterministic MediaWiki responses: no network and no dependence on the live site.
test.beforeEach(async ({ page }) => {
  await page.route('https://de.wikipedia.org/w/api.php?*', async route => {
    const revision = Number(new URL(route.request().url()).searchParams.get('oldid'));
    const article = WIKI_ARTICLES.find(item => item.revisionId === revision);
    if (!article) return route.fulfill({ status: 404 });
    const html = `<div class="mw-parser-output">${fixtureParagraphs.map(text => `<p>${text}</p>`).join('')}<h2>Weitere Abschnitte</h2><ul><li>Wolkenpferd erscheint später.</li></ul>${'<p>Zusatztext zum langen Artikel.</p>'.repeat(35)}<p>Wolkenpferd am Ende.</p><script>window.wikilandInjected = true</script><img src="https://invalid.example/tracker" onerror="alert(1)"></div>`;
    await route.fulfill({ json: { parse: { title: article.title, revid: revision, text: html } }, headers: { 'access-control-allow-origin': '*' } });
  });
});

async function openGame(page: Page) {
  await page.goto('/game-labs/wikiland');
  await expect(page.getByLabel('Dein Wort', { exact: true })).toBeEnabled();
  const date = await page.evaluate(() => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()));
  return { ...dailyArticle(date), paragraphs: fixtureParagraphs };
}
const stat = (page: Page, name: string) => page.getByText(name, { exact: true }).locator('..').locator('strong');

async function expectRoundStat(page: Page, name: string, value: string) {
  await page.getByRole('button', { name: 'Einstellungen öffnen' }).click();
  await expect(stat(page, name)).toHaveText(value);
  await page.keyboard.press('Escape');
}

test('guesses reveal all matches, reject duplicates, resume in cookies and use no account or other storage', async ({ page, context }) => {
  const requests: string[] = [], errors: string[] = [];
  page.on('request', request => { if (/identitytoolkit|firestore.googleapis.com|securetoken/.test(request.url())) requests.push(request.url()); });
  page.on('pageerror', error => errors.push(error.message));
  const article = await openGame(page);
  const body = page.getByRole('article', { name: 'Verborgener Wikipedia-Artikel' });
  await expect(body).not.toContainText(article.title);
  const titleWords = new Set(tokenize(article.title).filter(token => token.word).map(token => token.key));
  const candidate = article.paragraphs.flatMap(tokenize).find(token => token.word && !isCommonWord(token.key) && !titleWords.has(token.key) && token.text.length >= 5)!;
  const masksBefore = await body.getByRole('img').count();
  expect(await body.getByRole('img').evaluateAll(nodes => nodes.every(node => node.textContent === node.getAttribute('aria-label')?.match(/\d+/)?.[0] && !node.hasAttribute('title') && !node.hasAttribute('data-word')))).toBe(true);
  await page.getByLabel('Dein Wort', { exact: true }).fill(candidate.text.toLocaleUpperCase('de'));
  await page.getByRole('button', { name: 'Raten', exact: true }).click();
  await expectRoundStat(page, 'Versuche', '1');
  await expect(body).toContainText(candidate.text);
  await expect.poll(async () => body.getByRole('img').count()).toBe(masksBefore - getGuessHits(article, candidate.text));
  await page.getByLabel('Dein Wort', { exact: true }).fill(candidate.key);
  await page.getByLabel('Dein Wort', { exact: true }).press('Enter');
  await expect(page.getByRole('status').filter({ hasText: 'schon versucht' })).toBeVisible();
  await expectRoundStat(page, 'Versuche', '1');
  await page.getByLabel('Dein Wort', { exact: true }).fill('zyxqvplmnop');
  await page.getByLabel('Dein Wort', { exact: true }).press('Enter');
  await expectRoundStat(page, 'Versuche', '2');
  await expect.poll(async () => (await context.cookies()).some(cookie => cookie.name.startsWith(WIKI_COOKIE))).toBe(true);
  await page.reload();
  await expectRoundStat(page, 'Versuche', '2');
  await page.getByText(/^Wortverlauf/).click();
  await expect(page.getByRole('button', { name: normalizeWord(candidate.text), exact: true })).toBeVisible();
  await expect(body).toContainText(candidate.text);
  expect(await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length }))).toEqual({ local: 0, session: 0 });
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

test('a full title solves the article and completed results survive reload without title-spoiling shares', async ({ page }) => {
  const article = await openGame(page);
  await page.getByLabel('Dein Wort', { exact: true }).fill(article.title);
  await page.getByLabel('Dein Wort', { exact: true }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Titel gefunden!', exact: true })).toBeVisible();
  await expect(page.getByRole('article')).toContainText(article.title);
  await expect(page.getByRole('link', { name: 'Wikipedia-Artikel öffnen' })).toHaveAttribute('href', article.sourceUrl);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Titel gefunden!', exact: true })).toBeVisible();
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => { (window as unknown as { copied: string }).copied = text; } } }));
  await page.getByRole('button', { name: 'Ergebnis kopieren' }).click();
  const shared = await page.evaluate(() => (window as unknown as { copied: string }).copied);
  expect(shared).toContain('Wikiland');
  expect(shared).not.toContain(article.title);
  await page.getByRole('button', { name: 'Nächste freie Runde' }).click();
  await expect(page.getByLabel('Dein Wort', { exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Einstellungen öffnen' }).click();
  await expect(page.getByRole('button', { name: 'Neue freie Runde', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('hints, mode replacement confirmations and give-up remain distinct from winning', async ({ page }) => {
  const article = await openGame(page);
  await page.getByRole('button', { name: 'Hinweis', exact: true }).click();
  await expectRoundStat(page, 'Hinweise', '1');
  await expect(page.getByRole('status').filter({ hasText: /^Hinweis:/ })).toBeVisible();
  await page.getByRole('button', { name: 'Einstellungen öffnen' }).click();
  await page.getByRole('button', { name: 'Freie Runde', exact: true }).click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await page.getByRole('button', { name: 'Weiterraten', exact: true }).click();
  await page.getByRole('button', { name: 'Einstellungen öffnen' }).click();
  await expect(page.getByRole('button', { name: 'Tagesrätsel', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Aufdecken', exact: true }).click();
  await page.getByRole('button', { name: 'Artikel aufdecken', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Artikel aufgedeckt', exact: true })).toBeVisible();
  await expect(page.getByRole('article')).toContainText(article.title);
  await expect(page.getByRole('heading', { name: 'Titel gefunden!', exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Artikel aufgedeckt', exact: true })).toBeVisible();
});

for (const width of [320, 375, 414, 768, 1440]) {
  test(`layout and accessible redactions work at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openGame(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const inputBox = await page.getByLabel('Dein Wort', { exact: true }).boundingBox();
    expect(inputBox?.x).toBeGreaterThanOrEqual(0);
    expect((inputBox?.x ?? 0) + (inputBox?.width ?? 0)).toBeLessThanOrEqual(width);
    if (width === 375) {
      const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      expect(result.violations).toEqual([]);
    }
    await page.screenshot({ path: `test-results/wikiland-${width}.png`, fullPage: true });
  });
}

test('rules/source dialogs restore focus, expose attribution without title text and pause time', async ({ page }) => {
  const article = await openGame(page);
  const help = page.getByRole('button', { name: 'Einstellungen öffnen' });
  await help.click();
  const dialog = page.getByRole('dialog', { name: 'Wikiland-Einstellungen' });
  await expect(dialog).toBeVisible();
  await dialog.getByText('So geht’s', { exact: true }).click();
  await expect(dialog.getByText('Den Titel finden.', { exact: true })).toBeVisible();
  const timer = stat(page, 'Spielzeit');
  const timeBefore = await timer.textContent();
  await page.waitForTimeout(1200);
  await expect(timer).toHaveText(timeBefore!);
  await page.keyboard.press('Escape');
  await expect(help).toBeFocused();
  const source = page.getByRole('button', { name: 'Quelle & Lizenz', exact: true });
  await source.click();
  const sources = page.getByRole('dialog', { name: 'Quelle & Lizenz', exact: true });
  await expect(sources).not.toContainText(article.title);
  await expect(sources.getByRole('link', { name: /Wikipedia-Original/ })).toHaveAttribute('href', article.sourceUrl);
  await expect(sources.getByRole('link', { name: 'Creative Commons BY-SA 4.0' })).toBeVisible();
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(result.violations).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(source).toBeFocused();
});

test('corrupt and blocked cookies still allow a playable round', async ({ page, context }) => {
  await context.addCookies([{ name: `${WIKI_COOKIE}_0`, value: 'corrupt', domain: '127.0.0.1', path: '/game-labs/wikiland' }]);
  await openGame(page);
  await page.addInitScript(() => Object.defineProperty(document, 'cookie', { configurable: true, get: () => '', set: () => undefined }));
  await page.reload();
  await expect(page.getByText(/Dein Fortschritt lässt sich gerade nicht speichern/)).toBeVisible();
  await page.getByRole('button', { name: 'Hinweis', exact: true }).click();
  await expectRoundStat(page, 'Hinweise', '1');
});

test('Wikiland is linked from Game Labs and navigates back without provider errors', async ({ page }) => {
  await page.route(/identitytoolkit|firestore.googleapis.com|securetoken/, route => route.abort());
  await page.addInitScript(() => localStorage.setItem('hallowelt_cookie_consent', '{}'));
  await page.goto('/games');
  await page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Wikiland', exact: true }) }).getByRole('link').click();
  await expect(page).toHaveURL(/\/wikiland$/);
  expect(new URL(page.url()).pathname).toBe('/wikiland');
  await expect(page.getByLabel('Dein Wort', { exact: true })).toBeEnabled();
  await expect(page.getByRole('banner').getByRole('heading', { name: 'Wikiland', exact: true })).toBeVisible();
  await expect(page.getByRole('contentinfo').getByRole('heading', { name: 'Newsletter' })).toBeVisible();
  await page.getByRole('link', { name: 'Alle Spiele', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('history jumps to each highlighted occurrence after more sections are shown', async ({ page }) => {
  await openGame(page);
  const article = page.getByRole('article', { name: 'Verborgener Wikipedia-Artikel' });
  const matches = article.getByText('Wolkenpferd', { exact: true });
  await page.getByLabel('Dein Wort', { exact: true }).fill('Wolkenpferd');
  await page.getByLabel('Dein Wort', { exact: true }).press('Enter');
  await expect(matches).toHaveCount(1);
  await page.getByText(/^Wortverlauf/).click();
  const history = page.getByRole('button', { name: 'wolkenpferd', exact: true });
  await history.click();
  await expect(matches.first()).toBeInViewport();
  await history.click();
  await expect(matches).toHaveCount(2);
  await expect(matches.last()).toBeInViewport();
  await page.reload();
  await expect(page.getByLabel('Dein Wort', { exact: true })).toBeEnabled();
  await article.getByRole('button', { name: 'Weitere Abschnitte anzeigen' }).click();
  await page.getByText(/^Wortverlauf/).click();
  await history.click();
  await expect(matches.first()).toBeInViewport();
  await expect(matches.last()).not.toBeInViewport();
  await history.click();
  await expect(matches.last()).toBeInViewport();
});

test('the short URL imports a legacy save and keeps both game addresses in sync', async ({ page, context }) => {
  await openGame(page);
  await page.getByLabel('Dein Wort', { exact: true }).fill('Wolkenpferd');
  await page.getByLabel('Dein Wort', { exact: true }).press('Enter');
  await expectRoundStat(page, 'Versuche', '1');
  await context.clearCookies({ name: new RegExp(`^${WIKI_COOKIE}_`), path: '/wikiland' });
  await page.goto('/wikiland');
  expect(new URL(page.url()).pathname).toBe('/wikiland');
  await expectRoundStat(page, 'Versuche', '1');
  await page.getByLabel('Dein Wort', { exact: true }).fill('Himmelsblume');
  await page.getByLabel('Dein Wort', { exact: true }).press('Enter');
  await expectRoundStat(page, 'Versuche', '2');
  await page.reload();
  expect(new URL(page.url()).pathname).toBe('/wikiland');
  await expectRoundStat(page, 'Versuche', '2');
  await openGame(page);
  await expectRoundStat(page, 'Versuche', '2');
});


test('full article structure, later matches and unsafe markup are handled safely', async ({ page }) => {
  await openGame(page);
  const body = page.getByRole('article', { name: 'Verborgener Wikipedia-Artikel' });
  await page.getByLabel('Dein Wort', { exact: true }).fill('Wolkenpferd');
  await page.getByLabel('Dein Wort', { exact: true }).press('Enter');
  await expect(page.getByRole('status').filter({ hasText: '2 Treffer' })).toBeVisible();
  await page.getByRole('button', { name: 'Weitere Abschnitte anzeigen' }).click();
  await expect(body.getByText('Wolkenpferd', { exact: true })).toHaveCount(2);
  await expect(body.locator('ul li')).toHaveCount(1);
  await expect(body.locator('script, img')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { wikilandInjected?: boolean }).wikilandInjected)).toBeUndefined();
  await page.reload();
  await expect(page.getByLabel('Dein Wort', { exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Weitere Abschnitte anzeigen' }).click();
  await expect(body.getByText('Wolkenpferd', { exact: true })).toHaveCount(2);
});

test('an unavailable Wikipedia API keeps the saved game and offers retry', async ({ page }) => {
  await openGame(page);
  await page.getByLabel('Dein Wort', { exact: true }).fill('Wolkenpferd');
  await page.getByLabel('Dein Wort', { exact: true }).press('Enter');
  await expectRoundStat(page, 'Versuche', '1');
  await page.route('https://de.wikipedia.org/w/api.php?*', route => route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' } }));
  await page.reload();
  await expect(page.getByRole('article', { name: 'Verborgener Wikipedia-Artikel' }).getByRole('alert')).toContainText('Spielstand bleibt erhalten');
  await page.unroute('https://de.wikipedia.org/w/api.php?*');
  // Install the deterministic API fixture again for retry.
  await page.route('https://de.wikipedia.org/w/api.php?*', async route => {
    const revision = Number(new URL(route.request().url()).searchParams.get('oldid'));
    const article = WIKI_ARTICLES.find(item => item.revisionId === revision)!;
    await route.fulfill({ json: { parse: { title: article.title, revid: revision, text: `<p>${fixtureParagraphs[0]}</p><p>Wolkenpferd</p>` } }, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.getByRole('button', { name: 'Erneut versuchen' }).click();
  await expect(page.getByLabel('Dein Wort', { exact: true })).toBeEnabled();
  await expectRoundStat(page, 'Versuche', '1');
  await expect(page.getByRole('article')).toContainText('Wolkenpferd');
});

test('only the running article text is shown, without captions, edit links, notes or bibliography', async ({ page }) => {
  await page.route('https://de.wikipedia.org/w/api.php?*', async route => {
    const revision = Number(new URL(route.request().url()).searchParams.get('oldid'));
    const article = WIKI_ARTICLES.find(item => item.revisionId === revision)!;
    const html = '<div class="mw-parser-output"><div class="hatnote">Hinweisbaustein</div><p>Der Text steht hier.<sup class="reference">[1]</sup></p><figure><img alt="Bildtext" src="x.jpg"><figcaption>Bildunterschrift</figcaption></figure><div class="mw-heading mw-heading2"><h2>Abschnitt</h2><span class="mw-editsection">bearbeiten</span></div><p>Noch ein Absatz.</p><table><tr><td>Tabellenzelle</td></tr></table><div class="mw-heading mw-heading2"><h2>Literatur</h2></div><ul><li>Buchtitel, ISBN 978-3-16-148410-0</li></ul><div class="mw-heading mw-heading2"><h2>Weblinks</h2></div><p>Weblinktext</p></div>';
    await route.fulfill({ json: { parse: { title: article.title, revid: revision, text: html } }, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.goto('/game-labs/wikiland');
  const body = page.getByRole('article', { name: 'Verborgener Wikipedia-Artikel' });
  await expect(body).toContainText('Thema:');
  await page.getByRole('button', { name: 'Aufdecken', exact: true }).click();
  await page.getByRole('button', { name: 'Artikel aufdecken', exact: true }).click();
  await expect(body).toContainText('Noch ein Absatz');
  for (const text of ['Bildunterschrift', 'Bildtext', 'bearbeiten', 'ISBN', 'Buchtitel', 'Tabellenzelle', 'Hinweisbaustein', '[1]', 'Weblinktext', 'Literatur']) await expect(body).not.toContainText(text);
  await expect(body).toContainText('Der Text steht hier.');
});

test('a plural guess reveals the singular in the article and the history shows the standard form', async ({ page }) => {
  await page.route('**/wikiland-lemmas/*.json', route => route.fulfill({ json: { autos: 'auto', kennst: 'kennen' } }));
  await page.route('https://de.wikipedia.org/w/api.php?*', async route => {
    const revision = Number(new URL(route.request().url()).searchParams.get('oldid'));
    const article = WIKI_ARTICLES.find(item => item.revisionId === revision)!;
    const html = '<div class="mw-parser-output"><p>Das Fahrzeugmodell Quarzauto fährt. Ein Zebrafink sieht ein Auto, zwei Autos und viele Autos. Du kennst es gut und wir wollen es kennen.</p></div>';
    await route.fulfill({ json: { parse: { title: article.title, revid: revision, text: html } }, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.goto('/game-labs/wikiland');
  const body = page.getByRole('article', { name: 'Verborgener Wikipedia-Artikel' });
  await expect(body).toContainText('Thema:');
  await page.getByLabel('Dein Wort', { exact: true }).fill('Autos');
  await page.getByRole('button', { name: 'Raten', exact: true }).click();
  await expect(body).toContainText(/ein Auto, \d+ Autos und \d+ Autos/);
  await page.getByText(/^Wortverlauf/).click();
  await expect(page.getByRole('button', { name: 'auto', exact: true })).toBeVisible();
  await page.getByLabel('Dein Wort', { exact: true }).fill('kennen');
  await page.getByRole('button', { name: 'Raten', exact: true }).click();
  await expect(body).toContainText(/\d+ kennst es \d+ und \d+ \d+ es kennen/);
});
