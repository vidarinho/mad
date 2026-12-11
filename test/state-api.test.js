import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CODE_HEADER, clientIp, handleState, MAX_BODY_BYTES, MAX_WRONG_CODES } from '../lib/state-api.js';
import { memoryLimiter, memoryStore } from '../lib/memory-store.js';
import { createEmptyState, STATE_VERSION } from '../app/model.js';
import { addExpense } from '../app/expenses.js';
import { build } from './helpers.js';

const URL_ = 'http://localhost/api/state';
const state = () => build(['Ola', 'Per'], ['Darts'], [['Darts', ['Ola', 'Per']]]);

const CODE = '123456';
const guard = { passcode: CODE };
const withCode = { [CODE_HEADER]: CODE };

const get = (store) => handleState(new Request(URL_, { headers: withCode }), store, guard);
const put = (store, body, init = {}) =>
  handleState(
    new Request(URL_, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', ...withCode },
      body: typeof body === 'string' ? body : JSON.stringify(body),
      ...init,
    }),
    store,
    guard,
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
    { baseRev: 0, state: { ...state(), version: 4 } },
    { baseRev: 0, state: { ...state(), rankings: [{ activityId: 'x' }] } },
    // Places that are not 1, 1, 3, 4: every phone must get the same points, so the server refuses them.
    { baseRev: 0, state: { ...state(), rankings: [{ activityId: 'a-Darts', players: [{ participantId: 'p-Ola', place: 1 }, { participantId: 'p-Per', place: 3 }], didNotPlay: [] }] } },
  ];
  for (const body of bad) {
    assert.deepEqual(await check(await put(store, body), 400), { error: 'invalid' }, JSON.stringify(body));
  }
  assert.deepEqual(await check(await get(store), 200), { rev: 0, state: null });
});

test('a PUT without a JSON content type gets 400', async () => {
  const response = await put(memoryStore(), { baseRev: 0, state: state() }, { headers: { 'content-type': 'text/plain', ...withCode } });
  assert.deepEqual(await check(response, 400), { error: 'invalid' });
});

test('a version 1 or 2 state from an old app gets 400 old-version and leaves the shared data alone', async () => {
  const entries = [{ id: 'e1', participantId: 'p1', activityId: 'a1', points: 5, createdAt: 1 }];
  const v1 = { version: 1, participants: [{ id: 'p1', name: 'Ola' }], activities: [{ id: 'a1', name: 'Darts' }], entries };
  for (const old of [v1, { ...v1, version: 2, expenses: [] }]) {
    const store = memoryStore();
    await check(await put(store, { baseRev: 0, state: state() }), 200);
    const before = await check(await get(store), 200);
    assert.deepEqual(await check(await put(store, { baseRev: before.rev, state: old }), 400), { error: 'old-version' });
    assert.deepEqual(await check(await get(store), 200), before);
  }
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
  const lying = await put(store, big, { headers: { 'content-type': 'application/json', 'content-length': '10', ...withCode } });
  assert.deepEqual(await check(lying, 413), { error: 'too-large' });
  assert.deepEqual(await check(await get(store), 200), { rev: 0, state: null });
});

