import { getWorthaftWordOfTheDay } from './worthaft-daily-word';
import { ENDGEGNER_WORDS } from './worthaft-endgegner-words';
import { uppercaseWorthaftWord } from './worthaft-letters';
import { WORTHAFT_ANTI_WORDS } from './worthaft-anti-words';
import { WORDS } from './worthaft-words';

export const ENDGEGNER_ATTEMPTS = 12;
export const ENDGEGNER_TIME = 360_000;
export const ENDGEGNER_STORAGE = 'worthaft-endgegner-v1';

export type EndgegnerRound = { day: string; deadline: number; guesses: string[] };
export type EndgegnerStatus = 'won' | 'spent' | 'timeout' | 'playing';

const valid = new Set(WORDS.map(uppercaseWorthaftWord));
for (const word of WORTHAFT_ANTI_WORDS) valid.delete(uppercaseWorthaftWord(word));

export const getEndgegnerSolution = (day: string) => getWorthaftWordOfTheDay(ENDGEGNER_WORDS, day);
export const isEndgegnerGuess = (word: string) => /^[A-ZÄÖÜẞ]{5}$/.test(word) && valid.has(word);

export function startEndgegner(day: string, now: number): EndgegnerRound {
  return { day, deadline: now + ENDGEGNER_TIME, guesses: [] };
}

export function remainingEndgegner(round: EndgegnerRound, now: number) {
  return Math.max(0, Math.min(ENDGEGNER_TIME, round.deadline - now));
}

export function endgegnerStatus(round: EndgegnerRound, solution: string, now: number): EndgegnerStatus {
  if (round.guesses.at(-1) === solution) return 'won';
  if (round.guesses.length >= ENDGEGNER_ATTEMPTS) return 'spent';
  return now >= round.deadline ? 'timeout' : 'playing';
}

export function submitEndgegner(round: EndgegnerRound, guess: string, solution: string, now: number): EndgegnerRound {
  if (endgegnerStatus(round, solution, now) !== 'playing' || !isEndgegnerGuess(guess) || round.guesses.includes(guess)) return round;
  return { ...round, guesses: [...round.guesses, guess] };
}

export function parseEndgegner(raw: string | null, day: string): EndgegnerRound | null {
  try {
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<EndgegnerRound> | null;
    if (!value || value.day !== day || typeof value.deadline !== 'number' || !Number.isSafeInteger(value.deadline) || value.deadline <= 0 ||
      !Array.isArray(value.guesses) || value.guesses.length > ENDGEGNER_ATTEMPTS ||
      !value.guesses.every(word => typeof word === 'string' && isEndgegnerGuess(word))) return null;
    return { day, deadline: value.deadline, guesses: value.guesses };
  } catch {
    return null;
  }
}
