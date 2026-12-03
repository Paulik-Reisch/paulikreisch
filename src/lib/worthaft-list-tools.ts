import { getWorthaftWordIndex } from './worthaft-daily-word';

const WORD = /^[a-zäöüß]{5}$/;

export type ListToolResult = {
  /** The new list, one word per entry. */
  words: string[];
  /** Words that were applied (added or removed). */
  applied: string[];
  /** Entries ignored because they are not five German letters. */
  invalid: string[];
  /** Valid entries ignored because they were already present (add) or absent (remove). */
  skipped: string[];
};

const normalize = (value: string) => value.trim().normalize('NFC').toLocaleLowerCase('de');

/** Split pasted text at commas, semicolons and whitespace; keeps order and drops empty parts. */
export function parseWordInput(input: string): string[] {
  return input.split(/[\s,;]+/).map(normalize).filter(Boolean);
}

function classify(entries: string[]) {
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const entry of entries) (WORD.test(entry) ? valid : invalid).push(entry);
  return { valid: [...new Set(valid)], invalid: [...new Set(invalid)] };
}

/** Append new words at the end, so existing positions stay as they are. */
export function addWords(list: readonly string[], input: string): ListToolResult {
  const { valid, invalid } = classify(parseWordInput(input));
  const present = new Set(list.map(normalize));
  const applied = valid.filter(word => !present.has(word));
  return { words: [...list, ...applied], applied, invalid, skipped: valid.filter(word => present.has(word)) };
}

export function removeWords(list: readonly string[], input: string): ListToolResult {
  const { valid, invalid } = classify(parseWordInput(input));
  const present = new Set(list.map(normalize));
  const applied = valid.filter(word => present.has(word));
  const drop = new Set(applied);
  return { words: list.filter(word => !drop.has(normalize(word))), applied, invalid, skipped: valid.filter(word => !present.has(word)) };
}

/**
 * Fisher-Yates shuffle. With pin set, the pinned word is moved to the position that the given date
 * selects in the new list, so a word that is already today's solution stays today's solution.
 */
export function shuffleWords(list: readonly string[], options: { pin?: { word: string; date: string }; random?: () => number } = {}): string[] {
  const random = options.random ?? Math.random;
  const result = [...list];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  const from = options.pin ? result.indexOf(options.pin.word) : -1;
  if (options.pin && from >= 0) {
    const to = getWorthaftWordIndex(result.length, options.pin.date);
    [result[from], result[to]] = [result[to], result[from]];
  }
  return result;
}
