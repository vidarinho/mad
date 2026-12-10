// In-memory store with the same interface and semantics as redis-store.js.
// Used by `npm start` and the tests. Data is lost when the process ends.

export function memoryStore() {
  let rev = 0;
  let stateText = null;
  return {
    async read() {
      return { rev, stateText };
    },
    async write(baseRev, text) {
      if (baseRev !== rev) return { ok: false, rev, stateText };
      rev += 1;
      stateText = text;
      return { ok: true, rev };
    },
  };
}

// In-memory wrong-code counter with the same interface and window as redisLimiter. now() is injectable for tests.
export function memoryLimiter({ now = Date.now, windowMs = 15 * 60 * 1000 } = {}) {
  const entries = new Map(); // ip -> { count, resetAt }
  const live = (ip) => {
    const entry = entries.get(ip);
    if (entry && entry.resetAt <= now()) entries.delete(ip);
    return entries.get(ip);
  };
  return {
    async count(ip) {
      return live(ip)?.count ?? 0;
    },
    async add(ip) {
      const entry = live(ip) ?? { count: 0, resetAt: now() + windowMs };
      entry.count += 1;
      entries.set(ip, entry);
      return entry.count;
    },
  };
}
