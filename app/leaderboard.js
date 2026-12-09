// Pure top list and total calculations.

export function computeLeaderboard(state) {
  const totals = new Map(state.participants.map((p) => [p.id, 0]));
  for (const entry of state.entries) {
    if (totals.has(entry.participantId)) {
      totals.set(entry.participantId, totals.get(entry.participantId) + entry.points);
    }
  }
  const rows = state.participants
    .map((p) => ({ participantId: p.id, name: p.name, total: totals.get(p.id) }))
    .sort(
      (a, b) =>
        b.total - a.total || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
    );
  // Standard competition ranking: 1 + the number of players with a strictly higher total.
  return rows.map((row) => ({
    ...row,
    rank: 1 + rows.filter((other) => other.total > row.total).length,
  }));
}

export function participantTotal(state, participantId) {
  return state.entries
    .filter((e) => e.participantId === participantId)
    .reduce((sum, e) => sum + e.points, 0);
}

export function participantActivityTotal(state, participantId, activityId) {
  return state.entries
    .filter((e) => e.participantId === participantId && e.activityId === activityId)
    .reduce((sum, e) => sum + e.points, 0);
}

export function entriesForActivity(state, activityId) {
  return state.entries.filter((e) => e.activityId === activityId);
}
