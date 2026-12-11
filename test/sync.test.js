import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSync, getShared, putShared } from '../app/sync.js';
import { CODE_KEY, loadCode, loadState, loadSyncMeta, saveState, saveSyncMeta, STORAGE_KEY, SYNC_KEY } from '../app/storage.js';
import { applyUndo, createEmptyState, deleteParticipant, newNight, removeRanking, saveRanking } from '../app/model.js';
import { addExpense, applyExpenseUndo, computeSettlement, deleteExpense, paidTotals } from '../app/expenses.js';
import { computeLeaderboard, participantTotal } from '../app/leaderboard.js';
import { handleState } from '../lib/state-api.js';
import { memoryLimiter, memoryStore } from '../lib/memory-store.js';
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

const CODE = '123456';
// A phone that has already entered the code, as every phone does in the older tests below.
const unlocked = (initial = {}) => fakeStorage({ [CODE_KEY]: CODE, ...initial });

// A fake network in front of the real handler and a memory store, as in production.
function network(store = memoryStore()) {
  const net = { online: true, calls: [], inFlight: 0, maxInFlight: 0, store, passcode: CODE, limiter: memoryLimiter() };
  net.fetch = async (url, init = {}) => {
    net.calls.push({ url, method: init.method, headers: init.headers, body: init.body });
    if (!net.online) throw new TypeError('fetch failed');
    net.inFlight += 1;
    net.maxInFlight = Math.max(net.maxInFlight, net.inFlight);
    try {
      const request = new Request(`http://localhost/${url}`, init);
      return await handleState(request, net.store, { passcode: net.passcode, limiter: net.limiter });
    } finally {
      net.inFlight -= 1;
    }
  };
  return net;
}

// A phone: its state, its localStorage and its sync controller, wired like main.js does.
function phone(net, { state = createEmptyState(), storage = unlocked(), fetchFn = net.fetch } = {}) {
  const p = { state, storage, status: null, notice: null, changes: [] };
  saveState(storage, state);
  p.sync = createSync({
    fetchFn,
    storage,
    getState: () => p.state,
    onChange(change) {
      p.changes.push(change);
      p.status = change.status;
      p.notice = change.notice ?? null;
      if (change.state) {
        p.state = change.state;
        saveState(storage, p.state);
      }
    },
  });
  p.commit = (next) => {
    p.state = next;
    saveState(storage, next);
    p.notice = null;
    return p.sync.save();
  };
  return p;
}

const ola = () => build(['Ola', 'Per'], ['Darts']); // a ranking needs 2 players
// Ranks Darts with `first` on top. Ola first gives Ola 4 and Per 2; Per first gives Per 4 and Ola 2.
const rank = (state, first = 'Ola') => {
  const second = first === 'Ola' ? 'Per' : 'Ola';
  const players = [{ participantId: `p-${first}`, place: 1 }, { participantId: `p-${second}`, place: 2 }];
  return saveRanking(state, 'a-Darts', { players }).state;
};
const total = (p, who = 'Ola') => participantTotal(p.state, `p-${who}`);
const CONFLICT = 'conflict';

// Shared data

test('AC1: phone B opens the app and shows what phone A saved', async () => {
  const net = network();
  const a = phone(net);
  await a.sync.start();
  assert.equal(a.status, 'synced');
  await a.commit(ola());
  await a.commit(rank(a.state));
  const b = phone(net);
  await b.sync.start();
  assert.equal(b.status, 'synced');
  assert.deepEqual(computeLeaderboard(b.state).map((r) => [r.name, r.total]), [['Ola', 4], ['Per', 2]]);
  assert.deepEqual(b.state.activities.map((g) => g.name), ['Darts']);
  assert.deepEqual(loadState(b.storage), b.state);
});

test('AC2: an expense that phone A adds shows the same totals on phone B after Refresh', async () => {
  const net = network();
  const a = phone(net, { state: build(['Ola', 'Per', 'Kari'], ['Darts']) });
  await a.sync.start();
  const b = phone(net);
  await b.sync.start();
  assert.equal(b.state.participants.length, 3);
  const input = { payerId: 'p-Ola', rawAmount: '300', what: 'Pizza', sharerIds: ['p-Ola', 'p-Per', 'p-Kari'] };
  await a.commit(addExpense(a.state, input).state);
  assert.equal(b.state.expenses.length, 0);
  await b.sync.refresh();
  assert.equal(b.state.expenses.length, 1);
  assert.deepEqual(paidTotals(b.state), paidTotals(a.state));
  assert.deepEqual(computeSettlement(b.state), computeSettlement(a.state));
});

test('AC4: a changed ranking, a deleted expense, a removed ranking and an Undo all reach phone B', async () => {
  const net = network();
  const start = rank(build(['Ola', 'Per'], ['Darts']));
  const a = phone(net, { state: start });
  await a.sync.start();
  const input = { payerId: 'p-Ola', rawAmount: '100', what: '', sharerIds: ['p-Ola', 'p-Per'] };
  await a.commit(addExpense(a.state, input).state);
  const b = phone(net);
  await b.sync.start();

  await a.commit(rank(a.state, 'Per'));
  const del = deleteExpense(a.state, a.state.expenses[0].id);
  await a.commit(del.state);
  await a.commit(applyExpenseUndo(a.state, del.undo));
  await b.sync.refresh();
  assert.equal(total(b), 2);
  assert.equal(b.state.expenses.length, 1);

  const removed = removeRanking(a.state, 'a-Darts');
  await a.commit(removed.state);
  await b.sync.refresh();
  assert.equal(total(b), 0);
  await a.commit(applyUndo(a.state, removed.undo));
  await b.sync.refresh();
  assert.equal(total(b), 2);
});

// Delete a player (008)

