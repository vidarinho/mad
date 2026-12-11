import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addActivity,
  addParticipant,
  applyUndo,
  canRecordPoints,
  createEmptyState,
  deleteActivity,
  deleteParticipant,
  newNight,
  normalizeName,
  renameActivity,
  removeRanking,
  saveRanking,
  MAX_NAME_LENGTH,
} from '../app/model.js';
import { addExpense, computeSettlement, paidTotals } from '../app/expenses.js';
import { computeLeaderboard } from '../app/leaderboard.js';
import { build, counter } from './helpers.js';

test('normalizeName trims both ends', () => {
  assert.equal(normalizeName('  Ola  '), 'Ola');
});

test('normalizeName capitalises the first letter and keeps the rest', () => {
  assert.equal(normalizeName('  ola  '), 'Ola');
  assert.equal(normalizeName('ole petter'), 'Ole petter');
  assert.equal(normalizeName('æsa'), 'Æsa');
  assert.equal(normalizeName('mcDonald'), 'McDonald');
  assert.equal(normalizeName('3-cushion'), '3-cushion');
});

test('a game name is saved with a capital first letter', () => {
  const r = addActivity(createEmptyState(), 'darts', () => 'g1');
  assert.equal(r.item.name, 'Darts');
});

test('addParticipant adds a trimmed name', () => {
  const r = addParticipant(createEmptyState(), '  Ola ', counter());
  assert.equal(r.ok, true);
  assert.deepEqual(r.state.participants, [{ id: 'id1', name: 'Ola' }]);
});

test('addParticipant rejects empty and spaces-only names', () => {
  const state = createEmptyState();
  assert.deepEqual(addParticipant(state, ''), { ok: false, error: 'empty' });
  assert.deepEqual(addParticipant(state, '   '), { ok: false, error: 'empty' });
  assert.deepEqual(addParticipant(state, undefined), { ok: false, error: 'empty' });
});

test('addParticipant rejects duplicates ignoring case and outer spaces', () => {
  const state = addParticipant(createEmptyState(), 'Ola').state;
  assert.deepEqual(addParticipant(state, 'ola'), { ok: false, error: 'duplicate' });
  assert.deepEqual(addParticipant(state, ' Ola '), { ok: false, error: 'duplicate' });
  assert.equal(state.participants.length, 1);
});

test('addParticipant rejects names longer than the limit', () => {
  const state = createEmptyState();
  assert.equal(addParticipant(state, 'a'.repeat(MAX_NAME_LENGTH)).ok, true);
  assert.deepEqual(addParticipant(state, 'a'.repeat(MAX_NAME_LENGTH + 1)), {
    ok: false,
    error: 'too-long',
  });
});

test('addActivity follows the same rules', () => {
  const state = addActivity(createEmptyState(), 'Darts').state;
  assert.deepEqual(state.activities.map((a) => a.name), ['Darts']);
  assert.deepEqual(addActivity(state, ''), { ok: false, error: 'empty' });
  assert.deepEqual(addActivity(state, '   '), { ok: false, error: 'empty' });
  assert.deepEqual(addActivity(state, 'darts'), { ok: false, error: 'duplicate' });
});

test('a player and a game may share a name', () => {
  const state = addParticipant(createEmptyState(), 'Pool').state;
  assert.equal(addActivity(state, 'Pool').ok, true);
});

test('canRecordPoints needs a player and a game', () => {
  assert.equal(canRecordPoints(createEmptyState()), false);
  assert.equal(canRecordPoints(build(['Ola'], [])), false);
  assert.equal(canRecordPoints(build([], ['Darts'])), false);
  assert.equal(canRecordPoints(build(['Ola'], ['Darts'])), true);
});

// Ranking (012)

const ranks = (state, game) => state.rankings.find((r) => r.activityId === `a-${game}`);
const places = (state, game) => ranks(state, game).players.map((p) => [p.participantId.slice(2), p.place]);
const totals = (state) => computeLeaderboard(state).map((x) => [x.name, x.total, x.rank]);
const NAMES = ['Ola', 'Per', 'Kari', 'Nils', 'Jon'];

