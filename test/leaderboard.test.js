import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyState } from '../app/model.js';
import { computeLeaderboard, gameResult, participantTotal, rankingForActivity } from '../app/leaderboard.js';
import { build } from './helpers.js';

const summary = (state) => computeLeaderboard(state).map((r) => [r.name, r.total, r.rank]);

test('empty state gives an empty list', () => {
  assert.deepEqual(computeLeaderboard(createEmptyState()), []);
});

test('a new player has 0 points', () => {
  assert.deepEqual(summary(build(['Ola'], [])), [['Ola', 0, 1]]);
});

test('a ranked game gives place points plus bonus, and points add up across games', () => {
  const one = build(['Ola', 'Per'], ['Darts', 'Pool'], [['Darts', ['Ola', 'Per']]]);
  assert.deepEqual(summary(one), [['Ola', 4, 1], ['Per', 2, 2]]);
  const two = build(['Ola', 'Per'], ['Darts', 'Pool'], [['Darts', ['Ola', 'Per']], ['Pool', ['Per', 'Ola']]]);
  assert.deepEqual(summary(two), [['Ola', 6, 1], ['Per', 6, 1]]);
});

test('AC19: Darts as case A and Pool as case C give Ola 14, Per 10, Kari 8, Nils 4, Jon 2', () => {
  const names = ['Ola', 'Per', 'Kari', 'Nils', 'Jon'];
  const state = build(names, ['Darts', 'Pool'], [['Darts', names], ['Pool', names, ['Kari']]]);
  assert.deepEqual(summary(state), [['Ola', 14, 1], ['Per', 10, 2], ['Kari', 8, 3], ['Nils', 4, 4], ['Jon', 2, 5]]);
});

test('AC20: a tie for first gives both 7 and rank 1, and the next player rank 3', () => {
  const names = ['Ola', 'Per', 'Kari', 'Nils', 'Jon'];
  const state = build(names, ['Darts'], [['Darts', names, ['Per']]]);
  assert.deepEqual(summary(state), [['Ola', 7, 1], ['Per', 7, 1], ['Kari', 3, 3], ['Nils', 2, 4], ['Jon', 1, 5]]);
});

test('a player who did not play gets nothing and keeps their total from other games', () => {
  const names = ['Ola', 'Per', 'Kari', 'Nils', 'Jon'];
  const state = build(names, ['Darts', 'Pool'], [['Pool', names], ['Darts', ['Ola', 'Per', 'Kari', 'Nils']]]);
  // Darts has N = 4: 6, 4, 2, 1. Jon is not in it and keeps the 1 from Pool.
  assert.deepEqual(summary(state), [['Ola', 13, 1], ['Per', 9, 2], ['Kari', 5, 3], ['Nils', 3, 4], ['Jon', 1, 5]]);
});

test('sorted high to low with ranks 1, 2, 3', () => {
  const state = build(['Ola', 'Per', 'Kari'], ['Darts', 'Pool'], [
    ['Darts', ['Per', 'Ola', 'Kari']],
    ['Pool', ['Per', 'Kari', 'Ola']],
  ]);
  assert.deepEqual(summary(state), [['Per', 10, 1], ['Kari', 4, 2], ['Ola', 4, 2]]);
});

test('ties share a rank and the next rank skips (1, 1, 3)', () => {
  const state = build(['Per', 'Ola', 'Kari'], ['Darts'], [['Darts', ['Ola', 'Per', 'Kari'], ['Per']]]);
  assert.deepEqual(summary(state), [['Ola', 5, 1], ['Per', 5, 1], ['Kari', 1, 3]]);
});

test('ranks 1, 2, 2, 4', () => {
  const state = build(['A', 'B', 'C', 'D'], ['G'], [['G', ['A', 'B', 'C', 'D'], ['C']]]);
  assert.deepEqual(computeLeaderboard(state).map((r) => r.rank), [1, 2, 2, 4]);
});

test('tied players are sorted by name, ignoring case', () => {
  // Names saved before auto-capitalise can still be lowercase.
  const state = build(['Zed', 'Anna', 'Bob'], []);
  state.participants = state.participants.map((p) => ({ ...p, name: p.name === 'Anna' ? p.name : p.name.toLowerCase() }));
  assert.deepEqual(computeLeaderboard(state).map((r) => r.name), ['Anna', 'bob', 'zed']);
});

test('a ranking that lists an unknown player does not add points to anyone else', () => {
  const state = build(['Ola', 'Per'], ['Darts'], [['Darts', ['Ola', 'Per']]]);
  state.rankings[0].players.push({ participantId: 'ghost', place: 3 });
  assert.deepEqual(summary(state).map((r) => r[0]), ['Ola', 'Per']);
});

test('input state is not mutated', () => {
  const state = build(['B', 'A'], ['G'], [['G', ['A', 'B']]]);
  const snapshot = JSON.stringify(state);
  computeLeaderboard(state);
  gameResult(state, 'a-G');
  assert.equal(JSON.stringify(state), snapshot);
});

test('participantTotal adds the points of every ranked game', () => {
  const state = build(['Ola', 'Per'], ['Darts', 'Pool'], [['Darts', ['Ola', 'Per']], ['Pool', ['Ola', 'Per']]]);
  assert.equal(participantTotal(state, 'p-Ola'), 8);
  assert.equal(participantTotal(state, 'p-Per'), 4);
  assert.equal(participantTotal(state, 'nobody'), 0);
});

test('gameResult lists the players by place with their points, and who did not play', () => {
  const names = ['Ola', 'Per', 'Kari', 'Nils', 'Jon'];
  const state = build(names, ['Darts', 'Pool'], [['Darts', ['Ola', 'Per', 'Kari', 'Nils'], ['Kari']]]);
  const result = gameResult(state, 'a-Darts');
  assert.deepEqual(result.rows.map((r) => [r.name, r.place, r.total]), [['Ola', 1, 6], ['Per', 2, 4], ['Kari', 2, 4], ['Nils', 4, 1]]);
  assert.deepEqual(result.didNotPlay, ['Jon']);
  assert.equal(gameResult(state, 'a-Pool'), null);
  assert.equal(rankingForActivity(state, 'a-Pool'), null);
});

test('a player added after the ranking is listed under did not play', () => {
  const state = build(['Ola', 'Per', 'Kari'], ['Darts'], [['Darts', ['Ola', 'Per', 'Kari']]]);
  const later = { ...state, participants: [...state.participants, { id: 'p-Nils', name: 'Nils' }] };
  assert.deepEqual(gameResult(later, 'a-Darts').didNotPlay, ['Nils']);
  assert.deepEqual(summary(later).find((r) => r[0] === 'Nils'), ['Nils', 0, 4]);
});
