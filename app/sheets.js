// Bottom sheets (add and edit an expense), confirm dialogs and undo toast.

import { expenseError, RANKING, SETUP, SYNC } from './copy.js';
import { h } from './dom.js';
import { checkExpense, formatPlainAmount, MAX_WHAT_LENGTH } from './expenses.js';

const sheet = () => document.getElementById('sheet');
const confirmDialog = () => document.getElementById('confirm');
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function shake(el) {
  if (reducedMotion()) return;
  el.classList.remove('shake');
  void el.offsetWidth;
  el.classList.add('shake');
}

// mode 'add': all players ticked as sharers, nothing else filled in.
// mode 'edit': starts from `expense`, with Delete.
// players: the players to pick from, in the order to show them.
// onSave({ payerId, rawAmount, what, sharerIds }) and onDelete() run after the sheet has closed.
// Save checks the fields first; when something is wrong the sheet stays open and says what.
export function openExpenseSheet({ mode, players, expense, onSave, onDelete }) {
  const dialog = sheet();
  if (dialog.open) return;
  const editing = mode === 'edit';
  let payerId = expense?.payerId ?? '';
  const shared = new Set(expense ? expense.sharerIds : players.map((p) => p.id));
  let dirty = false;
  let attempted = false;
  let alerted = false;

  const title = h('h2', { id: 'sheet-title', class: 'sheet-title', tabindex: '-1' }, editing ? 'Edit expense' : 'Add expense');

  const amountInput = h('input', {
    id: 'expense-amount',
    type: 'text',
    class: 'field amount-field',
    inputmode: 'decimal',
    autocomplete: 'off',
    enterkeyhint: 'done',
    maxlength: '12',
    placeholder: '0.00',
    'aria-describedby': 'expense-amount-error',
  });
  amountInput.value = expense ? formatPlainAmount(expense.amountCents) : '';
  const whatInput = h('input', {
    id: 'expense-what',
    type: 'text',
    class: 'field',
    maxlength: MAX_WHAT_LENGTH,
    placeholder: 'e.g. Pizza',
    autocomplete: 'off',
    autocapitalize: 'sentences',
    enterkeyhint: 'done',
  });
  whatInput.value = expense?.what ?? '';

  const errorLine = (id) => h('p', { id, class: 'error', hidden: true });
  const amountError = errorLine('expense-amount-error');
  const payerError = errorLine('expense-payer-error');
  const sharersError = errorLine('expense-sharers-error');
  const summary = h('p', { class: 'muted', 'aria-live': 'polite' });

  const payerInputs = players.map((p) =>
    h('input', {
      type: 'radio',
      name: 'expense-payer',
      value: p.id,
      checked: p.id === payerId,
      onchange: () => {
        payerId = p.id;
        dirty = true;
        syncPayer();
        refresh();
      },
    }),
  );
  const payerLabels = players.map((p, i) => h('label', { class: 'pick' }, payerInputs[i], h('span', {}, p.name)));
  const payerGroup = h(
    'fieldset',
    { class: 'group', 'aria-describedby': 'expense-payer-error' },
    h('legend', {}, 'Who paid'),
    h('div', { class: 'picks' }, payerLabels),
    payerError,
  );

  const sharerInputs = players.map((p) =>
    h('input', {
      type: 'checkbox',
      value: p.id,
      checked: shared.has(p.id),
      onchange: (e) => {
        if (e.target.checked) shared.add(p.id);
        else shared.delete(p.id);
        dirty = true;
        syncSharers();
        refresh();
      },
    }),
  );
  const toggleAll = h('button', {
    type: 'button',
    class: 'btn text',
    onclick: () => {
      const everyone = shared.size === players.length;
      shared.clear();
      if (!everyone) for (const p of players) shared.add(p.id);
      dirty = true;
      syncSharers();
      refresh();
    },
  });
  const sharerGroup = h(
    'fieldset',
    { class: 'group', 'aria-labelledby': 'expense-sharers-label', 'aria-describedby': 'expense-sharers-error' },
    h('div', { class: 'group-head' }, h('span', { id: 'expense-sharers-label', class: 'group-label' }, 'Who shares it'), toggleAll),
    summary,
    h(
      'div',
      { class: 'options' },
      players.map((p, i) => h('label', { class: 'option' }, sharerInputs[i], h('span', {}, p.name))),
    ),
    sharersError,
  );

  function syncPayer() {
    payerLabels.forEach((label, i) => label.classList.toggle('selected', payerInputs[i].checked));
  }
  function syncSharers() {
    sharerInputs.forEach((input, i) => {
      input.checked = shared.has(players[i].id);
    });
    toggleAll.textContent = shared.size === players.length ? 'Untick all' : 'Tick all';
    summary.textContent = shared.size === 0 ? 'Nobody shares this yet.' : `${shared.size} of ${players.length} share this.`;
  }

  const currentInput = () => ({
    payerId,
    rawAmount: amountInput.value,
    what: whatInput.value,
    sharerIds: [...shared],
  });

  // Shows or clears the message of each field. Messages only appear after the first Save.
  function refresh(announce = false) {
    const check = checkExpense(currentInput(), players);
    const errors = check.ok ? {} : check.errors;
    if (!attempted) return errors;
    const show = (el, code, field) => {
      el.hidden = !code;
      el.textContent = code ? expenseError(field, code) : '';
      if (code && announce) el.setAttribute('role', 'alert');
      else el.removeAttribute('role');
    };
    show(amountError, errors.amount, 'amount');
    show(payerError, errors.payer, 'payer');
    show(sharersError, errors.sharers, 'sharers');
    amountInput.setAttribute('aria-invalid', errors.amount ? 'true' : 'false');
    payerGroup.classList.toggle('invalid', Boolean(errors.payer));
    sharerGroup.classList.toggle('invalid', Boolean(errors.sharers));
    summary.classList.toggle('error', Boolean(errors.sharers));
    return errors;
  }

  function finish(callback) {
    const input = currentInput();
    dialog.close();
    callback?.(input);
  }

  function save() {
    attempted = true;
    const errors = refresh(!alerted);
    if (Object.keys(errors).length > 0) {
      alerted = true;
      if (errors.amount) amountInput.focus();
      else if (errors.payer) payerInputs[0]?.focus();
      else sharerInputs[0]?.focus();
      return;
    }
    finish(onSave);
  }

  syncPayer();
  syncSharers();

  amountInput.addEventListener('input', () => {
    dirty = true;
    refresh();
  });
  whatInput.addEventListener('input', () => {
    dirty = true;
  });

  dialog.replaceChildren(
    title,
    h('div', { class: 'group' }, h('label', { for: 'expense-amount', class: 'group-label' }, 'Amount'), h('div', { class: 'suffix-field' }, amountInput, h('span', { class: 'suffix', 'aria-hidden': 'true' }, 'kr')), amountError),
    payerGroup,
    h('div', { class: 'group' }, h('label', { for: 'expense-what', class: 'group-label' }, 'What for (optional)'), whatInput),
    sharerGroup,
    h(
      'div',
      { class: 'sheet-actions' },
      h('button', { type: 'button', class: 'btn primary big', onclick: save }, editing ? 'Save change' : 'Save expense'),
      editing && h('button', { type: 'button', class: 'btn destructive big', onclick: () => finish(() => onDelete()) }, 'Delete expense'),
      h('button', { type: 'button', class: 'btn text', onclick: () => dialog.close() }, 'Cancel'),
    ),
  );

  dialog.onkeydown = (e) => {
    if (e.key !== 'Enter' || (e.target !== amountInput && e.target !== whatInput)) return;
    e.preventDefault();
    save();
  };
  // A stray tap outside must not throw away what was typed.
  dialog.onclick = (e) => {
    if (e.target !== dialog) return;
    if (dirty) shake(dialog);
    else dialog.close();
  };
  dialog.onclose = () => {
    dialog.replaceChildren();
    dialog.onkeydown = dialog.onclick = dialog.onclose = null;
  };

  dialog.showModal();
  // Adding is about typing a number, so the keyboard may open. Editing starts at the title.
  (editing ? title : amountInput).focus();
}

