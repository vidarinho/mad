// Runs the real Lua script against Upstash. Skipped unless KV_REST_API_URL and KV_REST_API_TOKEN are set.
// Uses the keys mad:test:state and mad:test:fail:* and deletes them at the end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redisLimiter, redisStore, TTL_SECONDS, WINDOW_SECONDS } from '../lib/redis-store.js';

const url = process.env.KV_REST_API_URL;
const token = process.env.KV_REST_API_TOKEN;
const KEY = 'mad:test:state';

async function raw(...args) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify(args),
  });
  return (await response.json()).result;
}

test('real Redis: compare and set, history cap and 60 day expiry', { skip: !(url && token) }, async (t) => {
  t.after(() => raw('DEL', KEY, `${KEY}:history`));
  await raw('DEL', KEY, `${KEY}:history`);
  const store = redisStore({ url, token, key: KEY });

  assert.deepEqual(await store.read(), { rev: 0, stateText: null });
  assert.deepEqual(await store.write(1, 'x'), { ok: false, rev: 0, stateText: null });
  assert.deepEqual(await store.write(0, 's1'), { ok: true, rev: 1 });
  assert.deepEqual(await store.write(0, 'other'), { ok: false, rev: 1, stateText: 's1' });
  assert.deepEqual(await store.write(1, 's2'), { ok: true, rev: 2 });
  assert.deepEqual(await store.read(), { rev: 2, stateText: 's2' });
  assert.deepEqual(await raw('LRANGE', `${KEY}:history`, 0, -1), ['s1']);

  for (const key of [KEY, `${KEY}:history`]) {
    const ttl = await raw('TTL', key);
    assert.ok(ttl > TTL_SECONDS - 60 && ttl <= TTL_SECONDS, `${key} ttl ${ttl}`);
  }

  for (let rev = 2; rev < 60; rev++) await store.write(rev, `s${rev + 1}`);
  assert.equal(await raw('LLEN', `${KEY}:history`), 50);
});

test('real Redis: the wrong-code counter counts per IP and expires in 15 minutes', { skip: !(url && token) }, async (t) => {
  const limiter = redisLimiter({ url, token, prefix: 'mad:test:fail' });
  const ip = 'live-test-ip';
  t.after(async () => {
    for (const key of await raw('KEYS', 'mad:test:fail:*')) await raw('DEL', key);
  });
  assert.equal(await limiter.count(ip), 0);
  assert.equal(await limiter.add(ip), 1);
  assert.equal(await limiter.add(ip), 2);
  assert.equal(await limiter.count(ip), 2);
  assert.equal(await limiter.count('another-ip'), 0);
  const [key] = await raw('KEYS', 'mad:test:fail:*');
  const ttl = await raw('TTL', key);
  assert.ok(ttl > WINDOW_SECONDS - 60 && ttl <= WINDOW_SECONDS, `ttl ${ttl}`);
});
