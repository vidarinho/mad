# 001-score-tracker-v1: Score tracker version 1

Verdict: accept | Date: 2026-12-09

Owner override | Date: 2026-12-09
The owner approved the plan and overrode the earlier v1 scope: (a) edit, delete and Undo of a score move from Next into v1; (b) a "New night" action with a confirm step moves from Next into v1. The owner also confirmed points are whole numbers 0 or larger, and approved the UI words Player, Game, Score and Top list.

## Problem
Owner's words: "Can you make an app for keeping track of scores for an informal 'boys night out' playing bar games? It should keep be able to add participants, activities and points. It should be kept entirely in the browser and calculate a top list".

## User story
As the scorekeeper for a group of friends playing bar games, I want to add participants, activities and points and see a top list, so that we always know who is winning the night.

## Scope
Version 1 has 5 features. This is 1 combined spec, because the features share one screen flow and one data set.

1. **Add participants.** Enter a name and add it to the list of participants.
2. **Add activities.** Enter an activity name (for example "Darts") and add it to the list of activities.
3. **Record points.** Pick 1 participant, pick 1 activity, enter a whole number of points, and save it as a points entry. The same participant can get points in the same activity more than once; all entries add up.
4. **Top list.** Show every participant with their total points (sum of all their points entries across all activities), sorted from highest to lowest. It updates right after each change.
5. **Keep data in the browser.** All participants, activities and points entries are saved in browser storage on the device. Nothing is sent to a server.
6. **Fix a score (owner override 2026-12-09).** Tap a score to change its points or delete it. After each add, edit and delete, a toast offers "Undo" for about 6 seconds. Design: `.staff/design/001-score-tracker-v1.md` (Edit score, Undo toast).
7. **New night (owner override 2026-12-09).** A "New night" button opens a confirm step. The user chooses to clear scores only (keep players and games) or clear everything, or cancels.

UI words: the UI uses Player (= participant), Game (= activity), Score (= points entry) and Top list, as in the design. The acceptance criteria below use the owner's original words; they mean the same things.

Rules for input:
- A name (participant or activity) is trimmed of spaces at the start and end. An empty name is not saved.
- Two participants cannot have the same name (case-insensitive). The same rule applies to activities.
- Points are whole numbers, 0 or larger (owner decision 2026-12-09). Other values are not saved. This overrides the design, which allows negative points: the number pad must not produce a negative score.
- Ties: participants with the same total get the same rank (for example 1, 2, 2, 4).

## Out of scope
- Change the player or game of an existing score (workaround: delete and add again).
- Undo for "New night" (the confirm step is the protection).
- Rename or remove participants and activities (roadmap: Later).
- Top list per activity, history list, archive of nights, export/share, home-screen install (roadmap: Later).
- Backend, accounts, sync across phones, game-specific rules (not-doing.md).

## Acceptance criteria
Participants
- [ ] AC1: Given no participants, when the user enters "Ola" and adds it, then "Ola" appears in the participant list and in the top list with 0 points.
- [ ] AC2: Given any state, when the user tries to add an empty name or a name with only spaces, then no participant is added.
- [ ] AC3: Given a participant "Ola" exists, when the user adds "ola" or " Ola ", then no new participant is added and the list still has one "Ola".

Activities
- [ ] AC4: Given no activities, when the user enters "Darts" and adds it, then "Darts" appears in the activity list and can be selected when recording points.
- [ ] AC5: Given any state, when the user tries to add an empty activity name or a name with only spaces, then no activity is added.
- [ ] AC6: Given an activity "Darts" exists, when the user adds "darts", then no new activity is added.

Points
- [ ] AC7: Given participant "Ola" and activity "Darts" exist, when the user selects "Ola", selects "Darts", enters 3 and saves, then Ola's total in the top list is 3.
- [ ] AC8: Given Ola has 3 points from "Darts", when the user records 2 more points for Ola in "Darts", then Ola's total is 5.
- [ ] AC9: Given Ola has 5 points from "Darts" and activity "Pool" exists, when the user records 4 points for Ola in "Pool", then Ola's total is 9.
- [ ] AC10: Given participants and activities exist, when the user tries to save points without a participant, without an activity, with an empty points field, with a decimal (for example 2.5), with a negative number or with text, then no points entry is saved and the totals do not change.
- [ ] AC11: Given no participants or no activities exist, when the user opens the app, then the app shows that a participant and an activity must be added before points can be recorded.

