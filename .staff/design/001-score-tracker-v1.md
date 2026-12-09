# Design: 001-score-tracker-v1

Product: a score tracker for an informal boys night out. One phone, passed around a dim bar. Browser only, data saved on the device.

Design principles (from the brief):
1. One-hand, glance-fast. Any common action takes 3 taps or fewer.
2. Dark and high contrast. Readable in a dim room, does not blind anyone.
3. Mistakes are cheap. Every points entry can be undone, edited or deleted.
4. Nothing hidden. No accounts, no settings, no onboarding tour.

## Terms (use these exact words everywhere)
| Term | Meaning | Never say |
|---|---|---|
| Player | A person who takes part | participant, user, member |
| Game | A thing played, e.g. Darts | activity, event, round |
| Score | A points entry: one player, one game, one number | result, record, entry |
| Top list | Players ranked by total points | leaderboard, standings |

The owner said "participants" and "activities". The UI says "Player" and "Game" because they are shorter on a small screen and sound natural in a bar. Code names may differ; the engineer should keep UI copy as in this table.

## Data the UI needs (for the engineer; logic is theirs)
- Player: id, name.
- Game: id, name.
- Score: id, playerId, gameId, points (integer, may be negative or zero), createdAt.
- Total per player = sum of their scores. Rank by total, highest first.
- Tie: equal totals share a rank (1, 1, 3). Tied players sorted by name A to Z.
- Players with 0 scores still appear in the top list with 0 points.

## User flow
1. First visit: Top list is empty. Empty state says "Add your first player" and offers one button.
2. Add players (name, Enter to add, field stays open so many can be added in a row).
3. Add a game (name, e.g. Darts).
4. Open the game. Each player is a row with a big "+ Add points" action. Tap a player, type points on a number pad, confirm. Points show in the game's score list.
5. Check Top list at any time. It updates live.
6. Mistake: in the game's score list, tap a score, then change the number or delete it. After any add or delete, a toast offers "Undo" for 6 seconds.
7. Remove a player or a game: confirm dialog that says what will be lost.
8. Closing the browser keeps everything.

## Navigation
Bottom tab bar, fixed, 3 tabs, thumb reachable. Each tab target is 64 px tall, full width/3.
- Top list (default tab)
- Games
- Players

No header nav. A page title sits at the top of each screen. Tab bar shows icon plus text label. Active tab: accent colour text, 3 px accent bar on top edge, and bold label (not colour alone).

Why tabs: three flat areas, one-thumb use. Points entry happens inside Games, because "which game are we playing" is the natural context.

## Screens

### 1. Top list (tab 1, home)
- Layout: title "Top list". Below, a vertical list of ranked rows. Row height at least 72 px. Rank number (left, 40 px wide, large), player name (flex, truncates with ellipsis at 1 line), total points (right, large, tabular numbers). Rank 1 row gets a filled accent background strip and a crown-free simple treatment: bigger name text and the accent colour on the points. Ranks 2 and 3 get no extra decoration beyond the number. Do not use medals or colour alone to show rank.
- Under the list: no actions. Read-only screen, so passing the phone around is safe.
- Components: Rank row, Page title.
- States:
  - Empty (no players): illustration-free centred block. Heading "No players yet". Body "Add the people playing tonight to start the top list." Primary button "Add players" (goes to Players tab with the name field focused).
  - Players but no scores: list shows all players at rank 1 with "0" points, plus a hint line above the list: "No scores yet. Open Games to add points." The hint has a link-style button "Go to Games".
  - Normal: ranked list. Tied players show the same rank number.
  - Loading: data comes from the browser and is instant. No spinner. If storage read takes more than 300 ms, show 5 skeleton rows (grey bars, no animation if reduced motion is set).
  - Error (storage unreadable or blocked): see "Storage error" below.
  - Many players (20+): list scrolls, tab bar stays fixed.
  - Long names: truncate with ellipsis, full name never needed for identification. Max name length 24 characters.
- Copy: "Top list", "pts" after a number is read as "points" for screen readers (visible text is just the number; column header is not shown, rows are labelled).
- Detail: tapping a row does nothing in v1. Later idea: tap to see a player's scores per game.

### 2. Games tab (list of games)
- Layout: title "Games". Add game field pinned at the top: text input (52 px high) plus "Add game" button (52 px high, right). List of games below. Each game row (72 px): game name (left), count of scores as secondary text ("3 scores", "No scores"), right chevron. Whole row is the tap target and opens the game screen.
- Components: Text field with button, Game row.
- States:
  - Empty: heading "No games yet". Body "Add what you are playing, like Darts or Pool." The add field is shown and auto-focused. Suggestion chips below the body: "Darts", "Pool", "Beer pong", "Foosball". Tap a chip to add that game. (Chips are shortcuts only; they save typing on a phone.)
  - Normal: list, newest game on top (the game being played tonight is likely the newest).
  - Error on add: empty name: input gets red border plus message "Write a name for the game." Duplicate name (ignoring case): "You already have a game called Darts."
  - Success: new row appears at top, brief highlight (see motion), field clears and keeps focus.
  - Loading and storage error: same as Top list.
