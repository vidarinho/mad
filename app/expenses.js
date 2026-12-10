// Pure expense rules and settle-up math. No DOM, no storage.
// Money is kept as whole cents (integers) so there are no float errors.

import { defaultMakeId, MAX_NAME_LENGTH } from './model.js';

export const MAX_AMOUNT_CENTS = 9999999; // 99 999.99
export const MAX_WHAT_LENGTH = MAX_NAME_LENGTH;
export const DEFAULT_TITLE = 'Expense';

// Text like "12,50" or "12.5" to whole cents. Returns { ok: true, cents } or { ok: false, error }.
// Errors: 'empty', 'not-number', 'not-positive', 'too-many-decimals', 'too-large'.
export function parseAmount(raw) {
  const text = String(raw ?? '').trim();
  if (text === '') return { ok: false, error: 'empty' };
  const negative = /^-/.test(text);
  const match = /^(\d*)(?:[.,](\d*))?$/.exec(negative ? text.slice(1).trim() : text);
  if (!match || (match[1] === '' && !match[2])) return { ok: false, error: 'not-number' };
  const whole = match[1] || '0';
  const decimals = match[2] ?? '';
  if (decimals.length > 2) return { ok: false, error: 'too-many-decimals' };
  const cents = Number(whole) * 100 + Number(decimals.padEnd(2, '0'));
  if (negative || cents <= 0) return { ok: false, error: 'not-positive' };
  if (cents > MAX_AMOUNT_CENTS) return { ok: false, error: 'too-large' };
  return { ok: true, cents };
}

// "120.50", for text fields.
export function formatPlainAmount(cents) {
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
}

// "120.50 kr" with a non-breaking space. No thousands separator.
export function formatAmount(cents) {
  return `${formatPlainAmount(cents)}\u00a0kr`;
}

export function expenseTitle(expense) {
  return expense.what === '' ? DEFAULT_TITLE : expense.what;
}

// Splits cents equally. The shares differ by at most 1 and add up to cents;
// the extra cents go to the first shares.
export function splitEqually(cents, count) {
  const base = Math.floor(cents / count);
  const extra = cents % count;
  return Array.from({ length: count }, (_, i) => base + (i < extra ? 1 : 0));
}

// Checks the fields of one expense. Returns { ok: true, value } or { ok: false, errors }.
// errors has any of: payer ('no-payer'), amount (see parseAmount), sharers ('no-sharers').
// value.sharerIds is in player-list order.
export function checkExpense({ payerId, rawAmount, what, sharerIds }, participants) {
  const errors = {};
  if (!participants.some((p) => p.id === payerId)) errors.payer = 'no-payer';
  const amount = parseAmount(rawAmount);
  if (!amount.ok) errors.amount = amount.error;
  const wanted = new Set(sharerIds ?? []);
  const sharers = participants.filter((p) => wanted.has(p.id)).map((p) => p.id);
  if (sharers.length === 0) errors.sharers = 'no-sharers';
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      payerId,
      amountCents: amount.cents,
      what: String(what ?? '').trim().slice(0, MAX_WHAT_LENGTH),
      sharerIds: sharers,
    },
  };
}

export function addExpense(state, input, makeId = defaultMakeId, now = Date.now) {
  const check = checkExpense(input, state.participants);
  if (!check.ok) return { ok: false, errors: check.errors };
  const expense = { id: makeId(), ...check.value, createdAt: now() };
  return {
    ok: true,
    state: { ...state, expenses: [...state.expenses, expense] },
    expense,
    undo: { type: 'add', expenseId: expense.id },
  };
}

export function updateExpense(state, expenseId, input) {
  const old = state.expenses.find((e) => e.id === expenseId);
  if (!old) return { ok: false, errors: { expense: 'no-expense' } };
  const check = checkExpense(input, state.participants);
  if (!check.ok) return { ok: false, errors: check.errors };
  const expense = { ...old, ...check.value };
  return {
    ok: true,
    state: { ...state, expenses: state.expenses.map((e) => (e.id === expenseId ? expense : e)) },
    expense,
    undo: { type: 'edit', expense: old },
  };
}

