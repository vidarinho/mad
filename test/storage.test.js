import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadState, loadSyncMeta, parseState, saveState, saveSyncMeta, STORAGE_KEY, SYNC_KEY } from '../app/storage.js';
import { addExpense } from '../app/expenses.js';
import { computeLeaderboard } from '../app/leaderboard.js';
import { createEmptyState, STATE_VERSION } from '../app/model.js';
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

test('unknown version gives an empty state', () => {
  for (const version of [0, 3, '2', undefined]) {
    const text = JSON.stringify({ ...valid(), version });
    assert.deepEqual(loadState(fakeStorage({ [STORAGE_KEY]: text })), createEmptyState(), String(version));
  }
});

test('data saved by version 1 (no expenses) loads unchanged with 0 expenses', () => {
  const v1 = {
    version: 1,
    participants: [
      { id: 'p1', name: 'Ola' },
      { id: 'p2', name: 'Per' },
    ],
    activities: [{ id: 'a1', name: 'Darts' }],
    entries: [
      { id: 'e1', participantId: 'p1', activityId: 'a1', points: 12, createdAt: 1000 },
      { id: 'e2', participantId: 'p2', activityId: 'a1', points: 7, createdAt: 1001 },
    ],
  };
  const state = loadState(fakeStorage({ [STORAGE_KEY]: JSON.stringify(v1) }));
  assert.equal(state.version, STATE_VERSION);
  assert.deepEqual(state.participants, v1.participants);
  assert.deepEqual(state.activities, v1.activities);
  assert.deepEqual(state.entries, v1.entries);
  assert.deepEqual(state.expenses, []);
  assert.deepEqual(computeLeaderboard(state).map((r) => [r.name, r.total]), [['Ola', 12], ['Per', 7]]);
});

test('a loaded version 1 state is saved as the current version and keeps its data', () => {
  const v1 = { version: 1, participants: [{ id: 'p1', name: 'Ola' }], activities: [], entries: [] };
  const storage = fakeStorage({ [STORAGE_KEY]: JSON.stringify(v1) });
  assert.equal(saveState(storage, loadState(storage)), true);
  const saved = JSON.parse(storage.data[STORAGE_KEY]);
  assert.equal(saved.version, STATE_VERSION);
  assert.deepEqual(saved.participants, v1.participants);
  assert.deepEqual(saved.expenses, []);
});

test('expenses survive save and load', () => {
  const storage = fakeStorage();
  const state = build(['Ola', 'Per'], []);
  const added = addExpense(state, { payerId: 'p-Ola', rawAmount: '12,50', what: 'Pizza', sharerIds: ['p-Ola', 'p-Per'] });
  assert.equal(saveState(storage, added.state), true);
  assert.deepEqual(loadState(storage), added.state);
  assert.equal(loadState(storage).expenses[0].amountCents, 1250);
});

test('wrong shape gives an empty state', () => {
  const base = valid();
  const goodExpense = { id: 'x1', payerId: 'p-Ola', amountCents: 500, what: '', sharerIds: ['p-Ola'], createdAt: 1 };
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
    { ...base, expenses: 'x' },
    { ...base, expenses: undefined },
    { ...base, expenses: [{ ...goodExpense, amountCents: 12.5 }] },
    { ...base, expenses: [{ ...goodExpense, amountCents: 0 }] },
    { ...base, expenses: [{ ...goodExpense, amountCents: 10000000 }] },
    { ...base, expenses: [{ ...goodExpense, sharerIds: [] }] },
    { ...base, expenses: [{ ...goodExpense, sharerIds: [1] }] },
    { ...base, expenses: [{ ...goodExpense, payerId: '' }] },
    { ...base, expenses: [{ ...goodExpense, what: 5 }] },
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

test('parseState is exported: it migrates version 1 and returns null for a wrong shape', () => {
  const v1 = { version: 1, participants: [{ id: 'p1', name: 'Ola' }], activities: [], entries: [] };
  assert.deepEqual(parseState(JSON.stringify(v1)), { ...v1, version: STATE_VERSION, expenses: [] });
  assert.equal(parseState(JSON.stringify({ version: 3 })), null);
  assert.throws(() => parseState('{oops'));
});

test('the sync meta round-trips and does not touch the state key', () => {
  const storage = fakeStorage();
  assert.equal(loadSyncMeta(storage), null);
  assert.equal(saveSyncMeta(storage, { rev: 4, dirty: true }), true);
  assert.deepEqual(loadSyncMeta(storage), { rev: 4, dirty: true });
  assert.equal(storage.getItem(STORAGE_KEY), null);
  assert.equal(SYNC_KEY, 'mad-score-tracker-sync');
});

test('a missing or broken sync meta means never synced', () => {
  const bad = ['{oops', 'null', '5', '{}', '{"rev":-1,"dirty":false}', '{"rev":1.5,"dirty":false}', '{"rev":"1","dirty":false}', '{"rev":1}', '{"rev":1,"dirty":"yes"}'];
  for (const text of bad) {
    assert.equal(loadSyncMeta(fakeStorage({ [SYNC_KEY]: text })), null, text);
  }
});

test('the sync meta never throws when storage is missing or blocked', () => {
  assert.equal(loadSyncMeta(null), null);
  assert.equal(saveSyncMeta(null, { rev: 1, dirty: false }), false);
  const storage = {
    setItem() {
      throw new Error('quota');
    },
  };
  assert.equal(saveSyncMeta(storage, { rev: 1, dirty: false }), false);
});
