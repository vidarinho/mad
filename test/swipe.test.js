import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTION_WIDTH, decideSwipe, MAX_PULL, swipeOffset } from '../app/swipe.js';

test('movement under 8 px is a tap', () => {
  assert.equal(decideSwipe(-5, 3, 0), 'tap');
  assert.equal(decideSwipe(0, 0, 0), 'tap');
  assert.equal(decideSwipe(7, 0, 0), 'tap');
});

test('a mostly vertical move is left to the browser to scroll', () => {
  assert.equal(decideSwipe(-10, 40, -1), 'scroll');
  assert.equal(decideSwipe(-9, 9, -1), 'scroll', 'equal distance is not horizontal');
  assert.equal(decideSwipe(3, 30, 0), 'scroll');
});

test('a left drag of 44 px or more opens, less than that closes', () => {
  assert.equal(decideSwipe(-44, 2, 0), 'open');
  assert.equal(decideSwipe(-120, 5, 0), 'open');
  assert.equal(decideSwipe(-43, 2, 0), 'close');
  assert.equal(decideSwipe(-20, 0, 0), 'close');
});

test('a fast leftward flick opens, a fast rightward flick closes', () => {
  assert.equal(decideSwipe(-20, 2, -0.6), 'open');
  assert.equal(decideSwipe(-20, 2, -0.5), 'close', '0.5 px/ms is not above the limit');
  assert.equal(decideSwipe(60, 2, 0.8, true), 'close');
  assert.equal(decideSwipe(-60, 2, 0.8), 'close');
});

test('a right drag on a closed row does nothing', () => {
  assert.equal(decideSwipe(60, 3, 0), 'close');
  assert.equal(swipeOffset(false, 60), 0);
});

test('an open row closes when dragged right past half, and stays open for a small drag', () => {
  assert.equal(decideSwipe(60, 0, 0, true), 'close');
  assert.equal(decideSwipe(30, 0, 0, true), 'open');
  assert.equal(decideSwipe(44, 0, 0, true), 'open', 'ends exactly half open');
  assert.equal(decideSwipe(45, 0, 0, true), 'close');
});

test('the row follows the finger 1:1 up to 88 px, then with resistance up to 160 px', () => {
  assert.equal(swipeOffset(false, -30), -30);
  assert.equal(swipeOffset(false, -ACTION_WIDTH), -ACTION_WIDTH);
  assert.equal(swipeOffset(false, -ACTION_WIDTH - 50), -ACTION_WIDTH - 20);
  assert.equal(swipeOffset(false, -1000), -MAX_PULL);
  assert.equal(swipeOffset(true, -10), -ACTION_WIDTH - 4);
  assert.equal(swipeOffset(true, 20), -68);
  assert.equal(swipeOffset(true, 500), 0);
});
