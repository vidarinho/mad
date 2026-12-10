import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addActivity,
  addEntry,
  addParticipant,
  applyUndo,
  canRecordPoints,
  createEmptyState,
  deleteEntry,
  newNight,
  normalizeName,
  parsePoints,
  updateEntry,
  MAX_NAME_LENGTH,
} from '../app/model.js';
import { addExpense } from '../app/expenses.js';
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