export function deleteExpense(state, expenseId) {
  const index = state.expenses.findIndex((e) => e.id === expenseId);
  if (index === -1) return { ok: false, errors: { expense: 'no-expense' } };
  const expense = state.expenses[index];
  return {
    ok: true,
    state: { ...state, expenses: state.expenses.filter((e) => e.id !== expenseId) },
    expense,
    undo: { type: 'delete', expense, index },
  };
}

// Reverses one add, edit or delete using the `undo` value that it returned.
export function applyExpenseUndo(state, undo) {
  switch (undo?.type) {
    case 'add':
      return { ...state, expenses: state.expenses.filter((e) => e.id !== undo.expenseId) };
    case 'edit':
      return { ...state, expenses: state.expenses.map((e) => (e.id === undo.expense.id ? undo.expense : e)) };
    case 'delete': {
      if (state.expenses.some((e) => e.id === undo.expense.id)) return state;
      const expenses = [...state.expenses];
      expenses.splice(Math.min(undo.index, expenses.length), 0, undo.expense);
      return { ...state, expenses };
    }
    default:
      return state;
  }
}

// Expenses whose payer is a known player and that have at least one known sharer.
function usableExpenses(state) {
  const known = new Set(state.participants.map((p) => p.id));
  return state.expenses
    .filter((e) => known.has(e.payerId))
    .map((e) => ({ ...e, sharerIds: e.sharerIds.filter((id) => known.has(id)) }))
    .filter((e) => e.sharerIds.length > 0);
}

// One { id, cents } per player, in player-list order: what the player has paid in total.
export function paidTotals(state) {
  const paid = new Map(state.participants.map((p) => [p.id, 0]));
  for (const e of usableExpenses(state)) paid.set(e.payerId, paid.get(e.payerId) + e.amountCents);
  return state.participants.map((p) => ({ id: p.id, cents: paid.get(p.id) }));
}

// One { id, cents } per player, in player-list order: paid minus own shares.
// Positive means the player is owed money. The balances add up to 0.
export function balances(state) {
  const net = new Map(state.participants.map((p) => [p.id, 0]));
  for (const e of usableExpenses(state)) {
    net.set(e.payerId, net.get(e.payerId) + e.amountCents);
    // Sharers in player-list order, so the extra cents go to the player added first.
    const ordered = state.participants.filter((p) => e.sharerIds.includes(p.id));
    const shares = splitEqually(e.amountCents, ordered.length);
    ordered.forEach((p, i) => net.set(p.id, net.get(p.id) - shares[i]));
  }
  return state.participants.map((p) => ({ id: p.id, cents: net.get(p.id) }));
}

function largest(items) {
  let best = null;
  for (const item of items) if (item.left > 0 && (best === null || item.left > best.left)) best = item;
  return best;
}

// Largest debtor pays largest creditor until every balance is 0. Ties go to the player added first.
// Returns [{ from, to, cents }]. At most (players with a non-zero balance - 1) transfers.
export function settleUp(balanceList) {
  const debtors = balanceList.filter((b) => b.cents < 0).map((b) => ({ id: b.id, left: -b.cents }));
  const creditors = balanceList.filter((b) => b.cents > 0).map((b) => ({ id: b.id, left: b.cents }));
  const transfers = [];
  for (;;) {
    const debtor = largest(debtors);
    const creditor = largest(creditors);
    if (!debtor || !creditor) break;
    const cents = Math.min(debtor.left, creditor.left);
    transfers.push({ from: debtor.id, to: creditor.id, cents });
    debtor.left -= cents;
    creditor.left -= cents;
  }
  return transfers;
}

export function computeSettlement(state) {
  return settleUp(balances(state));
}
