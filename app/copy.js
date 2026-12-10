// UI words in one place. Use these terms everywhere: Player, Game, Score, Top list.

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
