// Builds the screens from the state. DOM only; all rules live in the pure modules.

import { h } from './dom.js';
import { nameError } from './copy.js';
import { plural, relativeTime } from './format.js';
import {
  computeLeaderboard,
  entriesForActivity,
  participantActivityTotal,
  participantTotal,
} from './leaderboard.js';
import { canRecordPoints, MAX_NAME_LENGTH } from './model.js';

const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });

function emptyState(heading, body, button) {
  return h(
    'div',
    { class: 'empty' },
    h('h2', {}, heading),
    h('p', {}, body),
    button && h('button', { type: 'button', class: 'btn primary', onclick: button.onClick }, button.label),
  );
}

function addForm({ kind, label, placeholder, button, ui, onSubmit }) {
  const error = ui.errors[kind];
  const inputId = `${kind}-name`;
  const errorId = `${kind}-error`;
  const input = h('input', {
    id: inputId,
    type: 'text',
    class: 'field',
    maxlength: MAX_NAME_LENGTH,
    placeholder,
    autocomplete: 'off',
    autocapitalize: 'words',
    enterkeyhint: 'done',
    'data-focus': inputId,
    'aria-invalid': error ? 'true' : false,
    'aria-describedby': error ? errorId : false,
    oninput: (e) => {
      ui.drafts[kind] = e.target.value;
    },
  });
  input.value = ui.drafts[kind] ?? '';
  return h(
    'form',
    {
      class: 'add-form',
      novalidate: true,
      onsubmit: (e) => {
        e.preventDefault();
        onSubmit(input.value);
      },
    },
    h('label', { for: inputId }, label),
    h('div', { class: 'add-row' }, input, h('button', { type: 'submit', class: 'btn primary' }, button)),
    error && h('p', { id: errorId, class: 'error', role: 'alert' }, nameError(kind, error.code, error.name)),
  );
}

function missingNotice(state) {
  const needs = [];
  if (state.participants.length === 0) needs.push('a player');
  if (state.activities.length === 0) needs.push('a game');
  return h('p', { class: 'notice', role: 'status' }, `Add ${needs.join(' and ')} before you can record scores.`);
}

export function topListView({ state, actions }) {
  const rows = computeLeaderboard(state);
  const title = h('h1', { class: 'page-title' }, 'Top list');
  const notice = !canRecordPoints(state) && missingNotice(state);
  if (rows.length === 0) {
    return h(
      'section',
      {},
      title,
      notice,
      emptyState('No players yet', 'Add the people playing tonight to start the top list.', {
        label: 'Add players',
        onClick: () => actions.goTab('players', 'player-name'),
      }),
    );
  }
  const hint =
    !notice &&
    state.entries.length === 0 &&
    h(
      'p',
      { class: 'hint' },
      'No scores yet. Open Games to add points. ',
      h('button', { type: 'button', class: 'link', onclick: () => actions.goTab('games') }, 'Go to Games'),
    );
  return h(
    'section',
    {},
    title,
    notice,
    hint,
    h(
      'ol',
      { class: 'rows' },
      rows.map((row) =>
        h(
          'li',
          {
            class: `row rank-row${row.rank === 1 ? ' first' : ''}`,
            'aria-label': `${row.rank}. ${row.name}, ${plural(row.total, 'point')}`,
          },
          h('span', { class: 'rank', 'aria-hidden': 'true' }, row.rank),
          h('span', { class: 'name', 'aria-hidden': 'true' }, row.name),
          h('span', { class: 'points', 'aria-hidden': 'true' }, row.total),
        ),
      ),
    ),
  );
}

export function gamesView({ state, ui, actions }) {
  const games = [...state.activities].reverse();
  return h(
    'section',
    {},
    h('h1', { class: 'page-title' }, 'Games'),
    addForm({
      kind: 'game',
      label: 'Game name',
      placeholder: 'Game name, e.g. Darts',
      button: 'Add game',
      ui,
      onSubmit: actions.addGame,
    }),
    games.length === 0
      ? emptyState('No games yet', 'Add what you are playing, like Darts or Pool.')
      : h(
          'ul',
          { class: 'rows' },
          games.map((game) => {
            const count = entriesForActivity(state, game.id).length;
            return h(
              'li',
              {},
              h(
                'button',
                { type: 'button', class: `row row-button${ui.highlight === game.id ? ' new' : ''}`, onclick: () => actions.openGame(game.id) },
                h('span', { class: 'name' }, game.name),
                h('span', { class: 'muted' }, count === 0 ? 'No scores' : plural(count, 'score')),
                h('span', { class: 'chevron', 'aria-hidden': 'true' }, '›'),
              ),
            );
          }),
        ),
  );
}

