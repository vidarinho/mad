import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPad, padAdd, padBackspace, padDigit } from '../app/keypad.js';

const press = (pad, keys) => [...keys].reduce((p, k) => padDigit(p, k), pad);

test('starts at 0 and untouched', () => {
  const pad = createPad();
  assert.equal(pad.text, '0');
  assert.equal(pad.touched, false);
});

test('first digit replaces the start value, later digits append', () => {
  assert.equal(press(createPad(), '12').text, '12');
  assert.equal(press(createPad(10), '7').text, '7');
  assert.equal(press(createPad(10), '73').text, '73');
});

test('typing 0 first is a deliberate zero', () => {
  const pad = padDigit(createPad(), '0');
  assert.equal(pad.text, '0');
  assert.equal(pad.touched, true);
});

test('no leading zeros', () => {
  assert.equal(press(createPad(), '007').text, '7');
});

test('at most 4 digits, extra digits are rejected', () => {
  const full = press(createPad(), '1234');
  assert.equal(full.text, '1234');
  const over = padDigit(full, '5');
  assert.equal(over.text, '1234');
  assert.equal(over.rejected, true);
});

test('backspace removes the last digit and ends at 0', () => {
  assert.equal(padBackspace(press(createPad(), '12')).text, '1');
  assert.equal(padBackspace(padBackspace(press(createPad(), '12'))).text, '0');
  assert.equal(padBackspace(createPad(0)).text, '0');
});

test('quick buttons add to the value', () => {
  let pad = padAdd(createPad(), 5);
  assert.equal(pad.text, '5');
  assert.equal(pad.touched, true);
  pad = padAdd(pad, 10);
  assert.equal(pad.text, '15');
  pad = padDigit(pad, '2');
  assert.equal(pad.text, '152');
});

test('quick button over 9999 is rejected', () => {
  const pad = padAdd(press(createPad(), '9995'), 10);
  assert.equal(pad.text, '9995');
  assert.equal(pad.rejected, true);
});

test('non-digit keys are ignored', () => {
  assert.equal(padDigit(createPad(), '-').text, '0');
});
