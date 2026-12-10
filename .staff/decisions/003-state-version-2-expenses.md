# 003: Add expenses with state version 2 and a migration from version 1

Date: 2026-12-10 | Status: accepted | Work: 006-expenses

## Context
Expenses need a new list in the saved state. Decision 002 says a change to the stored shape needs a version bump and a migration in `storage.js`. The loader returned an empty state for any version other than the current one, so a bump without a migration would wipe the data saved by version 1 and fail AC29.

## Decision
- `STATE_VERSION` becomes `2`. The state gets `expenses: []`.
- An expense is `{ id, payerId, amountCents, what, sharerIds, createdAt }`. Money is stored as whole cents (integer, 1 to 9 999 999), never as a float. `sharerIds` is in player-list order.
- `loadState` accepts version 1 and version 2. A version 1 value is read as it is and gets `expenses: []`; players, games and scores are kept unchanged. The next save writes version 2.
- Version 2 values are checked strictly (valid expense shape). Anything else (unknown version, wrong shape) still gives an empty state, as in decision 002.
- No separate migration function or stored "migrated" flag: the version 1 shape is a subset of version 2.

## Options considered
- **Version bump with v1 read support (chosen).** Follows decision 002. The version number stays truthful, and a future version 3 has one clear place to add its migration.
- **Keep version 1 and add an optional `expenses` field.** Smaller change, but the version would no longer say which fields exist, and the loader would have to treat a missing field as valid only for this one field.

## Consequences
- Data saved by version 2 is not read by the old app (it returns an empty state for version 2, and its next save would overwrite the data). Rolling back the deployed app after someone has saved with version 2 loses that data. Accepted: one device, one night of data.
- A version 2 value with one broken expense is rejected as a whole (same policy as for scores).
- Tests: `test/storage.test.js` loads a version 1 value and checks players, games, scores and totals are unchanged with 0 expenses.
