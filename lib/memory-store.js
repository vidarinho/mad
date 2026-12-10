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
