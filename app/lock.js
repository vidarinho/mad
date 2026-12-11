// The code screen (design 009, spec 015): the form behind "Unlock admin". It is a static element in
// index.html: this only changes text, visibility and the field. DOM only; main.js decides when it shows.

import { LOCK } from './copy.js';

const el = (id) => document.getElementById(id);
let checking = false;

function setError(text, warn = false) {
  const error = el('lock-error');
  error.hidden = text === '';
  error.textContent = text;
  error.classList.toggle('is-warn', warn);
  const field = el('lock-code');
  field.setAttribute('aria-invalid', String(text !== '' && !warn));
}

function setChecking(on) {
  checking = on;
  el('lock-submit').setAttribute('aria-disabled', String(on));
  el('lock-submit').textContent = on ? LOCK.checking : 'Unlock';
  el('lock-code').readOnly = on;
  el('lock-status').textContent = on ? LOCK.checking : '';
}

function setShown(shown) {
  const field = el('lock-code');
  field.type = shown ? 'text' : 'password';
  const toggle = el('lock-toggle');
  toggle.textContent = shown ? LOCK.hide : LOCK.show;
  toggle.setAttribute('aria-pressed', String(shown));
}

// Opens the code screen (the form behind "Unlock admin").
export function showLock() {
  el('lock').hidden = false;
  el('lock-title').textContent = LOCK.title;
  setError('');
  setChecking(false);
  setShown(false);
  el('lock-code').value = '';
  el('lock-code').focus();
}

// Clears the field so the typed code is not left in the page.
export function hideLock() {
  el('lock').hidden = true;
  el('lock-code').value = '';
  setError('');
  setChecking(false);
  setShown(false);
}

function shake(field) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  field.classList.remove('shake');
  void field.offsetWidth;
  field.classList.add('shake');
}

// unlock(text) returns 'ok' | 'wrong' | 'offline' | 'too-many' | 'not-set-up'. When it is 'ok', main.js has
// already changed the screen. cancel() goes back to the open view.
export function initLock({ unlock, cancel }) {
  const field = el('lock-code');
  field.addEventListener('input', () => setError(''));

  el('lock-toggle').addEventListener('click', () => setShown(field.type === 'password'));
  el('lock-cancel').addEventListener('click', () => cancel());
  el('lock').addEventListener('keydown', (event) => {
    if (event.key === 'Escape') cancel();
  });

  el('lock-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (checking) return;
    const typed = field.value.trim();
    if (typed === '') {
      setError(LOCK.empty);
      field.focus();
      return;
    }
    setError('');
    setChecking(true);
    const result = await unlock(typed);
    if (result === 'ok') return;
    setChecking(false);
    if (result === 'wrong') {
      setError(LOCK.wrong);
      shake(field);
    } else if (result === 'too-many') {
      setError(LOCK.tooMany);
    } else if (result === 'not-set-up') {
      setError(LOCK.notSetUp);
    } else {
      setError(LOCK.offline, true);
    }
    field.focus();
    field.select();
  });
}
