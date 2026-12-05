import test from 'node:test';
import assert from 'node:assert/strict';
import { describeSave, isCurrentTransfer, previewTransfer } from '../../src/app/konto/transfer-state';
import type { CloudGameSave } from '../../src/lib/games-account/cloud-saves';

const game = 'sudoku';
const cloud = (payload: string, revision = 1): CloudGameSave => ({ game, payload, revision, updatedAtMs: 42 });

test('Games account distinguishes a tombstone, an absent save and an exact match', () => {
  assert.equal(describeSave(null, null), 'empty');
  assert.equal(describeSave(null, cloud('')), 'empty');
  assert.equal(describeSave('local', cloud('')), 'local');
  assert.equal(describeSave('one', cloud('one')), 'same');
  assert.equal(describeSave('one', cloud('two')), 'different');
  assert.equal(describeSave(null, cloud('two')), 'cloud');
});

test('privately previewed choice must have a source and can retain a tombstone revision', () => {
  const tombstone = cloud('', 8);
  assert.equal(previewTransfer('uid', game, 'restore', 'local', tombstone), null);
  assert.equal(previewTransfer('uid', game, 'upload', null, cloud('another')), null);
  assert.equal(previewTransfer('uid', game, 'upload', 'local', tombstone)?.cloud?.revision, 8);
  assert.equal(previewTransfer('uid', game, 'upload', 'same', cloud('same')), null);
  assert.equal(previewTransfer('uid', game, 'upload', 'local', { ...tombstone, game: 'bits' }), null);
});

test('an account switch, local save change, cloud edit or tombstone transition invalidates confirmation', () => {
  const remote = cloud('original', 9);
  const choice = previewTransfer('uid', game, 'restore', 'local', remote)!;
  assert.equal(isCurrentTransfer(choice, 'uid', 'local', remote), true);
  assert.equal(isCurrentTransfer(choice, 'other', 'local', remote), false);
  assert.equal(isCurrentTransfer(choice, 'uid', 'edited', remote), false);
  assert.equal(isCurrentTransfer(choice, 'uid', 'local', cloud('original', 10)), false);
  assert.equal(isCurrentTransfer(choice, 'uid', 'local', cloud('different', 9)), false);
  assert.equal(isCurrentTransfer(choice, 'uid', 'local', cloud('', 10)), false);
  assert.equal(isCurrentTransfer(choice, 'uid', 'local', null), false);
});