test('008 AC14, AC16: a deleted player, with scores and expenses, leaves phone B on Refresh and comes back with Undo', async () => {
  const net = network();
  const start = rank(build(['Ola', 'Per'], ['Darts']));
  const input = { payerId: 'p-Ola', rawAmount: '100', what: '', sharerIds: ['p-Ola', 'p-Per'] };
  const a = phone(net, { state: addExpense(start, input).state });
  await a.sync.start();
  const b = phone(net);
  await b.sync.start();
  assert.equal(b.state.participants.length, 2);

  const deleted = deleteParticipant(a.state, 'p-Ola');
  await a.commit(deleted.state);
  await b.sync.refresh();
  assert.deepEqual(b.state.participants.map((p) => p.name), ['Per']);
  assert.deepEqual(b.state.rankings, []); // 1 player is left, so the ranking is removed
  assert.deepEqual(b.state.expenses, []);

  await a.commit(applyUndo(a.state, deleted.undo));
  await b.sync.refresh();
  assert.deepEqual(b.state, a.state);
  assert.deepEqual(b.state.participants.map((p) => p.name), ['Ola', 'Per']);
  assert.equal(total(b), 4);
  assert.equal(b.state.expenses.length, 1);
});

test('008 AC15: a ranking that phone B saves for a player that phone A deleted is refused', async () => {
  const net = network();
  const a = phone(net, { state: build(['Ola', 'Per'], ['Darts']) });
  await a.sync.start();
  const b = phone(net);
  await b.sync.start();
  await a.commit(deleteParticipant(a.state, 'p-Ola').state);
  await b.commit(rank(b.state));
  assert.equal(b.notice, CONFLICT);
  assert.deepEqual(b.state.participants.map((p) => p.name), ['Per']);
  assert.deepEqual(b.state.rankings, []);
});

// Edits at the same time

test('AC5 and AC6: a stale save is refused, the newest data is shown, and the redo is saved', async () => {
  const net = network();
  const a = phone(net, { state: ola() });
  await a.sync.start();
  const b = phone(net);
  await b.sync.start();

  await a.commit(rank(a.state));
  await b.commit(rank(b.state, 'Per'));
  assert.equal(b.notice, CONFLICT);
  assert.equal(b.status, 'synced');
  assert.equal(total(b), 4);
  assert.equal(loadState(b.storage).rankings.length, 1);
  assert.deepEqual(loadSyncMeta(b.storage), { rev: 2, dirty: false });
  await a.sync.refresh();
  await b.sync.refresh();
  assert.equal(total(a), 4);
  assert.equal(total(b), 4);

  await b.commit(rank(b.state, 'Per'));
  assert.equal(b.notice, null);
  await a.sync.refresh();
  await b.sync.refresh();
  assert.equal(total(a), 2);
  assert.equal(total(b), 2);
});

test('AC7: after Clear everything, a stale add on another phone is refused and shows nothing', async () => {
  const net = network();
  const a = phone(net, { state: rank(ola()) });
  await a.sync.start();
  const b = phone(net);
  await b.sync.start();
  await a.commit(newNight(a.state, { keepLists: false }));
  await b.commit(rank(b.state));
  assert.equal(b.notice, CONFLICT);
  assert.deepEqual(b.state, createEmptyState());
  assert.deepEqual(loadState(b.storage), createEmptyState());
});

test('AC16: Clear scores only reaches phone B, which keeps players and games', async () => {
  const net = network();
  const withExpense = addExpense(rank(build(['Ola', 'Per'], ['Darts'])), {
    payerId: 'p-Ola',
    rawAmount: '50',
    what: '',
    sharerIds: ['p-Ola'],
  }).state;
  const a = phone(net, { state: withExpense });
  await a.sync.start();
  const b = phone(net);
  await b.sync.start();
  assert.equal(b.state.rankings.length, 1);
  await a.commit(newNight(a.state, { keepLists: true }));
  await b.sync.refresh();
  assert.equal(b.state.rankings.length, 0);
  assert.equal(b.state.expenses.length, 0);
  assert.equal(b.state.participants.length, 2);
  assert.equal(b.state.activities.length, 1);
  assert.equal(b.notice, null);
});

test('2 quick saves send exactly 2 requests, one at a time, and are not refused', async () => {
  const net = network();
  const a = phone(net, { state: ola() });
  await a.sync.start();
  net.calls.length = 0;
  const first = a.commit(rank(a.state));
  const second = a.commit(rank(a.state, 'Per'));
  await Promise.all([first, second]);
  assert.deepEqual(net.calls.map((c) => c.method), ['PUT', 'PUT']);
  assert.deepEqual(net.calls.map((c) => JSON.parse(c.body).baseRev), [1, 2]);
  assert.equal(net.maxInFlight, 1);
  assert.equal(a.notice, null);
  assert.equal(a.status, 'synced');
  const b = phone(net);
  await b.sync.start();
  assert.equal(total(b), 2); // the second ranking replaced the first
});

test('many quick saves are coalesced into the newest state', async () => {
  const net = network();
  const a = phone(net, { state: ola() });
  await a.sync.start();
  net.calls.length = 0;
  const all = [1, 2, 3, 4, 5].map((n) => a.commit(rank(a.state, n % 2 === 1 ? 'Ola' : 'Per')));
  await Promise.all(all);
  assert.ok(net.calls.length <= 2);
  assert.equal(net.maxInFlight, 1);
  const b = phone(net);
  await b.sync.start();
  assert.equal(total(b), 4); // the last of the 5 rankings has Ola first
});

test('a Refresh while a save is in flight waits, and never runs 2 requests at once', async () => {
  const net = network();
  const a = phone(net, { state: ola() });
  await a.sync.start();
  const saving = a.commit(rank(a.state));
  const refreshing = a.sync.refresh();
  await Promise.all([saving, refreshing]);
  assert.equal(net.maxInFlight, 1);
  assert.equal(total(a), 4);
  assert.equal(a.status, 'synced');
  assert.equal(a.notice, null);
});

test('a change made while a load is in flight is saved and is not overwritten by that load', async () => {
  const net = network();
  const a = phone(net, { state: ola() });
  await a.sync.start();
  const loading = a.sync.refresh();
  const saving = a.commit(rank(a.state));
  await Promise.all([loading, saving]);
  assert.equal(total(a), 4);
  const b = phone(net);
  await b.sync.start();
  assert.equal(total(b), 4);
});

