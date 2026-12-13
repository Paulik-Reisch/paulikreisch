import { test, expect, type Page } from '@playwright/test';

// Saved guesses use uppercase, matching handleChar/saveState in the real game.
// Auth responses are mocked, so these tests never create real Firebase accounts.
async function mockOnDemandAnonymousAuth(page: Page) {
  let requests = 0;
  const uid = 'e2e-on-demand-user';
  const encode = (data: object) => Buffer.from(JSON.stringify(data)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const token = `${encode({ alg: 'none', typ: 'JWT' })}.${encode({
    sub: uid, user_id: uid, iat: now, exp: now + 3600,
    aud: 'hallo-welt-paulik-reisch',
    iss: 'https://securetoken.google.com/hallo-welt-paulik-reisch',
    firebase: { identities: {}, sign_in_provider: 'anonymous' },
  })}.test-signature`;
  await page.route('**/identitytoolkit.googleapis.com/v1/accounts:signUp*', route => {
    requests++;
    return route.fulfill({ json: { kind: 'identitytoolkit#SignupNewUserResponse', localId: uid,
      idToken: token, refreshToken: 'e2e-refresh-token', expiresIn: '3600' } });
  });
  await page.route('**/identitytoolkit.googleapis.com/v1/accounts:lookup*', route =>
    route.fulfill({ json: { users: [{ localId: uid, providerUserInfo: [],
      createdAt: String(Date.now()), lastLoginAt: String(Date.now()) }] } }));
  return () => requests;
}

async function expectFeedbackBeforeResult(page: Page) {
  await expect(page.getByRole('dialog', { name: 'Feedback', exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('worthaft-result-banner')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Ergebnis teilen', exact: true })).toHaveCount(0);
}

for (const width of [390, 1440]) {
  test(`feedback opens without a focused vote and keeps keyboard focus visible at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.route(/identitytoolkit|firestore.googleapis.com|securetoken/, route => route.abort());
    await page.addInitScript(() => {
      const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      localStorage.setItem('hallowelt_cookie_consent', '{}');
      localStorage.setItem('worthaft-daily-game', JSON.stringify({ date, status: 'won', guesses: [{ guess: 'BRUCH', statuses: Array(5).fill('correct') }], letterStatuses: {}, rowTimes: [1000] }));
    });
    await page.goto('/worthaft');
    const feedback = page.getByRole('dialog', { name: 'Feedback', exact: true });
    const positive = feedback.getByRole('button', { name: 'Ja, das Wort war gut', exact: true });
    await expect(feedback).toBeFocused();
    await expect(positive).not.toBeFocused();
    await page.keyboard.press('Tab');
    await expect(positive).toBeFocused();
    await expect(positive).toHaveCSS('outline-style', 'auto');
    await expect(feedback.getByRole('button', { name: 'Feedback senden' })).toHaveCount(0);
  });
}

test('Worthaft renders the board without a client-side word-list loading screen', async ({ page }) => {
  await page.route(/identitytoolkit|firestore.googleapis.com|securetoken/, route => route.abort());
  await page.goto('/worthaft');

  await expect(page.getByTestId('worthaft-grid')).toBeVisible();
  await expect(page.getByText('Wortliste wird geladen …')).toHaveCount(0);
});

test('ordinary public visits and playing do not create anonymous accounts', async ({ page }) => {
  let authRequests = 0;
  await page.route(/identitytoolkit|securetoken/, route => { authRequests++; return route.abort(); });
  for (const path of ['/', '/leseprobe', '/worthaft']) {
    await page.goto(path);
    await expect(page.locator('header')).toBeVisible();
  }
  await expect(page.getByTestId('worthaft-grid')).toBeVisible();
  await page.keyboard.type('stern');
  expect(authRequests).toBe(0);
});

for (const width of [320, 375, 414, 768, 1440]) {
  test(`Worthaft feedback can be skipped and definitions load on demand at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route(/identitytoolkit|firestore.googleapis.com|securetoken/, route => route.abort());
    let authRequests = 0;
    page.on('request', request => { if (/identitytoolkit|securetoken/.test(request.url())) authRequests++; });
    let requests = 0;
    await page.route('**/api/worthaft/definition', route => {
      requests += 1;
      return route.fulfill({ json: { definition: 'Ein Beispielwort mit einer kurzen deutschen Erklärung.\n\nBeispiel: Dieser Satz soll nicht erscheinen.' } });
    });
    await page.addInitScript(() => {
      const now = new Date();
      const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
      localStorage.setItem('hallowelt_cookie_consent', JSON.stringify({ necessary: true, analytics: false, marketing: false }));
      localStorage.setItem('worthaft-daily-game', JSON.stringify({ date, status: 'won', guesses: [{ guess: 'BRUCH', statuses: Array(5).fill('correct') }], letterStatuses: {}, rowTimes: [1000] }));
    });
    await page.goto('/worthaft');
    await expectFeedbackBeforeResult(page);
    const skip = page.getByRole('button', { name: 'Überspringen', exact: true });
    await expect(skip).toBeVisible();
    await skip.click();
    await expect(page.getByText('Worttastisch!', { exact: true })).toBeVisible();
    expect(requests).toBe(0);
    expect(authRequests).toBe(0);
    const banner = page.getByTestId('worthaft-result-banner');
    await expect(banner).toContainText(/Du hast das heutige Wort „.{5}“ in 1 \/ 6 Versuch erraten! In [0-9–]{2}:[0-9–]{2}:[0-9–]{2} geht die nächste Wortsuche los!/);
    await expect(banner.getByText(/^Spielzeit:/)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Was ist das?', exact: true })).toHaveCount(0);
    const meaning = page.getByRole('button', { name: /^Bedeutung von / });
    await expect(meaning).toHaveText(/^[\p{L}]{5}$/u);
    await meaning.click();
    const definitionDialog = page.getByRole('dialog', { name: /^Was bedeutet .+\?$/ });
    await expect(definitionDialog.getByText('Dein Wort des Tages, kurz erklärt.', { exact: true })).toHaveCount(0);
    await expect(definitionDialog.locator('.lucide-book-open')).toHaveCount(0);
    await expect(definitionDialog.getByText('Dieser Satz soll nicht erscheinen.', { exact: false })).toHaveCount(0);
    await expect(definitionDialog.getByText('Ein Beispielwort mit einer kurzen deutschen Erklärung.', { exact: true })).toBeVisible();
    await expect(definitionDialog.getByText('Mit KI erklärt · Die Erklärung kann Fehler enthalten.', { exact: true })).toBeVisible();
    expect(requests).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('worthaft-feedback-')).map(key => localStorage.getItem(key)))).toEqual(['skipped']);
    await page.screenshot({ path: `test-results/worthaft-definition-${width}.png`, fullPage: true });
    if (width === 375) {
      await page.reload();
      await expect(page.getByText('Worttastisch!', { exact: true })).toBeVisible({ timeout: 15000 });
      await expect(page.getByRole('button', { name: 'Überspringen', exact: true })).toHaveCount(0);
      expect(requests).toBe(1);
    }
  });
}

test('feedback can also be skipped after selecting a negative vote without submitting it', async ({ page }) => {
  await page.route(/identitytoolkit|firestore.googleapis.com|securetoken/, route => route.abort());
  await page.addInitScript(() => {
    const now = new Date();
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
    localStorage.setItem('hallowelt_cookie_consent', JSON.stringify({ necessary: true, analytics: false, marketing: false }));
    localStorage.setItem('worthaft-daily-game', JSON.stringify({ date, status: 'lost', guesses: [{ guess: 'BRUCH', statuses: Array(5).fill('absent') }], letterStatuses: {}, rowTimes: [1000] }));
  });
  await page.goto('/worthaft');
  await page.getByRole('button', { name: 'Nein, das Wort war nicht gut' }).click();
  await expect(page.getByRole('button', { name: 'Feedback senden', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Überspringen', exact: true }).click();
  await expect(page.getByText('Leider verloren!', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Bedeutung von / })).toHaveCount(0);
  expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('worthaft-feedback-')).map(key => localStorage.getItem(key)))).toEqual(['skipped']);
});

