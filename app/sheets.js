// Bottom sheets (add and edit a score, add and edit an expense), confirm dialog and undo toast.

import { expenseError, SYNC } from './copy.js';
import { h } from './dom.js';
import { checkExpense, formatPlainAmount, MAX_WHAT_LENGTH } from './expenses.js';
import { createPad, padAdd, padBackspace, padDigit } from './keypad.js';

const sheet = () => document.getElementById('sheet');
const confirmDialog = () => document.getElementById('confirm');
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function shake(el) {
  if (reducedMotion()) return;
  el.classList.remove('shake');
  void el.offsetWidth;
  el.classList.add('shake');
}

// mode 'add': title "Points for X in Y", Save starts disabled.
// mode 'edit': title "Edit score: X in Y", starts at the current value, with Delete.
// onSave(text) and onDelete() run after the sheet has closed.
export function openScoreSheet({ mode, playerName, gameName, initial = 0, onSave, onDelete }) {
  const dialog = sheet();
  if (dialog.open) return;
  const editing = mode === 'edit';
  let pad = createPad(initial);

  // tabindex -1 lets the display take focus on open, so a physical Enter key saves instead of pressing a button.
  const display = h('output', { class: 'display', 'aria-live': 'polite', tabindex: '-1' });
  const save = h('button', { type: 'button', class: 'btn primary big', onclick: () => finish(onSave) }, editing ? 'Save change' : 'Save points');

  function update() {
    display.textContent = pad.text;
    display.classList.toggle('muted', !editing && !pad.touched);
    save.disabled = !editing && !pad.touched;
    if (pad.rejected) shake(display);
  }
  function apply(next) {
    pad = next;
    update();
  }
  function finish(callback) {
    const text = pad.text;
    dialog.close();
    callback?.(text);
  }

  const key = (label, name, onclick, cls = '') =>
    h('button', { type: 'button', class: `key ${cls}`.trim(), 'aria-label': name, onclick }, label);

  const pads = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => key(String(d), String(d), () => apply(padDigit(pad, String(d)))));
  const quick = [1, 5, 10].map((n) => key(`+${n}`, `Add ${n}`, () => apply(padAdd(pad, n)), 'quick'));

  dialog.replaceChildren(...[
    h('h2', { id: 'sheet-title', class: 'sheet-title' }, editing ? `Edit score: ${playerName} in ${gameName}` : `Points for ${playerName} in ${gameName}`),
    display,
    h('div', { class: 'quick-row' }, quick),
    h(
      'div',
      { class: 'pad' },
      pads,
      h('span', { 'aria-hidden': 'true' }),
      key('0', '0', () => apply(padDigit(pad, '0'))),
      key('⌫', 'Backspace', () => apply(padBackspace(pad))),
    ),
    save,
    editing && h('button', { type: 'button', class: 'btn destructive big', onclick: () => finish(() => onDelete()) }, 'Delete score'),
    h('button', { type: 'button', class: 'btn text', onclick: () => dialog.close() }, 'Cancel'),
    editing && h('p', { class: 'muted note' }, 'Wrong player? Delete this score and add it to the right player.'),
  ].filter(Boolean));

  dialog.onkeydown = (e) => {
    if (/^\d$/.test(e.key)) apply(padDigit(pad, e.key));
    else if (e.key === 'Backspace') apply(padBackspace(pad));
    else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON' && !save.disabled) finish(onSave);
    else return;
    e.preventDefault();
  };
  // A stray tap outside must not throw away a typed number.
  dialog.onclick = (e) => {
    if (e.target !== dialog) return;
    if (pad.touched) shake(dialog);
    else dialog.close();
  };
  dialog.onclose = () => {
    dialog.replaceChildren();
    dialog.onkeydown = dialog.onclick = dialog.onclose = null;
  };

  update();
  dialog.showModal();
  display.focus();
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
