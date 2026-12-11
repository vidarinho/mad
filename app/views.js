// Builds the screens from the state. DOM only; all rules live in the pure modules.

import { h } from './dom.js';
import { DELETE_GAME, DELETE_PLAYER, nameError, OPEN, RANKING, SETUP } from './copy.js';
import { computeSettlement, expenseTitle, formatAmount, paidTotals } from './expenses.js';
import { plural } from './format.js';
import { snailRank } from './fx.js';
import { computeLeaderboard, gameResult, participantTotal, rankingForActivity } from './leaderboard.js';
import { canRecordPoints, MAX_NAME_LENGTH } from './model.js';
import { attachRankDrag } from './drag.js';
import { canSaveDraft, draftPlayers, MIN_RANKED, scorePlayers } from './ranking.js';
import { attachSwipeRows } from './swipe.js';
import { WIZARD_STEPS, wizardBlocker } from './setup.js';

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
  return h('p', { class: 'notice', role: 'status' }, `Add ${needs.join(' and ')} before you can rank games.`);
}

// ui.readOnly (spec 015): the open view has no control that changes data.
export function topListView({ state, ui, actions }) {
  const rows = computeLeaderboard(state);
  const title = h(
    'div',
    { class: 'topbar' },
    h('h1', { class: 'page-title' }, 'Top list'),
    !ui.readOnly &&
      h(
        'button',
        { type: 'button', class: 'btn text edit-toggle', 'data-focus': 'add-menu', onclick: actions.openAddMenu },
        h('span', { 'aria-hidden': 'true' }, '+ '),
        SETUP.addButton,
      ),
  );
  const notice = !ui.readOnly && !canRecordPoints(state) && missingNotice(state);
  if (rows.length === 0) {
    return h(
      'section',
      {},
      title,
      notice,
      ui.readOnly
        ? emptyState('No players yet', OPEN.noPlayers)
        : emptyState('No players yet', 'Add the people playing tonight to start the top list.', {
            label: 'Add players',
            onClick: () => actions.goTab('players', 'player-name'),
          }),
    );
  }
  const snail = snailRank(rows);
  const hint =
    !notice &&
    state.rankings.length === 0 &&
    h(
      'p',
      { class: 'hint' },
      `${ui.readOnly ? OPEN.noPoints : RANKING.topHint} `,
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
          h(
            'span',
            { class: 'name', 'aria-hidden': 'true' },
            row.name,
            row.rank === 1 && row.total > 0 && h('span', { class: 'badge crown' }, '\u{1F451}'),
            row.rank === snail && h('span', { class: 'badge snail' }, '\u{1F40C}'),
          ),
          h('span', { class: 'points', 'aria-hidden': 'true' }, row.total),
        ),
      ),
    ),
  );
}

