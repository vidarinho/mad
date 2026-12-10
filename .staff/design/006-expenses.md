# Design: 006-expenses

Spec: `.staff/specs/006-expenses.md` (binding). Design system: `.staff/design/001-score-tracker-v1.md` plus `app/styles.css` (the built version is the truth where they differ, e.g. there is a header image and "New night" lives on the Players tab). No new colours, fonts or radii. Score screens are not changed, except the tab bar gets a 4th tab and the New night dialog gets new wording.

## Terms (add to `copy.js` TERMS)
| Term | Meaning | Never say |
|---|---|---|
| Expense | One payment: who paid, how much, what for, who shares | bill, cost, purchase, receipt |
| Payer | (label only) "Who paid" | buyer |
| Sharer | A player who shares an expense. Visible text: "shares" / "sharers" | participant, split between |
| Paid in total | Sum a player has paid | spent, contributed |
| Who owes whom | The settle-up list. A line is a "transfer" in the spec; in the UI it is just "Per pays Ola 100.00 kr" | debt, IOU, settlement |

Amounts are always `N.NN kr`: two decimals, a non-breaking space, then "kr" (`120.50&nbsp;kr`). No thousands separator. Use one `formatAmount()` helper everywhere, including toasts and aria-labels.

## User flow
1. Open the Expenses tab. If there are no players: see empty state, go to Players.
2. Tap "Add expense". Sheet opens, amount field focused, all players ticked as sharers.
3. Type the amount, tap who paid, optionally type what for, untick anyone who is not sharing, tap "Save expense". (4 to 5 taps plus typing.)
4. Sheet closes, toast "Added Pizza (300.00 kr). Undo". The page now shows the new result in "Who owes whom" and "Paid in total" straight away.
5. Mistake: tap an expense row, change anything, "Save change", or "Delete expense". Same Undo toast, 6 seconds.
6. End of night: read "Who owes whom" at the top of the page. Pay up.
7. Next time: Players tab, "New night" clears expenses too.

## Navigation: the 4th tab
- Position: last, after Players. Order is now Top list, Games, Players, Expenses. Reason: it is the newest and least used area, and moving existing tabs would break thumb memory.
- Label "Expenses". `data-tab="expenses"`. Same `.tab` component, `flex: 1`, so each tab is 25 percent wide (93 px at 375, 80 px at 320). The label is 15 px bold when active; "Expenses" fits in 80 px. Add `min-width: 0` and `padding: 0 2px` on `.tab` so a narrow screen never causes horizontal scroll.
- Icon (24 px, stroke 2.5, `currentColor`, same style as the others, `aria-hidden`):
  `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/><path d="M9.5 8.5h5M9.5 12.5h5" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>`
- Active state unchanged: accent text, 3 px accent top bar, bold label, `aria-current="page"`.

## Screens

### 1. Expenses page (tab 4)
- Layout, top to bottom (existing `<section>`, `.page-title`, `.section-title`, `.rows`, `.row`):
  1. `h1` "Expenses" (`.page-title`).
  2. Primary button "Add expense", full width, 56 px (`.btn primary big`). Directly under the title, so the most common action is always in the same place.
  3. Section "Who owes whom" (`.section-title`). The settle-up list.
  4. Section "Paid in total". One row per player.
  5. Section "Expenses". The expense list, newest first.
- Why this order: the owner's goal is the end-of-night answer, so the results come first and stay visible without scrolling past a long expense list. The raw list is the reference material and goes last. (The spec lists them in a different order; the spec does not fix the order.)
- Section titles keep the existing sticky style.

