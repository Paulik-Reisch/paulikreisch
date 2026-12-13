'use client';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Header } from '@/components/landing/header';
import { Footer } from '@/components/landing/footer';
import { GameHeader, GameSettingsButton } from '@/components/games/game-chrome';
import { WORTHAFT_CANONICAL } from '@/lib/games-host-policy';
import { PUBLIC_ORIGIN } from '@/lib/admin-host-policy';
import { WorthaftIcon } from '@/components/ui/icons/worthaft-icon';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { useIsMobile } from '@/hooks/use-mobile';
import { ArrowRight, Delete, HelpCircle, Volume2, VolumeX, Flame, Settings as Gear, Music, Info, Sparkles, Check, KeyboardOff } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import FeedbackDrawer from './FeedbackDrawer';
import ResultBanner from './result-banner';
import WorthaftSaveBackup from './save-backup';
import {
  computePlayerStats, parseWorthaftHistory, upsertWorthaftRecord,
  type WorthaftGameRecord,
} from '@/lib/worthaft-player-stats';
import { initializeFirebase } from '@/firebase';
import { ensureWorthaftAuth } from '@/firebase/on-demand-auth';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import confetti from 'canvas-confetti';
import { getWorthaftKeyDimensions, getWorthaftTileDimensions, getWorthaftStatusClass, normalizeWorthaftSettings, DEFAULT_WORTHAFT_SETTINGS as DEFAULT_SETTINGS, type WorthaftSettings } from '@/lib/worthaft-settings';
import {
  canInteractWithWorthaftGame,
  clearWorthaftRowStart,
  createWorthaftRowTimer,
  getConfirmedWorthaftLetters,
  getFirstEmptyWorthaftIndex,
  mergeConfirmedWorthaftLetters,
  getWorthaftRowElapsed,
  pauseWorthaftRowTimer,
  readWorthaftRowTimer,
  resumeWorthaftRowTimer,
  scoreWorthaftGuess,
  writeWorthaftRowTimer,
  type WorthaftRowTimer,
} from '@/lib/worthaft-game-state';
import { getWorthaftKeyboardLetter } from '@/lib/worthaft-letters';
import { hasWorthaftFeedbackDecision } from '@/lib/worthaft-feedback';
import { isWorthaftAntiWord } from '@/lib/worthaft-anti-words';
import { worthaftStorage, parseWorthaftDailyGame, parseWorthaftStats, type SavedDailyGame } from '@/lib/worthaft-saved-state';
import { getWorthaftDateString, getWorthaftMillisecondsUntilNextDay } from '@/lib/worthaft-daily-word';
import {
  createInvalidWorthaftWord,
  getInvalidWordVoteAction,
  type InvalidWorthaftWord,
} from '@/lib/worthaft-invalid-word';

const startWorthaftFireworks = () => {
  const fire = confetti.create(undefined, { useWorker: true, resize: true, disableForReducedMotion: true });
  // Stop emitting early so the last particles can fade during the letter dance.
  const burstDuration = 1000;
  const animationEnd = performance.now() + burstDuration;
  const defaults: Parameters<typeof confetti>[0] = { startVelocity: 30, spread: 360, ticks: 45, zIndex: 9999 };
  const randomInRange = (min: number, max: number) => Math.random() * (max - min) + min;
  let finish!: () => void;
  const finished = new Promise<void>(resolve => { finish = resolve; });
  let lastBurst: ReturnType<typeof fire> = null;
  const interval = window.setInterval(() => {
    const timeLeft = animationEnd - performance.now();
    if (timeLeft <= 0) {
      window.clearInterval(interval);
      // canvas-confetti resolves when the last particles leave the canvas.
      void Promise.resolve(lastBurst).then(finish, finish);
      return;
    }
    try {
      const particleCount = 65 * (timeLeft / burstDuration);
      fire({ ...defaults, particleCount, origin: { x: randomInRange(0.1, 0.3), y: Math.random() - 0.2 } });
      lastBurst = fire({ ...defaults, particleCount, origin: { x: randomInRange(0.7, 0.9), y: Math.random() - 0.2 } });
    } catch {
      window.clearInterval(interval);
      try { fire.reset(); } catch { /* There is no usable canvas. */ }
      finish();
    }
  }, 250);
  return { finished, cancel: () => { window.clearInterval(interval); fire.reset(); finish(); } };
};

const loadSettings = (): WorthaftSettings => {
  try {
    const raw = worthaftStorage.getItem('worthaft-settings');
    if (!raw) return DEFAULT_SETTINGS;
    return normalizeWorthaftSettings(JSON.parse(raw));
  } catch {
    return DEFAULT_SETTINGS;
  }
};

const useSettings = () => {
  const [settings, setSettingsState] = useState<WorthaftSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    setSettingsState(loadSettings());
  }, []);

  const setSettings = useCallback((patch: Partial<WorthaftSettings>) => {
    setSettingsState(prev => {
      const next = normalizeWorthaftSettings({ ...prev, ...patch });
      try { worthaftStorage.setItem('worthaft-settings', JSON.stringify(next)); } catch {}
      return next;
    });
  }, []);

  return [settings, setSettings] as const;
};

const WORD_LENGTH = 5;
const MAX_GUESSES = 6;
const HISTORY_KEY = 'worthaft-history-v1';
const STATS_KEY = 'worthaft-stats';

type LetterStatus = 'correct' | 'present' | 'absent' | 'empty' | 'tbd';

type HotTip = { letter: string | null; attempt: number | null };

type DailyGameState = SavedDailyGame;

const Keyboard = ({ onChar, onEnter, onDelete, letterStatuses, onHotTip, hotTip, gameState, settings, boardWidth }: {
  onChar: (value: string) => void;
  onEnter: () => void;
  onDelete: () => void;
  letterStatuses: { [key: string]: LetterStatus };
  onHotTip: () => void;
  hotTip: HotTip | null;
  gameState: 'playing' | 'won' | 'lost';
  settings: WorthaftSettings;
  boardWidth: number;
}) => {
  const rows = [
    ['Q', 'W', 'E', 'R', 'T', 'Z', 'U', 'I', 'O', 'P'],
    ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
    ['Y', 'X', 'C', 'V', 'B', 'N', 'M'],
    ['SEND', 'Ü', 'Ö', 'Ä', 'ẞ', 'DELETE'],
  ];

  const getKeyClass = (key: string) => cn(
    'h-auto p-0 font-bold uppercase flex items-center justify-center transition-colors duration-300',
    getWorthaftStatusClass(letterStatuses[key], settings.palette) || 'bg-muted hover:bg-accent',
    gameState === 'playing' && key === hotTip?.letter && (
      settings.animationsEnabled ? 'worthaft-tip-key worthaft-tip-key-animated' : 'worthaft-tip-key'
    ),
  );
  const getKeyDescription = (key: string) => {
    if (gameState === 'playing' && key === hotTip?.letter) return 'Heißer Tipp: Dieser Buchstabe kommt im Lösungswort vor.';
    if (letterStatuses[key] === 'absent') return 'Kommt im Lösungswort nicht vor.';
  };

  const handleKeyClick = (key: string) => {
    if (key === 'SEND') onEnter();
    else if (key === 'DELETE') onDelete();
    else onChar(key);
  };

  const { width: widthPx, height: heightPx } = getWorthaftKeyDimensions(settings.keyWidth, settings.keyHeight);
  const defaultKeyWidth = getWorthaftKeyDimensions(2, settings.keyHeight).width;
  const keyboardWidth = Math.max(boardWidth, Math.round(boardWidth * widthPx / defaultKeyWidth));
  const fontPx = 12 + (settings.keySize / 4) * 10;
  const radiusPx = (settings.keyRadius / 4) * 24;
  const keyGap = 4;

  // Alle Tasten gleich breit: Breite richtet sich nach der laengsten Reihe (10 Tasten),
  // kuerzere Reihen bleiben dadurch schmaler und werden zentriert.
  const uniformKeyWidth = Math.min(widthPx, Math.max((keyboardWidth - 9 * keyGap) / 10, 18));
  // SEND und LOESCHEN sind bewusst breiter (exakt 2 Tastenslots), alle anderen Tasten
  // gleich breit. Die letzte Reihe bleibt auch mit Heißem Tipp kürzer als die längste Reihe.
  const keyStyle = (wide = false): React.CSSProperties => ({
    // Auf schmalen Screens gegen die tatsaechliche Container-Breite (100vw - 2rem) kappen,
    // damit Reihe 1 nicht schmaler wird als die kuerzeren Reihen.
    width: wide
      ? `min(${2 * uniformKeyWidth + keyGap}px, calc(2 * (100vw - 2rem - ${9 * keyGap}px) / 10 + ${keyGap}px))`
      : `min(${uniformKeyWidth}px, calc((100vw - 2rem - ${9 * keyGap}px) / 10))`,
    minWidth: 0,
    flexShrink: 1,
    height: `${heightPx}px`,
    fontSize: `${fontPx}px`,
    borderRadius: `${radiusPx}px`,
  });

  const isHotTipActive = !hotTip && gameState === 'playing' && settings.hotTipEnabled;
  const letterRows = rows.slice(0, 3);

  return (
    <div
      data-testid="worthaft-keyboard"
      className="relative left-1/2 flex flex-col items-center gap-1.5 mt-3 -translate-x-1/2"
      style={{ width: `min(calc(100vw - 2rem), ${keyboardWidth}px)` }}
    >
      {letterRows.map((row, i) => (
        <div key={i} className="flex flex-row justify-center gap-1 w-full">
          {row.map(key => {
            return (
              <Button
                key={key}
                onClick={() => handleKeyClick(key)}
                variant="outline"
                style={keyStyle()}
                className={getKeyClass(key)}
                aria-description={getKeyDescription(key)}
              >
                {key === 'DELETE' ? <Delete className="h-5 w-5" /> : key === 'SEND' ? <ArrowRight className="h-5 w-5" /> : <span>{key}</span>}
              </Button>
            );
          })}
        </div>
      ))}

      {/* Letzte Reihe: SEND, Sondertasten und Heißer Tipp. */}
      <div className="flex flex-row justify-center gap-1 w-full">
        {['SEND', 'Ü', 'Ö', 'Ä', 'ẞ', 'DELETE'].map(key => {
          const isSend = key === 'SEND';
          return (
            <Button
              key={key}
              onClick={() => handleKeyClick(key)}
              aria-label={isSend ? 'Wort prüfen' : key === 'DELETE' ? 'Rücktaste' : undefined}
              variant="outline"
              style={keyStyle(isSend || key === 'DELETE')}
              className={getKeyClass(key)}
              aria-description={getKeyDescription(key)}
            >
              {key === 'DELETE' ? <Delete className="h-5 w-5" /> : isSend ? <ArrowRight className="h-5 w-5" /> : <span>{key}</span>}
            </Button>
          );
        })}

        {/* 🔥 Heißer Tipp — reine Icon-Taste mit innerem Glow; verschwindet komplett nach einmaliger Nutzung */}
        {settings.hotTipEnabled && !hotTip && (
          <Button
            onClick={onHotTip}
            disabled={gameState !== 'playing'}
            variant="outline"
            aria-label="Heißer Tipp – einen Buchstaben markieren"
            style={keyStyle()}
            className={cn(
              "h-auto p-0 text-orange-500 border-orange-500/60 dark:text-orange-200/70 dark:border-orange-200/25 flex items-center justify-center transition-colors rounded-[5px] md:rounded-[10px] relative overflow-hidden",
              isHotTipActive && settings.animationsEnabled && "flame-inner-glow"
            )}
          >
            <Flame className="h-5 w-5" />
          </Button>
        )}


      </div>
    </div>
  );
};