Top list
- [ ] AC12: Given Ola has 9, Per has 12 and Kari has 0 points, when the user views the top list, then the order is Per (12), Ola (9), Kari (0), with ranks 1, 2, 3.
- [ ] AC13: Given Ola and Per both have 10 points and Kari has 4, when the user views the top list, then Ola and Per both show rank 1 and Kari shows rank 3.
- [ ] AC14: Given any points entry is saved, when the save completes, then the top list shows the new totals without a page reload or another user action.

Persistence
- [ ] AC15: Given participants, activities and points exist, when the user reloads the page, then all participants, activities and totals are the same as before the reload.
- [ ] AC16: Given data exists, when the user closes the browser and opens the app again on the same device and browser, then all data is the same as before.
- [ ] AC17: Given the app is in use, when network traffic is inspected in the browser developer tools, then no participant, activity or points data is sent to any server.

Platform
- [ ] AC18: Given a phone screen 375 px wide, when the user does every action in AC1 to AC14, then each action works without horizontal scrolling.

Fix a score (owner override 2026-12-09)
- [ ] AC19: Given Ola has one score of 3 in "Darts" and no other scores, when the user taps that score, changes it to 5 and saves, then the score shows 5 and Ola's total in the top list is 5.
- [ ] AC20: Given Ola has one score of 3 in "Darts" and no other scores, when the user taps that score and deletes it, then the score is no longer in the score list and Ola's total is 0.
- [ ] AC21: Given Ola has a score of 3, when the user edits it to a value that AC10 does not allow (empty or negative), then the change is not saved and the score stays 3.
- [ ] AC22: Given the user has just added a score of 4 for Ola, when the user taps "Undo" in the toast within 6 seconds, then that score is removed and all totals are the same as before the add.
- [ ] AC23: Given the user has just edited Ola's score from 3 to 5, when the user taps "Undo" in the toast within 6 seconds, then the score is 3 again and Ola's total is the same as before the edit.
- [ ] AC24: Given the user has just deleted Ola's score of 3 in "Darts", when the user taps "Undo" in the toast within 6 seconds, then a score of 3 for Ola in "Darts" is back in the score list and Ola's total is the same as before the delete.
- [ ] AC25: Given a toast with "Undo" is shown after an add, edit or delete, when 6 seconds pass without the user touching the toast, then the toast disappears and the change stays saved.
- [ ] AC26: Given the user has edited a score, deleted a score and undone a change, when the user reloads the page, then all scores and totals are the same as before the reload.

New night (owner override 2026-12-09)
- [ ] AC27: Given players, games and scores exist, when the user taps "New night", then a confirm step shows three choices: clear scores only (keep players and games), clear everything, and cancel; nothing is cleared before the user picks a clear choice.
- [ ] AC28: Given the "New night" confirm step is open, when the user cancels, then all players, games and scores are unchanged.
- [ ] AC29: Given players, games and scores exist, when the user picks "clear scores only", then no scores remain, every player and game is still listed, and every player shows 0 points in the top list.
- [ ] AC30: Given players, games and scores exist, when the user picks "clear everything", then no players, games or scores remain and the app shows the same message as in AC11.
- [ ] AC31: Given the user has done AC29 or AC30, when the user reloads the page, then the data is the same as right after the clear (cleared data does not come back).
- [ ] AC32: Given a phone screen 375 px wide, when the user does every action in AC19 to AC30, then each action works without horizontal scrolling.

## Open questions
1. ANSWERED 2026-12-09: edit, delete and Undo are in v1 (owner override).
2. ANSWERED 2026-12-09: points are whole numbers 0 or larger; no negatives.
3. Does one person keep score on one phone, or does each player use their own phone? (Currently: one phone. Several phones would need a backend, which conflicts with "entirely in the browser".)
4. Is the top list only the overall total, or also per activity? (Currently: overall total only; per activity is Later.)
5. Does the app need a name?
6. The design does not yet place the "New night" button or the exact copy of its confirm step. Designer to add; not blocking for the engineer.
