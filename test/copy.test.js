import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deletedGameMessage, deletedPlayerMessage, RANKING } from '../app/copy.js';

test('the delete toast names the rankings and expenses that changed and leaves out parts that are 0', () => {
  assert.equal(deletedPlayerMessage('Ola', 0, 0), 'Deleted Ola.');
  assert.equal(deletedPlayerMessage('Ola', 3, 0), 'Deleted Ola from 3 rankings.');
  assert.equal(deletedPlayerMessage('Ola', 1, 0), 'Deleted Ola from 1 ranking.');
  assert.equal(deletedPlayerMessage('Ola', 0, 1), 'Deleted Ola and 1 expense.');
  assert.equal(deletedPlayerMessage('Ola', 0, 2), 'Deleted Ola and 2 expenses.');
  assert.equal(deletedPlayerMessage('Kari', 3, 2), 'Deleted Kari from 3 rankings and 2 expenses.');
  assert.equal(deletedPlayerMessage('Kari', 1, 1), 'Deleted Kari from 1 ranking and 1 expense.');
});

test('the delete game toast says when the ranking went with the game', () => {
  assert.equal(deletedGameMessage('Darts', false), 'Deleted Darts.');
  assert.equal(deletedGameMessage('Darts', true), 'Deleted Darts and its ranking.');
});

test('points lines say points, bonus and shared places', () => {
  const row = { points: 5, bonus: 2, shared: false };
  assert.equal(RANKING.pointsLine(row), '5 points + 2 bonus');
  assert.equal(RANKING.pointsLine({ ...row, shared: true }), '5 points + 2 bonus, shared');
  assert.equal(RANKING.pointsLine({ points: 1, bonus: 0, shared: false }), '1 point');
  assert.equal(RANKING.placeLive('Per', 1, 5, 7), 'Per, place 1 of 5, 7 points');
});
