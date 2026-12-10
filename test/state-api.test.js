import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleState, MAX_BODY_BYTES } from '../lib/state-api.js';
import { memoryStore } from '../lib/memory-store.js';
import { createEmptyState, STATE_VERSION } from '../app/model.js';
import { build } from './helpers.js';

const URL_ = 'http://localhost/api/state';
const state = () => build(['Ola'], ['Darts'], [['Ola', 'Darts', 3]]);

const get = (store) => handleState(new Request(URL_), store);
const put = (store, body, init = {}) =>
  handleState(
    new Request(URL_, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
      ...init,
    }),
    store,
  );

async function check(response, status) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.match(response.headers.get('content-type'), /^application\/json/);
  return response.json();
}

test('GET on an empty store gives rev 0 and state null', async () => {
  assert.deepEqual(await check(await get(memoryStore()), 200), { rev: 0, state: null });
});

test('PUT with baseRev 0 saves, and GET returns the saved state', async () => {
  const store = memoryStore();
  assert.deepEqual(await check(await put(store, { baseRev: 0, state: state() }), 200), { rev: 1 });
  assert.deepEqual(await check(await get(store), 200), { rev: 1, state: state() });
});

test('a stale PUT gets 409 with the current rev and state', async () => {
  const store = memoryStore();
  await put(store, { baseRev: 0, state: state() });
  const other = build(['Per'], []);
  const body = await check(await put(store, { baseRev: 0, state: other }), 409);
  assert.deepEqual(body, { rev: 1, state: state() });
  assert.deepEqual(await check(await get(store), 200), { rev: 1, state: state() });
});

test('a PUT with the new rev after a save succeeds again', async () => {
  const store = memoryStore();
  await put(store, { baseRev: 0, state: state() });
  assert.deepEqual(await check(await put(store, { baseRev: 1, state: createEmptyState() }), 200), { rev: 2 });
});

test('PUT on an empty store with baseRev 1 gets 409 with state null', async () => {
  const body = await check(await put(memoryStore(), { baseRev: 1, state: state() }), 409);
  assert.deepEqual(body, { rev: 0, state: null });
});

test('bad JSON, a bad baseRev or a wrong state shape gets 400', async () => {
  const store = memoryStore();
  const bad = [
    '{oops',
    'null',
    '[]',
    {},
    { state: state() },
    { baseRev: -1, state: state() },
    { baseRev: 1.5, state: state() },
    { baseRev: '0', state: state() },
    { baseRev: Number.MAX_SAFE_INTEGER + 2, state: state() },
    { baseRev: 0 },
    { baseRev: 0, state: null },
    { baseRev: 0, state: 'text' },
    { baseRev: 0, state: { ...state(), version: 3 } },
    { baseRev: 0, state: { ...state(), entries: [{ id: 'x' }] } },
  ];
  for (const body of bad) {
    assert.deepEqual(await check(await put(store, body), 400), { error: 'invalid' }, JSON.stringify(body));
  }
  assert.deepEqual(await check(await get(store), 200), { rev: 0, state: null });
});

test('a PUT without a JSON content type gets 400', async () => {
  const response = await put(memoryStore(), { baseRev: 0, state: state() }, { headers: { 'content-type': 'text/plain' } });
  assert.deepEqual(await check(response, 400), { error: 'invalid' });
});

test('a version 1 state is stored as version 2', async () => {
  const store = memoryStore();
  const v1 = { version: 1, participants: [{ id: 'p1', name: 'Ola' }], activities: [], entries: [] };
  await check(await put(store, { baseRev: 0, state: v1 }), 200);
  const body = await check(await get(store), 200);
  assert.equal(body.state.version, STATE_VERSION);
  assert.deepEqual(body.state.participants, v1.participants);
  assert.deepEqual(body.state.expenses, []);
});

test('unknown fields in the state are not stored', async () => {
  const store = memoryStore();
  await put(store, { baseRev: 0, state: { ...state(), extra: 'x' } });
  assert.deepEqual((await check(await get(store), 200)).state, state());
});

test('a body over 256 KB gets 413, by content-length and by the text that was read', async () => {
  const store = memoryStore();
  const big = JSON.stringify({ baseRev: 0, state: { ...state(), pad: 'x'.repeat(MAX_BODY_BYTES) } });
  assert.deepEqual(await check(await put(store, big), 413), { error: 'too-large' });
  const lying = await put(store, big, { headers: { 'content-type': 'application/json', 'content-length': '10' } });
  assert.deepEqual(await check(lying, 413), { error: 'too-large' });
  assert.deepEqual(await check(await get(store), 200), { rev: 0, state: null });
});

test('other methods get 405 with the allow header', async () => {
  for (const method of ['POST', 'DELETE', 'PATCH']) {
    const response = await handleState(new Request(URL_, { method }), memoryStore());
    await check(response, 405);
    assert.equal(response.headers.get('allow'), 'GET, PUT');
  }
});

test('a missing store gets 503 not-configured', async () => {
  assert.deepEqual(await check(await get(null), 503), { error: 'not-configured' });
  assert.deepEqual(await check(await put(null, { baseRev: 0, state: state() }), 503), { error: 'not-configured' });
});

test('a store that throws gets 503 storage with no internal text', async () => {
  const broken = {
    read: async () => {
      throw new Error('secret-token-123 at https://example.upstash.io');
    },
    write: async () => {
      throw new Error('secret-token-123 at https://example.upstash.io');
    },
  };
  for (const response of [await get(broken), await put(broken, { baseRev: 0, state: state() })]) {
    const body = await check(response, 503);
    assert.deepEqual(body, { error: 'storage' });
  }
});
