import { generatePuzzle, type Puzzle } from './bits-engine';
import { parseBitsState, serializeBitsState, type SavedBits } from './bits-storage';

const berlinDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Berlin',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

type DailyStorage = Pick<Storage, 'getItem' | 'setItem'>;
type DailySave = { game: SavedBits; saved: boolean };

export function getBitsDate(now = new Date()): string {
  return berlinDate.format(now);
}

export function getDailyBitsPuzzle(day: string): Puzzle {
  // Keep the seed contract stable so deployments cannot change the active board.
  return generatePuzzle(6, `daily-v1:${day}`);
}

export function getDailyBitsKey(day: string): string {
  return `pr-bits-daily-v1:${day}`;
}

function matchesPuzzle(saved: SavedBits, puzzle: Puzzle): boolean {
  return saved.puzzle.id === puzzle.id && saved.puzzle.size === puzzle.size &&
    puzzle.givens.every((cell, index) => cell === saved.puzzle.givens[index]) &&
    puzzle.solution.every((cell, index) => cell === saved.puzzle.solution[index]);
}

function readSaved(storage: DailyStorage, day: string, puzzle: Puzzle): SavedBits | null {
  const serialized = storage.getItem(getDailyBitsKey(day));
  const game = serialized === null ? null : parseBitsState(serialized);
  return game && matchesPuzzle(game, puzzle) ? { ...game, puzzle } : null;
}

export function readDailyBitsProgress(day: string, puzzle: Puzzle, storage?: DailyStorage): SavedBits | null {
  try {
    return readSaved(storage ?? window.localStorage, day, puzzle);
  } catch {
    // A cross-tab read never replaces the running round when storage is inaccessible.
    return null;
  }
}

export function loadDailyBits(day: string, storage?: DailyStorage): DailySave {
  const puzzle = getDailyBitsPuzzle(day);
  const fresh: SavedBits = {
    version: 1, puzzle, board: [...puzzle.givens], elapsed: 0, hints: 0, history: [], completed: false,
  };
  try {
    return { game: readSaved(storage ?? window.localStorage, day, puzzle) ?? fresh, saved: true };
  } catch {
    return { game: fresh, saved: false };
  }
}

export function saveDailyBits(day: string, game: SavedBits, timerOnly = false, storage?: DailyStorage): DailySave {
  try {
    const target = storage ?? window.localStorage;
    const saved = readSaved(target, day, game.puzzle);
    // A stale tab must never reopen a round another tab already finished.
    if (saved?.completed) return { game: saved, saved: true };
    const next = saved
      ? { ...(timerOnly ? saved : game), elapsed: Math.max(saved.elapsed, game.elapsed) }
      : game;
    // Do not emit storage events when two open tabs write the same timestamp.
    const key = getDailyBitsKey(day);
    const serialized = serializeBitsState(next);
    if (target.getItem(key) !== serialized) target.setItem(key, serialized);
    return { game: next, saved: true };
  } catch {
    return { game, saved: false };
  }
}
