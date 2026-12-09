# Score tracker

A score tracker for a night of bar games. One person keeps score on one phone.
It runs entirely in the browser: no server, no account, no network calls.
Scores are saved in the browser's `localStorage` on that device.

What it does:

- **Players** and **Games**: add them by name. Names are trimmed, at most 24 characters, and unique ignoring case.
- **Scores**: open a game, tap a player, enter whole points (0 or more), save. Several scores for the same player add up.
- **Top list**: all players ranked by total points. Ties share a rank (1, 1, 3).
- **Fix a mistake**: tap a score in a game to change or delete it. After every add, edit or delete a toast offers **Undo** for 6 seconds.
- **New night** (Players tab): clears the scores, after a confirm. You choose to keep the players and games, or clear everything.

## Run

Needs Node 22 or later. There is nothing to install.

```
npm start
```

Open `http://localhost:8080`. The terminal also prints a `http://<ip>:8080` address; open it on a phone on the same Wi-Fi. Set another port with `PORT=3000 npm start`.

Opening `app/index.html` directly from disk does not work, because browsers do not load ES modules from `file://`.

## Test

```
npm test
```

Runs the unit tests with Node's built-in test runner. They cover the pure logic: `app/model.js`, `app/leaderboard.js`, `app/storage.js`, `app/keypad.js`, `app/format.js`. The screens (`app/views.js`, `app/sheets.js`, `app/main.js`) are checked by hand in a browser.

## Host

There is no build step. `npm run package` copies `app/` to `dist/` (ignored by git). Upload that folder to any static web host (GitHub Pages, Netlify, a plain web server). CI runs the tests on every push and pull request, builds `dist/` and keeps it as a `static-site` artifact; it does not deploy anything. No host is chosen yet. For GitHub Pages later, add a separate workflow that publishes `dist/` with `actions/deploy-pages`. Use `https://` or `http://`; the app uses no APIs that need a secure context.

## Layout

```
app/index.html, styles.css   page and styles (dark theme, mobile first)
app/main.js                  loads state, handles actions, saves, renders
app/views.js, sheets.js      screens, score sheet, confirm dialog, undo toast
app/model.js                 state changes and input rules (pure)
app/leaderboard.js           totals and ranking (pure)
app/keypad.js, format.js     number pad and text helpers (pure)
app/storage.js               load and save as one versioned JSON value
scripts/serve.js             local dev server
scripts/package.js           copies app/ to dist/ for hosting
test/                        unit tests
```

## Data and privacy

Everything is stored under the key `mad-score-tracker` in the browser's `localStorage`. Clearing site data, or private browsing, removes it. Two phones do not share scores. If the browser blocks storage, the app keeps working and shows a banner that scores will not be remembered.
