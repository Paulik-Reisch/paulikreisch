import test from 'node:test';
import assert from 'node:assert/strict';
import { planSuggestionResolution, resolveWorthaftSuggestion, type SuggestionDependencies } from '../../src/lib/worthaft-suggestion-resolution';

const lists = { words: ['birne', 'apfel'], antiWords: ['idiot', 'xxxxx'] };

test('accepting "should exist" appends to solutions and lifts the block', () => {
  const plan = planSuggestionResolution(lists, { word: 'Mango', shouldExist: true }, 'accept');
  assert.deepEqual(plan.words, ['birne', 'apfel', 'mango']);
  assert.equal(plan.antiWords, null);
  assert.equal(plan.scheduleMayChange, true);
  const lifted = planSuggestionResolution(lists, { word: 'xxxxx', shouldExist: true }, 'accept');
  assert.deepEqual(lifted.antiWords, ['idiot']);
});

test('accepting "should not exist" and blocking both add to the blocked list only', () => {
  for (const [shouldExist, decision] of [[false, 'accept'], [true, 'block'], [null, 'block']] as const) {
    const plan = planSuggestionResolution(lists, { word: 'quark', shouldExist }, decision);
    assert.equal(plan.words, null);
    assert.deepEqual(plan.antiWords, ['idiot', 'xxxxx', 'quark']);
    assert.equal(plan.scheduleMayChange, false);
  }
});

test('blocking never removes a solution and is a no-op for an already blocked word', () => {
  assert.equal(planSuggestionResolution(lists, { word: 'birne', shouldExist: true }, 'block').words, null);
  assert.equal(planSuggestionResolution(lists, { word: 'idiot', shouldExist: false }, 'block').antiWords, null);
});

test('unclear or invalid suggestions cannot be accepted', () => {
  assert.throws(() => planSuggestionResolution(lists, { word: 'mango', shouldExist: undefined }, 'accept'), /nicht eindeutig/);
  assert.throws(() => planSuggestionResolution(lists, { word: 'zu lang', shouldExist: true }, 'block'), /gültiges/);
  assert.throws(() => planSuggestionResolution({ words: ['birne'], antiWords: ['xxxxx'] }, { word: 'xxxxx', shouldExist: true }, 'accept'), /leer/);
});

function harness(auth: boolean) {
  const calls: string[] = [];
  const deps: SuggestionDependencies = {
    authorize: async () => { calls.push('authorize'); return auth ? { id: 'admin' } : null; },
    resolve: async (_id, _rev, decision) => { calls.push(`resolve:${decision}`); return { word: 'mango', overlap: false, unchanged: false }; },
    expireLists: () => { calls.push('expire'); },
  };
  return { calls, deps };
}

test('unauthenticated or malformed requests never reach the repository', async () => {
  const anon = harness(false);
  assert.equal((await resolveWorthaftSuggestion('suggestions', 'abc', '1:2', 'accept', true, anon.deps)).success, false);
  assert.deepEqual(anon.calls, ['authorize']);
  const bad = harness(true);
  for (const args of [['feedback', 'abc', '1:2', 'accept'], ['suggestions', '../x', '1:2', 'accept'], ['suggestions', 'abc', 'x', 'accept'], ['suggestions', 'abc', '1:2', 'nuke']] as const) {
    assert.equal((await resolveWorthaftSuggestion(args[0], args[1], args[2], args[3], true, bad.deps)).success, false);
  }
  assert.deepEqual(bad.calls.filter(call => call.startsWith('resolve')), []);
});

test('cache expires only after a confirmed commit', async () => {
  const ok = harness(true);
  assert.equal((await resolveWorthaftSuggestion('suggestions', 'abc', '1:2', 'accept', true, ok.deps)).success, true);
  assert.deepEqual(ok.calls, ['authorize', 'resolve:accept', 'expire']);
  const failing = harness(true);
  failing.deps.resolve = async () => { throw new Error('private details'); };
  const result = await resolveWorthaftSuggestion('suggestions', 'abc', '1:2', 'block', false, failing.deps);
  assert.equal(result.success, false);
  assert.equal(result.message.includes('private'), false);
  assert.deepEqual(failing.calls, ['authorize']);
});
