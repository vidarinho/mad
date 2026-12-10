// The code screen (design 009). It is a static element in index.html: this only changes text,
// visibility and the field. DOM only; main.js decides when it shows and what the server said.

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

// reason: 'needed' (first time) | 'changed' | 'too-many' | 'not-set-up' (see createSync).
export function showLock(reason) {
  const notSetUp = reason === 'not-set-up';
  el('lock').hidden = false;
  el('lock-title').textContent = notSetUp ? LOCK.titleNotSetUp : LOCK.title;
  el('lock-hint').hidden = notSetUp;
  el('lock-form').hidden = notSetUp;
  el('lock-setup').hidden = !notSetUp;
  el('lock-setup-text').textContent = LOCK.notSetUp;
  el('lock-notice').hidden = reason !== 'changed';
  el('lock-notice').textContent = reason === 'changed' ? LOCK.changed : '';
  el('lock-error').hidden = true;
  setError(reason === 'too-many' ? LOCK.tooMany : '');
  setChecking(false);
  setShown(false);
  el('lock-code').value = '';
  (notSetUp ? el('lock-retry') : el('lock-code')).focus();
  el('lock-retry').setAttribute('aria-disabled', 'false');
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

// unlock(text) returns 'ok' | 'wrong' | 'offline' | 'too-many' | 'not-set-up'. When it is 'ok' or
// 'not-set-up', main.js has already changed the screen. retry() asks the server again.
export function initLock({ unlock, retry }) {
  const field = el('lock-code');
  field.addEventListener('input', () => setError(''));

  el('lock-toggle').addEventListener('click', () => setShown(field.type === 'password'));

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
    if (result === 'ok' || result === 'not-set-up') return;
    setChecking(false);
    if (result === 'wrong') {
      setError(LOCK.wrong);
      shake(field);
    } else if (result === 'too-many') {
      setError(LOCK.tooMany);
    } else {
      setError(LOCK.offline, true);
    }
    field.focus();
    field.select();
  });

  el('lock-retry').addEventListener('click', async () => {
    const button = el('lock-retry');
    if (button.getAttribute('aria-disabled') === 'true') return;
    button.setAttribute('aria-disabled', 'true');
    await retry();
    button.setAttribute('aria-disabled', 'false');
  });
}
