// Pure state functions and input validation. No DOM, no storage.
// Every change function returns a new state and never mutates its input.

export const STATE_VERSION = 2;
export const MAX_NAME_LENGTH = 24;

export function createEmptyState() {
  return { version: STATE_VERSION, participants: [], activities: [], entries: [], expenses: [] };
}

export function defaultMakeId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// Trims and capitalises the first letter. The rest is kept as typed.
export function normalizeName(raw) {
  const name = String(raw ?? '').trim();
  return name.charAt(0).toLocaleUpperCase() + name.slice(1);
}

function addNamed(state, key, rawName, makeId) {
  const name = normalizeName(rawName);
  if (name === '') return { ok: false, error: 'empty' };
  if (name.length > MAX_NAME_LENGTH) return { ok: false, error: 'too-long' };
  const lower = name.toLocaleLowerCase();
  if (state[key].some((item) => item.name.toLocaleLowerCase() === lower)) {
    return { ok: false, error: 'duplicate' };
  }
  const item = { id: makeId(), name };
  return { ok: true, state: { ...state, [key]: [...state[key], item] }, item };
}

export function addParticipant(state, rawName, makeId = defaultMakeId) {
  return addNamed(state, 'participants', rawName, makeId);
}

export function addActivity(state, rawName, makeId = defaultMakeId) {
  return addNamed(state, 'activities', rawName, makeId);
}

// Whole numbers 0 or more, digits only. Returns a number or null.
export function parsePoints(raw) {
  const text = String(raw ?? '').trim();
  if (!/^\d+$/.test(text)) return null;
  const value = Number(text);
  return Number.isSafeInteger(value) ? value : null;
}

export function canRecordPoints(state) {
  return state.participants.length > 0 && state.activities.length > 0;
}

export function addEntry(
  state,
  { participantId, activityId, rawPoints },
  makeId = defaultMakeId,
  now = Date.now,
) {
  if (!state.participants.some((p) => p.id === participantId)) {
    return { ok: false, error: 'no-participant' };
  }
  if (!state.activities.some((a) => a.id === activityId)) {
    return { ok: false, error: 'no-activity' };
  }
  const points = parsePoints(rawPoints);
  if (points === null) return { ok: false, error: 'invalid-points' };
  const entry = { id: makeId(), participantId, activityId, points, createdAt: now() };
  return {
    ok: true,
    state: { ...state, entries: [...state.entries, entry] },
    entry,
    undo: { type: 'add', entryId: entry.id },
  };
}

export function updateEntry(state, entryId, rawPoints) {
  const old = state.entries.find((e) => e.id === entryId);
  if (!old) return { ok: false, error: 'no-entry' };
  const points = parsePoints(rawPoints);
  if (points === null) return { ok: false, error: 'invalid-points' };
  const entry = { ...old, points };
  return {
    ok: true,
    state: { ...state, entries: state.entries.map((e) => (e.id === entryId ? entry : e)) },
    entry,
    undo: { type: 'edit', entryId, points: old.points },
  };
}

export function deleteEntry(state, entryId) {
  const index = state.entries.findIndex((e) => e.id === entryId);
  if (index === -1) return { ok: false, error: 'no-entry' };
  const entry = state.entries[index];
  return {
    ok: true,
    state: { ...state, entries: state.entries.filter((e) => e.id !== entryId) },
    entry,
    undo: { type: 'delete', entry, index },
  };
}

// Puts back items that were removed, each at its old index. `removed` is [{ item, index }] in
// ascending index order, so every insert lands where it was. Items that are already there are skipped.
function reinsert(list, removed) {
  const next = [...list];
  for (const { item, index } of removed) {
    if (next.some((x) => x.id === item.id)) continue;
    next.splice(Math.min(index, next.length), 0, item);
  }
  return next;
}

const removedFrom = (list, isGone) =>
  list.flatMap((item, index) => (isGone(item) ? [{ item, index }] : []));

// Deletes a player, every score of the player and every expense the player paid or shares (the whole
// expense, not a re-split). Never blocked. One `undo` value brings all of it back with the same ids and order.
export function deleteParticipant(state, participantId) {
  const index = state.participants.findIndex((p) => p.id === participantId);
  if (index === -1) return { ok: false, error: 'no-participant' };
  const participant = state.participants[index];
  const entries = removedFrom(state.entries, (e) => e.participantId === participantId);
  const expenses = removedFrom(
    state.expenses,
    (e) => e.payerId === participantId || e.sharerIds.includes(participantId),
  );
  const gone = (removed) => new Set(removed.map((r) => r.item.id));
  const goneEntries = gone(entries);
  const goneExpenses = gone(expenses);
  return {
    ok: true,
    state: {
      ...state,
      participants: state.participants.filter((p) => p.id !== participantId),
      entries: state.entries.filter((e) => !goneEntries.has(e.id)),
      expenses: state.expenses.filter((e) => !goneExpenses.has(e.id)),
    },
    participant,
    entryCount: entries.length,
    expenseCount: expenses.length,
    undo: { type: 'delete-participant', participant: { item: participant, index }, entries, expenses },
  };
}

// Deletes a game and every score recorded in it. Expenses have no link to games and are not touched.
// One `undo` value brings the game and its scores back with the same ids and order.
export function deleteActivity(state, activityId) {
  const index = state.activities.findIndex((a) => a.id === activityId);
  if (index === -1) return { ok: false, error: 'no-activity' };
  const activity = state.activities[index];
  const entries = removedFrom(state.entries, (e) => e.activityId === activityId);
  const goneEntries = new Set(entries.map((r) => r.item.id));
  return {
    ok: true,
    state: {
      ...state,
      activities: state.activities.filter((a) => a.id !== activityId),
      entries: state.entries.filter((e) => !goneEntries.has(e.id)),
    },
    activity,
    entryCount: entries.length,
    undo: { type: 'delete-activity', activity: { item: activity, index }, entries },
  };
}

// Reverses one add, edit or delete using the `undo` value that it returned.
export function applyUndo(state, undo) {
  switch (undo?.type) {
    case 'delete-participant':
      return {
        ...state,
        participants: reinsert(state.participants, [undo.participant]),
        entries: reinsert(state.entries, undo.entries),
        expenses: reinsert(state.expenses, undo.expenses),
      };
    case 'delete-activity':
      return {
        ...state,
        activities: reinsert(state.activities, [undo.activity]),
        entries: reinsert(state.entries, undo.entries),
      };
    case 'add':
      return { ...state, entries: state.entries.filter((e) => e.id !== undo.entryId) };
    case 'edit':
      return {
        ...state,
        entries: state.entries.map((e) => (e.id === undo.entryId ? { ...e, points: undo.points } : e)),
      };
    case 'delete': {
      if (state.entries.some((e) => e.id === undo.entry.id)) return state;
      const entries = [...state.entries];
      entries.splice(Math.min(undo.index, entries.length), 0, undo.entry);
      return { ...state, entries };
    }
    default:
      return state;
  }
}

// Clears all scores and expenses. With keepLists the players and games stay; without it everything goes.
export function newNight(state, { keepLists }) {
  if (keepLists) return { ...state, entries: [], expenses: [] };
  return createEmptyState();
}
