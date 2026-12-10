import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redisStore, SCRIPT, TTL_SECONDS } from '../lib/redis-store.js';

const URL_ = 'https://example.upstash.io';
const TOKEN = 'tok-123';
const KEY = 'mad:test:state';

// Fake fetch: records each call and answers with the next reply ({ status, body } or an Error).
function fake(...replies) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init, command: JSON.parse(init.body) });
    const reply = replies.shift();
    if (reply instanceof Error) throw reply;
    return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200 });
  };
  return { calls, store: redisStore({ url: URL_, token: TOKEN, key: KEY, fetch }) };
}
const ok = (result) => ({ body: { result } });

test('the TTL is 60 days in seconds', () => {
  assert.equal(TTL_SECONDS, 5184000);
});

test('read sends HMGET with the key and a bearer token', async () => {
  const { calls, store } = fake(ok([null, null]));
  await store.read();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, URL_);
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers.authorization, `Bearer ${TOKEN}`);
  assert.deepEqual(calls[0].command, ['HMGET', KEY, 'rev', 'state']);
  assert.ok(calls[0].init.signal instanceof AbortSignal);
});

test('read maps an empty key to rev 0 and a stored value to its rev and text', async () => {
  assert.deepEqual(await fake(ok([null, null])).store.read(), { rev: 0, stateText: null });
  assert.deepEqual(await fake(ok(['3', '{"a":1}'])).store.read(), { rev: 3, stateText: '{"a":1}' });
});

test('write sends EVAL with 2 keys, the base rev, the state and the 60 day TTL', async () => {
  const { calls, store } = fake(ok([1, 4]));
  await store.write(3, '{"a":1}');
  assert.equal(calls[0].init.headers.authorization, `Bearer ${TOKEN}`);
  assert.deepEqual(calls[0].command, ['EVAL', SCRIPT, '2', KEY, `${KEY}:history`, '3', '{"a":1}', '5184000']);
});

test('the script sets the expiry on both keys from the TTL argument', () => {
  assert.match(SCRIPT, /redis\.call\('EXPIRE', KEYS\[1\], ARGV\[3\]\)/);
  assert.match(SCRIPT, /redis\.call\('EXPIRE', KEYS\[2\], ARGV\[3\]\)/);
  // A refused save must not extend the expiry: both EXPIRE calls come after the conflict return.
  assert.ok(SCRIPT.indexOf("'EXPIRE'") > SCRIPT.indexOf('return {0, rev'));
});

test('write maps the script result to ok, a conflict with state, and a conflict on an empty key', async () => {
  assert.deepEqual(await fake(ok([1, 4])).store.write(3, 's'), { ok: true, rev: 4 });
  assert.deepEqual(await fake(ok([0, 4, '{"b":2}'])).store.write(3, 's'), { ok: false, rev: 4, stateText: '{"b":2}' });
  assert.deepEqual(await fake(ok([0, 0])).store.write(1, 's'), { ok: false, rev: 0, stateText: null });
});

test('an error reply, a non-200 status, a bad body and a rejected fetch all throw', async () => {
  const replies = [
    { body: { error: 'ERR something' } },
    { status: 401, body: { error: 'Unauthorized' } },
    { status: 500, body: {} },
    { body: null },
    { body: {} },
    new Error('network down'),
  ];
  for (const reply of replies) {
    await assert.rejects(fake(reply).store.read());
    await assert.rejects(fake(reply).store.write(0, 's'));
  }
});
