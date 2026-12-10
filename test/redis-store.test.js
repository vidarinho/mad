import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COUNT_SCRIPT, redisLimiter, redisStore, SCRIPT, TTL_SECONDS, WINDOW_SECONDS } from '../lib/redis-store.js';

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

// Wrong-code counter (decision 006)

function fakeLimiter(...replies) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init, command: JSON.parse(init.body) });
    const reply = replies.shift();
    if (reply instanceof Error) throw reply;
    return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200 });
  };
  return { calls, limiter: redisLimiter({ url: URL_, token: TOKEN, prefix: 'mad:test:fail', fetch }) };
}

test('the counter window is 15 minutes', () => {
  assert.equal(WINDOW_SECONDS, 900);
});

test('count reads the counter of an IP with GET and maps a missing key to 0', async () => {
  const { calls, limiter } = fakeLimiter(ok(null), ok('7'));
  assert.equal(await limiter.count('203.0.113.7'), 0);
  assert.equal(await limiter.count('203.0.113.7'), 7);
  assert.equal(calls[0].init.headers.authorization, `Bearer ${TOKEN}`);
  assert.equal(calls[0].command[0], 'GET');
  assert.match(calls[0].command[1], /^mad:test:fail:[0-9a-f]{32}$/);
});

test('add runs the INCR and EXPIRE script with a 900 second window and returns the count', async () => {
  const { calls, limiter } = fakeLimiter(ok(1));
  assert.equal(await limiter.add('203.0.113.7'), 1);
  const [name, script, keys, key, window] = calls[0].command;
  assert.deepEqual([name, script, keys, window], ['EVAL', COUNT_SCRIPT, '1', '900']);
  assert.match(key, /^mad:test:fail:[0-9a-f]{32}$/);
  assert.match(COUNT_SCRIPT, /INCR/);
  assert.match(COUNT_SCRIPT, /EXPIRE/);
});

test('the key is per IP and does not contain the address', async () => {
  const { calls, limiter } = fakeLimiter(ok(null), ok(null), ok(null));
  await limiter.count('203.0.113.7');
  await limiter.count('203.0.113.7');
  await limiter.count('203.0.113.8');
  assert.equal(calls[0].command[1], calls[1].command[1]);
  assert.notEqual(calls[0].command[1], calls[2].command[1]);
  assert.ok(!calls[0].command[1].includes('203.0.113.7'));
});

test('the counter throws on a transport or Redis error', async () => {
  await assert.rejects(fakeLimiter(new TypeError('fetch failed')).limiter.count('a'));
  await assert.rejects(fakeLimiter({ status: 500, body: {} }).limiter.add('a'));
  await assert.rejects(fakeLimiter({ body: { error: 'ERR' } }).limiter.add('a'));
});
