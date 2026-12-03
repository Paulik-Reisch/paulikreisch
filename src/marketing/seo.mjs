// SEO and AEO for landing pages on lp.paulikreisch.de.
// Everything here is pure: validation of the per-LP settings, head/meta/JSON-LD rendering,
// the visible FAQ block, sitemap/robots/llms.txt text and the editor-facing audit.
import {MarketingError, HOSTS, text, https, image, slug} from './model.mjs';

export const SITE = Object.freeze({name: 'Paulik & Reisch', url: 'https://paulikreisch.de', icon: 'https://paulikreisch.de/favicon-32x32.png'});
export const INDEXABLE_ROBOTS = 'index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1';
export const NOINDEX_ROBOTS = 'noindex,nofollow';
export const PAGE_TOKEN = /\{\{page:([a-z0-9][a-z0-9-]{0,58}[a-z0-9]|[a-z0-9]|home)\}\}/g;
const MAX_PAGES = 11;
const MAX_CODE_CHARS = 250000;
const invalid = message => { throw new MarketingError(400, message); };
const array = (value, max, label) => { if (!Array.isArray(value) || value.length > max) invalid(`${label}: maximal ${max} Einträge.`); return value; };

/** Per-LP search settings. Indexing is opt-in: a missing record means "do not index". */
export function validateSeo(input) {
  if (input == null) input = {};
  if (typeof input !== 'object' || Array.isArray(input)) invalid('SEO-Einstellungen ungültig.');
  const faq = array(input.faq ?? [], 10, 'FAQ').map(item => {
    if (!item || typeof item !== 'object') invalid('FAQ-Eintrag ungültig.');
    return {q: text(item.q, 200, 'FAQ-Frage'), a: text(item.a, 1000, 'FAQ-Antwort')};
  });
  const ogImage = image(input.ogImage);
  const ogImageAlt = text(input.ogImageAlt, 200, 'Social-Bild Beschreibung', true);
  if (ogImage && !ogImageAlt) invalid('Social-Bild: Bildbeschreibung erforderlich.');
  return {
    index: input.index === true,
    title: text(input.title, 70, 'SEO-Titel', true),
    description: text(input.description, 200, 'Meta-Beschreibung', true),
    canonical: input.canonical ? https(input.canonical) : '',
    fallback: text(input.fallback, 3000, 'Fallback-Text', true),
    ogImage, ogImageAlt, faq,
  };
}

/** Extra pages of a custom-code LP. The start page is the LP's own code; these live at /<slug>/<page>. */
export function validatePages(input) {
  const pages = array(input ?? [], MAX_PAGES, 'Seiten');
  const seen = new Set();
  return pages.map(page => {
    if (!page || typeof page !== 'object' || !page.code || typeof page.code !== 'object') invalid('Seite: Code erforderlich.');
    const key = slug(page.slug);
    if (key === 'home') invalid('Seiten-URL "home" ist reserviert.');
    if (seen.has(key)) invalid('Seiten-URL doppelt.');
    seen.add(key);
    return {
      slug: key,
      title: text(page.title, 200, 'Seitentitel'),
      seoTitle: text(page.seoTitle, 70, 'SEO-Titel der Seite', true),
      seoDescription: text(page.seoDescription, 200, 'Meta-Beschreibung der Seite', true),
      fallback: text(page.fallback, 3000, 'Fallback-Text der Seite', true),
      code: {html: text(page.code.html, 100000, 'HTML'), css: text(page.code.css, 100000, 'CSS', true), js: text(page.code.js, 100000, 'JavaScript', true)},
    };
  });
}

