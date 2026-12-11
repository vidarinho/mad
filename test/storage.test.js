import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clearSyncMeta, loadState, loadSyncMeta, parseState, saveState, saveSyncMeta, STORAGE_KEY, SYNC_KEY } from '../app/storage.js';
import { addExpense } from '../app/expenses.js';
import { computeLeaderboard } from '../app/leaderboard.js';
import { createEmptyState, STATE_VERSION, toPublicState } from '../app/model.js';
import { build } from './helpers.js';

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = String(v);
    },
    removeItem: (k) => {
      delete data[k];
    },
  };
}

const valid = () => build(['Ola', 'Per'], ['Darts'], [['Darts', ['Ola', 'Per']]]);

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
  for (const version of [0, 4, '3', '2', undefined]) {
    const text = JSON.stringify({ ...valid(), version });
    assert.deepEqual(loadState(fakeStorage({ [STORAGE_KEY]: text })), createEmptyState(), String(version));
  }
});

const oldData = () => ({
  participants: [
    { id: 'p1', name: 'Ola' },
    { id: 'p2', name: 'Per' },
  ],
  activities: [{ id: 'a1', name: 'Darts' }],
  entries: [
    { id: 'e1', participantId: 'p1', activityId: 'a1', points: 12, createdAt: 1000 },
    { id: 'e2', participantId: 'p2', activityId: 'a1', points: 7, createdAt: 1001 },
  ],
});

test('AC28: data saved by version 1 keeps players and games, drops the hand-entered scores, and has 0 expenses', () => {
  const v1 = { version: 1, ...oldData() };
  const state = loadState(fakeStorage({ [STORAGE_KEY]: JSON.stringify(v1) }));
  assert.equal(state.version, STATE_VERSION);
  assert.deepEqual(state.participants, v1.participants);
  assert.deepEqual(state.activities, v1.activities);
  assert.deepEqual(state.rankings, []);
  assert.deepEqual(state.expenses, []);
  assert.equal('entries' in state, false);
  assert.deepEqual(computeLeaderboard(state).map((r) => [r.name, r.total]), [['Ola', 0], ['Per', 0]]);
});

test('AC26: data saved by version 2 keeps players, games and expenses, and drops the hand-entered scores', () => {
  const expense = { id: 'x1', payerId: 'p1', amountCents: 500, what: 'Pizza', sharerIds: ['p1', 'p2'], createdAt: 5 };
  const v2 = { version: 2, ...oldData(), expenses: [expense] };
  const state = loadState(fakeStorage({ [STORAGE_KEY]: JSON.stringify(v2) }));
  assert.equal(state.version, STATE_VERSION);
  assert.deepEqual(state.participants, v2.participants);
  assert.deepEqual(state.activities, v2.activities);
  assert.deepEqual(state.expenses, [expense]);
  assert.deepEqual(state.rankings, []);
  assert.equal('entries' in state, false);
  assert.deepEqual(computeLeaderboard(state).map((r) => r.total), [0, 0]);
});

test('an old version with a broken expense or players is still rejected', () => {
  const bad = [
    { version: 2, ...oldData(), expenses: [{ id: 'x' }] },
    { version: 2, ...oldData() },
    { version: 1, ...oldData(), participants: 'x' },
  ];
  for (const value of bad) {
    assert.deepEqual(loadState(fakeStorage({ [STORAGE_KEY]: JSON.stringify(value) })), createEmptyState());
  }
});

test('a loaded old state is saved as the current version, with no scores', () => {
  const v2 = { version: 2, ...oldData(), expenses: [] };
  const storage = fakeStorage({ [STORAGE_KEY]: JSON.stringify(v2) });
  assert.equal(saveState(storage, loadState(storage)), true);
  const saved = JSON.parse(storage.data[STORAGE_KEY]);
  assert.equal(saved.version, STATE_VERSION);
  assert.deepEqual(saved.participants, v2.participants);
  assert.deepEqual(saved.rankings, []);
  assert.equal('entries' in saved, false);
});

