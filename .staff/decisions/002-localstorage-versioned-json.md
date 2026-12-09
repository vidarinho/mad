# 002: Persist the whole state as one versioned JSON value in localStorage

Date: 2026-12-09 | Status: accepted | Work: 001-score-tracker-v1

## Context
The owner wants the data kept entirely in the browser. The data for one night is small (some participants, some activities, a list of points entries), far below a kilobyte or two. The phone may reload the page or the browser may close the tab between rounds, so the data must survive a reload.

## Decision
- Store the full state as one JSON string in `localStorage` under the key `mad-score-tracker`.
- The state has a `version` field (starts at `1`) so a later format can be migrated.
- Save the full state after every change. Load it once at start.
- `storage.js` takes the storage object as a parameter so tests can pass a fake.
- If the stored value is missing, is not valid JSON, has an unknown version or a wrong shape, start with an empty state and do not throw. If saving throws (quota, blocked storage), keep working in memory and tell `main.js` so it can show a short warning.
- Make IDs with a small generator (time plus random, base 36), not `crypto.randomUUID()`, because `randomUUID` only works in a secure context and the app may be opened over plain `http://` on a local network.

## Options considered
- **localStorage, one JSON value (chosen).** Synchronous, supported in every browser, simple to test with a fake. Enough for this data size.
- **IndexedDB.** Made for larger or structured data; asynchronous API adds code for no gain here.
- **One localStorage key per entity.** More keys and more code to keep in sync; no gain at this size.

## Consequences
- Data is per browser and per device. Two phones do not share scores. Clearing site data deletes the scores.
- Safari can delete script-written storage for a site that has not been visited for 7 days. This is fine for one night.
- A change to the stored shape needs a version bump and a migration in `storage.js`.