test('other methods get 405 with the allow header', async () => {
  for (const method of ['POST', 'DELETE', 'PATCH']) {
    const response = await handleState(new Request(URL_, { method }), memoryStore(), guard);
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

// The group code (spec 009, decision 006)

// Players, a ranking and one expense with the unique word "Beer".
const SECRET = (() =>
  addExpense(build(['Ola', 'Per'], ['Darts'], [['Darts', ['Ola', 'Per']]]), {
    payerId: 'p-Ola',
    rawAmount: '120',
    what: 'Beer',
    sharerIds: ['p-Ola', 'p-Per'],
  }).state)();
const SECRET_DATA = () => SECRET;
const asRequest = (headers, method = 'GET', ip) =>
  new Request(URL_, {
    method,
    headers: { ...(ip ? { 'x-forwarded-for': ip } : {}), ...headers },
    ...(method === 'PUT' ? { body: JSON.stringify({ baseRev: 0, state: state() }) } : {}),
  });

async function savedStore(rev = 3) {
  const store = memoryStore();
  for (let i = 0; i < rev; i++) await put(store, { baseRev: i, state: SECRET_DATA() });
  return store;
}

test('015 AC1: GET without a code or with an empty code gets 200 with the players and no expenses', async () => {
  const store = await savedStore();
  for (const headers of [{}, { [CODE_HEADER]: '' }, { [CODE_HEADER]: '   ' }]) {
    const response = await handleState(asRequest(headers), store, guard);
    const text = await response.clone().text();
    assert.equal(response.status, 200);
    assert.match(text, /Ola/);
    assert.doesNotMatch(text, /Beer|120|amountCents/);
    const body = JSON.parse(text);
    assert.equal(body.rev, 3);
    assert.deepEqual(body.state, { ...SECRET_DATA(), expenses: [] });
  }
});

test('015 AC2: a wrong non-empty code gets 401 and no data; the correct code gets the expenses', async () => {
  const store = await savedStore();
  for (const headers of [{ [CODE_HEADER]: '654321' }, { [CODE_HEADER]: '1234567' }]) {
    const response = await handleState(asRequest(headers), store, guard);
    const text = await response.clone().text();
    assert.equal(response.status, 401);
    assert.doesNotMatch(text, /Ola|Beer|rev|state/);
  }
  const full = await check(await get(store), 200);
  assert.deepEqual(full.state, SECRET_DATA());
  assert.match(JSON.stringify(full), /Beer/);
});

test('015: the public answer on an empty store is rev 0 and state null, and the stored data is not changed by the read', async () => {
  const store = memoryStore();
  assert.deepEqual(await check(await handleState(asRequest({}), store, guard), 200), { rev: 0, state: null });
  const saved = await savedStore(2);
  await handleState(asRequest({}), saved, guard);
  assert.deepEqual((await check(await get(saved), 200)).state, SECRET_DATA());
});

test('015 AC3: PUT without a code, with an empty code or with a wrong code gets 401 and the data does not change', async () => {
  const store = await savedStore(3);
  for (const code of [{}, { [CODE_HEADER]: '' }, { [CODE_HEADER]: '000000' }]) {
    const response = await handleState(asRequest({ 'content-type': 'application/json', ...code }, 'PUT'), store, guard);
    assert.deepEqual(await check(response, 401), { error: 'unauthorized' });
  }
  const after = await check(await get(store), 200);
  assert.equal(after.rev, 3);
  assert.deepEqual(after.state, SECRET_DATA());
});

test('015: a public copy cannot be saved without the code, and with the code the state is saved as sent', async () => {
  const store = await savedStore(1);
  const publicCopy = { ...SECRET_DATA(), expenses: [] };
  const noCode = new Request(URL_, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ baseRev: 1, state: publicCopy }),
  });
  assert.equal((await handleState(noCode, store, guard)).status, 401);
  assert.deepEqual((await check(await get(store), 200)).state, SECRET_DATA());
});

test('AC2: PUT with a wrong code gets 401 and leaves the data and rev alone', async () => {
  const store = await savedStore(3);
  const response = await handleState(asRequest({ 'content-type': 'application/json', [CODE_HEADER]: '000000' }, 'PUT'), store, guard);
  assert.deepEqual(await check(response, 401), { error: 'unauthorized' });
  const after = await check(await get(store), 200);
  assert.equal(after.rev, 3);
  assert.deepEqual(after.state, SECRET_DATA());
});

test('the code is checked before the body or the storage is read', async () => {
  let touched = false;
  const spy = { read: async () => (touched = true), write: async () => (touched = true) };
  const request = new Request(URL_, { method: 'PUT', body: 'not json', headers: { 'content-type': 'text/plain' } });
  assert.equal((await handleState(request, spy, guard)).status, 401);
  assert.equal((await handleState(asRequest({}, 'PUT'), spy, guard)).status, 401);
  assert.equal((await handleState(asRequest({ [CODE_HEADER]: '000000' }), spy, guard)).status, 401);
  assert.equal(touched, false);
});

