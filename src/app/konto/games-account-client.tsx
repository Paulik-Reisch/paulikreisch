'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowLeft, ArrowUpToLine, Check, CircleAlert, Cloud, Gamepad2, HardDrive, LockKeyhole, RefreshCw, ShieldCheck } from 'lucide-react';
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import Link from 'next/link';
import { Logo } from '@/components/ui/logo';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { getGamesFirebase } from '@/lib/games-account/firebase';
import { readCloudSave, writeCloudSave, type CloudGameSave, type GameId } from '@/lib/games-account/cloud-saves';
import { getLocalGameSave, restoreLocalGameSave, validateLocalGameSave } from '@/lib/games-account/local-saves';
import { describeSave, isCurrentTransfer, previewTransfer, type SaveStatus, type TransferDirection, type TransferPreview } from './transfer-state';
import styles from './konto.module.css';

const games = [
  { id: 'worthaft', name: 'Worthaft', href: '/worthaft', about: 'Abgeschlossene Tage bis gestern, Gesamtstatistik und Einstellungen. Die heutige Runde bleibt auf dem Gerät.' },
  { id: 'sudoku', name: 'Sudoku', href: '/sudoku', about: 'Gespeicherte Tagesrätsel, Notizen, Spielzeiten und zuletzt gewählter Modus.' },
  { id: 'wikiland', name: 'Wikiland', href: '/wikiland', about: 'Aktuelle Runde mit Versuchen, Hinweisen und Spielzeit. Öffne das Spiel auf dieser Website, um einen vorhandenen Stand zu übernehmen oder eine Wiederherstellung abzuschließen.' },
  { id: 'bits', name: 'Bits', href: '/game-labs/bits', about: 'Aktuelles Raster mit Spielzeit und Rückgängig-Verlauf. Öffne das Spiel auf dieser Website, um einen vorhandenen Stand zu übernehmen oder eine Wiederherstellung abzuschließen.' },
] as const satisfies readonly { id: GameId; name: string; href: string; about: string }[];

type Session =
  | { kind: 'starting' | 'off' | 'auth-error' | 'guest' | 'unverified' }
  | { kind: 'player'; uid: string; label: string };
type LocalRead = { ok: true; payload: string | null } | { ok: false };
type CloudRead = { ok: true; save: CloudGameSave | null } | { ok: false };
type Row = { local: LocalRead; cloud: CloudRead };

const statusText: Record<SaveStatus, string> = {
  same: 'Gleicher Stand',
  different: 'Zwei verschiedene Spielstände',
  local: 'Nur auf diesem Gerät',
  cloud: 'Nur im Games-Konto',
  empty: 'Kein Spielstand gefunden',
};

function withVerifiedEmail(user: User | null): user is User {
  return !!user && !user.isAnonymous && user.emailVerified;
}

function readLocal(game: GameId): LocalRead {
  try {
    const payload = getLocalGameSave(game);
    return payload !== null && !validateLocalGameSave(game, payload) ? { ok: false } : { ok: true, payload };
  } catch {
    return { ok: false };
  }
}

async function readRow(uid: string, game: GameId): Promise<Row> {
  const local = readLocal(game);
  try {
    const save = await readCloudSave(uid, game);
    const valid = save === null || (save.game === game && (!save.payload || validateLocalGameSave(game, save.payload)));
    return { local, cloud: valid ? { ok: true, save } : { ok: false } };
  } catch {
    return { local, cloud: { ok: false } };
  }
}

function errorCode(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string' ? error.code : '';
}

function signInMessage(error: unknown): string {
  switch (errorCode(error)) {
    case 'auth/popup-closed-by-user': return 'Die Anmeldung wurde geschlossen. Es wurde kein Spielstand übertragen.';
    case 'auth/popup-blocked': return 'Der Browser hat das Anmeldefenster blockiert. Erlaube Pop-ups für diese Seite und versuche es erneut.';
    default: return 'Die Anmeldung hat nicht geklappt. Probiere es noch einmal.';
  }
}

const dateFormat = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
function updatedAt(value: number): string | null {
  const date = new Date(value);
  return value > 0 && Number.isFinite(date.getTime()) ? dateFormat.format(date) : null;
}