// The setup wizard (011): step 1 players, step 2 games. Every add is saved at once, like on the tabs.
export function wizardView({ state, ui, actions }) {
  const step = ui.wizard.step;
  const players = step === 1;
  const kind = players ? 'player' : 'game';
  const items = players ? state.participants : state.activities;
  const blocker = wizardBlocker(step, state);
  const blocked = blocker !== null;
  const needId = 'wizard-need';
  const next = h(
    'button',
    {
      type: 'button',
      class: `btn primary big${blocked ? ' is-disabled' : ''}`,
      'aria-disabled': blocked ? 'true' : false,
      'aria-describedby': blocked ? needId : false,
      onclick: actions.wizardNext,
    },
    players ? SETUP.next : SETUP.start,
  );
  return h(
    'section',
    { class: 'wizard' },
    h(
      'div',
      { class: 'topbar' },
      h('p', { class: 'muted step-text' }, SETUP.step(step, WIZARD_STEPS)),
      h('button', { type: 'button', class: 'btn text', onclick: actions.skipSetup }, SETUP.skip),
    ),
    h(
      'div',
      { class: 'progress', 'aria-hidden': 'true' },
      Array.from({ length: WIZARD_STEPS }, (_, i) => h('span', { class: i < step ? 'on' : '' })),
    ),
    h(
      'h1',
      { class: 'page-title', tabindex: '-1', 'data-focus': 'wizard-heading' },
      players ? SETUP.playersTitle : SETUP.gamesTitle,
    ),
    h('p', { class: 'hint' }, players ? SETUP.playersHint : SETUP.gamesHint),
    addForm({
      kind,
      label: players ? 'Player name' : 'Game name',
      placeholder: players ? 'Player name' : 'Game name, e.g. Darts',
      button: players ? 'Add player' : 'Add game',
      ui,
      onSubmit: players ? actions.addPlayer : actions.addGame,
    }),
    items.length > 0 && [
      h('p', { class: 'muted', id: 'wizard-added' }, SETUP.added(items.length)),
      h(
        'ul',
        { class: 'name-chips', 'aria-labelledby': 'wizard-added' },
        items.map((item) => h('li', { class: `name-chip${ui.highlight === item.id ? ' new' : ''}` }, item.name)),
      ),
    ],
    blocked && h('p', { class: 'muted wizard-need', id: needId }, blocker === 'players' ? SETUP.playersNeed : SETUP.gamesNeed),
    h(
      'div',
      { class: 'wizard-footer' },
      !players && h('button', { type: 'button', class: 'btn secondary', onclick: actions.wizardBack }, SETUP.back),
      next,
    ),
  );
}

export function gamesView({ state, ui, actions }) {
  const games = [...state.activities].reverse();
  // The open row can be gone after a refresh from another phone.
  if (ui.swipeOpen && !games.some((g) => g.id === ui.swipeOpen)) ui.swipeOpen = null;
  const editing = !ui.readOnly && games.length > 0 && ui.editGames === true;
  const list =
    games.length > 0 &&
    swipeList(
      ui,
      editing,
      games.map((game) => {
        const ranked = rankingForActivity(state, game.id) !== null;
        const cls = `row swipe-front${ui.highlight === game.id ? ' new' : ''}`;
        const parts = [
          h('span', { class: 'name' }, game.name),
          h('span', { class: 'muted' }, ranked ? RANKING.ranked : RANKING.notRanked),
          h('span', { class: 'chevron', 'aria-hidden': 'true' }, '›'),
        ];
        // In edit mode a row tap does nothing, so the front is not a button then.
        let front;
        if (editing && ui.renameGame?.id === game.id) front = renameRow(game, ui, actions);
        else if (editing) {
          // In edit mode the status and chevron give way to a Rename button.
          parts.splice(
            1,
            2,
            h(
              'button',
              {
                type: 'button',
                class: 'btn text rename-button',
                'aria-label': DELETE_GAME.renameLabel(game.name),
                'data-focus': `rename-${game.id}`,
                onclick: () => actions.startRenameGame(game.id),
              },
              DELETE_GAME.rename,
            ),
          );
          front = h('div', { class: cls }, ...parts);
        } else {
          front = h('button', { type: 'button', class: `${cls} row-button`, onclick: () => actions.openGame(game.id) }, ...parts);
        }
        return swipeItem({
          id: game.id,
          open: ui.swipeOpen === game.id,
          label: DELETE_GAME.label(game.name),
          onDelete: ui.readOnly ? null : () => actions.deleteGame(game.id),
          front,
        });
      }),
      ui.readOnly,
    );
  return h(
    'section',
    {},
    h(
      'div',
      { class: 'topbar' },
      h('h1', { class: 'page-title' }, 'Games'),
      !ui.readOnly &&
        games.length > 0 &&
        h(
          'button',
          { type: 'button', class: 'btn text edit-toggle', 'data-focus': 'edit-games', onclick: actions.toggleEditGames },
          editing ? DELETE_GAME.done : DELETE_GAME.edit,
        ),
    ),
    !ui.readOnly &&
      addForm({
        kind: 'game',
        label: 'Game name',
        placeholder: 'Game name, e.g. Darts',
        button: 'Add game',
        ui,
        onSubmit: actions.addGame,
      }),
    games.length === 0
      ? emptyState('No games yet', ui.readOnly ? OPEN.noGames : 'Add what you are playing, like Darts or Pool.')
      : [!editing && !ui.readOnly && h('p', { class: 'muted hint-line' }, DELETE_GAME.hint), list],
  );
}