test('PUT sends content-type application/json and the base revision', async () => {
  const net = network();
  const a = phone(net, { state: ola() });
  await a.sync.start();
  const put = net.calls.find((c) => c.method === 'PUT');
  assert.equal(put.url, 'api/state');
  assert.equal(put.headers['content-type'], 'application/json');
  assert.deepEqual(Object.keys(JSON.parse(put.body)).sort(), ['baseRev', 'state']);
});

// Failed save and offline

test('AC8 and AC9: with no network the score stays, the status is unsaved, and Retry saves it', async () => {
  const net = network();
  const a = phone(net, { state: ola() });
  await a.sync.start();
  const b = phone(net);
  await b.sync.start();

  net.online = false;
  await a.commit(rank(a.state));
  assert.equal(a.status, 'unsaved');
  assert.equal(total(a), 4);
  assert.deepEqual(loadSyncMeta(a.storage), { rev: 1, dirty: true });

  net.online = true;
  await b.sync.refresh();
  assert.equal(total(b), 0);

  await a.sync.retry();
  assert.equal(a.status, 'synced');
  assert.deepEqual(loadSyncMeta(a.storage), { rev: 2, dirty: false });
  await b.sync.refresh();
  assert.equal(total(b), 4);
});

test('a failed save is not retried by itself', async () => {
  const net = network();
  const a = phone(net, { state: ola() });
  await a.sync.start();
  net.online = false;
  net.calls.length = 0;
  await a.commit(rank(a.state));
  assert.equal(net.calls.length, 1);
});

test('a server error on save gives unsaved', async () => {
  const net = network();
  const a = phone(net, { state: ola() });
  await a.sync.start();
  net.store = { read: async () => ({ rev: 0, stateText: null }), write: async () => Promise.reject(new Error('down')) };
  await a.commit(rank(a.state));
  assert.equal(a.status, 'unsaved');
  assert.equal(total(a), 4);
});

test('Retry when someone else saved meanwhile is refused with the conflict notice', async () => {
  const net = network();
  const a = phone(net, { state: ola() });
  await a.sync.start();
  const b = phone(net);
  await b.sync.start();
  net.online = false;
  await a.commit(rank(a.state));
  net.online = true;
  await b.commit(rank(b.state, 'Per'));
  await a.sync.retry();
  assert.equal(a.notice, CONFLICT);
  assert.equal(total(a), 2);
});

test('AC10: after a reload with no network the unsaved score and the offline status stay', async () => {
  const net = network();
  const a = phone(net, { state: ola() });
  await a.sync.start();
  net.online = false;
  await a.commit(rank(a.state));

  const reloaded = phone(net, { state: loadState(a.storage), storage: a.storage });
  await reloaded.sync.start();
  assert.equal(reloaded.status, 'offline');
  assert.equal(total(reloaded), 4);
  assert.deepEqual(loadSyncMeta(a.storage), { rev: 1, dirty: true });
  assert.equal(reloaded.changes.every((c) => !c.state), true);
});

test('after a reload with the network back and nobody else saved, the unsaved change shows Retry', async () => {
  const net = network();
  const a = phone(net, { state: ola() });
  await a.sync.start();
  net.online = false;
  await a.commit(rank(a.state));
  net.online = true;
  const reloaded = phone(net, { state: loadState(a.storage), storage: a.storage });
  await reloaded.sync.start();
  assert.equal(reloaded.status, 'unsaved');
  await reloaded.sync.retry();
  assert.equal(reloaded.status, 'synced');
});

test('after a reload where someone else saved, the shared data wins and the conflict notice shows', async () => {
  const net = network();
  const a = phone(net, { state: ola() });
  await a.sync.start();
  const b = phone(net);
  await b.sync.start();
  net.online = false;
  await a.commit(rank(a.state));
  net.online = true;
  await b.commit(rank(b.state, 'Per'));
  const reloaded = phone(net, { state: loadState(a.storage), storage: a.storage });
  await reloaded.sync.start();
  assert.equal(reloaded.notice, CONFLICT);
  assert.equal(total(reloaded), 2);
  assert.deepEqual(loadSyncMeta(a.storage), { rev: 2, dirty: false });
});

test('AC11: opening with no network shows the cached data and the offline status', async () => {
  const net = network();
  const a = phone(net, { state: rank(ola()) });
  await a.sync.start();
  net.online = false;
  const reopened = phone(net, { state: loadState(a.storage), storage: a.storage });
  await reopened.sync.start();
  assert.equal(reopened.status, 'offline');
  assert.equal(total(reopened), 4);
  net.online = true;
  await reopened.sync.refresh();
  assert.equal(reopened.status, 'synced');
});

test('a server error on load gives the offline status', async () => {
  const net = network();
  net.store = null; // handleState answers 503 not-configured
  const a = phone(net, { state: ola() });
  await a.sync.start();
  assert.equal(a.status, 'offline');
  assert.equal(a.sync.mode, 'unknown');
  assert.equal(a.state.participants.length, 2);
});

// First connect

test('AC12: an empty shared data set takes the local data of the first phone, and phone B sees it', async () => {
  const net = network();
  const local = rank(ola());
  const a = phone(net, { state: local });
  await a.sync.start();
  assert.equal(a.status, 'synced');
  assert.deepEqual(a.state, local);
  assert.equal(a.notice, null);
  const b = phone(net);
  await b.sync.start();
  assert.deepEqual(b.state, local);
});

test('AC13: shared data replaces the local data of a phone that has other data', async () => {
  const net = network();
  const a = phone(net, { state: build(['Per'], []) });
  await a.sync.start();
  const b = phone(net, { state: build(['Kari'], []) });
  await b.sync.start();
  assert.deepEqual(b.state.participants.map((p) => p.name), ['Per']);
  assert.equal(b.notice, null);
  assert.deepEqual(loadState(b.storage).participants.map((p) => p.name), ['Per']);
  const c = phone(net);
  await c.sync.start();
  assert.deepEqual(c.state.participants.map((p) => p.name), ['Per']);
});

