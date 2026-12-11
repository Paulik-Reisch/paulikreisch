'use client';

import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useIsMobile } from '@/hooks/use-mobile';
import { initializeFirebase } from '@/firebase';
import { ensureWorthaftAuth } from '@/firebase/on-demand-auth';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { ThumbsUp, ThumbsDown, Check, MessageSquare, ShieldCheck } from 'lucide-react';
import { getWorthaftVoteDescription, type WorthaftVote } from '@/lib/worthaft-feedback';
import { getWorthaftDateString } from '@/lib/worthaft-daily-word';

type Vote = WorthaftVote | null;
type Step = 'ask' | 'details' | 'thanks';

const REASONS = [
  'ist kein (deutsches) Wort.',
  'ist zu schwer.',
  'ist zu leicht.',
  'ist ein Eigenname.',
  'ist veraltet.',
  'ist vulgär oder unangemessen.',
  'ist zu speziell / ein Fachbegriff.',
  'hat eine uneindeutige Schreibweise.',
  'steht im Plural.',
];

function getTodayString() {
  // The game day rolls over at midnight Europe/Berlin (see worthaft-daily-word),
  // so the feedback decision must be keyed by the same date. Using the device
  // timezone here split the keys for users outside Europe/Berlin.
  return getWorthaftDateString();
}