/** Whole-LP guard rails: total code size and every {{page:x}} token must name an existing page. */
export function checkPages(doc) {
  const pages = doc.pages ?? [];
  const all = [doc.code, ...pages.map(p => p.code)];
  if (pages.length && all.reduce((sum, c) => sum + c.html.length + c.css.length + c.js.length, 0) > MAX_CODE_CHARS) invalid('Alle Seiten zusammen: maximal 250000 Zeichen Code.');
  const known = new Set(['home', ...pages.map(p => p.slug)]);
  for (const code of all) for (const source of [code.html, code.js]) for (const m of source.matchAll(PAGE_TOKEN)) if (!known.has(m[1])) invalid(`Seitenlink {{page:${m[1]}}} zeigt auf keine vorhandene Seite.`);
}

export const lpUrl = (doc, pageSlug = '') => `https://${HOSTS.lp}/${doc.slug}${pageSlug ? '/' + pageSlug : ''}`;

/** Resolve a page of a custom LP. Falsy or "home" is the start page. */
export function selectPage(doc, pageSlug) {
  if (!pageSlug || pageSlug === 'home') return {slug: '', title: doc.title, seoTitle: '', seoDescription: '', fallback: doc.seo?.fallback ?? '', code: doc.code, main: true};
  const page = (doc.pages ?? []).find(p => p.slug === pageSlug);
  if (!page) throw new MarketingError(404, 'Seite nicht gefunden.');
  return {...page, main: false};
}

/** Where a {{page:x}} token points. Previews navigate through the parent page, live pages use real URLs. */
export const resolvePageTokens = (source, resolve) => source.replace(PAGE_TOKEN, (_, key) => resolve(key === 'home' ? '' : key));

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const jsonLd = value => JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

/** True when a page of this LP may appear in search. Funnel steps after the first stay out of the index. */
export function pageIndexable(doc, pageSlug = '') {
  if (doc.kind !== 'lp' || !doc.seo?.index) return false;
  if (doc.mode === 'custom') return true;
  const first = doc.steps?.[0]?.slug;
  return !pageSlug || pageSlug === first;
}
export const robotsValue = (doc, {preview = false, pageSlug = ''} = {}) => preview ? NOINDEX_ROBOTS + ',noarchive' : pageIndexable(doc, pageSlug) ? INDEXABLE_ROBOTS : NOINDEX_ROBOTS;