// Bei ausgeblendeter Bildschirmtastatur (nur Desktop) sitzt der Heiße Tipp als
// runde Flamme rechts neben der aktiven Zeile und wandert mit. Nach der Nutzung
// zeigt ein Kästchen an derselben Stelle den verratenen Buchstaben, weil keine
// Tastatur-Taste mehr markiert werden kann.
const HiddenKeyboardHotTip = ({ hotTip, tipAvailable, onHotTip, animationsEnabled, activeRow, tileHeight }: {
    hotTip: HotTip | null;
    tipAvailable: boolean;
    onHotTip: () => void;
    animationsEnabled: boolean;
    activeRow: number;
    tileHeight: number;
}) => {
    if (!hotTip && !tipAvailable) return null;
    return (
        <div className="absolute flex -translate-y-1/2 flex-col items-center" style={{ left: 'calc(100% + 12px)', top: `${activeRow * (tileHeight + 6) + tileHeight / 2}px` }} data-testid="worthaft-hidden-keyboard-tip">
            {hotTip ? (
                <span
                    className={cn(
                        'worthaft-tip-key flex h-9 w-9 items-center justify-center rounded-[5px] border bg-muted font-bold uppercase',
                        animationsEnabled && 'worthaft-tip-key-animated',
                    )}
                    aria-label={`Heißer Tipp: ${hotTip.letter} kommt im Lösungswort vor.`}
                >
                    {hotTip.letter}
                </span>
            ) : (
                <Button variant="outline" size="icon" onClick={onHotTip} aria-label="Heißer Tipp – einen Buchstaben verraten"
                    className="h-11 w-11 rounded-full border-orange-500/60 text-orange-500 shadow-sm hover:text-orange-600">
                    <Flame className="h-5 w-5" />
                </Button>
            )}
        </div>
    );
};

const Grid = ({ guesses, currentGuess, isShaking, currentRowIndex, activeIndex, onCellClick, gameState, settings, isCelebrating, winningRowRef }: {
    isCelebrating: boolean;
    winningRowRef: React.RefObject<HTMLDivElement>;
    guesses: { guess: string; statuses: LetterStatus[] }[];
    currentGuess: string[];
    isShaking: boolean;
    currentRowIndex: number;
    activeIndex: number;
    onCellClick: (index: number) => void;
    gameState: 'playing' | 'won' | 'lost';
    settings: WorthaftSettings;
}) => {
  const rows = Array.from({ length: MAX_GUESSES });
  const getStatusClass = (status: LetterStatus) => getWorthaftStatusClass(status, settings.palette) || 'border-border bg-background';
  const radiusPx = settings.tileRadius * 6;
  const tileDimensions = getWorthaftTileDimensions(settings.tileWidth, settings.tileHeight);

  // Die gewinnende Reihe ist die letzte eingereichte (bei 'won').
  const winningRowIndex = gameState === 'won' ? guesses.length - 1 : -1;

  return (
    <div data-testid="worthaft-grid" className="grid grid-rows-6 gap-1.5 w-full">
      {rows.map((_, rowIndex) => {
        const guessInfo = guesses[rowIndex];
        const isWonRow = rowIndex === winningRowIndex;

        return (
        <div key={rowIndex} ref={isWonRow ? winningRowRef : undefined} className={cn(
          "grid grid-cols-5 gap-1.5 relative",
          isShaking && rowIndex === currentRowIndex && "animate-shake",
        )}>
          {Array.from({ length: WORD_LENGTH }).map((_, colIndex) => {
            const isCurrentRow = rowIndex === guesses.length;

            let letter;
            if (isCurrentRow && gameState === 'playing') {
                letter = currentGuess[colIndex];
            } else if (guessInfo) {
                letter = guessInfo.guess[colIndex];
            }

            const hasLetter = !!letter;
            const status: LetterStatus = guessInfo?.statuses[colIndex] || 'empty';
            const isCellEditable = canInteractWithWorthaftGame(gameState) && isCurrentRow;

            const anims = settings.animationsEnabled && (!isWonRow || isCelebrating);
            const isSubmittedRow = !!guessInfo;

            // Flip nur für bereits eingereichte Reihen (wenn Animationen an).
            const flipDelay = `${colIndex * 0.25}s`;

            // Win-Bounce: nur auf der gewinnenden Reihe, nacheinander.
            // Jede Kachel hüpft direkt nach ihrem eigenen Flip.
            const bounceDelay = isWonRow ? `${(colIndex * 0.25 + 0.4).toFixed(2)}s` : undefined;
            const isWonCorrect = isWonRow && status === 'correct';
            // Gelbe Kachel: wie die anderen flippen, danach kurz hüpfen (erst NACH dem Flip ~0.5s).
            const isPresent = status === 'present' && isSubmittedRow;
            const presentBounceDelay = `${(0.25 * colIndex + 0.5).toFixed(2)}s`;

            // Animation-String zusammensetzen (nur wenn Animationen aktiv).
            let cellAnimation: string | undefined;
            if (anims && isSubmittedRow) {
              if (isWonCorrect) {
                cellAnimation = `flip-in 0.5s ease ${flipDelay} both, bounce-up 0.6s ease ${bounceDelay} both`;
              } else if (isPresent) {
                cellAnimation = `flip-in 0.5s ease ${flipDelay} both, bounce-up 0.4s ease ${presentBounceDelay} both`;
              } else {
                cellAnimation = `flip-in 0.5s ease ${flipDelay} both`;
              }
            }

            return (
                <motion.div
                    key={colIndex}
                    onClick={() => {
                        if (isCellEditable) onCellClick(colIndex);
                    }}
                    className={cn(
                        'min-w-0 border-2 flex items-center justify-center text-3xl sm:text-4xl font-bold',
                        getStatusClass(status),
                        isCellEditable && 'cursor-pointer',
                        isCurrentRow && hasLetter && 'border-muted-foreground',
                        isCellEditable && activeIndex === colIndex && 'border-primary ring-2 ring-primary scale-105',
                        anims && isSubmittedRow && 'flip-in motion-reduce:!animate-none'
                    )}
                    style={{
                      aspectRatio: `${tileDimensions.width} / ${tileDimensions.height}`,
                      borderRadius: `${radiusPx}px`,
                      animationDelay: anims && isSubmittedRow ? flipDelay : undefined,
                      ...(cellAnimation ? { animation: cellAnimation } : {}),
                    }}
                >
                    {letter}
                </motion.div>
            );
          })}
        </div>
        );
      })}
    </div>
  );
};


