import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSync, getShared, putShared } from '../app/sync.js';
import { loadState, loadSyncMeta, saveState, saveSyncMeta, STORAGE_KEY, SYNC_KEY } from '../app/storage.js';
import { addEntry, applyUndo, createEmptyState, deleteEntry, newNight, updateEntry } from '../app/model.js';
import { addExpense, applyExpenseUndo, computeSettlement, deleteExpense, paidTotals } from '../app/expenses.js';
import { computeLeaderboard, participantTotal } from '../app/leaderboard.js';
import { handleState } from '../lib/state-api.js';
import { memoryStore } from '../lib/memory-store.js';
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

// A fake network in front of the real handler and a memory store, as in production.
function network(store = memoryStore()) {
  const net = { online: true, calls: [], inFlight: 0, maxInFlight: 0, store };
  net.fetch = async (url, init = {}) => {
    net.calls.push({ url, method: init.method, headers: init.headers, body: init.body });
    if (!net.online) throw new TypeError('fetch failed');
    net.inFlight += 1;
    net.maxInFlight = Math.max(net.maxInFlight, net.inFlight);
    try {
      return await handleState(new Request(`http://localhost/${url}`, init), net.store);
    } finally {
      net.inFlight -= 1;
    }
  };
  return net;
}

// A phone: its state, its localStorage and its sync controller, wired like main.js does.
function phone(net, { state = createEmptyState(), storage = fakeStorage(), fetchFn = net.fetch } = {}) {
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

const ola = () => build(['Ola'], ['Darts']);
const addScore = (state, who, points) =>
  addEntry(state, { participantId: `p-${who}`, activityId: 'a-Darts', rawPoints: String(points) }).state;
const total = (p, who = 'Ola') => participantTotal(p.state, `p-${who}`);
const CONFLICT = 'conflict';

// Shared data

test('AC1: phone B opens the app and shows what phone A saved', async () => {
  const net = network();
  const a = phone(net);
  await a.sync.start();
  assert.equal(a.status, 'synced');
  await a.commit(ola());
  await a.commit(addScore(a.state, 'Ola', 3));
  const b = phone(net);
  await b.sync.start();
  assert.equal(b.status, 'synced');
  assert.deepEqual(computeLeaderboard(b.state).map((r) => [r.name, r.total]), [['Ola', 3]]);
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

test('AC4: an edited score, a deleted expense and an Undo all reach phone B', async () => {
  const net = network();
  const start = addScore(build(['Ola', 'Per'], ['Darts']), 'Ola', 3);
  const a = phone(net, { state: start });
  await a.sync.start();
  const input = { payerId: 'p-Ola', rawAmount: '100', what: '', sharerIds: ['p-Ola', 'p-Per'] };
  await a.commit(addExpense(a.state, input).state);
  const b = phone(net);
  await b.sync.start();

  const entryId = a.state.entries[0].id;
  await a.commit(updateEntry(a.state, entryId, '5').state);
  const del = deleteExpense(a.state, a.state.expenses[0].id);
  await a.commit(del.state);
  await a.commit(applyExpenseUndo(a.state, del.undo));
  await b.sync.refresh();
  assert.equal(total(b), 5);
  assert.equal(b.state.expenses.length, 1);

  const delEntry = deleteEntry(a.state, entryId);
  await a.commit(delEntry.state);
  await a.commit(applyUndo(a.state, delEntry.undo));
  await b.sync.refresh();
  assert.equal(total(b), 5);
});

// Edits at the same time

test('AC5 and AC6: a stale save is refused, the newest data is shown, and the redo is saved', async () => {
  const net = network();
  const a = phone(net, { state: ola() });
  await a.sync.start();
  const b = phone(net);
  await b.sync.start();

  await a.commit(addScore(a.state, 'Ola', 3));
  await b.commit(addScore(b.state, 'Ola', 4));
  assert.equal(b.notice, CONFLICT);
  assert.equal(b.status, 'synced');
  assert.equal(total(b), 3);
  assert.equal(loadState(b.storage).entries.length, 1);
  assert.deepEqual(loadSyncMeta(b.storage), { rev: 2, dirty: false });
  await a.sync.refresh();
  await b.sync.refresh();
  assert.equal(total(a), 3);
  assert.equal(total(b), 3);

  await b.commit(addScore(b.state, 'Ola', 4));
  assert.equal(b.notice, null);
  await a.sync.refresh();
  await b.sync.refresh();
  assert.equal(total(a), 7);
  assert.equal(total(b), 7);
});

test('AC7: after Clear everything, a stale add on another phone is refused and shows nothing', async () => {
  const net = network();
  const a = phone(net, { state: addScore(ola(), 'Ola', 3) });
  await a.sync.start();
  const b = phone(net);
  await b.sync.start();
  await a.commit(newNight(a.state, { keepLists: false }));
  await b.commit(addScore(b.state, 'Ola', 5));
  assert.equal(b.notice, CONFLICT);
  assert.deepEqual(b.state, createEmptyState());
  assert.deepEqual(loadState(b.storage), createEmptyState());
});

test('AC16: Clear scores only reaches phone B, which keeps players and games', async () => {
  const net = network();
  const withExpense = addExpense(addScore(build(['Ola', 'Per'], ['Darts']), 'Ola', 3), {
    payerId: 'p-Ola',
    rawAmount: '50',
    what: '',
    sharerIds: ['p-Ola'],
  }).state;
  const a = phone(net, { state: withExpense });
  await a.sync.start();
  const b = phone(net);
  await b.sync.start();
  assert.equal(b.state.entries.length, 1);
  await a.commit(newNight(a.state, { keepLists: true }));
  await b.sync.refresh();
  assert.equal(b.state.entries.length, 0);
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
  const first = a.commit(addScore(a.state, 'Ola', 1));
  const second = a.commit(addScore(a.state, 'Ola', 2));
  await Promise.all([first, second]);
  assert.deepEqual(net.calls.map((c) => c.method), ['PUT', 'PUT']);
  assert.deepEqual(net.calls.map((c) => JSON.parse(c.body).baseRev), [1, 2]);
  assert.equal(net.maxInFlight, 1);
  assert.equal(a.notice, null);
  assert.equal(a.status, 'synced');
  const b = phone(net);
  await b.sync.start();
  assert.equal(total(b), 3);
});

test('many quick saves are coalesced into the newest state', async () => {
  const net = network();
  const a = phone(net, { state: ola() });
  await a.sync.start();
  net.calls.length = 0;
  const all = [1, 2, 3, 4, 5].map((n) => a.commit(addScore(a.state, 'Ola', n)));
  await Promise.all(all);
  assert.ok(net.calls.length <= 2);
  assert.equal(net.maxInFlight, 1);
  const b = phone(net);
  await b.sync.start();
  assert.equal(total(b), 15);
});

test('a Refresh while a save is in flight waits, and never runs 2 requests at once', async () => {
  const net = network();
  const a = phone(net, { state: ola() });
  await a.sync.start();
  const saving = a.commit(addScore(a.state, 'Ola', 3));
  const refreshing = a.sync.refresh();
  await Promise.all([saving, refreshing]);
  assert.equal(net.maxInFlight, 1);
  assert.equal(total(a), 3);
  assert.equal(a.status, 'synced');
  assert.equal(a.notice, null);
});

test('a change made while a load is in flight is saved and is not overwritten by that load', async () => {
  const net = network();
  const a = phone(net, { state: ola() });
  await a.sync.start();
  const loading = a.sync.refresh();
  const saving = a.commit(addScore(a.state, 'Ola', 3));
  await Promise.all([loading, saving]);
  assert.equal(total(a), 3);
  const b = phone(net);
  await b.sync.start();
  assert.equal(total(b), 3);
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
  await a.commit(addScore(a.state, 'Ola', 3));
  assert.equal(a.status, 'unsaved');
  assert.equal(total(a), 3);
  assert.deepEqual(loadSyncMeta(a.storage), { rev: 1, dirty: true });

  net.online = true;
  await b.sync.refresh();
  assert.equal(total(b), 0);

  await a.sync.retry();
  assert.equal(a.status, 'synced');
  assert.deepEqual(loadSyncMeta(a.storage), { rev: 2, dirty: false });
  await b.sync.refresh();
  assert.equal(total(b), 3);
});

test('a failed save is not retried by itself', async () => {
  const net = network();
  const a = phone(net, { state: ola() });
  await a.sync.start();
  net.online = false;
  net.calls.length = 0;
  await a.commit(addScore(a.state, 'Ola', 3));
  assert.equal(net.calls.length, 1);
});

test('a server error on save gives unsaved', async () => {
  const net = network();
  const a = phone(net, { state: ola() });
  await a.sync.start();
  net.store = { read: async () => ({ rev: 0, stateText: null }), write: async () => Promise.reject(new Error('down')) };
  await a.commit(addScore(a.state, 'Ola', 3));
  assert.equal(a.status, 'unsaved');
  assert.equal(total(a), 3);
});

test('Retry when someone else saved meanwhile is refused with the conflict notice', async () => {
  const net = network();
  const a = phone(net, { state: ola() });
  await a.sync.start();
  const b = phone(net);
  await b.sync.start();
  net.online = false;
  await a.commit(addScore(a.state, 'Ola', 3));
  net.online = true;
  await b.commit(addScore(b.state, 'Ola', 4));
  await a.sync.retry();
  assert.equal(a.notice, CONFLICT);
  assert.equal(total(a), 4);
});

test('AC10: after a reload with no network the unsaved score and the offline status stay', async () => {
  const net = network();
  const a = phone(net, { state: ola() });
  await a.sync.start();
  net.online = false;
  await a.commit(addScore(a.state, 'Ola', 3));

  const reloaded = phone(net, { state: loadState(a.storage), storage: a.storage });
  await reloaded.sync.start();
  assert.equal(reloaded.status, 'offline');
  assert.equal(total(reloaded), 3);
  assert.deepEqual(loadSyncMeta(a.storage), { rev: 1, dirty: true });
  assert.equal(reloaded.changes.every((c) => !c.state), true);
});

test('after a reload with the network back and nobody else saved, the unsaved change shows Retry', async () => {
  const net = network();
  const a = phone(net, { state: ola() });
  await a.sync.start();
  net.online = false;
  await a.commit(addScore(a.state, 'Ola', 3));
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
  await a.commit(addScore(a.state, 'Ola', 3));
  net.online = true;
  await b.commit(addScore(b.state, 'Ola', 4));
  const reloaded = phone(net, { state: loadState(a.storage), storage: a.storage });
  await reloaded.sync.start();
  assert.equal(reloaded.notice, CONFLICT);
  assert.equal(total(reloaded), 4);
  assert.deepEqual(loadSyncMeta(a.storage), { rev: 2, dirty: false });
});

test('AC11: opening with no network shows the cached data and the offline status', async () => {
  const net = network();
  const a = phone(net, { state: addScore(ola(), 'Ola', 3) });
  await a.sync.start();
  net.online = false;
  const reopened = phone(net, { state: loadState(a.storage), storage: a.storage });
  await reopened.sync.start();
  assert.equal(reopened.status, 'offline');
  assert.equal(total(reopened), 3);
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
  assert.equal(a.state.participants.length, 1);
});

// First connect

test('AC12: an empty shared data set takes the local data of the first phone, and phone B sees it', async () => {
  const net = network();
  const local = addScore(ola(), 'Ola', 3);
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

test('AC14: version 1 local data is uploaded unchanged and gets no expenses', async () => {
  const net = network();
  const v1 = {
    version: 1,
    participants: [{ id: 'p-Ola', name: 'Ola' }],
    activities: [{ id: 'a-Darts', name: 'Darts' }],
    entries: [{ id: 'e1', participantId: 'p-Ola', activityId: 'a-Darts', points: 3, createdAt: 1 }],
  };
  const storage = fakeStorage({ [STORAGE_KEY]: JSON.stringify(v1) });
  const a = phone(net, { state: loadState(storage), storage });
  await a.sync.start();
  assert.equal(a.status, 'synced');
  assert.equal(total(a), 3);
  assert.deepEqual(a.state.expenses, []);
  const b = phone(net);
  await b.sync.start();
  assert.equal(total(b), 3);
  assert.deepEqual(b.state.expenses, []);
  assert.equal(b.state.version, 2);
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
  const storage = fakeStorage();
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
  const storage = fakeStorage();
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
  const storage = fakeStorage();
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
  await a.commit(addScore(a.state, 'Ola', 3)); // rev 2
  net.store = memoryStore(); // the data expired
  await a.commit(addScore(a.state, 'Ola', 4));
  assert.equal(a.status, 'synced');
  assert.equal(a.notice, null);
  assert.equal(total(a), 7);
  assert.deepEqual(loadSyncMeta(a.storage), { rev: 1, dirty: false });
  const b = phone(net);
  await b.sync.start();
  assert.equal(total(b), 7);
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
  await a.commit(addScore(a.state, 'Ola', 3));
  await a.sync.refresh();
  await a.sync.retry();
  assert.deepEqual(calls, ['GET']);
  assert.equal(total(a), 3);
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
  await a.commit(addScore(a.state, 'Ola', 3));
  assert.equal(a.status, 'synced');
  const b = phone(net);
  await b.sync.start();
  assert.equal(total(b), 3);
});

// The HTTP client

test('getShared maps responses', async () => {
  const reply = (status, body, type = 'application/json') => async () =>
    new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': type } });
  assert.deepEqual(await getShared(reply(200, { rev: 0, state: null }), 'u'), { kind: 'ok', rev: 0, state: createEmptyState() });
  assert.equal((await getShared(reply(200, { rev: 2, state: ola() }), 'u')).state.participants.length, 1);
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