test('AC28: version 1 and 2 local data is uploaded as version 3, keeps players and games and drops the hand-entered scores', async () => {
  const net = network();
  const old = (version) => ({
    version,
    participants: [{ id: 'p-Ola', name: 'Ola' }],
    activities: [{ id: 'a-Darts', name: 'Darts' }],
    entries: [{ id: 'e1', participantId: 'p-Ola', activityId: 'a-Darts', points: 3, createdAt: 1 }],
    ...(version === 2 ? { expenses: [] } : {}),
  });
  for (const version of [1, 2]) {
    const storage = unlocked({ [STORAGE_KEY]: JSON.stringify(old(version)) });
    const a = phone(network(), { state: loadState(storage), storage });
    await a.sync.start();
    assert.equal(a.status, 'synced');
    assert.equal(total(a), 0);
    assert.deepEqual(a.state.expenses, []);
    assert.deepEqual(a.state.rankings, []);
    assert.equal('entries' in a.state, false);
  }
  const storage = unlocked({ [STORAGE_KEY]: JSON.stringify(old(2)) });
  const a = phone(net, { state: loadState(storage), storage });
  await a.sync.start();
  const b = phone(net);
  await b.sync.start();
  assert.deepEqual(b.state.participants.map((p) => p.name), ['Ola']);
  assert.deepEqual(b.state.activities.map((g) => g.name), ['Darts']);
  assert.equal(total(b), 0);
  assert.equal(b.state.version, 3);
});

test('an empty phone and an empty shared data set stay in sync with no upload', async () => {
  const net = network();
  const a = phone(net);
  await a.sync.start();
  assert.equal(a.status, 'synced');
  assert.deepEqual(net.calls.map((c) => c.method), ['GET']);
  assert.deepEqual(loadSyncMeta(a.storage), { rev: 0, dirty: false });
});

test('two new phones with local data: the second one gets the first one without a conflict notice', async () => {
  const net = network();
  const a = phone(net, { state: build(['Per'], []) });
  const b = phone(net, { state: build(['Kari'], []) });
  await Promise.all([a.sync.start(), b.sync.start()]);
  assert.deepEqual(b.state.participants.map((p) => p.name), ['Per']);
  assert.equal(b.notice, null);
  assert.equal(b.status, 'synced');
});

// The shared data expired (Redis deletes it 60 days after the last save and the rev restarts at 0)

test('a rev lower than the stored one is a reset: a phone with no change takes the new shared data', async () => {
  const net = network();
  const storage = unlocked();
  saveSyncMeta(storage, { rev: 5, dirty: false });
  const a = phone(net, { state: build(['Old'], []), storage });
  const b = phone(net, { state: build(['New'], []) });
  await b.sync.start(); // uploads 'New' as rev 1
  await a.sync.start();
  assert.deepEqual(a.state.participants.map((p) => p.name), ['New']);
  assert.deepEqual(loadSyncMeta(storage), { rev: 1, dirty: false });
});

test('a rev lower than the stored one: a dirty phone gets the new shared data and the conflict notice', async () => {
  const net = network();
  const storage = unlocked();
  saveSyncMeta(storage, { rev: 5, dirty: true });
  const a = phone(net, { state: build(['Old'], []), storage });
  const b = phone(net, { state: build(['New'], []) });
  await b.sync.start();
  await a.sync.start();
  assert.equal(a.notice, CONFLICT);
  assert.deepEqual(a.state.participants.map((p) => p.name), ['New']);
  assert.deepEqual(loadSyncMeta(storage), { rev: 1, dirty: false });
});

test('expired and empty shared data: a dirty phone uploads its data on load and is not stuck', async () => {
  const net = network();
  const storage = unlocked();
  saveSyncMeta(storage, { rev: 5, dirty: true });
  const a = phone(net, { state: build(['Old'], []), storage });
  await a.sync.start();
  assert.equal(a.status, 'synced');
  assert.equal(a.notice, null);
  assert.deepEqual(a.state.participants.map((p) => p.name), ['Old']);
  assert.deepEqual(loadSyncMeta(storage), { rev: 1, dirty: false });
  const b = phone(net);
  await b.sync.start();
  assert.deepEqual(b.state.participants.map((p) => p.name), ['Old']);
});

test('expired and empty shared data: a save with the old rev is uploaded again, not refused', async () => {
  const net = network();
  const a = phone(net, { state: ola() });
  await a.sync.start();
  await a.commit(rank(a.state)); // rev 2
  net.store = memoryStore(); // the data expired
  await a.commit(rank(a.state, 'Per'));
  assert.equal(a.status, 'synced');
  assert.equal(a.notice, null);
  assert.equal(total(a), 2);
  assert.deepEqual(loadSyncMeta(a.storage), { rev: 1, dirty: false });
  const b = phone(net);
  await b.sync.start();
  assert.equal(total(b), 2);
});

// Local-only mode

test('404 gives local mode, and there are no more requests after the first', async () => {
  const calls = [];
  const fetchFn = async (url, init) => {
    calls.push(init.method);
    return new Response('Not found', { status: 404 });
  };
  const a = phone(null, { state: ola(), fetchFn });
  await a.sync.start();
  assert.equal(a.status, 'local');
  assert.equal(a.sync.mode, 'local');
  await a.commit(rank(a.state));
  await a.sync.refresh();
  await a.sync.retry();
  assert.deepEqual(calls, ['GET']);
  assert.equal(total(a), 4);
  assert.equal(loadSyncMeta(a.storage), null);
});

test('a static host that answers with HTML gives local mode', async () => {
  const fetchFn = async () => new Response('<!doctype html>', { status: 200, headers: { 'content-type': 'text/html' } });
  const a = phone(null, { state: ola(), fetchFn });
  await a.sync.start();
  assert.equal(a.status, 'local');
});

test('405 on a save gives local mode', async () => {
  const fetchFn = async (url, init) =>
    init.method === 'GET' ? Response.json({ rev: 0, state: null }) : new Response('no', { status: 405 });
  const a = phone(null, { state: createEmptyState(), fetchFn });
  await a.sync.start();
  assert.equal(a.status, 'synced');
  await a.commit(ola());
  assert.equal(a.status, 'local');
  assert.equal(a.sync.mode, 'local');
});

