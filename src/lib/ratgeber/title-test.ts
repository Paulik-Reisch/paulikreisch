/**
 * Title tests for the Ratgeber.
 *
 * The search title (metadata title) is the cheapest lever on click-through rate:
 * position and snippet stay, only the promise in the result changes. Every entry
 * below runs in two phases. Phase A is live since 2026-12-29; phase B takes over
 * on its `from` date without a deploy, because the article routes revalidate
 * hourly and read the active phase from the current date.
 *
 * Measurement: Search Console, per URL, one window per phase at a comparable
 * average position (clicks, impressions, CTR). The dates are chosen so that each
 * phase covers four full weeks. After the second window, keep the winner as the
 * only phase and delete the loser here; keep `docs/ratgeber-cluster.md` in sync.
 *
 * Google cannot be split per visitor: it shows one title per URL, so a randomized
 * per-visitor split would be unmeasurable in GSC. Phases in time are the honest
 * variant of an A/B test for titles.
 */
export type GuideTitlePhase = { title: string; from: string };

export const guideTitleTests: Record<string, GuideTitlePhase[]> = {
  '/ratgeber/beamtendeutsch/aktenzeichen-verstehen': [
    { title: 'Aktenzeichen verstehen: X-123/45 ist kein Geheimcode', from: '2026-12-29' },
    { title: 'Aktenzeichen verstehen: So finden Sie Ihren Vorgang', from: '2027-01-26' },
  ],
  '/ratgeber/geschenk-lehrer/duerfen-lehrer-geschenke-annehmen': [
    { title: 'Lehrergeschenke: Warum es keine Eurogrenze gibt', from: '2026-12-29' },
    { title: 'Dürfen Lehrkräfte Geschenke annehmen? Was wirklich gilt', from: '2027-01-26' },
  ],
  '/ratgeber/deutsche-sprache/palindrome-worte': [
    { title: 'Palindrome: Otto, Anna, Rentner und der Trick dahinter', from: '2026-12-29' },
    { title: 'Palindrome: Warum „Rentner“ rückwärts noch stimmt', from: '2027-01-26' },
  ],
  '/ratgeber/etikette/suppe-loeffeln-etikette': [
    { title: 'Suppe löffeln: Darf man den Teller schräg halten?', from: '2026-12-29' },
    { title: 'Suppe löffeln ohne Peinlichkeit: die einfachen Regeln', from: '2027-01-26' },
  ],
  '/ratgeber/abiturgeschenk/wie-viel-geld-zum-abi': [
    { title: 'Wie viel Geld zum Abi schenken? So entscheiden andere', from: '2026-12-29' },
    { title: 'Abi-Geschenk in Geld: Wie viel ist zu viel?', from: '2027-01-26' },
  ],
  '/ratgeber/deutsche-sprache/wortspiele-beispiele': [
    { title: 'Wortspiele: 7 frische Beispiele mit Bauplan', from: '2026-12-29' },
    { title: 'Wortspiele bauen: 5 Mechanismen, 7 Beispiele', from: '2027-01-26' },
  ],
};

/** The title of the phase that is active on `now`; the fallback outside a test. */
export function activeGuideTitle(path: string, fallback: string, now = new Date()): string {
  const phases = guideTitleTests[path];
  if (!phases?.length) return fallback;
  const today = now.toISOString().slice(0, 10);
  return [...phases].reverse().find(phase => today >= phase.from)?.title ?? fallback;
}
