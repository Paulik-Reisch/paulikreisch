'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowUpToLine, Check, CircleAlert, Cloud, Gamepad2, HardDrive, LockKeyhole, RefreshCw, ShieldCheck } from 'lucide-react';
import { GoogleAuthProvider, onAuthStateChanged, reauthenticateWithPopup, signInWithPopup, signOut, type User } from 'firebase/auth';
import Link from 'next/link';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { getGamesFirebase } from '@/lib/games-account/firebase';
import { GAMES_ACCOUNT_API_PATH } from '@/lib/games-host-policy';
import { doc, getDocFromServer } from 'firebase/firestore';
import { readCloudSave, writeCloudSave, type CloudGameSave, type GameId } from '@/lib/games-account/cloud-saves';
import { applyCloudGameSave, getLocalGameSave, mergeGamesUpload, validateLocalGameSave } from '@/lib/games-account/local-saves';
import { describeSave, isCurrentTransfer, previewTransfer, type SaveStatus, type TransferDirection, type TransferPreview } from './transfer-state';
import styles from './konto.module.css';

const games = [
  { id: 'worthaft', name: 'Worthaft', href: '/worthaft', about: 'Abgeschlossene Tage bis gestern, Gesamtstatistik und Einstellungen. Die heutige Runde bleibt auf dem Gerät.' },
  { id: 'sudoku', name: 'Sudoku', href: '/sudoku', about: 'Gespeicherte Tagesrätsel mit Notizen und Spielzeiten, inklusive Hyper und Anti-Springer.' },
  { id: 'wikiland', name: 'Wikiland', href: '/wikiland', about: 'Gespeicherte Tagesrunden mit Versuchen, Hinweisen und Spielzeit.' },
  { id: 'bits', name: 'Bits', href: '/game-labs/bits', about: 'Gespeicherte Tagesraster mit Spielzeit und Rückgängig-Verlauf.' },
] as const satisfies readonly { id: GameId; name: string; href: string; about: string }[];

type Session =
  | { kind: 'starting' | 'off' | 'auth-error' | 'guest' | 'unverified' | 'pilot-denied' }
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

async function accountRequest(user: User, method: 'POST' | 'DELETE') {
  const token = await user.getIdToken(method === 'DELETE');
  return fetch(GAMES_ACCOUNT_API_PATH, {
    method, cache: 'no-store', credentials: 'omit',
    headers: { authorization: `Bearer ${token}` },
  });
}

