// Pure ranking rules (spec 012). No DOM, no storage. Used by the app and by the server (through storage.js).
//
// A saved ranking is { activityId, players: [{ participantId, place }], didNotPlay: [participantId] }.
// `players` is in order, best first. Places are standard competition ranking (1, 1, 3, 4).
// Points are never stored: every phone derives them from the places with `scorePlayers`.

export const MIN_RANKED = 2;
export const BONUS = { 1: 2, 2: 1 };

export const pointsForPlace = (place, count) => count - place + 1;
export const bonusForPlace = (place) => BONUS[place] ?? 0;

// Places from rows [{ participantId, tied }]. `tied` means "same place as the row above". The first row never ties.
export function placesFromRows(rows) {
  const players = [];
  rows.forEach((row, index) => {
    const tied = index > 0 && row.tied === true;
    players.push({ participantId: row.participantId, place: tied ? players[index - 1].place : index + 1 });
  });
  return players;
}

// True when the places follow standard competition ranking: 1 first, then each row is either
// the same place as the row above or its own position (1, 1, 3, 4, 5; never 1, 2, 2, 3 or 1, 3).
export function hasValidPlaces(players) {
  return players.every((p, i) => {
    if (!Number.isSafeInteger(p.place)) return false;
    if (i === 0) return p.place === 1;
    return p.place === players[i - 1].place || p.place === i + 1;
  });
}

// The points rule. Everyone at a place gets that place's points and bonus.
// Returns [{ participantId, place, points, bonus, total, shared }] in the same order.
export function scorePlayers(players) {
  const count = players.length;
  return players.map(({ participantId, place }) => {
    const points = pointsForPlace(place, count);
    const bonus = bonusForPlace(place);
    return {
      participantId,
      place,
      points,
      bonus,
      total: points + bonus,
      shared: players.filter((p) => p.place === place).length > 1,
    };
  });
}

// The ranking without one player: the others keep their order and ties, places close up.
// Returns null when fewer than MIN_RANKED players are left, and the same ranking when the player is not in it.
export function withoutPlayer(ranking, participantId) {
  const didNotPlay = ranking.didNotPlay.filter((id) => id !== participantId);
  if (!ranking.players.some((p) => p.participantId === participantId)) {
    return didNotPlay.length === ranking.didNotPlay.length ? ranking : { ...ranking, didNotPlay };
  }
  const rows = [];
  let previous = null;
  for (const p of ranking.players) {
    if (p.participantId === participantId) continue;
    rows.push({ participantId: p.participantId, tied: previous !== null && p.place === previous });
    previous = p.place;
  }
  if (rows.length < MIN_RANKED) return null;
  return { ...ranking, players: placesFromRows(rows), didNotPlay };
}

// ---- The draft on the ranking screen. { rows: [{ participantId, tied }], out: [participantId] } ----
// rows are the players who played, in order; out are the players who did not play.

const byNameThen = (names) => (a, b) =>
  names.get(a).localeCompare(names.get(b), undefined, { sensitivity: 'base' });

const sortedIds = (participants) =>
  participants
    .map((p) => p.id)
    .sort(byNameThen(new Map(participants.map((p) => [p.id, p.name]))));

// New ranking: everyone ticked, ordered by name. Saved ranking: its ticks, order and shared places.
// A player who is in neither list (added after the ranking was saved) starts ticked, at the bottom.
export function createDraft(participants, ranking) {
  const known = new Set(participants.map((p) => p.id));
  if (!ranking) return { rows: sortedIds(participants).map((participantId) => ({ participantId, tied: false })), out: [] };
  const rows = [];
  let previous = null;
  for (const p of ranking.players) {
    if (!known.has(p.participantId)) continue;
    rows.push({ participantId: p.participantId, tied: previous !== null && p.place === previous });
    previous = p.place;
  }
  const skipped = new Set(ranking.didNotPlay);
  const placed = new Set(ranking.players.map((p) => p.participantId));
  const fresh = participants.filter((p) => !placed.has(p.id) && !skipped.has(p.id));
  for (const id of sortedIds(fresh)) rows.push({ participantId: id, tied: false });
  const out = sortedIds(participants.filter((p) => skipped.has(p.id) && !placed.has(p.id)));
  return { rows: fixFirst(rows), out };
}

const fixFirst = (rows) => (rows.length > 0 && rows[0].tied ? [{ ...rows[0], tied: false }, ...rows.slice(1)] : rows);

export const draftPlayers = (draft) => placesFromRows(draft.rows);
export const canSaveDraft = (draft) => draft.rows.length >= MIN_RANKED;

// What `saveRanking` takes.
export function draftToRanking(draft, activityId) {
  return { activityId, players: draftPlayers(draft), didNotPlay: [...draft.out] };
}

export function setPlayed(draft, participantId, played, participants) {
  const inRows = draft.rows.some((r) => r.participantId === participantId);
  if (played === inRows) return draft;
  if (played) {
    return { rows: [...draft.rows, { participantId, tied: false }], out: draft.out.filter((id) => id !== participantId) };
  }
  const out = sortedIds(participants.filter((p) => p.id === participantId || draft.out.includes(p.id)));
  return { rows: fixFirst(draft.rows.filter((r) => r.participantId !== participantId)), out };
}

// Moves a row to a new index. The moved row never shares a place after a move; the row that now
// follows it keeps its own choice (design 012). Out of range or no move gives the same draft.
export function moveRowTo(draft, participantId, toIndex) {
  const from = draft.rows.findIndex((r) => r.participantId === participantId);
  if (from === -1 || toIndex < 0 || toIndex >= draft.rows.length || toIndex === from) return draft;
  const rows = [...draft.rows];
  const [row] = rows.splice(from, 1);
  rows.splice(toIndex, 0, { ...row, tied: false });
  return { ...draft, rows: fixFirst(rows) };
}

export const moveRow = (draft, participantId, delta) => {
  const from = draft.rows.findIndex((r) => r.participantId === participantId);
  return from === -1 ? draft : moveRowTo(draft, participantId, from + delta);
};

// "Same place as the row above". The first row cannot share.
export function setTied(draft, participantId, tied) {
  const index = draft.rows.findIndex((r) => r.participantId === participantId);
  if (index < 1 || draft.rows[index].tied === tied) return draft;
  return { ...draft, rows: draft.rows.map((r, i) => (i === index ? { ...r, tied } : r)) };
}

// After the shared data changed: players deleted elsewhere leave the draft, players added elsewhere
// wait under "Did not play". Order, ties and ticks of the others stay.
export function reconcileDraft(draft, participants) {
  const known = new Set(participants.map((p) => p.id));
  const kept = new Set([...draft.rows.map((r) => r.participantId), ...draft.out]);
  const added = participants.filter((p) => !kept.has(p.id));
  const out = sortedIds(participants.filter((p) => added.includes(p) || (known.has(p.id) && draft.out.includes(p.id))));
  return { rows: fixFirst(draft.rows.filter((r) => known.has(r.participantId))), out };
}
