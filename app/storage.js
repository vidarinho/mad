// Load and save the whole state as one versioned JSON value (decision 002).
// The storage object is passed in so tests can use a fake.

import { createEmptyState, STATE_VERSION } from './model.js';

export const STORAGE_KEY = 'mad-score-tracker';

const isText = (v) => typeof v === 'string' && v !== '';
const isNamed = (v) => v !== null && typeof v === 'object' && isText(v.id) && typeof v.name === 'string';
const isEntry = (v) =>
  v !== null &&
  typeof v === 'object' &&
  isText(v.id) &&
  isText(v.participantId) &&
  isText(v.activityId) &&
  Number.isSafeInteger(v.points) &&
  v.points >= 0 &&
  Number.isFinite(v.createdAt);

function parseState(text) {
  const data = JSON.parse(text);
  if (data === null || typeof data !== 'object' || data.version !== STATE_VERSION) return null;
  const { participants, activities, entries } = data;
  if (!Array.isArray(participants) || !participants.every(isNamed)) return null;
  if (!Array.isArray(activities) || !activities.every(isNamed)) return null;
  if (!Array.isArray(entries) || !entries.every(isEntry)) return null;
  return { version: STATE_VERSION, participants, activities, entries };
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