export default function GamesAccountClient({ pilotOnly, publicRelease = false }: { pilotOnly: boolean; publicRelease?: boolean }) {
  const [session, setSession] = useState<Session>({ kind: 'starting' });
  const [rows, setRows] = useState<Partial<Record<GameId, Row>>>({});
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [preview, setPreview] = useState<TransferPreview | null>(null);
  const [notice, setNotice] = useState('');
  const [confirmErase, setConfirmErase] = useState(false);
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
        setConfirmErase(false);
        if (user) setNotice('');
        if (!user) {
          setSession({ kind: 'guest' });
        } else if (withVerifiedEmail(user)) {
          const version = sessionVersion.current;
          const enterAccount = () => {
            if (!active || version !== sessionVersion.current || connection.auth.currentUser?.uid !== user.uid) return;
            currentUid.current = user.uid;
            setSession({ kind: 'player', uid: user.uid, label: user.email ?? user.displayName ?? 'Angemeldet' });
            void refresh(user.uid);
          };
          if (publicRelease) {
            setSession({ kind: 'starting' });
            void accountRequest(user, 'POST').then(response => {
              if (!active || version !== sessionVersion.current) return;
              if (response.ok || response.status === 409) enterAccount();
              else setSession({ kind: 'auth-error' });
            }).catch(() => {
              if (active && version === sessionVersion.current) setSession({ kind: 'auth-error' });
            });
          } else if (!pilotOnly) {
            enterAccount();
          } else if (!user.email || user.email.includes('/')) {
            setSession({ kind: 'pilot-denied' });
          } else {
            // Do not touch local or remote saves until membership is confirmed
            // by the server, not a local cache or a URL parameter.
            setSession({ kind: 'starting' });
            void getDocFromServer(doc(connection.db, 'playtestMembers', user.email)).then(member => {
              if (!active || version !== sessionVersion.current) return;
              if (member.data()?.enabled === true) enterAccount();
              else setSession({ kind: 'pilot-denied' });
            }).catch(() => {
              if (active && version === sessionVersion.current) setSession({ kind: 'pilot-denied' });
            });
          }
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
  }, [choosePreview, invalidateSession, refresh, pilotOnly, publicRelease]);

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

  async function downloadAccount() {
    const uid = currentUid.current;
    const user = firebase.current?.auth.currentUser;
    if (!uid || user?.uid !== uid || !lock()) return;
    try {
      const result = await Promise.all(games.map(game => readCloudSave(uid, game.id)));
      if (currentUid.current !== uid || firebase.current?.auth.currentUser !== user) return;
      const data = JSON.stringify({ format: 'paulik-reisch-games-account', version: 1,
        email: user.email, exportedAt: new Date().toISOString(), saves: result.filter(row => row?.payload) }, null, 2);
      const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'paulik-reisch-games-konto.json';
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice('Download gestartet.');
    } catch { if (currentUid.current === uid) setNotice('Der Export ist gerade nicht vollständig verfügbar.'); }
    finally { unlock(); }
  }

  async function eraseAccount() {
    const auth = firebase.current?.auth;
    const user = auth?.currentUser;
    if (!auth || !user || currentUid.current !== user.uid || !lock()) return;
    setConfirmErase(false);
    setNotice('Bestätige dein Google-Konto für die Löschung.');
    try {
      await reauthenticateWithPopup(user, new GoogleAuthProvider());
      if (auth.currentUser?.uid !== user.uid) return;
      const response = await accountRequest(user, 'DELETE');
      if (!response.ok) throw new Error('Games erasure was not confirmed');
      await signOut(auth).catch(() => undefined);
      setNotice('Dein Games-Konto und die Spielstände in der Cloud wurden gelöscht. Auf diesem Gerät bleibt alles erhalten.');
    } catch { setNotice('Die Löschung wurde nicht bestätigt. Lokale Spielstände wurden nicht verändert. Melde dich erneut an und versuche es noch einmal.'); }
    finally { unlock(); }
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
        const planned = mergeGamesUpload(game, transfer.local, cloud?.payload || null);
        if (!planned.ok) {
          setNotice(planned.reason === 'size'
            ? `${gameName}: Zusammen sind die Spielstände für diese Vorschau zu groß. Keine Kopie wurde ersetzt.`
            : `${gameName}: Der Spielstand ist nicht übertragbar. Keine Kopie wurde ersetzt.`);
          return;
        }
        if (planned.payload !== cloud?.payload) await writeCloudSave(uid, game, planned.payload, cloud?.revision ?? 0);
        if (sameSession()) setNotice(planned.conflicts
          ? `${gameName}: Fehlende Einträge wurden ergänzt. Bei unterschiedlichen Einträgen blieb die bisherige Kopie im Konto erhalten. Dein lokaler Stand bleibt unverändert.`
          : `${gameName}: im Games-Konto gespeichert. Dein lokaler Stand bleibt erhalten.`);
      } else if (transfer.direction === 'restore' && transfer.cloud?.payload) {
        const restored = applyCloudGameSave(game, transfer.cloud.payload);
        if (!restored.ok) {
          setNotice(restored.reason === 'rollback'
            ? `${gameName}: Die Übertragung wurde unterbrochen. Prüfe deinen lokalen Stand, bevor du es erneut versuchst.`
            : `${gameName}: Der Spielstand konnte nicht übernommen werden. Prüfe deinen lokalen Stand.`);
          return;
        }
        setNotice(restored.conflicts
          ? `${gameName}: Fehlende Einträge wurden ergänzt. Bei unterschiedlichen Einträgen blieb deine lokale Kopie erhalten. Die Kopie im Konto bleibt unverändert.`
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
        <section className={styles.hero} aria-labelledby="account-title">
          <div className={styles.heroCopy}>
            <h2 id="account-title">Ein Konto.<br />Vier Spiele.</h2>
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
                : session.kind === 'pilot-denied' ? 'Dieses Google-Konto hat noch keinen Testzugang. Deine lokalen Spielstände bleiben bei dir.'
                : session.kind === 'unverified' ? 'Diese Anmeldung kann nicht für Spielstände verwendet werden. Melde dich ab und dann mit einem bestätigten Google-Konto an.'
                : 'Melde dich nur an, wenn du Spielstände zwischen deinen Geräten übertragen möchtest.'}
            </p>
          </div>
          {session.kind === 'guest' && <button className={styles.primary} type="button" disabled={busy} onClick={() => void connectAccount()}>
            <LockKeyhole size={18} aria-hidden="true" /> {busy ? 'Anmeldung läuft …' : 'Mit Google anmelden'}
          </button>}
          {(session.kind === 'player' || session.kind === 'unverified' || session.kind === 'pilot-denied' || session.kind === 'auth-error') && <button className={styles.secondary} type="button" disabled={busy} onClick={() => void disconnectAccount()}>Abmelden</button>}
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

        {publicRelease && session.kind === 'player' && <section className={styles.session} aria-labelledby="account-data">
          <div><h2 id="account-data">Deine Kontodaten</h2><p>Lade deine Cloud-Spielstände herunter oder lösche das Konto. Lokale Spielstände bleiben bei dir.</p></div>
          <div className={styles.actions}>
            <button type="button" className={styles.secondary} disabled={busy} onClick={() => void downloadAccount()}>Kontodaten herunterladen</button>
            <button type="button" className={styles.secondary} disabled={busy} onClick={() => setConfirmErase(true)}>Games-Konto löschen</button>
          </div>
        </section>}

        <AlertDialog open={confirmErase} onOpenChange={setConfirmErase}>
          <AlertDialogContent className={styles.dialog}>
            <AlertDialogHeader>
              <AlertDialogTitle>Games-Konto und Cloud-Spielstände löschen?</AlertDialogTitle>
              <AlertDialogDescription>Das löscht die Kontoanmeldung und alle Spielstände im Konto. Deine lokalen Spielstände bleiben erhalten. Du bestätigst die Löschung zusätzlich über Google.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className={styles.secondary}>Abbrechen</AlertDialogCancel>
              <button type="button" className={styles.primary} onClick={() => void eraseAccount()}>Konto endgültig löschen</button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <p ref={noticeRegion} className={styles.notice} role="status" tabIndex={-1}>{notice}</p>

        <aside className={styles.privacy}>
          <ShieldCheck size={22} aria-hidden="true" />
          <div><h2>Deine Entscheidung</h2><p>Ohne Anmeldung bleiben Spielstände im Browser. Auch nach der Anmeldung überträgt diese Seite nichts automatisch. Unterschiedliche Einträge werden auf keinem Gerät überschrieben.</p>{publicRelease && <a className="underline" href="https://paulikreisch.de/datenschutz#games">Datenschutz fürs Games-Konto</a>}</div>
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
                    ? 'Fehlende Einträge werden im Konto ergänzt. Unterschiedliche Einträge behalten im Konto ihren bisherigen Stand. Auf diesem Gerät wird nichts gelöscht.'
                    : 'Der Stand dieses Geräts wird im Konto gespeichert. Auf diesem Gerät wird nichts gelöscht.')
                  : preview?.local
                    ? 'Fehlende Einträge werden auf diesem Gerät ergänzt. Unterschiedliche Einträge behalten hier ihren bisherigen Stand. Die Kopie im Konto bleibt unverändert.'
                    : 'Der Stand aus dem Konto wird auf dieses Gerät übernommen. Die Kopie im Konto bleibt unverändert.'}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className={styles.secondary}>Abbrechen</AlertDialogCancel>
              <button type="button" className={styles.primary} onClick={() => void applyTransfer()}>Übertragung bestätigen</button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
    </div>
  );
}
