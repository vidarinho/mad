# Plan: 001-score-tracker-v1

Spec: `.staff/specs/001-score-tracker-v1.md`. Decisions: 001 (stack), 002 (storage).

## Approach
A static web app in plain HTML, CSS and JavaScript ES modules, with no build step and no dependencies (decision 001). All rules live in pure modules: `model.js` changes the state and validates input, `leaderboard.js` computes the top list, `storage.js` loads and saves the state through an injected storage object (decision 002). `main.js` is the only DOM code: it reads form input, calls a model function, saves, and re-renders the whole page from the state. Unit tests use Node's built-in test runner via `npm test`; the UI is checked by hand on a phone through `npm start`. The deployable artefact is the `app/` folder as is.

## Changes
| File | Change |
|---|---|
| `package.json` | New. `"name"`, `"private": true`, `"type": "module"`, `"engines": {"node": ">=22"}`, scripts `test` = `node --test`, `start` = `node scripts/serve.js`. No dependencies. |
| `app/index.html` | New. Page shell: viewport meta, `lang`, sections for participants, activities, record points, top list, a status/notice area; loads `main.js` with `type="module"`. Layout follows the designer's output in `.staff/design/`. |
| `app/styles.css` | New. Mobile-first styles, works at 375 px wide without horizontal scroll (AC18). |
| `app/model.js` | New. Pure state functions and input validation (see Data and interfaces). |
| `app/leaderboard.js` | New. Pure `computeLeaderboard(state)`. |
| `app/storage.js` | New. `loadState(storage)`, `saveState(storage, state)`, `STORAGE_KEY`. |
| `app/main.js` | New. Load state, wire forms, call model, save, render. Uses `createElement`/`textContent` only, never `innerHTML` with user text. |
| `scripts/serve.js` | New. About 30 lines with `node:http`, `node:fs`, `node:path`: serves `app/` on port 8080 (or `PORT`), binds `0.0.0.0` so a phone on the same Wi-Fi can open it, sets content types for `.html`, `.js`, `.css`, blocks paths outside `app/`. Dev only. |
| `test/model.test.js` | New. Tests for model functions. |
| `test/leaderboard.test.js` | New. Tests for the top list. |
| `test/storage.test.js` | New. Tests for load/save with a fake storage. |
| `README.md` | New. What the app does, `npm test`, `npm start`, how to deploy (copy `app/` to any static host), data stays on the device. |

## Data and interfaces

State (stored as JSON, decision 002):
```js
{
  version: 1,
  participants: [{ id: string, name: string }],      // insertion order
  activities:   [{ id: string, name: string }],      // insertion order
  entries:      [{ id: string, participantId: string, activityId: string, points: number, createdAt: number }]
}
```
Points are a list of entries, not one value per pair, because the spec says repeated entries for the same participant and activity add up (AC8). `createdAt` is `Date.now()`; it costs nothing now and keeps the order of entries for the "undo / delete entry" item on the roadmap.

`app/model.js` (pure; each change function returns a new state object and does not mutate its input):
- `createEmptyState() -> State`
- `normalizeName(raw: string) -> string` trims start and end.
- `addParticipant(state, rawName, makeId = defaultMakeId) -> { ok: true, state } | { ok: false, error: 'empty' | 'duplicate' }`
- `addActivity(state, rawName, makeId = defaultMakeId) -> same shape`
- Duplicate check: compare `name.toLocaleLowerCase()` of trimmed names (AC3, AC6).
- `parsePoints(raw: string) -> number | null`: accepts only `/^\d+$/` after trim, returns `Number(raw)`; anything else (empty, `2.5`, `-1`, `abc`, `1e3`) returns `null`. Also reject values above `Number.MAX_SAFE_INTEGER`.
- `addEntry(state, { participantId, activityId, rawPoints }, makeId = defaultMakeId, now = Date.now) -> { ok: true, state } | { ok: false, error: 'no-participant' | 'no-activity' | 'invalid-points' }`; checks that the IDs exist in the state (AC10).
- `canRecordPoints(state) -> boolean`: at least one participant and one activity (AC11).
- `defaultMakeId()`: `Date.now().toString(36) + Math.random().toString(36).slice(2, 8)`. Not `crypto.randomUUID()` (needs a secure context; decision 002).

`app/leaderboard.js`:
- `computeLeaderboard(state) -> Array<{ participantId, name, total, rank }>`
- Total = sum of `points` of all entries for the participant, across all activities. Participants with no entries have total 0 (AC1).
- Entries whose `participantId` is not in `participants` are ignored.
- Sort by total descending; equal totals sort by name with `localeCompare(…, undefined, { sensitivity: 'base' })` so the order is stable.
- Rank is standard competition ranking: rank = 1 + number of participants with a strictly higher total. Gives 1, 2, 2, 4 (AC12, AC13).

