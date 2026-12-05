'use client';

import { createElement, memo, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowUpRight, Flag, Lightbulb, Share2 } from 'lucide-react';
import { WikipediaIcon } from '@/components/ui/icons/wikipedia-icon';
import { GameHeader, GameSettingsButton } from '@/components/games/game-chrome';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { applyHint, berlinDate, canonKey, countLetters, createDailyGame, getArticle, getGuessHits, getGuessMatchKeys, hasValidHints, isRevealed, isWon, normalizeWord, starterOccurrences, submitGuess, tokenize, upgradeLegacyGame, type WikiGame, type WikiToken } from '@/lib/wikiland-engine';
import { loadWikiGame, migrateLegacyWikiGame, saveWikiGame, wikiDayKey } from '@/lib/wikiland-storage';
import { fetchWikipediaRevision, prepareWikipediaArticle, type ArticleNode, type FullWikiArticle } from '@/lib/wikiland-wikipedia';
import mobileDialog from '@/components/games/mobile-game-dialog.module.css';
import styles from './wikiland.module.css';

const SECTION_BATCH = 30;

async function fetchLemmas(id: string, signal: AbortSignal): Promise<Record<string, string> | undefined> {
  try {
    const response = await fetch(`/wikiland-lemmas/${id}.json`, { signal });
    if (!response.ok) return undefined;
    const data: unknown = await response.json();
    return data && typeof data === 'object' && !Array.isArray(data) ? data as Record<string, string> : undefined;
  } catch { return undefined; }
}

function clock(seconds: number) {
  return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
}

function renderTokens(tokens: WikiToken[], game: WikiGame, article: FullWikiArticle['article'], highlight: Set<string>, inTitle = false, starters?: Set<WikiToken>) {
  return tokens.map((token, index) => {
    const found = isRevealed(token, game, inTitle, article);
    if (starters?.has(token) || found) {
      const highlighted = token.word && found && highlight.has(canonKey(article, token.key));
      return <span key={index} data-wiki-hit={highlighted || undefined} className={highlighted ? styles.highlight : undefined}>{token.text}</span>;
    }
    const length = countLetters(token.text);
    return <span key={index} className={styles.redacted} style={{ width: `${length}ch` }} role="img" aria-label={`Verborgenes Wort, ${length} Buchstaben`}><span aria-hidden="true">{length}</span></span>;
  });
}

function renderNode(node: ArticleNode, index: number, game: WikiGame, article: FullWikiArticle['article'], highlight: Set<string>, starters: Set<WikiToken>): React.ReactNode {
  if (node.type === 'text') return <span key={index}>{renderTokens(node.tokens, game, article, highlight, false, starters)}</span>;
  if (node.tag === 'br' || node.tag === 'hr') return createElement(node.tag, { key: index });
  return createElement(node.tag, { key: index }, node.children.map((child, childIndex) => renderNode(child, childIndex, game, article, highlight, starters)));
}

function matchingSections(full: FullWikiArticle, title: WikiToken[], word: string) {
  const keys = getGuessMatchKeys(full.article, word);
  const sections: number[] = [];
  function addMatches(tokens: WikiToken[], section: number) {
    for (const token of tokens) {
      if (token.word && keys.has(canonKey(full.article, token.key))) sections.push(section);
    }
  }
  function visit(node: ArticleNode, section: number) {
    if (node.type === 'text') addMatches(node.tokens, section);
    else node.children.forEach(child => visit(child, section));
  }
  addMatches(title, -1);
  full.nodes.forEach(visit);
  return sections;
}

// Timer updates must not rebuild the potentially enormous article DOM every second.
const ArticleBody = memo(function ArticleBody({ full, game, highlight, limit, onMore }: { full: FullWikiArticle; game: WikiGame; highlight: string; limit: number; onMore: () => void }) {
  const article = full.article;
  const keys = highlight ? getGuessMatchKeys(article, highlight) : new Set<string>();
  const { date, starterReveal } = game;
  const starters = useMemo(() => {
    const tokens: WikiToken[] = [];
    function collect(node: ArticleNode) {
      if (node.type === 'text') tokens.push(...node.tokens);
      else node.children.forEach(collect);
    }
    full.nodes.forEach(collect);
    return starterOccurrences(date, starterReveal, article, tokens);
  }, [date, starterReveal, article, full.nodes]);
  return <><p className={styles.category}>Thema: {article.category}</p><h2 className={styles.articleTitle}>{renderTokens(tokenize(article.title), game, article, keys, true)}</h2><div className={styles.wikiContent}>{full.nodes.slice(0, limit).map((node, index) => renderNode(node, index, game, article, keys, starters))}</div>{limit < full.nodes.length && <button className={styles.secondary} type="button" onClick={onMore}>Weitere Abschnitte anzeigen</button>}{(isWon(game, article) || game.givenUp) && <a href={article.sourceUrl} target="_blank" rel="noreferrer" className={styles.original}>Wikipedia-Artikel öffnen <ArrowUpRight size={16} aria-hidden="true" /></a>}</>;
}, (a, b) => a.full === b.full && a.game.guesses === b.game.guesses && a.game.hints === b.game.hints && a.game.givenUp === b.game.givenUp && a.game.legacyWon === b.game.legacyWon && a.game.date === b.game.date && a.game.starterReveal === b.game.starterReveal && a.highlight === b.highlight && a.limit === b.limit);