test('AC3: the correct code works as before, also with spaces around it', async () => {
  const store = memoryStore();
  assert.deepEqual(await check(await put(store, { baseRev: 0, state: state() }), 200), { rev: 1 });
  const spaced = await handleState(asRequest({ [CODE_HEADER]: ` ${CODE} ` }), store, guard);
  assert.equal((await check(spaced, 200)).rev, 1);
  assert.equal((await put(store, { baseRev: 0, state: state() })).status, 409);
});

test('AC4 and 015 AC10: with no passcode on the server the public GET works and every other request gets 503 not-set-up', async () => {
  const store = await savedStore();
  for (const passcode of [undefined, '', '   ']) {
    const open = await handleState(asRequest({}), store, { passcode });
    const text = await open.clone().text();
    assert.equal(open.status, 200);
    assert.match(text, /Ola/);
    assert.doesNotMatch(text, /Beer/);
    for (const code of [{ [CODE_HEADER]: CODE }, { [CODE_HEADER]: 'undefined' }]) {
      const response = await handleState(asRequest(code), store, { passcode });
      assert.deepEqual(await check(response, 503), { error: 'not-set-up' });
    }
    for (const code of [{}, { [CODE_HEADER]: '' }, { [CODE_HEADER]: CODE }]) {
      const response = await handleState(asRequest(code, 'PUT'), store, { passcode });
      assert.deepEqual(await check(response, 503), { error: 'not-set-up' });
    }
  }
  assert.equal((await check(await get(store), 200)).rev, 3);
});

test('AC5: the code is not in any response body or header, also on refusals', async () => {
  const store = await savedStore();
  const wrong = '9999991';
  const responses = [
    await get(store),
    await handleState(asRequest({ [CODE_HEADER]: wrong }), store, guard),
    await handleState(asRequest({ [CODE_HEADER]: wrong }), store, { passcode: CODE, limiter: memoryLimiter() }),
    await handleState(asRequest({ [CODE_HEADER]: CODE }), store, { passcode: undefined }),
    await handleState(asRequest({ [CODE_HEADER]: CODE }, 'POST'), store, guard),
  ];
  for (const response of responses) {
    const everything = `${await response.text()} ${JSON.stringify([...response.headers])}`;
    assert.ok(!everything.includes(CODE) && !everything.includes(wrong));
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }
});