/** Everything for <head> of a public or preview LP page. Ads keep their legacy head. */
export function seoHead(doc, {title, pageSlug = '', preview = false, publishedAt = null, pageSeo = null}) {
  if (doc.kind !== 'lp') return `<title>${esc(title)} | Paulik &amp; Reisch</title><meta name="robots" content="noindex,nofollow">`;
  const seo = doc.seo ?? {};
  const first = doc.mode !== 'custom' ? doc.steps?.[0]?.slug : '';
  const isMain = !pageSlug || pageSlug === 'home' || pageSlug === first;
  const own = isMain && seo.canonical ? seo.canonical : lpUrl(doc, isMain ? '' : pageSlug);
  const metaTitle = (isMain ? seo.title : pageSeo?.seoTitle) || pageSeo?.seoTitle || title;
  const description = (isMain ? seo.description : pageSeo?.seoDescription) || pageSeo?.seoDescription || seo.description || '';
  const robots = robotsValue(doc, {preview, pageSlug: isMain ? '' : pageSlug});
  const indexable = !preview && robots.startsWith('index');
  const parts = [`<title>${esc(metaTitle)}${metaTitle.includes('Paulik') ? '' : ' | Paulik &amp; Reisch'}</title>`, `<meta name="robots" content="${robots}">`];
  if (description) parts.push(`<meta name="description" content="${esc(description)}">`);
  if (indexable) parts.push(`<link rel="canonical" href="${esc(own)}">`);
  parts.push(doc.favicon ? `<link rel="icon" href="${esc(doc.favicon)}"><link rel="apple-touch-icon" href="${esc(doc.favicon)}">` : '<link rel="icon" href="/favicon.ico">');
  if (indexable) {
    const og = [['og:type', 'website'], ['og:site_name', SITE.name], ['og:locale', 'de_DE'], ['og:title', metaTitle], ['og:url', own]];
    if (description) og.push(['og:description', description]);
    if (seo.ogImage) og.push(['og:image', seo.ogImage], ['og:image:alt', seo.ogImageAlt]);
    for (const [k, v] of og) parts.push(`<meta property="${k}" content="${esc(v)}">`);
    parts.push(`<meta name="twitter:card" content="${seo.ogImage ? 'summary_large_image' : 'summary'}">`);
    const publisher = {'@type': 'Organization', '@id': SITE.url + '/#organization', name: SITE.name, url: SITE.url};
    const page = {'@type': 'WebPage', '@id': own + '#webpage', url: own, name: metaTitle, inLanguage: 'de-DE', isPartOf: {'@type': 'WebSite', '@id': SITE.url + '/#website', name: SITE.name, url: SITE.url, publisher: {'@id': publisher['@id']}}, publisher};
    if (description) page.description = description;
    if (seo.ogImage) page.primaryImageOfPage = {'@type': 'ImageObject', url: seo.ogImage, caption: seo.ogImageAlt};
    if (publishedAt) page.dateModified = publishedAt;
    const graph = [page];
    if (isMain && seo.faq?.length) graph.push({'@type': 'FAQPage', '@id': own + '#faq', url: own, mainEntity: seo.faq.map(item => ({'@type': 'Question', name: item.q, acceptedAnswer: {'@type': 'Answer', text: item.a}}))});
    if (!isMain) graph.push({'@type': 'BreadcrumbList', itemListElement: [{'@type': 'ListItem', position: 1, name: seo.title || doc.title || SITE.name, item: lpUrl(doc)}, {'@type': 'ListItem', position: 2, name: metaTitle, item: own}]});
    parts.push(`<script type="application/ld+json">${jsonLd({'@context': 'https://schema.org', '@graph': graph})}</script>`);
  }
  return parts.join('');
}

/** Visible FAQ. Same questions and answers as the structured data, so markup never promises hidden content. */
export function faqSection(doc) {
  const faq = doc.seo?.faq ?? [];
  if (doc.kind !== 'lp' || !faq.length) return '';
  return `<section class="faq" aria-labelledby="faq-heading"><h2 id="faq-heading">Häufige Fragen</h2>${faq.map(item => `<details><summary>${esc(item.q)}</summary><p>${esc(item.a).replace(/\n/g, '<br>')}</p></details>`).join('')}</section>`;
}
export const FAQ_CSS = '.faq{width:min(820px,100%);margin:0 auto;padding:48px 24px 8px}.faq h2{font:700 28px/1.2 Georgia,serif;margin:0 0 20px}.faq details{border-top:1px solid #d6d8cb;padding:14px 0}.faq summary{cursor:pointer;font-weight:600}.faq details p{margin:10px 0 0;max-width:none}';

