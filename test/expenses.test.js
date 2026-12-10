import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addExpense,
  applyExpenseUndo,
  balances,
  checkExpense,
  computeSettlement,
  deleteExpense,
  expenseTitle,
  formatAmount,
  paidTotals,
  parseAmount,
  settleUp,
  splitEqually,
  updateExpense,
} from '../app/expenses.js';
import { build, counter } from './helpers.js';

const KR = ' kr';
const base = () => build(['Ola', 'Per', 'Kari'], ['Darts']);
const ids = { Ola: 'p-Ola', Per: 'p-Per', Kari: 'p-Kari' };

// Adds expenses given as [payer, amount, [sharers], what?].
function withExpenses(state, list) {
  const makeId = counter('e');
  let t = 1;
  for (const [payer, amount, sharers, what = ''] of list) {
    const result = addExpense(
      state,
      { payerId: ids[payer], rawAmount: String(amount), what, sharerIds: sharers.map((n) => ids[n]) },
      makeId,
      () => t++,
    );
    assert.ok(result.ok, JSON.stringify(result));
    state = result.state;
  }
  return state;
}

const ALL = ['Ola', 'Per', 'Kari'];
const nameOf = (id) => id.replace('p-', '');
const lines = (state) =>
  computeSettlement(state).map((t) => `${nameOf(t.from)} pays ${nameOf(t.to)} ${formatAmount(t.cents)}`);

test('parseAmount accepts . and , and trims', () => {
  assert.deepEqual(parseAmount('12,50'), { ok: true, cents: 1250 });
  assert.deepEqual(parseAmount('12.50'), { ok: true, cents: 1250 });
  assert.deepEqual(parseAmount(' 12.5 '), { ok: true, cents: 1250 });
  assert.deepEqual(parseAmount('300'), { ok: true, cents: 30000 });
  assert.deepEqual(parseAmount('0.01'), { ok: true, cents: 1 });
  assert.deepEqual(parseAmount('.5'), { ok: true, cents: 50 });
  assert.deepEqual(parseAmount('99999.99'), { ok: true, cents: 9999999 });
  assert.deepEqual(parseAmount('0.29'), { ok: true, cents: 29 });
});

test('parseAmount rejects bad amounts with the matching error', () => {
  const cases = {
    '': 'empty',
    '   ': 'empty',
    abc: 'not-number',
    '1e3': 'not-number',
    '1,2,3': 'not-number',
    '.': 'not-number',
    '-': 'not-number',
    '0': 'not-positive',
    '0.00': 'not-positive',
    '-5': 'not-positive',
    '-0.5': 'not-positive',
    '10.555': 'too-many-decimals',
    '10.500': 'too-many-decimals',
    '100000': 'too-large',
    '99999.995': 'too-many-decimals',
    '100000.00': 'too-large',
    '99999999999999999999': 'too-large',
  };
  for (const [raw, error] of Object.entries(cases)) {
    assert.deepEqual(parseAmount(raw), { ok: false, error }, JSON.stringify(raw));
  }
  assert.deepEqual(parseAmount(undefined), { ok: false, error: 'empty' });
});

test('formatAmount uses 2 decimals, a non-breaking space and kr', () => {
  assert.equal(formatAmount(12050), `120.50${KR}`);
  assert.equal(formatAmount(0), `0.00${KR}`);
  assert.equal(formatAmount(5), `0.05${KR}`);
  assert.equal(formatAmount(9999999), `99999.99${KR}`);
  assert.equal(formatAmount(30000), `300.00${KR}`);
});

test('splitEqually adds up exactly and gives extra cents to the first shares', () => {
  assert.deepEqual(splitEqually(10000, 3), [3334, 3333, 3333]);
  assert.deepEqual(splitEqually(10000, 4), [2500, 2500, 2500, 2500]);
  assert.deepEqual(splitEqually(1, 3), [1, 0, 0]);
  assert.deepEqual(splitEqually(500, 3), [167, 167, 166]);
  assert.deepEqual(splitEqually(999, 1), [999]);
});

test('checkExpense validates payer, amount and sharers and normalises what for', () => {
  const { participants } = base();
  const ok = checkExpense(
    { payerId: ids.Per, rawAmount: '12,50', what: `  ${'x'.repeat(30)} `, sharerIds: [ids.Kari, ids.Ola] },
    participants,
  );
  assert.equal(ok.ok, true);
  assert.equal(ok.value.amountCents, 1250);
  assert.equal(ok.value.what, 'x'.repeat(24));
  assert.deepEqual(ok.value.sharerIds, [ids.Ola, ids.Kari]);

  const bad = checkExpense({ payerId: '', rawAmount: '', what: '', sharerIds: [] }, participants);
  assert.deepEqual(bad, { ok: false, errors: { payer: 'no-payer', amount: 'empty', sharers: 'no-sharers' } });
  assert.equal(checkExpense({ payerId: 'nobody', rawAmount: '5', sharerIds: [ids.Ola] }, participants).errors.payer, 'no-payer');
  assert.equal(checkExpense({ payerId: ids.Ola, rawAmount: '5', sharerIds: ['nobody'] }, participants).errors.sharers, 'no-sharers');
});

