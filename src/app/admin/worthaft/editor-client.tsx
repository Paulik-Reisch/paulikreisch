'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { previewWorthaftListEdit } from '@/lib/worthaft-editor-model';
import { getWorthaftWordIndex } from '@/lib/worthaft-daily-word';
import { addWords, removeWords, shuffleWords, type ListToolResult } from '@/lib/worthaft-list-tools';
import type { SuggestionDecision } from '@/lib/worthaft-suggestion-resolution';
import type { EditorResult, ModerationEntry, ModerationKind, ModerationPage, SaveListsRequest, WorthaftListSnapshot } from '@/lib/worthaft-editor-service';

type Props = {
  initial: WorthaftListSnapshot;
  date: string;
  readOnly?:boolean;
  saveLists: (request: SaveListsRequest) => Promise<EditorResult>;
  reloadLists: () => Promise<WorthaftListSnapshot>;
  loadModeration: (kind: ModerationKind, cursor: string | null) => Promise<ModerationPage>;
  dismissEntry: (kind: ModerationKind, id: string, revision: string) => Promise<EditorResult>;
  resolveSuggestion: (kind: ModerationKind, id: string, revision: string, decision: SuggestionDecision, acknowledgeSchedule: boolean) => Promise<EditorResult>;
  fixture?: boolean;
};
const parseText = (text: string) => text.split(/\r?\n/).map(word => word.trim()).filter(Boolean);
const panel = 'rounded-xl border bg-card p-4 sm:p-6';
const norm = (value: string) => value.trim().normalize('NFC').toLocaleLowerCase('de');

type ShuffleOptions = { pin?: { word: string; date: string } };

const describe = (verb: string, result: ListToolResult) => {
  const parts = [`${result.applied.length} ${verb}`];
  if (result.skipped.length) parts.push(`${result.skipped.length} übersprungen`);
  if (result.invalid.length) parts.push(`ungültig: ${result.invalid.join(', ')}`);
  return `${parts.join(', ')}. Noch nicht gespeichert.`;
};

// Wörter hinzufügen, entfernen und mischen. Wirkt nur auf den Entwurf; gespeichert wird über "Änderungen prüfen".
function ListTools({ value, onChange, disabled, shuffle }: { value: string; onChange: (value: string) => void; disabled: boolean; shuffle?: ShuffleOptions }) {
  const [input, setInput] = useState('');
  const [note, setNote] = useState('');
  const [keepToday, setKeepToday] = useState(true);
  const list = () => parseText(value);
  const apply = (verb: string, run: typeof addWords) => {
    const result = run(list(), input);
    if (result.applied.length) { onChange(result.words.join('\n')); setInput(''); }
    setNote(result.applied.length || result.invalid.length || result.skipped.length ? describe(verb, result) : 'Bitte Wörter eingeben.');
  };
  const mix = () => {
    onChange(shuffleWords(list(), { pin: keepToday ? shuffle?.pin : undefined }).join('\n'));
    setNote(keepToday && shuffle?.pin ? 'Gemischt, das heutige Wort bleibt. Noch nicht gespeichert.' : 'Gemischt. Noch nicht gespeichert.');
  };
  return <div className="mb-4 space-y-2">
    <div className="flex flex-wrap gap-2">
      <input type="text" value={input} onChange={e => { setInput(e.target.value); setNote(''); }} disabled={disabled} autoComplete="off" autoCapitalize="none" spellCheck={false}
        placeholder="Wörter, mit Komma getrennt" aria-label="Wörter hinzufügen oder entfernen"
        className="h-10 min-w-0 flex-1 basis-56 rounded-lg border bg-background px-3 font-mono text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-input" />
      <Button type="button" variant="outline" className="text-foreground" disabled={disabled || !input.trim()} onClick={() => apply('hinzugefügt', addWords)}>Hinzufügen</Button>
      <Button type="button" variant="outline" className="text-foreground" disabled={disabled || !input.trim()} onClick={() => apply('entfernt', removeWords)}>Entfernen</Button>
      {shuffle && <Button type="button" variant="outline" className="text-foreground" disabled={disabled} onClick={mix}>Mischen</Button>}
    </div>
    {shuffle?.pin && <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
      <input type="checkbox" checked={keepToday} onChange={e => setKeepToday(e.target.checked)} className="h-4 w-4 accent-current" />Heutiges Wort beim Mischen behalten
    </label>}
    {note && <p role="status" className="text-xs text-muted-foreground">{note}</p>}
  </div>;
}