test('without any storage object the sync still works for this session', async () => {
  const net = network();
  const a = phone(net, { state: ola(), storage: null });
  await a.sync.start();
  assert.equal(await a.sync.unlock(CODE), 'ok'); // the code is kept in memory only
  await a.commit(ola());
  await a.commit(rank(a.state));
  assert.equal(a.status, 'synced');
  const b = phone(net);
  await b.sync.start();
  assert.equal(total(b), 4);
});

// The HTTP client

test('getShared maps responses', async () => {
  const reply = (status, body, type = 'application/json') => async () =>
    new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': type } });
  assert.deepEqual(await getShared(reply(200, { rev: 0, state: null }), 'u'), { kind: 'ok', rev: 0, state: createEmptyState() });
  assert.equal((await getShared(reply(200, { rev: 2, state: ola() }), 'u')).state.participants.length, 2);
  assert.deepEqual(await getShared(reply(404, 'x', 'text/plain'), 'u'), { kind: 'missing' });
  assert.deepEqual(await getShared(reply(405, 'x', 'text/plain'), 'u'), { kind: 'missing' });
  assert.deepEqual(await getShared(reply(200, 'not json', 'text/html'), 'u'), { kind: 'missing' });
  assert.deepEqual(await getShared(reply(200, { nope: 1 }), 'u'), { kind: 'missing' });
  assert.deepEqual(await getShared(reply(503, { error: 'storage' }), 'u'), { kind: 'offline' });
  assert.deepEqual(await getShared(async () => Promise.reject(new TypeError('x')), 'u'), { kind: 'offline' });
});

test('getShared passes an AbortSignal so a hanging request ends', async () => {
  let signal;
  await getShared(async (url, init) => {
    signal = init.signal;
    return Response.json({ rev: 0, state: null });
  }, 'u');
  assert.ok(signal instanceof AbortSignal);
});

test('putShared maps responses', async () => {
  const reply = (status, body) => async () => new Response(JSON.stringify(body), { status });
  assert.deepEqual(await putShared(reply(200, { rev: 3 }), 'u', 2, ola()), { kind: 'saved', rev: 3 });
  const conflict = await putShared(reply(409, { rev: 4, state: null }), 'u', 2, ola());
  assert.deepEqual(conflict, { kind: 'conflict', rev: 4, state: createEmptyState() });
  assert.deepEqual(await putShared(reply(404, {}), 'u', 2, ola()), { kind: 'missing' });
  assert.deepEqual(await putShared(reply(400, { error: 'invalid' }), 'u', 2, ola()), { kind: 'failed' });
  assert.deepEqual(await putShared(reply(503, { error: 'storage' }), 'u', 2, ola()), { kind: 'failed' });
  assert.deepEqual(await putShared(async () => Promise.reject(new Error('x')), 'u', 2, ola()), { kind: 'failed' });
});

test('the sync meta key is kept apart from the state key', async () => {
  const net = network();
  const a = phone(net, { state: ola() });
  await a.sync.start();
  assert.ok(SYNC_KEY in a.storage.data);
  assert.notEqual(SYNC_KEY, STORAGE_KEY);
});

// The group code and the open view (specs 009 and 015)

const noCode = (net, options = {}) => phone(net, { storage: fakeStorage(), ...options });
const names = (p) => p.state.participants.map((x) => x.name);
const lastChange = (p) => p.changes.at(-1);
// The page keeps a notice until the user dismisses it, so look at every change, not only the last one.
const noticed = (p, notice) => p.changes.some((c) => c.notice === notice);
const BEER = { payerId: 'p-Ola', rawAmount: '120', what: 'Beer', sharerIds: ['p-Ola', 'p-Per'] };
const withBeer = (state) => addExpense(state, BEER).state;
const puts = (net) => net.calls.filter((c) => c.method === 'PUT');
const serverState = async (net) => JSON.parse((await net.store.read()).stateText);
// A group with Ola, Per, Darts and the expense Beer, saved by an admin phone.
async function groupWithBeer() {
  const net = network();
  const admin = phone(net, { state: withBeer(ola()) });
  await admin.sync.start();
  assert.equal((await serverState(net)).expenses.length, 1);
  return { net, admin };
}

test('015 AC4: a phone with no code loads the public data: players, no expenses, and no code in the request', async () => {
  const { net } = await groupWithBeer();
  net.calls.length = 0;
  const a = noCode(net);
  await a.sync.start();
  assert.equal(a.status, 'synced');
  assert.equal(a.sync.hasCode, false);
  assert.deepEqual(names(a), ['Ola', 'Per']);
  assert.equal(a.state.expenses.length, 0);
  assert.ok(!JSON.stringify(a.storage.data).includes('Beer'));
  assert.equal(net.calls.length, 1);
  assert.equal(net.calls[0].method, 'GET');
  assert.equal(net.calls[0].headers['x-mad-code'], undefined);
});

test('015: cached expenses on a phone with no code are replaced by the public data on the first reply', async () => {
  const { net } = await groupWithBeer();
  const a = noCode(net, { state: withBeer(ola()) });
  await a.sync.start();
  assert.equal(a.state.expenses.length, 0);
  assert.equal(loadState(a.storage).expenses.length, 0);
  // Also when the revision is the one that the phone already knows.
  saveSyncMeta(a.storage, { rev: 1, dirty: false });
  const b = noCode(net, { state: withBeer(ola()), storage: a.storage });
  await b.sync.start();
  assert.equal(b.state.expenses.length, 0);
});

test('015: a server that sends expenses to a phone with no code is not believed: they are cut on the phone', async () => {
  const full = withBeer(ola());
  const fetchFn = async () => Response.json({ rev: 4, state: full });
  const a = noCode(network(), { fetchFn });
  await a.sync.start();
  assert.equal(a.state.expenses.length, 0);
  assert.equal(names(a).length, 2);
});