- Copy: placeholder "Game name, e.g. Darts"

### 3. Game screen (opened from a game row)
- Layout, top to bottom:
  1. Top bar: back button "Games" (left, 48 px target), game name as title (truncates), "Delete" is NOT here (see Edit game below). Overflow button "More" (right, 48 px) opens a sheet with "Rename game" and "Delete game".
  2. Section "Add points": a list of every player as a big button row (72 px). Left: player name. Right: this player's total in this game (e.g. "12"). The whole row is a button labelled "Add points for Jonas". Order: same as Top list order for this game's totals is NOT used (rows would jump while people tap). Order is fixed A to Z by name.
  3. Section "Scores in this game": newest first. Each row (64 px): player name, points (large, tabular), time as relative text ("2 min ago"). Whole row is a button that opens Edit score.
- Components: Player row button, Score row, Points sheet, Toast.
- States:
  - No players: instead of the Add points section show "Add players first" with button "Go to Players".
  - No scores yet: Add points section shown. Scores section shows one line: "No scores yet. Tap a player to add points."
  - Normal: both sections filled.
  - Long score list: scrolls. Section headers are sticky.
  - Deleted game (stale link): show "This game no longer exists" and a "Back to games" button.

#### Points sheet (add a score)
Opens as a bottom sheet over the Game screen after tapping a player row. Covers about 75 percent of height. Page behind is dimmed.
- Layout, top to bottom: title "Points for Jonas in Darts" (player and game visible so nobody enters points for the wrong person). Large value display (64 px type, right aligned, shows the number being typed, shows "0" in muted colour at the start). Quick row of 3 buttons: "+1", "+5", "+10" (each adds to the current value; saves taps for common amounts). Custom number pad: 3 columns by 4 rows, keys 1 to 9, "−" (toggle negative), 0, "⌫" (backspace). Each key 64 px high at least. Primary button full width "Save points" (56 px). Secondary text button "Cancel".
- Why a custom pad: the native number keyboard shifts the layout and is unreliable for negatives on iOS. Use `inputmode="none"` or a non-input display so the native keyboard never opens. The display is announced to screen readers with aria-live polite.
- States:
  - Initial: value 0, "Save points" disabled until the user has typed or pressed a quick button (so a zero is a deliberate entry; typing 0 then Save is allowed).
  - Typing: shows number. Max 4 digits (range −9999 to 9999). Extra digits are ignored and the display does a short shake.
  - Negative: shows "−5" in the error-tinted style plus the minus sign (not colour alone).
  - Save success: sheet closes, toast "Added 10 to Jonas. Undo" for 6 seconds. The new score row appears at the top of the score list with a highlight. The Add points row total updates.
  - Error: the only error is an unreadable storage write. Sheet stays open and shows an inline message "Could not save. Try again." with the Save button still enabled.
- Cancel and dismiss: Cancel button, tap on dimmed area, Escape key, and swipe down all close without saving. If a value was typed, tap-outside and swipe-down do NOT close (to avoid losing input from a stray tap); they shake the sheet. Cancel and Escape do close.

#### Edit score (mistake correction)
Opens from tapping a Score row. Same bottom sheet and number pad as the Points sheet, with differences:
- Title "Edit score: Jonas in Darts". Display starts with the existing value. Pressing a digit on the first key press replaces the value (it starts a fresh number); backspace edits it.
- Buttons: "Save change" (primary), "Delete score" (secondary, destructive style, left aligned, 56 px), "Cancel".
- Delete score: no confirm dialog (it is a single small item and Undo exists). Sheet closes, toast "Deleted 10 for Jonas. Undo".
- Save change: toast "Changed to 12 for Jonas. Undo".
- Change player: not supported in v1. If the score was given to the wrong player, delete and add again. Note shown as small muted text under the buttons: "Wrong player? Delete this score and add it to the right player." (This is the clean way to cover that mistake without a player picker.)

#### Undo toast
- Position: above the tab bar, full width minus 16 px margin, 56 px high, dark raised surface. Text left, "Undo" button right (48 px target).
- Behaviour: stays 6 s (pause while pressed). Only one toast at a time; a new action replaces the old toast (the old action cannot be undone from the toast after that; it still can be edited or deleted from the list). Announced with role="status".
- Undo restores the previous state of that single action: add (removes the score), edit (restores old number), delete (restores score).
- Toast must not cover the Save button: sheets close before the toast appears.