// Liste mit Suche: springt zu einem Wort, setzt den Cursor dorthin, unterstreicht das Wort dezent
// (bis ins Feld geklickt wird) und scrollt es an die Unterkante, damit die Folgezeile nicht sichtbar ist.
function WordList({ id, label, searchLabel, value, onChange, disabled, shuffle, tools = true }: { id: string; label: string; searchLabel: string; value: string; onChange: (value: string) => void; disabled: boolean; shuffle?: ShuffleOptions; tools?: boolean }) {
  const [query, setQuery] = useState('');
  const [note, setNote] = useState('');
  const [mark, setMark] = useState<{ line: number; length: number } | null>(null);
  const [scroll, setScroll] = useState(0);
  const [metrics, setMetrics] = useState({ lineHeight: 24, padTop: 12, padLeft: 12 });
  const last = useRef({ query: '', index: -1 });
  const area = useRef<HTMLTextAreaElement>(null);
  const search = () => {
    const el = area.current;
    const needle = norm(query);
    if (!el || !needle) { setNote(''); return; }
    const lines = value.split('\n');
    const normalized = lines.map(norm);
    let hits = normalized.flatMap((line, i) => line === needle ? [i] : []);
    if (!hits.length) hits = normalized.flatMap((line, i) => line.includes(needle) ? [i] : []);
    if (!hits.length) { setNote('Nicht gefunden.'); setMark(null); last.current = { query: needle, index: -1 }; return; }
    const previous = last.current.query === needle ? last.current.index : -1;
    const line = hits.find(i => i > previous) ?? hits[0];
    last.current = { query: needle, index: line };
    const start = lines.slice(0, line).reduce((sum, entry) => sum + entry.length + 1, 0);
    const length = lines[line].replace(/\r$/, '').length;
    const style = window.getComputedStyle(el);
    const lineHeight = parseFloat(style.lineHeight) || 24;
    const padTop = parseFloat(style.paddingTop) || 0;
    setMetrics({ lineHeight, padTop, padLeft: parseFloat(style.paddingLeft) || 0 });
    const place = () => {
      // Unterkante der gefundenen Zeile = Unterkante des sichtbaren Bereichs
      el.scrollTop = Math.max(0, padTop + (line + 1) * lineHeight - el.clientHeight);
      setScroll(el.scrollTop);
    };
    el.focus({ preventScroll: true });
    el.setSelectionRange(start + length, start + length);
    place();
    requestAnimationFrame(place);
    el.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    setMark({ line, length });
    setNote(hits.length > 1 ? `Treffer ${hits.indexOf(line) + 1} von ${hits.length}. Erneut suchen für den nächsten.` : `Zeile ${line + 1} von ${lines.length}.`);
  };
  return <div>
    {tools && <ListTools value={value} onChange={onChange} disabled={disabled} shuffle={shuffle} />}
    <div className="mb-4">
      <form className="flex gap-2" onSubmit={e => { e.preventDefault(); search(); }}>
        <input type="search" value={query} onChange={e => { setQuery(e.target.value); setNote(''); }} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="Wort suchen" aria-label={searchLabel} className="h-10 min-w-0 flex-1 rounded-lg border bg-background px-3 font-mono text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-input" />
        <Button type="submit" variant="outline" className="text-foreground">Suchen</Button>
      </form>
      {note && <p role="status" className="mt-2 text-xs text-muted-foreground">{note}</p>}
    </div>
    <div className="relative">
      <textarea ref={area} id={id} aria-label={label} spellCheck={false} value={value}
        onChange={e => { setMark(null); onChange(e.target.value); }}
        onScroll={e => setScroll(e.currentTarget.scrollTop)}
        onPointerDown={() => setMark(null)}
        disabled={disabled} className={`min-h-64 w-full rounded-lg border bg-background p-3 font-mono text-sm leading-6 ${mark ? 'focus-visible:outline-none' : 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-input'}`} />
      {mark && (() => {
        const top = metrics.padTop + mark.line * metrics.lineHeight - scroll + metrics.lineHeight - 6;
        const height = area.current?.clientHeight ?? 0;
        return top > 0 && top < height ? <span aria-hidden="true" className="pointer-events-none absolute border-b-2"
          style={{ borderColor: 'hsl(var(--input))', left: metrics.padLeft + 1, width: `${mark.length}ch`, top, height: 0 }} /> : null;
      })()}
    </div>
  </div>;
}

