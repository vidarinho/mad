// Store and wrong-code counter on Upstash Redis through its REST API, with plain fetch (decisions 004 and 006).
// All calls throw on transport or Redis errors; handleState turns that into a 503.

import { createHash } from 'node:crypto';

export const TTL_SECONDS = 60 * 24 * 60 * 60; // shared data expires 60 days after the last save
const TIMEOUT_MS = 5000;

// Compare and set in one step. On a save it keeps the previous state in a list of the last 50,
// and moves the expiry of both keys to ARGV[3] seconds from now.
// A missing hash field is `false` in Lua, which ends the returned table, so a conflict on an
// empty key comes back as {0, 0} with no third element.
export const SCRIPT = `
local rev = tonumber(redis.call('HGET', KEYS[1], 'rev') or '0')
if rev ~= tonumber(ARGV[1]) then
  return {0, rev, redis.call('HGET', KEYS[1], 'state')}
end
local prev = redis.call('HGET', KEYS[1], 'state')
if prev then
  redis.call('LPUSH', KEYS[2], prev)
  redis.call('LTRIM', KEYS[2], 0, 49)
end
redis.call('HSET', KEYS[1], 'rev', rev + 1, 'state', ARGV[2])
redis.call('EXPIRE', KEYS[1], ARGV[3])
redis.call('EXPIRE', KEYS[2], ARGV[3])
return {1, rev + 1}
`;

async function runCommand({ url, token, fetch }, args) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status !== 200) throw new Error(`redis http ${response.status}`);
  const data = await response.json();
  if (data === null || typeof data !== 'object' || 'error' in data || !('result' in data)) {
    throw new Error('redis error');
  }
  return data.result;
}

export function redisStore({ url, token, key, fetch = globalThis.fetch }) {
  const historyKey = `${key}:history`;
  const command = (args) => runCommand({ url, token, fetch }, args);

  return {
    async read() {
      const [rev, stateText] = await command(['HMGET', key, 'rev', 'state']);
      return { rev: Number(rev ?? 0), stateText: stateText ?? null };
    },
    async write(baseRev, stateText) {
      const [saved, rev, current] = await command([
        'EVAL', SCRIPT, '2', key, historyKey, String(baseRev), stateText, String(TTL_SECONDS),
      ]);
      if (saved === 1) return { ok: true, rev };
      return { ok: false, rev, stateText: current ?? null };
    },
  };
}

export const WINDOW_SECONDS = 15 * 60;

// Counts the first wrong code of an IP address and starts the window with it. The TTL check
// also repairs a counter that lost its expiry, so an IP can never stay blocked for good.
export const COUNT_SCRIPT = `
local n = redis.call('INCR', KEYS[1])
if n == 1 or redis.call('TTL', KEYS[1]) < 0 then
  redis.call('EXPIRE', KEYS[1], ARGV[1])
end
return n
`;

// Wrong codes per client address. The key holds a hash of the address, not the address itself.
export function redisLimiter({ url, token, prefix, fetch = globalThis.fetch }) {
  const command = (args) => runCommand({ url, token, fetch }, args);
  const keyFor = (ip) => `${prefix}:${createHash('sha256').update(ip).digest('hex').slice(0, 32)}`;
  return {
    async count(ip) {
      return Number((await command(['GET', keyFor(ip)])) ?? 0);
    },
    async add(ip) {
      return Number(await command(['EVAL', COUNT_SCRIPT, '1', keyFor(ip), String(WINDOW_SECONDS)]));
    },
  };
}