test('015 AC6/6: a phone with no code never sends a PUT, also when it is told to save', async () => {
  const { net } = await groupWithBeer();
  const a = noCode(net);
  await a.sync.start();
  await a.commit(rank(a.state));
  await a.sync.save();
  await a.sync.retry();
  await a.sync.refresh();
  assert.deepEqual(puts(net).filter((c) => c.headers['x-mad-code'] === undefined), []);
  assert.equal(puts(net).length, 1); // only the first upload of the admin phone
  assert.notEqual(loadSyncMeta(a.storage)?.dirty, true);
  assert.equal((await serverState(net)).rankings.length, 0);
});

test('015 AC6: a wrong code is refused, nothing is stored and the phone stays read-only', async () => {
  const { net } = await groupWithBeer();
  const a = noCode(net);
  await a.sync.start();
  const before = a.changes.length;
  assert.equal(await a.sync.unlock('654321'), 'wrong');
  assert.equal(a.sync.hasCode, false);
  assert.equal(loadCode(a.storage), null);
  assert.ok(!(CODE_KEY in a.storage.data));
  assert.equal(a.changes.length, before);
  assert.equal(a.state.expenses.length, 0);
});

test('015 AC5: the code with spaces around it unlocks, the full data with expenses shows, and the phone stays admin after a reload', async () => {
  const { net } = await groupWithBeer();
  const a = noCode(net);
  await a.sync.start();
  assert.equal(await a.sync.unlock(`  ${CODE} `), 'ok');
  assert.equal(a.status, 'synced');
  assert.equal(a.sync.hasCode, true);
  assert.equal(a.state.expenses.length, 1);
  assert.equal(a.state.expenses[0].what, 'Beer');
  assert.equal(loadCode(a.storage), CODE);
  const reopened = phone(net, { state: loadState(a.storage), storage: a.storage });
  assert.equal(reopened.sync.hasCode, true);
  await reopened.sync.start();
  assert.equal(reopened.status, 'synced');
  assert.equal(reopened.state.expenses.length, 1);
});

test('the code goes in a request header for GET and PUT, never in the URL, and only after the unlock', async () => {
  const net = network();
  const a = noCode(net);
  await a.sync.start();
  await a.sync.unlock(CODE);
  await a.commit(ola());
  const withCode = net.calls.filter((c) => c.headers['x-mad-code'] === CODE);
  assert.deepEqual(withCode.map((c) => c.method), ['GET', 'PUT']);
  assert.deepEqual(net.calls.filter((c) => c.headers['x-mad-code'] === undefined).map((c) => c.method), ['GET']);
  assert.ok(net.calls.every((c) => !String(c.url).includes(CODE)));
});

test('AC12: with the network off Unlock gives offline, nothing is stored and the phone stays read-only', async () => {
  const net = network();
  const a = noCode(net);
  await a.sync.start();
  net.online = false;
  assert.equal(await a.sync.unlock(CODE), 'offline');
  assert.equal(a.sync.hasCode, false);
  assert.equal(loadCode(a.storage), null);
  net.online = true;
  assert.equal(await a.sync.unlock(CODE), 'ok');
});

test('015: a phone with no code that opens with no connection shows its cached public data as offline', async () => {
  const net = network();
  net.online = false;
  const a = noCode(net, { state: build(['Kari'], []) });
  await a.sync.start();
  assert.deepEqual(lastChange(a), { status: 'offline' });
  assert.deepEqual(names(a), ['Kari']);
  assert.equal(a.sync.hasCode, false);
});

test('a code with a space inside or a character outside ASCII is wrong without a request', async () => {
  const net = network();
  const a = noCode(net);
  await a.sync.start();
  const before = net.calls.length;
  assert.equal(await a.sync.unlock('12 34'), 'wrong');
  assert.equal(await a.sync.unlock('12é4'), 'wrong');
  assert.equal(net.calls.length, before);
});

// No public copy ever reaches the server (spec 015 item 6)

test('015 AC9: with empty shared data a phone with cached data unlocks, uploads nothing and shows the empty data', async () => {
  const net = network();
  const a = noCode(net, { state: rank(ola()) });
  await a.sync.start();
  assert.equal(await a.sync.unlock(CODE), 'ok');
  assert.equal(puts(net).length, 0);
  assert.equal((await net.store.read()).rev, 0);
  assert.equal(a.state.participants.length, 0);
  assert.equal(a.status, 'synced');
  assert.equal(a.sync.hasCode, true);
});

test('015 AC9: a phone that unlocks at the revision it already has takes the full data, so its next change keeps the expenses', async () => {
  const { net } = await groupWithBeer();
  const a = noCode(net);
  await a.sync.start(); // the public copy at rev 1
  assert.equal(loadSyncMeta(a.storage).rev, 1);
  await a.sync.unlock(CODE); // the same rev 1
  assert.equal(a.state.expenses.length, 1);
  await a.commit(rank(a.state));
  const server = await serverState(net);
  assert.equal(server.expenses.length, 1);
  assert.equal(server.expenses[0].what, 'Beer');
  assert.equal(server.rankings.length, 1);
});

test('015 AC9: a public reply that arrives after the unlock is dropped, and does not replace the full data', async () => {
  const { net } = await groupWithBeer();
  const gates = { coded: Promise.withResolvers(), open: Promise.withResolvers() };
  const fetchFn = async (url, init) => {
    await (init.headers['x-mad-code'] ? gates.coded : gates.open).promise;
    return net.fetch(url, init);
  };
  const a = noCode(net, { fetchFn });
  const unlocking = a.sync.unlock(CODE);
  await new Promise((resolve) => setTimeout(resolve, 0));
  const refreshing = a.sync.refresh(); // the public load starts while the unlock is in flight
  await new Promise((resolve) => setTimeout(resolve, 0));
  gates.coded.resolve();
  assert.equal(await unlocking, 'ok');
  gates.open.resolve();
  await refreshing;
  assert.equal(a.state.expenses.length, 1);
  assert.equal(a.sync.hasCode, true);
  await a.commit(rank(a.state));
  assert.equal((await serverState(net)).expenses.length, 1);
});

