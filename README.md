# Score tracker

A score tracker for a night of bar games and who owes whom afterwards. Everyone in the group opens the same URL on their own phone and sees and changes the same data.
The data is stored on a server (Upstash Redis, through one Vercel function) and is also kept in the browser's `localStorage` as an offline copy. There are no accounts.

> **There is no login.** Anyone who has or guesses the app URL can read every player name, score and expense, change them, and delete everything with **New night**. Everyone who opens the same URL uses the same data. Do not put anything private in the app. A shared passcode is planned as a later step.

What it does:

- **Players** and **Games**: add them by name. Names are trimmed, at most 24 characters, and unique ignoring case.
- **Scores**: open a game, tap a player, enter whole points (0 or more), save. Several scores for the same player add up.
- **Top list**: all players ranked by total points. Ties share a rank (1, 1, 3).
- **Fix a mistake**: tap a score in a game to change or delete it. After every add, edit or delete a toast offers **Undo** for 6 seconds.
- **New night** (Players tab): clears the scores, after a confirm. You choose to keep the players and games, or clear everything. When the data is shared, it clears for everyone.

## Shared data

- **When you see other people's changes.** The app loads the shared data when it opens, when you come back to the tab (for example after unlocking the phone) and when you tap **Refresh**. There is no automatic polling.
- **Saving.** Every change is saved to the group after you make it. The bar under the picture says **Shared with the group** when it is saved.
- **Two people change at the same time.** The second save is refused. The app shows the newest data and the message "Someone else changed the data. Your last change was not saved. Please do it again." Do the change again.
- **No connection or a failed save.** The change stays on your phone. The bar says **Not saved for the group** with a **Retry** button. If you open the app with no connection, it shows the data saved on your phone and the status "Offline – showing data saved on this phone". Tap **Refresh** when the connection is back.
- **First time on a phone that already has data.** If nothing is shared yet, this phone's data becomes the shared data. If something is shared already, the shared data replaces the data on this phone. The two are not merged.
- **Expiry.** The shared data is deleted 60 days after the last save. Change `TTL_SECONDS` in `lib/redis-store.js` to use another period. The 50 most recent earlier states are kept for a manual restore in the Upstash data browser, with the same expiry.
- **Local-only mode.** If the app cannot find `/api/state` (a plain static host, or `MAD_LOCAL_ONLY=1 npm start`), it works as before: data stays in this browser, and no status, Refresh or Retry shows.

## Run

Needs Node 22 or later. There is nothing to install.

```
npm start
```

Open `http://localhost:8080`. The terminal also prints a `http://<ip>:8080` address; open it on a phone on the same Wi-Fi. Set another port with `PORT=3000 npm start`.

`npm start` also serves `/api/state` from an **in-memory store**, so two browsers or phones on the same Wi-Fi share data while the server runs. The data is lost when you stop it. Run `MAD_LOCAL_ONLY=1 npm start` to leave `/api/state` out and check local-only mode.

Opening `app/index.html` directly from disk does not work, because browsers do not load ES modules from `file://`.

## Test

```
npm test
```

Runs the unit tests with Node's built-in test runner. They cover the pure logic (`app/model.js`, `app/leaderboard.js`, `app/storage.js`, `app/keypad.js`, `app/format.js`), the shared storage client `app/sync.js`, and the server code in `api/` and `lib/`. They need no network and no credentials. The screens (`app/views.js`, `app/sheets.js`, `app/syncbar.js`, `app/main.js`) are checked by hand in a browser.

One extra test, `test/redis-store.live.test.js`, runs the real Redis script against Upstash. It is skipped unless `KV_REST_API_URL` and `KV_REST_API_TOKEN` are set in your shell. It uses the key `mad:test:state` and deletes it afterwards.

## Host (Vercel and Upstash Redis)

The app is deployed on Vercel. `vercel.json` runs `npm run package` (copies `app/` to `dist/`, which is ignored by git) and serves `dist/`. The function `api/state.js` is the only path to the shared data. It runs in Frankfurt (`fra1`).

One-time setup in the Vercel dashboard:

1. Open the project, then **Storage** (or **Marketplace**), then **Upstash for Redis**, then **Create**. Pick the **Free** plan and the primary region **Frankfurt (eu-central-1)**. Leave read regions empty.
2. Connect the database to the project for **Production** and **Preview**. Keep the default variable prefix, so the project gets `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
3. Redeploy. Environment variables apply only to new deployments.

The write token stays on the server. It is never in the browser code, and it must not be put in the repository. Production and Preview deployments use different keys (`mad:production:state`, `mad:preview:state`), so they do not mix. Without the 2 variables the function answers 503 and the app shows the offline status with the data on the phone.

GitHub Pages is not used. A static host cannot run `api/state.js`; the app would then run in local-only mode.

CI (`.github/workflows/ci.yml`) runs the tests on every push and pull request, builds `dist/` and keeps it as an artifact. It does not deploy.

## Layout

```
app/index.html, styles.css   page and styles (dark theme, mobile first)
app/main.js                  loads state, handles actions, saves, renders
app/views.js, sheets.js      screens, score sheet, confirm dialog, undo toast
app/syncbar.js               the Shared / Not saved / Offline bar (DOM only)
app/sync.js                  load and save the shared data, conflicts, retry (no DOM)
app/model.js                 state changes and input rules (pure)
app/leaderboard.js           totals and ranking (pure)
app/keypad.js, format.js     number pad and text helpers (pure)
app/storage.js               load and save as one versioned JSON value, plus the sync record
api/state.js                 Vercel function entry for /api/state
lib/state-api.js             request handling, validation, revision check
lib/redis-store.js           Upstash Redis store (plain fetch)
lib/memory-store.js          in-memory store for npm start and the tests
scripts/serve.js             local dev server
scripts/package.js           copies app/ to dist/ for hosting
test/                        unit tests
```

`app/storage.js`, `app/model.js` and `app/expenses.js` are also imported by `api/`, so they must not use `window`, `document` or other browser-only code.

## Data and privacy

The data (players, games, scores, expenses) is sent to this app's own `/api/state` endpoint and stored in Upstash Redis. It is not sent to any other third party. Each phone also keeps a copy in its `localStorage` under the key `mad-score-tracker`, plus a small record of the last known revision under `mad-score-tracker-sync`. Clearing site data, or private browsing, removes the copy on that phone, not the shared data. If the browser blocks storage, the app keeps working and shows a banner that scores will not be remembered on this phone.

Remember that there is no login (see the warning at the top).