export function WorthaftEditor({ initial, date, saveLists, reloadLists, loadModeration, dismissEntry, resolveSuggestion, fixture = false,readOnly=false }: Props) {
  const [snapshot, setSnapshot] = useState(initial);
  const [words, setWords] = useState(initial.words.join('\n'));
  const [blocked, setBlocked] = useState(initial.antiWords.join('\n'));
  const [tab, setTab] = useState('words');
  const [acknowledge, setAcknowledge] = useState(false);
  const [confirmReload, setConfirmReload] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const candidate = useMemo(() => ({ words: parseText(words), antiWords: parseText(blocked) }), [words, blocked]);
  const preview = useMemo(() => {
    try { return { data: previewWorthaftListEdit(snapshot, candidate, date), error: '' }; }
    catch { return { data: null, error: 'Beide Listen brauchen mindestens ein Wort. Jedes Wort muss genau fünf deutsche Buchstaben haben.' }; }
  }, [snapshot, candidate, date]);
  // Heutiges Wort der gespeicherten Liste: bleibt beim Mischen an der Stelle, die das Datum auswählt.
  const pinWord = snapshot.words.length ? snapshot.words[getWorthaftWordIndex(snapshot.words.length, date)] : undefined;
  const dirty = words !== snapshot.words.join('\n') || blocked !== snapshot.antiWords.join('\n');
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const reset = (current: WorthaftListSnapshot) => {
    setSnapshot(current); setWords(current.words.join('\n')); setBlocked(current.antiWords.join('\n'));
    setAcknowledge(false); setPreviewOpen(false); setConfirmReload(false);
  };
  const change = (setter: (value: string) => void, value: string) => {
    setter(value); setPreviewOpen(false); setAcknowledge(false); setConfirmReload(false); setMessage('');
  };
  const reload = async () => {
    if (dirty && !confirmReload) { setConfirmReload(true); return; }
    setBusy(true);
    try { reset(await reloadLists()); setFailed(false); setMessage('Aktueller Stand geladen.'); }
    catch { setFailed(true); setMessage('Neuladen fehlgeschlagen. Dein Entwurf bleibt erhalten.'); }
    finally { setBusy(false); }
  };
  const save = async () => {
    if (!previewOpen || !preview.data?.changed || busy) return;
    setBusy(true); setMessage('');
    try {
      const result = await saveLists({ ...candidate, revision: snapshot.revision, acknowledgeSchedule: acknowledge });
      setFailed(!result.success); setMessage(result.message);
      if (result.success && result.snapshot) reset(result.snapshot);
    } catch { setFailed(true); setMessage('Speichern nicht bestätigt. Dein Entwurf bleibt erhalten. Bitte aktuellen Stand neu laden.'); }
    finally { setBusy(false); }
  };
  const draftBlock = (word: string) => {
    const normalized = word.trim().normalize('NFC').toLocaleLowerCase('de');
    if (!/^[a-zäöüß]{5}$/.test(normalized)) { setFailed(true); setMessage('Dieser Eintrag enthält kein gültiges fünfstelliges Wort.'); return; }
    if (candidate.antiWords.some(entry => entry.toLocaleLowerCase('de') === normalized)) {
      setFailed(false); setMessage('Das Wort steht bereits im Sperrlisten-Entwurf.');
    } else {
      change(setBlocked, [...candidate.antiWords, normalized].join('\n'));
      setFailed(false); setMessage('Zur Sperrliste vorgemerkt, noch nicht gespeichert. Lösungen werden nicht automatisch entfernt.');
    }
    setTab('blocked');
  };

  // Eine Entscheidung hat die Listen auf dem Server geändert: Entwurf nur ersetzen, wenn er nicht ungespeichert ist.
  const listsChanged = async () => {
    if (dirty) { setFailed(false); setMessage('Die Listen wurden geändert. Dein Entwurf ist veraltet: bitte verwerfen und den aktuellen Stand laden.'); return; }
    try { reset(await reloadLists()); } catch { setFailed(true); setMessage('Die Listen wurden geändert, konnten aber nicht neu geladen werden. Bitte „Aktuellen Stand laden“ drücken.'); }
  };
  return <div className="mx-auto max-w-5xl space-y-6">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div><p className="mb-1 text-xs font-semibold uppercase tracking-widest text-primary">Spielverwaltung</p>
        <h1 className="font-headline text-3xl font-bold tracking-tight sm:text-4xl">Worthaft</h1>
        <p className="mt-2 text-sm text-muted-foreground">Wörter pflegen, Sperrliste bearbeiten und Rückmeldungen prüfen.</p>
      </div>
    </header>
    {fixture && <p className="rounded-lg border bg-muted p-3 text-sm text-foreground">Synthetische Testdaten. Speichern verändert nur diese lokale Vorschau, keine echten Wörter oder Rückmeldungen.</p>}
    <Tabs value={tab} onValueChange={setTab}>
      <TabsList aria-label="Worthaft-Bereiche" className="grid w-full grid-cols-2 gap-1 sm:grid-cols-4">
        <TabsTrigger className="text-muted-foreground data-[state=active]:text-foreground" value="words">Wörter <span className="ml-1 text-xs opacity-70">{candidate.words.length}</span></TabsTrigger>
        <TabsTrigger className="text-muted-foreground data-[state=active]:text-foreground" value="blocked">Gesperrte Wörter <span className="ml-1 text-xs opacity-70">{candidate.antiWords.length}</span></TabsTrigger>
        <TabsTrigger className="text-muted-foreground data-[state=active]:text-foreground" value="feedback">Feedback</TabsTrigger><TabsTrigger className="text-muted-foreground data-[state=active]:text-foreground" value="suggestions">Vorschläge</TabsTrigger>
      </TabsList>
      <TabsContent value="words" className="mt-5">
        <section className={panel}><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Wörterliste</h2></div>
          <WordList id="worthaft-words" label="Wörterliste, ein Wort pro Zeile" searchLabel="In der Liste suchen" value={words} onChange={v => change(setWords, v)} disabled={busy} shuffle={{ pin: pinWord ? { word: pinWord, date } : undefined }} />
        </section>
      </TabsContent>
      <TabsContent value="blocked" className="mt-5">
        <section className={panel}><h2 className="mb-4 text-lg font-semibold">Gesperrte Wörter</h2>
          <WordList id="worthaft-blocked" label="Gesperrte Wörter, ein Wort pro Zeile" searchLabel="In der Sperrliste suchen" value={blocked} onChange={v => change(setBlocked, v)} disabled={busy} />
        </section>
      </TabsContent>
      <TabsContent value="feedback" className="mt-5"><ModerationPanel kind="feedback" load={loadModeration} review={dismissEntry} draftBlock={draftBlock} /></TabsContent>
      <TabsContent value="suggestions" className="mt-5"><ModerationPanel kind="suggestions" load={loadModeration} review={dismissEntry} draftBlock={draftBlock} resolve={resolveSuggestion} onListsChanged={listsChanged} readOnly={readOnly} /></TabsContent>
    </Tabs>
    {(tab === 'words' || tab === 'blocked') && <section className={panel} aria-label="Listenänderungen">
      <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted-foreground">{dirty ? 'Ungespeicherter Entwurf' : 'Keine ungespeicherten Änderungen'}</p>
        <div className="admin-actions w-full sm:w-auto"><Button variant="outline" className="text-foreground" onClick={reload} disabled={busy}>{confirmReload ? 'Entwurf verwerfen und laden' : 'Aktuellen Stand laden'}</Button>
          <Button onClick={() => { setPreviewOpen(true); setMessage(''); }} disabled={busy || !dirty}>Änderungen prüfen</Button></div>
      </div>
      {confirmReload && <p role="alert" className="mt-3 text-sm text-amber-800 dark:text-amber-200">Erneuter Klick verwirft deinen ungespeicherten Entwurf. Es wird nichts gespeichert.</p>}
      {previewOpen && <div className="mt-5 space-y-4 border-t pt-5">
        <h2 className="text-lg font-semibold">Vor dem Speichern</h2>
        {preview.error ? <p role="alert" className="text-sm text-red-700 dark:text-red-300">{preview.error}</p> : preview.data && <>
          <div className="grid gap-3 sm:grid-cols-2"><ChangeCard title="Wörter" changes={preview.data.wordChanges} /><ChangeCard title="Sperrliste" changes={preview.data.blockedChanges} /></div>
          {!!preview.data.overlap.length && <p className="rounded-lg border border-amber-400 p-3 text-sm">In beiden Listen: {preview.data.overlap.join(', ')}. Diese Überschneidung wird nicht automatisch korrigiert.</p>}
          {preview.data.scheduleMayChange && <label className="flex cursor-pointer items-start gap-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">
            <input type="checkbox" checked={acknowledge} onChange={e => setAcknowledge(e.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-amber-600" />
            <span>Ich bestätige: Diese Änderung kann die künftige Tageswortfolge ändern.</span>
          </label>}
          <div className="flex flex-wrap gap-3"><Button onClick={save} disabled={readOnly || busy || !preview.data.changed || (preview.data.scheduleMayChange && !acknowledge)}>{busy ? 'Wird gespeichert …' : 'Listen jetzt speichern'}</Button><Button variant="ghost" className="text-foreground" disabled={busy} onClick={() => setPreviewOpen(false)}>Zurück zum Entwurf</Button></div>
          <p className="text-xs text-muted-foreground">Beide Listen werden auf konkurrierende Änderungen geprüft. Der Spielcache wird erst nach erfolgreicher Speicherung geleert.</p>
        </>}
      </div>}
    </section>}
    {message && <p role={failed ? 'alert' : 'status'} className={`rounded-lg border p-4 text-sm ${failed ? 'border-red-400 bg-red-50 text-red-950 dark:bg-red-950/30 dark:text-red-100' : 'bg-muted'}`}>{message}</p>}
  </div>;
}

function ChangeCard({ title, changes }: { title: string; changes: ReturnType<typeof previewWorthaftListEdit>['wordChanges'] }) {
  return <div className="rounded-lg bg-muted/60 p-4 text-sm"><h3 className="font-semibold">{title}: {changes.beforeCount} → {changes.afterCount}</h3>
    <p className="mt-2 break-words">Neu: {changes.added.join(', ') || 'keine'}</p><p className="mt-1 break-words">Entfernt: {changes.removed.join(', ') || 'keine'}</p>
    <p className="mt-1">Reihenfolge/Anzahl: {changes.orderChanged ? 'geändert' : 'unverändert'}</p>
    {!!changes.duplicates.length && <p className="mt-2 break-words font-medium">Doppelte Einträge bleiben erhalten: {changes.duplicates.join(', ')}</p>}
  </div>;
}

function ModerationPanel({ kind, load, review, draftBlock, resolve, onListsChanged, readOnly = false }: { kind: ModerationKind; load: Props['loadModeration']; review: Props['dismissEntry']; draftBlock: (word: string) => void; resolve?: Props['resolveSuggestion']; onListsChanged?: () => void; readOnly?: boolean }) {
  const [page, setPage] = useState<ModerationPage | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [history, setHistory] = useState<(string | null)[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setBusy(true);
    setLoadFailed(false);
    void load(kind, null).then(result => {
      if (active) { setPage(result); setCursor(null); setHistory([]); }
    }).catch(() => {
      if (active) { setLoadFailed(true); setMessage('Laden fehlgeschlagen. Bitte erneut versuchen.'); }
    }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [kind, load]);
  const fetchPage = async (next: string | null, mode: 'next' | 'back' | 'reload') => {
    setBusy(true); setMessage('');
    try {
      const result = await load(kind, next);
      setPage(result);
      setLoadFailed(false);
      if (mode === 'next') setHistory([...history, cursor]);
      if (mode === 'back') setHistory(history.slice(0, -1));
      setCursor(next);
    } catch { setLoadFailed(true); setMessage('Laden fehlgeschlagen. Die vorhandenen Einträge bleiben sichtbar.'); }
    finally { setBusy(false); }
  };
  const mark = async (id: string, revision: string) => {
    setBusy(true);
    try {
      const result = await review(kind, id, revision); setMessage(result.message);
      if (result.success) setPage(current => current ? { ...current, entries: current.entries.filter(entry => entry.id !== id) } : current);
    } catch { setMessage('Markieren nicht bestätigt. Bitte die Seite neu laden.'); }
    finally { setBusy(false); }
  };
  const [confirming, setConfirming] = useState<string | null>(null);
  // Akzeptieren/Sperren: Listenänderung und Löschen des Vorschlags passieren auf dem Server in einer Transaktion.
  const decide = async (entry: ModerationEntry, decision: SuggestionDecision) => {
    if (!resolve) return;
    const needsAck = decision === 'accept' && entry.shouldExist === true;
    if (needsAck && confirming !== entry.id) { setConfirming(entry.id); setMessage(''); return; }
    setBusy(true); setConfirming(null);
    try {
      const result = await resolve(kind, entry.id, entry.revision, decision, needsAck); setMessage(result.message);
      if (result.success) {
        setPage(current => current ? { ...current, entries: current.entries.filter(item => item.id !== entry.id) } : current);
        onListsChanged?.();
      }
    } catch { setMessage('Nicht bestätigt. Bitte die Seite neu laden, bevor du es erneut versuchst.'); }
    finally { setBusy(false); }
  };
  const entries = page?.entries ?? [];
  return <section className={panel}>
    <h2 className="mb-5 text-lg font-semibold">{kind === 'feedback' ? 'Rückmeldungen prüfen' : 'Wortvorschläge prüfen'}</h2>
    {busy && !page && <p role="status" className="text-sm text-muted-foreground">Einträge werden geladen …</p>}
    {loadFailed && <Button variant="outline" disabled={busy} onClick={() => fetchPage(cursor, 'reload')}>Erneut versuchen</Button>}
    {page && <>
      <div className="space-y-3">{!entries.length && <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">{page.entries.length ? 'Keine passenden Einträge auf dieser Seite.' : 'Auf dieser Seite sind keine Einträge vorhanden.'}</p>}
        {entries.map(entry => <article key={entry.id} className="rounded-lg border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-mono font-semibold uppercase">{entry.word}</h3></div>
          <p className="mt-2 break-words text-sm">{entry.detail}</p><p className="mt-1 text-xs text-muted-foreground">Spieltag: {entry.date || 'nicht angegeben'}</p>
          {resolve ? <>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button size="sm" disabled={busy || readOnly || entry.shouldExist === null} onClick={() => decide(entry, 'accept')}>{confirming === entry.id ? 'Bestätigen' : 'Akzeptieren'}</Button>
              <Button size="sm" variant="outline" className="text-foreground" disabled={busy || readOnly} onClick={() => decide(entry, 'block')}>Sperren</Button>
              <Button size="sm" variant="ghost" className="text-foreground" disabled={busy} onClick={() => mark(entry.id, entry.revision)}>Löschen</Button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">{confirming === entry.id ? 'Das Wort kommt ans Ende der Wörterliste. Die künftige Tageswortfolge kann sich ändern, das heutige Wort bleibt.' : entry.shouldExist === true ? 'Akzeptieren: ins Wörterbuch aufnehmen. Sperren: auf die Sperrliste.' : entry.shouldExist === false ? 'Akzeptieren und Sperren: auf die Sperrliste.' : 'Unklarer Vorschlag: nur Sperren oder Löschen.'} Der Vorschlag verschwindet danach aus der Liste.</p>
          </> : <div className="mt-4 flex flex-wrap gap-2"><Button size="sm" variant="outline" className="text-foreground" disabled={busy} onClick={() => mark(entry.id, entry.revision)}>Löschen</Button><Button size="sm" variant="ghost" className="text-foreground" disabled={busy} onClick={() => draftBlock(entry.word)}>Sperren vormerken</Button></div>}
        </article>)}
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-muted-foreground">{page.entries.length} geladen · {entries.length} angezeigt</p><div className="flex flex-wrap gap-2"><Button variant="outline" className="text-foreground" disabled={busy || !history.length} onClick={() => fetchPage(history[history.length - 1], 'back')}>Zurück</Button><Button variant="outline" className="text-foreground" disabled={busy || !page.nextCursor} onClick={() => fetchPage(page.nextCursor, 'next')}>Nächste Seite</Button></div></div>
    </>}
    {message && <p role="status" className="mt-4 rounded-lg bg-muted p-3 text-sm">{message}</p>}
  </section>;
}
