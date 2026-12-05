'use client';

import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { WorthaftIcon } from '@/components/ui/icons/worthaft-icon';
import type { WorthaftPlayerStats } from '@/lib/worthaft-player-stats';
import { createStatisticsImage } from '@/lib/worthaft-stats-image';
import { PlayerStatistics } from './player-statistics';
import { ResultIcon } from './result-icons';
import WordDefinitionDialog from './WordDefinitionDialog';
import styles from './result-banner.module.css';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  outcome: 'won' | 'lost';
  solution: string;
  attempts: number;
  duration: string | null;
  timeToNextGame: string;
  stats: WorthaftPlayerStats;
  shareResult: () => void;
  onRestoreFocus: () => void;
};

function downloadImage(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export default function ResultBanner(props: Props) {
  const [expanded, setExpanded] = useState(false);
  const [image, setImage] = useState<File | null>(null);
  const [exportMessage, setExportMessage] = useState('');
  const [exportFailed, setExportFailed] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const statsButton = useRef<HTMLButtonElement>(null);
  const wasExpanded = useRef(false);

  useEffect(() => {
    if (expanded) heading.current?.focus();
    else if (wasExpanded.current) statsButton.current?.focus();
    wasExpanded.current = expanded;
  }, [expanded]);

  useEffect(() => {
    if (!expanded || !props.open) return;
    let cancelled = false;
    setImage(null);
    setExportFailed(false);
    setExportMessage('');
    // Prepare the file ahead of the click so the system share sheet can
    // use the click's own user activation (not a later async canvas call).
    void createStatisticsImage(props.stats).then(file => {
      if (!cancelled) setImage(file);
    }).catch(() => {
      if (!cancelled) {
        setExportFailed(true);
        setExportMessage('Das Statistikbild konnte nicht erstellt werden.');
      }
    });
    return () => { cancelled = true; };
  }, [expanded, props.open, props.stats]);

  function onOpenChange(next: boolean) {
    if (!next) setExpanded(false);
    props.onOpenChange(next);
  }

  async function shareStats() {
    if (!image) return;
    const data = { files: [image], title: 'Worthaft · Meine Statistik' };
    if (navigator.share && navigator.canShare?.(data)) {
      try {
        await navigator.share(data);
        setExportMessage('');
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    downloadImage(image);
    setExportMessage('Dein Statistikbild wurde als PNG heruntergeladen.');
  }

  const won = props.outcome === 'won';
  const countdown = props.timeToNextGame || '––:––:––';
  return (
    <Dialog.Root open={props.open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content
          data-testid="worthaft-result-banner"
          className={styles.banner}
          data-expanded={expanded}
          onOpenAutoFocus={event => { event.preventDefault(); heading.current?.focus(); }}
          onCloseAutoFocus={event => { event.preventDefault(); props.onRestoreFocus(); }}
        >
          <Dialog.Close asChild>
            <button type="button" className={styles.close} aria-label="Ergebnis schließen">
              <ResultIcon name="close" />
            </button>
          </Dialog.Close>
          {expanded ? (
            <div className={styles.statsPanel}>
              <div className={styles.statsHeader}>
                <WorthaftIcon aria-hidden="true" className={styles.statsLogo} />
                <Dialog.Title ref={heading} tabIndex={-1}>Spielergebnis &amp; Statistik</Dialog.Title>
              </div>
              <Dialog.Description className={styles.description}>
                Deine Siege, Fehlversuche und Bestzeiten auf einen Blick.
              </Dialog.Description>
              <PlayerStatistics stats={props.stats} />
              <div className={styles.actions}>
                <button type="button" className={styles.secondary} onClick={() => setExpanded(false)}>
                  <ResultIcon name="back" /> Zurück zum Ergebnis
                </button>
                <button type="button" className={styles.primary} onClick={() => void shareStats()} disabled={!image}>
                  <ResultIcon name="share" /> Statistik als Bild teilen
                </button>
                {image && (
                  <button type="button" className={styles.iconButton} aria-label="Statistik als PNG herunterladen"
                    onClick={() => { downloadImage(image); setExportMessage('Dein Statistikbild wurde als PNG heruntergeladen.'); }}>
                    <ResultIcon name="download" />
                  </button>
                )}
              </div>
              <p className={styles.status} role="status">{exportMessage || (!image && !exportFailed ? 'Statistikbild wird erstellt …' : '')}</p>
            </div>
          ) : (
            <div className={styles.resultPanel}>
              <WorthaftIcon aria-hidden="true" className={styles.logo} />
              <Dialog.Title ref={heading} tabIndex={-1}>{won ? 'Worttastisch!' : 'Leider verloren!'}</Dialog.Title>
              <Dialog.Description className={styles.description}>
                {won ? <>
                  Du hast <span className={styles.mobileCopy}>das heutige Wort „</span><WordDefinitionDialog word={props.solution} triggerClassName={styles.solutionLink} /><span className={styles.mobileCopy}>“</span> in <strong>{props.attempts} / 6</strong> {props.attempts === 1 ? 'Versuch' : 'Versuchen'} erraten<span className={styles.desktopCopy}>.</span>
                  <span className={styles.mobileCopy}>! In <strong className={styles.countdown}>{countdown}</strong> geht die nächste Wortsuche los!</span>
                </> : <>Das heutige Wort war <strong className={styles.solution}>{props.solution}</strong>.</>}
              </Dialog.Description>
              {props.duration && <div className={styles.nextGame}>Spielzeit: <strong>{props.duration} Min.</strong></div>}
              <div className={won ? `${styles.nextGame} ${styles.desktopCountdown}` : styles.nextGame}>
                Nächste Wortsuche in <strong>{countdown}</strong>
              </div>
              <div className={styles.actions}>
                <button type="button" className={styles.primary} onClick={props.shareResult}>
                  <ResultIcon name="share" /> Ergebnis teilen
                </button>
                <button ref={statsButton} type="button" className={styles.secondary} onClick={() => setExpanded(true)}>
                  <ResultIcon name="stats" /> Statistiken
                </button>
              </div>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
