import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bonusForPlace,
  canSaveDraft,
  createDraft,
  draftPlayers,
  draftToRanking,
  hasValidPlaces,
  moveRow,
  moveRowTo,
  placesFromRows,
  pointsForPlace,
  reconcileDraft,
  scorePlayers,
  setPlayed,
  setTied,
  withoutPlayer,
} from '../app/ranking.js';
import { dropIndex } from '../app/drag.js';

const NAMES = ['Ola', 'Per', 'Kari', 'Nils', 'Jon'];
const people = (names) => names.map((n) => ({ id: `p-${n}`, name: n }));
const rows = (names, tied = []) => names.map((n) => ({ participantId: `p-${n}`, tied: tied.includes(n) }));
// [place, points, bonus, total] per player, in order.
const score = (names, tied = []) => scorePlayers(placesFromRows(rows(names, tied))).map((r) => [r.place, r.points, r.bonus, r.total]);
const totals = (names, tied = []) => score(names, tied).map((r) => r[3]);

test('the points rule: place p of N gives N - p + 1, plus 2 bonus for place 1 and 1 for place 2', () => {
  assert.equal(pointsForPlace(1, 5), 5);
  assert.equal(pointsForPlace(5, 5), 1);
  assert.equal(bonusForPlace(1), 2);
  assert.equal(bonusForPlace(2), 1);
  assert.equal(bonusForPlace(3), 0);
  assert.equal(bonusForPlace(10), 0);
});

test('AC1, case A: 5 players, no ties give 7, 5, 3, 2, 1', () => {
  assert.deepEqual(score(NAMES), [[1, 5, 2, 7], [2, 4, 1, 5], [3, 3, 0, 3], [4, 2, 0, 2], [5, 1, 0, 1]]);
});

test('AC2, case B: a tie for 1st gives 7, 7, 3, 2, 1 and nobody has place 2', () => {
  assert.deepEqual(totals(NAMES, ['Per']), [7, 7, 3, 2, 1]);
  assert.deepEqual(score(NAMES, ['Per']).map((r) => r[0]), [1, 1, 3, 4, 5]);
});

test('AC3, case C: a tie for 2nd gives 7, 5, 5, 2, 1', () => {
  assert.deepEqual(totals(NAMES, ['Kari']), [7, 5, 5, 2, 1]);
  assert.deepEqual(score(NAMES, ['Kari']).map((r) => r[0]), [1, 2, 2, 4, 5]);
});

test('AC4, cases D and E: 2 players give 4 and 2, a tie gives 4 and 4', () => {
  assert.deepEqual(totals(['Ola', 'Per']), [4, 2]);
  assert.deepEqual(totals(['Ola', 'Per'], ['Per']), [4, 4]);
});

test('case F: 1 player gets 3 (the rule itself; the app needs at least 2 to save)', () => {
  assert.deepEqual(totals(['Ola']), [3]);
});

test('AC6, case G: with 4 of 5 players ticked N is 4 and the points are 6, 4, 2, 1', () => {
  assert.deepEqual(totals(['Ola', 'Per', 'Kari', 'Nils']), [6, 4, 2, 1]);
});

test('AC7: everyone at place 1 gets N + 2', () => {
  assert.deepEqual(totals(NAMES, ['Per', 'Kari', 'Nils', 'Jon']), [7, 7, 7, 7, 7]);
});

test('a longer chain of shared places: 1, 1, 1, 4, 4, 6 with 6 players', () => {
  const six = [...NAMES, 'Eva'];
  const places = score(six, ['Per', 'Kari', 'Jon']).map((r) => r[0]);
  assert.deepEqual(places, [1, 1, 1, 4, 4, 6]);
  assert.deepEqual(totals(six, ['Per', 'Kari', 'Jon']), [8, 8, 8, 3, 3, 1]);
});