// The Add menu on the Top list (011): Add player or Add game. The choice runs after the sheet has closed.
export function openAddMenu({ onPlayer, onGame }) {
  const dialog = sheet();
  if (dialog.open) return;
  const choice = (label, callback) =>
    h(
      'button',
      {
        type: 'button',
        class: 'row row-button',
        onclick: () => {
          dialog.close();
          callback();
        },
      },
      h('span', { class: 'name' }, label),
      h('span', { class: 'chevron', 'aria-hidden': 'true' }, '›'),
    );
  dialog.replaceChildren(
    h('h2', { id: 'sheet-title', class: 'sheet-title' }, SETUP.menuTitle),
    h('div', { class: 'rows' }, choice(SETUP.menuPlayer, onPlayer), choice(SETUP.menuGame, onGame)),
    h('button', { type: 'button', class: 'btn text', onclick: () => dialog.close() }, SETUP.menuClose),
  );
  dialog.onclick = (e) => {
    if (e.target === dialog) dialog.close();
  };
  dialog.onclose = () => {
    dialog.replaceChildren();
    dialog.onclick = dialog.onclose = null;
  };
  dialog.showModal();
}

// shared: the clear applies to every phone, so the text says so. Local-only keeps the old words.
export function openNewNightDialog({ shared = false, onConfirm }) {
  const dialog = confirmDialog();
  if (dialog.open) return;
  const keep = h('input', { type: 'radio', name: 'scope', value: 'keep', checked: true });
  const all = h('input', { type: 'radio', name: 'scope', value: 'all' });
  const option = (input, title, detail) =>
    h('label', { class: 'option' }, input, h('span', {}, h('strong', {}, title), h('span', { class: 'muted' }, detail)));

  dialog.replaceChildren(
    h('h2', { id: 'confirm-title', class: 'sheet-title' }, 'Start a new night?'),
    h('p', {}, shared ? SYNC.newNightBody : 'This clears all scores and expenses. This cannot be undone.'),
    h(
      'fieldset',
      { class: 'options' },
      h('legend', {}, 'What to keep'),
      option(keep, 'Keep players and games', shared ? SYNC.newNightKeepDetail : 'Clear scores and expenses'),
      option(all, 'Clear everything', shared ? SYNC.newNightAllDetail : 'Players, games, scores and expenses'),
    ),
    h(
      'button',
      {
        type: 'button',
        class: 'btn destructive big',
        onclick: () => {
          const keepLists = keep.checked;
          dialog.close();
          onConfirm(keepLists);
        },
      },
      'Start new night',
    ),
    h('button', { type: 'button', class: 'btn secondary big', autofocus: true, onclick: () => dialog.close() }, 'Cancel'),
  );
  dialog.onclick = (e) => {
    if (e.target === dialog) dialog.close();
  };
  dialog.onclose = () => {
    dialog.replaceChildren();
    dialog.onclick = dialog.onclose = null;
  };
  dialog.showModal();
}