// A game row in rename mode (014): the name field with Save and Cancel. Escape cancels.
function renameRow(game, ui, actions) {
  const rename = ui.renameGame;
  const errorId = `rename-error-${game.id}`;
  const input = h('input', {
    type: 'text',
    class: 'field',
    maxlength: MAX_NAME_LENGTH,
    autocomplete: 'off',
    autocapitalize: 'words',
    enterkeyhint: 'done',
    'aria-label': DELETE_GAME.renameField(game.name),
    'data-focus': 'rename-field',
    'aria-invalid': rename.error ? 'true' : false,
    'aria-describedby': rename.error ? errorId : false,
    oninput: (e) => {
      rename.draft = e.target.value;
    },
    onkeydown: (e) => {
      if (e.key === 'Escape') actions.cancelRenameGame();
    },
  });
  input.value = rename.draft;
  return h(
    'form',
    {
      class: 'row swipe-front rename-form',
      novalidate: true,
      onsubmit: (e) => {
        e.preventDefault();
        actions.saveRenameGame(input.value);
      },
    },
    input,
    rename.error && h('p', { id: errorId, class: 'error', role: 'alert' }, nameError('game', rename.error.code, rename.error.name)),
    h(
      'div',
      { class: 'rename-actions' },
      h('button', { type: 'button', class: 'btn secondary', onclick: actions.cancelRenameGame }, DELETE_GAME.cancel),
      h('button', { type: 'submit', class: 'btn primary' }, DELETE_GAME.save),
    ),
  );
}