export default function FeedbackDrawer({
  isOpen,
  onOpenChange,
  solution,
  onSubmitted,
  onAfterClose,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  solution: string;
  onSubmitted?: () => void;
  onAfterClose: () => void;
}) {
  const isMobile = useIsMobile();
  const [step, setStep] = useState<Step>('ask');
  const [vote, setVote] = useState<Vote>(null);
  const [reasons, setReasons] = useState<Set<string>>(new Set());
  const [isSending, setIsSending] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setStep('ask');
      setVote(null);
      setReasons(new Set());
      setIsSending(false);
      setSubmitError(null);
    }
  }, [isOpen]);

  const handleVote = (v: Vote) => {
    setVote(v);
    setStep('details');
    setSubmitError(null);
  };

  const toggleReason = (reason: string) => {
    setReasons((prev) => {
      const next = new Set(prev);
      if (next.has(reason)) next.delete(reason);
      else next.add(reason);
      return next;
    });
  };

  const canSubmit = vote === 'up' || (vote === 'down' && reasons.size > 0);

  const handleSubmit = async () => {
    if (!canSubmit || isSending) return;
    // Positive feedback is a local acknowledgement only. It must never
    // create an Auth account or write to Firestore.
    if (vote === 'up') {
      try {
        localStorage.setItem(`worthaft-feedback-${getTodayString()}`, 'true');
      } catch {
        // Continue even if this browser cannot persist the local decision.
      }
      setStep('thanks');
      onSubmitted?.();
      return;
    }
    setIsSending(true);
    setSubmitError(null);
    const payload = {
      word: solution,
      vote,
      reasons: vote === 'down' ? Array.from(reasons) : [],
      date: getTodayString(),
      createdAt: serverTimestamp(),
    };
    try {
      const { auth, firestore } = initializeFirebase();
      await ensureWorthaftAuth(auth);
      await addDoc(collection(firestore, 'worthaft-feedback'), payload);
      try {
        localStorage.setItem(`worthaft-feedback-${payload.date}`, 'true');
      } catch (storageError) {
        console.error('Feedback was saved, but the local decision could not be stored:', storageError);
      }
      setStep('thanks');
      onSubmitted?.();
    } catch (err) {
      console.error('Feedback could not be saved:', err);
      setSubmitError('Feedback konnte nicht gespeichert werden');
    } finally {
      setIsSending(false);
    }
  };

  const handleSkip = () => {
    if (isSending) return;
    try {
      localStorage.setItem(`worthaft-feedback-${getTodayString()}`, 'skipped');
    } catch {
      // Storage may be unavailable; the user can still continue without feedback.
    }
    onOpenChange(false);
  };

  const content = (
    <>
      {step !== 'thanks' && (
        <div className="mb-2 flex items-center gap-2 pr-6">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
            Feedback
          </p>
        </div>
      )}

      <AnimatePresence mode="wait">
        {step === 'ask' && (
          <motion.div
            key="ask"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
          >
            <div className="mb-6 rounded-md bg-muted p-4 text-center">
              <p className="mb-3 text-sm text-foreground/80">Wie war das heutige Wort?</p>
              <div className="flex items-center justify-center gap-1.5">
                {solution.split('').map((letter, i) => (
                  <div
                    key={i}
                    className="flex h-9 w-9 items-center justify-center border-2 border-primary bg-primary text-base font-bold uppercase text-primary-foreground sm:h-10 sm:w-10 sm:text-lg"
                  >
                    {letter}
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-center gap-6">
              <button
                onClick={() => handleVote('up')}
                aria-label="Ja, das Wort war gut"
                className="group flex flex-col items-center gap-2"
              >
                <span className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-border text-muted-foreground transition group-hover:-translate-y-0.5 group-hover:border-primary group-hover:text-primary group-hover:shadow-md">
                  <ThumbsUp className="h-7 w-7" />
                </span>
                <span className="text-xs font-semibold text-muted-foreground group-hover:text-primary">
                  Gut
                </span>
              </button>
              <button
                onClick={() => handleVote('down')}
                aria-label="Nein, das Wort war nicht gut"
                className="group flex flex-col items-center gap-2"
              >
                <span className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-border text-muted-foreground transition group-hover:-translate-y-0.5 group-hover:border-destructive group-hover:text-destructive group-hover:shadow-md">
                  <ThumbsDown className="h-7 w-7" />
                </span>
                <span className="text-xs font-semibold text-muted-foreground group-hover:text-destructive">
                  Nicht gut
                </span>
              </button>
            </div>
          </motion.div>
        )}

        {step === 'details' && (
          <motion.div
            key="details"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
          >
            <div className="mb-4 flex items-center gap-3 rounded-md bg-muted p-3">
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                  vote === 'up'
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-destructive text-destructive-foreground'
                }`}
              >
                {vote === 'up' ? <ThumbsUp className="h-5 w-5" /> : <ThumbsDown className="h-5 w-5" />}
              </span>
              <p className="text-sm">
                Du findest <span className="font-bold uppercase tracking-wide">{solution}</span> {vote && getWorthaftVoteDescription(vote)}.
              </p>
              <button
                onClick={() => setStep('ask')}
                className="ml-auto text-xs font-semibold text-muted-foreground underline underline-offset-2 hover:text-foreground"
              >
                Ändern
              </button>
            </div>

            {vote === 'down' && (
              <div className="mb-4">
                <h3 className="mb-0.5 text-base font-bold font-headline">Das Wort ...</h3>
                <p className="mb-3 text-xs text-muted-foreground">(Mehrfachauswahl möglich)</p>
                <div className="max-h-[260px] space-y-2 overflow-y-auto pr-1">
                  {REASONS.map((reason) => {
                    const selected = reasons.has(reason);
                    return (
                      <button
                        key={reason}
                        onClick={() => toggleReason(reason)}
                        aria-pressed={selected}
                        className={`flex w-full items-start gap-3 rounded-md border px-3 py-2.5 text-left text-sm transition ${
                          selected
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-input bg-background text-foreground hover:border-primary/60'
                        }`}
                      >
                        <span
                          className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border-2 ${
                            selected ? 'border-primary-foreground bg-primary-foreground text-primary' : 'border-muted-foreground'
                          }`}
                        >
                          {selected && <Check className="h-3 w-3" />}
                        </span>
                        {reason}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <Button
              onClick={handleSubmit}
              disabled={!canSubmit || isSending}
              className="w-full rounded-full"
            >
              {isSending ? 'Wird gesendet ...' : 'Feedback senden'}
            </Button>
            {submitError && <p role="alert" className="whitespace-pre-line mt-3 text-center text-sm text-destructive">{submitError}</p>}
          </motion.div>
        )}

        {step === 'thanks' && (
          <motion.div
            key="thanks"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.25 }}
            className="flex flex-col items-center py-4 text-center"
          >
            <span className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary text-primary-foreground animate-in zoom-in-95 duration-300">
              <Check className="h-8 w-8" />
            </span>
            <h2 className="font-headline mb-1.5 text-xl font-extrabold">Danke für Dein Feedback!</h2>
            <Button variant="outline" onClick={() => onOpenChange(false)} className="rounded-full px-6">
              Schließen
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
      {step !== 'thanks' && (
        <Button
          type="button"
          variant="ghost"
          disabled={isSending}
          onClick={handleSkip}
          className="mt-4 min-h-11 w-full rounded-full text-muted-foreground"
        >
          Überspringen
        </Button>
      )}
    </>
  );

  const handleOpenAutoFocus = (event: Event) => {
    // Focus the dialog itself so neither vote looks preselected. Tab still
    // moves into its controls and shows the normal keyboard focus indicator.
    if (event.target instanceof HTMLElement) {
      event.preventDefault();
      event.target.focus({ preventScroll: true });
    }
  };

  const handleCloseAutoFocus = (event: Event) => {
    event.preventDefault();
    // A breakpoint change can unmount the active dialog while it is still open.
    if (!isOpen) onAfterClose();
  };

  if (isMobile) {
    return (
      <Sheet open={isOpen} onOpenChange={onOpenChange}>
        <SheetContent side="bottom" onOpenAutoFocus={handleOpenAutoFocus} onCloseAutoFocus={handleCloseAutoFocus} className="p-0 pt-0 max-h-[90vh] overflow-y-auto rounded-t-lg outline-none motion-reduce:animate-none">
          <div className="p-6">
            <SheetHeader className="text-left sr-only">
              <SheetTitle>Feedback</SheetTitle>
              <SheetDescription>Bewerte das heutige Wort</SheetDescription>
            </SheetHeader>
            {content}
          </div>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent onOpenAutoFocus={handleOpenAutoFocus} onCloseAutoFocus={handleCloseAutoFocus} className="p-0 max-w-sm rounded-t-lg overflow-hidden outline-none motion-reduce:animate-none">
        <div className="p-6">
          <DialogHeader className="sr-only">
            <DialogTitle>Feedback</DialogTitle>
            <DialogDescription>Bewerte das heutige Wort</DialogDescription>
          </DialogHeader>
          {content}
        </div>
      </DialogContent>
    </Dialog>
  );
}
