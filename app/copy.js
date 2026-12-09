// UI words in one place. Use these terms everywhere: Player, Game, Score, Top list.

export const TERMS = {
  player: 'Player',
  game: 'Game',
  score: 'Score',
  topList: 'Top list',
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
