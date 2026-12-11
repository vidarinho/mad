// UI words in one place. Use these terms everywhere: Player, Game, Ranking, Top list.

import { plural } from './format.js';

export const TERMS = {
  player: 'Player',
  game: 'Game',
  score: 'Score',
  topList: 'Top list',
  expense: 'Expense',
  sharer: 'sharer',
  paidInTotal: 'Paid in total',
  whoOwesWhom: 'Who owes whom',
};

export function nameError(kind, error, name) {
  if (error === 'need') return kind === 'player' ? SETUP.playersNeedError : SETUP.gamesNeedError;
  if (kind === 'player') {
    if (error === 'empty') return 'Write a name for the player.';
    if (error === 'too-long') return 'Use at most 24 characters.';
    return `There is already a player called ${name}. Add a last initial, like ${name} K.`;
  }
  if (error === 'empty') return 'Write a name for the game.';
  if (error === 'too-long') return 'Use at most 24 characters.';
  return `You already have a game called ${name}.`;
}

export function expenseError(field, code) {
  if (field === 'payer') return 'Pick who paid.';
  if (field === 'sharers') return 'Pick at least one player who shares this.';
  if (code === 'empty') return 'Write an amount.';
  if (code === 'not-positive') return 'The amount must be more than 0.';
  if (code === 'too-many-decimals') return 'Use at most 2 decimals, like 120.50.';
  if (code === 'too-large') return 'The most you can add is 99999.99 kr.';
  return 'Use numbers only, like 120.50.';
}

// Words for the shared storage bar and the New night confirm (design 007).
export const SYNC = {
  synced: 'Shared with the group',
  saving: 'Saving...',
  refreshing: 'Refreshing...',
  unsaved: 'Not saved for the group',
  offline: 'Offline – showing data saved on this phone',
  conflict: 'Someone else changed the data. Your last change was not saved. Please do it again.',
  refresh: 'Refresh',
  retry: 'Retry',
  retrying: 'Retrying...',
  dismiss: 'Got it',
  refreshedSame: 'Up to date.',
  refreshedNew: 'Updated.',
  newNightBody: 'This clears the data for everyone, on every phone. This cannot be undone.',
  newNightKeepDetail: 'Clears scores and expenses for everyone',
  newNightAllDetail: 'Clears players, games, scores and expenses for everyone',
};

// Words for the code screen (design 009, spec 015). The word is "code": never password, PIN, log in or account.
export const LOCK = {
  title: 'Unlock admin',
  wrong: 'Wrong code.',
  empty: 'Type the code.',
  offline: 'No connection. Try again.',
  tooMany: 'Too many tries. Wait 15 minutes and try again.',
  changed: 'The group code has changed. Unlock admin with the new code.',
  notSetUp: 'The group code is not set up on the server.',
  checking: 'Checking...',
  cancel: 'Cancel',
  show: 'Show',
  hide: 'Hide',
};

// Words for the open view (spec 015): scores only, no code needed. Admin is the phone with the code.
export const OPEN = {
  viewOnly: 'View only',
  unlockAdmin: 'Unlock admin',
  lockAdmin: 'Lock admin',
  lockedLive: 'Admin locked. This phone shows scores only.',
  noPlayers: 'Nobody has been added yet.',
  noGames: 'No games have been added yet.',
  noPoints: 'No points yet.',
  noRanking: 'This game has no ranking yet.',
};

// Words for deleting a player (design 008). One word everywhere: Delete.
export const DELETE_PLAYER = {
  hint: 'Swipe a player left to delete, or tap Edit.',
  edit: 'Edit',
  done: 'Done',
  delete: 'Delete',
  label: (name) => `Delete ${name}`,
};

// "Deleted Kari." / "Deleted Kari from 3 rankings." / "Deleted Kari from 3 rankings and 2 expenses." Parts that are 0 are left out.
export function deletedPlayerMessage(name, rankingCount, expenseCount) {
  const from = rankingCount > 0 ? `${name} from ${plural(rankingCount, 'ranking')}` : name;
  return expenseCount > 0 ? `Deleted ${from} and ${plural(expenseCount, 'expense')}.` : `Deleted ${from}.`;
}