test('the first row can never share a place, and scorePlayers marks shared places', () => {
  assert.deepEqual(placesFromRows(rows(['Ola', 'Per'], ['Ola'])).map((p) => p.place), [1, 2]);
  assert.deepEqual(scorePlayers(placesFromRows(rows(NAMES, ['Per']))).map((r) => r.shared), [true, true, false, false, false]);
});

test('hasValidPlaces accepts standard competition ranking only', () => {
  const of = (...places) => places.map((place, i) => ({ participantId: `p${i}`, place }));
  for (const good of [[1, 2, 3], [1, 1, 3], [1, 2, 2, 4], [1, 1, 1], [1]]) assert.equal(hasValidPlaces(of(...good)), true, String(good));
  for (const bad of [[2, 3], [1, 3], [1, 2, 2, 3], [1, 1, 2], [0, 1], [1, 2.5], [1, '2']]) assert.equal(hasValidPlaces(of(...bad)), false, String(bad));
});

// withoutPlayer

const ranking = (names, tied = [], didNotPlay = []) => ({ activityId: 'a1', players: placesFromRows(rows(names, tied)), didNotPlay });
const order = (r) => r.players.map((p) => [p.participantId.slice(2), p.place]);

test('withoutPlayer closes the places up and keeps order and ties', () => {
  assert.deepEqual(order(withoutPlayer(ranking(NAMES), 'p-Kari')), [['Ola', 1], ['Per', 2], ['Nils', 3], ['Jon', 4]]);
  assert.deepEqual(order(withoutPlayer(ranking(NAMES, ['Per']), 'p-Ola')), [['Per', 1], ['Kari', 2], ['Nils', 3], ['Jon', 4]]);
  assert.deepEqual(order(withoutPlayer(ranking(NAMES, ['Per']), 'p-Kari')), [['Ola', 1], ['Per', 1], ['Nils', 3], ['Jon', 4]]);
});

test('withoutPlayer: points follow the new places (AC31: Ola 6, Per 4, Nils 2, Jon 1)', () => {
  const next = withoutPlayer(ranking(NAMES), 'p-Kari');
  assert.deepEqual(scorePlayers(next.players).map((r) => r.total), [6, 4, 2, 1]);
});

test('withoutPlayer returns null below 2 players, and the same ranking when the player is not in it', () => {
  assert.equal(withoutPlayer(ranking(['Ola', 'Per']), 'p-Per'), null);
  const three = ranking(['Ola', 'Per', 'Kari']);
  assert.equal(withoutPlayer(three, 'p-Nils'), three);
  assert.deepEqual(withoutPlayer(ranking(['Ola', 'Per'], [], ['p-Kari']), 'p-Kari').didNotPlay, []);
});

// The draft

test('AC8: a new draft has everyone ticked, ordered by name, without shared places', () => {
  const draft = createDraft(people(['Per', 'Ola', 'Kari']), null);
  assert.deepEqual(draft.rows, rows(['Kari', 'Ola', 'Per']));
  assert.deepEqual(draft.out, []);
});

test('AC10: the draft can be saved with 2 or more ticked players only', () => {
  let draft = createDraft(people(NAMES), null);
  assert.equal(canSaveDraft(draft), true);
  for (const n of ['Ola', 'Per', 'Kari']) draft = setPlayed(draft, `p-${n}`, false, people(NAMES));
  assert.equal(canSaveDraft(draft), true, '2 left');
  draft = setPlayed(draft, 'p-Nils', false, people(NAMES));
  assert.equal(canSaveDraft(draft), false, '1 left');
  draft = setPlayed(draft, 'p-Jon', false, people(NAMES));
  assert.equal(canSaveDraft(draft), false, '0 left');
  draft = setPlayed(draft, 'p-Ola', true, people(NAMES));
  draft = setPlayed(draft, 'p-Per', true, people(NAMES));
  assert.equal(canSaveDraft(draft), true);
});