// Asked when the user leaves the ranking screen with changes. Keep is the default and Escape.
export function openDiscardDialog({ onThrow }) {
  const dialog = confirmDialog();
  if (dialog.open) return;
  dialog.replaceChildren(
    h('h2', { id: 'confirm-title', class: 'sheet-title' }, RANKING.discardTitle),
    h('p', {}, RANKING.discardBody),
    h('button', { type: 'button', class: 'btn primary big', autofocus: true, onclick: () => dialog.close() }, RANKING.discardKeep),
    h(
      'button',
      {
        type: 'button',
        class: 'btn destructive big',
        onclick: () => {
          dialog.close();
          onThrow();
        },
      },
      RANKING.discardThrow,
    ),
  );
  dialog.onclick = (e) => {
    if (e.target === dialog) dialog.close();
  };
  dialog.onclose = () => {
    dialog.replaceChildren();
    dialog.onclick = dialog.onclose = null;
  };
  dialog.showModal();
}

// The code screen must not sit under a modal dialog, and the dialogs must not keep names in the page.
export function closeDialogs() {
  for (const dialog of [sheet(), confirmDialog()]) {
    if (dialog.open) dialog.close();
    dialog.replaceChildren();
  }
}

let toastTimer = null;

export function hideToast() {
  clearTimeout(toastTimer);
  const toast = document.getElementById('toast');
  toast.hidden = true;
  toast.replaceChildren();
}

// One toast at a time. A new one replaces the old one. Stays for 6 seconds.
export function showToast(message, onUndo) {
  hideToast();
  const toast = document.getElementById('toast');
  toast.replaceChildren(
    h('span', { class: 'toast-text' }, message),
    h(
      'button',
      {
        type: 'button',
        class: 'btn text',
        onclick: () => {
          hideToast();
          onUndo();
        },
      },
      'Undo',
    ),
  );
  toast.hidden = false;
  toastTimer = setTimeout(hideToast, 6000);
}
