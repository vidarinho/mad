import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadState, saveState, STORAGE_KEY } from '../app/storage.js';
import { createEmptyState } from '../app/model.js';
import { build } from './helpers.js';

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = String(v);
    },
  };
}

const valid = () => build(['Ola'], ['Darts'], [['Ola', 'Darts', 3]]);

test('save then load returns an equal state', () => {
  const storage = fakeStorage();
  const state = valid();
  assert.equal(saveState(storage, state), true);
  assert.ok(STORAGE_KEY in storage.data);
  assert.deepEqual(loadState(storage), state);
});

test('missing key gives an empty state', () => {
  assert.deepEqual(loadState(fakeStorage()), createEmptyState());
});

test('invalid JSON gives an empty state', () => {
  assert.deepEqual(loadState(fakeStorage({ [STORAGE_KEY]: '{oops' })), createEmptyState());
});

test('wrong version gives an empty state', () => {
  const text = JSON.stringify({ ...valid(), version: 2 });
  assert.deepEqual(loadState(fakeStorage({ [STORAGE_KEY]: text })), createEmptyState());
});

test('wrong shape gives an empty state', () => {
  const base = valid();
  const bad = [
    null,
    'text',
    [],
    { version: 1 },
    { ...base, participants: 'x' },
    { ...base, activities: [{ id: 'a' }] },
    { ...base, entries: [{ ...base.entries[0], points: -1 }] },
    { ...base, entries: [{ ...base.entries[0], points: 2.5 }] },
    { ...base, entries: [{ ...base.entries[0], points: '3' }] },
    { ...base, entries: [{ ...base.entries[0], participantId: undefined }] },
  ];
  for (const value of bad) {
    const storage = fakeStorage({ [STORAGE_KEY]: JSON.stringify(value) });
    assert.deepEqual(loadState(storage), createEmptyState(), JSON.stringify(value));
  }
});

test('getItem that throws gives an empty state', () => {
  const storage = {
    getItem() {
      throw new Error('blocked');
    },
  };
  assert.deepEqual(loadState(storage), createEmptyState());
});

test('missing storage object gives an empty state and save returns false', () => {
  assert.deepEqual(loadState(null), createEmptyState());
  assert.equal(saveState(null, valid()), false);
});

test('setItem that throws makes saveState return false', () => {
  const storage = {
    setItem() {
      throw new Error('quota');
    },
  };
  assert.equal(saveState(storage, valid()), false);
});