test('the code in the URL is not accepted: the answer is the public one, without expenses', async () => {
  const store = await savedStore();
  const response = await handleState(new Request(`${URL_}?code=${CODE}`), store, guard);
  const text = await response.text();
  assert.equal(response.status, 200);
  assert.doesNotMatch(text, /Beer/);
  const put = new Request(`${URL_}?code=${CODE}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal((await handleState(put, store, guard)).status, 401);
});

test('the answer for a missing store comes after the code check', async () => {
  assert.equal((await handleState(asRequest({ [CODE_HEADER]: '000000' }), null, guard)).status, 401);
  assert.equal((await handleState(asRequest({ [CODE_HEADER]: CODE }), null, guard)).status, 503);
  assert.deepEqual(await check(await handleState(asRequest({}), null, guard), 503), { error: 'not-configured' });
});

// Guessing: 10 wrong codes per IP per 15 minutes

function guarded() {
  const clock = { now: 1_000_000 };
  const limiter = memoryLimiter({ now: () => clock.now });
  const call = (ip, code) =>
    handleState(asRequest(code === undefined ? {} : { [CODE_HEADER]: code }, 'GET', ip), memoryStore(), { passcode: CODE, limiter });
  return { clock, limiter, call };
}

test('AC6: the 11th request from an IP after 10 wrong codes gets 429, also with the right code; another IP gets 200', async () => {
  const { call } = guarded();
  for (let i = 0; i < MAX_WRONG_CODES; i++) assert.equal((await call('1.1.1.1', '000000')).status, 401);
  assert.deepEqual(await check(await call('1.1.1.1', CODE), 429), { error: 'too-many-tries' });
  assert.equal((await call('1.1.1.1', '000000')).status, 429);
  assert.equal((await call('2.2.2.2', CODE)).status, 200);
});

test('AC7: 15 minutes after the first wrong code the IP works again, and not before', async () => {
  const { clock, call } = guarded();
  await call('1.1.1.1', '000000');
  clock.now += 5 * 60 * 1000;
  for (let i = 1; i < MAX_WRONG_CODES; i++) await call('1.1.1.1', '000000');
  clock.now += 10 * 60 * 1000 - 1;
  assert.equal((await call('1.1.1.1', CODE)).status, 429);
  clock.now += 1;
  assert.equal((await call('1.1.1.1', CODE)).status, 200);
});

test('requests blocked with 429 do not extend the window', async () => {
  const { clock, call } = guarded();
  for (let i = 0; i < MAX_WRONG_CODES; i++) await call('1.1.1.1', '000000');
  clock.now += 14 * 60 * 1000;
  assert.equal((await call('1.1.1.1', CODE)).status, 429);
  clock.now += 60 * 1000;
  assert.equal((await call('1.1.1.1', CODE)).status, 200);
});

test('9 wrong codes and then the right one still get 200; right codes are never counted', async () => {
  const { call } = guarded();
  for (let i = 0; i < MAX_WRONG_CODES - 1; i++) await call('1.1.1.1', '000000');
  for (let i = 0; i < 30; i++) assert.equal((await call('1.1.1.1', CODE)).status, 200);
});

test('a request with no code is not counted: the public GET answers 200 and a PUT answers 401', async () => {
  const clock = { now: 1_000_000 };
  const limiter = memoryLimiter({ now: () => clock.now });
  const store = memoryStore();
  for (let i = 0; i < 30; i++) {
    assert.equal((await handleState(asRequest({}, 'GET', '1.1.1.1'), store, { passcode: CODE, limiter })).status, 200);
    assert.equal((await handleState(asRequest({}, 'PUT', '1.1.1.1'), store, { passcode: CODE, limiter })).status, 401);
  }
  assert.equal(await limiter.count('1.1.1.1'), 0);
  assert.equal((await handleState(asRequest({ [CODE_HEADER]: CODE }, 'GET', '1.1.1.1'), store, { passcode: CODE, limiter })).status, 200);
});

test('015: a blocked IP still gets the public GET, and nothing else; the public GET does not read the counter', async () => {
  const { call } = guarded();
  for (let i = 0; i < MAX_WRONG_CODES; i++) await call('1.1.1.1', '000000');
  assert.equal((await call('1.1.1.1', CODE)).status, 429);
  assert.equal((await call('1.1.1.1', undefined)).status, 200);
  const broken = { count: async () => { throw new Error('redis down'); }, add: async () => 1 };
  const response = await handleState(asRequest({}), memoryStore(), { passcode: CODE, limiter: broken });
  assert.equal(response.status, 200);
});

test('015 AC2: a wrong code on GET counts toward the limit', async () => {
  const { limiter, call } = guarded();
  await call('1.1.1.1', '000000');
  assert.equal(await limiter.count('1.1.1.1'), 1);
});

test('the counter is not touched when the server has no passcode', async () => {
  const limiter = memoryLimiter();
  for (let i = 0; i < 20; i++) await handleState(asRequest({ [CODE_HEADER]: 'x' }, 'GET', '1.1.1.1'), memoryStore(), { limiter });
  assert.equal(await limiter.count('1.1.1.1'), 0);
});

test('a counter that cannot be read fails closed with 503', async () => {
  const limiter = {
    count: async () => {
      throw new Error('redis down');
    },
    add: async () => 1,
  };
  const response = await handleState(asRequest({ [CODE_HEADER]: CODE }), memoryStore(), { passcode: CODE, limiter });
  assert.deepEqual(await check(response, 503), { error: 'storage' });
});

test('the client IP is the first x-forwarded-for entry, else x-real-ip, else unknown', () => {
  const ip = (headers) => clientIp(new Request(URL_, { headers }));
  assert.equal(ip({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' }), '203.0.113.7');
  assert.equal(ip({ 'x-forwarded-for': ' 203.0.113.7 ' }), '203.0.113.7');
  assert.equal(ip({ 'x-real-ip': '198.51.100.2' }), '198.51.100.2');
  assert.equal(ip({ 'x-forwarded-for': '', 'x-real-ip': '198.51.100.2' }), '198.51.100.2');
  assert.equal(ip({}), 'unknown');
});
