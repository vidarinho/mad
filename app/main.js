// Wires the page: loads the state, calls the pure model functions, saves, renders.

import {
  addActivity,
  addEntry,
  addParticipant,
  applyUndo,
  deleteEntry,
  newNight,
  updateEntry,
} from './model.js';
import {
  addExpense,
  applyExpenseUndo,
  deleteExpense,
  expenseTitle,
  formatAmount,
  updateExpense,
} from './expenses.js';
import { loadState, saveState } from './storage.js';
import { createSync } from './sync.js';
import { renderSyncBar } from './syncbar.js';
import { SYNC } from './copy.js';
import { expensesView, gameView, gamesView, playersView, topListView } from './views.js';
import { hideToast, openExpenseSheet, openNewNightDialog, openScoreSheet, showToast } from './sheets.js';

function getStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const storage = getStorage();
let state = loadState(storage);

const ui = {
  tab: 'top',
  gameId: null,
  errors: {},
  drafts: {},
  highlight: null,
  focus: null,
  saveFailed: storage === null,
  // status null until the first reply from the server; busy and saving are UI only.
  sync: { status: null, notice: null, busy: null, saving: false, live: '' },
};

const app = document.getElementById('app');
const banner = document.getElementById('banner');
const tabs = [...document.querySelectorAll('.tab')];

const SAVING_DELAY_MS = 400;
let savingTimer = null;

const renderSync = () => renderSyncBar({ mode: syncer.mode, ...ui.sync });

function commit(next) {
  state = next;
  ui.saveFailed = !saveState(storage, state);
  ui.sync.notice = null;
  if (syncer.mode !== 'local') {
    savingTimer ??= setTimeout(() => {
      ui.sync.saving = true;
      renderSync();
    }, SAVING_DELAY_MS);
    syncer.save();
  }
  renderSync();
}

let replacedByRefresh = false;

function onSyncChange({ state: next, status, notice }) {
  clearTimeout(savingTimer);
  savingTimer = null;
  ui.sync.saving = false;
  ui.sync.status = status;
  if (notice) {
    ui.sync.notice = notice;
    hideToast(); // its change was not saved, so Undo no longer applies
  }
  if (next) {
    replacedByRefresh ||= JSON.stringify(next) !== JSON.stringify(state);
    state = next;
    ui.saveFailed = !saveState(storage, state);
    render();
  }
  renderSync();
}

const syncer = createSync({
  fetchFn: (url, init) => fetch(url, init),
  storage,
  getState: () => state,
  onChange: onSyncChange,
});

// Loads the shared data. announce: say the result to screen readers (the Refresh button).
async function refresh(announce) {
  if (syncer.mode === 'local' || ui.sync.busy) return;
  ui.sync.busy = 'refreshing';
  ui.sync.live = '';
  replacedByRefresh = false;
  renderSync();
  await syncer.refresh();
  ui.sync.busy = null;
  if (announce && ui.sync.status === 'synced') ui.sync.live = replacedByRefresh ? SYNC.refreshedNew : SYNC.refreshedSame;
  renderSync();
}

async function retry() {
  if (ui.sync.busy) return;
  ui.sync.busy = 'retrying';
  renderSync();
  await syncer.retry();
  ui.sync.busy = null;
  renderSync();
}

function render() {
  const views = {
    top: topListView,
    games: ui.gameId ? gameView : gamesView,
    players: playersView,
    expenses: expensesView,
  };
  app.replaceChildren(views[ui.tab]({ state, ui, actions }));
  for (const tab of tabs) {
    if (tab.dataset.tab === ui.tab) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  banner.hidden = !ui.saveFailed;
  if (ui.focus) app.querySelector(`[data-focus="${ui.focus}"]`)?.focus();
  ui.focus = null;
  ui.highlight = null;
}

function addNamed(kind, add, raw) {
  const result = add(state, raw);
  if (!result.ok) {
    ui.errors[kind] = { code: result.error, name: raw.trim() };
  } else {
    commit(result.state);
    ui.errors[kind] = null;
    ui.drafts[kind] = '';
    ui.highlight = result.item.id;
  }
  ui.focus = `${kind}-name`;
  render();
}

const nameOf = (list, id) => list.find((x) => x.id === id)?.name ?? '';

function undoer(undo) {
  return () => {
    commit(applyUndo(state, undo));
    render();
  };
}

const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });

