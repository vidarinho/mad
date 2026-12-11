import { addActivity, addParticipant, createEmptyState, saveRanking } from '../app/model.js';
import { placesFromRows } from '../app/ranking.js';

export function counter(prefix = 'id') {
  let n = 0;
  return () => `${prefix}${++n}`;
}

// Builds a state from names and rankings: [game, [names in order], [names that share the place above]].
export function build(participants, activities, rankings = []) {
  let state = createEmptyState();
  for (const name of participants) state = addParticipant(state, name, () => `p-${name}`).state;
  for (const name of activities) state = addActivity(state, name, () => `a-${name}`).state;
  for (const [game, order, tied = []] of rankings) {
    const players = placesFromRows(order.map((name) => ({ participantId: `p-${name}`, tied: tied.includes(name) })));
    const played = new Set(order);
    const result = saveRanking(state, `a-${game}`, {
      players,
      didNotPlay: participants.filter((n) => !played.has(n)).map((n) => `p-${n}`),
    });
    if (!result.ok) throw new Error(`build: ${result.error}`);
    state = result.state;
  }
  return state;
}
