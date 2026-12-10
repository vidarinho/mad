// Shared storage client (decision 005). No DOM: fetch and storage are passed in so tests can use fakes.
// The whole state is loaded and saved with a revision number. A save is refused when someone else
// saved first, and the newest shared data replaces the local data.

import { createEmptyState } from './model.js';
import { loadSyncMeta, parseState, saveSyncMeta } from './storage.js';

const TIMEOUT_MS = 8000;

const isEmpty = (s) => s.participants.length + s.activities.length + s.entries.length + s.expenses.length === 0;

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

// 'missing': there is no such API here (static host), so the app runs local-only.
// 'offline': network error, timeout or a server error.
export async function getShared(fetchFn, url) {
  const response = await request(fetchFn, url, { method: 'GET' });
  if (response === null || response.status >= 500) return { kind: 'offline' };
  const body = response.ok ? await readJson(response) : null;
  if (!hasRev(body)) return { kind: 'missing' };
  return { kind: 'ok', rev: body.rev, state: toState(body.state) };
}

export async function putShared(fetchFn, url, baseRev, state) {
  const response = await request(fetchFn, url, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ baseRev, state }),
  });
  if (response === null) return { kind: 'failed' };
  if (response.status === 404 || response.status === 405) return { kind: 'missing' };
  const body = await readJson(response);
  if (response.status === 200 && hasRev(body)) return { kind: 'saved', rev: body.rev };
  if (response.status === 409 && hasRev(body)) return { kind: 'conflict', rev: body.rev, state: toState(body.state) };
  return { kind: 'failed' };
}

// onChange({ state?, status, notice? }). status: 'local' | 'synced' | 'unsaved' | 'offline'.
// state is present only when the shown data must be replaced. notice 'conflict' means a change was refused.
export function createSync({ fetchFn, storage, url = 'api/state', getState, onChange }) {
  let meta = loadSyncMeta(storage); // null: never synced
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
    const result = await putShared(fetchFn, url, baseRev, getState());
    if (result.kind === 'saved') {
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
    } else if (result.kind === 'failed') {
      wantSave = false;
      emit({ status: 'unsaved' });
    } else {
      goLocal();
    }
  }

  async function load() {
    const result = await getShared(fetchFn, url);
    if (wantSave) return; // a change was made while loading; saving it comes first
    if (result.kind === 'missing') return goLocal();
    if (result.kind === 'offline') return emit({ status: 'offline' });
    mode = 'shared';
    const { rev, state: remote } = result;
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

  // At most 1 request is in flight. Changes made meanwhile are sent together, as the newest state.
  function save() {
    if (mode === 'local') return Promise.resolve();
    setMeta({ rev: meta?.rev ?? 0, dirty: true });
    wantSave = true;
    return kick();
  }

  return {
    get mode() {
      return mode;
    },
    start: refresh,
    refresh,
    save,
    retry: save,
  };
}