export function gameView({ state, ui, actions }) {
  const game = state.activities.find((a) => a.id === ui.gameId);
  if (!game) {
    return h(
      'section',
      {},
      emptyState('This game no longer exists', '', { label: 'Back to games', onClick: actions.closeGame }),
    );
  }
  const names = new Map(state.participants.map((p) => [p.id, p.name]));
  const players = [...state.participants].sort(byName);
  const scores = entriesForActivity(state, game.id).filter((e) => names.has(e.participantId)).reverse();
  const now = Date.now();

  const addPoints =
    players.length === 0
      ? emptyState('Add players first', 'Scores need a player.', {
          label: 'Go to Players',
          onClick: () => actions.goTab('players', 'player-name'),
        })
      : h(
          'ul',
          { class: 'rows' },
          players.map((p) => {
            const total = participantActivityTotal(state, p.id, game.id);
            return h(
              'li',
              {},
              h(
                'button',
                {
                  type: 'button',
                  class: 'row row-button',
                  'aria-label': `Add points for ${p.name}, ${total} in ${game.name}`,
                  onclick: () => actions.openAddPoints(game.id, p.id),
                },
                h('span', { class: 'name' }, p.name),
                h('span', { class: 'points', 'aria-hidden': 'true' }, total),
              ),
            );
          }),
        );

  const scoreList =
    scores.length === 0
      ? h('p', { class: 'hint' }, 'No scores yet. Tap a player to add points.')
      : h(
          'ul',
          { class: 'rows' },
          scores.map((s) =>
            h(
              'li',
              {},
              h(
                'button',
                {
                  type: 'button',
                  class: `row row-button${ui.highlight === s.id ? ' new' : ''}`,
                  'aria-label': `Edit score: ${names.get(s.participantId)}, ${plural(s.points, 'point')}, ${relativeTime(s.createdAt, now)}`,
                  onclick: () => actions.openEditScore(s.id),
                },
                h(
                  'span',
                  { class: 'name stack', 'aria-hidden': 'true' },
                  h('span', {}, names.get(s.participantId)),
                  h('span', { class: 'muted' }, relativeTime(s.createdAt, now)),
                ),
                h('span', { class: 'points', 'aria-hidden': 'true' }, s.points),
              ),
            ),
          ),
        );

  return h(
    'section',
    {},
    h(
      'div',
      { class: 'topbar' },
      h('button', { type: 'button', class: 'btn back', onclick: actions.closeGame }, '‹ Games'),
      h('h1', { class: 'page-title' }, game.name),
    ),
    h('h2', { class: 'section-title' }, 'Add points'),
    addPoints,
    h('h2', { class: 'section-title' }, 'Scores in this game'),
    scoreList,
  );
}

export function playersView({ state, ui, actions }) {
  const players = [...state.participants].sort(byName);
  const canClear = state.participants.length + state.activities.length + state.entries.length > 0;
  return h(
    'section',
    {},
    h('h1', { class: 'page-title' }, 'Players'),
    players.length > 0 && h('p', { class: 'muted count' }, plural(players.length, 'player')),
    addForm({
      kind: 'player',
      label: 'Player name',
      placeholder: 'Player name',
      button: 'Add player',
      ui,
      onSubmit: actions.addPlayer,
    }),
    players.length === 0
      ? emptyState('No players yet', 'Add everyone who is playing. You can add more later.')
      : h(
          'ul',
          { class: 'rows' },
          players.map((p) =>
            h(
              'li',
              { class: `row${ui.highlight === p.id ? ' new' : ''}` },
              h('span', { class: 'name' }, p.name),
              h('span', { class: 'muted' }, `${participantTotal(state, p.id)} pts`),
            ),
          ),
        ),
    canClear &&
      h(
        'div',
        { class: 'new-night' },
        h('button', { type: 'button', class: 'btn destructive', onclick: actions.newNight }, 'New night'),
      ),
  );
}