test('unticking moves a player to "did not play"; ticking puts them at the bottom, not shared', () => {
  const all = people(NAMES);
  let draft = createDraft(all, null);
  draft = setPlayed(draft, 'p-Per', false, all);
  assert.deepEqual(draft.rows.map((r) => r.participantId), ['p-Jon', 'p-Kari', 'p-Nils', 'p-Ola']);
  assert.deepEqual(draft.out, ['p-Per']);
  draft = setPlayed(draft, 'p-Per', true, all);
  assert.deepEqual(draft.rows.map((r) => r.participantId), ['p-Jon', 'p-Kari', 'p-Nils', 'p-Ola', 'p-Per']);
  assert.equal(draft.rows[4].tied, false);
  assert.deepEqual(draft.out, []);
  assert.equal(setPlayed(draft, 'p-Per', true, all), draft, 'no change gives the same draft');
});

test('AC9: dragging Jon from the last row to the first gives Jon place 1 and 7 points', () => {
  const all = people(NAMES);
  const draft = { rows: rows(NAMES), out: [] };
  const moved = moveRowTo(draft, 'p-Jon', 0);
  assert.deepEqual(moved.rows.map((r) => r.participantId), ['p-Jon', 'p-Ola', 'p-Per', 'p-Kari', 'p-Nils']);
  assert.deepEqual(scorePlayers(draftPlayers(moved)).map((r) => r.total), [7, 5, 3, 2, 1]);
  assert.equal(all.length, 5);
});

test('AC13: Move up and Move down swap neighbours; at the ends nothing changes', () => {
  const draft = { rows: rows(['Ola', 'Per', 'Kari']), out: [] };
  assert.deepEqual(moveRow(draft, 'p-Per', -1).rows.map((r) => r.participantId), ['p-Per', 'p-Ola', 'p-Kari']);
  assert.deepEqual(moveRow(draft, 'p-Per', 1).rows.map((r) => r.participantId), ['p-Ola', 'p-Kari', 'p-Per']);
  assert.equal(moveRow(draft, 'p-Ola', -1), draft);
  assert.equal(moveRow(draft, 'p-Kari', 1), draft);
  assert.equal(moveRow(draft, 'nobody', 1), draft);
});

test('a moved row never keeps its shared place; the row below keeps its own choice', () => {
  const draft = { rows: rows(['Ola', 'Per', 'Kari', 'Nils'], ['Per', 'Nils']), out: [] };
  const down = moveRow(draft, 'p-Ola', 1); // Per, Ola, Kari, Nils
  assert.deepEqual(down.rows, [{ participantId: 'p-Per', tied: false }, { participantId: 'p-Ola', tied: false }, { participantId: 'p-Kari', tied: false }, { participantId: 'p-Nils', tied: true }]);
  const up = moveRow(draft, 'p-Nils', -1); // Ola, Per, Nils, Kari
  assert.deepEqual(up.rows.map((r) => [r.participantId.slice(2), r.tied]), [['Ola', false], ['Per', true], ['Nils', false], ['Kari', false]]);
});

test('the first row of a draft is never shared, also after unticking or moving', () => {
  const all = people(NAMES);
  const draft = { rows: rows(NAMES, ['Per']), out: [] };
  assert.equal(setPlayed(draft, 'p-Ola', false, all).rows[0].tied, false);
  assert.equal(moveRow(draft, 'p-Ola', 1).rows[0].tied, false);
  assert.equal(setTied(draft, 'p-Ola', true), draft, 'the first row cannot share');
});

