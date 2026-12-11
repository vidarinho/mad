// The shared storage bar (design 007). It is a static element in index.html: this only changes
// text, visibility and classes, so the live regions and the focus stay put. DOM only.

import { LOCK, OPEN, SYNC } from './copy.js';

const el = (id) => document.getElementById(id);

// model: { mode, status, notice, busy, saving, live, readOnly }
//   mode 'local' or an unknown status hides the bar. status 'synced' | 'unsaved' | 'offline'.
//   notice 'conflict' | 'code-changed' | null (both show as an alert with "Got it"). readOnly: the phone has no
//   code, so the bar offers "Unlock admin" (otherwise "Lock admin").
//   busy 'refreshing' | 'retrying' | null. saving: a save has been running for a moment.
export function renderSyncBar(model) {
  const bar = el('sync');
  const { status, notice, busy } = model;
  const shown = model.mode !== 'local' && status !== null && status !== 'local';
  bar.hidden = !shown;
  const alerting = notice === 'conflict' || notice === 'code-changed';
  const problem = shown && (alerting || status === 'unsaved' || status === 'offline');
  document.body.classList.toggle('sync-sticky', problem);
  if (!shown) {
    document.body.style.removeProperty('--sync-h');
    return;
  }

  const hadFocus = bar.contains(document.activeElement);
  bar.classList.toggle('is-problem', problem);
  bar.classList.toggle('is-notice', alerting);
  bar.classList.toggle('is-warn', problem && !alerting);
  bar.classList.toggle('is-synced', !problem && !busy && !model.saving);

  let text = model.readOnly ? OPEN.viewOnly : SYNC.synced;
  let icon = '✓';
  if (alerting) {
    text = notice === 'code-changed' ? LOCK.changed : SYNC.conflict;
    icon = '⚠';
  } else if (status === 'unsaved') {
    text = SYNC.unsaved;
    icon = '⚠';
  } else if (status === 'offline') {
    text = SYNC.offline;
    icon = '⚠';
  } else if (busy === 'refreshing') {
    text = SYNC.refreshing;
    icon = '…';
  } else if (model.saving) {
    text = SYNC.saving;
    icon = '…';
  }
  el('sync-icon').textContent = icon;
  el('sync-alert').hidden = !alerting;
  el('sync-status').hidden = alerting;
  el('sync-alert').textContent = alerting ? text : '';
  el('sync-status').textContent = alerting ? '' : text;

  const retry = el('sync-retry');
  const refresh = el('sync-refresh');
  retry.hidden = alerting || status !== 'unsaved';
  retry.textContent = busy === 'retrying' ? SYNC.retrying : SYNC.retry;
  retry.setAttribute('aria-disabled', String(busy === 'retrying'));
  retry.setAttribute('aria-label', SYNC.retry);
  refresh.hidden = alerting;
  refresh.setAttribute('aria-disabled', String(busy === 'refreshing'));
  el('sync-dismiss').hidden = !alerting;
  // After a refused change ("conflict") the phone is still admin and the bar stays short; "Lock admin" waits.
  const admin = el('sync-admin');
  admin.hidden = notice === 'conflict';
  admin.textContent = model.readOnly ? OPEN.unlockAdmin : OPEN.lockAdmin;
  el('sync-live').textContent = model.live ?? '';

  if (problem) document.body.style.setProperty('--sync-h', `${bar.offsetHeight}px`);
  else document.body.style.removeProperty('--sync-h');

  // A focused button that is now hidden would drop focus to the page: keep it in the bar.
  if (hadFocus && !bar.contains(document.activeElement)) {
    const heading = document.querySelector('main h1');
    heading?.setAttribute('tabindex', '-1');
    (refresh.hidden ? heading : refresh)?.focus();
  }
}
