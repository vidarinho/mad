// Load and save the whole state as one versioned JSON value (decision 002).
// The storage object is passed in so tests can use a fake.

import { MAX_AMOUNT_CENTS } from './expenses.js';
import { createEmptyState, STATE_VERSION } from './model.js';
import { hasValidPlaces, MIN_RANKED } from './ranking.js';

export const STORAGE_KEY = 'mad-score-tracker';
export const SYNC_KEY = 'mad-score-tracker-sync';
export const CODE_KEY = 'mad-score-tracker-code';

const isText = (v) => typeof v === 'string' && v !== '';
const isNamed = (v) => v !== null && typeof v === 'object' && isText(v.id) && typeof v.name === 'string';
const isUnique = (list) => new Set(list).size === list.length;

const isPlaced = (v) => v !== null && typeof v === 'object' && isText(v.participantId);

// Places must follow standard competition ranking, so every phone derives the same points (decision 007).
const isRanking = (v) =>
  v !== null &&
  typeof v === 'object' &&
  isText(v.activityId) &&
  Array.isArray(v.players) &&
  v.players.length >= MIN_RANKED &&
  v.players.every(isPlaced) &&
  isUnique(v.players.map((p) => p.participantId)) &&
  hasValidPlaces(v.players) &&
  Array.isArray(v.didNotPlay) &&
  v.didNotPlay.every(isText) &&
  isUnique(v.didNotPlay) &&
  !v.didNotPlay.some((id) => v.players.some((p) => p.participantId === id));

const isExpense = (v) =>
  v !== null &&
  typeof v === 'object' &&
  isText(v.id) &&
  isText(v.payerId) &&
  Number.isSafeInteger(v.amountCents) &&
  v.amountCents > 0 &&
  v.amountCents <= MAX_AMOUNT_CENTS &&
  typeof v.what === 'string' &&
  Array.isArray(v.sharerIds) &&
  v.sharerIds.length > 0 &&
  v.sharerIds.every(isText) &&
  Number.isFinite(v.createdAt);

// Versions 1 and 2 are migrated to the current version: players, games and expenses are kept, and the
// hand-entered scores are dropped (owner, 2026-12-11; decision 007). Version 1 also gets no expenses (decision 003).
export function parseState(text) {
  const data = JSON.parse(text);
  if (data === null || typeof data !== 'object') return null;
  const { version, participants, activities } = data;
  if (version !== STATE_VERSION && version !== 2 && version !== 1) return null;
  const expenses = version === 1 ? [] : data.expenses;
  const rankings = version === STATE_VERSION ? data.rankings : [];
  if (!Array.isArray(participants) || !participants.every(isNamed)) return null;
  if (!Array.isArray(activities) || !activities.every(isNamed)) return null;
  if (!Array.isArray(rankings) || !rankings.every(isRanking) || !isUnique(rankings.map((r) => r.activityId))) return null;
  if (!Array.isArray(expenses) || !expenses.every(isExpense)) return null;
  return { version: STATE_VERSION, participants, activities, rankings, expenses };
}

// Never throws. Anything missing, broken or from another version gives an empty state.
export function loadState(storage) {
  try {
    const text = storage.getItem(STORAGE_KEY);
    if (text === null || text === undefined) return createEmptyState();
    return parseState(text) ?? createEmptyState();
  } catch {
    return createEmptyState();
  }
}

// Returns false when the state could not be saved (blocked or full storage).
export function saveState(storage, state) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

// Sync record (decision 005): the shared revision this phone last saw, and whether the local state
// has a change the server has not accepted. Never throws. null means "never synced".
export function loadSyncMeta(storage) {
  try {
    const text = storage.getItem(SYNC_KEY);
    if (text === null || text === undefined) return null;
    const meta = JSON.parse(text);
    if (meta === null || typeof meta !== 'object') return null;
    if (!Number.isSafeInteger(meta.rev) || meta.rev < 0 || typeof meta.dirty !== 'boolean') return null;
    return { rev: meta.rev, dirty: meta.dirty };
  } catch {
    return null;
  }
}

// Returns false when the record could not be saved.
export function saveSyncMeta(storage, meta) {
  try {
    storage.setItem(SYNC_KEY, JSON.stringify({ rev: meta.rev, dirty: meta.dirty }));
    return true;
  } catch {
    return false;
  }
}

// The group code this phone was given and the server accepted (decision 006). Never throws.
// Stored as plain text: it only keeps the phone unlocked, and it is not a secret from its owner.
export function loadCode(storage) {
  try {
    const text = storage.getItem(CODE_KEY);
    return typeof text === 'string' && text !== '' ? text : null;
  } catch {
    return null;
  }
}

// Returns false when the code could not be saved (blocked or full storage).
export function saveCode(storage, code) {
  try {
    storage.setItem(CODE_KEY, code);
    return true;
  } catch {
    return false;
  }
}

// Forgets the sync record (after the phone left admin: its data is a public copy and has nothing to save).
export function clearSyncMeta(storage) {
  try {
    storage.removeItem(SYNC_KEY);
  } catch {
    // Nothing to remove, or storage is blocked.
  }
}

export function clearCode(storage) {
  try {
    storage.removeItem(CODE_KEY);
  } catch {
    // Nothing to remove, or storage is blocked.
  }
}
