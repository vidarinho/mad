// Wires the page: loads the state, calls the pure model functions, saves, renders.

import {
  addActivity,
  addEntry,
  addParticipant,
  applyUndo,
  deleteActivity,
  deleteEntry,
  deleteParticipant,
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
import { deletedGameMessage, deletedPlayerMessage, SYNC } from './copy.js';
import { setOpenRow } from './swipe.js';
import { expensesView, gameView, gamesView, playersView, topListView } from './views.js';
import { hideLock, initLock, showLock } from './lock.js';
import { closeDialogs, hideToast, openExpenseSheet, openNewNightDialog, openScoreSheet, showToast } from './sheets.js';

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
  swipeOpen: null, // id of the player or game row that shows its Delete button (one at a time)
  editPlayers: false,
  editGames: false,
  saveFailed: storage === null,
  // status null until the first reply from the server; busy and saving are UI only.
  sync: { status: null, notice: null, busy: null, saving: false, live: '' },
};

const app = document.getElementById('app');
const banner = document.getElementById('banner');
const tabs = [...document.querySelectorAll('.tab')];

const SAVING_DELAY_MS = 400;
let savingTimer = null;

// While locked the page holds no shared data and no bar (design 009).
let locked = false;

const renderSync = () => {
  if (!locked) renderSyncBar({ mode: syncer.mode, ...ui.sync });
};

// The server refused the code (or there is none yet): empty the page of data and show the code screen.
function lockApp(reason) {
  locked = true;
  closeDialogs();
  hideToast();
  app.replaceChildren();
  document.body.classList.add('locked');
  showLock(reason);
}

// The code was accepted, or the app does not need one (local-only): show the app again on the same tab.
function openApp() {
  locked = false;
  document.body.classList.remove('locked');
  hideLock();
  render();
  const heading = app.querySelector('h1');
  heading?.setAttribute('tabindex', '-1');
  heading?.focus();
}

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

function onSyncChange({ state: next, status, notice, lock }) {
  clearTimeout(savingTimer);
  savingTimer = null;
  ui.sync.saving = false;
  if (status === 'locked') {
    ui.sync.status = null;
    lockApp(lock);
    return;
  }
  ui.sync.status = status;
  if (notice) {
    ui.sync.notice = notice;
    hideToast(); // its change was not saved, so Undo no longer applies
  }
  if (next) {
    replacedByRefresh ||= JSON.stringify(next) !== JSON.stringify(state);
    state = next;
    ui.saveFailed = !saveState(storage, state);
  }
  if (locked) openApp();
  else if (next) render();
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
  if (locked) return;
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

// A tap anywhere outside the open player or game row closes it. Only classes change, so the tap still does its own job.
// Registered once; the id is compared on dataset so an unusual id cannot break a CSS selector.
document.addEventListener(
  'pointerdown',
  (e) => {
    if (!ui.swipeOpen) return;
    if (e.target.closest?.('.swipe')?.dataset.id === ui.swipeOpen) return;
    ui.swipeOpen = null;
    const list = app.querySelector('.rows');
    if (list) setOpenRow(list, null);
  },
  true,
);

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
    ui.swipeOpen = null;
    ui.editPlayers = false;
    ui.editGames = false;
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

  toggleEditPlayers() {
    ui.editPlayers = !ui.editPlayers;
    ui.swipeOpen = null;
    ui.focus = 'edit-players';
    render();
  },

  // Deletes the player, their scores and every expense they paid or share. No confirm; Undo restores all of it.
  deletePlayer(playerId) {
    const sorted = [...state.participants].sort(byName);
    const at = sorted.findIndex((p) => p.id === playerId);
    const result = deleteParticipant(state, playerId);
    if (!result.ok) return;
    commit(result.state);
    const next = sorted[at + 1] ?? sorted[at - 1];
    ui.swipeOpen = null;
    if (!next) ui.editPlayers = false;
    // Focus must not fall to the page: next row's Delete in edit mode, the name field when the list is empty.
    ui.focus = next ? (ui.editPlayers ? `delete-${next.id}` : null) : 'player-name';
    render();
    const { participant, undo } = result;
    showToast(deletedPlayerMessage(participant.name, result.entryCount, result.expenseCount), () => {
      commit(applyUndo(state, undo));
      ui.highlight = participant.id;
      render();
    });
  },

  toggleEditGames() {
    ui.editGames = !ui.editGames;
    ui.swipeOpen = null;
    ui.focus = 'edit-games';
    render();
  },

  // Deletes the game and its scores. Expenses are not linked to games. No confirm; Undo restores all of it.
  deleteGame(gameId) {
    const shown = [...state.activities].reverse(); // the order of the Games list
    const at = shown.findIndex((g) => g.id === gameId);
    const result = deleteActivity(state, gameId);
    if (!result.ok) return;
    commit(result.state);
    const next = shown[at + 1] ?? shown[at - 1];
    ui.swipeOpen = null;
    if (!next) ui.editGames = false;
    // Focus must not fall to the page: next row's Delete in edit mode, the name field when the list is empty.
    ui.focus = next ? (ui.editGames ? `delete-${next.id}` : null) : 'game-name';
    render();
    const { activity, undo } = result;
    showToast(deletedGameMessage(activity.name, result.entryCount), () => {
      commit(applyUndo(state, undo));
      ui.highlight = activity.id;
      render();
    });
  },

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

initLock({ unlock: (typed) => syncer.unlock(typed), retry: () => syncer.refresh() });

// A phone without a code shows nothing until the server has answered: a code screen, or local-only.
if (syncer.hasCode) {
  render();
} else {
  locked = true;
  document.body.classList.add('locked');
}
refresh(false);
