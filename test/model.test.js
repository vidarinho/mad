import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addActivity,
  addEntry,
  addParticipant,
  applyUndo,
  canRecordPoints,
  createEmptyState,
  deleteActivity,
  deleteEntry,
  deleteParticipant,
  newNight,
  normalizeName,
  parsePoints,
  updateEntry,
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

test('parsePoints accepts whole numbers 0 or more', () => {
  assert.equal(parsePoints('0'), 0);
  assert.equal(parsePoints('3'), 3);
  assert.equal(parsePoints(' 12 '), 12);
  assert.equal(parsePoints('007'), 7);
});

test('parsePoints rejects everything else', () => {
  for (const bad of ['', '  ', '2.5', '-1', '+1', 'abc', '1e3', '3 4', '٣', '99999999999999999999', null, undefined]) {
    assert.equal(parsePoints(bad), null, JSON.stringify(bad));
  }
});

test('canRecordPoints needs a player and a game', () => {
  assert.equal(canRecordPoints(createEmptyState()), false);
  assert.equal(canRecordPoints(build(['Ola'], [])), false);
  assert.equal(canRecordPoints(build([], ['Darts'])), false);
  assert.equal(canRecordPoints(build(['Ola'], ['Darts'])), true);
});

test('addEntry stores an entry and returns a new state', () => {
  const before = build(['Ola'], ['Darts']);
  const snapshot = JSON.stringify(before);
  const r = addEntry(before, { participantId: 'p-Ola', activityId: 'a-Darts', rawPoints: '3' }, counter('e'), () => 42);
  assert.equal(r.ok, true);
  assert.deepEqual(r.state.entries, [
    { id: 'e1', participantId: 'p-Ola', activityId: 'a-Darts', points: 3, createdAt: 42 },
  ]);
  assert.equal(JSON.stringify(before), snapshot);
});

test('addEntry accepts 0 points', () => {
  const state = build(['Ola'], ['Darts']);
  assert.equal(addEntry(state, { participantId: 'p-Ola', activityId: 'a-Darts', rawPoints: '0' }).ok, true);
});

test('addEntry rejects missing or unknown player or game and leaves state unchanged', () => {
  const state = build(['Ola'], ['Darts']);
  const ok = { participantId: 'p-Ola', activityId: 'a-Darts', rawPoints: '3' };
  assert.deepEqual(addEntry(state, { ...ok, participantId: '' }), { ok: false, error: 'no-participant' });
  assert.deepEqual(addEntry(state, { ...ok, participantId: 'nope' }), { ok: false, error: 'no-participant' });
  assert.deepEqual(addEntry(state, { ...ok, activityId: undefined }), { ok: false, error: 'no-activity' });
  assert.deepEqual(addEntry(state, { ...ok, activityId: 'nope' }), { ok: false, error: 'no-activity' });
  assert.equal(state.entries.length, 0);
});

test('addEntry rejects bad points', () => {
  const state = build(['Ola'], ['Darts']);
  for (const rawPoints of ['', '2.5', '-1', 'abc']) {
    const r = addEntry(state, { participantId: 'p-Ola', activityId: 'a-Darts', rawPoints });
    assert.deepEqual(r, { ok: false, error: 'invalid-points' }, rawPoints);
  }
});

test('updateEntry changes the points and keeps everything else', () => {
  const state = build(['Ola'], ['Darts'], [['Ola', 'Darts', 3]]);
  const id = state.entries[0].id;
  const r = updateEntry(state, id, '8');
  assert.equal(r.ok, true);
  assert.deepEqual(r.state.entries[0], { ...state.entries[0], points: 8 });
  assert.equal(state.entries[0].points, 3);
});

test('updateEntry rejects unknown entry and bad points', () => {
  const state = build(['Ola'], ['Darts'], [['Ola', 'Darts', 3]]);
  assert.deepEqual(updateEntry(state, 'nope', '4'), { ok: false, error: 'no-entry' });
  assert.deepEqual(updateEntry(state, state.entries[0].id, '-4'), { ok: false, error: 'invalid-points' });
  assert.deepEqual(updateEntry(state, state.entries[0].id, ''), { ok: false, error: 'invalid-points' });
});

test('deleteEntry removes one entry', () => {
  const state = build(['Ola'], ['Darts'], [['Ola', 'Darts', 3], ['Ola', 'Darts', 2]]);
  const r = deleteEntry(state, state.entries[0].id);
  assert.equal(r.ok, true);
  assert.deepEqual(r.state.entries.map((e) => e.points), [2]);
  assert.equal(state.entries.length, 2);
  assert.deepEqual(deleteEntry(state, 'nope'), { ok: false, error: 'no-entry' });
});

