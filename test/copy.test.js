import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deletedPlayerMessage } from '../app/copy.js';

test('the delete toast names what went with the player and leaves out parts that are 0', () => {
  assert.equal(deletedPlayerMessage('Ola', 0, 0), 'Deleted Ola.');
  assert.equal(deletedPlayerMessage('Ola', 3, 0), 'Deleted Ola and 3 scores.');
  assert.equal(deletedPlayerMessage('Ola', 1, 0), 'Deleted Ola and 1 score.');
  assert.equal(deletedPlayerMessage('Ola', 0, 1), 'Deleted Ola and 1 expense.');
  assert.equal(deletedPlayerMessage('Ola', 0, 2), 'Deleted Ola and 2 expenses.');
  assert.equal(deletedPlayerMessage('Kari', 3, 2), 'Deleted Kari, 3 scores and 2 expenses.');
  assert.equal(deletedPlayerMessage('Kari', 1, 1), 'Deleted Kari, 1 score and 1 expense.');
});
