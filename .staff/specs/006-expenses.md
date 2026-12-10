# 006-expenses: Expenses and settle-up

Verdict: accept | Date: 2026-12-10

## Problem
Owner's words: "can you add a page where you can add expenses for each user, so at the end of the day it say who has paid what, and also gives an overview of who owes who what".
The group shares costs during the night (one person pays for something that several people share). Today the app cannot record this, so at the end of the night nobody knows who has paid what or who owes whom.

## User story
As the scorekeeper for the group, I want to record each expense with who paid it and who shares it, so that at the end of the night the app shows who has paid what and who owes whom, and we can settle up.

## Scope
1. **Expenses page.** A fourth tab "Expenses" in the existing tab bar. It uses the same players as the score tracker (no separate player list).
2. **Add an expense.** Fields: who paid (1 player), amount, what for (text), and who shares it (1 or more players, ticked from the player list).
   - ASSUMPTION: by default all players are ticked as sharers; the user can untick players.
   - ASSUMPTION: the payer does not have to be a sharer (for example, Ola buys a round only for Per and Kari).
   - ASSUMPTION: "what for" is optional; when empty, the expense shows as "Expense". Max 24 characters, like player names.
   - ASSUMPTION: the amount is larger than 0, with up to 2 decimals; both "." and "," are accepted as the decimal sign. Max amount 99 999.99.
   - ASSUMPTION: the amount is split equally among the sharers. When it does not divide exactly to 0.01, the shares differ by at most 0.01 and add up exactly to the amount; the extra 0.01 amounts go to the sharers in player-list order (the player added first gets the first extra 0.01).
3. **Expense list.** All expenses on the page, newest first, each showing what for, who paid, the amount and the number of sharers.
4. **Edit and delete an expense.** Tap an expense to change any field or delete it. Add, edit and delete show the same "Undo" toast (6 seconds) as scores. ASSUMPTION: same Undo behaviour as scores, for consistency.
5. **Paid in total.** A list of every player with the total amount that player has paid (sum of the expenses where that player is the payer), including players with 0.
6. **Who owes whom (settle-up).** Each player's balance = paid in total − sum of that player's shares. The list shows transfers "<debtor> pays <creditor> <amount>" so that after all transfers every balance is 0. The list uses the fewest transfers that a "largest debtor pays largest creditor" method gives; this is never more than (number of players with a non-zero balance − 1). When all balances are 0, the list shows "All square".
7. **Amount display.** Amounts are shown with 2 decimals and the suffix "kr" (for example "120.50 kr"). Owner decision 2026-12-10.
8. **New night.** ASSUMPTION: an expense belongs to the night, so both "clear scores only" and "clear everything" also clear all expenses. The "clear scores only" choice text must say that expenses are cleared too.
9. **Storage.** Expenses are saved in browser storage with the rest of the data, and nothing is sent to a server. Data saved by the current version (players, games, scores, no expenses) loads with nothing lost and 0 expenses.

## Out of scope
- Uneven splits (custom amount or percentage per person). Moved to "Later".
- Multiple currencies or currency conversion. Moved to "Later".
- Marking a transfer as paid, or a history of settled transfers. Moved to "Later".
- Share or export of the settle-up list. Moved to "Later".
- Payments, payment links or bank integration (non-goal).
- Removing or renaming players (already in "Later"; because players cannot be removed, an expense never refers to a missing player).
- Categories, receipts, photos, tips or tax.

## Acceptance criteria
Reaching the page
- [ ] AC1: Given the app is open, when the user taps the "Expenses" tab in the tab bar, then the Expenses page shows the expense list, the paid-in-total list and the settle-up list.
- [ ] AC2: Given no players exist, when the user opens the Expenses page, then the page shows that a player must be added before expenses can be recorded, and no expense can be saved.

Add an expense
- [ ] AC3: Given players Ola, Per and Kari exist, when the user opens "add expense", then Ola, Per and Kari are all ticked as sharers.
- [ ] AC4: Given players Ola, Per and Kari exist, when the user adds an expense with payer Ola, amount 300, what for "Pizza" and all 3 sharers, then the expense list shows "Pizza", Ola, 300.00 and 3 sharers.
- [ ] AC5: Given players exist, when the user tries to save an expense without a payer, with no sharers ticked, with an empty amount, with amount 0, with a negative amount, with text, with more than 2 decimals (for example 10.555) or with an amount above 99 999.99, then no expense is saved and all lists stay the same.
- [ ] AC6: Given players exist, when the user enters the amount "12,50", then the expense is saved with amount 12.50.
- [ ] AC7: Given players exist, when the user saves an expense with an empty "what for", then the expense is saved and shows as "Expense".
- [ ] AC8: Given players exist, when the user enters a "what for" text longer than 24 characters, then at most 24 characters are kept.

Paid in total
- [ ] AC9: Given Ola paid 300 and 50 in 2 expenses, Per paid 20, and Kari paid nothing, when the user views the paid-in-total list, then it shows Ola 350.00, Per 20.00 and Kari 0.00.