test('015: the cached data of a phone from the 009 version, with no code, is not uploaded after the unlock', async () => {
  const { net } = await groupWithBeer();
  const a = noCode(net, { state: build(['Kari'], []) });
  await a.sync.start();
  await a.sync.unlock(CODE);
  assert.deepEqual(names(a), ['Ola', 'Per']);
  assert.equal(a.notice, null);
  assert.equal(puts(net).length, 1); // the admin phone's first upload only
  assert.deepEqual((await serverState(net)).participants.map((p) => p.name), ['Ola', 'Per']);
});

test('after 10 wrong codes Unlock gives too-many, even with the right code, and the phone still loads the public data', async () => {
  const { net } = await groupWithBeer();
  const a = noCode(net);
  await a.sync.start();
  for (let i = 0; i < 10; i++) assert.equal(await a.sync.unlock('000000'), 'wrong');
  assert.equal(await a.sync.unlock(CODE), 'too-many');
  assert.equal(a.sync.hasCode, false);
  assert.equal(loadCode(a.storage), null);
  await a.sync.refresh();
  assert.equal(a.status, 'synced');
  assert.deepEqual(names(a), ['Ola', 'Per']);
});

test('a phone that has its code and sits on a blocked network is not changed and keeps its code', async () => {
  const net = network();
  const a = phone(net, { state: ola() });
  await a.sync.start();
  const stranger = noCode(net);
  await stranger.sync.start();
  for (let i = 0; i < 10; i++) await stranger.sync.unlock('000000');
  await a.sync.refresh();
  assert.equal(a.status, 'offline');
  assert.equal(a.sync.hasCode, true);
  assert.equal(loadCode(a.storage), CODE);
  await a.commit(rank(a.state));
  assert.equal(a.status, 'unsaved');
  assert.equal(a.sync.hasCode, true);
});

// Lock admin

test('015 AC7: Lock admin deletes the code and the expenses on the phone and returns it to read-only', async () => {
  const { net } = await groupWithBeer();
  const a = noCode(net);
  await a.sync.start();
  await a.sync.unlock(CODE);
  assert.equal(a.state.expenses.length, 1);
  await a.sync.lockAdmin();
  assert.equal(a.sync.hasCode, false);
  assert.equal(loadCode(a.storage), null);
  assert.equal(a.state.expenses.length, 0);
  assert.deepEqual(names(a), ['Ola', 'Per']);
  assert.equal(a.status, 'synced');
  assert.equal(a.notice, null);
  assert.ok(!JSON.stringify(a.storage.data).includes('Beer'));
  assert.ok(!(CODE_KEY in a.storage.data));
  // It is read-only for good: a change is never sent.
  const before = puts(net).length;
  await a.commit(rank(a.state));
  assert.equal(puts(net).length, before);
  assert.equal((await serverState(net)).expenses.length, 1);
});

test('015: Lock admin waits for a save in flight, and the server keeps that save', async () => {
  const { net, admin } = await groupWithBeer();
  const saving = admin.commit(rank(admin.state));
  const locking = admin.sync.lockAdmin();
  await Promise.all([saving, locking]);
  assert.equal((await serverState(net)).rankings.length, 1);
  assert.equal(admin.sync.hasCode, false);
  assert.equal(admin.state.expenses.length, 0);
});

test('015: after Lock admin the same code unlocks again, with the expenses', async () => {
  const { net } = await groupWithBeer();
  const a = phone(net);
  await a.sync.start();
  assert.equal(a.state.expenses.length, 1);
  await a.sync.lockAdmin();
  assert.equal(await a.sync.unlock(CODE), 'ok');
  assert.equal(a.state.expenses.length, 1);
  assert.equal(loadCode(a.storage), CODE);
});

// The code changed on the server

async function twoPhones() {
  const net = network();
  const a = phone(net, { state: withBeer(ola()) });
  await a.sync.start();
  const b = phone(net);
  await b.sync.start();
  return { net, a, b };
}

test('015 AC8: after the code changed, Refresh returns the phone to read-only with the notice, and deletes the code and the expenses', async () => {
  const { net, b } = await twoPhones();
  assert.equal(b.state.expenses.length, 1);
  net.passcode = '654321';
  await b.sync.refresh();
  assert.equal(b.sync.hasCode, false);
  assert.ok(noticed(b, 'code-changed'));
  assert.equal(b.status, 'synced');
  assert.equal(loadCode(b.storage), null);
  assert.equal(b.state.expenses.length, 0);
  assert.deepEqual(names(b), ['Ola', 'Per']); // the public data, loaded again
  assert.ok(!JSON.stringify(b.storage.data).includes('Beer'));
  assert.ok(!(CODE_KEY in b.storage.data));
  assert.deepEqual(loadSyncMeta(b.storage), { rev: 1, dirty: false });
});

test('015 AC8: opening the app with a stored code that is now wrong gives the same result', async () => {
  const { net, b } = await twoPhones();
  net.passcode = '654321';
  const reopened = phone(net, { state: loadState(b.storage), storage: b.storage });
  await reopened.sync.start();
  assert.equal(reopened.sync.hasCode, false);
  assert.ok(noticed(reopened, 'code-changed'));
  assert.equal(reopened.state.expenses.length, 0);
});

test('015: the new code unlocks the phone and shows the same data as the server, with the expenses', async () => {
  const { net, a, b } = await twoPhones();
  net.passcode = '654321';
  await b.sync.refresh();
  assert.equal(await b.sync.unlock(CODE), 'wrong');
  assert.equal(await b.sync.unlock('654321'), 'ok');
  assert.equal(b.status, 'synced');
  assert.equal(b.sync.hasCode, true);
  assert.equal(loadCode(b.storage), '654321');
  assert.deepEqual(b.state, await serverState(net));
  assert.deepEqual(names(b), names(a));
});