test('undo of add removes the entry', () => {
  const state = build(['Ola'], ['Darts'], [['Ola', 'Darts', 3]]);
  const r = addEntry(state, { participantId: 'p-Ola', activityId: 'a-Darts', rawPoints: '2' });
  assert.deepEqual(applyUndo(r.state, r.undo), state);
});

test('undo of edit restores the old points', () => {
  const state = build(['Ola'], ['Darts'], [['Ola', 'Darts', 3]]);
  const r = updateEntry(state, state.entries[0].id, '9');
  assert.deepEqual(applyUndo(r.state, r.undo), state);
});

test('undo of delete restores the entry at its old place', () => {
  const state = build(['Ola'], ['Darts'], [['Ola', 'Darts', 1], ['Ola', 'Darts', 2], ['Ola', 'Darts', 3]]);
  const r = deleteEntry(state, state.entries[1].id);
  assert.deepEqual(applyUndo(r.state, r.undo), state);
});

test('undo of delete twice does not duplicate the entry', () => {
  const state = build(['Ola'], ['Darts'], [['Ola', 'Darts', 1]]);
  const r = deleteEntry(state, state.entries[0].id);
  const once = applyUndo(r.state, r.undo);
  assert.deepEqual(applyUndo(once, r.undo), state);
});

test('undo still works after other changes', () => {
  const state = build(['Ola'], ['Darts'], [['Ola', 'Darts', 1]]);
  const r = deleteEntry(state, state.entries[0].id);
  const later = addParticipant(r.state, 'Per').state;
  const restored = applyUndo(later, r.undo);
  assert.equal(restored.entries.length, 1);
  assert.equal(restored.participants.length, 2);
});

test('applyUndo ignores an unknown undo value', () => {
  const state = build(['Ola'], ['Darts']);
  assert.equal(applyUndo(state, undefined), state);
  assert.equal(applyUndo(state, { type: 'other' }), state);
});

test('newNight with keepLists clears scores only', () => {
  const state = build(['Ola'], ['Darts'], [['Ola', 'Darts', 3]]);
  const next = newNight(state, { keepLists: true });
  assert.equal(next.entries.length, 0);
  assert.deepEqual(next.participants, state.participants);
  assert.deepEqual(next.activities, state.activities);
  assert.equal(state.entries.length, 1);
});

test('newNight without keepLists clears everything', () => {
  const state = build(['Ola'], ['Darts'], [['Ola', 'Darts', 3]]);
  assert.deepEqual(newNight(state, { keepLists: false }), createEmptyState());
});

test('newNight clears expenses in both choices (AC25, AC26)', () => {
  let state = build(['Ola', 'Per'], ['Darts'], [['Ola', 'Darts', 3]]);
  state = addExpense(state, { payerId: 'p-Ola', rawAmount: '300', what: 'Pizza', sharerIds: ['p-Ola', 'p-Per'] }).state;
  assert.equal(state.expenses.length, 1);

  const kept = newNight(state, { keepLists: true });
  assert.deepEqual(kept.expenses, []);
  assert.deepEqual(kept.entries, []);
  assert.deepEqual(kept.participants, state.participants);
  assert.deepEqual(kept.activities, state.activities);
  assert.equal(state.expenses.length, 1, 'input state is not mutated');

  assert.deepEqual(newNight(state, { keepLists: false }), createEmptyState());
});

test('the empty state has no expenses', () => {
  assert.deepEqual(createEmptyState().expenses, []);
});

// Delete a player (008)