test('rankings survive save and load', () => {
  const storage = fakeStorage();
  const names = ['Ola', 'Per', 'Kari'];
  const state = build(names, ['Darts', 'Pool'], [['Darts', names, ['Per']], ['Pool', ['Kari', 'Ola']]]);
  assert.equal(saveState(storage, state), true);
  assert.deepEqual(loadState(storage), state);
  assert.deepEqual(loadState(storage).rankings[0].players.map((p) => p.place), [1, 1, 3]);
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
  const base = { ...valid() };
  const ranking = base.rankings[0];
  const goodExpense = { id: 'x1', payerId: 'p-Ola', amountCents: 500, what: '', sharerIds: ['p-Ola'], createdAt: 1 };
  const bad = [
    null,
    'text',
    [],
    { version: 1 },
    { ...base, participants: 'x' },
    { ...base, activities: [{ id: 'a' }] },
    { ...base, rankings: 'x' },
    { ...base, rankings: undefined },
    { ...base, rankings: [{ ...ranking, activityId: '' }] },
    { ...base, rankings: [{ ...ranking, players: [ranking.players[0]] }] }, // fewer than 2 players
    { ...base, rankings: [{ ...ranking, players: [] }] },
    { ...base, rankings: [{ ...ranking, players: [{ participantId: 'p-Ola', place: 1 }, { participantId: 'p-Ola', place: 2 }] }] }, // same player twice
    { ...base, rankings: [{ ...ranking, players: [{ participantId: 'p-Ola', place: 2 }, { participantId: 'p-Per', place: 2 }] }] }, // does not start at 1
    { ...base, rankings: [{ ...ranking, players: [{ participantId: 'p-Ola', place: 1 }, { participantId: 'p-Per', place: 3 }] }] }, // gap
    { ...base, rankings: [{ ...ranking, players: [{ participantId: 'p-Ola', place: 1 }, { participantId: 'p-Per', place: 1.5 }] }] },
    { ...base, rankings: [{ ...ranking, players: [{ participantId: 'p-Ola', place: '1' }, { participantId: 'p-Per', place: 2 }] }] },
    { ...base, rankings: [{ ...ranking, players: [{ participantId: '', place: 1 }, { participantId: 'p-Per', place: 2 }] }] },
    { ...base, rankings: [{ ...ranking, didNotPlay: 'p-Kari' }] },
    { ...base, rankings: [{ ...ranking, didNotPlay: ['p-Ola'] }] }, // played and did not play
    { ...base, rankings: [{ ...ranking, didNotPlay: ['p-Kari', 'p-Kari'] }] },
    { ...base, rankings: [ranking, ranking] }, // one ranking per game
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

test('parseState is exported: it migrates version 1 and 2 and returns null for a wrong shape', () => {
  const v1 = { version: 1, participants: [{ id: 'p1', name: 'Ola' }], activities: [], entries: [] };
  const expected = { version: STATE_VERSION, participants: v1.participants, activities: [], rankings: [], expenses: [] };
  assert.deepEqual(parseState(JSON.stringify(v1)), expected);
  assert.deepEqual(parseState(JSON.stringify({ ...v1, version: 2, expenses: [] })), expected);
  assert.equal(parseState(JSON.stringify({ version: 4 })), null);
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

test('toPublicState keeps players, games and rankings and drops every expense', () => {
  const full = addExpense(valid(), { payerId: 'p-Ola', rawAmount: '120', what: 'Beer', sharerIds: ['p-Ola', 'p-Per'] }).state;
  assert.equal(full.expenses.length, 1);
  const open = toPublicState(full);
  assert.deepEqual(open, { ...valid(), expenses: [] });
  assert.ok(!JSON.stringify(open).includes('Beer'));
  assert.equal(full.expenses.length, 1); // the input is not changed
});

test('clearSyncMeta forgets the sync record and never throws', () => {
  const storage = fakeStorage();
  saveSyncMeta(storage, { rev: 3, dirty: true });
  clearSyncMeta(storage);
  assert.equal(loadSyncMeta(storage), null);
  assert.ok(!(SYNC_KEY in storage.data));
  clearSyncMeta({ removeItem: () => { throw new Error('blocked'); } });
});