// Words for deleting a game. Same words as for players.
export const DELETE_GAME = {
  hint: 'Swipe a game left to delete, or tap Edit to rename or delete.',
  edit: DELETE_PLAYER.edit,
  done: DELETE_PLAYER.done,
  delete: DELETE_PLAYER.delete,
  label: (name) => `Delete ${name}`,
  rename: 'Rename',
  renameLabel: (name) => `Rename ${name}`,
  renameField: (name) => `New name for ${name}`,
  save: 'Save',
  cancel: 'Cancel',
  renamed: (from, to) => `Renamed ${from} to ${to}.`,
};

// "Deleted Darts." / "Deleted Darts and its ranking."
export const deletedGameMessage = (name, ranked) => (ranked ? `Deleted ${name} and its ranking.` : `Deleted ${name}.`);

// Words for ranking a game (design 012). "Rank" is the verb; "Place" is the position; "Points" includes the bonus.
export const RANKING = {
  resultsTitle: (n) => `Results (${n})`,
  noRankingTitle: 'No ranking yet',
  noRankingBody: 'Put the players in order to give points.',
  needTwoBody: 'Add at least 2 players to rank this game.',
  rankButton: 'Rank players',
  change: 'Change ranking',
  remove: 'Remove ranking',
  screenTitle: (game) => `Rank ${game}`,
  cancel: 'Cancel',
  hint: 'Put the players in order, best first. Drag the handle, or use the arrow buttons.',
  whoPlayed: (n, total) => `Who played (${n} of ${total})`,
  order: 'Order',
  played: (name) => `${name} played`,
  moveUp: (name) => `Move ${name} up`,
  moveDown: (name) => `Move ${name} down`,
  sameAbove: 'Same place as above',
  samePlaceAs: (name) => `Same place as ${name}`,
  save: 'Save ranking',
  nobodyTicked: 'Nobody ticked. Tick the players who played.',
  needTwo: 'Tick at least 2 players to save.',
  didNotPlay: (names) => `Did not play: ${names.join(', ')}`,
  placeWord: 'Place',
  pointsLine: (row) => {
    const base = row.bonus > 0 ? `${plural(row.points, 'point')} + ${row.bonus} bonus` : plural(row.points, 'point');
    return row.shared ? `${base}, shared` : base;
  },
  saved: (game) => `Saved ranking for ${game}.`,
  removed: (game) => `Removed ranking for ${game}.`,
  discardTitle: 'Throw away this ranking?',
  discardBody: 'Your changes to the order will be lost.',
  discardKeep: 'Keep ranking',
  discardThrow: 'Throw away',
  ranked: 'Ranked',
  notRanked: 'Not ranked',
  topHint: 'No points yet. Open Games and rank a game.',
  addedLive: (name, count) => `${name} added at the bottom. ${plural(count, 'player')}.`,
  removedLive: (name, count) => `${name} removed from the order. ${plural(count, 'player')}.`,
  placeLive: (name, place, count, total) => `${name}, place ${place} of ${count}, ${plural(total, 'point')}`,
  tieOn: (name, place) => `${name} now shares place ${place}.`,
  tieOff: (name, place) => `${name} no longer shares a place. Now place ${place}.`,
  edge: (name, first) => `${name} is already ${first ? 'first' : 'last'}.`,
};

// Words for the setup wizard and the Add menu (design 011). The wizard is "Set up" in the UI, never "wizard".
export const SETUP = {
  step: (n, total) => `Step ${n} of ${total}`,
  skip: 'Skip setup',
  playersTitle: 'Who is playing?',
  playersHint: 'Add everyone playing tonight. You can add more later.',
  playersNeed: 'Add at least 1 player, or skip setup.',
  playersNeedError: 'Add at least one player to continue.',
  gamesTitle: 'What are you playing?',
  gamesHint: 'Add the games for tonight, like Darts or Pool. You can add more later.',
  gamesNeed: 'Add at least 1 game to start, or skip setup.',
  gamesNeedError: 'Add at least one game to start.',
  added: (n) => `Added (${n})`,
  addedLive: (name, count, kind) => `Added ${name}. ${plural(count, kind)}.`,
  next: 'Next',
  back: 'Back',
  start: 'Start',
  addButton: 'Add',
  menuTitle: 'Add',
  menuPlayer: 'Add player',
  menuGame: 'Add game',
  menuClose: 'Close',
};