test('AC15: ordering and sharing without a pointer gives the results of AC1 to AC3', () => {
  const all = people(NAMES);
  const start = createDraft(all, null); // by name: Jon, Kari, Nils, Ola, Per
  let draft = start;
  for (const [id, to] of [['p-Ola', 0], ['p-Per', 1], ['p-Kari', 2], ['p-Nils', 3], ['p-Jon', 4]]) draft = moveRowTo(draft, id, to);
  assert.deepEqual(draft.rows.map((r) => r.participantId), NAMES.map((n) => `p-${n}`));
  const totalsOf = (d) => scorePlayers(draftPlayers(d)).map((r) => r.total);
  assert.deepEqual(totalsOf(draft), [7, 5, 3, 2, 1]);
  assert.deepEqual(totalsOf(setTied(draft, 'p-Per', true)), [7, 7, 3, 2, 1]);
  assert.deepEqual(totalsOf(setTied(draft, 'p-Kari', true)), [7, 5, 5, 2, 1]);
  assert.equal(setTied(setTied(draft, 'p-Kari', true), 'p-Kari', false).rows[2].tied, false);
});

test('draftToRanking keeps the order, the places and who did not play', () => {
  const all = people(NAMES);
  let draft = createDraft(all, null);
  draft = setPlayed(draft, 'p-Jon', false, all);
  const saved = draftToRanking(setTied(draft, 'p-Nils', true), 'a1');
  assert.equal(saved.activityId, 'a1');
  assert.deepEqual(saved.players.map((p) => [p.participantId, p.place]), [['p-Kari', 1], ['p-Nils', 1], ['p-Ola', 3], ['p-Per', 4]]);
  assert.deepEqual(saved.didNotPlay, ['p-Jon']);
});

test('AC17: opening a saved ranking gives back the same ticks, order and shared places', () => {
  const all = people(NAMES);
  const saved = ranking(['Per', 'Ola', 'Jon'], ['Ola'], ['p-Kari', 'p-Nils']);
  const draft = createDraft(all, saved);
  assert.deepEqual(draft.rows, rows(['Per', 'Ola', 'Jon'], ['Ola']));
  assert.deepEqual(draft.out, ['p-Kari', 'p-Nils']);
  assert.deepEqual(draftToRanking(draft, 'a1'), saved);
});

test('a player added after the ranking starts ticked, at the bottom, when the ranking is opened again', () => {
  const all = people(NAMES);
  const saved = ranking(['Ola', 'Per', 'Kari'], [], ['p-Jon']); // Nils was added later
  const draft = createDraft(all, saved);
  assert.deepEqual(draft.rows.map((r) => r.participantId), ['p-Ola', 'p-Per', 'p-Kari', 'p-Nils']);
  assert.deepEqual(draft.out, ['p-Jon']);
});

test('a player deleted since the ranking was saved is left out of the draft', () => {
  const draft = createDraft(people(['Ola', 'Kari']), ranking(['Ola', 'Per', 'Kari'], ['Per']));
  assert.deepEqual(draft.rows, rows(['Ola', 'Kari']));
});

test('AC36: after a refresh, deleted players leave the draft, new players wait under "did not play", the rest stays', () => {
  const draft = { rows: rows(['Per', 'Ola', 'Kari'], ['Ola']), out: ['p-Jon'] };
  const next = reconcileDraft(draft, people(['Ola', 'Per', 'Jon', 'Eva'])); // Kari deleted, Eva added
  assert.deepEqual(next.rows, rows(['Per', 'Ola'], ['Ola']));
  assert.deepEqual(next.out, ['p-Eva', 'p-Jon']);
  assert.deepEqual(reconcileDraft(draft, people(['Ola', 'Per', 'Kari', 'Jon'])), draft, 'nothing changed gives an equal draft');
});

// Drag

test('dropIndex counts the other rows whose centre is above the dragged row', () => {
  const mids = [36, 108, 180, 252]; // 72 px rows
  assert.equal(dropIndex(mids, 3, 252), 3);
  assert.equal(dropIndex(mids, 3, 20), 0);
  assert.equal(dropIndex(mids, 3, 110), 2);
  assert.equal(dropIndex(mids, 0, 36), 0);
  assert.equal(dropIndex(mids, 0, 200), 2);
  assert.equal(dropIndex(mids, 0, 10_000), 3);
});