#### Who owes whom
- Each transfer is a non-interactive row (`li.row`, 64 px minimum, no chevron): left, a text block "**Per** pays **Ola**" where names are weight 700 and "pays" is `--text-muted` weight 400; names wrap, never truncate (`overflow-wrap: anywhere`). Right, the amount in `.points` style (28 px bold, tabular, `--accent`), `white-space: nowrap`.
- Accessible name of the row: "Per pays Ola 100.00 kr" (set `aria-label` on the `li`; mark the inner spans `aria-hidden`, same pattern as the Top list rows).
- The list is a `ul`. Order: as the algorithm returns it.
- States:
  - All square (AC15, AC22, AC25, AC29): one block instead of rows, `role="status"`, in a `.row`-height container (72 px) with a success-colour check icon (`--success`, inline SVG `M5 12.5l4.5 4.5L19 7.5`, stroke 3, `aria-hidden`) and text "All square" at 1.5rem bold. Under it, muted small text: with expenses, "Nobody owes anyone anything."; with no expenses, "Add an expense to see who owes whom." The text, not the colour, carries the meaning.
  - Normal: rows as above.
  - Many players: list just grows. Page scrolls.
  - Loading: none (instant), same rule as the rest of the app.
  - Error: only a storage error. Uses the existing shared storage banner and error screen. Nothing new.

#### Paid in total
- One `li.row` per player, A to Z (same as the Game screen). Left: name (`.name`, wraps). Right: amount, 1.25rem bold, tabular, `nowrap`. A player with 0 paid shows "0.00 kr" in `--text-muted`, weight 400 (same treatment as `.unscored` rows), so payers stand out without hiding anyone.
- Accessible name: "Ola paid 350.00 kr" and "Kari paid 0.00 kr". Same `aria-hidden` inner-span pattern.
- Updates live (AC17): the whole page re-renders from state, like the other tabs.

#### Expenses (list)
- `ul.rows`, newest first. Each is `li > button.row.row-button`, min 72 px.
  - Left, `.stack`: line 1 what for (`.name` style, 20 px semibold, wraps), line 2 muted small: "Paid by Ola · 3 sharers" (singular "1 sharer"). 
  - Right: amount, 1.25rem bold, tabular, `nowrap`.
  - No chevron: the amount sits at the right edge and the row's behaviour is explained once by the hint below. (Games rows use a chevron because there is no other right-hand content; here it would squeeze the amount.)
- Accessible name: "Edit expense: Pizza, 300.00 kr, paid by Ola, 3 sharers".
- Hint under the section title when there is at least one expense: "Tap an expense to change or delete it." (`.hint`, same as the Game screen hint).
- New or changed row gets the existing `.new` highlight.
- States:
  - No expenses (players exist): instead of the list, `.hint`-style text "No expenses yet. Tap Add expense when someone pays." No second button; the one at the top is enough.
  - Normal: list.
  - Long list: scrolls; tab bar stays fixed; section titles are sticky.
  - Empty what for: the name shows "Expense".
  - Long what for: max 24 chars, so it wraps to at most 2 lines at 320 px. Row grows.
  - Long player names (24 chars) in the meta line: wrap.

#### No players (AC2)
- Replaces everything under the title: no "Add expense" button, no sections (nothing could be saved).
- Uses the existing empty-state block: heading "No players yet", body "Add a player before you can record expenses.", primary button "Add players" (goes to Players tab with the name field focused, same as the Top list button: `actions.goTab('players', 'player-name')`).
- Also add the existing notice pattern is NOT needed; the empty state already says it.

### 2. Expense sheet (add and edit)
Reuses the existing `dialog.sheet` bottom sheet (same slide, backdrop, radius, safe-area padding, `max-height: 95dvh`, scrolls inside). Add a new function in `sheets.js`, `openExpenseSheet({ mode, players, expense, onSave, onDelete })`. It does not use the number pad (see decision below).

- Title (`h2.sheet-title`, `aria-labelledby`): add "Add expense", edit "Edit expense".
- Fields, in this order (amount first because it is what people know first and it is the first thing typed; the keyboard opens on it, so the later fields are reached by scrolling the sheet or tapping, which is fine because each is a tap target):
  1. **Amount** (label above: "Amount").
  2. **Who paid** (fieldset, legend "Who paid").
  3. **What for** (label above: "What for (optional)").
  4. **Who shares it** (fieldset, legend "Who shares it").
- Action area at the bottom of the sheet, sticky (`position: sticky; bottom: 0; background: var(--surface); padding-top: 8px`) so Save is reachable while the keyboard is open or the sharer list is long: "Save expense" (add) or "Save change" (edit), `.btn primary big`; edit only: "Delete expense", `.btn destructive big`; then "Cancel", `.btn text`. Order matches the Edit score sheet.