test('015: a change made after the code changed is refused and lost; it is not saved after the new code, and nothing is sent as a public copy', async () => {
  const { net, a } = await twoPhones();
  net.passcode = '654321';
  await a.commit(rank(a.state));
  assert.equal(a.sync.hasCode, false);
  assert.ok(noticed(a, 'code-changed'));
  assert.equal(loadCode(a.storage), null);
  assert.equal(a.state.expenses.length, 0);
  assert.equal((await serverState(net)).rankings.length, 0);
  assert.equal(await a.sync.unlock('654321'), 'ok');
  assert.equal(a.notice, null); // no conflict notice: the lost change is not retried
  assert.equal(total(a), 0);
  const server = await serverState(net);
  assert.equal(server.rankings.length, 0);
  assert.equal(server.expenses.length, 1);
  assert.deepEqual(loadSyncMeta(a.storage), { rev: 1, dirty: false });
});

test('no save, load or retry is sent with a refused code; the phone is read-only and sends no PUT', async () => {
  const { net, a } = await twoPhones();
  net.passcode = '654321';
  await a.sync.refresh();
  const before = puts(net).length;
  await a.commit(rank(a.state, 'Per'));
  await a.sync.retry();
  assert.equal(puts(net).length, before);
});

test('AC18: an offline phone with a stored code shows its data, and Refresh then returns it to read-only', async () => {
  const { net, b } = await twoPhones();
  net.passcode = '654321';
  net.online = false;
  const reopened = phone(net, { state: loadState(b.storage), storage: b.storage });
  await reopened.sync.start();
  assert.equal(reopened.status, 'offline');
  assert.equal(reopened.sync.hasCode, true);
  assert.equal(reopened.state.expenses.length, 1);
  net.online = true;
  await reopened.sync.refresh();
  assert.equal(reopened.sync.hasCode, false);
  assert.ok(noticed(reopened, 'code-changed'));
  assert.equal(reopened.state.expenses.length, 0);
});

// Not set up, local-only

test('015 AC10: with no code on the server a phone with no code still loads the public data; unlock says not-set-up and stores nothing', async () => {
  const { net } = await groupWithBeer();
  net.passcode = undefined;
  const a = noCode(net, { state: build(['Kari'], []) });
  await a.sync.start();
  assert.equal(a.status, 'synced');
  assert.deepEqual(names(a), ['Ola', 'Per']);
  assert.notEqual(a.sync.mode, 'local');
  assert.equal(await a.sync.unlock(CODE), 'not-set-up');
  assert.equal(loadCode(a.storage), null);
  assert.equal(a.sync.hasCode, false);
});

test('015: a phone with a stored code keeps it while the server has none, saves nothing, and works again once it is set', async () => {
  const { net, a } = await twoPhones();
  net.passcode = '';
  await a.sync.refresh();
  assert.equal(a.status, 'offline');
  assert.equal(a.sync.hasCode, true);
  assert.equal(loadCode(a.storage), CODE);
  await a.commit(rank(a.state));
  assert.equal(a.status, 'unsaved');
  assert.equal((await serverState(net)).rankings.length, 0);
  net.passcode = CODE;
  await a.sync.retry();
  assert.equal(a.status, 'synced');
  assert.equal((await serverState(net)).rankings.length, 1);
});

test('AC22: 401, 429 and not-set-up never switch to local-only; 404 and 405 do', async () => {
  for (const [status, body] of [[401, {}], [429, {}], [503, { error: 'not-set-up' }]]) {
    const a = noCode(network(), { state: ola(), fetchFn: async () => Response.json(body, { status }) });
    await a.sync.start();
    assert.notEqual(a.sync.mode, 'local');
    assert.ok(a.changes.every((c) => c.status !== 'local'));
    await a.sync.save();
    assert.notEqual(a.sync.mode, 'local');
  }
  for (const status of [404, 405]) {
    const a = noCode(network(), { state: ola(), fetchFn: async () => new Response('x', { status }) });
    await a.sync.start();
    assert.equal(a.sync.mode, 'local');
    assert.deepEqual(a.changes, [{ status: 'local' }]);
  }
});

test('015: local-only keeps its data, expenses included, and a phone with no code is not cut there', async () => {
  const a = noCode(network(), { state: withBeer(ola()), fetchFn: async () => new Response('x', { status: 404 }) });
  await a.sync.start();
  assert.equal(a.sync.mode, 'local');
  assert.equal(a.state.expenses.length, 1);
  assert.equal(loadState(a.storage).expenses.length, 1);
});

test('a stored code that a save gets 401 for returns the phone to read-only and the change is lost', async () => {
  const net = network();
  const a = phone(net, { state: ola(), fetchFn: async () => Response.json({ error: 'unauthorized' }, { status: 401 }) });
  await a.commit(rank(a.state));
  assert.equal(a.sync.hasCode, false);
  assert.ok(noticed(a, 'code-changed'));
  assert.equal(loadCode(a.storage), null);
  assert.equal(loadSyncMeta(a.storage), null);
});

test('getShared and putShared map the code answers', async () => {
  const reply = (status, body) => async () => new Response(JSON.stringify(body), { status });
  assert.deepEqual(await getShared(reply(401, { error: 'unauthorized' }), 'u'), { kind: 'locked' });
  assert.deepEqual(await getShared(reply(429, { error: 'too-many-tries' }), 'u'), { kind: 'too-many' });
  assert.deepEqual(await getShared(reply(503, { error: 'not-set-up' }), 'u'), { kind: 'not-set-up' });
  assert.deepEqual(await getShared(reply(503, { error: 'not-configured' }), 'u'), { kind: 'offline' });
  assert.deepEqual(await putShared(reply(401, {}), 'u', 0, ola()), { kind: 'locked' });
  assert.deepEqual(await putShared(reply(429, {}), 'u', 0, ola()), { kind: 'too-many' });
  assert.deepEqual(await putShared(reply(503, { error: 'not-set-up' }), 'u', 0, ola()), { kind: 'not-set-up' });
});

test('getShared and putShared send the code header only when there is a code', async () => {
  const seen = [];
  const spy = async (url, init) => {
    seen.push(init.headers['x-mad-code']);
    return Response.json({ rev: 0, state: null });
  };
  await getShared(spy, 'u');
  await getShared(spy, 'u', '123456');
  await putShared(spy, 'u', 0, ola(), '123456');
  assert.deepEqual(seen, [undefined, '123456', '123456']);
});