// One result row: place, name with the points line, total. Used by the game view.
function resultRow(row, highlight) {
  return h(
    'li',
    {
      class: `row rank-row${row.place === 1 ? ' first' : ''}${highlight ? ' new' : ''}`,
      'aria-label': `${RANKING.placeWord} ${row.place}, ${row.name}, ${plural(row.total, 'point')}`,
    },
    h('span', { class: 'rank', 'aria-hidden': 'true' }, row.place),
    h(
      'span',
      { class: 'name stack', 'aria-hidden': 'true' },
      h('span', { class: 'name-text' }, row.name),
      h('span', { class: 'muted' }, RANKING.pointsLine(row)),
    ),
    h('span', { class: 'points', 'aria-hidden': 'true' }, row.total),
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
  const result = gameResult(state, game.id);
  const canRank = !ui.readOnly && state.participants.length >= MIN_RANKED;

  let body;
  if (ui.readOnly && !result) {
    body = emptyState(RANKING.noRankingTitle, OPEN.noRanking);
  } else if (state.participants.length === 0) {
    body = emptyState('Add players first', 'A ranking needs players.', {
      label: 'Go to Players',
      onClick: () => actions.goTab('players', 'player-name'),
    });
  } else if (!result) {
    body = h(
      'div',
      { class: 'empty' },
      h('h2', {}, RANKING.noRankingTitle),
      h('p', {}, canRank ? RANKING.noRankingBody : RANKING.needTwoBody),
      canRank &&
        h(
          'button',
          { type: 'button', class: 'btn primary big', 'data-focus': 'rank-button', onclick: () => actions.openRanking(game.id, 'game') },
          RANKING.rankButton,
        ),
    );
  } else {
    body = [
      h(
        'div',
        { class: 'results-head' },
        h('h2', { class: 'section-title' }, RANKING.resultsTitle(result.rows.length)),
        !ui.readOnly &&
          h(
            'button',
            { type: 'button', class: 'btn text', 'data-focus': 'change-ranking', onclick: () => actions.openRanking(game.id, 'game') },
            RANKING.change,
          ),
      ),
      h('ol', { class: 'rows' }, result.rows.map((row) => resultRow(row, ui.highlight === game.id))),
      result.didNotPlay.length > 0 && h('p', { class: 'muted did-not-play' }, RANKING.didNotPlay(result.didNotPlay)),
      !ui.readOnly &&
        h(
          'div',
          { class: 'remove-ranking' },
          h('button', { type: 'button', class: 'btn destructive big', onclick: () => actions.removeRanking(game.id) }, RANKING.remove),
        ),
    ];
  }

  return h(
    'section',
    {},
    h(
      'div',
      { class: 'topbar' },
      h('button', { type: 'button', class: 'btn back', onclick: actions.closeGame }, '\u2039 Games'),
      h('h1', { class: 'page-title' }, game.name),
    ),
    body,
  );
}

// The SVG icons need the SVG namespace, which h() does not make.
function svgIcon(size, paths, { width = 2.5, fill = 'none' } = {}) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: String(size), height: String(size), 'aria-hidden': 'true', focusable: 'false' })) {
    svg.setAttribute(k, v);
  }
  for (const d of paths) {
    const path = document.createElementNS(ns, 'path');
    const attrs = fill === 'none'
      ? { d, fill: 'none', stroke: 'currentColor', 'stroke-width': String(width), 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
      : { d, fill };
    for (const [k, v] of Object.entries(attrs)) path.setAttribute(k, v);
    svg.append(path);
  }
  return svg;
}

const upIcon = () => svgIcon(24, ['M6 15l6-6 6 6']);
const downIcon = () => svgIcon(24, ['M6 9l6 6 6-6']);
const gripIcon = () =>
  svgIcon(24, ['M9 5.5h.01M15 5.5h.01M9 12h.01M15 12h.01M9 18.5h.01M15 18.5h.01'], { width: 3 });