test('saveRanking stores the places and replaces an old ranking in the same slot', () => {
  const before = build(NAMES, ['Darts', 'Pool'], [['Darts', ['Ola', 'Per']], ['Pool', ['Per', 'Ola']]]);
  const snapshot = JSON.stringify(before);
  const players = [{ participantId: 'p-Jon', place: 1 }, { participantId: 'p-Kari', place: 2 }];
  const r = saveRanking(before, 'a-Darts', { players, didNotPlay: ['p-Ola', 'p-Per', 'p-Nils', 'p-Jon'] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.state.rankings.map((x) => x.activityId), ['a-Darts', 'a-Pool']);
  assert.deepEqual(places(r.state, 'Darts'), [['Jon', 1], ['Kari', 2]]);
  assert.deepEqual(ranks(r.state, 'Darts').didNotPlay, ['p-Ola', 'p-Per', 'p-Nils'], 'players who played are not listed as did not play');
  assert.equal(JSON.stringify(before), snapshot, 'input state is not mutated');
});

test('saveRanking refuses a game or player that does not exist, fewer than 2 players, doubles and wrong places', () => {
  const state = build(NAMES, ['Darts']);
  const ok = [{ participantId: 'p-Ola', place: 1 }, { participantId: 'p-Per', place: 2 }];
  assert.deepEqual(saveRanking(state, 'nope', { players: ok }), { ok: false, error: 'no-activity' });
  assert.deepEqual(saveRanking(state, 'a-Darts', { players: ok.slice(0, 1) }), { ok: false, error: 'too-few' });
  assert.deepEqual(saveRanking(state, 'a-Darts', { players: [] }), { ok: false, error: 'too-few' });
  assert.deepEqual(saveRanking(state, 'a-Darts', { players: [ok[0], { participantId: 'x', place: 2 }] }), { ok: false, error: 'no-participant' });
  assert.deepEqual(saveRanking(state, 'a-Darts', { players: [ok[0], { ...ok[0], place: 2 }] }), { ok: false, error: 'no-participant' });
  for (const second of [3, 0, 1.5]) {
    assert.deepEqual(saveRanking(state, 'a-Darts', { players: [ok[0], { ...ok[1], place: second }] }), { ok: false, error: 'invalid-places' }, String(second));
  }
  assert.deepEqual(saveRanking(state, 'a-Darts', { players: [{ ...ok[0], place: 2 }, { ...ok[1], place: 2 }] }), { ok: false, error: 'invalid-places' });
  assert.equal(state.rankings.length, 0);
});

test('undo of a first save removes the ranking; undo of a replace brings the old ranking back exactly', () => {
  const start = build(NAMES, ['Darts', 'Pool'], [['Darts', NAMES], ['Pool', ['Per', 'Ola']]]);
  const players = [{ participantId: 'p-Jon', place: 1 }, { participantId: 'p-Ola', place: 2 }];
  const replaced = saveRanking(start, 'a-Darts', { players });
  assert.deepEqual(applyUndo(replaced.state, replaced.undo), start);
  const fresh = build(NAMES, ['Darts', 'Pool'], [['Pool', ['Per', 'Ola']]]);
  const first = saveRanking(fresh, 'a-Darts', { players });
  assert.deepEqual(applyUndo(first.state, first.undo), fresh);
  assert.deepEqual(applyUndo(applyUndo(first.state, first.undo), first.undo), fresh, 'undo twice changes nothing more');
});

test('removeRanking clears one game, keeps the game, and Undo brings the ranking back', () => {
  const state = build(NAMES, ['Darts', 'Pool'], [['Darts', NAMES], ['Pool', ['Per', 'Ola']]]);
  const r = removeRanking(state, 'a-Darts');
  assert.deepEqual(r.state.rankings.map((x) => x.activityId), ['a-Pool']);
  assert.equal(r.state.activities.length, 2);
  assert.deepEqual(applyUndo(r.state, r.undo), state);
  assert.deepEqual(removeRanking(state, 'a-Cards'), { ok: false, error: 'no-ranking' });
});

test('AC18: ranking a game again replaces the points, it does not add them', () => {
  let state = build(NAMES, ['Darts'], [['Darts', NAMES]]);
  assert.deepEqual(totals(state).map((r) => r[1]), [7, 5, 3, 2, 1]);
  const reversed = [...NAMES].reverse().map((n, i) => ({ participantId: `p-${n}`, place: i + 1 }));
  state = saveRanking(state, 'a-Darts', { players: reversed }).state;
  assert.deepEqual(totals(state).map((r) => [r[0], r[1]]), [['Jon', 7], ['Nils', 5], ['Kari', 3], ['Per', 2], ['Ola', 1]]);
});

test('newNight with keepLists clears rankings only', () => {
  const state = build(['Ola', 'Per'], ['Darts'], [['Darts', ['Ola', 'Per']]]);
  const next = newNight(state, { keepLists: true });
  assert.deepEqual(next.rankings, []);
  assert.deepEqual(next.participants, state.participants);
  assert.deepEqual(next.activities, state.activities);
  assert.equal(state.rankings.length, 1);
});

test('newNight without keepLists clears everything', () => {
  const state = build(['Ola', 'Per'], ['Darts'], [['Darts', ['Ola', 'Per']]]);
  assert.deepEqual(newNight(state, { keepLists: false }), createEmptyState());
});

test('AC25: newNight clears rankings and expenses in both choices', () => {
  let state = build(['Ola', 'Per'], ['Darts', 'Pool'], [['Darts', ['Ola', 'Per']], ['Pool', ['Per', 'Ola']]]);
  state = addExpense(state, { payerId: 'p-Ola', rawAmount: '300', what: 'Pizza', sharerIds: ['p-Ola', 'p-Per'] }).state;
  assert.equal(state.expenses.length, 1);

  const kept = newNight(state, { keepLists: true });
  assert.deepEqual(kept.expenses, []);
  assert.deepEqual(kept.rankings, []);
  assert.deepEqual(kept.participants, state.participants);
  assert.deepEqual(kept.activities, state.activities);
  assert.deepEqual(totals(kept).map((r) => r[1]), [0, 0]);
  assert.equal(state.expenses.length, 1, 'input state is not mutated');

  assert.deepEqual(newNight(state, { keepLists: false }), createEmptyState());
});

test('the empty state has no expenses and no rankings', () => {
  assert.deepEqual(createEmptyState().expenses, []);
  assert.deepEqual(createEmptyState().rankings, []);
});

// Delete a player (008, with the owner answer of 2026-12-11: every ranking is worked out again)

// Ola, Per, Kari; Kari paid pizza (Ola, Per, Kari share), Ola paid beer (Ola, Per), Per paid taxi (Ola, Per).
function nightWithExpenses() {
  let state = build(['Ola', 'Per', 'Kari'], ['Darts', 'Pool'], [
    ['Darts', ['Ola', 'Kari', 'Per']],
    ['Pool', ['Per', 'Kari', 'Ola']],
  ]);
  const expense = (payer, amount, what, sharers) => {
    const r = addExpense(state, { payerId: `p-${payer}`, rawAmount: amount, what, sharerIds: sharers.map((n) => `p-${n}`) }, () => `e-${what}`);
    state = r.state;
  };
  expense('Kari', '300', 'Pizza', ['Ola', 'Per', 'Kari']);
  expense('Ola', '100', 'Beer', ['Ola', 'Per']);
  expense('Per', '60', 'Taxi', ['Ola', 'Per']);
  expense('Per', '90', 'Snacks', ['Per', 'Kari']);
  return state;
}

test('AC30/AC31: deleteParticipant works every ranking out again without the player', () => {
  const five = build(NAMES, ['Darts'], [['Darts', NAMES]]);
  const r = deleteParticipant(five, 'p-Kari');
  assert.equal(r.ok, true);
  assert.deepEqual(places(r.state, 'Darts'), [['Ola', 1], ['Per', 2], ['Nils', 3], ['Jon', 4]]);
  // N is now 4: 4 + 2 bonus, 3 + 1 bonus, 2, 1.
  assert.deepEqual(totals(r.state), [['Ola', 6, 1], ['Per', 4, 2], ['Nils', 2, 3], ['Jon', 1, 4]]);
  assert.equal(r.rankingCount, 1);
  assert.equal(five.participants.length, 5, 'input state is not mutated');
});

test('deleteParticipant keeps ties and closes the places up', () => {
  // Ola 1, Per 1, Kari 3, Nils 4, Jon 5. Without Ola: Per 1, Kari 2, Nils 3, Jon 4.
  const state = build(NAMES, ['Darts'], [['Darts', NAMES, ['Per']]]);
  assert.deepEqual(places(deleteParticipant(state, 'p-Ola').state, 'Darts'), [['Per', 1], ['Kari', 2], ['Nils', 3], ['Jon', 4]]);
  // Without Kari the tie stays: Ola 1, Per 1, Nils 3, Jon 4.
  assert.deepEqual(places(deleteParticipant(state, 'p-Kari').state, 'Darts'), [['Ola', 1], ['Per', 1], ['Nils', 3], ['Jon', 4]]);
  // Tie for 2nd with 3 in it: Ola 1, Per 2, Kari 2, Nils 2, Jon 5. Without Kari: Ola 1, Per 2, Nils 2, Jon 4.
  const tie = build(NAMES, ['Darts'], [['Darts', NAMES, ['Kari', 'Nils']]]);
  assert.deepEqual(places(tie, 'Darts'), [['Ola', 1], ['Per', 2], ['Kari', 2], ['Nils', 2], ['Jon', 5]]);
  assert.deepEqual(places(deleteParticipant(tie, 'p-Kari').state, 'Darts'), [['Ola', 1], ['Per', 2], ['Nils', 2], ['Jon', 4]]);
});

test('deleteParticipant removes a ranking that falls below 2 players, and Undo brings it back exactly', () => {
  const state = build(['Ola', 'Per', 'Kari'], ['Darts', 'Pool'], [['Darts', ['Ola', 'Per']], ['Pool', ['Kari', 'Ola', 'Per']]]);
  const r = deleteParticipant(state, 'p-Ola');
  assert.deepEqual(r.state.rankings.map((x) => x.activityId), ['a-Pool'], 'Darts is not ranked any more');
  assert.deepEqual(places(r.state, 'Pool'), [['Kari', 1], ['Per', 2]]);
  assert.equal(r.rankingCount, 2);
  assert.deepEqual(applyUndo(r.state, r.undo), state);
});

test('AC32: deleting the only other player of a 2 player ranking unranks the game', () => {
  const state = build(['Ola', 'Per'], ['Darts'], [['Darts', ['Ola', 'Per']]]);
  assert.deepEqual(deleteParticipant(state, 'p-Per').state.rankings, []);
});

test('deleteParticipant takes the player out of the did-not-play list and leaves other rankings alone', () => {
  const state = build(['Ola', 'Per', 'Kari'], ['Darts', 'Pool'], [['Darts', ['Ola', 'Per']], ['Pool', ['Ola', 'Per', 'Kari']]]);
  assert.deepEqual(ranks(state, 'Darts').didNotPlay, ['p-Kari']);
  const r = deleteParticipant(state, 'p-Kari');
  assert.deepEqual(ranks(r.state, 'Darts').didNotPlay, []);
  assert.equal(r.rankingCount, 1, 'only the ranking Kari played in is counted');
  assert.equal(ranks(r.state, 'Darts').players, ranks(state, 'Darts').players, 'a ranking without the player is the same data');
  assert.deepEqual(applyUndo(r.state, r.undo), state);
});

test('deleteParticipant removes the whole expense that the player paid or shares, never blocks', () => {
  const r = deleteParticipant(nightWithExpenses(), 'p-Kari');
  // Pizza (paid by Kari) and Snacks (shared by Kari, paid by Per) are gone. Beer and Taxi stay untouched.
  assert.deepEqual(r.state.expenses.map((e) => e.id), ['e-Beer', 'e-Taxi']);
  assert.equal(r.expenseCount, 2);
  assert.deepEqual(r.state.expenses.find((e) => e.id === 'e-Beer').sharerIds, ['p-Ola', 'p-Per']);
});

test('deleteParticipant of a player with no rankings and no expenses changes only the player list', () => {
  const state = build(['Ola', 'Per', 'Kari'], ['Darts'], [['Darts', ['Ola', 'Per']]]);
  // Kari did not play: only the did-not-play list changes.
  const r = deleteParticipant(state, 'p-Kari');
  assert.deepEqual(r.state.participants.map((p) => p.name), ['Ola', 'Per']);
  assert.deepEqual(r.state.expenses, []);
  assert.deepEqual(r.state.rankings[0].players, state.rankings[0].players);
  assert.equal(r.rankingCount, 0);
  assert.equal(r.expenseCount, 0);
});

test('deleteParticipant of an unknown id does nothing', () => {
  const state = nightWithExpenses();
  assert.deepEqual(deleteParticipant(state, 'nope'), { ok: false, error: 'no-participant' });
});

test('undo of deleteParticipant restores the player, rankings and expenses with the same ids and order', () => {
  const state = nightWithExpenses();
  for (const id of ['p-Kari', 'p-Per', 'p-Ola']) {
    const r = deleteParticipant(state, id);
    assert.deepEqual(applyUndo(r.state, r.undo), state, id);
  }
});

test('undo of deleteParticipant twice does not duplicate anything', () => {
  const state = nightWithExpenses();
  const r = deleteParticipant(state, 'p-Kari');
  const once = applyUndo(r.state, r.undo);
  assert.deepEqual(applyUndo(once, r.undo), state);
});

test('undo of deleteParticipant still works after other changes', () => {
  const state = nightWithExpenses();
  const r = deleteParticipant(state, 'p-Kari');
  const later = addParticipant(r.state, 'Lars', () => 'p-Lars').state;
  const restored = applyUndo(later, r.undo);
  assert.deepEqual(restored.participants.map((p) => p.name), ['Ola', 'Per', 'Kari', 'Lars']);
  assert.deepEqual(restored.rankings, state.rankings);
  assert.equal(restored.expenses.length, state.expenses.length);
});

test('settle-up after a delete is worked out from the remaining expenses only', () => {
  const state = nightWithExpenses();
  const after = deleteParticipant(state, 'p-Kari').state;
  // Beer: Ola paid 100 for Ola and Per. Taxi: Per paid 60 for Ola and Per. Per owes Ola 50, Ola owes Per 30.
  assert.deepEqual(computeSettlement(after), [{ from: 'p-Per', to: 'p-Ola', cents: 2000 }]);
  assert.deepEqual(paidTotals(after), [
    { id: 'p-Ola', cents: 10000 },
    { id: 'p-Per', cents: 6000 },
  ]);
  const restored = applyUndo(after, deleteParticipant(state, 'p-Kari').undo);
  assert.deepEqual(computeSettlement(restored), computeSettlement(state));
});

// Ola 1 and Per 2 in Darts, Per 1 and Ola 2 in Pool, Cards not ranked, one expense (expenses have no game).
function darts() {
  let state = build(['Ola', 'Per'], ['Darts', 'Pool', 'Cards'], [
    ['Darts', ['Ola', 'Per']],
    ['Pool', ['Per', 'Ola']],
  ]);
  state = addExpense(state, { payerId: 'p-Ola', rawAmount: '100', what: 'Beer', sharerIds: ['p-Ola', 'p-Per'] }, () => 'e-Beer').state;
  return state;
}

test('deleteActivity removes the game and only the ranking of that game', () => {
  const state = darts();
  const r = deleteActivity(state, 'a-Darts');
  assert.equal(r.ok, true);
  assert.deepEqual(r.state.activities.map((a) => a.name), ['Pool', 'Cards']);
  assert.deepEqual(r.state.rankings.map((x) => x.activityId), ['a-Pool']);
  assert.equal(r.ranked, true);
  assert.equal(r.activity.name, 'Darts');
  assert.equal(state.activities.length, 3, 'input state is not mutated');
});

test('deleteActivity of a game with no ranking changes only the game list', () => {
  const state = darts();
  const r = deleteActivity(state, 'a-Cards');
  assert.deepEqual(r.state, { ...state, activities: state.activities.slice(0, 2) });
  assert.equal(r.ranked, false);
});

test('AC29: deleteActivity recalculates the top list and Undo brings the totals back', () => {
  const state = build(NAMES, ['Darts', 'Pool'], [['Darts', NAMES], ['Pool', NAMES, ['Kari']]]);
  const both = [['Ola', 14, 1], ['Per', 10, 2], ['Kari', 8, 3], ['Nils', 4, 4], ['Jon', 2, 5]];
  assert.deepEqual(totals(state), both);
  const r = deleteActivity(state, 'a-Darts');
  assert.deepEqual(totals(r.state), [['Ola', 7, 1], ['Kari', 5, 2], ['Per', 5, 2], ['Nils', 2, 4], ['Jon', 1, 5]]);
  assert.deepEqual(totals(applyUndo(r.state, r.undo)), both);
});

test('deleteActivity leaves expenses, paid totals and settle-up as they were', () => {
  const state = darts();
  const r = deleteActivity(state, 'a-Darts');
  assert.deepEqual(r.state.expenses, state.expenses);
  assert.deepEqual(paidTotals(r.state), paidTotals(state));
  assert.deepEqual(computeSettlement(r.state), computeSettlement(state));
});

test('deleteActivity of an unknown id does nothing', () => {
  assert.deepEqual(deleteActivity(darts(), 'nope'), { ok: false, error: 'no-activity' });
});

test('undo of deleteActivity restores the game and its ranking with the same order', () => {
  const state = darts();
  for (const id of ['a-Darts', 'a-Pool', 'a-Cards']) {
    const r = deleteActivity(state, id);
    assert.deepEqual(applyUndo(r.state, r.undo), state, id);
  }
});

test('undo of deleteActivity twice does not duplicate anything', () => {
  const state = darts();
  const r = deleteActivity(state, 'a-Darts');
  const once = applyUndo(r.state, r.undo);
  assert.deepEqual(applyUndo(once, r.undo), state);
});

test('undo of deleteActivity still works after other changes', () => {
  const state = darts();
  const r = deleteActivity(state, 'a-Pool');
  const later = addActivity(r.state, 'Chess', () => 'a-Chess').state;
  const restored = applyUndo(later, r.undo);
  assert.deepEqual(restored.activities.map((a) => a.name), ['Darts', 'Pool', 'Cards', 'Chess']);
  assert.deepEqual(restored.rankings, state.rankings);
});

test('applyUndo ignores an unknown undo value', () => {
  const state = build(['Ola'], ['Darts']);
  assert.equal(applyUndo(state, undefined), state);
  assert.equal(applyUndo(state, { type: 'other' }), state);
});

test('014: renaming a game keeps its id and ranking, and Undo restores the old name', () => {
  let state = addActivity(createEmptyState(), 'Darts', () => 'a1').state;
  state = addActivity(state, 'Pool', () => 'a2').state;
  const ranked = { ...state, rankings: [{ activityId: 'a1', players: [], didNotPlay: [] }] };
  const result = renameActivity(ranked, 'a1', '  shuffleboard ');
  assert.equal(result.ok, true);
  assert.deepEqual(result.state.activities, [{ id: 'a1', name: 'Shuffleboard' }, { id: 'a2', name: 'Pool' }]);
  assert.equal(result.state.rankings, ranked.rankings);
  assert.equal(result.oldName, 'Darts');
  assert.deepEqual(applyUndo(result.state, result.undo).activities, ranked.activities);
  assert.equal(ranked.activities[0].name, 'Darts');
});

test('014: a rename follows the add rules, and the same game may change only its letter case', () => {
  let state = addActivity(createEmptyState(), 'Darts', () => 'a1').state;
  state = addActivity(state, 'Pool', () => 'a2').state;
  assert.deepEqual(renameActivity(state, 'a1', '   '), { ok: false, error: 'empty' });
  assert.deepEqual(renameActivity(state, 'a1', 'x'.repeat(25)), { ok: false, error: 'too-long' });
  assert.deepEqual(renameActivity(state, 'a1', 'pool'), { ok: false, error: 'duplicate' });
  assert.deepEqual(renameActivity(state, 'nope', 'Golf'), { ok: false, error: 'missing' });
  assert.equal(renameActivity(state, 'a1', 'DARTS').state.activities[0].name, 'DARTS');
  const same = renameActivity(state, 'a1', ' Darts ');
  assert.equal(same.ok, true);
  assert.equal(same.unchanged, true);
  assert.equal(same.state, state);
});
