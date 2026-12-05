'use client';

import { useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { WORTHAFT_BACKUP_KEYS } from '@/lib/worthaft-backup';
import { downloadWorthaftBackup } from '@/lib/worthaft-backup-download';
import { getWorthaftDateString } from '@/lib/worthaft-daily-word';

export function LegacyWorthaftExport() {
  const [message, setMessage] = useState('');

  return (
    <div className="space-y-2">
      <Button type="button" className="min-h-11 gap-2" onClick={() => {
        try {
          const keys = [WORTHAFT_BACKUP_KEYS.board, WORTHAFT_BACKUP_KEYS.history, WORTHAFT_BACKUP_KEYS.stats];
          if (keys.every(key => window.localStorage.getItem(key) === null)) {
            setMessage('Dieser Browser hat auf paulikreisch.de keinen alten Worthaft-Spielstand.');
            return;
          }
          const result = downloadWorthaftBackup(getWorthaftDateString());
          setMessage(result.ok ? 'Deine Sicherung wird heruntergeladen.' : 'Der alte Spielstand konnte nicht gelesen werden. Es wurde nichts geändert.');
        } catch {
          setMessage('Die Sicherung konnte nicht heruntergeladen werden. Dein Spielstand bleibt unverändert.');
        }
      }}>
        <Download size={18} aria-hidden="true" /> Alten Spielstand herunterladen
      </Button>
      <p role="status" className="text-sm text-muted-foreground">{message}</p>
    </div>
  );
}