// Ola, Per, Kari; Kari paid pizza (Ola, Per, Kari share), Ola paid beer (Ola, Per), Per paid taxi (Ola, Per).
function nightWithExpenses() {
  let state = build(['Ola', 'Per', 'Kari'], ['Darts', 'Pool'], [
    ['Ola', 'Darts', 5],
    ['Kari', 'Darts', 3],
    ['Per', 'Pool', 10],
    ['Kari', 'Pool', 4],
    ['Ola', 'Pool', 2],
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

test('deleteParticipant removes the player and every score of the player', () => {
  const state = nightWithExpenses();
  const r = deleteParticipant(state, 'p-Kari');
  assert.equal(r.ok, true);
  assert.deepEqual(r.state.participants.map((p) => p.name), ['Ola', 'Per']);
  assert.deepEqual(r.state.entries.map((e) => e.participantId), ['p-Ola', 'p-Per', 'p-Ola']);
  assert.equal(r.entryCount, 2);
  assert.equal(r.participant.name, 'Kari');
  assert.equal(state.participants.length, 3, 'input state is not mutated');
});

test('deleteParticipant removes the whole expense that the player paid or shares, never blocks', () => {
  const r = deleteParticipant(nightWithExpenses(), 'p-Kari');
  // Pizza (paid by Kari) and Snacks (shared by Kari, paid by Per) are gone. Beer and Taxi stay untouched.
  assert.deepEqual(r.state.expenses.map((e) => e.id), ['e-Beer', 'e-Taxi']);
  assert.equal(r.expenseCount, 2);
  assert.deepEqual(r.state.expenses.find((e) => e.id === 'e-Beer').sharerIds, ['p-Ola', 'p-Per']);
});

test('deleteParticipant of a player with no scores and no expenses changes only the player list', () => {
  const state = build(['Ola', 'Per'], ['Darts'], [['Ola', 'Darts', 3]]);
  const r = deleteParticipant(state, 'p-Per');
  assert.deepEqual(r.state, { ...state, participants: [state.participants[0]] });
  assert.equal(r.entryCount, 0);
  assert.equal(r.expenseCount, 0);
});

test('deleteParticipant leaves the other totals and the order of the top list as they were', () => {
  const state = build(['Ola', 'Per'], ['Darts'], [['Ola', 'Darts', 5], ['Ola', 'Darts', 4], ['Ola', 'Darts', 3], ['Per', 'Darts', 10]]);
  const r = deleteParticipant(state, 'p-Ola');
  assert.equal(r.entryCount, 3);
  assert.deepEqual(computeLeaderboard(r.state).map((x) => [x.name, x.total, x.rank]), [['Per', 10, 1]]);
});

test('deleteParticipant of an unknown id does nothing', () => {
  const state = nightWithExpenses();
  assert.deepEqual(deleteParticipant(state, 'nope'), { ok: false, error: 'no-participant' });
});

test('undo of deleteParticipant restores the player, scores and expenses with the same ids and order', () => {
  const state = nightWithExpenses();
  const r = deleteParticipant(state, 'p-Kari');
  assert.deepEqual(applyUndo(r.state, r.undo), state);
  const mid = deleteParticipant(state, 'p-Per');
  assert.deepEqual(applyUndo(mid.state, mid.undo), state);
  const first = deleteParticipant(state, 'p-Ola');
  assert.deepEqual(applyUndo(first.state, first.undo), state);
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
  assert.equal(restored.entries.length, state.entries.length);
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

// Ola 5 in Darts and 3 in Pool, Per 6 in Pool, one expense (expenses have no game).
function darts() {
  let state = build(['Ola', 'Per'], ['Darts', 'Pool', 'Cards'], [
    ['Ola', 'Darts', 5],
    ['Ola', 'Pool', 3],
    ['Per', 'Pool', 6],
    ['Per', 'Darts', 2],
  ]);
  state = addExpense(state, { payerId: 'p-Ola', rawAmount: '100', what: 'Beer', sharerIds: ['p-Ola', 'p-Per'] }, () => 'e-Beer').state;
  return state;
}

test('deleteActivity removes the game and only the scores of that game', () => {
  const state = darts();
  const r = deleteActivity(state, 'a-Darts');
  assert.equal(r.ok, true);
  assert.deepEqual(r.state.activities.map((a) => a.name), ['Pool', 'Cards']);
  assert.deepEqual(r.state.entries.map((e) => [e.participantId, e.activityId, e.points]), [
    ['p-Ola', 'a-Pool', 3],
    ['p-Per', 'a-Pool', 6],
  ]);
  assert.equal(r.entryCount, 2);
  assert.equal(r.activity.name, 'Darts');
  assert.equal(state.activities.length, 3, 'input state is not mutated');
});

test('deleteActivity of a game with no scores changes only the game list', () => {
  const state = darts();
  const r = deleteActivity(state, 'a-Cards');
  assert.deepEqual(r.state, { ...state, activities: state.activities.slice(0, 2) });
  assert.equal(r.entryCount, 0);
});

test('deleteActivity recalculates the top list', () => {
  const state = build(['Ola', 'Per'], ['Darts', 'Pool'], [['Ola', 'Darts', 5], ['Ola', 'Pool', 3], ['Per', 'Pool', 6]]);
  assert.deepEqual(computeLeaderboard(state).map((x) => [x.name, x.total, x.rank]), [['Ola', 8, 1], ['Per', 6, 2]]);
  const r = deleteActivity(state, 'a-Darts');
  assert.deepEqual(computeLeaderboard(r.state).map((x) => [x.name, x.total, x.rank]), [['Per', 6, 1], ['Ola', 3, 2]]);
  assert.deepEqual(computeLeaderboard(applyUndo(r.state, r.undo)).map((x) => [x.name, x.total, x.rank]), [['Ola', 8, 1], ['Per', 6, 2]]);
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

test('undo of deleteActivity restores the game and its scores with the same ids and order', () => {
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
  assert.equal(restored.entries.length, state.entries.length);
});
