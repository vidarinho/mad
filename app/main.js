// Wires the page: loads the state, calls the pure model functions, saves, renders.

import {
  addActivity,
  addParticipant,
  applyUndo,
  deleteActivity,
  deleteParticipant,
  newNight,
  normalizeName,
  removeRanking,
  renameActivity,
  saveRanking,
  toPublicState,
} from './model.js';
import {
  canSaveDraft,
  createDraft,
  draftPlayers,
  draftToRanking,
  MIN_RANKED,
  moveRow,
  moveRowTo,
  reconcileDraft,
  scorePlayers,
  setPlayed,
  setTied,
} from './ranking.js';
import { rankingForActivity } from './leaderboard.js';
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
import { DELETE_GAME, deletedGameMessage, deletedPlayerMessage, OPEN, RANKING, SETUP, SYNC } from './copy.js';
import { isSetupEmpty, shouldShowWizard, WIZARD_STEPS, wizardBlocker } from './setup.js';
import { setOpenRow } from './swipe.js';
import { celebrate, initDisco, initSnow, winnerQuip } from './fx.js';
import { expensesView, gameView, gamesView, playersView, rankingView, topListView, wizardView } from './views.js';
import { hideLock, initLock, showLock } from './lock.js';
import {
  closeDialogs,
  hideToast,
  openAddMenu,
  openDiscardDialog,
  openExpenseSheet,
  openNewNightDialog,
  showToast,
} from './sheets.js';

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
  ranking: null, // { gameId, draft, initial, base, from } while the ranking screen is open (design 012)
  errors: {},
  drafts: {},
  highlight: null,
  focus: null,
  swipeOpen: null, // id of the player or game row that shows its Delete button (one at a time)
  editPlayers: false,
  editGames: false,
  renameGame: null, // { id, draft, error } while a game row on the Games tab shows its rename field (014)
  readOnly: true, // no group code on this phone (spec 015): scores only, nothing changes; set again by readOnly()
  saveFailed: storage === null,
  wizard: null, // { step: 1 | 2 } while the setup wizard shows on this phone
  skipped: false, // "Skip setup" was used since the page was loaded
  // status null until the first reply from the server; busy and saving are UI only.
  sync: { status: null, notice: null, busy: null, saving: false, live: '' },
};

const app = document.getElementById('app');
const banner = document.getElementById('banner');
const tabs = [...document.querySelectorAll('.tab')];

const SAVING_DELAY_MS = 400;
let savingTimer = null;

// While the code screen shows ("Unlock admin"), the page shows only that screen.
let locked = false;

// A phone with no code is read-only (spec 015), unless the server turned out to be missing (local-only).
const readOnly = () => syncer.mode !== 'local' && !syncer.hasCode;

const renderSync = () => {
  if (!locked) renderSyncBar({ mode: syncer.mode, readOnly: ui.readOnly, ...ui.sync });
};

// "Unlock admin": show the code form. The open view stays as it was behind it.
function showUnlock() {
  if (locked) return;
  locked = true;
  closeDialogs();
  hideToast();
  document.body.classList.add('locked');
  showLock();
}

// Cancel on the code form: back to the open view.
function closeUnlock() {
  if (!locked) return;
  locked = false;
  document.body.classList.remove('locked');
  hideLock();
  render();
  renderSync();
  document.getElementById('sync-admin').focus();
}

// The code was accepted: show the full app on the same tab.
function openApp() {
  locked = false;
  maybeOpenWizard();
  document.body.classList.remove('locked');
  hideLock();
  render();
  const heading = app.querySelector('h1');
  heading?.setAttribute('tabindex', '-1');
  heading?.focus();
}

const announce = (text) => {
  document.getElementById('wizard-live').textContent = text;
};

// The wizard opens when the shared data arrives (first reply, a refresh that changed it, an unlock, a
// Clear everything), not after this phone's own edits. Once open it stays open until Start or Skip setup.
function maybeOpenWizard() {
  if (readOnly() || ui.wizard || !shouldShowWizard({ state, status: ui.sync.status, skipped: ui.skipped })) return;
  ui.wizard = { step: 1 };
  ui.errors = {};
  ui.focus = 'wizard-heading';
  announce(`${SETUP.step(1, WIZARD_STEPS)}. ${SETUP.playersTitle}`);
}

