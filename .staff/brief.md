# Score Tracker (working name)

## Problem
A group of friends on an informal "boys night out" plays bar games and wants to keep track of scores. Owner's words: "keeping track of scores for an informal 'boys night out' playing bar games". They need to add participants, activities and points, and see a top list.
They also share costs during the night and need to know who has paid what and who owes whom at the end. Owner's words (2026-12-10): "add expenses for each user, so at the end of the day it say who has paid what, and also gives an overview of who owes who what".

## Target users
- The group of friends at the bar, playing bar games together.
- ASSUMPTION: one person keeps score on one phone for the whole group.

## Goals
1. The scorekeeper can record points for a participant in an activity in 15 seconds or less after participants and activities exist.
2. The top list always shows the correct total for each participant, ranked from highest to lowest, and the settle-up list always shows correct transfers (who owes whom, how much) for the recorded expenses, both without a manual step.
3. 0 data loss when the scorekeeper reloads the page or closes and reopens the browser on the same device.

## Non-goals
- A backend, server or user accounts. The data stays entirely in the browser (owner's words: "kept entirely in the browser").
- Sync or sharing between more than 1 phone.
- Rules or scoring logic for specific bar games (darts, pool, etc.). Points are entered by hand.
- Native mobile apps (app store).
- Payments, payment links or bank integration. The app shows who owes whom; the group pays outside the app.

## Success measures
- The group uses it for a full night out without falling back to paper or notes.
- The top list matches a manual count of the recorded points.
- Data is still there after a reload during the night.
- At the end of the night the group settles costs from the settle-up list without a separate calculation.

## Open questions (assumptions)
- ASSUMPTION: one phone, one scorekeeper.
- ASSUMPTION: points are whole numbers.
- ASSUMPTION: the same participant can get points in the same activity more than once (for example, several rounds), and all entries add up.
- ASSUMPTION: the same scorekeeper phone records the expenses (no separate expenses phone).
- ASSUMPTION: one currency per night; amounts are shown with the suffix "kr" (owner decision 2026-12-10).
