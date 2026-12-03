import { tokenize, type WikiArticle, type WikiToken } from './wikiland-engine';

/** Only tag names in this set can reach React; remote attributes and URLs never do. */
const ALLOWED = new Set(['p', 'div', 'span', 'section', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'blockquote', 'pre', 'code', 'b', 'strong', 'i', 'em', 'small', 'sub', 'sup', 'br', 'hr']);
const DISCARD = new Set(['script', 'style', 'link', 'meta', 'iframe', 'object', 'embed', 'svg', 'math', 'noscript', 'input', 'button', 'audio', 'video', 'figure', 'figcaption', 'table', 'sup', 'style']);
/** Page furniture around the running text: edit links, notes, captions, boxes, indexes. */
const SKIP_CLASSES = ['mw-editsection', 'reference', 'reflist', 'references', 'thumb', 'thumbcaption', 'infobox', 'navbox', 'hatnote', 'dablink', 'rellink', 'toc', 'metadata', 'noprint', 'gallery', 'mw-cite-backlink', 'sistersitebox', 'mw-empty-elt', 'normdaten', 'bildbeschreibung', 'sieheauch', 'hauptartikel', 'mw-references-wrap'];
/** From one of these headings on, only bibliography and link lists follow. */
const END_HEADINGS = new Set(['literatur', 'weblinks', 'einzelnachweise', 'anmerkungen', 'siehe auch', 'quellen', 'fußnoten', 'fussnoten', 'belege', 'nachweise', 'referenzen', 'einzelbelege', 'quellenangaben', 'normdaten']);
const headingText = (element: Element): string | null => {
  const heading = /^h[1-6]$/.test(element.tagName.toLowerCase()) ? element : element.classList.contains('mw-heading') ? element.querySelector('h1,h2,h3,h4,h5,h6') : null;
  return heading ? (heading.textContent ?? '').replace(/\[.*?\]/g, '').trim().toLowerCase() : null;
};
const isFurniture = (element: Element) => element.getAttribute('role') === 'navigation' || SKIP_CLASSES.some(name => element.classList.contains(name));

export type ArticleNode = { type: 'text'; tokens: WikiToken[] } | { type: 'element'; tag: string; children: ArticleNode[] };
export type FullWikiArticle = { article: WikiArticle; nodes: ArticleNode[] };

/** Fetch exactly the curated revision: the same puzzle must survive edits and reloads. */
export async function fetchWikipediaRevision(revision: number, signal?: AbortSignal, request: typeof fetch = fetch): Promise<{ title: string; html: string }> {
  const params = new URLSearchParams({ action: 'parse', oldid: String(revision), prop: 'text|revid', format: 'json', formatversion: '2', origin: '*' });
  const response = await request(`https://de.wikipedia.org/w/api.php?${params}`, { signal });
  if (!response.ok) throw new Error(`Wikipedia HTTP ${response.status}`);
  const data: unknown = await response.json();
  if (!data || typeof data !== 'object' || !('parse' in data)) throw new Error('Wikipedia returned no article.');
  const parsed = (data as { parse?: { title?: unknown; revid?: unknown; text?: unknown } }).parse;
  if (!parsed || parsed.revid !== revision || typeof parsed.title !== 'string' || typeof parsed.text !== 'string' || !parsed.text.trim()) throw new Error('Wikipedia returned an invalid revision.');
  return { title: parsed.title, html: parsed.text };
}

/** Parse in an inert template, then create a fresh, attribute-free allowlisted tree. */
export function prepareWikipediaArticle(base: WikiArticle, title: string, html: string, document: Document): FullWikiArticle {
  const template = document.createElement('template');
  template.innerHTML = html;
  const first = template.content.firstElementChild;
  const root = first?.classList.contains('mw-parser-output') && template.content.children.length === 1 ? first : template.content;
  const textParts: string[] = [];
  function convert(node: Node): ArticleNode[] {
    if (node.nodeType === 3) {
      const text = node.textContent ?? '';
      if (!text) return [];
      textParts.push(text);
      return [{ type: 'text', tokens: tokenize(text) }];
    }
    if (node.nodeType !== 1) return [];
    const element = node as Element;
    const tag = element.tagName.toLowerCase();
    // MediaWiki may represent formulas with MathML or an image. Preserve the
    // textual alternative as text, without loading remote resources.
    if (tag === 'math' || tag === 'img') {
      const alternative = tag === 'img' ? element.getAttribute('alt') : (element.getAttribute('aria-label') ?? element.querySelector('annotation')?.textContent ?? element.textContent);
      if (!alternative?.trim()) return [];
      textParts.push(alternative);
      return [{ type: 'text', tokens: tokenize(alternative) }];
    }
    if (DISCARD.has(tag) || isFurniture(element)) return [];
    const structural = new Set(['table', 'thead', 'tbody', 'tfoot', 'tr', 'ul', 'ol', 'dl']);
    const children = Array.from(element.childNodes).filter(child => !(structural.has(tag) && child.nodeType === 3 && !child.textContent?.trim())).flatMap(convert);
    if (!ALLOWED.has(tag)) return children;
    return [{ type: 'element', tag, children }];
  }
  const top = Array.from(root.childNodes).filter(node => node.nodeType !== 3 || !!node.textContent?.trim());
  const end = top.findIndex(node => node.nodeType === 1 && END_HEADINGS.has(headingText(node as Element) ?? ''));
  const nodes = (end >= 0 ? top.slice(0, end) : top).flatMap(convert);
  if (!textParts.some(text => /\p{L}/u.test(text))) throw new Error('Wikipedia returned an empty article.');
  return { article: { ...base, title, paragraphs: textParts }, nodes };
}
