// The shared storage bar (design 007). It is a static element in index.html: this only changes
// text, visibility and classes, so the live regions and the focus stay put. DOM only.

import { SYNC } from './copy.js';

const el = (id) => document.getElementById(id);

// model: { mode, status, notice, busy, saving, live }
//   mode 'local' or an unknown status hides the bar. status 'synced' | 'unsaved' | 'offline'.
//   busy 'refreshing' | 'retrying' | null. saving: a save has been running for a moment.
export function renderSyncBar(model) {
  const bar = el('sync');
  const { status, notice, busy } = model;
  const shown = model.mode !== 'local' && status !== null && status !== 'local';
  bar.hidden = !shown;
  const problem = shown && (notice === 'conflict' || status === 'unsaved' || status === 'offline');
  document.body.classList.toggle('sync-sticky', problem);
  if (!shown) {
    document.body.style.removeProperty('--sync-h');
    return;
  }

  const hadFocus = bar.contains(document.activeElement);
  const conflict = notice === 'conflict';
  bar.classList.toggle('is-problem', problem);
  bar.classList.toggle('is-notice', conflict);
  bar.classList.toggle('is-warn', problem && !conflict);
  bar.classList.toggle('is-synced', !problem && !busy && !model.saving);

  let text = SYNC.synced;
  let icon = '✓';
  if (conflict) {
    text = SYNC.conflict;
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
  el('sync-alert').hidden = !conflict;
  el('sync-status').hidden = conflict;
  el('sync-alert').textContent = conflict ? text : '';
  el('sync-status').textContent = conflict ? '' : text;

  const retry = el('sync-retry');
  const refresh = el('sync-refresh');
  retry.hidden = conflict || status !== 'unsaved';
  retry.textContent = busy === 'retrying' ? SYNC.retrying : SYNC.retry;
  retry.setAttribute('aria-disabled', String(busy === 'retrying'));
  retry.setAttribute('aria-label', SYNC.retry);
  refresh.hidden = conflict;
  refresh.setAttribute('aria-disabled', String(busy === 'refreshing'));
  el('sync-dismiss').hidden = !conflict;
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