// The ranking screen (design 012). ui.ranking = { gameId, draft, initial, from }. Every change re-draws the screen
// from the draft; the pure draft rules live in ranking.js.
export function rankingView({ state, ui, actions }) {
  const game = state.activities.find((a) => a.id === ui.ranking.gameId);
  if (!game) {
    return h(
      'section',
      {},
      emptyState('This game no longer exists', '', { label: 'Back to games', onClick: actions.closeGame }),
    );
  }
  const { draft } = ui.ranking;
  const names = new Map(state.participants.map((p) => [p.id, p.name]));
  const everyone = [...state.participants].sort(byName);
  const scored = scorePlayers(draftPlayers(draft));
  const count = draft.rows.length;
  const canSave = canSaveDraft(draft);

  const played = h(
    'ul',
    { class: 'rows played-list' },
    everyone.map((p) =>
      h(
        'li',
        {},
        h(
          'label',
          { class: 'row played-row' },
          h('input', {
            type: 'checkbox',
            class: 'played-box',
            checked: draft.rows.some((r) => r.participantId === p.id),
            'aria-label': RANKING.played(p.name),
            'data-focus': `played-${p.id}`,
            onchange: (e) => actions.setPlayed(p.id, e.target.checked),
          }),
          h('span', { class: 'name' }, p.name),
        ),
      ),
    ),
  );

  const order =
    count === 0
      ? h('p', { class: 'empty-order' }, RANKING.nobodyTicked)
      : h(
          'ol',
          { class: 'rank-list' },
          draft.rows.map((row, i) => {
            const name = names.get(row.participantId);
            const info = scored[i];
            const tied = i > 0 && row.tied;
            const move = (delta, label, icon) => {
              const blocked = i + delta < 0 || i + delta >= count;
              return h(
                'button',
                {
                  type: 'button',
                  class: `rank-move${blocked ? ' is-disabled' : ''}`,
                  'aria-label': label,
                  'aria-disabled': blocked ? 'true' : false,
                  'data-focus': `${delta < 0 ? 'up' : 'down'}-${row.participantId}`,
                  onclick: () => actions.moveRow(row.participantId, delta),
                },
                icon(),
              );
            };
            return h(
              'li',
              { class: `rank-item${tied ? ' is-tied' : ''}${info.place === 1 ? ' is-first' : ''}`, 'data-id': row.participantId },
              h(
                'div',
                { class: 'rank-main' },
                h('span', { class: 'rank' }, h('span', { class: 'sr-only' }, `${RANKING.placeWord} `), info.place),
                h(
                  'span',
                  { class: 'name stack' },
                  h('span', { class: 'name-text' }, name),
                  h('span', { class: 'muted' }, RANKING.pointsLine(info)),
                ),
                h('span', { class: 'points' }, info.total),
                move(-1, RANKING.moveUp(name), upIcon),
                move(1, RANKING.moveDown(name), downIcon),
                h('span', { class: 'rank-handle', 'aria-hidden': 'true' }, gripIcon()),
              ),
              i > 0 &&
                h(
                  'label',
                  { class: 'rank-tie' },
                  h('input', {
                    type: 'checkbox',
                    checked: tied,
                    'aria-label': RANKING.samePlaceAs(names.get(draft.rows[i - 1].participantId)),
                    'data-focus': `tie-${row.participantId}`,
                    onchange: (e) => actions.setTied(row.participantId, e.target.checked),
                  }),
                  h('span', {}, RANKING.sameAbove),
                ),
            );
          }),
        );
  if (count > 0) attachRankDrag(order, { onDrop: (id, toIndex) => actions.dropRow(id, toIndex) });

  return h(
    'section',
    { class: 'ranking' },
    h(
      'div',
      { class: 'topbar' },
      h('button', { type: 'button', class: 'btn back', 'data-focus': 'ranking-cancel', onclick: actions.cancelRanking }, RANKING.cancel),
      h('h1', { class: 'page-title', tabindex: '-1', 'data-focus': 'ranking-heading' }, RANKING.screenTitle(game.name)),
    ),
    h('p', { class: 'hint' }, RANKING.hint),
    h('h2', { class: 'section-title' }, RANKING.whoPlayed(count, everyone.length)),
    played,
    h('h2', { class: 'section-title' }, RANKING.order),
    order,
    h(
      'div',
      { class: 'sheet-actions rank-actions' },
      !canSave && h('p', { class: 'muted', id: 'rank-need' }, count === 0 ? RANKING.nobodyTicked : RANKING.needTwo),
      h(
        'button',
        {
          type: 'button',
          class: 'btn primary big',
          disabled: !canSave,
          'aria-describedby': canSave ? false : 'rank-need',
          onclick: actions.saveRanking,
        },
        RANKING.save,
      ),
    ),
  );
}

