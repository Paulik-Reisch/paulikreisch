'use client';

import { useId, useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { downloadWorthaftBackup } from '@/lib/worthaft-backup-download';
import { PUBLIC_ORIGIN } from '@/lib/admin-host-policy';
import { WORTHAFT_TRANSFER_PATH } from '@/lib/games-host-policy';
import {
  applyWorthaftImport, prepareWorthaftImport, readWorthaftBackupFile,
  WORTHAFT_BACKUP_KEYS, WORTHAFT_BACKUP_MAX_BYTES, type WorthaftImportPlan,
} from '@/lib/worthaft-backup';
import { getWorthaftDateString } from '@/lib/worthaft-daily-word';

const errors = {
  format: 'Diese Datei ist keine gültige Worthaft-Sicherung.',
  version: 'Diese Version der Sicherung wird von Worthaft nicht unterstützt.',
  size: 'Die Sicherung ist zu groß. Es sind bis zu 2 MB möglich.',
  local: 'Der Spielstand auf diesem Gerät konnte nicht gelesen werden. Es wurde nichts geändert.',
  changed: 'Dein Spielstand hat sich geändert. Wähle die Datei noch einmal, um die Vorschau zu aktualisieren.',
  write: 'Der Browser konnte den Spielstand nicht speichern. Deine bisherigen Daten wurden wiederhergestellt.',
  rollback: 'Der Browser konnte nicht alle Änderungen rückgängig machen. Behalte deine Sicherungsdatei und versuche es nach einem Neustart.',
} as const;
const formatCount = new Intl.NumberFormat('de-DE');

function boardNote(plan: WorthaftImportPlan) {
  switch (plan.board) {
    case 'adopt': return `Das heutige Spielfeld wird mit ${plan.adoptedGuesses === 1 ? 'einem abgegebenen Versuch' : `${plan.adoptedGuesses} abgegebenen Versuchen`} übernommen.`;
    case 'keep': return 'Ein abweichender Spielstand für heute bleibt auf diesem Gerät unverändert.';
    case 'same': return 'Das heutige Spielfeld ist bereits auf demselben Stand.';
    case 'incompatible': return 'Das gespeicherte Spielfeld passt nicht zur heutigen Runde und wird übersprungen.';
    case 'old': return 'Das Spielfeld aus der Datei ist von einem früheren Tag. Es werden nur abgeschlossene Ergebnisse übernommen.';
    case 'none': return 'Die Datei enthält kein Spielfeld.';
  }
}

export default function WorthaftSaveBackup({ today, solution, beforeReload }: {
  today: string;
  solution: string;
  beforeReload: (boardRestored: boolean) => void;
}) {
  const titleId = useId();
  const settingsId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  const [preview, setPreview] = useState<WorthaftImportPlan | null>(null);
  const [restoreSettings, setRestoreSettings] = useState(false);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  function saveFile() {
    try {
      const result = downloadWorthaftBackup(today);
      if (!result.ok) { setMessage(errors[result.error]); return; }
      setMessage('Deine Sicherungsdatei ist zum Download bereit.');
    } catch { setMessage('Die Sicherung konnte nicht heruntergeladen werden.'); }
  }

  async function previewFile(file: File) {
    const currentRequest = ++request.current;
    setPreview(null);
    setRestoreSettings(false);
    setMessage('');
    if (file.size > WORTHAFT_BACKUP_MAX_BYTES) { setLoading(false); setMessage(errors.size); return; }
    setLoading(true);
    try {
      const text = await file.text();
      if (request.current !== currentRequest) return;
      const parsed = readWorthaftBackupFile(text, today);
      if (!parsed.ok) { setMessage(errors[parsed.error]); return; }
      const result = prepareWorthaftImport(window.localStorage, parsed.value, today, solution);
      if (!result.ok) { setMessage(errors[result.error]); return; }
      setPreview(result.value);
      setMessage('Die Vorschau ist bereit. Es wurde noch nichts geändert.');
    } catch {
      if (request.current === currentRequest) setMessage('Die Datei oder dein lokaler Spielstand konnte nicht gelesen werden.');
    } finally {
      if (request.current === currentRequest) setLoading(false);
    }
  }

  function importFile() {
    if (!preview) return;
    if (getWorthaftDateString() !== today) { setPreview(null); setMessage('Eine neue Tagesrunde hat begonnen. Lade Worthaft neu und wähle die Datei erneut.'); return; }
    try {
      const result = applyWorthaftImport(window.localStorage, preview, restoreSettings);
      setPreview(null);
      if (!result.ok) { setMessage(errors[result.error]); return; }
      setMessage('Spielstand übernommen. Worthaft wird neu geladen.');
      beforeReload(preview.board === 'adopt');
      window.location.reload();
    } catch { setMessage('Der Spielstand konnte nicht abgeschlossen werden. Bitte lade Worthaft neu und prüfe deinen Spielstand.'); }
  }

  const hasChanges = preview && Object.keys(preview.writes).some(key => key !== WORTHAFT_BACKUP_KEYS.settings || restoreSettings);
  return (
    <section aria-labelledby={titleId} className="space-y-3 rounded-lg border p-3 sm:p-4">
      <h3 id={titleId} className="font-semibold">Spielstand sichern</h3>
      <p className="text-sm text-muted-foreground">Nimm deine Ergebnisse, Zeiten und Einstellungen auf ein anderes Gerät mit. Die Datei wird nur auf diesem Gerät verarbeitet.</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="button" variant="outline" className="gap-2" onClick={saveFile}>
          <Download className="h-4 w-4" aria-hidden="true" /> Exportieren
        </Button>
        <Button type="button" variant="outline" className="gap-2" disabled={loading} onClick={() => inputRef.current?.click()}>
          <Upload className="h-4 w-4" aria-hidden="true" /> Datei auswählen
        </Button>
        <input ref={inputRef} aria-label="Worthaft-Sicherungsdatei" type="file" accept=".json,application/json" hidden onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void previewFile(file);
        }} />
      </div>
      <a href={`${PUBLIC_ORIGIN}${WORTHAFT_TRANSFER_PATH}`} className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4">
        Spielstand von der bisherigen Adresse holen
      </a>
      {(loading || message) && <p role="status" className="text-sm">{loading ? 'Sicherung wird geprüft …' : message}</p>}
      {preview && (
        <div className="space-y-3 rounded-md bg-muted p-3 text-sm">
          <h4 className="font-semibold">Import-Vorschau</h4>
          <ul className="list-disc space-y-1 pl-4">
            <li>{preview.newDays === 1 ? 'Ein neues datiertes Spiel.' : `${formatCount.format(preview.newDays)} neue datierte Spiele.`} Danach insgesamt {formatCount.format(preview.games)} {preview.games === 1 ? 'Spiel' : 'Spiele'} und {formatCount.format(preview.wins)} {preview.wins === 1 ? 'Sieg' : 'Siege'}.</li>
            {preview.conflicts > 0 && <li>{preview.conflicts === 1 ? 'Ein abweichendes Tagesergebnis aus der Datei wird nicht übernommen.' : `${preview.conflicts} abweichende Tagesergebnisse aus der Datei werden nicht übernommen.`}</li>}
            <li>{boardNote(preview)}</li>
          </ul>
          {preview.settings && <div className="flex items-start gap-2">
            <input id={settingsId} className="mt-1 accent-primary" type="checkbox" checked={restoreSettings}
              onChange={event => setRestoreSettings(event.currentTarget.checked)} />
            <label htmlFor={settingsId}>Auch die Einstellungen aus der Datei übernehmen</label>
          </div>}
          {hasChanges
            ? <p className="text-muted-foreground">Worthaft wird nach dem Import neu geladen. Nicht abgeschickte Buchstaben bleiben nicht erhalten.</p>
            : <p className="text-muted-foreground">Es gibt für diese Auswahl nichts zu übernehmen.</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={!hasChanges} onClick={importFile}>Import bestätigen</Button>
            <Button type="button" variant="ghost" onClick={() => { setPreview(null); setMessage('Import abgebrochen. Es wurde nichts geändert.'); }}>
              Abbrechen
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