#### Decision: amount input is a native input, the keypad is not extended
- Use `<input type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" maxlength="12">`. Not `type="number"`: it rejects "12,50" on some browsers, drops typed text, and gives no control over the message.
- Why not extend the keypad: it would need a decimal key, a decimal-sign rule, a 2-decimal limit, 5 integer digits, quick buttons that make no sense for money, and its tests and "replace on first key" logic would change. The score pad is whole-number only and must stay unchanged. `inputmode="decimal"` opens the phone's number keyboard with a "," or "." key for the user's locale; the spec accepts both. The keypad and `keypad.js` are not touched.
- The sheet scrolls inside, so a keyboard that covers the lower half does not block anything.
- Look: `.field` style, but 56 px high, text right-aligned, 1.75rem bold, tabular numbers, with the fixed text "kr" inside the right edge (muted, `aria-hidden`, a wrapper `div.suffix-field` with `position: relative`, input `padding-right: 48px`). Placeholder "0.00" in `--text-muted`. Label is "Amount" and the accessible description adds "in kroner" via `aria-describedby` to a visually hidden span; keep it simple: `aria-label` not needed.
- No live reformatting while typing. Accept what is typed; validation runs on Save. Trim spaces.
- On add: field is focused when the sheet opens (the keyboard opens; this is a deliberate exception, same as the Players empty state, because the user came here to type a number). On edit: focus goes to the sheet title (`tabindex="-1"`), so the keyboard does not pop up over the content.

#### Who paid (payer picker)
- A `fieldset` with a radio group, shown as wrapping chips: each is a `label.pick` with a visually hidden `input[type=radio]` (so arrow keys and native screen reader behaviour work) and the name as text. Min height 48 px, min width 48 px, padding 0 16px, gap 8 px, `.chip`-style border and radius, 1.0625rem 600.
- Players listed A to Z. They wrap onto several lines; no horizontal scroll.
- Selected: filled `--accent` background, `--on-accent` text, and a leading "✓ " (not colour alone). Unselected: `--surface` with `--border` border.
- Nothing is selected when adding (a payer must be a deliberate choice, AC5). On edit the current payer is selected.
- Focus: `label.pick:has(input:focus-visible)` gets the 3 px accent outline with 2 px offset (fallback: `:focus-within`).
- Press: `--border` background, as `.chip`.

#### What for
- `.field`, 52 px, `maxlength="24"` (AC8: the browser keeps at most 24), `autocapitalize="sentences"`, `enterkeyhint="done"`, placeholder "e.g. Pizza". Label "What for (optional)". Enter saves.

#### Who shares it (sharer ticks)
- A `fieldset` with legend "Who shares it". To the right of the legend line, a text button toggling "Untick all" / "Tick all" (`.btn text`, 48 px target): label is "Untick all" when every player is ticked, otherwise "Tick all". Saves taps when only two of ten share.
- Below, one row per player A to Z: reuse `.option` (56 px, 24 px checkbox, `accent-color: var(--accent)`), name as the label text, wraps. Real `input[type=checkbox]`.
- Add: all ticked (AC3). Edit: the saved sharers ticked.
- Muted summary line under the list, `role="status"`/`aria-live="polite"`: "3 of 3 share this." / "2 of 3 share this." / "Nobody shares this yet." (zero ticked: also error style when Save was tried). The payer is allowed to be unticked; no warning.

#### States of the sheet
- Initial (add): amount empty, no payer, what for empty, all ticked. Save is enabled, not disabled, so that pressing it can explain what is missing (a disabled button gives no reason).
- Typing: no messages until the first Save attempt. After the first failed Save, each field re-checks as it changes and clears its own message once it is valid.
- Error (AC5, AC21): the sheet stays open, nothing is saved, nothing outside changes. Each invalid field gets: `aria-invalid="true"`, red border (`.field[aria-invalid]` already exists; for the payer and sharer groups use a 2 px `--danger` outline on the fieldset), and a message under it (`.error`, `role="alert"` on the first failed Save only, `aria-describedby` link). Focus moves to the first invalid field. A short shake of the sheet (200 ms, none under reduced motion) is not used here; the messages are enough.
- Success: sheet closes (before the toast appears), toast, new or changed row highlighted.
- Storage write error: sheet stays open, inline message at the bottom above the buttons: "Could not save. Try again." Save stays enabled. (Same as the Points sheet.)
- Edit of one expense whose values become invalid: same messages; the stored expense is unchanged (AC21).