// The icons need the SVG namespace, which h() does not make.
function trashIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: '24', height: '24', 'aria-hidden': 'true', focusable: 'false' })) {
    svg.setAttribute(k, v);
  }
  const path = document.createElementNS(ns, 'path');
  for (const [k, v] of Object.entries({
    d: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2.5',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  })) {
    path.setAttribute(k, v);
  }
  svg.append(path);
  return svg;
}

// One row of a swipe list: the red Delete action under a front that slides left.
// The front is built by the caller (a plain row, or a button that opens something).
// Without onDelete (the open view) there is no Delete action under the front.
function swipeItem({ id, open, label, onDelete, front }) {
  return h(
    'li',
    { class: `swipe${open ? ' is-open' : ''}`, 'data-id': id },
    onDelete &&
      h(
        'div',
        { class: 'swipe-action' },
        h(
          'button',
          { type: 'button', class: 'swipe-delete', 'aria-label': label, 'data-focus': `delete-${id}`, onclick: onDelete },
          trashIcon(),
          h('span', {}, DELETE_PLAYER.delete),
        ),
      ),
    front,
  );
}

// The list that holds swipe rows, with the swipe listeners on it. One row is open at a time (ui.swipeOpen).
function swipeList(ui, editing, items, readOnly = false) {
  const list = h('ul', { class: `rows${editing ? ' editing' : ''}` }, items);
  if (readOnly) return list;
  attachSwipeRows(list, {
    getOpenId: () => ui.swipeOpen,
    setOpenId: (id) => {
      ui.swipeOpen = id;
    },
  });
  return list;
}

export function playersView({ state, ui, actions }) {
  const players = [...state.participants].sort(byName);
  const canClear = state.participants.length + state.activities.length + state.rankings.length + state.expenses.length > 0;
  // The open row can be gone after a refresh from another phone.
  if (ui.swipeOpen && !players.some((p) => p.id === ui.swipeOpen)) ui.swipeOpen = null;
  const editing = !ui.readOnly && players.length > 0 && ui.editPlayers === true;
  const list =
    players.length > 0 &&
    swipeList(
      ui,
      editing,
      players.map((p) =>
        swipeItem({
          id: p.id,
          open: ui.swipeOpen === p.id,
          label: DELETE_PLAYER.label(p.name),
          onDelete: ui.readOnly ? null : () => actions.deletePlayer(p.id),
          front: h(
            'div',
            { class: `row swipe-front${ui.highlight === p.id ? ' new' : ''}` },
            h('span', { class: 'name' }, p.name),
            h('span', { class: 'muted' }, `${participantTotal(state, p.id)} pts`),
          ),
        }),
      ),
      ui.readOnly,
    );
  return h(
    'section',
    {},
    h(
      'div',
      { class: 'topbar' },
      h('h1', { class: 'page-title' }, 'Players'),
      !ui.readOnly &&
        players.length > 0 &&
        h(
          'button',
          { type: 'button', class: 'btn text edit-toggle', 'data-focus': 'edit-players', onclick: actions.toggleEditPlayers },
          editing ? DELETE_PLAYER.done : DELETE_PLAYER.edit,
        ),
    ),
    players.length > 0 && h('p', { class: 'muted count' }, plural(players.length, 'player')),
    !ui.readOnly &&
      addForm({
        kind: 'player',
        label: 'Player name',
        placeholder: 'Player name',
        button: 'Add player',
        ui,
        onSubmit: actions.addPlayer,
      }),
    players.length === 0
      ? emptyState('No players yet', ui.readOnly ? OPEN.noPlayers : 'Add everyone who is playing. You can add more later.')
      : [!editing && !ui.readOnly && h('p', { class: 'muted hint-line' }, DELETE_PLAYER.hint), list],
    !ui.readOnly &&
      canClear &&
      h(
        'div',
        { class: 'new-night' },
        h('button', { type: 'button', class: 'btn destructive', onclick: actions.newNight }, 'New night'),
      ),
  );
}

// h() builds HTML elements; the check icon needs the SVG namespace.
function checkIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: '32', height: '32', 'aria-hidden': 'true', focusable: 'false' })) {
    svg.setAttribute(k, v);
  }
  const path = document.createElementNS(ns, 'path');
  for (const [k, v] of Object.entries({
    d: 'M5 12.5l4.5 4.5L19 7.5',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '3',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  })) {
    path.setAttribute(k, v);
  }
  svg.append(path);
  return svg;
}

function allSquare(hasExpenses) {
  return h(
    'div',
    { class: 'all-square', role: 'status' },
    checkIcon(),
    h(
      'div',
      {},
      h('p', { class: 'all-square-title' }, 'All square'),
      h('p', { class: 'muted' }, hasExpenses ? 'Nobody owes anyone anything.' : 'Add an expense to see who owes whom.'),
    ),
  );
}

