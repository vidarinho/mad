// Pure top list and total calculations. A player's total is the sum of the points of every ranked game.

import { scorePlayers } from './ranking.js';

const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });

export function computeLeaderboard(state) {
  const totals = new Map(state.participants.map((p) => [p.id, 0]));
  for (const ranking of state.rankings) {
    for (const row of scorePlayers(ranking.players)) {
      if (totals.has(row.participantId)) totals.set(row.participantId, totals.get(row.participantId) + row.total);
    }
  }
  const rows = state.participants
    .map((p) => ({ participantId: p.id, name: p.name, total: totals.get(p.id) }))
    .sort((a, b) => b.total - a.total || byName(a, b));
  // Standard competition ranking: 1 + the number of players with a strictly higher total.
  return rows.map((row) => ({
    ...row,
    rank: 1 + rows.filter((other) => other.total > row.total).length,
  }));
}

export function participantTotal(state, participantId) {
  return computeLeaderboard(state).find((r) => r.participantId === participantId)?.total ?? 0;
}

export const rankingForActivity = (state, activityId) =>
  state.rankings.find((r) => r.activityId === activityId) ?? null;

// The result of one game for the game view, or null when the game is not ranked.
// rows: players by place with their points; didNotPlay: every current player who is not in the ranking, by name.
export function gameResult(state, activityId) {
  const ranking = rankingForActivity(state, activityId);
  if (!ranking) return null;
  const names = new Map(state.participants.map((p) => [p.id, p.name]));
  const rows = scorePlayers(ranking.players)
    .filter((row) => names.has(row.participantId))
    .map((row) => ({ ...row, name: names.get(row.participantId) }));
  const placed = new Set(ranking.players.map((p) => p.participantId));
  const didNotPlay = state.participants.filter((p) => !placed.has(p.id)).sort(byName).map((p) => p.name);
  return { rows, didNotPlay };
}