#### Game "More" sheet
- "Rename game": opens a small sheet with a text field prefilled, "Save name" and "Cancel". Same validation as adding.
- "Delete game": opens the Confirm dialog (below). Copy: title "Delete Darts?", body "This also deletes its 8 scores. Top list totals will change. This cannot be undone." Buttons: "Delete game" (destructive), "Keep game" (default focus).

### 4. Players tab
- Layout: title "Players". Add field pinned at top: text input (52 px) plus "Add player" button. After adding, field clears and keeps focus, so a whole group can be typed in without extra taps (keyboard Enter or the "Go" key submits). Player list below, A to Z, rows 64 px: name (left), total points secondary ("14 pts" muted), and a "Remove" icon-and-text button at right (48 px target, text "Remove" visible, not icon-only).
- Tap on the name: opens Rename sheet (text field, "Save name", "Cancel").
- States:
  - Empty: heading "No players yet". Body "Add everyone who is playing. You can add more later." Field is auto-focused. (Keyboard opens automatically on this empty state only.)
  - Normal: list.
  - Error on add: empty name "Write a name for the player."; duplicate name (ignoring case): "There is already a player called Jonas. Add a last initial, like Jonas K."
  - Success: row slides in at its A to Z position with brief highlight; the field keeps focus.
  - Count: small muted text under the title "5 players".
- Remove player: Confirm dialog. Title "Remove Jonas?". Body "This also deletes his 4 scores (12 points). Top list totals will change. This cannot be undone." Use neutral wording without gender: "This also deletes their 4 scores (12 points)." If the player has no scores: body "They have no scores yet." with buttons "Remove player" (destructive) and "Keep player" (default focus).

### 5. Confirm dialog (shared)
- Centred modal, max width 360 px, 16 px margin. Title, body, two stacked full-width buttons (56 px): destructive on top, safe option below. Initial focus on the safe option. Escape and tap-outside choose the safe option. Focus trap while open; focus returns to the button that opened it.

### 6. Storage error (shared)
Shown as a full-screen block replacing the screen content when the browser blocks storage (private mode, storage full, blocked).
- Heading "Scores cannot be saved here".
- Body "Your browser is blocking storage, so scores would be lost when you close the page. You can keep using the app now, but nothing will be remembered."
- Buttons: "Keep going without saving" (primary), "Try again" (secondary).
- After "Keep going", a thin persistent banner sits at the top of every screen: "Not saving. Scores will be lost when you close this page." Banner uses warning colour plus a warning icon and text.

## Components list (build once, reuse)
- Tab bar (3 tabs)
- Page title
- Text field with button (add row)
- Row (base): 64 to 72 px, divider line, used by Rank, Game, Player, Player-add-points and Score rows
- Button: primary, secondary, destructive, text
- Chip (suggestions on empty Games only)
- Bottom sheet (points, edit, rename, more)
- Number pad key
- Toast with Undo
- Confirm dialog
- Banner (storage warning)
- Empty state block (heading, body, optional button)

## Design tokens
Dark theme only in v1 (bar use). No light theme toggle.

### Colour
| Token | Value | Use | Contrast on --bg |
|---|---|---|---|
| --bg | #0E1116 | Page background | n/a |
| --surface | #171C24 | Rows, sheets | n/a |
| --surface-raised | #202734 | Toast, pad keys, pressed rows | n/a |
| --border | #3A4455 | Dividers, field borders | 3.0:1 or more against surface |
| --text | #F5F7FA | Main text | 17:1 |
| --text-muted | #A9B3C4 | Secondary text | 8:1 |
| --accent | #FFB020 | Primary buttons, rank 1, active tab, focus ring | 10:1 |
| --on-accent | #1A1204 | Text on accent | 11:1 |
| --danger | #FF6B6B | Delete, negative numbers, errors | 6.5:1 |
| --on-danger-bg | #2A1517 | Destructive button background tint | n/a |
| --success | #5DD39E | Highlight on a new row | 10:1 |
| --warning | #FFD166 | Storage banner | 12:1 |

The engineer must check each pair with a contrast tool; all text must be 4.5:1 or more, and UI borders and icons 3:1 or more. Amber accent is chosen because it is warm and readable in low light and does not clash with beer-bar lighting.