/** Crawler-facing site files for lp.paulikreisch.de. Only published LPs with indexing switched on appear. */
export function indexedEntries(records) {
  const out = [];
  for (const record of records) {
    const doc = record.published?.document;
    if (!doc || doc.kind !== 'lp' || !doc.seo?.index) continue;
    const pages = doc.mode === 'custom'
      ? [{slug: '', title: doc.seo.title || doc.title, description: doc.seo.description}, ...(doc.pages ?? []).map(p => ({slug: p.slug, title: p.seoTitle || p.title, description: p.seoDescription}))]
      : [{slug: '', title: doc.seo.title || doc.steps[0].title, description: doc.seo.description}];
    for (const page of pages) if (page.slug || !doc.seo.canonical) out.push({url: lpUrl(doc, page.slug), title: page.title, description: page.description || '', lastmod: record.published.at, doc});
  }
  return out.sort((a, b) => a.url.localeCompare(b.url));
}
export function sitemapXml(records) {
  const rows = indexedEntries(records).map(e => `<url><loc>${esc(e.url)}</loc><lastmod>${esc(String(e.lastmod).slice(0, 10))}</lastmod></url>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${rows}</urlset>\n`;
}
export const robotsTxt = host => host === HOSTS.manager || host === HOSTS.ads ? 'User-agent: *\nDisallow: /\n' : `User-agent: *\nAllow: /\n\nSitemap: https://${HOSTS.lp}/sitemap.xml\n`;
export function llmsTxt(records) {
  const rows = indexedEntries(records).map(e => `- [${e.title.replace(/[[\]]/g, '')}](${e.url})${e.description ? ': ' + e.description.replace(/\s+/g, ' ') : ''}`);
  return `# ${SITE.name}: Landingpages\n\n> Aktuelle Landingpages der Bücher von Paulik & Reisch. Hauptseite: ${SITE.url}\n\n${rows.length ? rows.join('\n') : '- Derzeit keine zur Indexierung freigegebenen Landingpages.'}\n`;
}

const plain = html => html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

/** Editor audit of the saved draft. level: ok | warn | error. Errors block publishing with indexing on. */
export function seoAudit(doc) {
  if (doc.kind !== 'lp') throw new MarketingError(400, 'SEO-Check gibt es nur für Landingpages.');
  const seo = doc.seo ?? {}, checks = [], add = (level, id, label, detail = '') => checks.push({level, id, label, detail});
  const index = !!seo.index;
  add('ok', 'indexing', index ? 'Indexierung ist aktiv' : 'Indexierung ist aus', index ? 'Nach dem Freigeben dürfen Suchmaschinen die Seite aufnehmen.' : 'Die Seite sendet noindex. Zum Aktivieren den Schalter setzen und neu freigeben.');
  const tl = [...(seo.title || '')].length, dl = [...(seo.description || '')].length;
  if (!tl) add(index ? 'error' : 'warn', 'title', 'SEO-Titel fehlt', 'Ohne Titel nutzt die Seite die Überschrift.');
  else add(tl < 30 || tl > 60 ? 'warn' : 'ok', 'title', `SEO-Titel: ${tl} Zeichen`, tl > 60 ? 'Über 60 Zeichen wird er in Google oft gekürzt.' : tl < 30 ? 'Unter 30 Zeichen: Platz für das Hauptthema nutzen.' : '');
  if (!dl) add(index ? 'error' : 'warn', 'description', 'Meta-Beschreibung fehlt');
  else add(dl < 70 || dl > 160 ? 'warn' : 'ok', 'description', `Meta-Beschreibung: ${dl} Zeichen`, dl > 160 ? 'Über 160 Zeichen wird sie oft gekürzt.' : dl < 70 ? 'Unter 70 Zeichen: konkreter werden.' : '');
  add(seo.ogImage ? 'ok' : 'warn', 'og-image', seo.ogImage ? 'Social-Bild gesetzt' : 'Kein Social-Bild', 'Für Link-Vorschauen (WhatsApp, Social, KI-Assistenten).');
  add(doc.favicon ? 'ok' : 'warn', 'favicon', doc.favicon ? 'Eigenes Favicon gesetzt' : 'Kein eigenes Favicon', 'Es wird das Seiten-Icon von paulikreisch.de verwendet. Empfohlen: quadratisches PNG, mindestens 48 x 48 px.');
  const faq = seo.faq?.length ?? 0;
  add(faq >= 3 ? 'ok' : 'warn', 'faq', faq ? `${faq} FAQ-Einträge` : 'Keine FAQ', 'Klare Frage-Antwort-Paare helfen KI-Assistenten, die Seite korrekt zu zitieren. Google zeigt FAQ-Rich-Results nicht mehr an, der Nutzen liegt bei Antwortmaschinen und Lesern.');
  if (faq && seo.faq.some(i => [...i.a].length < 40)) add('warn', 'faq-short', 'Mindestens eine FAQ-Antwort ist sehr kurz', 'Antworten sollten in sich verständlich sein (ab ca. 40 Zeichen).');
  const pages = doc.mode === 'custom'
    ? [{slug: '', label: 'Startseite', html: doc.code.html, seoTitle: seo.title, seoDescription: seo.description}, ...(doc.pages ?? []).map(p => ({slug: p.slug, label: '/' + p.slug, html: p.code.html, seoTitle: p.seoTitle, seoDescription: p.seoDescription}))]
    : [];
  for (const page of pages) {
    const h1 = (page.html.match(/<h1[\s>]/gi) ?? []).length, imgs = page.html.match(/<img\b[^>]*>/gi) ?? [], noAlt = imgs.filter(t => !/\salt\s*=/i.test(t)).length, words = plain(page.html).split(' ').filter(Boolean).length;
    add(h1 === 1 ? 'ok' : 'warn', 'h1:' + page.slug, `${page.label}: ${h1} Hauptüberschrift(en) (h1)`, h1 === 1 ? '' : 'Genau eine h1 pro Seite.');
    if (noAlt) add('warn', 'alt:' + page.slug, `${page.label}: ${noAlt} Bild(er) ohne alt-Text`);
    if (words < 120) add(index ? 'warn' : 'ok', 'thin:' + page.slug, `${page.label}: ca. ${words} Wörter Text`, 'Wenig lesbarer Text. Suchmaschinen und KI-Assistenten brauchen echten Text im HTML, nicht nur Bilder oder Skript-Inhalte.');
  }
  if (pages.length > 1) {
    const titles = pages.map(p => p.seoTitle).filter(Boolean), descriptions = pages.map(p => p.seoDescription).filter(Boolean);
    if (new Set(titles).size !== titles.length || new Set(descriptions).size !== descriptions.length) add('warn', 'duplicates', 'Doppelte SEO-Titel oder Beschreibungen', 'Jede Seite braucht einen eigenen Titel und eine eigene Beschreibung.');
    const missing = pages.slice(1).filter(p => !p.seoTitle || !p.seoDescription).length;
    if (index && missing) add('warn', 'page-seo', `${missing} Seite(n) ohne eigenen SEO-Titel oder Beschreibung`);
    const linked = new Set();
    for (const page of pages) for (const m of page.html.matchAll(PAGE_TOKEN)) linked.add(m[1]);
    const orphan = pages.slice(1).filter(p => !linked.has(p.slug)).map(p => '/' + p.slug);
    if (orphan.length) add('warn', 'orphans', 'Seiten ohne internen Link', `${orphan.join(', ')}: mit {{page:name}} verlinken, damit Besucher und Crawler sie finden.`);
  }
  if (doc.mode !== 'custom') add('ok', 'structure', 'Strukturierter Editor', 'Überschrift, Text und Bilder werden serverseitig als echtes HTML ausgeliefert. Weitere Funnel-Schritte bleiben bewusst außerhalb des Index.');
  else add('ok', 'delivery', 'Eigener Code', index ? 'Wird als eingebettete Seite geladen, die Google dem Elternlink zuordnet (indexifembedded).' : 'Bei aktiver Indexierung wird der Inhalt als eigene eingebettete Seite für Crawler bereitgestellt.');
  const errors = checks.filter(c => c.level === 'error').length, warns = checks.filter(c => c.level === 'warn').length;
  return {indexable: index && !errors, score: Math.max(0, 100 - errors * 20 - warns * 6), checks, urls: [lpUrl(doc), ...(doc.pages ?? []).map(p => lpUrl(doc, p.slug))]};
}

/** Publishing with indexing switched on needs the basics. */
export function seoPublicationCheck(doc) {
  if (doc.kind !== 'lp' || !doc.seo?.index) return;
  if (!doc.seo.title || !doc.seo.description) throw new MarketingError(409, 'Indexierung aktiv: SEO-Titel und Meta-Beschreibung ausfüllen.');
}