test('AC4/AC7: an expense is stored and an empty what for shows as Expense', () => {
  const state = withExpenses(base(), [['Ola', 300, ALL, 'Pizza'], ['Per', 10, ALL]]);
  assert.equal(state.expenses.length, 2);
  assert.equal(expenseTitle(state.expenses[0]), 'Pizza');
  assert.equal(state.expenses[0].amountCents, 30000);
  assert.equal(expenseTitle(state.expenses[1]), 'Expense');
});

test('AC5: invalid input saves nothing and returns the old state untouched', () => {
  const state = withExpenses(base(), [['Ola', 300, ALL, 'Pizza']]);
  const attempts = [
    { payerId: '', rawAmount: '10', sharerIds: [ids.Ola] },
    { payerId: ids.Ola, rawAmount: '10', sharerIds: [] },
    { payerId: ids.Ola, rawAmount: '', sharerIds: [ids.Ola] },
    { payerId: ids.Ola, rawAmount: '0', sharerIds: [ids.Ola] },
    { payerId: ids.Ola, rawAmount: '-1', sharerIds: [ids.Ola] },
    { payerId: ids.Ola, rawAmount: 'ten', sharerIds: [ids.Ola] },
    { payerId: ids.Ola, rawAmount: '10.555', sharerIds: [ids.Ola] },
    { payerId: ids.Ola, rawAmount: '100000', sharerIds: [ids.Ola] },
  ];
  for (const input of attempts) {
    assert.equal(addExpense(state, input).ok, false, JSON.stringify(input));
    // AC21: the same inputs as an edit leave the expense unchanged.
    assert.equal(updateExpense(state, state.expenses[0].id, input).ok, false, JSON.stringify(input));
  }
  assert.equal(state.expenses.length, 1);
  assert.equal(state.expenses[0].amountCents, 30000);
});

test('AC9: paid in total per player, including players with 0', () => {
  const state = withExpenses(base(), [['Ola', 300, ALL], ['Ola', 50, ALL], ['Per', 20, ALL]]);
  assert.deepEqual(paidTotals(state), [
    { id: ids.Ola, cents: 35000 },
    { id: ids.Per, cents: 2000 },
    { id: ids.Kari, cents: 0 },
  ]);
});

test('AC10: one payer, everyone shares', () => {
  assert.deepEqual(lines(withExpenses(base(), [['Ola', 300, ALL]])), [
    `Per pays Ola 100.00${KR}`,
    `Kari pays Ola 100.00${KR}`,
  ]);
});

test('AC11: Kari pays both creditors', () => {
  const state = withExpenses(base(), [['Ola', 60, ALL], ['Per', 60, ALL]]);
  assert.deepEqual(lines(state), [`Kari pays Ola 20.00${KR}`, `Kari pays Per 20.00${KR}`]);
});

test('AC12: debts in a chain collapse to one transfer', () => {
  const state = withExpenses(base(), [['Ola', 100, ['Per']], ['Per', 100, ['Kari']]]);
  assert.deepEqual(lines(state), [`Kari pays Ola 100.00${KR}`]);
});

test('AC13: the payer does not have to share', () => {
  const state = withExpenses(base(), [['Ola', 90, ['Per', 'Kari']]]);
  assert.deepEqual(lines(state), [`Per pays Ola 45.00${KR}`, `Kari pays Ola 45.00${KR}`]);
});

test('AC14: the extra cent goes to the player added first', () => {
  const state = withExpenses(base(), [['Ola', 100, ALL]]);
  assert.deepEqual(lines(state), [`Per pays Ola 33.33${KR}`, `Kari pays Ola 33.33${KR}`]);
  assert.equal(balances(state)[0].cents, 6666);
});

test('extra cents follow player-list order, not tick order', () => {
  const state = withExpenses(base(), [['Ola', 0.02, ['Kari', 'Per', 'Ola']]]);
  assert.deepEqual(balances(state), [
    { id: ids.Ola, cents: 1 },
    { id: ids.Per, cents: -1 },
    { id: ids.Kari, cents: 0 },
  ]);
});

test('AC15: no expenses, or everyone paid their own share, is all square', () => {
  assert.deepEqual(computeSettlement(base()), []);
  assert.deepEqual(computeSettlement(withExpenses(base(), [['Ola', 30, ['Ola']], ['Per', 10, ['Per']]])), []);
  assert.deepEqual(computeSettlement(withExpenses(base(), [['Ola', 30, ALL], ['Per', 30, ALL], ['Kari', 30, ALL]])), []);
});