### Type
System font stack: `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`. No web font to download.
| Token | Size / line height | Weight | Use |
|---|---|---|---|
| --fs-display | 64 / 1 | 700 | Number in points sheet |
| --fs-title | 28 / 34 | 700 | Page title |
| --fs-score | 28 / 32 | 700 | Points in rows (tabular-nums) |
| --fs-body-lg | 20 / 28 | 600 | Row names, buttons |
| --fs-body | 17 / 24 | 400 | Body text, hints |
| --fs-small | 15 / 20 | 400 | Muted text; never smaller than 15 |
Use `font-variant-numeric: tabular-nums` on all points so columns line up. Respect browser text zoom: sizes in rem.

### Spacing and size
- Scale (px): 4, 8, 12, 16, 24, 32, 48.
- Page side padding 16. Minimum tap target 48 x 48; primary targets 56 to 72.
- Gap between two tap targets: 8 minimum.
- Safe areas: tab bar and sheet bottoms add `env(safe-area-inset-bottom)`.
- Max content width 560 px, centred on wide screens (desktop is supported but not the focus).

### Radius
- --radius-sm 8 (fields, keys), --radius-md 12 (rows, buttons), --radius-lg 20 (sheet top corners).

### Motion
- Sheet up/down: 200 ms ease-out. Row highlight on new item: background fades from --success at 25 percent to transparent over 800 ms. Pad key press: instant background change (no delay). Shake: 200 ms.
- Under `prefers-reduced-motion: reduce`: no slide, no fade, no shake. Use instant show and a static outline for the highlight.
- Do not use hover-only effects; the phone is touch. Hover styles are allowed on desktop as extras.

### Feedback
- Press state on every button and row: background goes to --surface-raised. Visible within one frame.
- Haptics: optional `navigator.vibrate(10)` on save where supported. Not required.

## Accessibility (WCAG 2.2 AA)
- Contrast: text 4.5:1, large text and UI parts 3:1. Colour never the only signal (rank 1 also has bigger type; negatives also have a minus sign; active tab also has a bar).
- Targets: at least 48 x 48 px (WCAG 2.2 requires 24 minimum; we go beyond for a dim bar and drunken-thumb accuracy).
- Focus: visible 3 px --accent outline with 2 px offset on every interactive element, never removed. Focus ring on --surface must have 3:1 against it; amber does.
- Focus order: follows visual order. Tab bar comes last in the DOM order after page content; it is a `nav` landmark with `aria-current="page"` on the active tab.
- Sheets and dialogs: `role="dialog"`, `aria-modal="true"`, labelled by title, focus moves in on open, trapped, returns to the opener on close. Escape closes (see rules above for typed-value case).
- Number pad: every key is a real `button` with an accessible name ("1", "Minus", "Backspace", "Add 5"). It is fully usable with a keyboard: digits on the physical keyboard type, Backspace deletes, Enter saves, "-" toggles negative.
- Display value uses `aria-live="polite"` and `role="status"`.
- Rows that are buttons have full accessible names, e.g. "Add points for Jonas, 12 in Darts" and "Edit score: Jonas, 10 points, 2 minutes ago".
- Top list is an ordered list `ol` with each item reading "1. Jonas, 24 points".
- Form fields have visible labels (the placeholder is not the label). Show label above the field: "Player name", "Game name". Error text is linked with `aria-describedby` and the field has `aria-invalid="true"`.
- Toast uses `role="status"`; Undo is reachable by keyboard. Because the toast lasts 6 s, which is short for some users, it also provides persistent undo through edit/delete from the list (nothing is lost permanently by timeout).
- Dragging: swipe down on a sheet has a button alternative (Cancel). No gesture is required.
- Zoom: layout works at 200 percent text size and 320 px width without horizontal scroll.
- Language: `<html lang="en">`. Viewport meta must NOT disable zoom.
- Reduced motion respected (see Motion).
- Colour scheme: `<meta name="color-scheme" content="dark">` so browser UI matches.

## Out of scope for v1 (ideas for later, do not build)
- Teams, rounds or timers, tie-break rules, scoring "lower is better" games.
- Per-game top list, per-player history page, charts.
- Sharing or exporting results, syncing between phones, accounts.
- Light theme, other languages, sounds.
- Change a score's player (v1 workaround: delete and re-add).
- Reset everything or start a new night (owner did not ask; note for the product manager: after a few nights the data piles up and the owner will probably want a "New night" or "Clear all" action. Raised as an open question).

## Handover notes for the engineer
- All layout is mobile first; build at 360 px width, check 320 and 430.
- Nothing needs a network. No spinners. Skeleton rows only if storage read is slow.
- Keep UI copy exactly as written; shared strings (Player, Game, Score, Top list) should be in one place so they stay consistent.
- Top list order is computed from scores, not stored.
- Players tab and Game screen both show a player's total; they must stay in step with the Top list.
