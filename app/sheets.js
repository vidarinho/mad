// Bottom sheet (add and edit a score), confirm dialog and undo toast.

import { h } from './dom.js';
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

export function openNewNightDialog({ onConfirm }) {
  const dialog = confirmDialog();
  if (dialog.open) return;
  const keep = h('input', { type: 'radio', name: 'scope', value: 'keep', checked: true });
  const all = h('input', { type: 'radio', name: 'scope', value: 'all' });
  const option = (input, title, detail) =>
    h('label', { class: 'option' }, input, h('span', {}, h('strong', {}, title), h('span', { class: 'muted' }, detail)));

  dialog.replaceChildren(
    h('h2', { id: 'confirm-title', class: 'sheet-title' }, 'Start a new night?'),
    h('p', {}, 'This clears all scores. This cannot be undone.'),
    h(
      'fieldset',
      { class: 'options' },
      h('legend', {}, 'What to keep'),
      option(keep, 'Keep players and games', 'Clear scores only'),
      option(all, 'Clear everything', 'Players, games and scores'),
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