test('largest debtor pays largest creditor first', () => {
  const list = [
    { id: 'a', cents: 500 },
    { id: 'b', cents: 300 },
    { id: 'c', cents: -600 },
    { id: 'd', cents: -200 },
  ];
  assert.deepEqual(settleUp(list), [
    { from: 'c', to: 'a', cents: 500 },
    { from: 'd', to: 'b', cents: 200 },
    { from: 'c', to: 'b', cents: 100 },
  ]);
});

test('AC16: applying every transfer zeroes all balances, with at most n-1 transfers', () => {
  let seed = 12345;
  const rand = (n) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed % n;
  };
  const names = ['Ola', 'Per', 'Kari', 'Anne', 'Jon', 'Mia', 'Tor'];
  for (let round = 0; round < 200; round++) {
    const count = 2 + rand(names.length - 1);
    const who = names.slice(0, count);
    for (const n of who) ids[n] ??= `p-${n}`;
    let state = build(who, []);
    const list = [];
    for (let i = 0, n = rand(8); i < n; i++) {
      const sharers = who.filter(() => rand(2) === 0);
      if (sharers.length === 0) sharers.push(who[rand(count)]);
      list.push([who[rand(count)], (1 + rand(99999)) / 100, sharers]);
    }
    state = withExpenses(state, list);
    const bal = balances(state);
    assert.equal(bal.reduce((sum, b) => sum + b.cents, 0), 0);
    const left = new Map(bal.map((b) => [b.id, b.cents]));
    const transfers = computeSettlement(state);
    for (const t of transfers) {
      assert.ok(t.cents > 0);
      left.set(t.from, left.get(t.from) + t.cents);
      left.set(t.to, left.get(t.to) - t.cents);
    }
    for (const v of left.values()) assert.equal(v, 0);
    const nonZero = bal.filter((b) => b.cents !== 0).length;
    assert.ok(transfers.length <= Math.max(0, nonZero - 1));
  }
});

test('AC18-AC20: editing amount, payer or sharers changes the result', () => {
  const state = withExpenses(base(), [['Ola', 300, ALL, 'Pizza']]);
  const id = state.expenses[0].id;
  const edit = (patch) =>
    updateExpense(state, id, {
      payerId: ids.Ola,
      rawAmount: '300',
      what: 'Pizza',
      sharerIds: Object.values(ids),
      ...patch,
    });

  const amount = edit({ rawAmount: '150' });
  assert.equal(amount.state.expenses[0].amountCents, 15000);
  assert.equal(paidTotals(amount.state)[0].cents, 15000);
  assert.deepEqual(lines(amount.state), [`Per pays Ola 50.00${KR}`, `Kari pays Ola 50.00${KR}`]);

  const payer = edit({ payerId: ids.Per });
  assert.equal(paidTotals(payer.state)[1].cents, 30000);
  assert.equal(paidTotals(payer.state)[0].cents, 0);
  assert.deepEqual(lines(payer.state), [`Ola pays Per 100.00${KR}`, `Kari pays Per 100.00${KR}`]);

  const sharers = edit({ sharerIds: [ids.Ola, ids.Per] });
  assert.deepEqual(lines(sharers.state), [`Per pays Ola 150.00${KR}`]);
  assert.equal(state.expenses[0].amountCents, 30000, 'input state is not mutated');
});

test('AC22: deleting the only expense gives all square', () => {
  const state = withExpenses(base(), [['Ola', 300, ALL]]);
  const result = deleteExpense(state, state.expenses[0].id);
  assert.deepEqual(result.state.expenses, []);
  assert.ok(paidTotals(result.state).every((p) => p.cents === 0));
  assert.deepEqual(computeSettlement(result.state), []);
});

test('AC23: undo reverses add, edit and delete', () => {
  const state = withExpenses(base(), [['Ola', 300, ALL, 'A'], ['Per', 50, ALL, 'B'], ['Kari', 5, ALL, 'C']]);

  const added = addExpense(state, { payerId: ids.Ola, rawAmount: '9', sharerIds: [ids.Ola] });
  assert.deepEqual(applyExpenseUndo(added.state, added.undo), state);

  const edited = updateExpense(state, state.expenses[1].id, {
    payerId: ids.Kari,
    rawAmount: '77',
    what: 'Z',
    sharerIds: [ids.Kari],
  });
  assert.notDeepEqual(edited.state, state);
  assert.deepEqual(applyExpenseUndo(edited.state, edited.undo), state);

  for (const index of [0, 1, 2]) {
    const deleted = deleteExpense(state, state.expenses[index].id);
    assert.deepEqual(applyExpenseUndo(deleted.state, deleted.undo), state);
  }
  assert.equal(applyExpenseUndo(state, null), state);
});

test('expenses that point at missing players are ignored, not thrown on', () => {
  const state = withExpenses(base(), [['Ola', 300, ALL]]);
  const broken = { ...state, expenses: [...state.expenses, { ...state.expenses[0], id: 'x', payerId: 'gone' }] };
  assert.deepEqual(computeSettlement(broken), computeSettlement(state));
});
