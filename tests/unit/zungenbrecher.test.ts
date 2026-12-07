import test from 'node:test';
import assert from 'node:assert/strict';
import { nextTwister, twisters } from '../../src/app/zungenbrecher-trainer/data';

test('twisters are non-empty and unique', () => {
  assert.ok(twisters.length >= 10);
  assert.equal(new Set(twisters.map((t) => t.text)).size, twisters.length);
});
test('nextTwister respects level and never repeats the current one', () => {
  for (let i = 0; i < 50; i++) {
    const n = nextTwister(1, 0);
    assert.notEqual(n, 0);
    assert.equal(twisters[n].level, 1);
  }
});
