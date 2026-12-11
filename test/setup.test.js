import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSetupEmpty, shouldShowWizard, wizardBlocker } from '../app/setup.js';
import { createEmptyState } from '../app/model.js';
import { build } from './helpers.js';

const empty = createEmptyState();

test('the wizard shows on empty data once the server (or local-only mode) has answered', () => {
  for (const status of ['synced', 'unsaved', 'local']) {
    assert.equal(shouldShowWizard({ state: empty, status }), true, status);
  }
});

test('the wizard never shows before the first reply, and not offline', () => {
  assert.equal(shouldShowWizard({ state: empty, status: null }), false);
  assert.equal(shouldShowWizard({ state: empty, status: 'offline' }), false);
});

test('the wizard does not show when there is a player or a game', () => {
  assert.equal(shouldShowWizard({ state: build(['Ola'], []), status: 'synced' }), false);
  assert.equal(shouldShowWizard({ state: build([], ['Darts']), status: 'synced' }), false);
  assert.equal(shouldShowWizard({ state: build(['Ola'], ['Darts']), status: 'local' }), false);
});

test('empty means no players and no games', () => {
  assert.equal(isSetupEmpty(empty), true);
  assert.equal(isSetupEmpty(build(['Ola'], [])), false);
  assert.equal(isSetupEmpty(build([], ['Darts'])), false);
});

test('an open wizard stays open when this phone adds data, and skip keeps it closed on empty data', () => {
  assert.equal(shouldShowWizard({ state: build(['Ola'], []), status: 'synced', open: true }), true);
  assert.equal(shouldShowWizard({ state: empty, status: 'synced', skipped: true }), false);
  assert.equal(shouldShowWizard({ state: empty, status: 'synced', skipped: false }), true);
});

test('step 1 needs a player; step 2 needs a player and a game', () => {
  assert.equal(wizardBlocker(1, empty), 'players');
  assert.equal(wizardBlocker(1, build(['Ola'], [])), null);
  assert.equal(wizardBlocker(1, build([], ['Darts'])), 'players');
  assert.equal(wizardBlocker(2, empty), 'players');
  assert.equal(wizardBlocker(2, build(['Ola'], [])), 'games');
  assert.equal(wizardBlocker(2, build([], ['Darts'])), 'players');
  assert.equal(wizardBlocker(2, build(['Ola'], ['Darts'])), null);
});