`app/storage.js`:
- `STORAGE_KEY = 'mad-score-tracker'`
- `loadState(storage) -> State`: returns `createEmptyState()` if the key is missing, the JSON is invalid, `version !== 1`, or the shape is wrong (arrays missing, entries with non-integer or negative points). Wrap `storage.getItem` in try/catch too, because some browsers throw when storage is blocked. Never throws.
- `saveState(storage, state) -> boolean`: `setItem(STORAGE_KEY, JSON.stringify(state))` in try/catch; returns `false` on error. `main.js` shows a short notice when it returns `false` ("Could not save on this device; data will be lost on reload").
- In `main.js`, pass `window.localStorage` (read inside try/catch, since even the property access can throw in some privacy modes; fall back to `null` and treat as "cannot save").

`app/main.js` flow: `state = loadState(storage)` → `render(state)`. On each form submit: call model function; if `ok`, `state = result.state`, `saveState`, `render`, clear the input; if not, show the error text for that form and leave state unchanged. `render` rebuilds the participant list, activity list, the two `<select>` options, the "add a participant and an activity first" notice (AC11), and the top list (AC14). The points input uses `type="text" inputmode="numeric" pattern="[0-9]*"` so phones show a number pad while `parsePoints` stays the single rule. Error texts and layout come from the designer.

No network calls anywhere in `app/` (AC17). No external fonts, scripts or CDNs.

Commands:
- Tests: `npm test` (runs `node --test`, which finds `test/**/*.test.js`).
- Run locally / on a phone: `npm start`, then open `http://<computer-LAN-IP>:8080` on the phone.
- Build: none. Deploy by copying `app/` to a static host.

## Milestones
1. Core logic and tests: `package.json`, `app/model.js`, `app/leaderboard.js`, `app/storage.js`, the three test files and `README.md` exist; every rule in AC1 to AC13 and AC15 that does not need the DOM is covered by a unit test and passes. Check: `npm test`.
2. Working app on a phone: `app/index.html`, `app/styles.css`, `app/main.js`, `scripts/serve.js` exist; the app runs in a browser and meets AC1 to AC18 by hand. Check: `npm test` still passes, then `npm start` and walk through AC1 to AC18 on a 375 px viewport (browser dev tools device mode and one real phone), including a reload (AC15) and the Network tab showing only the local files (AC17).

## Tests
Unit tests (`node:test` + `node:assert/strict`), with injected `makeId` and `now` for stable results:
- `model.test.js`: add participant "Ola"; empty and spaces-only rejected; "ola" and " Ola " rejected as duplicates; same rules for activities; `parsePoints` accepts `"0"`, `"3"`, `" 12 "`, rejects `""`, `"2.5"`, `"-1"`, `"abc"`, `"1e3"`, `"3 4"`; `addEntry` rejects missing or unknown participant/activity and bad points and leaves state unchanged; `canRecordPoints` false with no participants or no activities; input state is not mutated.
- `leaderboard.test.js`: new participant shows total 0; 3 + 2 in Darts = 5; + 4 in Pool = 9; AC12 order and ranks 1, 2, 3; AC13 ties give 1, 1, 3; 1, 2, 2, 4 case; empty state gives empty list; entries for unknown participants ignored.
- `storage.test.js` with a fake `{ getItem, setItem }`: save then load returns an equal state; missing key, invalid JSON, wrong version and wrong shape each give an empty state; `getItem` that throws gives an empty state; `setItem` that throws makes `saveState` return `false`.

Manual checks (milestone 2): AC1 to AC18 on a phone-sized viewport and one real phone, including reload and close-and-reopen.

No browser automation in v1 (decision 001).

## Risks
- **Data loss on a phone.** Private browsing, cleared site data, or Safari's 7-day storage cleanup can remove scores. Acceptable for one night; the save-failure notice covers blocked storage.
- **Opening the file directly.** ES modules do not load from `file://`. README says to use `npm start` or a static host.
- **Wrong person or wrong activity in a points entry.** No undo in v1 (spec: Next). Mitigation is UI only (clear selected names on the form, confirmation of what was saved); designer owns this. The entries list keeps the door open for undo.
- **User text in the page.** Names are user input; rendering with `textContent` only prevents HTML injection.
- **Hosting over plain HTTP on a LAN.** Works, because no secure-context APIs are used.

## Decisions
- `.staff/decisions/001-vanilla-js-no-build-node-test.md`
- `.staff/decisions/002-localstorage-versioned-json.md`