function expenseUndoer(undo) {
  return () => {
    commit(applyExpenseUndo(state, undo));
    render();
  };
}

const actions = {
  goTab(tab, focus = null) {
    ui.tab = tab;
    ui.gameId = null;
    ui.errors = {};
    ui.focus = focus;
    window.scrollTo(0, 0);
    render();
  },
  openGame(id) {
    ui.gameId = id;
    window.scrollTo(0, 0);
    render();
  },
  closeGame() {
    ui.gameId = null;
    window.scrollTo(0, 0);
    render();
  },
  addPlayer: (raw) => addNamed('player', addParticipant, raw),
  addGame: (raw) => addNamed('game', addActivity, raw),

  openAddPoints(gameId, playerId) {
    const playerName = nameOf(state.participants, playerId);
    openScoreSheet({
      mode: 'add',
      playerName,
      gameName: nameOf(state.activities, gameId),
      onSave(text) {
        const result = addEntry(state, { participantId: playerId, activityId: gameId, rawPoints: text });
        if (!result.ok) return;
        commit(result.state);
        ui.highlight = result.entry.id;
        render();
        showToast(`Added ${result.entry.points} to ${playerName}.`, undoer(result.undo));
      },
    });
  },

  openEditScore(entryId) {
    const entry = state.entries.find((e) => e.id === entryId);
    if (!entry) return;
    const playerName = nameOf(state.participants, entry.participantId);
    openScoreSheet({
      mode: 'edit',
      playerName,
      gameName: nameOf(state.activities, entry.activityId),
      initial: entry.points,
      onSave(text) {
        const result = updateEntry(state, entryId, text);
        if (!result.ok) return;
        commit(result.state);
        render();
        showToast(`Changed to ${result.entry.points} for ${playerName}.`, undoer(result.undo));
      },
      onDelete() {
        const result = deleteEntry(state, entryId);
        if (!result.ok) return;
        commit(result.state);
        render();
        showToast(`Deleted ${result.entry.points} for ${playerName}.`, undoer(result.undo));
      },
    });
  },

  openAddExpense() {
    openExpenseSheet({
      mode: 'add',
      players: [...state.participants].sort(byName),
      onSave(input) {
        const result = addExpense(state, input);
        if (!result.ok) return;
        commit(result.state);
        ui.highlight = result.expense.id;
        ui.focus = 'add-expense';
        render();
        showToast(`Added ${expenseTitle(result.expense)} (${formatAmount(result.expense.amountCents)}).`, expenseUndoer(result.undo));
      },
    });
  },

  openEditExpense(expenseId) {
    const expense = state.expenses.find((e) => e.id === expenseId);
    if (!expense) return;
    openExpenseSheet({
      mode: 'edit',
      players: [...state.participants].sort(byName),
      expense,
      onSave(input) {
        const result = updateExpense(state, expenseId, input);
        if (!result.ok) return;
        commit(result.state);
        ui.highlight = expenseId;
        ui.focus = `expense-${expenseId}`;
        render();
        showToast(`Changed ${expenseTitle(result.expense)} (${formatAmount(result.expense.amountCents)}).`, expenseUndoer(result.undo));
      },
      onDelete() {
        const result = deleteExpense(state, expenseId);
        if (!result.ok) return;
        commit(result.state);
        ui.focus = 'add-expense';
        render();
        showToast(`Deleted ${expenseTitle(result.expense)} (${formatAmount(result.expense.amountCents)}).`, expenseUndoer(result.undo));
      },
    });
  },

  refresh: () => refresh(true),
  retry,
  dismissNotice() {
    ui.sync.notice = null;
    renderSync();
  },

  newNight() {
    openNewNightDialog({
      shared: syncer.mode !== 'local',
      onConfirm(keepLists) {
        hideToast();
        commit(newNight(state, { keepLists }));
        ui.drafts = {};
        actions.goTab('top');
      },
    });
  },
};

for (const tab of tabs) tab.addEventListener('click', () => actions.goTab(tab.dataset.tab));
document.getElementById('sync-refresh').addEventListener('click', actions.refresh);
document.getElementById('sync-retry').addEventListener('click', actions.retry);
document.getElementById('sync-dismiss').addEventListener('click', actions.dismissNotice);
// Coming back to the tab (for example after the phone was locked) loads the newest shared data.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refresh(false);
});
window.addEventListener('resize', renderSync);

render();
refresh(false);
