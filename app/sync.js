// Shared storage client (decisions 005 and 006). No DOM: fetch and storage are passed in so tests can use fakes.
// The whole state is loaded and saved with a revision number. A save is refused when someone else
// saved first, and the newest shared data replaces the local data. A phone with no group code is read-only
// (spec 015): it loads the public part of the data (no expenses) and never sends a save. A phone with the
// code is admin: its requests carry the code in a header, and when the server refuses it the phone goes
// back to read-only (see `leaveAdmin` below).

import { createEmptyState, toPublicState } from './model.js';
import { clearCode, clearSyncMeta, loadCode, loadSyncMeta, parseState, saveCode, saveSyncMeta } from './storage.js';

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

// The answers that mean "not with this code". Only 404/405 may switch the app to local-only, never these.
// 'locked': the code is wrong. 'too-many': 10 wrong codes from this network. 'not-set-up': no code on the server.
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

// onChange({ state?, status, notice? }). status: 'local' | 'synced' | 'unsaved' | 'offline'.
// state is present only when the shown data must be replaced. notice 'conflict' means a change was refused;
// notice 'code-changed' means the stored code was refused and the phone is read-only now.
// Whether the phone is admin is `hasCode`. The stored code is deleted when it is refused, and so are the
// sync record and the expenses on the phone: changes that were not saved are lost.
export function createSync({ fetchFn, storage, url = 'api/state', getState, onChange }) {
  let meta = loadSyncMeta(storage); // null: never synced
  let code = loadCode(storage); // null: no accepted code on this phone, so it is read-only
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
    wantSave = false;
    wantLoad = false;
    emit({ status: 'local' });
  }

  // The phone goes back to read-only: the code, the sync record and the expenses are deleted, and the public
  // data loads next. What was not saved is lost; it must never be sent as a public copy later.
  function leaveAdmin(notice) {
    code = null;
    clearCode(storage);
    meta = null;
    clearSyncMeta(storage);
    wantSave = false;
    wantLoad = true;
    const change = { state: toPublicState(getState()), status: 'synced' };
    if (notice) change.notice = notice;
    emit(change);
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
  // A read-only phone has no code and sends nothing, so a public copy can never reach the server.
  async function put(silent = false) {
    if (code === null) return;
    setMeta({ rev: meta?.rev ?? 0, dirty: true });
    const baseRev = meta.rev;
    const result = await putShared(fetchFn, url, baseRev, getState(), code);
    if (result.kind === 'locked') {
      leaveAdmin('code-changed');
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
    } else if (result.kind === 'failed' || result.kind === 'too-many' || result.kind === 'not-set-up') {
      wantSave = false;
      emit({ status: 'unsaved' });
    } else {
      goLocal();
    }
  }

  // What to do with the reply to a load (or to an unlock that the server accepted).
  // fresh: the phone has just been given the code. Its data is a public copy, so the shared data replaces it
  // and nothing is uploaded, also when the shared data is empty.
  async function settle(result, fresh = false) {
    if (code !== null && result.kind === 'locked') return leaveAdmin('code-changed');
    if (result.kind === 'missing') return goLocal();
    if (result.kind !== 'ok') return emit({ status: 'offline' });
    mode = 'shared';
    const { rev, state: remote } = result;
    if (code === null) {
      // Read-only: show the public data. A copy with expenses in it (from before) is replaced too.
      if (meta !== null && rev === meta.rev && getState().expenses.length === 0) return emit({ status: 'synced' });
      return replace(toPublicState(remote), rev);
    }
    if (fresh) return replace(remote, rev);
    if (rev === 0) {
      // Nothing is shared (never saved, or expired): upload this phone's data if it has any.
      if (!isEmpty(getState())) return put(true);
      setMeta({ rev: 0, dirty: false });
      return emit({ status: 'synced' });
    }
    if (meta !== null && rev === meta.rev) {
      return emit({ status: meta.dirty ? 'unsaved' : 'synced' });
    }
    // Never synced, or the shared data changed (a lower rev means it expired and restarted).
    replace(remote, rev, meta?.dirty ? 'conflict' : undefined);
  }

  async function load() {
    const used = code;
    const result = await getShared(fetchFn, url, used);
    if (wantSave) return; // a change was made while loading; saving it comes first
    if (used !== code) return; // the access changed meanwhile (unlock or lock): this reply is for the old one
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
    if (mode === 'local') return Promise.resolve();
    wantLoad = true;
    return kick();
  }

  // Checks a typed code with the server and keeps it only if it is accepted. Returns
  // 'ok' | 'wrong' | 'offline' | 'too-many' | 'not-set-up'. The shared data replaces the public data on the phone.
  async function unlock(typed) {
    await running;
    const candidate = typed.trim();
    // Header values are printable ASCII; anything else cannot be the code.
    if (!/^[\x21-\x7e]+$/.test(candidate)) return 'wrong';
    const result = await getShared(fetchFn, url, candidate);
    if (result.kind === 'locked') return 'wrong';
    if (result.kind === 'too-many') return 'too-many';
    if (result.kind === 'not-set-up') return 'not-set-up';
    if (result.kind !== 'ok') return 'offline';
    code = candidate;
    await settle(result, true);
    saveCode(storage, code); // after the full data is in place, so a stored code never meets a public copy
    return 'ok';
  }

  // Back to read-only on purpose ("Lock admin"). Waits for a request in flight, then loads the public data.
  async function lockAdmin() {
    await running;
    if (code === null) return;
    leaveAdmin();
    await kick();
  }

  // At most 1 request is in flight. Changes made meanwhile are sent together, as the newest state.
  function save() {
    if (mode === 'local' || code === null) return Promise.resolve(); // a read-only phone never saves
    setMeta({ rev: meta?.rev ?? 0, dirty: true });
    wantSave = true;
    return kick();
  }

  return {
    get mode() {
      return mode;
    },
    // true: this phone has the code (admin). false: it is read-only, unless the first reply says local-only.
    get hasCode() {
      return code !== null;
    },
    start: refresh,
    refresh,
    unlock,
    lockAdmin,
    save,
    retry: save,
  };
}
