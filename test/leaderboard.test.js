import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyState } from '../app/model.js';
import {
  computeLeaderboard,
  entriesForActivity,
  participantActivityTotal,
  participantTotal,
} from '../app/leaderboard.js';
import { build } from './helpers.js';

const summary = (state) => computeLeaderboard(state).map((r) => [r.name, r.total, r.rank]);

test('empty state gives an empty list', () => {
  assert.deepEqual(computeLeaderboard(createEmptyState()), []);
});

test('a new player has 0 points', () => {
  assert.deepEqual(summary(build(['Ola'], [])), [['Ola', 0, 1]]);
});

test('points add up in one game and across games', () => {
  const state = build(['Ola'], ['Darts', 'Pool'], [['Ola', 'Darts', 3]]);
  assert.equal(computeLeaderboard(state)[0].total, 3);
  const more = build(['Ola'], ['Darts', 'Pool'], [['Ola', 'Darts', 3], ['Ola', 'Darts', 2]]);
  assert.equal(computeLeaderboard(more)[0].total, 5);
  const all = build(['Ola'], ['Darts', 'Pool'], [['Ola', 'Darts', 3], ['Ola', 'Darts', 2], ['Ola', 'Pool', 4]]);
  assert.equal(computeLeaderboard(all)[0].total, 9);
});

test('sorted high to low with ranks 1, 2, 3', () => {
  const state = build(['Ola', 'Per', 'Kari'], ['Darts', 'Pool'], [
    ['Ola', 'Darts', 5],
    ['Ola', 'Pool', 4],
    ['Per', 'Darts', 12],
  ]);
  assert.deepEqual(summary(state), [['Per', 12, 1], ['Ola', 9, 2], ['Kari', 0, 3]]);
});

test('ties share a rank and the next rank skips (1, 1, 3)', () => {
  const state = build(['Per', 'Ola', 'Kari'], ['Darts'], [
    ['Ola', 'Darts', 10],
    ['Per', 'Darts', 10],
    ['Kari', 'Darts', 4],
  ]);
  assert.deepEqual(summary(state), [['Ola', 10, 1], ['Per', 10, 1], ['Kari', 4, 3]]);
});

test('ranks 1, 2, 2, 4', () => {
  const state = build(['A', 'B', 'C', 'D'], ['G'], [
    ['A', 'G', 9],
    ['B', 'G', 5],
    ['C', 'G', 5],
    ['D', 'G', 1],
  ]);
  assert.deepEqual(computeLeaderboard(state).map((r) => r.rank), [1, 2, 2, 4]);
});

test('tied players are sorted by name, ignoring case', () => {
  // Names saved before auto-capitalise can still be lowercase.
  const state = build(['Zed', 'Anna', 'Bob'], []);
  state.participants = state.participants.map((p) => ({ ...p, name: p.name === 'Anna' ? p.name : p.name.toLowerCase() }));
  assert.deepEqual(computeLeaderboard(state).map((r) => r.name), ['Anna', 'bob', 'zed']);
});

test('entries for unknown players are ignored', () => {
  const state = build(['Ola'], ['Darts'], [['Ola', 'Darts', 3]]);
  state.entries.push({ id: 'z', participantId: 'ghost', activityId: 'a-Darts', points: 50, createdAt: 1 });
  assert.deepEqual(summary(state), [['Ola', 3, 1]]);
});

test('input state is not mutated', () => {
  const state = build(['B', 'A'], ['G'], [['A', 'G', 1]]);
  const snapshot = JSON.stringify(state);
  computeLeaderboard(state);
  assert.equal(JSON.stringify(state), snapshot);
});

test('participantTotal, participantActivityTotal and entriesForActivity', () => {
  const state = build(['Ola', 'Per'], ['Darts', 'Pool'], [
    ['Ola', 'Darts', 3],
    ['Ola', 'Pool', 4],
    ['Per', 'Darts', 1],
  ]);
  assert.equal(participantTotal(state, 'p-Ola'), 7);
  assert.equal(participantActivityTotal(state, 'p-Ola', 'a-Darts'), 3);
  assert.equal(participantActivityTotal(state, 'p-Per', 'a-Pool'), 0);
  assert.equal(entriesForActivity(state, 'a-Darts').length, 2);
});
