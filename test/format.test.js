import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plural, relativeTime } from '../app/format.js';

test('plural', () => {
  assert.equal(plural(1, 'score'), '1 score');
  assert.equal(plural(0, 'score'), '0 scores');
  assert.equal(plural(5, 'player'), '5 players');
});

test('relativeTime', () => {
  const now = 10_000_000;
  assert.equal(relativeTime(now - 5_000, now), 'just now');
  assert.equal(relativeTime(now + 5_000, now), 'just now');
  assert.equal(relativeTime(now - 120_000, now), '2 min ago');
  assert.equal(relativeTime(now - 3 * 3_600_000, now), '3 h ago');
  assert.equal(relativeTime(now - 2 * 86_400_000, now), '2 d ago');
});