const HotTipDisplay = ({ isOpen, onOpenChange, onAccept, keyboardHidden = false }: {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    onAccept: () => void;
    keyboardHidden?: boolean;
}) => {
    const isMobile = useIsMobile();

    const content = (
        <div className="p-6">
            <DialogHeader className="text-left">
                <DialogTitle className="text-2xl font-bold font-headline">
                    Heißer Tipp! 🔥
                </DialogTitle>
                <DialogDescription className="pt-2 text-balance">
                    {keyboardHidden
                        ? 'Der Joker verrät einen Buchstaben, der im Lösungswort vorkommt. Finde selbst heraus, an welche Stelle er gehört. Du kannst den Tipp einmal pro Tag nutzen.'
                        : 'Der Joker markiert einen Buchstaben auf der Tastatur, der im Lösungswort vorkommt. Finde selbst heraus, an welche Stelle er gehört. Du kannst den Tipp einmal pro Tag nutzen.'}
                </DialogDescription>
            </DialogHeader>
            <DialogFooter className="mt-6 flex-col-reverse sm:flex-row gap-2">
                <Button onClick={onAccept} className="w-full">Tipp verwenden</Button>
            </DialogFooter>
        </div>
    );

    if (isMobile) {
        return (
            <Sheet open={isOpen} onOpenChange={onOpenChange}>
                <SheetContent side="bottom" className="p-0 pt-0 max-h-[90vh] overflow-y-auto rounded-t-lg">
                    {content}
                </SheetContent>
            </Sheet>
        );
    }

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent className="p-0 max-w-sm">
                {content}
            </DialogContent>
        </Dialog>
    );
}

