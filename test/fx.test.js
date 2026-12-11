import { test } from 'node:test';
import assert from 'node:assert/strict';
import { snailRank, snowWanted, WINNER_QUIPS, winnerQuip } from '../app/fx.js';

test('snow is on by default, off by default with reduced motion, and a saved choice wins', () => {
  assert.equal(snowWanted(null, false), true);
  assert.equal(snowWanted(null, true), false);
  assert.equal(snowWanted('off', false), false);
  assert.equal(snowWanted('on', true), true);
  assert.equal(snowWanted('junk', false), true);
});

test('the winner quip names the winner, joins shared winners, and is empty with no winner', () => {
  const first = () => 0;
  assert.equal(winnerQuip(['Ola'], first), WINNER_QUIPS[0]('Ola'));
  assert.match(winnerQuip(['Ola', 'Per'], first), /Ola and Per/);
  assert.match(winnerQuip(['Ola', 'Per', 'Kari'], first), /Ola, Per and Kari/);
  assert.equal(winnerQuip([], first), '');
  for (let i = 0; i < WINNER_QUIPS.length; i++) {
    assert.match(winnerQuip(['Ola'], () => i / WINNER_QUIPS.length), /Ola/);
  }
  assert.match(winnerQuip(['Ola'], () => 0.9999), /Ola/);
});

test('the snail goes to the last rank only with 3 or more players and a last rank after 1st', () => {
  const rows = (...ranks) => ranks.map((rank) => ({ rank }));
  assert.equal(snailRank(rows(1, 2, 3)), 3);
  assert.equal(snailRank(rows(1, 2, 2)), 2);
  assert.equal(snailRank(rows(1, 2)), null);
  assert.equal(snailRank(rows(1, 1, 1)), null);
  assert.equal(snailRank([]), null);
});