#### Closing
- Cancel button and Escape close without saving.
- Tap on the dimmed area: closes if nothing has been changed; if the user changed anything, the sheet shakes and stays open (same rule as the Points sheet). Swipe down is not required; Cancel is the alternative.
- Delete expense: no confirm dialog (a single item, and Undo exists), same as Delete score.

### 3. New night dialog (wording only)
Same dialog and layout. Changes:
| Where | Now | New |
|---|---|---|
| Body `p` | "This clears all scores. This cannot be undone." | "This clears all scores and expenses. This cannot be undone." |
| Option 1 title | "Keep players and games" | unchanged |
| Option 1 detail | "Clear scores only" | "Clear scores and expenses" |
| Option 2 title | "Clear everything" | unchanged |
| Option 2 detail | "Players, games and scores" | "Players, games, scores and expenses" |
Buttons "Start new night" and "Cancel" unchanged. Cancel changes nothing (AC27). The Players-page "New night" button condition (`canClear`) stays as is.

## All copy strings
Tab and page
- Tab: "Expenses". Page title: "Expenses". Button: "Add expense".
- Sections: "Who owes whom", "Paid in total", "Expenses".
- Hint (list has items): "Tap an expense to change or delete it."
- Empty, no players: heading "No players yet"; body "Add a player before you can record expenses."; button "Add players".
- Empty, no expenses: "No expenses yet. Tap Add expense when someone pays."
- All square: "All square". Sub-line with expenses: "Nobody owes anyone anything." Sub-line with none: "Add an expense to see who owes whom."
- Transfer row text: "{debtor} pays {creditor}" and amount "{n.nn} kr". aria-label "{debtor} pays {creditor} {n.nn} kr".
- Paid row aria-label: "{name} paid {n.nn} kr".
- Expense row meta: "Paid by {name} · {n} sharers" ("1 sharer"). Fallback title "Expense".
- Expense row aria-label: "Edit expense: {what for}, {n.nn} kr, paid by {name}, {n} sharers".

Sheet
- Titles: "Add expense", "Edit expense".
- Labels: "Amount", "Who paid", "What for (optional)", "Who shares it". Suffix: "kr". Amount placeholder: "0.00". What for placeholder: "e.g. Pizza".
- Toggle: "Tick all", "Untick all".
- Summary: "{k} of {n} share this." and "Nobody shares this yet."
- Buttons: "Save expense", "Save change", "Delete expense", "Cancel".
- Errors:
  - No payer: "Pick who paid."
  - No sharers: "Pick at least one player who shares this."
  - Amount empty: "Write an amount."
  - Amount text or not a number: "Use numbers only, like 120.50."
  - Amount 0 or negative: "The amount must be more than 0."
  - More than 2 decimals: "Use at most 2 decimals, like 120.50."
  - Above max: "The most you can add is 99999.99 kr."
  - Storage write fails: "Could not save. Try again."
- Toasts (name = what for, or "Expense" when empty; always followed by the "Undo" button):
  - Add: "Added {name} ({amount})."
  - Edit: "Changed {name} ({amount})."
  - Delete: "Deleted {name} ({amount})."

New night: see table above.

## Components (what is reused, what is new)
Reused unchanged: Page title, Section title, Row, Row button, Button (primary, destructive, text, big), Field, Empty state block, Hint, Option (checkbox row), Bottom sheet, Toast with Undo, Confirm dialog, Tab bar, `.new` highlight, `.error`.
New (small, built from existing tokens):
- `.pick` payer chip (radio) with selected state.
- `.suffix-field` amount input with "kr".
- `.sheet-actions` sticky action area in the sheet.
- `.amount` helper: tabular numbers, `white-space: nowrap`, flex none.
- `.all-square` block with check icon.
- `.fieldset` group style for the sheet: no border, `margin: 0`, `min-width: 0`, legend styled like `.add-form label` (0.9375rem, `--text-muted`). The existing `.options` style already does this; reuse it by class where possible.