function commit(next) {
  if (readOnly()) return; // the open view never changes data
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

// Compares rankings by content, so the key does not depend on property order.
const rankingKey = (ranking) =>
  JSON.stringify(ranking && [ranking.players.map((p) => [p.participantId, p.place]), ranking.didNotPlay]);

// New shared data arrived while the ranking screen is open (spec 012 item 14). If this game's saved ranking is the
// same, the draft stays (players deleted elsewhere leave it, players added elsewhere wait under "Did not play").
// If it changed, the draft is dropped, the screen shows the new ranking and the 007 message shows.
function reconcileRankingScreen() {
  const open = ui.ranking;
  if (!state.activities.some((a) => a.id === open.gameId)) {
    ui.ranking = null; // the game view then says that the game no longer exists
    return;
  }
  const saved = rankingForActivity(state, open.gameId);
  if (rankingKey(saved) === open.base) {
    open.draft = reconcileDraft(open.draft, state.participants);
    return;
  }
  const draft = createDraft(state.participants, saved);
  ui.ranking = { ...open, draft, initial: JSON.stringify(draft), base: rankingKey(saved) };
  ui.sync.notice = 'conflict';
  announce('');
}
// The phone went back to the open view (Lock admin, or the code changed): nothing that changes data stays open.
function becameReadOnly() {
  closeDialogs();
  hideToast();
  ui.wizard = null;
  ui.ranking = null;
  ui.editPlayers = false;
  ui.editGames = false;
  ui.renameGame = null;
  ui.swipeOpen = null;
  ui.errors = {};
  ui.drafts = {};
  if (ui.tab === 'expenses') ui.tab = 'top';
  announce('');
}

function onSyncChange({ state: next, status, notice }) {
  clearTimeout(savingTimer);
  savingTimer = null;
  ui.sync.saving = false;
  const firstReply = ui.sync.status === null;
  // Reaching the server after the first reply failed (offline) counts as the data arriving too.
  const reached = (ui.sync.status === null || ui.sync.status === 'offline') && status !== 'offline';
  ui.sync.status = status;
  if (notice) {
    ui.sync.notice = notice;
    hideToast(); // its change was not saved, so Undo no longer applies
  }
  if (next) {
    replacedByRefresh ||= JSON.stringify(next) !== JSON.stringify(state);
    state = next;
    ui.saveFailed = !saveState(storage, state);
    if (ui.ranking) reconcileRankingScreen();
  }
  if (readOnly() !== ui.readOnly) {
    ui.readOnly = readOnly();
    if (ui.readOnly) becameReadOnly();
  }
  if (notice === 'conflict' && ui.wizard) {
    ui.wizard = null; // the app shows the shared data
    announce('');
  }
  if (next || firstReply || reached) maybeOpenWizard();
  if (locked && !ui.readOnly) openApp();
  else if (next || firstReply || reached) render();
  renderSync();
}

const syncer = createSync({
  fetchFn: (url, init) => fetch(url, init),
  storage,
  getState: () => state,
  onChange: onSyncChange,
});
ui.readOnly = readOnly();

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

// "Lock admin": the code and the expenses leave this phone, and it shows scores only.
async function lockAdmin() {
  if (ui.sync.busy) return;
  ui.sync.busy = 'refreshing';
  ui.sync.notice = null;
  renderSync();
  await syncer.lockAdmin();
  ui.sync.busy = null;
  ui.sync.live = OPEN.lockedLive;
  renderSync();
}

function render() {
  if (locked) return;
  if (!isSetupEmpty(state)) ui.skipped = false;
  // A phone with no data, or with no code, waits for the first reply before it draws anything: a phone that joins a
  // set-up group never flashes the wizard, and a local-only phone never shows its data without the expenses.
  const waiting = ui.sync.status === null && !ui.wizard && (isSetupEmpty(state) || ui.readOnly);
  document.body.classList.toggle('setup', waiting || ui.wizard !== null);
  if (waiting) {
    app.replaceChildren();
    return;
  }
  const views = {
    top: topListView,
    games: ui.ranking ? rankingView : ui.gameId ? gameView : gamesView,
    players: playersView,
    expenses: expensesView,
  };
  if (ui.readOnly && ui.tab === 'expenses') ui.tab = 'top';
  const view = ui.wizard ? wizardView : views[ui.tab];
  const scrollY = ui.ranking && !ui.wizard ? window.scrollY : 0; // the ranking screen is drawn again on every change
  // The open view only ever draws the public part, whatever is in `state`.
  app.replaceChildren(view({ state: ui.readOnly ? toPublicState(state) : state, ui, actions }));
  if (scrollY > 0) window.scrollTo(0, scrollY);
  for (const tab of tabs) {
    tab.hidden = ui.readOnly && tab.dataset.tab === 'expenses';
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
    celebrate();
    ui.highlight = result.item.id;
    if (ui.wizard) {
      const count = kind === 'player' ? state.participants.length : state.activities.length;
      announce(SETUP.addedLive(result.item.name, count, kind));
    }
  }
  ui.focus = `${kind}-name`;
  render();
}

const nameOf = (list, id) => list.find((x) => x.id === id)?.name ?? '';

// Says "<name>, place <p> of <N>, <points> points" for a row of the ranking screen.
function announceRow(id) {
  const rows = scorePlayers(draftPlayers(ui.ranking.draft));
  const row = rows.find((r) => r.participantId === id);
  announce(RANKING.placeLive(nameOf(state.participants, id), row.place, rows.length, row.total));
}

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
    ui.ranking = null;
    ui.swipeOpen = null;
    ui.editPlayers = false;
    ui.editGames = false;
    ui.renameGame = null;
    ui.errors = {};
    ui.focus = focus;
    window.scrollTo(0, 0);
    render();
  },
  openAddMenu() {
    openAddMenu({
      onPlayer: () => actions.goTab('players', 'player-name'),
      onGame: () => actions.goTab('games', 'game-name'),
    });
  },

  // Step 1 -> 2, or Start. Blocked (shown as a message on the field) until the step has what it needs.
  wizardNext() {
    const blocker = wizardBlocker(ui.wizard.step, state);
    if (blocker) {
      const kind = blocker === 'players' ? 'player' : 'game';
      ui.wizard.step = blocker === 'players' ? 1 : ui.wizard.step;
      ui.errors = { [kind]: { code: 'need', name: '' } };
      ui.focus = `${kind}-name`;
      render();
      return;
    }
    if (ui.wizard.step === 1) {
      ui.wizard.step = 2;
      ui.errors = {};
      ui.focus = 'game-name';
      window.scrollTo(0, 0);
      announce(`${SETUP.step(2, WIZARD_STEPS)}. ${SETUP.gamesTitle}`);
      render();
      return;
    }
    actions.leaveWizard('games');
  },
  wizardBack() {
    ui.wizard.step = 1;
    ui.errors = {};
    ui.focus = 'player-name';
    window.scrollTo(0, 0);
    announce(`${SETUP.step(1, WIZARD_STEPS)}. ${SETUP.playersTitle}`);
    render();
  },
  skipSetup: () => actions.leaveWizard('top'),
  // Start lands on Games, Skip setup on the Top list. Whatever was added stays.
  leaveWizard(tab) {
    ui.wizard = null;
    announce('');
    ui.skipped = true;
    actions.goTab(tab);
    const heading = app.querySelector('h1');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus();
  },

  // A game with no ranking opens the ranking screen at once (needs 2 players); a ranked game opens its result.
  openGame(id) {
    if (!ui.readOnly && !rankingForActivity(state, id) && state.participants.length >= MIN_RANKED) {
      actions.openRanking(id, 'list');
      return;
    }
    ui.gameId = id;
    window.scrollTo(0, 0);
    render();
  },
  closeGame() {
    ui.gameId = null;
    ui.ranking = null;
    window.scrollTo(0, 0);
    render();
  },

  // from: 'list' (Cancel goes back to the Games list) or 'game' (Cancel goes back to the game view).
  openRanking(gameId, from) {
    const saved = rankingForActivity(state, gameId);
    const draft = createDraft(state.participants, saved);
    hideToast(); // Undo of an earlier save would not fit the draft any more
    ui.gameId = gameId;
    ui.ranking = { gameId, draft, initial: JSON.stringify(draft), base: rankingKey(saved), from };
    ui.focus = 'ranking-heading';
    announce('');
    window.scrollTo(0, 0);
    render();
  },
  setPlayed(id, played) {
    ui.ranking.draft = setPlayed(ui.ranking.draft, id, played, state.participants);
    const count = ui.ranking.draft.rows.length;
    const name = nameOf(state.participants, id);
    announce(played ? RANKING.addedLive(name, count) : RANKING.removedLive(name, count));
    ui.focus = `played-${id}`;
    render();
  },
  moveRow(id, delta) {
    const { draft } = ui.ranking;
    const from = draft.rows.findIndex((r) => r.participantId === id);
    if (from + delta < 0 || from + delta >= draft.rows.length) {
      announce(RANKING.edge(nameOf(state.participants, id), delta < 0));
      return;
    }
    ui.ranking.draft = moveRow(draft, id, delta);
    announceRow(id);
    ui.focus = `${delta < 0 ? 'up' : 'down'}-${id}`;
    render();
  },
  dropRow(id, toIndex) {
    ui.ranking.draft = moveRowTo(ui.ranking.draft, id, toIndex);
    announceRow(id);
    ui.focus = `up-${id}`;
    render();
  },
  setTied(id, tied) {
    ui.ranking.draft = setTied(ui.ranking.draft, id, tied);
    const name = nameOf(state.participants, id);
    const row = scorePlayers(draftPlayers(ui.ranking.draft)).find((r) => r.participantId === id);
    announce(tied ? RANKING.tieOn(name, row.place) : RANKING.tieOff(name, row.place));
    ui.focus = `tie-${id}`;
    render();
  },
  cancelRanking() {
    const { draft, initial } = ui.ranking;
    if (JSON.stringify(draft) === initial) return actions.leaveRanking();
    openDiscardDialog({ onThrow: actions.leaveRanking });
  },
  leaveRanking() {
    const { gameId, from } = ui.ranking;
    ui.ranking = null;
    announce('');
    if (from === 'list') ui.gameId = null;
    else ui.focus = rankingForActivity(state, gameId) ? 'change-ranking' : 'rank-button';
    window.scrollTo(0, 0);
    render();
  },
  saveRanking() {
    const { gameId, draft } = ui.ranking;
    if (!canSaveDraft(draft)) return;
    const ranking = draftToRanking(draft, gameId);
    const result = saveRanking(state, gameId, ranking);
    if (!result.ok) return;
    const winners = ranking.players.filter((p) => p.place === 1).map((p) => nameOf(state.participants, p.participantId));
    commit(result.state);
    ui.ranking = null;
    ui.highlight = gameId;
    ui.focus = 'change-ranking';
    announce('');
    window.scrollTo(0, 0);
    render();
    showToast(`${RANKING.saved(nameOf(state.activities, gameId))} ${winnerQuip(winners)}`, undoer(result.undo));
    celebrate(true);
  },
  removeRanking(gameId) {
    const result = removeRanking(state, gameId);
    if (!result.ok) return;
    commit(result.state);
    ui.focus = 'rank-button';
    render();
    showToast(RANKING.removed(nameOf(state.activities, gameId)), undoer(result.undo));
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
    showToast(deletedPlayerMessage(participant.name, result.rankingCount, result.expenseCount), () => {
      commit(applyUndo(state, undo));
      ui.highlight = participant.id;
      render();
    });
  },

  toggleEditGames() {
    ui.editGames = !ui.editGames;
    ui.renameGame = null;
    ui.swipeOpen = null;
    ui.focus = 'edit-games';
    render();
  },

  startRenameGame(gameId) {
    const game = state.activities.find((a) => a.id === gameId);
    if (!game) return;
    ui.renameGame = { id: gameId, draft: game.name, error: null };
    ui.swipeOpen = null;
    ui.focus = 'rename-field';
    render();
  },
  cancelRenameGame() {
    const id = ui.renameGame?.id;
    ui.renameGame = null;
    ui.focus = id ? `rename-${id}` : null;
    render();
  },
  saveRenameGame(raw) {
    const { id } = ui.renameGame;
    const result = renameActivity(state, id, raw);
    if (!result.ok && result.error === 'missing') {
      // The game was deleted on another phone.
      ui.renameGame = null;
      ui.focus = 'edit-games';
      return render();
    }
    if (!result.ok) {
      ui.renameGame = { id, draft: raw, error: { code: result.error, name: normalizeName(raw) } };
      ui.focus = 'rename-field';
      return render();
    }
    ui.renameGame = null;
    ui.focus = `rename-${id}`;
    if (result.unchanged) return render();
    commit(result.state);
    ui.highlight = id;
    render();
    const to = state.activities.find((a) => a.id === id).name;
    showToast(DELETE_GAME.renamed(result.oldName, to), () => {
      commit(applyUndo(state, result.undo));
      ui.highlight = id;
      render();
    });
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
    showToast(deletedGameMessage(activity.name, result.ranked), () => {
      commit(applyUndo(state, undo));
      ui.highlight = activity.id;
      render();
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
        celebrate();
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
        ui.skipped = false;
        maybeOpenWizard(); // only when everything was cleared
        actions.goTab('top', ui.wizard ? 'wizard-heading' : null);
      },
    });
  },
};

for (const tab of tabs) tab.addEventListener('click', () => actions.goTab(tab.dataset.tab));
document.getElementById('sync-refresh').addEventListener('click', actions.refresh);
document.getElementById('sync-retry').addEventListener('click', actions.retry);
document.getElementById('sync-dismiss').addEventListener('click', actions.dismissNotice);
document.getElementById('sync-admin').addEventListener('click', () => (ui.readOnly ? showUnlock() : lockAdmin()));
// Coming back to the tab (for example after the phone was locked) loads the newest shared data.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refresh(false);
});
window.addEventListener('resize', renderSync);

initSnow(document.getElementById('snow-toggle'), storage);
initDisco(document.getElementById('header-img'));
initLock({ unlock: (typed) => syncer.unlock(typed), cancel: closeUnlock });

// A phone without a code draws nothing until the server has answered (or it knows it is offline).
render();
refresh(false);
