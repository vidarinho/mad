// Pure state functions and input validation. No DOM, no storage.
// Every change function returns a new state and never mutates its input.

import { hasValidPlaces, MIN_RANKED, withoutPlayer } from './ranking.js';

export const STATE_VERSION = 3;
export const MAX_NAME_LENGTH = 24;

export function createEmptyState() {
  return { version: STATE_VERSION, participants: [], activities: [], rankings: [], expenses: [] };
}

// The part of the state that every phone may see without the group code (spec 015): no expenses.
export const toPublicState = (state) => ({ ...state, expenses: [] });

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

// Renames a game (014). The same rules as an add; the game itself may change only its letter case.
// The id stays, so its ranking stays. A name that does not change gives unchanged: true and no new state.
export function renameActivity(state, activityId, rawName) {
  const index = state.activities.findIndex((a) => a.id === activityId);
  if (index === -1) return { ok: false, error: 'missing' };
  const old = state.activities[index];
  const name = normalizeName(rawName);
  if (name === '') return { ok: false, error: 'empty' };
  if (name.length > MAX_NAME_LENGTH) return { ok: false, error: 'too-long' };
  const lower = name.toLocaleLowerCase();
  if (state.activities.some((a) => a.id !== activityId && a.name.toLocaleLowerCase() === lower)) {
    return { ok: false, error: 'duplicate' };
  }
  if (name === old.name) return { ok: true, unchanged: true, state };
  const activities = state.activities.with(index, { ...old, name });
  return { ok: true, state: { ...state, activities }, oldName: old.name, undo: { type: 'rename-activity', activityId, name: old.name } };
}

export function canRecordPoints(state) {
  return state.participants.length > 0 && state.activities.length > 0;
}

const rankingOf = (state, activityId) => state.rankings.find((r) => r.activityId === activityId) ?? null;

// Saves the ranking of one game and replaces the old one (one ranking per game). `draft` is
// { players: [{ participantId, place }], didNotPlay: [participantId] }, see ranking.js.
export function saveRanking(state, activityId, { players, didNotPlay = [] }) {
  if (!state.activities.some((a) => a.id === activityId)) return { ok: false, error: 'no-activity' };
  if (players.length < MIN_RANKED) return { ok: false, error: 'too-few' };
  const ids = players.map((p) => p.participantId);
  if (new Set(ids).size !== ids.length || !ids.every((id) => state.participants.some((p) => p.id === id))) {
    return { ok: false, error: 'no-participant' };
  }
  if (!hasValidPlaces(players)) return { ok: false, error: 'invalid-places' };
  const ranking = {
    activityId,
    players: players.map(({ participantId, place }) => ({ participantId, place })),
    didNotPlay: didNotPlay.filter((id) => !ids.includes(id) && state.participants.some((p) => p.id === id)),
  };
  const before = rankingOf(state, activityId);
  const index = state.rankings.findIndex((r) => r.activityId === activityId);
  return {
    ok: true,
    state: {
      ...state,
      rankings: before
        ? state.rankings.map((r) => (r === before ? ranking : r))
        : [...state.rankings, ranking],
    },
    ranking,
    undo: { type: 'rankings', changes: [{ activityId, before, index }] },
  };
}

// Clears the ranking of one game. The game stays.
export function removeRanking(state, activityId) {
  const index = state.rankings.findIndex((r) => r.activityId === activityId);
  if (index === -1) return { ok: false, error: 'no-ranking' };
  const before = state.rankings[index];
  return {
    ok: true,
    state: { ...state, rankings: state.rankings.filter((r) => r !== before) },
    undo: { type: 'rankings', changes: [{ activityId, before, index }] },
  };
}

// Puts rankings back as they were. `changes` is [{ activityId, before, index }]: before null means there was none.
function restoreRankings(rankings, changes) {
  const touched = new Set(changes.map((c) => c.activityId));
  const next = rankings.filter((r) => !touched.has(r.activityId));
  const back = changes.filter((c) => c.before).sort((a, b) => a.index - b.index);
  for (const { before, index } of back) next.splice(Math.min(index, next.length), 0, before);
  return next;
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

// Deletes a player and every expense the player paid or shares (the whole expense, not a re-split).
// Every ranking is worked out again without the player (places close up, N shrinks); a ranking with
// fewer than 2 players left is removed. Never blocked. One `undo` value brings back the player, the
// expenses and the earlier rankings exactly.
export function deleteParticipant(state, participantId) {
  const index = state.participants.findIndex((p) => p.id === participantId);
  if (index === -1) return { ok: false, error: 'no-participant' };
  const participant = state.participants[index];
  const expenses = removedFrom(
    state.expenses,
    (e) => e.payerId === participantId || e.sharerIds.includes(participantId),
  );
  const goneExpenses = new Set(expenses.map((r) => r.item.id));
  const changes = [];
  const rankings = state.rankings.flatMap((ranking, at) => {
    const next = withoutPlayer(ranking, participantId);
    if (next === ranking) return [ranking];
    changes.push({ activityId: ranking.activityId, before: ranking, index: at });
    return next ? [next] : [];
  });
  return {
    ok: true,
    state: {
      ...state,
      participants: state.participants.filter((p) => p.id !== participantId),
      rankings,
      expenses: state.expenses.filter((e) => !goneExpenses.has(e.id)),
    },
    participant,
    // Rankings the player took part in (a ranking that only listed them as "did not play" is not counted).
    rankingCount: changes.filter((c) => c.before.players.some((p) => p.participantId === participantId)).length,
    expenseCount: expenses.length,
    undo: { type: 'delete-participant', participant: { item: participant, index }, changes, expenses },
  };
}

// Deletes a game and its ranking. Expenses have no link to games and are not touched.
// One `undo` value brings the game and its ranking back with the same ids and order.
export function deleteActivity(state, activityId) {
  const index = state.activities.findIndex((a) => a.id === activityId);
  if (index === -1) return { ok: false, error: 'no-activity' };
  const activity = state.activities[index];
  const at = state.rankings.findIndex((r) => r.activityId === activityId);
  const changes = at === -1 ? [] : [{ activityId, before: state.rankings[at], index: at }];
  return {
    ok: true,
    state: {
      ...state,
      activities: state.activities.filter((a) => a.id !== activityId),
      rankings: state.rankings.filter((r) => r.activityId !== activityId),
    },
    activity,
    ranked: at !== -1,
    undo: { type: 'delete-activity', activity: { item: activity, index }, changes },
  };
}

// Reverses one ranking save or removal, or one delete, using the `undo` value that it returned.
export function applyUndo(state, undo) {
  switch (undo?.type) {
    case 'rankings':
      return { ...state, rankings: restoreRankings(state.rankings, undo.changes) };
    case 'delete-participant':
      return {
        ...state,
        participants: reinsert(state.participants, [undo.participant]),
        rankings: restoreRankings(state.rankings, undo.changes),
        expenses: reinsert(state.expenses, undo.expenses),
      };
    case 'delete-activity':
      return {
        ...state,
        activities: reinsert(state.activities, [undo.activity]),
        rankings: restoreRankings(state.rankings, undo.changes),
      };
    case 'rename-activity':
      return {
        ...state,
        activities: state.activities.map((a) => (a.id === undo.activityId ? { ...a, name: undo.name } : a)),
      };
    default:
      return state;
  }
}

// Clears all rankings and expenses. With keepLists the players and games stay; without it everything goes.
export function newNight(state, { keepLists }) {
  if (keepLists) return { ...state, rankings: [], expenses: [] };
  return createEmptyState();
}