test('positive Worthaft feedback is local: no Auth or Firestore requests', async ({ page }) => {
  const networkRequests: string[] = [];
  await page.route(/identitytoolkit|firestore.googleapis.com|securetoken/, route => {
    networkRequests.push(route.request().url());
    return route.abort();
  });
  await page.addInitScript(() => {
    const now = new Date();
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
    localStorage.setItem('hallowelt_cookie_consent', JSON.stringify({ necessary: true, analytics: false, marketing: false }));
    localStorage.setItem('worthaft-daily-game', JSON.stringify({ date, status: 'won', guesses: [{ guess: 'BRUCH', statuses: Array(5).fill('correct') }], letterStatuses: {}, rowTimes: [1000] }));
    localStorage.removeItem(`worthaft-feedback-${date}`);
  });
  await page.goto('/worthaft');
  await expectFeedbackBeforeResult(page);
  await page.getByRole('button', { name: 'Ja, das Wort war gut' }).click();
  await page.getByRole('button', { name: 'Feedback senden', exact: true }).click();
  await expect(page.getByText('Danke für Dein Feedback!', { exact: true })).toBeVisible();
  await expect(page.getByTestId('worthaft-result-banner')).toHaveCount(0);
  await page.getByRole('button', { name: 'Schließen', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Worttastisch!', exact: true })).toBeVisible();
  expect(networkRequests).toEqual([]);
  expect(await page.evaluate(() => {
    const now = new Date();
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
    return localStorage.getItem(`worthaft-feedback-${date}`);
  })).toBe('true');
});

test('negative Worthaft feedback attempts a Firestore write', async ({ page }) => {
  await page.route(/identitytoolkit|firestore.googleapis.com|securetoken/, route => route.abort());
  const authRequests = await mockOnDemandAnonymousAuth(page);
  let firestoreRequests = 0;
  page.on('request', request => { if (request.url().includes('firestore.googleapis.com')) firestoreRequests += 1; });
  await page.addInitScript(() => {
    const now = new Date();
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
    localStorage.setItem('hallowelt_cookie_consent', JSON.stringify({ necessary: true, analytics: false, marketing: false }));
    localStorage.setItem('worthaft-daily-game', JSON.stringify({ date, status: 'won', guesses: [{ guess: 'BRUCH', statuses: Array(5).fill('correct') }], letterStatuses: {}, rowTimes: [1000] }));
  });
  await page.goto('/worthaft');
  await expectFeedbackBeforeResult(page);
  await page.getByRole('button', { name: 'Nein, das Wort war nicht gut' }).click();
  await page.getByRole('button', { name: 'ist kein (deutsches) Wort.' }).click();
  expect(authRequests()).toBe(0);
  await page.getByRole('button', { name: 'Feedback senden', exact: true }).click();
  await expect.poll(authRequests).toBe(1);
  await expect.poll(() => firestoreRequests).toBeGreaterThan(0);
});

test('invalid-word suggestions attempt a Firestore write', async ({ page }) => {
  await page.route(/identitytoolkit|firestore.googleapis.com|securetoken/, route => route.abort());
  const authRequests = await mockOnDemandAnonymousAuth(page);
  let firestoreRequests = 0;
  page.on('request', request => { if (request.url().includes('firestore.googleapis.com')) firestoreRequests += 1; });
  await page.addInitScript(() => {
    localStorage.setItem('hallowelt_cookie_consent', JSON.stringify({ necessary: true, analytics: false, marketing: false }));
  });
  await page.goto('/worthaft');
  await page.keyboard.type('zzzzz');
  await page.keyboard.press('Enter');
  await expect(page.getByText('„zzzzz“ ist ein ungültiges Wort')).toBeVisible();
  expect(authRequests()).toBe(0);
  await page.getByRole('button', { name: 'Ja', exact: true }).click();
  await expect.poll(authRequests).toBe(1);
  await expect.poll(() => firestoreRequests).toBeGreaterThan(0);
  await expect(page.getByText('„zzzzz“ ist ein ungültiges Wort')).toBeVisible();
});

test('word explanation offers retry after a failed request and returns focus on close', async ({ page }) => {
  await page.route(/identitytoolkit|firestore.googleapis.com|securetoken/, route => route.abort());
  let attempts = 0;
  await page.route('**/api/worthaft/definition', route => {
    attempts += 1;
    return attempts === 1
      ? route.fulfill({ status: 503, json: { error: 'Die Worterklärung ist gerade nicht verfügbar.' } })
      : route.fulfill({ json: { definition: 'Eine Birne ist eine Frucht.' } });
  });
  await page.addInitScript(() => {
    const now = new Date();
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
    localStorage.setItem('hallowelt_cookie_consent', JSON.stringify({ necessary: true, analytics: false, marketing: false }));
    localStorage.setItem(`worthaft-feedback-${date}`, 'true');
    localStorage.setItem('worthaft-daily-game', JSON.stringify({ date, status: 'won', guesses: [{ guess: 'BIRNE', statuses: Array(5).fill('correct') }], letterStatuses: {}, rowTimes: [1000] }));
  });
  await page.goto('/worthaft');
  const trigger = page.getByRole('button', { name: /^Bedeutung von / });
  await trigger.click();
  await expect(page.getByRole('alert')).toContainText('Die Erklärung ist gerade nicht verfügbar.');
  await page.getByRole('button', { name: /erneut versuchen/i }).click();
  await expect(page.getByText('Eine Birne ist eine Frucht.', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(page.getByText('Worttastisch!', { exact: true })).toBeVisible();
  await trigger.click();
  await expect(page.getByText('Eine Birne ist eine Frucht.', { exact: true })).toBeVisible();
  expect(attempts).toBe(2);
});

for (const width of [320, 375, 414, 768, 1440]) {
  test(`Worthaft shows a responsive result banner and personal game history at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: width === 414 ? 'dark' : 'light' });
    await page.route(/identitytoolkit|firestore.googleapis.com|securetoken/, route => route.abort());
    await page.addInitScript(() => {
      const berlin = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' });
      const today = berlin.format(new Date());
      const previous = (days: number) => new Date(Date.parse(today + 'T12:00:00Z') - days * 86_400_000).toISOString().slice(0, 10);
      localStorage.setItem('hallowelt_cookie_consent', JSON.stringify({ necessary: true, analytics: false, marketing: false }));
      localStorage.setItem(`worthaft-feedback-${today}`, 'skipped');
      localStorage.setItem('worthaft-stats', JSON.stringify({ games: 5, wins: 3, streak: 3, maxStreak: 3 }));
      if (!localStorage.getItem('worthaft-history-v1')) localStorage.setItem('worthaft-history-v1', JSON.stringify([
        { date: previous(4), outcome: 'won', guesses: 2, rowTimes: [20_000, 30_000] },
        { date: previous(2), outcome: 'lost', guesses: 6, rowTimes: [15_000, 30_000, 20_000, 30_000, 10_000, 40_000] },
        { date: previous(1), outcome: 'won', guesses: 4, rowTimes: [9_000, 15_000, 30_000, 20_000] },
      ]));
      localStorage.setItem('worthaft-daily-game', JSON.stringify({
        date: today, status: 'won', guesses: [{ guess: 'BIRNE', statuses: Array(5).fill('correct') }],
        letterStatuses: {}, rowTimes: [25_000],
      }));
      Object.defineProperty(navigator, 'share', { configurable: true, value: (data: ShareData) => {
        document.documentElement.dataset.sharedResult = data.text;
        return Promise.resolve();
      } });
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => false });
    });
    await page.goto('/worthaft');
    const banner = page.getByTestId('worthaft-result-banner');
    await expect(banner.getByRole('heading', { name: 'Worttastisch!', exact: true })).toBeVisible();
    if (width >= 768) expect((await banner.boundingBox())!.width).toBe(width);
    await banner.getByRole('button', { name: 'Ergebnis teilen', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-shared-result', /Mein Ergebnis: 1 \/ 6/);
    await banner.getByRole('button', { name: 'Statistiken', exact: true }).click();
    await expect(banner.getByRole('heading', { name: 'Spielergebnis & Statistik' })).toBeFocused();
    for (const [label, expected] of [['Streak', /2\s*Tage/], ['Gewinnrate', /60 %/], ['Fehlerrate', /40 %/], ['Geschwindigkeit', /Pro Zeile/], ['Ø Versuche', /Im Schnitt pro Sieg/], ['Blitzlösungen', /höchstens 3/]] as const) {
      const tile = banner.getByRole('button', { name: new RegExp('^' + label) });
      await expect(tile).toContainText(expected);
      await tile.click();
      const details = banner.getByRole('region', { name: label + ' im Verlauf' });
      await expect(details).toBeVisible();
      await details.getByRole('button', { name: 'Balkendiagramm' }).click();
      await expect(details.getByRole('button', { name: 'Balkendiagramm' })).toHaveAttribute('aria-pressed', 'true');
      await details.getByLabel('Spiel im Detail').selectOption({ index: 2 });
      await expect(details.getByText('Verloren', { exact: true })).toBeVisible();
      await expect(details.getByRole('list', { name: 'Gemessene Zeilenzeiten' }).locator('li')).toHaveCount(6);
      await details.getByRole('button', { name: 'Diagramm schließen' }).click();
      await expect(tile).toBeFocused();
    }
    const download = page.waitForEvent('download');
    await banner.getByRole('button', { name: 'Statistik als Bild teilen', exact: true }).click();
    expect((await download).suggestedFilename()).toBe('worthaft-statistik.png');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await banner.getByRole('button', { name: 'Zurück zum Ergebnis' }).click();
    await expect(banner.getByRole('button', { name: 'Statistiken' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Spielergebnis ansehen' })).toBeFocused();
    await page.reload();
    await expect(banner).toBeVisible();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('worthaft-history-v1')!).length)).toBe(4);
  });
}


test('Worthaft remembers separate desktop and mobile result layouts and keeps statistics in the popup', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route(/identitytoolkit|firestore.googleapis.com|securetoken/, route => route.abort());
  await page.addInitScript(() => {
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    localStorage.setItem('hallowelt_cookie_consent', JSON.stringify({ necessary: true, analytics: false, marketing: false }));
    localStorage.setItem(`worthaft-feedback-${date}`, 'skipped');
    if (!localStorage.getItem('worthaft-daily-game')) localStorage.setItem('worthaft-daily-game', JSON.stringify({
      date, status: 'won', guesses: [{ guess: 'BIRNE', statuses: Array(5).fill('correct') }], letterStatuses: {}, rowTimes: [25000],
    }));
  });
  await page.goto('/worthaft');
  const banner = page.getByTestId('worthaft-result-banner');
  await expect(banner).toBeVisible();
  expect((await banner.boundingBox())!.width).toBeGreaterThan(1400);

  const close = async (label: string) => {
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: label, exact: true })).toHaveCount(0);
  };
  const openSettings = async () => {
    await page.getByRole('button', { name: 'Einstellungen öffnen' }).click();
    await page.getByRole('tab', { name: 'Spiel', exact: true }).click();
  };
  const openResult = async () => {
    await page.getByRole('button', { name: 'Spielergebnis ansehen' }).click();
    await expect(banner).toBeVisible();
  };
  const desktop = page.getByRole('combobox', { name: 'Desktop' });
  const mobile = page.getByRole('combobox', { name: 'Handy' });

  await close('Worttastisch!');
  await openSettings();
  await expect(desktop).toHaveValue('banner');
  await expect(mobile).toHaveValue('drawer');
  await desktop.selectOption('popup');
  await expect(mobile).toHaveValue('drawer');
  await close('Einstellungen');
  await openResult();
  let rect = (await banner.boundingBox())!;
  expect(rect.width).toBeLessThan(560);
  expect(Math.abs(rect.y + rect.height / 2 - 450)).toBeLessThan(2);

  await page.setViewportSize({ width: 390, height: 844 });
  rect = (await banner.boundingBox())!;
  expect(Math.abs(rect.y + rect.height - 844)).toBeLessThan(2);
  await close('Worttastisch!');
  await openSettings();
  await mobile.selectOption('popup');
  await expect(desktop).toHaveValue('popup');
  await close('Einstellungen');
  await openResult();
  rect = (await banner.boundingBox())!;
  expect(rect.x).toBeGreaterThanOrEqual(11);
  expect(390 - rect.x - rect.width).toBeGreaterThanOrEqual(11);
  expect(844 - rect.y - rect.height).toBeGreaterThanOrEqual(11);
  expect(844 - rect.y - rect.height).toBeLessThanOrEqual(17);
  await banner.getByRole('button', { name: 'Statistiken', exact: true }).click();
  rect = (await banner.boundingBox())!;
  expect(844 - rect.y - rect.height).toBeGreaterThanOrEqual(11);
  expect(844 - rect.y - rect.height).toBeLessThanOrEqual(17);
  await banner.getByRole('button', { name: /^Geschwindigkeit/ }).click();
  await expect(banner.getByRole('region', { name: 'Geschwindigkeit im Verlauf' }).getByText('0:25 Min.', { exact: true }).first()).toBeVisible();
  await page.reload();
  await expect(banner).toBeVisible();
  await expect(banner).toHaveAttribute('data-desktop-layout', 'popup');
  await expect(banner).toHaveAttribute('data-mobile-layout', 'popup');
});


async function playWinningGuess(page: Page) {
  const response = await page.goto('/worthaft');
  // Match the answer already sent to the game, regardless of the current daily word source.
  const wire = (await response!.text()).replace(/\\"/g, '"');
  const solution = wire.match(/"dailyWord":"([A-ZÄÖÜẞ]{5})"/u)?.[1];
  expect(solution).toBeTruthy();
  await expect(page.getByTestId('worthaft-keyboard').getByRole('button', { name: 'Wort prüfen' })).toBeEnabled();
  return async () => {
    await page.keyboard.type(solution!.toLocaleLowerCase('de'));
    await page.keyboard.press('Enter');
  };
}

for (const { width, disabled } of [{ width: 375, disabled: true }, { width: 1440, disabled: false }]) {
  const motion = disabled ? 'disabled' : 'reduced';
  test(`a winning guess opens feedback immediately with ${motion} animation`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    if (!disabled) await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route(/identitytoolkit|firestore.googleapis.com|securetoken/, route => route.abort());
    await page.addInitScript(({ disabled }) => {
      localStorage.setItem('hallowelt_cookie_consent', '{}');
      localStorage.setItem('worthaft-settings', JSON.stringify({ animationsEnabled: !disabled }));
    }, { disabled });
    const submit = await playWinningGuess(page);
    await page.clock.install();
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 500);
    await submit();
    await expectFeedbackBeforeResult(page);
    await expect(page.locator('body > canvas')).toHaveCount(0);
    await expect(page.getByTestId('worthaft-grid').locator('.flip-in')).toHaveCount(0);
  });
}

for (const width of [390, 1440]) {
  test(`feedback opens during the end of the win dance, before sharing at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
    await page.route(/identitytoolkit|firestore.googleapis.com|securetoken/, route => route.abort());
    await page.addInitScript(() => {
      localStorage.setItem('hallowelt_cookie_consent', JSON.stringify({ necessary: true, analytics: false, marketing: false }));
      Object.defineProperty(navigator, 'share', { configurable: true, value: async (data: ShareData) => {
        document.documentElement.dataset.sharedResult = data.text;
      } });
    });
    const submit = await playWinningGuess(page);
    // Observe the first feedback mount, rather than racing its entrance transition.
    await page.evaluate(() => {
      const observer = new MutationObserver(() => {
        if (!Array.from(document.querySelectorAll('[role="dialog"] h2')).some(title => title.textContent === 'Feedback')) return;
        const grid = document.querySelector('[data-testid="worthaft-grid"]');
        const animations = grid?.getAnimations({ subtree: true }) ?? [];
        const remaining = animations.reduce((latest, animation) => {
          const end = Number(animation.effect?.getComputedTiming().endTime ?? 0);
          return Math.max(latest, end - Number(animation.currentTime ?? 0));
        }, 0);
        document.documentElement.dataset.feedbackDanceRemaining = String(Math.round(remaining));
        observer.disconnect();
      });
      observer.observe(document.body, { childList: true, subtree: true });
    });
    await submit();
    const grid = page.getByTestId('worthaft-grid');
    const confetti = page.locator('body > canvas');
    await expect(grid.locator('.flip-in')).toHaveCount(5);
    await expect(confetti).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Feedback', exact: true })).toHaveCount(0);
    await expect(page.getByTestId('worthaft-result-banner')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Spielergebnis ansehen' })).toHaveCount(0);
    // The celebration should fit the roughly two-second dance, not the old
    // five-second fireworks loop. The bound allows for rendering under CI load.
    await expect(page.getByRole('dialog', { name: 'Feedback', exact: true })).toBeVisible({ timeout: 3500 });
    await expectFeedbackBeforeResult(page);
    const remaining = Number(await page.locator('html').getAttribute('data-feedback-dance-remaining'));
    expect(remaining).toBeGreaterThan(0);
    expect(remaining).toBeLessThanOrEqual(650);
    await expect(confetti).toHaveCount(0);
    await expect.poll(() => grid.evaluate(el => el.getAnimations({ subtree: true })
      .filter(a => a.playState === 'running').length)).toBe(0);
    await page.getByRole('button', { name: 'Überspringen' }).click();
    await expect(page.getByRole('dialog', { name: 'Feedback', exact: true })).toHaveCount(0);
    const result = page.getByRole('dialog', { name: 'Worttastisch!', exact: true });
    await expect(result).toBeVisible();
    await result.getByRole('button', { name: 'Ergebnis teilen', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-shared-result', /Mein Ergebnis: 1 \/ 6/);
  });
}

for (const dismissWith of ['close button', 'Escape']) {
  test(`closing the result via ${dismissWith} restores focus without a footer jump`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 570 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route(/identitytoolkit|firestore.googleapis.com|securetoken/, route => route.abort());
    await page.addInitScript(() => {
      const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      localStorage.setItem('hallowelt_cookie_consent', JSON.stringify({ necessary: true, analytics: false, marketing: false }));
      localStorage.setItem(`worthaft-feedback-${date}`, 'skipped');
      localStorage.setItem('worthaft-daily-game', JSON.stringify({
        date, status: 'won', guesses: [{ guess: 'BIRNE', statuses: Array(5).fill('correct') }], letterStatuses: {}, rowTimes: [25000],
      }));
    });
    await page.goto('/worthaft');
    const result = page.getByRole('dialog', { name: 'Worttastisch!', exact: true });
    await expect(result).toBeVisible();
    const reopen = page.getByRole('button', { name: 'Spielergebnis ansehen', includeHidden: true });
    const scrollBefore = await page.evaluate(() => window.scrollY);
    expect((await reopen.boundingBox())!.y).toBeGreaterThan(570);

    if (dismissWith === 'Escape') await page.keyboard.press('Escape');
    else await result.getByRole('button', { name: 'Ergebnis schließen' }).click();

    await expect(result).toHaveCount(0);
    await expect(reopen).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
  });
}