Who owes whom
- [ ] AC10: Given only expense: Ola paid 300 shared by Ola, Per and Kari, when the user views the settle-up list, then it shows exactly 2 transfers: "Per pays Ola 100.00" and "Kari pays Ola 100.00".
- [ ] AC11: Given Ola paid 60 shared by Ola, Per and Kari, and Per paid 60 shared by Ola, Per and Kari, when the user views the settle-up list, then it shows exactly 2 transfers: "Kari pays Ola 20.00" and "Kari pays Per 20.00".
- [ ] AC12: Given Ola paid 100 shared by Per only, and Per paid 100 shared by Kari only, when the user views the settle-up list, then it shows exactly 1 transfer: "Kari pays Ola 100.00".
- [ ] AC13: Given Ola paid 90 shared by Per and Kari only (payer not a sharer), when the user views the settle-up list, then it shows "Per pays Ola 45.00" and "Kari pays Ola 45.00".
- [ ] AC14: Given players were added in the order Ola, Per, Kari, and Ola paid 100 shared by Ola, Per and Kari, when the user views the settle-up list, then it shows exactly "Per pays Ola 33.33" and "Kari pays Ola 33.33" (Ola's own share is 33.34).
- [ ] AC15: Given no expenses, or only expenses where each player paid exactly their own share, when the user views the settle-up list, then it shows "All square" and no transfers.
- [ ] AC16: Given any set of expenses, when the user applies every transfer in the settle-up list to the balances (paid − share), then every player's balance is 0.00, and the number of transfers is at most (number of players with a non-zero balance − 1).
- [ ] AC17: Given any expense is added, edited or deleted, when the change is saved, then the paid-in-total list and the settle-up list show the new result without a page reload or another user action.

Edit and delete
- [ ] AC18: Given the only expense is Ola paid 300 shared by Ola, Per and Kari, when the user taps it, changes the amount to 150 and saves, then the list shows 150.00, Ola's paid total is 150.00, and the settle-up list shows "Per pays Ola 50.00" and "Kari pays Ola 50.00".
- [ ] AC19: Given the only expense is Ola paid 300 shared by Ola, Per and Kari, when the user taps it, changes the payer to Per and saves, then Per's paid total is 300.00, Ola's is 0.00, and the settle-up list shows "Ola pays Per 100.00" and "Kari pays Per 100.00".
- [ ] AC20: Given the only expense is Ola paid 300 shared by Ola, Per and Kari, when the user taps it, unticks Kari and saves, then the settle-up list shows exactly 1 transfer: "Per pays Ola 150.00".
- [ ] AC21: Given an expense exists, when the user edits it to a value that AC5 does not allow, then the change is not saved and the expense is unchanged.
- [ ] AC22: Given the only expense is Ola paid 300 shared by all, when the user taps it and deletes it, then the expense list is empty, every paid total is 0.00 and the settle-up list shows "All square".
- [ ] AC23: Given the user has just added, edited or deleted an expense, when the user taps "Undo" in the toast within 6 seconds, then the expense list, paid totals and settle-up list are the same as before that change.

New night
- [ ] AC24: Given players, games, scores and expenses exist, when the user opens "New night", then the "clear scores only" choice states that expenses are also cleared.
- [ ] AC25: Given players, games, scores and expenses exist, when the user picks "clear scores only", then no scores and no expenses remain, every player and game is still listed, and the settle-up list shows "All square".
- [ ] AC26: Given players, games, scores and expenses exist, when the user picks "clear everything", then no players, games, scores or expenses remain.
- [ ] AC27: Given the "New night" confirm step is open, when the user cancels, then all expenses are unchanged.

Storage
- [ ] AC28: Given expenses exist, when the user reloads the page or closes and reopens the browser on the same device, then all expenses, paid totals and the settle-up list are the same as before.
- [ ] AC29: Given browser storage holds data saved by the app before this change (players, games and scores, no expenses), when the user opens the new version, then all players, games, scores and totals are the same as before and the Expenses page shows 0 expenses and "All square".
- [ ] AC30: Given the app is in use, when network traffic is inspected in the browser developer tools, then no expense data is sent to any server.

Layout
- [ ] AC31: Given a phone screen 375 px wide, when the user does every action in AC1 to AC27, then each action works without horizontal scrolling.

## Open questions
1. ASSUMPTION: default split is equally among all players, all ticked by default. Confirm.
2. ASSUMPTION: the payer does not have to be one of the sharers. Confirm.
3. ASSUMPTION: amounts have up to 2 decimals, uneven 0.01 remainders go to sharers in player-list order, "," and "." both accepted, shown with 2 decimals and no currency symbol, max 99 999.99. Confirm, or name a currency symbol (for example "kr").
4. ASSUMPTION: "what for" is optional (empty shows "Expense"), max 24 characters. Confirm.
5. ASSUMPTION: "New night" clears expenses in both choices (they belong to the night). Confirm, or say that "clear scores only" should keep expenses.
6. ASSUMPTION: add, edit and delete of an expense get the same 6-second Undo toast as scores. Confirm.
7. Engineer: the current storage loader (app/storage.js) returns an empty state for any other STATE_VERSION. A version bump without a migration from version 1 would wipe existing data and fail AC29. Choose a migration or a backward-compatible field and record it in a decision.
8. Designer: place the "Expenses" tab, the add/edit expense sheet (payer, amount, what for, sharer ticks) and the two summary lists. The current points keypad is whole numbers 0 to 9999, so the amount input needs decimals.

## Owner answers (2026-12-10)
- Split: equal split, all players ticked by default, can untick per expense. Confirmed.
- Currency: show "kr" after amounts, for example "120.50 kr". (Replaces the "no symbol" assumption.)
- New night: both choices clear expenses. Confirmed.
- The other assumptions (payer need not be a sharer, decimals/max/remainder rule, optional "what for", Undo toast) were not challenged by the owner and stand as written.