export default function GamesAccountClient() {
  const [session, setSession] = useState<Session>({ kind: 'starting' });
  const [rows, setRows] = useState<Partial<Record<GameId, Row>>>({});
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [preview, setPreview] = useState<TransferPreview | null>(null);
  const [notice, setNotice] = useState('');
  const firebase = useRef<ReturnType<typeof getGamesFirebase>>(null);
  const currentUid = useRef<string | null>(null);
  const request = useRef(0);
  const sessionVersion = useRef(0);
  const busyRef = useRef(false);
  const previewRef = useRef<TransferPreview | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const refreshButton = useRef<HTMLButtonElement>(null);
  const noticeRegion = useRef<HTMLParagraphElement>(null);

  const choosePreview = useCallback((next: TransferPreview | null) => {
    previewRef.current = next;
    setPreview(next);
  }, []);

  const invalidateSession = useCallback(() => {
    currentUid.current = null;
    ++request.current;
    ++sessionVersion.current;
  }, []);

  const refresh = useCallback(async (uid: string) => {
    if (currentUid.current !== uid) return;
    const generation = ++request.current;
    setRefreshing(true);
    const entries = await Promise.all(games.map(async ({ id }) => [id, await readRow(uid, id)] as const));
    if (currentUid.current !== uid || request.current !== generation) return;
    setRows(Object.fromEntries(entries));
    setRefreshing(false);
  }, []);

  useEffect(() => {
    let active = true;
    let dispose: (() => void) | undefined;
    try {
      const connection = getGamesFirebase();
      firebase.current = connection;
      if (!connection) {
        setSession({ kind: 'off' });
        return;
      }
      dispose = onAuthStateChanged(connection.auth, user => {
        if (!active) return;
        invalidateSession();
        setRows({});
        setRefreshing(false);
        choosePreview(null);
        setNotice('');
        if (!user) {
          setSession({ kind: 'guest' });
        } else if (withVerifiedEmail(user)) {
          currentUid.current = user.uid;
          setSession({ kind: 'player', uid: user.uid, label: user.email ?? user.displayName ?? 'Angemeldet' });
          void refresh(user.uid);
        } else {
          setSession({ kind: 'unverified' });
        }
      }, () => {
        if (!active) return;
        invalidateSession();
        setRows({});
        setRefreshing(false);
        choosePreview(null);
        setSession({ kind: 'auth-error' });
      });
    } catch {
      setSession({ kind: 'auth-error' });
    }
    return () => {
      active = false;
      invalidateSession();
      dispose?.();
    };
  }, [choosePreview, invalidateSession, refresh]);

  useEffect(() => {
    function onFocus() {
      if (currentUid.current && !busyRef.current && !previewRef.current) void refresh(currentUid.current);
    }
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refresh]);

  const lock = () => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    return true;
  };

  const unlock = () => {
    busyRef.current = false;
    setBusy(false);
  };

  async function connectAccount() {
    const auth = firebase.current?.auth;
    if (!auth || session.kind !== 'guest' || !lock()) return;
    setNotice('');
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch (error) {
      setNotice(signInMessage(error));
    } finally { unlock(); }
  }

  async function disconnectAccount() {
    const auth = firebase.current?.auth;
    if (!auth || !lock()) return;
    const previousUid = currentUid.current;
    invalidateSession();
    const version = sessionVersion.current;
    setRows({});
    setRefreshing(false);
    choosePreview(null);
    setNotice('');
    try {
      await signOut(auth);
    } catch {
      if (sessionVersion.current !== version) return;
      const user = auth.currentUser;
      if (withVerifiedEmail(user) && user.uid === previousUid) {
        currentUid.current = user.uid;
        void refresh(user.uid);
      } else {
        setSession({ kind: 'auth-error' });
      }
      setNotice('Abmelden hat nicht geklappt. Probiere es erneut.');
    } finally { unlock(); }
  }

  function showPreview(game: GameId, direction: TransferDirection) {
    const row = rows[game];
    const uid = currentUid.current;
    if (!uid || refreshing || busyRef.current || !row?.local.ok || !row.cloud.ok) return;
    const next = previewTransfer(uid, game, direction, row.local.payload, row.cloud.save);
    if (!next) return;
    setNotice('');
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    choosePreview(next);
  }

  async function applyTransfer() {
    const transfer = previewRef.current;
    if (!transfer || transfer.uid !== currentUid.current || !lock()) return;
    const { game, uid } = transfer;
    const version = sessionVersion.current;
    const sameSession = () => currentUid.current === uid && sessionVersion.current === version;
    const gameName = games.find(item => item.id === game)?.name ?? game;
    choosePreview(null);
    setNotice('Spielstand wird geprüft …');
    try {
      const cloud = await readCloudSave(uid, game);
      const local = readLocal(game);
      if (!sameSession()) return;
      if (!local.ok || !isCurrentTransfer(transfer, currentUid.current, local.payload, cloud)) {
        setNotice('Der Spielstand hat sich seit der Vorschau geändert. Bitte vergleiche die Stände und bestätige erneut.');
        return;
      }
      if (transfer.direction === 'upload' && transfer.local) {
        await writeCloudSave(uid, game, transfer.local, cloud?.revision ?? 0);
        if (sameSession()) setNotice(`${gameName}: im Games-Konto gespeichert. Dein lokaler Stand bleibt erhalten.`);
      } else if (transfer.direction === 'restore' && transfer.cloud?.payload) {
        const payload = transfer.cloud.payload;
        if (!validateLocalGameSave(game, payload) || !restoreLocalGameSave(game, payload)) {
          setNotice(`${gameName}: Der Spielstand konnte nicht übernommen werden. Öffne das Spiel und prüfe deinen lokalen Stand.`);
          return;
        }
        setNotice(game === 'bits' || game === 'wikiland'
          ? `${gameName}: Wiederherstellung vorbereitet. Öffne das Spiel, um sie abzuschließen.`
          : `${gameName}: Spielstand auf diesem Gerät übernommen.`);
      }
    } catch (error) {
      if (sameSession()) {
        setNotice(errorCode(error) === 'stale'
          ? 'Ein anderes Gerät hat den Stand aktualisiert. Bitte vergleiche die Stände und bestätige erneut.'
          : 'Die Übertragung konnte nicht bestätigt werden. Bitte aktualisiere die Übersicht, bevor du es erneut versuchst.');
      }
    } finally {
      if (sameSession()) void refresh(uid);
      unlock();
    }
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link className={styles.brand} href="/games" aria-label="Paulik & Reisch Games">
            <Logo className={styles.logo} /><span>Games</span>
          </Link>
          <Link className={styles.back} href="/games"><ArrowLeft size={17} aria-hidden="true" /> Alle Spiele</Link>
        </div>
      </header>

      <main className={styles.main}>
        <section className={styles.hero} aria-labelledby="account-title">
          <div className={styles.heroCopy}>
            <h1 id="account-title">Ein Konto.<br />Vier Spiele.</h1>
            <p>Speichere deine Spielstände von Worthaft, Wikiland, Sudoku und Bits in einem Games-Konto. Du entscheidest, wann du einen Stand überträgst.</p>
          </div>
          <div className={styles.heroIcon} aria-hidden="true"><Cloud size={65} strokeWidth={1.6} /><span><Gamepad2 size={26} strokeWidth={2} /></span></div>
        </section>

        <section className={styles.session} aria-labelledby="session-title">
          <div>
            <h2 id="session-title">{session.kind === 'player' ? 'Dein Games-Konto' : 'Spielen geht auch ohne Konto'}</h2>
            <p>
              {session.kind === 'player' ? session.label
                : session.kind === 'off' ? 'Der Konto-Zugang ist auf dieser Umgebung noch deaktiviert. Du kannst alle Spiele lokal weiterspielen.'
                : session.kind === 'starting' ? 'Verfügbarkeit des Kontos wird geprüft …'
                : session.kind === 'auth-error' ? 'Das Games-Konto ist gerade nicht erreichbar. Deine lokalen Spielstände bleiben bei dir.'
                : session.kind === 'unverified' ? 'Diese Anmeldung kann nicht für Spielstände verwendet werden. Melde dich ab und dann mit einem bestätigten Google-Konto an.'
                : 'Melde dich nur an, wenn du Spielstände zwischen deinen Geräten übertragen möchtest.'}
            </p>
          </div>
          {session.kind === 'guest' && <button className={styles.primary} type="button" disabled={busy} onClick={() => void connectAccount()}>
            <LockKeyhole size={18} aria-hidden="true" /> {busy ? 'Anmeldung läuft …' : 'Mit Google anmelden'}
          </button>}
          {(session.kind === 'player' || session.kind === 'unverified') && <button className={styles.secondary} type="button" disabled={busy} onClick={() => void disconnectAccount()}>Abmelden</button>}
        </section>

        {session.kind === 'player' && <section className={styles.collection} aria-labelledby="collection-title" aria-busy={refreshing}>
          <div className={styles.collectionTop}>
            <div><h2 id="collection-title">Deine Spielstände</h2><p>Vergleiche dieses Gerät und dein Konto, bevor du einen Stand überträgst.</p></div>
            <button type="button" ref={refreshButton} className={styles.secondary} disabled={busy || refreshing} onClick={() => void refresh(session.uid)}><RefreshCw size={17} aria-hidden="true" /> Aktualisieren</button>
          </div>
          <div className={styles.cards}>
            {games.map(game => {
              const row = rows[game.id];
              const available = !!(row?.local.ok && row.cloud.ok);
              const status = row?.local.ok && row.cloud.ok ? describeSave(row.local.payload, row.cloud.save) : null;
              const stamp = row?.cloud.ok && row.cloud.save?.payload ? updatedAt(row.cloud.save.updatedAtMs) : null;
              return <article key={game.id} className={styles.card} aria-labelledby={`game-${game.id}`}>
                <h3 id={`game-${game.id}`}><Link href={game.href}>{game.name}</Link></h3>
                <p>{game.about}</p>
                <p className={styles.status} data-status={status ?? 'unknown'}>
                  {status === 'same' ? <Check size={17} aria-hidden="true" />
                    : status === 'local' ? <HardDrive size={17} aria-hidden="true" />
                    : status === 'cloud' ? <Cloud size={17} aria-hidden="true" />
                    : status === 'different' || (row && !available) ? <CircleAlert size={17} aria-hidden="true" /> : null}
                  {status ? statusText[status] : row ? 'Spielstand nicht zuverlässig lesbar. Keine Übertragung möglich.' : 'Spielstand wird geladen …'}
                </p>
                {stamp && <p className={styles.timestamp}>Stand im Konto: {stamp}</p>}
                <div className={styles.actions}>
                  {(status === 'local' || status === 'different') && <button type="button" className={styles.secondary} disabled={busy || refreshing} onClick={() => showPreview(game.id, 'upload')}><ArrowUpToLine size={17} aria-hidden="true" /> Im Konto sichern</button>}
                  {(status === 'cloud' || status === 'different') && <button type="button" className={styles.secondary} disabled={busy || refreshing} onClick={() => showPreview(game.id, 'restore')}><ArrowDownToLine size={17} aria-hidden="true" /> Auf Gerät übernehmen</button>}
                </div>
              </article>;
            })}
          </div>
        </section>}

        <p ref={noticeRegion} className={styles.notice} role="status" tabIndex={-1}>{notice}</p>

        <aside className={styles.privacy}>
          <ShieldCheck size={22} aria-hidden="true" />
          <div><h2>Deine Entscheidung</h2><p>Ohne Anmeldung bleiben Spielstände im Browser. Auch nach der Anmeldung überträgt diese Seite nichts automatisch. Eine Übersicht zeigt dir, welche Kopie du übernimmst.</p></div>
        </aside>

        <AlertDialog open={preview !== null} onOpenChange={open => { if (!open) choosePreview(null); }}>
          <AlertDialogContent className={styles.dialog} onCloseAutoFocus={event => {
            event.preventDefault();
            const previous = previousFocus.current;
            if (previous?.isConnected && !previous.matches(':disabled')) previous.focus();
            else if (refreshButton.current && !refreshButton.current.disabled) refreshButton.current.focus();
            else noticeRegion.current?.focus();
          }}>
            <AlertDialogHeader>
              <AlertDialogTitle>{preview && `${games.find(game => game.id === preview.game)?.name ?? 'Spielstand'}: `}
                {preview?.direction === 'upload' ? 'Im Konto sichern?' : 'Auf dieses Gerät übernehmen?'}</AlertDialogTitle>
              <AlertDialogDescription>
                {preview?.direction === 'upload'
                  ? (preview.cloud?.payload
                    ? 'Du hast zwei unterschiedliche Spielstände. Der Stand dieses Geräts ersetzt die bisherige Kopie im Konto. Auf diesem Gerät wird nichts gelöscht.'
                    : 'Der Stand dieses Geräts wird im Konto gespeichert. Auf diesem Gerät wird nichts gelöscht.')
                  : preview?.local
                    ? 'Du hast zwei unterschiedliche Spielstände. Der Stand aus dem Konto kann Einträge auf diesem Gerät verändern oder ersetzen. Die Kopie im Konto bleibt unverändert.'
                    : 'Der Stand aus dem Konto wird auf dieses Gerät übernommen. Die Kopie im Konto bleibt unverändert.'}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className={styles.secondary}>Abbrechen</AlertDialogCancel>
              <button type="button" className={styles.primary} onClick={() => void applyTransfer()}>Übertragung bestätigen</button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </main>

      <footer className={styles.footer}><div className={styles.headerInner}>
        <span>Paulik &amp; Reisch Games</span>
        <nav aria-label="Rechtliches"><a href="https://paulikreisch.de/datenschutz">Datenschutz</a><a href="https://paulikreisch.de/impressum">Impressum</a></nav>
      </div></footer>
    </div>
  );
}