const WorthaftSettingsDialog = ({
  isOpen,
  onOpenChange,
  settings,
  setSettings,
  onToggleMute,
  isMuted,
  dailyDate,
  solution,
  beforeBackupReload,
  onRestoreFocus,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  settings: WorthaftSettings;
  setSettings: (patch: Partial<WorthaftSettings>) => void;
  onToggleMute: () => void;
  isMuted: boolean;
  dailyDate: string;
  solution: string;
  beforeBackupReload: (boardRestored: boolean) => void;
  onRestoreFocus: () => void;
}) => {
  const isMobile = useIsMobile();

  const content = (
    <div className="min-w-0 w-full">
      <SheetHeader className="border-b px-4 py-4 pr-12 text-left md:pl-6">
        <SheetTitle className="text-2xl font-bold font-headline flex items-center gap-2">
          <Gear className="h-6 w-6" /> Einstellungen
        </SheetTitle>
        <SheetDescription>Änderungen gelten sofort und werden auf diesem Gerät gespeichert.</SheetDescription>
      </SheetHeader>

      <Tabs defaultValue="appearance" orientation={isMobile ? 'horizontal' : 'vertical'} className="grid md:grid-cols-[10rem_minmax(0,1fr)] md:bg-muted">
        <TabsList aria-label="Einstellungskategorien" className="sticky top-0 z-10 flex justify-start gap-1 rounded-none border-b p-2 md:flex-col md:items-stretch md:self-start md:border-b-0 md:p-3">
          <TabsTrigger className="justify-start" value="appearance">Aussehen</TabsTrigger>
          <TabsTrigger className="justify-start" value="game">Spiel</TabsTrigger>
          <TabsTrigger className="justify-start" value="sound">Ton</TabsTrigger>
        </TabsList>
        <TabsContent value="appearance" className="min-w-0 bg-background px-4 py-4 md:border-l md:px-6">
          <section className="space-y-4" aria-label="Aussehen">
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Farbschema">
              {(['original', 'classic'] as const).map(palette => (
                <Button key={palette} variant="outline" aria-pressed={settings.palette === palette}
                  onClick={() => setSettings({ palette })}
                  className={cn('h-auto min-w-0 flex-col gap-2 py-3', settings.palette === palette && 'border-primary ring-1 ring-primary')}>
                  <span className="flex gap-1" aria-hidden="true">
                    {['correct', 'present', 'absent'].map(status => <span key={status} className={cn('h-4 w-4 rounded-sm', getWorthaftStatusClass(status, palette))} />)}
                  </span>
                  <span>{palette === 'original' ? 'Worthaft' : 'Klassisch'}</span>
                  <span className="text-[11px] font-normal text-muted-foreground">{palette === 'original' ? 'Blau · Gelb · Grau' : 'Grün · Gelb · Grau'}</span>
                </Button>
              ))}
            </div>
            <div data-testid="appearance-preview" className="rounded-xl border bg-muted/30 p-4 space-y-3 overflow-hidden">
              <p className="text-xs text-muted-foreground">Live-Vorschau · Richtig / enthalten / fehlt</p>
              <div className="flex justify-center gap-1.5">
                {['W', 'O', 'R', 'T', 'E'].map((letter, index) => {
                  const dimensions = getWorthaftTileDimensions(settings.tileWidth, settings.tileHeight);
                  return <span key={letter} className={cn('flex min-w-0 shrink items-center justify-center border-2 text-3xl sm:text-4xl font-bold', getWorthaftStatusClass(['correct', 'present', 'absent'][index % 3], settings.palette))}
                    style={{ width: dimensions.width, aspectRatio: dimensions.width / dimensions.height, borderRadius: settings.tileRadius * 6 }}>{letter}</span>;
                })}
              </div>
              <div className="flex justify-center gap-1.5" aria-hidden="true">
                {['A', 'B', 'C'].map((letter, index) => {
                  const keyDimensions = getWorthaftKeyDimensions(settings.keyWidth, settings.keyHeight);
                  const defaultKeyWidth = getWorthaftKeyDimensions(2, settings.keyHeight).width;
                  const tileWidth = getWorthaftTileDimensions(settings.tileWidth, settings.tileHeight).width;
                  const boardWidth = 5 * tileWidth + 4 * 6;
                  const keyboardWidth = Math.max(boardWidth, Math.round(boardWidth * keyDimensions.width / defaultKeyWidth));
                  const slotWidth = (keyboardWidth - 9 * 4) / 10;
                  const keyWidthPx = Math.min(keyDimensions.width, Math.max(slotWidth, 18));
                  return <span key={letter} className={cn('flex items-center justify-center font-bold', getWorthaftStatusClass(['correct', 'present', 'absent'][index], settings.palette), index === 2 && 'opacity-20')}
                    style={{ width: keyWidthPx, height: keyDimensions.height, borderRadius: settings.keyRadius * 6, fontSize: 12 + settings.keySize * 2.5 }}>{letter}</span>;
                })}
              </div>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {([
              ['Tastatur', [
                ['keyWidth', 'Tastenbreite', 'Schmal', 'Breit'],
                ['keyHeight', 'Tastenhöhe', 'Flach', 'Hoch'],
                ['keySize', 'Schriftgröße', 'Klein', 'Groß'],
                ['keyRadius', 'Tastenrundung', 'Eckig', 'Rund'],
              ]],
              ['Kacheln', [
                ['tileWidth', 'Kachelbreite', 'Schmal', 'Breit'],
                ['tileHeight', 'Kachelhöhe', 'Flach', 'Hoch'],
                ['tileRadius', 'Kachelrundung', 'Eckig', 'Rund'],
              ]],
            ] as const).map(([title, controls]) => (
              <fieldset key={title} className="min-w-0 space-y-3 rounded-xl border p-4">
                <legend className="px-1 text-sm font-semibold">{title}</legend>
                {controls.map(([key, label, low, high]) => (
                  <div key={key}>
                    <div className="flex justify-between gap-2 text-sm">
                      <span id={`setting-${key}`}>{label}</span><span className="text-muted-foreground tabular-nums">{settings[key]}</span>
                    </div>
                    <input type="range" aria-labelledby={`setting-${key}`} aria-valuetext={`Stufe ${settings[key]}`} value={settings[key]} onChange={event => setSettings({ [key]: Number(event.target.value) })} min={0} max={4} step={1} className="h-6 w-full cursor-pointer accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" />
                    <div className="flex justify-between text-xs text-muted-foreground"><span>{low}</span><span>{high}</span></div>
                  </div>
                ))}
              </fieldset>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">Breite Tasten und Kacheln passen sich auf kleinen Bildschirmen automatisch an den verfügbaren Platz an.</p>
            <Button variant="outline" className="w-full" onClick={() => setSettings({
              keyWidth: DEFAULT_SETTINGS.keyWidth, keyHeight: DEFAULT_SETTINGS.keyHeight,
              keySize: DEFAULT_SETTINGS.keySize, keyRadius: DEFAULT_SETTINGS.keyRadius,
              tileWidth: DEFAULT_SETTINGS.tileWidth, tileHeight: DEFAULT_SETTINGS.tileHeight,
              tileRadius: DEFAULT_SETTINGS.tileRadius, palette: DEFAULT_SETTINGS.palette,
            })}>Aussehen zurücksetzen</Button>
          </section>
        </TabsContent>

        <TabsContent value="game" className="space-y-4 bg-background px-4 py-4 md:border-l md:px-6">
          <fieldset className="grid gap-3 rounded-md border p-3 sm:grid-cols-2">
            <legend className="px-1 text-sm font-medium">Spielergebnis anzeigen</legend>
            <div className="grid min-w-0 gap-1">
              <Label htmlFor="worthaft-result-desktop">Desktop</Label>
              <select id="worthaft-result-desktop" className="min-h-11 w-full rounded-md border bg-background px-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                value={settings.desktopResultLayout} onChange={event => setSettings({ desktopResultLayout: event.target.value === 'popup' ? 'popup' : 'banner' })}>
                <option value="banner">Banner über die ganze Breite</option>
                <option value="popup">Klassisches Popup</option>
              </select>
            </div>
            <div className="grid min-w-0 gap-1">
              <Label htmlFor="worthaft-result-mobile">Handy</Label>
              <select id="worthaft-result-mobile" className="min-h-11 w-full rounded-md border bg-background px-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                value={settings.mobileResultLayout} onChange={event => setSettings({ mobileResultLayout: event.target.value === 'popup' ? 'popup' : 'drawer' })}>
                <option value="drawer">Drawer von unten</option>
                <option value="popup">Popup mit Randabstand</option>
              </select>
            </div>
          </fieldset>
          {!isMobile && (
            <div className="flex items-center justify-between gap-3 rounded-md border p-3">
              <div className="flex items-center gap-2">
                <KeyboardOff className="h-5 w-5" />
                <div className="flex flex-col">
                  <Label htmlFor="worthaft-setting-hide-keyboard" className="text-sm font-medium">Bildschirmtastatur ausblenden</Label>
                  <span className="text-xs text-muted-foreground">Nur am Desktop. Der heiße Tipp wandert mit der aktiven Zeile neben dem Spielfeld.</span>
                </div>
              </div>
              <Checkbox
                id="worthaft-setting-hide-keyboard"
                checked={settings.hideKeyboard}
                onCheckedChange={(c) => setSettings({ hideKeyboard: !!c })}
              />
            </div>
          )}
          <div className="flex items-center justify-between rounded-md border p-3">
            <div className="flex items-center gap-2">
              <Flame className="h-5 w-5 text-orange-500" />
              <Label htmlFor="worthaft-setting-tip" className="text-sm font-medium">Heißer Tipp aktiv</Label>
            </div>
            <Checkbox
              id="worthaft-setting-tip"
              checked={settings.hotTipEnabled}
              onCheckedChange={(c) => setSettings({ hotTipEnabled: !!c })}
            />
          </div>

          <div className="flex items-center justify-between rounded-md border p-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-primary" />
              <Label htmlFor="worthaft-setting-animations" className="text-sm font-medium">Animationen &amp; Effekte</Label>
            </div>
            <Checkbox
              id="worthaft-setting-animations"
              checked={settings.animationsEnabled}
              onCheckedChange={(c) => setSettings({ animationsEnabled: !!c })}
            />
          </div>

          <div className="flex items-center justify-between gap-3 rounded-md border p-3">
            <div className="flex flex-col">
              <Label htmlFor="worthaft-setting-repeat" className="text-sm font-medium">Blaue Buchstaben wiederholen</Label>
              <span className="text-xs text-muted-foreground">Neue Zeilen starten mit den bereits erkannten blauen Buchstaben.</span>
            </div>
            <Checkbox
              id="worthaft-setting-repeat"
              checked={settings.repeatConfirmedLetters}
              onCheckedChange={(c) => setSettings({ repeatConfirmedLetters: !!c })}
            />
          </div>

          <WorthaftSaveBackup today={dailyDate} solution={solution} beforeReload={beforeBackupReload} />
          <Button
            variant="outline"
            className="w-full justify-start gap-2"
            onClick={() => {
              onOpenChange(false);
              if (typeof window !== 'undefined') window.location.href = `${PUBLIC_ORIGIN}/worthaft/ueber`;
            }}
          >
            <Info className="h-4 w-4" />
            Anleitung
          </Button>
        </TabsContent>
        <TabsContent value="sound" className="bg-background px-4 py-4 md:border-l md:px-6">
          <div className="flex items-center justify-between rounded-md border p-3">
            <div className="flex items-center gap-2">
              <Music className="h-5 w-5" />
              <div>
                <Label htmlFor="worthaft-setting-music" className="text-sm font-medium">Hintergrundmusik</Label>
                <p className="text-xs text-muted-foreground">{settings.musicEnabled ? 'An' : 'Aus'}{isMuted && settings.musicEnabled ? ' (stumm)' : ''}</p>
              </div>
            </div>
            <Checkbox
              id="worthaft-setting-music"
              checked={settings.musicEnabled}
              onCheckedChange={(c) => {
                const next = !!c;
                setSettings({ musicEnabled: next });
                // Musik = nicht stumm. Wenn an -> entstummen, wenn aus -> stummschalten.
                if (next && isMuted) onToggleMute();
                if (!next && !isMuted) onToggleMute();
              }}
            />
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );

  if (isMobile) {
    return (
      <Sheet open={isOpen} onOpenChange={onOpenChange}>
        <SheetContent side="bottom" onCloseAutoFocus={event => { event.preventDefault(); onRestoreFocus(); }} className="p-0 pt-0 max-h-[90vh] overflow-y-auto rounded-t-lg">
          {content}
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent onCloseAutoFocus={event => { event.preventDefault(); onRestoreFocus(); }} className="w-[calc(100%-2rem)] max-w-4xl p-0 rounded-lg max-h-[90dvh] overflow-y-auto">
        {content}
      </DialogContent>
    </Dialog>
  );
};

const InvalidWordModal = ({
  onOpenChange,
  submission,
}: {
  onOpenChange: (open: boolean) => void;
  submission: InvalidWorthaftWord;
}) => {
  const { word, isKnownInvalid } = submission;
  const isMobile = useIsMobile();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showReviewedMessage, setShowReviewedMessage] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const handleSubmit = async (shouldExist: boolean) => {
    if (isKnownInvalid || isSubmitting) return;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const { auth, firestore } = initializeFirebase();
      await ensureWorthaftAuth(auth);
      await addDoc(collection(firestore, 'worthaft-word-suggestions'), {
        word,
        shouldExist,
        date: getWorthaftDateString(),
        createdAt: serverTimestamp(),
      });
      setIsSubmitted(true);
    } catch (err) {
      console.error('Failed to save word suggestion:', err);
      setSubmitError('Feedback konnte nicht gespeichert werden');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVote = (shouldExist: boolean) => {
    const action = getInvalidWordVoteAction(isKnownInvalid, shouldExist);
    if (action === 'show-reviewed-message') {
      setShowReviewedMessage(true);
    } else if (action === 'dismiss') {
      onOpenChange(false);
    } else {
      void handleSubmit(shouldExist);
    }
  };

  const dialogDescription = isSubmitted
    ? 'Wir prüfen Dein Feedback.'
    : showReviewedMessage
      ? 'Wir haben das Wort bereits überprüft und erachten es als ungültig.'
      : 'Sollte dieses Wort existieren?';

  const content = isSubmitted ? (
    <motion.div
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.25 }}
      className="flex flex-col items-center py-4 text-center"
    >
      <span className="relative -top-3 mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary text-primary-foreground animate-in zoom-in-95 duration-300">
        <Check className="h-8 w-8" />
      </span>
      <h2 className="font-headline relative -top-3 mb-1.5 text-xl font-extrabold">Wir prüfen Dein Feedback.</h2>
      <Button variant="outline" onClick={() => onOpenChange(false)} className="rounded-full px-6">
        Schließen
      </Button>
    </motion.div>
  ) : (
    <>
      <div className="mb-2 flex items-center gap-2 pr-6">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-foreground text-background">
          <HelpCircle className="h-4 w-4" />
        </span>
        <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
          Worthaft Wörter
        </p>
      </div>

      <h2 className="font-headline mb-1.5 text-lg font-extrabold leading-snug sm:text-xl">
        „{word}“ ist ein ungültiges Wort
      </h2>
      {showReviewedMessage ? (
        <p className="text-sm text-muted-foreground">
          Wir haben das Wort bereits überprüft und erachten es als ungültig.
        </p>
      ) : (
        <>
          <p className="mb-5 text-sm text-muted-foreground">
            Sollte dieses Wort existieren?
          </p>

          {submitError && <p role="alert" className="whitespace-pre-line mb-3 text-center text-sm text-destructive">{submitError}</p>}

          <div className="flex flex-col gap-2">
            <Button
              onClick={() => handleVote(true)}
              disabled={isSubmitting}
              className="w-full rounded-full"
            >
              Ja
            </Button>
            <Button
              onClick={() => handleVote(false)}
              disabled={isSubmitting}
              variant="outline"
              className="w-full rounded-full border-foreground text-foreground hover:bg-muted"
            >
              Nein
            </Button>
          </div>
        </>
      )}
    </>
  );

  if (isMobile) {
    return (
      <Sheet open onOpenChange={onOpenChange}>
        <SheetContent side="bottom" className="p-0 pt-0 max-h-[90vh] overflow-y-auto rounded-t-lg">
          <div className="p-6">
            <SheetHeader className="text-left sr-only">
              <SheetTitle>{isSubmitted ? 'Feedback gesendet' : 'Ungültiges Wort'}</SheetTitle>
              <SheetDescription>{dialogDescription}</SheetDescription>
            </SheetHeader>
            {content}
          </div>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="p-0 max-w-sm rounded-t-lg overflow-hidden">
        <div className="p-6">
          <DialogHeader className="sr-only">
            <DialogTitle>{isSubmitted ? 'Feedback gesendet' : 'Ungültiges Wort'}</DialogTitle>
            <DialogDescription>{dialogDescription}</DialogDescription>
          </DialogHeader>
          {content}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default function WorthaftGame({
  dailyDate,
  dailyWord,
  words: initialWords,
  antiWords: initialAntiWords,
  usedBundledFallback,
  gamesSurface = false,
}: {
  dailyDate: string;
  dailyWord: string;
  words: string[];
  antiWords: string[];
  usedBundledFallback: boolean;
  gamesSurface?: boolean;
}) {
    const router = useRouter();
    const [settings, setSettings] = useSettings();
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const { toast } = useToast();
    const [solution, setSolution] = useState(dailyWord);
    const [words] = useState<readonly string[]>(initialWords);
    const [antiWords] = useState<readonly string[]>(initialAntiWords);
    const [isWordListReady, setIsWordListReady] = useState(false);
    const [guesses, setGuesses] = useState<{ guess: string; statuses: LetterStatus[] }[]>([]);
    const [currentGuess, setCurrentGuess] = useState<string[]>(Array(WORD_LENGTH).fill(''));
    const [activeIndex, setActiveIndex] = useState(0);
    const [gameState, setGameState] = useState<'playing' | 'won' | 'lost'>('playing');
    const [letterStatuses, setLetterStatuses] = useState<{ [key: string]: LetterStatus }>({});
    const [stats, setStats] = useState({ games: 0, wins: 0, streak: 0, maxStreak: 0 });
    const [history, setHistory] = useState<WorthaftGameRecord[]>([]);
    const statsSummary = useMemo(() => computePlayerStats(history, dailyDate, stats), [history, dailyDate, stats]);
    const reopenResultRef = useRef<HTMLButtonElement>(null);
    const settingsButtonRef = useRef<HTMLButtonElement>(null);
    const completionRef = useRef(false);
    const feedbackClosedRef = useRef(false);
    const winningRowRef = useRef<HTMLDivElement>(null);
    const completionTimeout = useRef<ReturnType<typeof setTimeout>>();
    const [isCelebrating, setIsCelebrating] = useState(false);
    const [isCompletedToday, setIsCompletedToday] = useState(false);
    const [timeToNextGame, setTimeToNextGame] = useState('');
    const [isShaking, setIsShaking] = useState(false);
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
    const [canGiveFeedback, setCanGiveFeedback] = useState(false);
    const [invalidWord, setInvalidWord] = useState<InvalidWorthaftWord | null>(null);
    const [isMuted, setIsMuted] = useState(true);
    const [rowTimes, setRowTimes] = useState<number[]>([]); // ms per submitted guess
    const rowTimerRef = useRef<WorthaftRowTimer | null>(null);
    const audioRef = useRef<HTMLAudioElement | null>(null);

    // Joker "Hot Tip" state
    const [showHotTipDialog, setShowHotTipDialog] = useState(false);
    const [hotTip, setHotTip] = useState<HotTip | null>(null);
    const inactivityTimerRef = useRef<NodeJS.Timeout | null>(null);
    const [isHotTipPopupDisabled, setIsHotTipPopupDisabled] = useState(false);
    const getTodayString = () => dailyDate;

    const showCompletion = useCallback(() => {
        clearTimeout(completionTimeout.current);
        if (feedbackClosedRef.current || hasWorthaftFeedbackDecision(worthaftStorage, dailyDate)) setIsDialogOpen(true);
        else setIsFeedbackOpen(true);
    }, [dailyDate]);

    useEffect(() => {
        if (!isCelebrating) return;
        const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
        if (!settings.animationsEnabled || motion.matches) {
            setIsCelebrating(false);
            showCompletion();
            return;
        }
        let cancelled = false;
        let popupShown = false;
        const fireworks = startWorthaftFireworks();
        const dance = winningRowRef.current?.getAnimations?.({ subtree: true }) ?? [];
        const showPopup = () => {
            if (cancelled || popupShown) return;
            popupShown = true;
            showCompletion();
        };
        // The short fireworks normally finish first. Start the popup during the
        // last half-second of the dance without cancelling either effect.
        const danceRemaining = Math.max(0, ...dance.map(animation => {
            const end = animation.effect?.getComputedTiming().endTime;
            return typeof end === 'number' && Number.isFinite(end)
                ? end - (typeof animation.currentTime === 'number' ? animation.currentTime : 0)
                : 0;
        }));
        const popupTimer = danceRemaining > 0
            ? window.setTimeout(showPopup, Math.max(0, danceRemaining - 500))
            : undefined;
        const finishCelebration = () => {
            if (cancelled) return;
            setIsCelebrating(false);
            showPopup();
        };
        void Promise.all([
            fireworks.finished,
            Promise.allSettled(dance.map(animation => animation.finished)),
        ]).then(finishCelebration);
        const onMotionChange = () => { if (motion.matches) finishCelebration(); };
        motion.addEventListener('change', onMotionChange);
        return () => {
            cancelled = true;
            window.clearTimeout(popupTimer);
            motion.removeEventListener('change', onMotionChange);
            fireworks.cancel();
        };
    }, [isCelebrating, settings.animationsEnabled, showCompletion]);

    // Format a duration in ms as M:SS (or M:SS for tens of minutes).
    const formatDuration = (ms: number) => {
        const totalSeconds = Math.floor(ms / 1000);
        const minutes = Math.floor(totalSeconds / 60);
        const seconds = totalSeconds % 60;
        return `${minutes}:${seconds.toString().padStart(2, '0')}`;
    };

    const saveState = useCallback((newGuesses: { guess: string; statuses: LetterStatus[] }[], newStatus: 'won' | 'lost' | 'playing', newLetterStatuses: { [key: string]: LetterStatus }, newHotTip: HotTip | null, newRowTimes: number[]) => {
        const dailyState: DailyGameState = {
            date: dailyDate,
            guesses: newGuesses,
            status: newStatus,
            letterStatuses: newLetterStatuses,
            hotTip: newHotTip ?? undefined,
            rowTimes: newRowTimes,
        };
        worthaftStorage.setItem('worthaft-daily-game', JSON.stringify(dailyState));
    }, [dailyDate]);

    const recordCompletion = useCallback((record: WorthaftGameRecord) => {
        const stored = parseWorthaftHistory(worthaftStorage.getItem(HISTORY_KEY));
        const latest = stored.length ? stored : history;
        const alreadyRecorded = latest.some(item => item.date === record.date);
        const nextHistory = upsertWorthaftRecord(latest, record);
        const previous = parseWorthaftStats(worthaftStorage.getItem(STATS_KEY)) ?? stats;
        const next = computePlayerStats(nextHistory, dailyDate, {
            games: previous.games + (alreadyRecorded ? 0 : 1),
            wins: previous.wins + (!alreadyRecorded && record.outcome === 'won' ? 1 : 0),
            streak: 0,
            maxStreak: previous.maxStreak,
        });
        const nextStats = {
            games: next.played, wins: next.wins,
            streak: next.metrics.streak.value ?? 0, maxStreak: next.longestStreak,
        };
        worthaftStorage.setItem(HISTORY_KEY, JSON.stringify(nextHistory));
        worthaftStorage.setItem(STATS_KEY, JSON.stringify(nextStats));
        setHistory(nextHistory);
        setStats(nextStats);
    }, [dailyDate, history, stats]);

    useEffect(() => {
        const onStorage = (event: StorageEvent) => {
            if (event.key === HISTORY_KEY) setHistory(parseWorthaftHistory(event.newValue));
            if (event.key === STATS_KEY) {
                const next = parseWorthaftStats(event.newValue);
                if (next) setStats(next);
            }
        };
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
    }, []);

    useEffect(() => {
        // Initialize audio element on client
        if (!audioRef.current) {
            audioRef.current = new Audio("https://firebasestorage.googleapis.com/v0/b/hallo-welt-paulik-reisch.firebasestorage.app/o/logos%2Fworthaft.mp3?alt=media&token=50d6e7f0-001e-42d1-ab2a-7b5ac24b5b29");
            audioRef.current.loop = true;
        }
    }, []);

    const toggleMute = () => {
        if (!audioRef.current) return;
        setIsMuted(prev => {
            const shouldBeMuted = !prev;
            if (shouldBeMuted) {
                audioRef.current?.pause();
            } else {
                audioRef.current?.play().catch(error => {
                    console.error("Audio autoplay was prevented. User interaction is required.", error);
                });
            }
            return shouldBeMuted;
        });
    };

    // Hintergrundmusik folgt der Settings-Option "musicEnabled" (nur wenn nicht stumm).
    useEffect(() => {
        if (!audioRef.current) return;
        if (settings.musicEnabled && !isMuted) {
            audioRef.current.play().catch(() => {});
        } else {
            audioRef.current.pause();
        }
    }, [settings.musicEnabled, isMuted]);

    useEffect(() => {
        const initializeGame = () => {
            setIsWordListReady(true);

            const disabled = worthaftStorage.getItem('worthaft-hottip-disabled') === 'true';
            setIsHotTipPopupDisabled(disabled);

            const todayStr = getTodayString();
            setCanGiveFeedback(!hasWorthaftFeedbackDecision(worthaftStorage, todayStr));
            const wordOfTheDay = dailyWord;
            setSolution(wordOfTheDay);

            const parsedStats = parseWorthaftStats(worthaftStorage.getItem(STATS_KEY));
            if (parsedStats) setStats(parsedStats);

            let savedHistory = parseWorthaftHistory(worthaftStorage.getItem(HISTORY_KEY));
            const savedGame = worthaftStorage.getItem('worthaft-daily-game');
            let completedToday = false;
            if (savedGame) {
                try {
                    const dailyState = parseWorthaftDailyGame(savedGame);
                    if (dailyState && dailyState.date <= todayStr && dailyState.status !== 'playing') {
                        const nextHistory = upsertWorthaftRecord(savedHistory, {
                            date: dailyState.date, outcome: dailyState.status,
                            guesses: dailyState.guesses.length, rowTimes: dailyState.rowTimes ?? [],
                        });
                        if (JSON.stringify(nextHistory) !== JSON.stringify(savedHistory)) {
                            worthaftStorage.setItem(HISTORY_KEY, JSON.stringify(nextHistory));
                        }
                        savedHistory = nextHistory;
                    }
                    // Invalid data is ignored, not erased. Valid statistics,
                    // settings, feedback decisions and unrelated keys survive.
                    if (dailyState && dailyState.date === todayStr) {
                        setGuesses(dailyState.guesses);
                        setGameState(dailyState.status);
                        setLetterStatuses(dailyState.letterStatuses || {});
                        const legacyTip = dailyState.jokerPosition;
                        setHotTip(dailyState.hotTip ?? (legacyTip ? {
                            letter: wordOfTheDay[legacyTip.letterIndex] ?? null,
                            attempt: legacyTip.guessIndex + 1,
                        } : dailyState.hotTipUsed ? { letter: null, attempt: null } : null));
                        setRowTimes(dailyState.rowTimes || []);

                        if (dailyState.status === 'won' || dailyState.status === 'lost') {
                            completedToday = true;
                            setIsCompletedToday(true);
                            if (dailyState.status === 'won') showCompletion();
                            else completionTimeout.current = setTimeout(showCompletion, 2000);
                        }
                    }
                } catch (e) {
                    console.error('Failed to parse saved game state:', e);
                    // Keep the original value available for recovery.
                }
            }

            setHistory(savedHistory);
            completionRef.current = completedToday;
            if (completedToday) {
                rowTimerRef.current = null;
                clearWorthaftRowStart(worthaftStorage);
            } else {
                const persistedElapsed = readWorthaftRowTimer(worthaftStorage, todayStr) ?? 0;
                rowTimerRef.current = createWorthaftRowTimer(Date.now(), persistedElapsed);
                writeWorthaftRowTimer(worthaftStorage, todayStr, persistedElapsed);
            }
        };

        initializeGame();
        return () => clearTimeout(completionTimeout.current);
    }, [dailyDate, dailyWord, showCompletion]);

    useEffect(() => {
        if (!isWordListReady || gameState !== 'playing') return;
        // Do not submit or edit yesterday's board while fresh server data loads.
        if (getWorthaftDateString() !== dailyDate) { router.refresh(); return; }

        const pauseTimer = () => {
            if (!rowTimerRef.current) return;
            const paused = pauseWorthaftRowTimer(rowTimerRef.current, Date.now());
            rowTimerRef.current = paused;
            writeWorthaftRowTimer(worthaftStorage, dailyDate, paused.elapsedMs);
        };
        const resumeTimer = () => {
            if (document.hidden || !rowTimerRef.current) return;
            rowTimerRef.current = resumeWorthaftRowTimer(rowTimerRef.current, Date.now());
        };
        const handleVisibilityChange = () => {
            if (document.hidden) pauseTimer();
            else resumeTimer();
        };

        handleVisibilityChange();
        document.addEventListener('visibilitychange', handleVisibilityChange);
        window.addEventListener('pagehide', pauseTimer);
        window.addEventListener('pageshow', resumeTimer);
        return () => {
            document.removeEventListener('visibilitychange', handleVisibilityChange);
            window.removeEventListener('pagehide', pauseTimer);
            window.removeEventListener('pageshow', resumeTimer);
            pauseTimer();
        };
    }, [dailyDate, gameState, isWordListReady]);

    useEffect(() => {
        if (!usedBundledFallback) return;
        toast({
            variant: 'destructive',
            title: 'Wortliste konnte nicht geladen werden',
            description: 'Worthaft verwendet vorübergehend die gespeicherten Listen.',
            duration: 5000,
        });
    }, [toast, usedBundledFallback]);

    useEffect(() => {
        let lastRefresh = 0;
        const checkDate = () => {
            if (getWorthaftDateString() === dailyDate) return;
            setTimeToNextGame('00:00:00');
            // Failed/offline refreshes can retry, without a rapid request loop.
            if (Date.now() - lastRefresh >= 30_000) {
                lastRefresh = Date.now();
                router.refresh();
            }
        };
        const boundary = window.setTimeout(checkDate, Math.max(0, getWorthaftMillisecondsUntilNextDay()) + 50);
        const retry = window.setInterval(checkDate, 30_000);
        const onVisible = () => { if (!document.hidden) checkDate(); };
        window.addEventListener('focus', checkDate);
        window.addEventListener('pageshow', checkDate);
        document.addEventListener('visibilitychange', onVisible);
        checkDate();
        return () => {
            window.clearTimeout(boundary);
            window.clearInterval(retry);
            window.removeEventListener('focus', checkDate);
            window.removeEventListener('pageshow', checkDate);
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, [dailyDate, router]);

     useEffect(() => {
        if (!isCompletedToday) return;
        const timer = setInterval(() => {
            const now = new Date();
            const diff = getWorthaftDateString(now) === dailyDate ? getWorthaftMillisecondsUntilNextDay(now) : 0;
            if (diff <= 0) {
                setTimeToNextGame('00:00:00');
                return;
            }

            const hours = Math.floor(diff / (1000 * 60 * 60));
            const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
            const seconds = Math.floor((diff % (1000 * 60)) / 1000);

            setTimeToNextGame(
                `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`
            );
        }, 1000);
        return () => clearInterval(timer);
    }, [isCompletedToday, dailyDate]);

    const resetInactivityTimer = useCallback(() => {
        if (inactivityTimerRef.current) {
            clearTimeout(inactivityTimerRef.current);
        }
        if (gameState !== 'playing' || hotTip || !settings.hotTipEnabled || isSettingsOpen || isDialogOpen || showHotTipDialog || isHotTipPopupDisabled) {
            return;
        }
        inactivityTimerRef.current = setTimeout(() => {
            setShowHotTipDialog(true);
        }, 180000); // 3 minutes
    }, [gameState, hotTip, settings.hotTipEnabled, isSettingsOpen, isDialogOpen, showHotTipDialog, isHotTipPopupDisabled]);

    // Inactivity timer for "Hot Tip"
    useEffect(() => {
        const handleActivity = () => {
          resetInactivityTimer();
        };

        resetInactivityTimer();

        const activityEvents: (keyof WindowEventMap)[] = ['keydown', 'mousemove', 'click', 'touchstart'];

        activityEvents.forEach(event => window.addEventListener(event, resetInactivityTimer));

        return () => {
            if (inactivityTimerRef.current) {
                clearTimeout(inactivityTimerRef.current);
            }
            activityEvents.forEach(event => window.removeEventListener(event, resetInactivityTimer));
        };
    }, [resetInactivityTimer]);


    const handleChar = (key: string) => {
        if (!isWordListReady || gameState !== 'playing') return;
        // Do not submit or edit yesterday's board while fresh server data loads.
        if (getWorthaftDateString() !== dailyDate) { router.refresh(); return; }
        const char = getWorthaftKeyboardLetter(key);
        if (char === null) return;
        const newGuess = [...currentGuess];
        newGuess[activeIndex] = char;
        setCurrentGuess(newGuess);

        // Fallback if initialization has not supplied a timer yet.
        if (currentGuess.every((c) => c === '') && rowTimerRef.current === null) {
            rowTimerRef.current = createWorthaftRowTimer(Date.now());
            writeWorthaftRowTimer(worthaftStorage, getTodayString(), 0);
        }

        setActiveIndex(Math.min(WORD_LENGTH - 1, activeIndex + 1));
    };

    const handleEnter = useCallback(() => {
        if (!isWordListReady || gameState !== 'playing' || completionRef.current) return;
        // Do not submit or edit yesterday's board while fresh server data loads.
        if (getWorthaftDateString() !== dailyDate) { router.refresh(); return; }

        const guessWord = currentGuess.join('');

        if (currentGuess.includes('')) {
            toast({ variant: 'destructive', title: 'Unvollständiges Wort', duration: 2000 });
            setIsShaking(true);
            setTimeout(() => setIsShaking(false), 600);
            return;
        }

        // Measure only active time spent on this guess row.
        const rowElapsed = rowTimerRef.current ? getWorthaftRowElapsed(rowTimerRef.current, Date.now()) : 0;
        const newRowTimes = [...rowTimes, rowElapsed];

        // This must be checked before word validity.
        if (guessWord === solution) {
            const newStatuses: LetterStatus[] = Array(WORD_LENGTH).fill('correct');
            const newGuess = { guess: guessWord, statuses: newStatuses };
            const newGuesses = [...guesses, newGuess];
            const newLetterStatuses = { ...letterStatuses };
             for (let i = 0; i < WORD_LENGTH; i++) {
                newLetterStatuses[guessWord[i]] = 'correct';
            }

            setGuesses(newGuesses);
            setLetterStatuses(newLetterStatuses);
            setGameState('won');
            completionRef.current = true;
            setRowTimes(newRowTimes);
            setCurrentGuess(Array(WORD_LENGTH).fill('')); // Clear current guess

            recordCompletion({ date: dailyDate, outcome: 'won', guesses: newGuesses.length, rowTimes: newRowTimes });
            rowTimerRef.current = null;
            clearWorthaftRowStart(worthaftStorage);
            saveState(newGuesses, 'won', newLetterStatuses, hotTip, newRowTimes);
            setIsCompletedToday(true);
            if (settings.animationsEnabled && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
                setIsCelebrating(true);
            } else {
                showCompletion();
            }
            return;
        }


        const isKnownAntiWord = isWorthaftAntiWord(guessWord, antiWords);
        if (isKnownAntiWord || !words.includes(guessWord.toLowerCase())) {
            setInvalidWord(createInvalidWorthaftWord(guessWord, isKnownAntiWord));
            setIsShaking(true);
            setTimeout(() => setIsShaking(false), 600);
            return;
        }

        const newStatuses = scoreWorthaftGuess(guessWord, solution);

        const newGuess = { guess: guessWord, statuses: newStatuses };
        const newGuesses = [...guesses, newGuess];
        setGuesses(newGuesses);

        // Update keyboard statuses
        const newLetterStatuses = { ...letterStatuses };
        for (let i = 0; i < WORD_LENGTH; i++) {
            const letter = guessWord[i];
            const currentStatus = newLetterStatuses[letter];
            const newStatus = newStatuses[i];
            // Only upgrade status: absent -> present -> correct
            if (newStatus === 'correct') {
                newLetterStatuses[letter] = 'correct';
            } else if (newStatus === 'present' && currentStatus !== 'correct') {
                newLetterStatuses[letter] = 'present';
            } else if (newStatus === 'absent' && !currentStatus) {
                newLetterStatuses[letter] = 'absent';
            }
        }
        setLetterStatuses(newLetterStatuses);

        if (newGuesses.length === MAX_GUESSES) {
            setRowTimes(newRowTimes);
            setGameState('lost');
            setCurrentGuess(Array(WORD_LENGTH).fill('')); // Clear current guess
            completionRef.current = true;
            recordCompletion({ date: dailyDate, outcome: 'lost', guesses: newGuesses.length, rowTimes: newRowTimes });
            rowTimerRef.current = null;
            clearWorthaftRowStart(worthaftStorage);
            saveState(newGuesses, 'lost', newLetterStatuses, hotTip, newRowTimes);
            setIsCompletedToday(true);
            completionTimeout.current = setTimeout(showCompletion, 1200);
        } else {
            // Game is still playing, prepare the next row
            setCurrentGuess(Array(WORD_LENGTH).fill(''));
            setActiveIndex(0);
            setRowTimes(newRowTimes);
            // Start the next row now. Visible thinking time counts; hidden
            // and closed-page time is excluded by the lifecycle effect below.
            rowTimerRef.current = createWorthaftRowTimer(Date.now());
            writeWorthaftRowTimer(worthaftStorage, getTodayString(), 0);
            saveState(newGuesses, 'playing', newLetterStatuses, hotTip, newRowTimes);
        }
    }, [currentGuess, dailyDate, gameState, guesses, letterStatuses, solution, recordCompletion, toast, saveState, hotTip, rowTimes, isWordListReady, antiWords, words, router, settings.animationsEnabled, showCompletion]);

    const handleDelete = () => {
        if (gameState !== 'playing') return;
        const newGuess = [...currentGuess];
        const index = newGuess[activeIndex] ? activeIndex : Math.max(0, activeIndex - 1);
        newGuess[index] = '';
        setCurrentGuess(newGuess);
        setActiveIndex(index);
    };


    const handleRepeatConfirmed = useCallback(() => {
        const merged = mergeConfirmedWorthaftLetters(currentGuess, getConfirmedWorthaftLetters(guesses, WORD_LENGTH));
        setCurrentGuess(merged);
        setActiveIndex(getFirstEmptyWorthaftIndex(merged));
    }, [currentGuess, guesses]);

    // Opt-in: every fresh row (also after a reload) starts with the confirmed letters.
    useEffect(() => {
        if (!settings.repeatConfirmedLetters || gameState !== 'playing' || guesses.length === 0) return;
        const confirmed = getConfirmedWorthaftLetters(guesses, WORD_LENGTH);
        setCurrentGuess(prev => (prev.every(letter => letter === '') ? confirmed : prev));
        setActiveIndex(prev => (confirmed.some(Boolean) ? getFirstEmptyWorthaftIndex(confirmed) : prev));
    }, [settings.repeatConfirmedLetters, gameState, guesses]);

    const handleKeyDown = useCallback((event: KeyboardEvent) => {
        const target = event.target;
        // Typing into another control must not edit or submit the game board.
        if (target instanceof HTMLElement && (target.closest('input, textarea, select') || target.isContentEditable)) return;
        if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
        if (!isWordListReady || !canInteractWithWorthaftGame(gameState) || isDialogOpen || isSettingsOpen || showHotTipDialog || isFeedbackOpen || invalidWord !== null) return;

        if (event.key === 'Enter') {
            event.preventDefault();
            handleEnter();
        } else if (event.key === 'Backspace') {
            handleDelete();
        } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            handleRepeatConfirmed();
        } else if (event.key === 'ArrowLeft') {
            setActiveIndex(Math.max(0, activeIndex - 1));
        } else if (event.key === 'ArrowRight') {
            setActiveIndex(Math.min(WORD_LENGTH - 1, activeIndex + 1));
        } else {
            handleChar(event.key);
        }
    }, [isWordListReady, gameState, isDialogOpen, isSettingsOpen, showHotTipDialog, isFeedbackOpen, invalidWord, handleEnter, handleDelete, handleChar, handleRepeatConfirmed, activeIndex]);

    useEffect(() => {
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [handleKeyDown]);

    const resultGrid = guesses.map(({ statuses }, guessIndex) => {
        const squares = statuses.map(status => {
            if (status === 'correct') return settings.palette === 'classic' ? '🟩' : '🟦';
            if (status === 'present') return '🟨';
            return '⬛';
        }).join('');
        const time = rowTimes[guessIndex];
        return time === undefined ? squares : `${squares} (${formatDuration(time)})`;
    }).join('\n');
    const tipUsedLine = hotTip
        ? (hotTip.attempt ? `\n🔥 Heißer Tipp in Versuch ${hotTip.attempt} verwendet.` : '\n🔥 Heißer Tipp verwendet.')
        : '';
    const totalTime = rowTimes.reduce((sum, time) => sum + time, 0);
    const gameDuration = guesses.length > 0 && rowTimes.length === guesses.length ? formatDuration(totalTime) : null;
    const shareTime = gameDuration ? ` innerhalb von ${gameDuration} Minuten` : '';
    const sharedResult = `Mein Ergebnis: ${gameState === 'won' ? guesses.length : 'X'} / ${MAX_GUESSES}${shareTime}${tipUsedLine}`;

    const shareResults = async () => {
        const text = `${sharedResult}

${resultGrid}

${WORTHAFT_CANONICAL}`;

        const shareData = {
            title: 'Worthaft – Das Paulik & Reisch Spiel',
            text: text,
        };

        try {
            if (navigator.share) {
                try { await navigator.share(shareData); return; }
                catch (error) {
                    if (error instanceof DOMException && error.name === 'AbortError') return;
                }
            }
            await navigator.clipboard.writeText(text);
            toast({ title: 'Kopiert!', description: 'Ergebnis in die Zwischenablage kopiert.', duration: 2000 });
        } catch {
            toast({ title: 'Teilen nicht möglich', description: 'Der Browser erlaubt den Zugriff auf die Zwischenablage nicht.', duration: 3000 });
        }
    };

    const handleAcceptHotTip = () => {
        if (hotTip || !solution || gameState !== 'playing' || !settings.hotTipEnabled) return;

        const letters = [...new Set(solution)];
        const unknown = letters.filter(letter => !letterStatuses[letter] || letterStatuses[letter] === 'absent');
        const candidates = unknown.length ? unknown : letters;
        const letter = candidates[Math.floor(Math.random() * candidates.length)];
        const tip = { letter, attempt: guesses.length + 1 };
        setHotTip(tip);
        saveState(guesses, 'playing', letterStatuses, tip, rowTimes);
        setShowHotTipDialog(false);
        toast({
            title: 'Heißer Tipp!',
            description: `„${letter}“ kommt im Lösungswort vor.`,
            duration: 3000,
        });
    };

    const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'Worthaft',
        description: 'Ein tägliches Worträtselspiel im Stil von Wordle, präsentiert von den Satire-Autoren Paulik & Reisch.',
        url: WORTHAFT_CANONICAL,
        applicationCategory: 'GameApplication',
        operatingSystem: 'Any',
        offers: {
          '@type': 'Offer',
          price: '0',
        },
        publisher: {
          '@type': 'Organization',
          name: 'Paulik & Reisch',
          url: 'https://paulikreisch.de'
        },
        keywords: 'Wordle, Wortspiel, Rätsel, Deutsch, Worthaft'
    };

    const boardWidth = Math.round(getWorthaftTileDimensions(settings.tileWidth, settings.tileHeight).width * 5 + 24);
    // Bildschirmtastatur nur am Desktop ausblendbar: am Handy ist sie die einzige Eingabe.
    const isMobile = useIsMobile();
    const keyboardHidden = settings.hideKeyboard && !isMobile;
    const settingsButton = <GameSettingsButton ref={settingsButtonRef} onClick={() => setIsSettingsOpen(true)} />;

    return (
        <div className="flex flex-col min-h-screen bg-background text-foreground touch-manipulation">
             <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
            />
            {gamesSurface ? <GameHeader title="Worthaft" icon={<span className="worthaft-icon-shimmer [&>svg]:size-full"><WorthaftIcon /></span>}>{settingsButton}</GameHeader> : <Header actions={settingsButton} />}
            <main className="flex-1 py-2 md:py-3">
                <div className="w-full max-w-sm mx-auto px-4 sm:px-0 flex flex-col items-center justify-start">
                    <div className="relative w-full mx-auto" style={{ maxWidth: `${boardWidth}px` }}>
                        <Grid
                            guesses={guesses}
                            currentGuess={currentGuess}
                            isShaking={isShaking}
                            currentRowIndex={guesses.length}
                            activeIndex={activeIndex}
                            onCellClick={setActiveIndex}
                            winningRowRef={winningRowRef}
                            isCelebrating={isCelebrating}
                            gameState={gameState}
                            settings={settings}
                        />
                        {keyboardHidden ? (
                            <HiddenKeyboardHotTip
                                hotTip={hotTip}
                                tipAvailable={settings.hotTipEnabled && gameState === 'playing' && !hotTip}
                                onHotTip={() => setShowHotTipDialog(true)}
                                animationsEnabled={settings.animationsEnabled}
                                activeRow={guesses.length}
                                tileHeight={getWorthaftTileDimensions(settings.tileWidth, settings.tileHeight).height}
                            />
                        ) : (
                            <Keyboard
                                onChar={handleChar}
                                onEnter={handleEnter}
                                onDelete={handleDelete}
                                letterStatuses={letterStatuses}
                                onHotTip={() => setShowHotTipDialog(true)}
                                hotTip={hotTip}
                                gameState={gameState}
                                settings={settings}
                                boardWidth={boardWidth}
                            />
                        )}
                    </div>
                    {gameState !== 'playing' && !isCelebrating && (
                        <Button ref={reopenResultRef} variant="outline" type="button" className="relative z-10 mt-4"
                            onClick={showCompletion}>
                            Spielergebnis ansehen
                        </Button>
                    )}
                    {/* Sonnenschein-Halbkreis-Glow hinter der Tastatur (laufende Motion) */}
                    <div
                        aria-hidden
                        className={cn("pointer-events-none relative -mt-10 flex justify-center overflow-visible", keyboardHidden && "hidden")}
                    >
                        <div
                            className="h-20 w-[140%] max-w-3xl animate-sun-glow rounded-[50%]"
                            style={{
                                background: 'radial-gradient(ellipse at 50% 100%, rgba(255,210,61,0.85) 0%, rgba(255,236,138,0.6) 25%, rgba(255,140,25,0.35) 50%, rgba(58,96,255,0.18) 72%, transparent 100%)',
                                filter: 'blur(45px)',
                                transform: 'translateY(35%)',
                            }}
                        />
                    </div>
                </div>
            </main>
            <Footer gamesSurface={gamesSurface} />
            {gameState !== 'playing' && (
                <ResultBanner
                    open={isDialogOpen}
                    onOpenChange={setIsDialogOpen}
                    solution={solution}
                    attempts={guesses.length}
                    desktopLayout={settings.desktopResultLayout}
                    mobileLayout={settings.mobileResultLayout}
                    animated={settings.animationsEnabled}
                    outcome={gameState}
                    stats={statsSummary}
                    timeToNextGame={timeToNextGame}
                    shareResult={() => void shareResults()}
                    openFeedback={gameState === 'won' && canGiveFeedback ? () => {
                        setIsDialogOpen(false);
                        setIsFeedbackOpen(true);
                    } : undefined}
                    onRestoreFocus={() => { if (!isFeedbackOpen) reopenResultRef.current?.focus({ preventScroll: true }); }}
                />
            )}
             <HotTipDisplay
                 isOpen={showHotTipDialog}
                 onOpenChange={setShowHotTipDialog}
                 onAccept={handleAcceptHotTip}
                 keyboardHidden={keyboardHidden}
             />
             <FeedbackDrawer
                 isOpen={isFeedbackOpen}
                 onOpenChange={(open) => {
                     setIsFeedbackOpen(open);
                     if (!open) {
                         feedbackClosedRef.current = true;
                         setCanGiveFeedback(!hasWorthaftFeedbackDecision(worthaftStorage, dailyDate));
                     }
                 }}
                 onAfterClose={() => setIsDialogOpen(true)}
                 solution={solution}
             />
            <WorthaftSettingsDialog
                isOpen={isSettingsOpen}
                onOpenChange={setIsSettingsOpen}
                settings={settings}
                setSettings={setSettings}
                onToggleMute={toggleMute}
                isMuted={isMuted}
                dailyDate={dailyDate}
                solution={solution}
                onRestoreFocus={() => settingsButtonRef.current?.focus()}
                beforeBackupReload={boardRestored => { if (boardRestored) rowTimerRef.current = null; }}
            />
            {invalidWord && (
                <InvalidWordModal
                    onOpenChange={(open) => { if (!open) setInvalidWord(null); }}
                    submission={invalidWord}
                />
            )}
        </div>
    );
}
