import { addActivity, addEntry, addParticipant, createEmptyState } from '../app/model.js';

export function counter(prefix = 'id') {
  let n = 0;
  return () => `${prefix}${++n}`;
}

// Builds a state from names and [participant, activity, points] triples.
export function build(participants, activities, scores = []) {
  const makeId = counter('x');
  let state = createEmptyState();
  for (const name of participants) state = addParticipant(state, name, () => `p-${name}`).state;
  for (const name of activities) state = addActivity(state, name, () => `a-${name}`).state;
  let t = 1000;
  for (const [who, game, points] of scores) {
    const result = addEntry(
      state,
      { participantId: `p-${who}`, activityId: `a-${game}`, rawPoints: String(points) },
      makeId,
      () => t++,
    );
    state = result.state;
  }
  return state;
}
