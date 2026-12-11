# Score tracker

A score tracker for a night of bar games and who owes whom afterwards. Everyone in the group opens the same URL on their own phone and sees and changes the same data.
The data is stored on a server (Upstash Redis, through one Vercel function) and is also kept in the browser's `localStorage` as an offline copy. There are no accounts. The whole group uses one shared code.

> **There is one code for everyone.** The data opens only on phones that know the group code (the Vercel variable `MAD_PASSCODE`). Everyone who has the code reads, changes and deletes the same data, including **New night**. The code is a number, so it is not strong against a determined attacker: use 8 digits and do not put anything private in the app. See [Group code](#group-code).

What it does:

- **Players** and **Games**: add them by name. Names are trimmed, at most 24 characters, and unique ignoring case.
- **Rank a game**: open a game, tick who played, put them in order (drag the handle, or use the Move up and Move down buttons), turn on **Same place as above** for a shared place, and tap **Save ranking**. Place 1 gets N points plus 2 bonus, place 2 gets N - 1 plus 1 bonus, and so on (N = the number of players who played; shared places share points and bonus; at least 2 players). A game has one ranking; **Change ranking** replaces it and **Remove ranking** clears it.
- **Top list**: all players ranked by the sum of their points over all ranked games. Ties share a rank (1, 1, 3).
- **Fix a mistake**: after every save, change or removal of a ranking a toast offers **Undo** for 6 seconds.
- **Delete a player** (Players tab): swipe a row left and tap the red **Delete**, or tap **Edit** and then **Delete** on a row. Every ranking the player was in is worked out again without them (the others keep their order and shared places, places close up; a ranking with fewer than 2 players left is removed). Every expense the player paid or shares is deleted too (the whole expense). There is no confirm; the toast says what went and offers **Undo**, which brings it all back.
- **Delete a game** (Games tab): swipe a row left and tap the red **Delete**, or tap **Edit** and then **Delete** on a row. This also deletes the ranking of that game; expenses are not touched. There is no confirm; the toast says what went and offers **Undo**.
- **New night** (Players tab): clears the rankings and expenses, after a confirm. You choose to keep the players and games, or clear everything. When the data is shared, it clears for everyone.

## Group code

The server refuses every read and write of the shared data without the code. A phone that does not have it shows only a code screen ("Enter the code") and no players, scores or expenses, not even the copy it saved in `localStorage` earlier. The user types the code once and taps **Unlock**; the phone remembers it after the server has accepted it. Spaces around the typed code are ignored. The code field opens a number keypad.

Set it in Vercel:

1. Open the project, then **Settings**, then **Environment Variables**.
2. Add `MAD_PASSCODE` with the code as the value, for **Production** and **Preview**. **Digits only, at least 6 digits** (8 is better). The server does not check the length.
3. **Redeploy.** Environment variables apply only to new deployments.

Change it the same way (edit the value, redeploy). **Changing the code locks everyone out.** The next time a phone loads, refreshes or saves, the server refuses its old code, the phone forgets it and shows "The group code has changed. Enter the new code." A change that was not saved yet stays on the phone and is saved after the new code is entered (if someone else saved first, the normal "Someone else changed the data" message shows). The data that was already on the phone stays hidden, but it is not deleted; clear the site data in the browser to remove it.

If `MAD_PASSCODE` is missing or empty, the server refuses everything and the phones show "The group code is not set up on the server." (fail closed). A phone that is offline shows the data it saved, as before, until it reaches the server.

Guessing: after 10 wrong codes from one network (IP address) within 15 minutes, the server answers 429 to that network for the rest of the 15 minutes, also for the right code, and the app says "Too many tries. Wait 15 minutes and try again." Other networks are not affected. The counter is a Redis key per address (a hash of it), with a 15 minute expiry. See `.staff/decisions/006-shared-passcode.md`.

## Shared data

- **When you see other people's changes.** The app loads the shared data when it opens, when you come back to the tab (for example after unlocking the phone) and when you tap **Refresh**. There is no automatic polling.
- **Saving.** Every change is saved to the group after you make it. The bar under the picture says **Shared with the group** when it is saved.
- **Two people change at the same time.** The second save is refused. The app shows the newest data and the message "Someone else changed the data. Your last change was not saved. Please do it again." Do the change again.
- **No connection or a failed save.** The change stays on your phone. The bar says **Not saved for the group** with a **Retry** button. If you open the app with no connection, it shows the data saved on your phone and the status "Offline – showing data saved on this phone". Tap **Refresh** when the connection is back.
- **First time on a phone that already has data.** If nothing is shared yet, this phone's data becomes the shared data. If something is shared already, the shared data replaces the data on this phone. The two are not merged.
- **Expiry.** The shared data is deleted 60 days after the last save. Change `TTL_SECONDS` in `lib/redis-store.js` to use another period. The 50 most recent earlier states are kept for a manual restore in the Upstash data browser, with the same expiry.
- **Local-only mode.** If the app cannot find `/api/state` (a plain static host, or `MAD_LOCAL_ONLY=1 npm start`; HTTP 404 or 405), it works as before: data stays in this browser, no code screen, and no status, Refresh or Retry shows. A refusal because of the code never switches the app to local-only.

## Run

Needs Node 22 or later. There is nothing to install.

```
npm start
```

Open `http://localhost:8080`. The terminal also prints a `http://<ip>:8080` address; open it on a phone on the same Wi-Fi. Set another port with `PORT=3000 npm start`.

`npm start` also serves `/api/state` from an **in-memory store**, so two browsers or phones on the same Wi-Fi share data while the server runs. The data is lost when you stop it. It uses the same group code rule as Vercel, so give it a code:

```
MAD_PASSCODE=123456 npm start
```

Without `MAD_PASSCODE` the app shows "The group code is not set up on the server." Run `MAD_LOCAL_ONLY=1 npm start` to leave `/api/state` out and check local-only mode (no code screen).

Opening `app/index.html` directly from disk does not work, because browsers do not load ES modules from `file://`.

## Test

```
npm test
```

Runs the unit tests with Node's built-in test runner. They cover the pure logic (`app/model.js`, `app/leaderboard.js`, `app/storage.js`, `app/ranking.js`, `app/format.js`), the shared storage client `app/sync.js` (including the code and lock handling), and the server code in `api/` and `lib/` (including the code check and the wrong-code counter). They need no network and no credentials. The screens (`app/views.js`, `app/sheets.js`, `app/syncbar.js`, `app/lock.js`, `app/main.js`) are checked by hand in a browser.

One extra test file, `test/redis-store.live.test.js`, runs the real Redis scripts (the save and the wrong-code counter) against Upstash. It is skipped unless `KV_REST_API_URL` and `KV_REST_API_TOKEN` are set in your shell. It uses the keys `mad:test:state` and `mad:test:fail:*` and deletes them afterwards.

## Host (Vercel and Upstash Redis)

The app is deployed on Vercel. `vercel.json` runs `npm run package` (copies `app/` to `dist/`, which is ignored by git) and serves `dist/`. The function `api/state.js` is the only path to the shared data. It runs in Frankfurt (`fra1`).

One-time setup in the Vercel dashboard:

1. Open the project, then **Storage** (or **Marketplace**), then **Upstash for Redis**, then **Create**. Pick the **Free** plan and the primary region **Frankfurt (eu-central-1)**. Leave read regions empty.
2. Connect the database to the project for **Production** and **Preview**. Keep the default variable prefix, so the project gets `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
3. Redeploy. Environment variables apply only to new deployments.

4. Set `MAD_PASSCODE` (see [Group code](#group-code)) and redeploy.

The write token stays on the server. It is never in the browser code, and it must not be put in the repository. Production and Preview deployments use different keys (`mad:production:state`, `mad:preview:state`), so they do not mix. Without the 2 variables the function answers 503 and the app shows the offline status with the data on the phone. Without `MAD_PASSCODE` the function answers 503 "not set up" and the phones show the locked code screen.

GitHub Pages is not used. A static host cannot run `api/state.js`; the app would then run in local-only mode.

CI (`.github/workflows/ci.yml`) runs the tests on every push and pull request, builds `dist/` and keeps it as an artifact. It does not deploy.

## Layout

```
app/index.html, styles.css   page and styles (dark theme, mobile first)
app/main.js                  loads state, handles actions, saves, renders
app/views.js, sheets.js      screens (including the ranking screen), expense sheet, confirm dialogs, undo toast
app/swipe.js                 swipe-left rows on the Players and Games tabs
app/syncbar.js               the Shared / Not saved / Offline bar (DOM only)
app/lock.js                  the code screen (DOM only)
app/sync.js                  load and save the shared data, conflicts, retry (no DOM)
app/model.js                 state changes and input rules (pure)
app/leaderboard.js           totals and ranking (pure)
app/ranking.js, format.js    ranking rules (points, places, draft) and text helpers (pure)
app/drag.js                  drag to reorder on the ranking screen
app/storage.js               load and save as one versioned JSON value, plus the sync record and the stored code
api/state.js                 Vercel function entry for /api/state
lib/state-api.js             request handling, code check, validation, revision check
lib/redis-store.js           Upstash Redis store and wrong-code counter (plain fetch)
lib/memory-store.js          in-memory store and counter for npm start and the tests
scripts/serve.js             local dev server
scripts/package.js           copies app/ to dist/ for hosting
test/                        unit tests
```

`app/storage.js`, `app/model.js` and `app/expenses.js` are also imported by `api/`, so they must not use `window`, `document` or other browser-only code.

## Data and privacy

The data (players, games, scores, expenses) is sent to this app's own `/api/state` endpoint and stored in Upstash Redis. It is not sent to any other third party. Each phone also keeps a copy in its `localStorage` under the key `mad-score-tracker`, a small record of the last known revision under `mad-score-tracker-sync`, and the group code under `mad-score-tracker-code` (after the server accepted it). The server counts wrong codes per IP address in Redis for 15 minutes (the address is hashed in the key). Clearing site data, or private browsing, removes the copy on that phone, not the shared data. If the browser blocks storage, the app keeps working and shows a banner that scores will not be remembered on this phone.

Remember that the only protection is one shared numeric code (see the note at the top).
