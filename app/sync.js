// Shared storage client (decisions 005 and 006). No DOM: fetch and storage are passed in so tests can use fakes.
// The whole state is loaded and saved with a revision number. A save is refused when someone else
// saved first, and the newest shared data replaces the local data. Every request carries the group
// code in a header; when the server refuses it, the phone is locked (see `lock` below).

import { createEmptyState } from './model.js';
import { clearCode, loadCode, loadSyncMeta, parseState, saveCode, saveSyncMeta } from './storage.js';

const TIMEOUT_MS = 8000;
const CODE_HEADER = 'x-mad-code';

const isEmpty = (s) => s.participants.length + s.activities.length + s.rankings.length + s.expenses.length === 0;

async function request(fetchFn, url, init) {
  try {
    return await fetchFn(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    return null;
  }
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

const hasRev = (body) => body !== null && typeof body === 'object' && Number.isSafeInteger(body.rev) && body.rev >= 0;

function toState(raw) {
  try {
    return (raw === null || raw === undefined ? null : parseState(JSON.stringify(raw))) ?? createEmptyState();
  } catch {
    return createEmptyState();
  }
}

// The answers that mean "no data for you". Only 404/405 may switch the app to local-only, never these.
// 'locked': no code, or the code is wrong. 'too-many': 10 wrong codes from this network. 'not-set-up': no code on the server.
async function refusalOf(response) {
  if (response.status === 401) return { kind: 'locked' };
  if (response.status === 429) return { kind: 'too-many' };
  if (response.status === 503 && (await readJson(response))?.error === 'not-set-up') return { kind: 'not-set-up' };
  return null;
}

const codeHeaders = (code) => (code ? { [CODE_HEADER]: code } : {});

// 'missing': there is no such API here (static host), so the app runs local-only.
// 'offline': network error, timeout or a server error. Also 'locked', 'too-many' and 'not-set-up' (see above).
export async function getShared(fetchFn, url, code = null) {
  const response = await request(fetchFn, url, { method: 'GET', headers: codeHeaders(code) });
  if (response === null) return { kind: 'offline' };
  const refusal = await refusalOf(response);
  if (refusal) return refusal;
  if (response.status >= 500) return { kind: 'offline' };
  const body = response.ok ? await readJson(response) : null;
  if (!hasRev(body)) return { kind: 'missing' };
  return { kind: 'ok', rev: body.rev, state: toState(body.state) };
}

export async function putShared(fetchFn, url, baseRev, state, code = null) {
  const response = await request(fetchFn, url, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', ...codeHeaders(code) },
    body: JSON.stringify({ baseRev, state }),
  });
  if (response === null) return { kind: 'failed' };
  const refusal = await refusalOf(response);
  if (refusal) return refusal;
  if (response.status === 404 || response.status === 405) return { kind: 'missing' };
  const body = await readJson(response);
  if (response.status === 200 && hasRev(body)) return { kind: 'saved', rev: body.rev };
  if (response.status === 409 && hasRev(body)) return { kind: 'conflict', rev: body.rev, state: toState(body.state) };
  return { kind: 'failed' };
}

// onChange({ state?, status, notice?, lock? }). status: 'local' | 'synced' | 'unsaved' | 'offline' | 'locked'.
// state is present only when the shown data must be replaced. notice 'conflict' means a change was refused.
// status 'locked' comes with lock: 'needed' (no code yet), 'changed' (the stored code was refused), 'not-set-up'
// (no code on the server) or 'too-many' (this network is blocked). While locked, the app shows no shared data.
// The stored code is deleted when it is refused. The cached data and the sync record stay, so a change that was
// not saved is saved after the new code (or refused as a conflict if someone else saved first).
export function createSync({ fetchFn, storage, url = 'api/state', getState, onChange }) {
  let meta = loadSyncMeta(storage); // null: never synced
  let code = loadCode(storage); // null: no accepted code on this phone
  let lock = null; // null | 'needed' | 'changed' | 'not-set-up' | 'too-many'
  let mode = 'unknown'; // 'unknown' | 'shared' | 'local'
  let running = null;
  let wantSave = false;
  let wantLoad = false;

  const setMeta = (next) => {
    meta = next;
    saveSyncMeta(storage, meta);
  };
  const emit = onChange;

  function goLocal() {
    mode = 'local';
    lock = null;
    wantSave = false;
    wantLoad = false;
    emit({ status: 'local' });
  }

  // Nothing more is sent until the user has typed a code (or, for 'not-set-up', until Retry). Returns true.
  function lockOut(reason) {
    lock = reason;
    wantSave = false;
    wantLoad = false;
    emit({ status: 'locked', lock });
    return true;
  }

  // The server said no: locks and returns true. A refused stored code is deleted; 'locked' with no stored
  // code is the first-time screen. Returns false for any other reply.
  function refused(result) {
    if (result.kind === 'not-set-up') return lockOut('not-set-up');
    if (result.kind === 'too-many' && code === null) return lockOut('too-many');
    if (result.kind !== 'locked') return false;
    if (code !== null) {
      code = null;
      clearCode(storage);
      return lockOut('changed');
    }
    return lockOut(lock === 'changed' ? 'changed' : 'needed');
  }

  function replace(remote, rev, notice) {
    mode = 'shared';
    wantSave = false;
    const change = { state: remote, status: 'synced' };
    if (notice) change.notice = notice;
    emit(change);
    setMeta({ rev, dirty: false });
  }

  // Sends the newest state. silent: this is the first upload, so a refusal is not a lost user change.
  async function put(silent = false) {
    setMeta({ rev: meta?.rev ?? 0, dirty: true });
    const baseRev = meta.rev;
    const result = await putShared(fetchFn, url, baseRev, getState(), code);
    if (result.kind === 'locked' || result.kind === 'not-set-up') {
      refused(result);
    } else if (result.kind === 'saved') {
      mode = 'shared';
      if (wantSave) {
        setMeta({ rev: result.rev, dirty: true });
        return;
      }
      setMeta({ rev: result.rev, dirty: false });
      emit({ status: 'synced' });
    } else if (result.kind === 'conflict') {
      if (result.rev === 0 && baseRev !== 0) {
        // The shared data expired and is empty again. This phone has the newest data, so upload it.
        setMeta({ rev: 0, dirty: true });
        wantSave = true;
        return;
      }
      replace(result.state, result.rev, silent ? undefined : 'conflict');
    } else if (result.kind === 'failed' || result.kind === 'too-many') {
      wantSave = false;
      emit({ status: 'unsaved' });
    } else {
      goLocal();
    }
  }

  // What to do with the reply to a load (or to an unlock that the server accepted).
  async function settle(result) {
    if (refused(result)) return;
    if (result.kind === 'missing') return goLocal();
    if (result.kind === 'offline' || result.kind === 'too-many') {
      // Without a code there is nothing to show offline: stay on the code screen, where Unlock tries again.
      return code === null ? lockOut('needed') : emit({ status: 'offline' });
    }
    const resumed = lock !== null;
    lock = null;
    mode = 'shared';
    const { rev, state: remote } = result;
    if (rev === 0) {
      // Nothing is shared (never saved, or expired): upload this phone's data if it has any.
      if (!isEmpty(getState())) return put(true);
      setMeta({ rev: 0, dirty: false });
      return emit({ status: 'synced' });
    }
    // A change that was waiting for the group is saved now; if someone else saved first, this is a conflict.
    if (resumed && meta?.dirty) return put();
    if (meta !== null && rev === meta.rev) {
      return emit({ status: meta.dirty ? 'unsaved' : 'synced' });
    }
    // Never synced, or the shared data changed (a lower rev means it expired and restarted).
    replace(remote, rev, meta?.dirty ? 'conflict' : undefined);
  }

  async function load() {
    const result = await getShared(fetchFn, url, code);
    if (wantSave) return; // a change was made while loading; saving it comes first
    return settle(result);
  }

  async function work() {
    while (wantSave || wantLoad) {
      if (wantSave) {
        wantSave = false;
        await put();
      } else {
        wantLoad = false;
        await load();
      }
    }
  }

  function kick() {
    running ??= work().finally(() => {
      running = null;
    });
    return running;
  }

  function refresh() {
    // A locked phone needs a typed code; 'not-set-up' is the one lock that Retry can clear without one.
    if (mode === 'local' || (lock !== null && lock !== 'not-set-up')) return Promise.resolve();
    wantLoad = true;
    return kick();
  }

  // Checks a typed code with the server and keeps it only if it is accepted. Returns
  // 'ok' | 'wrong' | 'offline' | 'too-many' | 'not-set-up'. The shared data loads as on a first connect.
  async function unlock(typed) {
    await running;
    const candidate = typed.trim();
    // Header values are printable ASCII; anything else cannot be the code.
    if (!/^[\x21-\x7e]+$/.test(candidate)) return 'wrong';
    const result = await getShared(fetchFn, url, candidate);
    if (result.kind === 'locked') return 'wrong';
    if (result.kind === 'too-many') return 'too-many';
    if (result.kind === 'not-set-up') {
      lockOut('not-set-up');
      return 'not-set-up';
    }
    if (result.kind !== 'ok') return 'offline';
    code = candidate;
    saveCode(storage, code);
    await settle(result);
    return 'ok';
  }

  // At most 1 request is in flight. Changes made meanwhile are sent together, as the newest state.
  function save() {
    if (mode === 'local') return Promise.resolve();
    setMeta({ rev: meta?.rev ?? 0, dirty: true });
    if (lock !== null && lock !== 'not-set-up') return Promise.resolve(); // saved after the next unlock
    wantSave = true;
    return kick();
  }

  return {
    get mode() {
      return mode;
    },
    get lock() {
      return lock;
    },
    // true when this phone has a code to send. false: the first reply decides between code screen and local-only.
    get hasCode() {
      return code !== null;
    },
    start: refresh,
    refresh,
    unlock,
    save,
    retry: save,
  };
}
