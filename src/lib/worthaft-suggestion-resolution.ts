import { parseWorthaftWordList } from './worthaft-word-list-shared';
import { assertDocumentId, assertRevision, WorthaftEditorError, type EditorResult } from './worthaft-editor-service';

export type SuggestionDecision = 'accept' | 'block';
export type SuggestionResolutionPlan = {
  word: string;
  words: string[] | null;
  antiWords: string[] | null;
  /** True when the solution list grows, which can shift the future daily-word schedule. */
  scheduleMayChange: boolean;
  audit: { action: string; details: string };
};

const WORD = /^[a-zäöüß]{5}$/;

export function assertSuggestionDecision(value: unknown): asserts value is SuggestionDecision {
  if (value !== 'accept' && value !== 'block') throw new WorthaftEditorError('Ungültige Entscheidung.');
}

/**
 * Pure plan for resolving one word suggestion against the current lists.
 * Accepting "should be a word" appends the word to the solution list and lifts it from the blocked list.
 * Accepting "should not be a word" and blocking both add it to the blocked list.
 * Blocking never removes solutions, so an existing solution is reported by the caller as an overlap.
 */
export function planSuggestionResolution(
  lists: { words: readonly string[]; antiWords: readonly string[] },
  suggestion: { word: unknown; shouldExist: unknown },
  decision: SuggestionDecision,
): SuggestionResolutionPlan {
  const word = typeof suggestion.word === 'string' ? suggestion.word.trim().normalize('NFC').toLocaleLowerCase('de') : '';
  if (!WORD.test(word)) throw new WorthaftEditorError('Dieser Vorschlag enthält kein gültiges fünfstelliges Wort.');
  const words = parseWorthaftWordList([...lists.words], 'words');
  const antiWords = parseWorthaftWordList([...lists.antiWords], 'anti-words');
  const addsToWords = decision === 'accept' && suggestion.shouldExist === true;
  if (decision === 'accept' && typeof suggestion.shouldExist !== 'boolean') {
    throw new WorthaftEditorError('Dieser Vorschlag ist nicht eindeutig. Bitte löschen oder sperren.');
  }
  if (addsToWords) {
    const nextWords = words.includes(word) ? null : [...words, word];
    const nextAnti = antiWords.includes(word) ? antiWords.filter(entry => entry !== word) : null;
    if (nextAnti && nextAnti.length === 0) throw new WorthaftEditorError('Die Sperrliste darf nicht leer werden.');
    return {
      word, words: nextWords, antiWords: nextAnti, scheduleMayChange: nextWords !== null,
      audit: { action: 'Worthaft-Vorschlag akzeptiert', details: `${word}: Wörterliste${nextAnti ? ', aus Sperrliste entfernt' : ''}` },
    };
  }
  return {
    word, words: null, antiWords: antiWords.includes(word) ? null : [...antiWords, word], scheduleMayChange: false,
    audit: { action: 'Worthaft-Vorschlag gesperrt', details: `${word}: Sperrliste` },
  };
}

export type SuggestionDependencies = {
  authorize: () => Promise<{ id: string } | null>;
  resolve: (id: string, revision: string, decision: SuggestionDecision, acknowledgeSchedule: boolean, actor: string) => Promise<{ word: string; overlap: boolean; unchanged: boolean }>;
  expireLists: () => void;
};

/** Authorize before any repository access, including malformed requests. The cache expires only after a confirmed commit. */
export async function resolveWorthaftSuggestion(
  kind: unknown, id: unknown, revision: unknown, decision: unknown, acknowledgeSchedule: unknown, dependencies: SuggestionDependencies,
): Promise<EditorResult> {
  const actor = await dependencies.authorize();
  if (!actor) return { success: false, message: 'Bitte erneut anmelden.' };
  try {
    if (kind !== 'suggestions') throw new WorthaftEditorError('Ungültiger Bereich.');
    assertDocumentId(id); assertRevision(revision); assertSuggestionDecision(decision);
    const result = await dependencies.resolve(id, revision, decision, acknowledgeSchedule === true, actor.id);
    let cacheNote = '';
    try { dependencies.expireLists(); } catch { cacheNote = ' Der Spielcache konnte nicht geleert werden. Bitte „Wortlisten neu laden“ ausführen.'; }
    const verb = decision === 'accept' ? 'übernommen' : 'gesperrt';
    const overlap = result.overlap ? ' Das Wort steht weiterhin in der Wörterliste.' : '';
    return { success: true, message: `„${result.word.toUpperCase()}“ ${verb}, Vorschlag gelöscht.${overlap}${cacheNote}` };
  } catch (error) {
    return { success: false, message: error instanceof WorthaftEditorError ? error.message : 'Aktion fehlgeschlagen. Der Vorschlag blieb unverändert. Bitte neu laden.' };
  }
}