## Design tokens
No new tokens. Everything comes from `styles.css`.
- Colour: `--bg`, `--surface`, `--surface-raised`, `--border`, `--text`, `--text-muted`, `--accent` (primary, selected payer, transfer amounts, focus), `--on-accent`, `--danger` (errors), `--success` (All square check, `.new` highlight).
- Type: page title 1.75rem/700; section title 0.9375rem/700 uppercase (existing); row name 1.25rem/600; settle-up amount `.points` 1.75rem/700; other amounts 1.25rem/700; meta and hints 0.9375rem; amount field 1.75rem/700; all amounts `font-variant-numeric: tabular-nums`.
- Spacing: scale 4/8/12/16/24/32; sheet gaps 8 (existing `.sheet > * + *`), 16 between field groups; tap targets 48 minimum, rows 64 to 72, primary buttons 56.
- Radius: `--radius-sm` fields, `--radius-md` buttons and chips, `--radius-lg` sheet.
- Motion: existing sheet slide 200 ms, `.new` fade 800 ms; all off under `prefers-reduced-motion` (existing rules cover it).
- Bottom padding of `main` already clears the tab bar and toast.

## Accessibility (WCAG 2.2 AA)
- Contrast: only existing token pairs. Check the new pair `--on-accent` on `--accent` for the selected payer chip (11:1), `--success` check on `--bg` (10:1), `--text-muted` on `--surface` for meta lines (8:1 on bg; confirm 4.5:1 on `--surface` with a tool).
- Not colour alone: selected payer has "✓" and fill; error fields have a message and `aria-invalid`; All square has text; zero-paid rows have the text "0.00 kr".
- Focus: 3 px accent outline everywhere. Payer chips show focus via `:has(input:focus-visible)`. Focus order follows visual order: Amount, payer chips, What for, Tick all, each sharer, Save, Delete, Cancel. Page order: Add expense, expense rows... but because the results come first visually, the DOM order matches: button, Who owes whom, Paid in total, Expenses; tab bar last.
- Sheet: `role=dialog` (native `<dialog>` with `showModal`), `aria-modal`, labelled by title, focus moves in and returns to the opener (the "Add expense" button or the tapped row), focus trapped by `showModal`. Escape closes.
- Fields have visible labels; errors via `aria-describedby`; first error is `role="alert"`; focus goes to the first invalid field. Groups use `fieldset` and `legend`. Radios are real radios, checkboxes are real checkboxes.
- Amount field: `inputmode="decimal"`, 16 px or more (1.75rem) so iOS does not zoom. Accepts "," and ".".
- Summary "k of n share this" is polite live region. Lists announce via row `aria-label`s. Toast is `role="status"`, Undo reachable by keyboard; persistent undo-by-edit exists through the list.
- Targets 48 px or more, gaps 8 px or more. Payer chips and Tick all meet this.
- Layout at 320 px and 200 percent text: no horizontal scroll. Rows wrap names; amounts are `nowrap` and flex none; the 4-tab bar label may not wrap (check at 320 px).
- Reduced motion: existing rules apply. No new animation is added.
- Keyboard: Enter in Amount or What for saves; Space toggles chips and boxes; Tab and arrows work natively.

## Edge cases to check
- 1 player: payer picker has one chip, sharer list has one row; settle-up always "All square".
- Payer not a sharer: allowed, no warning (AC13).
- Untick everyone then Save: "Pick at least one player who shares this."
- 10 or more players: the payer chips wrap, the sharer list grows, the sheet scrolls, Save stays visible (sticky).
- Amount "12,50" and "12.50" both fine; " 12.5 " trims; "1e3", "-5", "abc", "10.555", "0", "0.00", "100000" each show the matching message.
- Edit then Undo: toast replaces any older toast; only one at a time (existing behaviour).
- Expense list with 50 entries: page scrolls; sticky section titles stay readable on a dark background (they have `--bg` fill).

## Open points for the owner or engineer
- Owner: amounts have no thousands separator ("99999.99 kr"), because the spec says 2 decimals plus "kr". The spec text "99 999.99" is only prose. Confirm if a space separator is wanted.
- Engineer: pick an order of the settle-up rows that matches the algorithm; the design does not care.