export default function WikilandPage() {
  const [game, setGame] = useState<WikiGame | null>(null);
  const gameRef = useRef(game);
  const [input, setInput] = useState('');
  const [loaded, setLoaded] = useState<{ id: string; date: string; full: FullWikiArticle } | null>(null);
  const [loadError, setLoadError] = useState<'network' | 'invalid' | null>(null);
  const [retry, setRetry] = useState(0);
  const [limit, setLimit] = useState(SECTION_BATCH);
  const [message, setMessage] = useState('');
  const [storageFailed, setStorageFailed] = useState(false);
  const [visible, setVisible] = useState(true);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [sourceOpen, setSourceOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [sort, setSort] = useState<'recent' | 'hits'>('recent');
  const [highlight, setHighlight] = useState('');
  const [jump, setJump] = useState<{ word: string; occurrence: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const helpButton = useRef<HTMLButtonElement>(null);
  const giveUpButton = useRef<HTMLButtonElement>(null);
  const sourceButton = useRef<HTMLButtonElement>(null);
  const articleRef = useRef<HTMLElement>(null);
  const full = game && loaded?.id === game.puzzleId && loaded.date === game.date ? loaded.full : null;
  const article = full?.article;
  const ready = !!article;
  const won = game && article ? isWon(game, article) : false;
  const finished = won || !!game?.givenUp;
  const gameId = game ? `${game.date}:${game.puzzleId}` : '';
  const titleTokens = useMemo(() => article ? tokenize(article.title) : [], [article]);
  const paragraphs = useMemo(() => article?.paragraphs.map(tokenize) ?? [], [article]);
  const guessedWords = game?.guesses;
  const guesses = useMemo(() => {
    if (!article || !guessedWords) return [];
    const entries = guessedWords.map((word, index) => ({ word, number: index + 1, hits: getGuessHits(article, word) })).reverse();
    return sort === 'hits' ? entries.sort((a, b) => b.hits - a.hits || b.number - a.number) : entries;
  }, [article, guessedWords, sort]);

  useEffect(() => {
    const controller = new AbortController();
    const migrationTimeout = window.setTimeout(() => controller.abort(), 3000);
    let active = true;
    let activeDate = berlinDate();
    let initialReady = false;
    const local = loadWikiGame(activeDate);
    if (local) setGame(local);

    void migrateLegacyWikiGame(controller.signal).then(legacy => {
      if (!active) return;
      initialReady = true;
      const date = berlinDate();
      activeDate = date;
      const compatible = legacy.find(save => save.mode === 'daily' && save.date === date);
      setGame(current => current?.date === date ? current : loadWikiGame(date) ?? compatible ?? createDailyGame(date));
    }).finally(() => window.clearTimeout(migrationTimeout));

    function checkDate() {
      if (!initialReady) return;
      const date = berlinDate();
      if (date === activeDate) return;
      activeDate = date;
      setGame(loadWikiGame(date) ?? createDailyGame(date));
      setInput('');
      setMessage('');
      setHighlight('');
      setJump(null);
      setPending(false);
      setStorageFailed(false);
    }

    function onVisibility() {
      setVisible(!document.hidden);
      if (!document.hidden) checkDate();
    }

    function onStorage(event: StorageEvent) {
      if (event.key !== wikiDayKey(activeDate) || !event.newValue) return;
      const saved = loadWikiGame(activeDate);
      if (!saved) return;
      setGame(current => {
        if (!current || current.date !== saved.date) return current;
        const guesses = new Set(saved.guesses);
        const hints = new Set(saved.hints);
        if (!current.guesses.every(word => guesses.has(word)) || !current.hints.every(word => hints.has(word))) return current;
        if ((current.givenUp && !saved.givenUp) || (current.legacyWon && !saved.legacyWon)) return current;
        return { ...saved, elapsed: Math.max(current.elapsed, saved.elapsed) };
      });
    }

    onVisibility();
    const midnight = window.setInterval(checkDate, 1000);
    window.addEventListener('focus', checkDate);
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(migrationTimeout);
      window.clearInterval(midnight);
      window.removeEventListener('focus', checkDate);
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(() => { gameRef.current = game; }, [game]);
  const puzzleId = game?.puzzleId;
  const puzzleDate = game?.date;
  useEffect(() => {
    if (!puzzleId || !puzzleDate) return;
    const base = getArticle(puzzleId);
    if (!base) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    let active = true;
    setLoaded(null);
    setLoadError(null);
    setLimit(SECTION_BATCH);
    // Word forms are optional: without the table only exact words match.
    const lemmas = fetchLemmas(base.id, controller.signal);
    fetchWikipediaRevision(base.revisionId, controller.signal).then(async ({ title, html }) => {
      const full = prepareWikipediaArticle({ ...base, lemmas: await lemmas }, title, html, document);
      const current = gameRef.current;
      if (!active || current?.puzzleId !== puzzleId || current.date !== puzzleDate) return;
      if (!hasValidHints(current, full.article, base)) throw new Error('invalid-save');
      if (!current.revisionAware) setGame(upgradeLegacyGame(current));
      setLoaded({ id: base.id, date: puzzleDate, full });
    }).catch((error: unknown) => { if (active) setLoadError(error instanceof Error && error.message === 'invalid-save' ? 'invalid' : 'network'); }).finally(() => window.clearTimeout(timeout));
    return () => { active = false; controller.abort(); window.clearTimeout(timeout); };
  }, [puzzleId, puzzleDate, retry]);

  useEffect(() => {
    if (!gameId || !ready || finished || !visible || rulesOpen || sourceOpen || pending) return;
    const timer = window.setInterval(() => setGame(current => current ? { ...current, elapsed: current.elapsed + 1 } : current), 1000);
    return () => window.clearInterval(timer);
  }, [gameId, ready, finished, visible, rulesOpen, sourceOpen, pending]);

  useEffect(() => {
    if (game && ready) setStorageFailed(!saveWikiGame(game));
  }, [game, ready]);

  useEffect(() => {
    if (!jump) return;
    // The matching section may have been mounted by the same click.
    articleRef.current?.querySelectorAll('[data-wiki-hit]')[jump.occurrence]?.scrollIntoView({ block: 'center', behavior: 'instant' });
  }, [jump]);

  function jumpToGuess(word: string, hits: number) {
    setHighlight(word);
    if (!full || !hits) {
      setJump(null);
      return;
    }
    const sections = matchingSections(full, titleTokens, word);
    if (!sections.length) return;
    const occurrence = jump?.word === word ? (jump.occurrence + 1) % sections.length : 0;
    const requiredLimit = Math.ceil((sections[occurrence] + 1) / SECTION_BATCH) * SECTION_BATCH;
    setLimit(value => Math.max(value, requiredLimit));
    setJump({ word, occurrence });
  }

  function guess(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!game || game.date !== berlinDate() || !article || finished) return;
    const result = submitGuess(game, input, article);
    if (result.outcome === 'invalid') {
      setMessage('Gib ein einzelnes Wort oder den vollständigen Titel ein.');
      inputRef.current?.select();
      return;
    }
    if (result.outcome === 'duplicate') {
      setMessage('Dieses Wort ist bereits aufgedeckt oder wurde schon versucht. Es zählt nicht erneut.');
      inputRef.current?.select();
      return;
    }
    if (result.outcome === 'finished') return;
    setGame(result.game);
    setHighlight(normalizeWord(input));
    setJump(null);
    setInput('');
    setMessage(isWon(result.game, article) ? 'Titel gefunden! Der Artikel ist aufgedeckt.' : result.hits ? `${result.hits} Treffer. Die passenden Wörter sind aufgedeckt.` : 'Kein Treffer. Versuch ein anderes Wort.');
    inputRef.current?.focus();
  }

  function hint() {
    if (!game || game.date !== berlinDate() || !article || finished) return;
    const next = applyHint(game, article);
    setGame(next);
    const key = next.hints.length > game.hints.length ? next.hints[next.hints.length - 1] : '';
    const revealed = [...titleTokens, ...paragraphs.flat()].find(token => token.word && canonKey(article, token.key) === key)?.text;
    setHighlight(key);
    setJump(null);
    setMessage(isWon(next, article) ? 'Titel gefunden! Der Artikel ist aufgedeckt.' : revealed ? `Hinweis: „${revealed}“ wurde im Artikel aufgedeckt.` : 'Es gibt kein weiteres verborgenes Wort.');
  }

  async function share() {
    if (!game) return;
    const text = `Wikiland · ${game.date}\n${won ? 'Titel gefunden' : 'Artikel aufgedeckt'} · ${game.guesses.length} Versuche · ${game.hints.length} Hinweise · ${clock(game.elapsed)}\nhttps://paulikreisch.de/wikiland`;
    try {
      await navigator.clipboard.writeText(text);
      setMessage('Dein Ergebnis ist kopiert – ohne die Lösung zu verraten.');
    } catch {
      setMessage('Kopieren ist in diesem Browser nicht möglich.');
    }
  }


  return (
    <div className={styles.page}>
      <GameHeader title="Wikiland" icon={<WikipediaIcon />}>
        <GameSettingsButton ref={helpButton} onClick={() => setRulesOpen(true)} />
      </GameHeader>

      <main className={styles.main}>
        <div className={styles.layout}>
          <section className={styles.controls} aria-label="Wörter raten">
            {finished ? <div className={styles.result}>
              <h2>{won ? 'Titel gefunden!' : 'Artikel aufgedeckt'}</h2><p>{won ? 'Du hast das Rätsel gelöst.' : 'Beim nächsten Artikel geht’s weiter.'}</p>
              <button className={styles.primary} type="button" onClick={share}><Share2 size={17} aria-hidden="true" /> Ergebnis kopieren</button>
            </div> : <>
              <form onSubmit={guess} className={styles.form}>
                <label htmlFor="wiki-guess">Dein Wort</label>
                <div className={styles.inputRow}><input ref={inputRef} id="wiki-guess" type="text" maxLength={100} value={input} onChange={event => setInput(event.target.value)} placeholder="Wort oder vollständiger Titel" autoComplete="off" autoCapitalize="none" spellCheck={false} disabled={!game || !ready} /><button type="submit" disabled={!game || !ready || !input.trim()}>Raten</button></div>
              </form>
              <div className={styles.tools}><button type="button" onClick={hint} disabled={!game || !ready}><Lightbulb size={17} aria-hidden="true" /> Hinweis</button><button ref={giveUpButton} type="button" onClick={() => setPending(true)} disabled={!game || !ready}><Flag size={16} aria-hidden="true" /> Aufdecken</button></div>
            </>}
            <div className={styles.message} role="status" aria-live="polite" aria-atomic="true">{message}</div>
            {storageFailed && <p className={styles.storageNotice} role="status">Dein Fortschritt lässt sich gerade nicht speichern. Lass diesen Tab offen, damit Deine letzten Züge nicht verloren gehen.</p>}
            <details className={styles.history}>
              <summary>Wortverlauf <span>{guesses.length}</span></summary>
              <div className={styles.historyBody}>
                <label className={styles.sort}>Sortieren<select value={sort} onChange={event => setSort(event.target.value as 'recent' | 'hits')}><option value="recent">Neueste zuerst</option><option value="hits">Meiste Treffer</option></select></label>
                {guesses.length ? <ol className={styles.guessList}>{guesses.map(entry => <li key={entry.number}><span className={styles.guessNumber}>{entry.number}</span><button type="button" className={entry.hits ? styles.hitWord : styles.missWord} onClick={() => jumpToGuess(entry.word, entry.hits)}>{entry.word}</button><span className={`${styles.hitCount} ${entry.hits ? styles.hasHits : ''}`} aria-label={`${entry.hits} Treffer`}>{entry.hits}</span></li>)}</ol> : <p className={styles.emptyHistory}>Noch keine Versuche.</p>}
              </div>
            </details>
          </section>

          <article ref={articleRef} className={styles.article} aria-label="Verborgener Wikipedia-Artikel">
            {full && game ? <ArticleBody full={full} game={game} highlight={highlight} limit={limit} onMore={() => setLimit(value => value + SECTION_BATCH)} /> : loadError ? <div role="alert">{loadError === 'invalid' ? <p>Der gespeicherte Hinweis passt nicht zur Artikelversion. Der Spielstand wurde nicht überschrieben.</p> : <><p>Der Wikipedia-Artikel konnte nicht geladen werden. Dein Spielstand bleibt erhalten.</p><button type="button" className={styles.secondary} onClick={() => setRetry(value => value + 1)}>Erneut versuchen</button></>}</div> : <p className={styles.loading}>Der Wikipedia-Artikel wird geladen …</p>}
          </article>
        </div>

        <button ref={sourceButton} className={styles.sourceButton} type="button" onClick={() => setSourceOpen(true)}>Quelle &amp; Lizenz</button>
      </main>

      <Dialog open={rulesOpen} onOpenChange={setRulesOpen}>
        <DialogContent className={`${styles.dialog} ${mobileDialog.floating}`} onCloseAutoFocus={event => { event.preventDefault(); if (!pending) helpButton.current?.focus(); }}>
          <DialogHeader><DialogTitle className={styles.dialogTitle}>Wikiland-Einstellungen</DialogTitle><DialogDescription>Dein Tagesrätsel und die Spielregeln.</DialogDescription></DialogHeader>
            <div className={styles.stats}><div><strong>{game?.guesses.length ?? 0}</strong><span>Versuche</span></div><div><strong>{game?.hints.length ?? 0}</strong><span>Hinweise</span></div><div><strong>{game ? clock(game.elapsed) : '00:00'}</strong><span>Spielzeit</span></div></div>
          <details className={styles.helpDetails}><summary>So geht’s</summary>
            <ol className={styles.rules}><li><strong>Wörter aufdecken.</strong><p>Gib ein Wort ein. Alle passenden Stellen im Artikel werden sichtbar, und Du siehst die Anzahl der Treffer. Häufige Wörter, Zahlen, Satzzeichen und einige Stellen im Artikel sind schon offen.</p></li><li><strong>Den Titel finden.</strong><p>Decke alle verborgenen Wörter im Titel auf oder rate den vollständigen Titel auf einmal. Dann ist das Rätsel gelöst.</p></li><li><strong>Schreibweise zählt.</strong><p>Groß- und Kleinschreibung spielen keine Rolle. Ä/ae, ö/oe, ü/ue und ß/ss zählen gleich. Andere Wortformen musst Du einzeln versuchen. Doppelte Versuche zählen nicht erneut.</p></li></ol><p className={styles.ruleNote}>Ein Hinweis deckt ein Wort auf und wird mitgezählt. „Aufdecken“ beendet die Runde und zeigt die Lösung. Alle spielen dasselbe Rätsel. Ein neues erscheint um Mitternacht deutscher Zeit.</p>
          </details>
        </DialogContent>
      </Dialog>

      <Dialog open={sourceOpen} onOpenChange={setSourceOpen}><DialogContent className={styles.dialog} onCloseAutoFocus={event => { event.preventDefault(); sourceButton.current?.focus(); }}><DialogHeader><DialogTitle className={styles.dialogTitle}>Quelle &amp; Lizenz</DialogTitle><DialogDescription>Text: Wikipedia-Mitwirkende. Die feste Artikelversion wird für das Rätsel geschwärzt und vereinfacht dargestellt.</DialogDescription></DialogHeader><div className={styles.sourceLinks}><a href="https://creativecommons.org/licenses/by-sa/4.0/deed.de" target="_blank" rel="noreferrer">Creative Commons BY-SA 4.0</a>{article && <><a href={article.sourceUrl} target="_blank" rel="noreferrer">Wikipedia-Original öffnen (verrät die Lösung)</a><a href={`https://de.wikipedia.org/w/index.php?oldid=${article.revisionId}&action=history`} target="_blank" rel="noreferrer">Bearbeitungsgeschichte und Mitwirkende</a></>}<p>Wikipedia-Logo: Wikimedia / Nohat, Konzept Paullusmagnus. Unveränderte Grafik mit animiertem Lichtreflex.</p><a href="https://commons.wikimedia.org/wiki/File:Wikipedia-logo-v2.svg" target="_blank" rel="noreferrer">Logo-Quelle · CC BY-SA 3.0</a><p>Wikiland ist ein unabhängiges Spiel von Paulik &amp; Reisch, kein Angebot der Wikimedia Foundation.</p></div></DialogContent></Dialog>

      <AlertDialog open={pending} onOpenChange={setPending}>
        <AlertDialogContent className={styles.dialog} onCloseAutoFocus={event => { event.preventDefault(); (giveUpButton.current ?? helpButton.current)?.focus(); }}>
          <AlertDialogHeader><AlertDialogTitle>Den Artikel aufdecken?</AlertDialogTitle><AlertDialogDescription>Die Runde wird beendet und der vollständige Artikel sichtbar. Sie zählt als aufgedeckt, nicht als gelöst. Das nächste Rätsel erscheint morgen.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Weiterraten</AlertDialogCancel><AlertDialogAction onClick={() => {
            if (!game || game.date !== berlinDate()) return;
            setGame({ ...game, givenUp: true });
            setMessage('Der Artikel ist aufgedeckt.');
          }}>Artikel aufdecken</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