export function expensesView({ state, ui, actions }) {
  const title = h('h1', { class: 'page-title' }, 'Expenses');
  if (state.participants.length === 0) {
    return h(
      'section',
      {},
      title,
      emptyState('No players yet', 'Add a player before you can record expenses.', {
        label: 'Add players',
        onClick: () => actions.goTab('players', 'player-name'),
      }),
    );
  }
  const players = [...state.participants].sort(byName);
  const names = new Map(state.participants.map((p) => [p.id, p.name]));
  const transfers = computeSettlement(state);
  const paid = new Map(paidTotals(state).map((p) => [p.id, p.cents]));
  const expenses = [...state.expenses].reverse();

  const settle =
    transfers.length === 0
      ? allSquare(expenses.length > 0)
      : h(
          'ul',
          { class: 'rows' },
          transfers.map((t) =>
            h(
              'li',
              {
                class: 'row transfer',
                'aria-label': `${names.get(t.from)} pays ${names.get(t.to)} ${formatAmount(t.cents)}`,
              },
              h(
                'span',
                { class: 'name', 'aria-hidden': 'true' },
                h('strong', {}, names.get(t.from)),
                h('span', { class: 'pays' }, ' pays '),
                h('strong', {}, names.get(t.to)),
              ),
              h('span', { class: 'points', 'aria-hidden': 'true' }, formatAmount(t.cents)),
            ),
          ),
        );

  const paidList = h(
    'ul',
    { class: 'rows' },
    players.map((p) => {
      const cents = paid.get(p.id);
      return h(
        'li',
        { class: `row${cents === 0 ? ' unscored' : ''}`, 'aria-label': `${p.name} paid ${formatAmount(cents)}` },
        h('span', { class: 'name', 'aria-hidden': 'true' }, p.name),
        h('span', { class: 'amount', 'aria-hidden': 'true' }, formatAmount(cents)),
      );
    }),
  );

  const list =
    expenses.length === 0
      ? h('p', { class: 'hint' }, 'No expenses yet. Tap Add expense when someone pays.')
      : [
          h('p', { class: 'hint' }, 'Tap an expense to change or delete it.'),
          h(
            'ul',
            { class: 'rows' },
            expenses.map((e) => {
              const name = expenseTitle(e);
              const payer = names.get(e.payerId) ?? '';
              const sharers = plural(e.sharerIds.length, 'sharer');
              return h(
                'li',
                {},
                h(
                  'button',
                  {
                    type: 'button',
                    class: `row row-button expense-row${ui.highlight === e.id ? ' new' : ''}`,
                    'data-focus': `expense-${e.id}`,
                    'aria-label': `Edit expense: ${name}, ${formatAmount(e.amountCents)}, paid by ${payer}, ${sharers}`,
                    onclick: () => actions.openEditExpense(e.id),
                  },
                  h(
                    'span',
                    { class: 'name stack', 'aria-hidden': 'true' },
                    h('span', {}, name),
                    h('span', { class: 'muted' }, `Paid by ${payer} · ${sharers}`),
                  ),
                  h('span', { class: 'amount', 'aria-hidden': 'true' }, formatAmount(e.amountCents)),
                ),
              );
            }),
          ),
        ];

  return h(
    'section',
    {},
    title,
    h(
      'button',
      { type: 'button', class: 'btn primary big add-expense', 'data-focus': 'add-expense', onclick: actions.openAddExpense },
      'Add expense',
    ),
    h('h2', { class: 'section-title' }, 'Who owes whom'),
    settle,
    h('h2', { class: 'section-title' }, 'Paid in total'),
    paidList,
    h('h2', { class: 'section-title' }, 'Expenses'),
    list,
  );
}
