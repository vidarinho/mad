// UI words in one place. Use these terms everywhere: Player, Game, Score, Top list.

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

// Words for the code screen (design 009). The word is "code": never password, PIN, log in or account.
export const LOCK = {
  title: 'Enter the code',
  titleNotSetUp: 'The app has no code yet',
  wrong: 'Wrong code.',
  empty: 'Type the code.',
  offline: 'No connection. Try again.',
  tooMany: 'Too many tries. Wait 15 minutes and try again.',
  changed: 'The group code has changed. Enter the new code.',
  notSetUp: 'The group code is not set up on the server.',
  checking: 'Checking...',
  show: 'Show',
  hide: 'Hide',
};

// Words for deleting a player (design 008). One word everywhere: Delete.
export const DELETE_PLAYER = {
  hint: 'Swipe a player left to delete, or tap Edit.',
  edit: 'Edit',
  done: 'Done',
  delete: 'Delete',
  label: (name) => `Delete ${name}`,
};

// "Deleted Kari." / "Deleted Kari and 3 scores." / "Deleted Kari, 3 scores and 2 expenses." Parts that are 0 are left out.
export function deletedPlayerMessage(name, scoreCount, expenseCount) {
  const parts = [];
  if (scoreCount > 0) parts.push(plural(scoreCount, 'score'));
  if (expenseCount > 0) parts.push(plural(expenseCount, 'expense'));
  if (parts.length === 0) return `Deleted ${name}.`;
  const last = parts.pop();
  return `Deleted ${[name, ...parts].join(', ')} and ${last}.`;
}

// Words for deleting a game. Same words as for players.
export const DELETE_GAME = {
  hint: 'Swipe a game left to delete, or tap Edit.',
  edit: DELETE_PLAYER.edit,
  done: DELETE_PLAYER.done,
  delete: DELETE_PLAYER.delete,
  label: (name) => `Delete ${name}`,
};

// "Deleted Darts." / "Deleted Darts and 1 score." / "Deleted Darts and 3 scores."
export const deletedGameMessage = (name, scoreCount) => deletedPlayerMessage(name, scoreCount, 0);
