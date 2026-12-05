export type WorthaftGameStatus = 'playing' | 'won' | 'lost';

export const canInteractWithWorthaftGame = (gameState: WorthaftGameStatus): boolean =>
  gameState === 'playing';

// Active per-row timer. Thinking time counts while the page is visible, but
// time with the page hidden or closed does not.
export type WorthaftRowTimer = {
  elapsedMs: number;
  startedAt: number | null;
};

export const WORTHAFT_ROW_START_KEY = 'worthaft-row-start';
const WORTHAFT_ROW_TIMER_VERSION = 1;

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const createWorthaftRowTimer = (now: number, elapsedMs = 0): WorthaftRowTimer => ({
  elapsedMs,
  startedAt: now,
});

export const getWorthaftRowElapsed = (timer: WorthaftRowTimer, now: number): number =>
  timer.elapsedMs + (timer.startedAt === null ? 0 : Math.max(0, now - timer.startedAt));

export const pauseWorthaftRowTimer = (timer: WorthaftRowTimer, now: number): WorthaftRowTimer => ({
  elapsedMs: getWorthaftRowElapsed(timer, now),
  startedAt: null,
});

export const resumeWorthaftRowTimer = (timer: WorthaftRowTimer, now: number): WorthaftRowTimer =>
  timer.startedAt === null ? { ...timer, startedAt: now } : timer;

// Only accumulated active time is persisted. A reload resumes from this value
// with a fresh start timestamp, so the gap between page visits is excluded.
export const readWorthaftRowTimer = (
  storage: Pick<StorageLike, 'getItem'>,
  today: string,
): number | null => {
  try {
    const raw = storage.getItem(WORTHAFT_ROW_START_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { version?: unknown; date?: unknown; elapsedMs?: unknown };
    if (
      parsed.version !== WORTHAFT_ROW_TIMER_VERSION ||
      parsed.date !== today ||
      typeof parsed.elapsedMs !== 'number' ||
      !Number.isFinite(parsed.elapsedMs) ||
      parsed.elapsedMs < 0
    ) {
      return null;
    }
    return parsed.elapsedMs;
  } catch {
    // This also rejects the legacy `date:wall-clock-start` format, whose
    // hidden/closed time cannot be separated from actual play time.
    return null;
  }
};

export const writeWorthaftRowTimer = (
  storage: Pick<StorageLike, 'setItem'>,
  today: string,
  elapsedMs: number,
): void => {
  try {
    storage.setItem(WORTHAFT_ROW_START_KEY, JSON.stringify({
      version: WORTHAFT_ROW_TIMER_VERSION,
      date: today,
      elapsedMs,
    }));
  } catch {
    // Storage may be unavailable (private mode); the in-memory ref still works.
  }
};

export const clearWorthaftRowStart = (storage: Pick<StorageLike, 'removeItem'>): void => {
  try {
    storage.removeItem(WORTHAFT_ROW_START_KEY);
  } catch {
    // Ignore - clearing is best-effort.
  }
};

// Letters already confirmed (blue/green "correct" tiles) by earlier guesses,
// placed at their positions. Unknown positions stay empty.
export const getConfirmedWorthaftLetters = (
  guesses: readonly { guess: string; statuses: readonly string[] }[],
  length: number,
): string[] => {
  const confirmed: string[] = Array(length).fill('');
  for (const { guess, statuses } of guesses) {
    const letters = Array.from(guess);
    for (let i = 0; i < length; i++) {
      if (statuses[i] === 'correct' && letters[i]) confirmed[i] = letters[i];
    }
  }
  return confirmed;
};

// Fills only empty cells so letters the player already typed are kept.
export const mergeConfirmedWorthaftLetters = (current: readonly string[], confirmed: readonly string[]): string[] =>
  current.map((letter, i) => letter || confirmed[i] || '');

export const getFirstEmptyWorthaftIndex = (letters: readonly string[]): number => {
  const index = letters.findIndex(letter => !letter);
  return index === -1 ? Math.max(0, letters.length - 1) : index;
};

// Resolve exact matches before consuming letters for partial matches so an
// extra duplicate never gets credited for a letter already placed correctly.
export function scoreWorthaftGuess(guess: string, solution: string) {
  const available = solution.split('');
  const statuses: ('correct' | 'present' | 'absent')[] = Array(guess.length).fill('absent');
  for (let i = 0; i < guess.length; i++) {
    if (guess[i] === solution[i]) {
      statuses[i] = 'correct';
      available[i] = '_';
    }
  }
  for (let i = 0; i < guess.length; i++) {
    const index = available.indexOf(guess[i]);
    if (statuses[i] !== 'correct' && index !== -1) {
      statuses[i] = 'present';
      available[index] = '_';
    }
  }
  return statuses;
}
