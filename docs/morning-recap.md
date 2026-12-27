# Morning recap

The day after a night that was never ended, a full screen takes the user back to it, asks what's missing and ends the session at its last drink.

Asked for on 2026-12-26. §12 says which decisions are Petr's and which wait for him.

Flag: `MORNING_RECAP`, off in every build, internal ones included, until the recap can open by itself. It counts only together with `SESSION_OPS` (`useMorningRecapEnabled`, `isMorningRecapEnabled`). It needs nothing new from kiroku-api.

The rules and the save come first (§2 to §8, all but what §2 leaves to the code that opens it). The screen (§9) builds on them. The bar on Home and opening by itself come next.

## 1. What the user gets

1. The app comes to the front and last night's session is still running. A full screen opens over it, presented like the onboarding.
2. The clock on it runs back from this morning to the first drink. Each logged drink lights up as the clock passes it, then shrinks to a dot.
3. The night plays forwards. It stops where nothing was logged for a long time, and after the last drink, and asks what's missing there.
4. The user taps what they had. Every tap adds one drink with a rough time, shown as "about". A tap on a token takes it back. "Nothing I remember" is as easy as going on.
5. The last screen says when the night ended. "Save and end the session" saves it. Nothing ends without that tap.
6. The cross keeps what was added and leaves the session running.

## 2. When it opens

`getRecapCandidate` answers this. All of it has to hold:

| Rule                                                                                                                                     | Why                                                                                                                                                                            |
| ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| It's the user's most recent session: the newest start that isn't in the future                                                           | A night with another one after it isn't last night. A session dated ahead doesn't count                                                                                        |
| It's still running, in both copies the device has: the stored one and the live one                                                       | A night the user ended never opens it. One copy alone can be hours behind                                                                                                      |
| It's their own live session in the Sessions v2 format, not a shared one and not one that others' rounds reach                            | Older sessions can't take a drink with a time of its own. Ending a shared session is its host's. For rounds see below                                                          |
| Something is logged in it                                                                                                                | There is nothing to walk through otherwise                                                                                                                                     |
| 06:00 has passed since it started, on the clock of the place the device is in now                                                        | Before that it's the same night                                                                                                                                                |
| Its last drink is between 4 and 30 hours old, both included                                                                              | Under four hours the night may still be going on. Closing forgotten sessions is a setting the user can switch off, and without the upper limit "last night" could be weeks ago |
| From its first drink to its last is 16 hours or less                                                                                     | A longer one is as a rule a forgotten session used again the next night. A festival that long is left out too, on purpose                                                      |
| It wasn't typed in the next morning: not (all its drinks in one group, and all of them between 06:00 and noon in the session's timezone) | Those drinks have the morning's times, and asking what came after 09:00 makes no sense                                                                                         |
| Its recap wasn't saved or left before on this device                                                                                     | Once per session                                                                                                                                                               |

"Now" is the server's time (`getRecapNow`), because drinks are stamped with it. A phone whose clock was moved overnight doesn't open the recap early.

06:00 is the same for everybody, also for somebody whose own day starts at another hour ([day-boundary.md](day-boundary.md), section 9). It says when a night is over, not which day it counts on. For the same reason the most recent session is the one with the newest start, whatever day the calendar has it on.

**A joined night** ([joined-sessions.md](joined-sessions.md)) is the user's own to end, and the recap still leaves it alone. A round reaches everybody whose session is running. Whoever went home and forgot theirs goes on getting the others' drinks, and the recap would show them as drinks they had and end the night at the last one. A link nobody else has joined counts too, and so does a night that has left its link with a round in it.

**A recap the user had added a drink in** comes first and goes on where it was, for as long as its session is running in both copies. The rest of the table no longer matters: what they remembered would be lost otherwise. One that was only opened has nothing to lose, so the table decides. If the session was used again that evening, nothing covers the screen.

**What the code that opens it adds:**

- The device has heard from the server since the app came to the front. Without a connection the recap waits for the next time.
- It opens over Home or over the session's own live screen. After the cross the user is back where they were, after saving on Home.
- At a cold start the app stays on Home when last night's session looks like a candidate, and the recap follows once the server has answered. After five seconds, or once the user has tapped something, it waits for the next time.
- It gives way to anything else that wants the screen.

**Worked through** (times on the clock where the session took place, the device in the same place):

| Night                                                      | Opened              | Recap                                                                   |
| ---------------------------------------------------------- | ------------------- | ----------------------------------------------------------------------- |
| 23:00 to 03:30                                             | 08:00               | yes                                                                     |
| 21:00 to 05:10                                             | 09:00               | not yet, the last drink is 3 h 50 min old                               |
| the same                                                   | 09:30               | yes                                                                     |
| 01:00 to 02:30                                             | 06:30 the same date | yes                                                                     |
| 11:00 to 15:00                                             | 20:00 the same day  | no, 06:00 hasn't passed                                                 |
| the same                                                   | 08:00 the next day  | yes                                                                     |
| 22:00 to 07:00                                             | noon the same day   | yes, 06:00 passed during the night and the last drink is five hours old |
| everything typed in at 09:00                               | the next morning    | no                                                                      |
| 12:00 to 05:00                                             | 10:00               | no, 17 hours                                                            |
| 20:00, never closed                                        | three days later    | no                                                                      |
| 20:00 to 23:00 in Prague, the phone in New York by morning | 05:30 in New York   | no, 06:00 hasn't passed there                                           |

## 3. The night's drinks

The device has two copies of a running session: the stored one, which hears from the server, and the live one, which hears from this device's taps. Either can lack a drink the other has. So the night is always the two put together (`getRecapNight`):

- every drink either copy knows,
- of two versions of one drink the newer, and a removal is final,
- the start as the live one has it. A start moved on this device reaches the stored copy only with the server's answer, and the save sends the start along with the end,
- the name, the visibility and everything else as stored.

The rule above, the plan, the end and the save all use this. None of them reads one copy.

## 4. What it asks

`planRecap` works this out from the night's drinks.

**Groups.** Many nights are logged a few drinks at a time. Drinks within 10 minutes of the first one of their group are one group: one mark on the line, one step of the replay ("3 beers and a wine, 21:04"). It's counted from the group's first drink, so a slow evening can't chain into one long group.

**Questions.** A gap runs from the last drink of one group to the first of the next. The two longest of 90 minutes or more are asked about, in the order of the night. Of two equally long ones the earlier wins. Then always: what came after the last drink. A night with one group gets that question only. A drink forgotten before the first group can't be placed.

**Pace.** How far apart added drinks land after the last one. The gaps under 90 minutes, added up, divided by the number of drinks in the groups that follow them. Held between 20 and 45 minutes. It's 30 when the night doesn't tell: fewer than three drinks, no such gap, or less than 10 minutes a drink, which means they were typed in together.

**The line** of the night starts at the whole hour before the first drink and has room for three hours after the last one, so it never grows under the user's finger. It's at least four hours long. Past eight hours only every second hour is named.

| Night                                          | Groups | Questions                   | Pace                                  | Line           |
| ---------------------------------------------- | ------ | --------------------------- | ------------------------------------- | -------------- |
| 19:35, 20:15, 21:00, 22:55, 23:50              | 5      | 21:00 to 22:55, after 23:50 | (40 + 45 + 55) / 3 = 46.7, held at 45 | 19:00 to 03:00 |
| 20:12                                          | 1      | after 20:12                 | 30                                    | 20:00 to 00:00 |
| five drinks at 21:04 and 21:05                 | 1      | after 21:05                 | 30                                    | 21:00 to 01:00 |
| three at 20:00, three at 21:00, three at 22:00 | 3      | after 22:00                 | (60 + 60) / 6 = 20                    | 20:00 to 01:00 |
| four at 20:00, one at 21:20                    | 2      | after 21:20                 | 80 / 1, held at 45                    | 20:00 to 01:00 |
| one at 19:00, nine at 20:25                    | 2      | after 20:25                 | 85 / 9 = 9.4, under 10, so 30         | 19:00 to 00:00 |
| two at 20:00, two at 22:00                     | 2      | 20:00 to 22:00, after 22:00 | no gap under 90, so 30                | 20:00 to 01:00 |

## 5. Where added drinks go

`placeAdded` gives every added drink a rough time. They all shift with each tap, so they're worked out afresh and never stored.

- **In a gap:** spread evenly between the two logged drinks, never on either.
- **After the last drink:** one pace apart, at most three hours after it and never past now. When more were added than fit, they share the time there is.
- Rounded to five minutes, the limit downwards.

For the first night above, with 45 minutes between drinks:

| Added          | Rough times                       | The end     |
| -------------- | --------------------------------- | ----------- |
| one in the gap | 22:00                             | 23:50       |
| two in the gap | 21:40, 22:15                      | 23:50       |
| one after      | 00:35                             | about 00:35 |
| two after      | 00:35, 01:20                      | about 01:20 |
| four after     | 00:35, 01:20, 02:05, 02:50        | about 02:50 |
| five after     | 00:25, 01:00, 01:40, 02:15, 02:50 | about 02:50 |

**A drink logged meanwhile.** Each added drink remembers the stretch it was added in. The night may have changed by the time the recap is opened again (a drink logged on another device, or on Home):

- What was added after the last drink stays right after it, by the same rule, and before the new one. After 23:50 with a drink at 09:10 since, two added ones are still at 00:20 and 00:50, not spread over the morning.
- What was added in a gap goes by the gap that starts at the same drink. When that one is no longer asked about, the drink keeps to its own stretch. It's listed under the last question then, which is always asked, so it can still be taken back.

## 6. When the session ends

At its last drink, logged or added (`recapEnd`). A drink added after the last logged one moves the end with it, and taking it back moves the end back. A drink added in a gap never does. The end is said as "about" when an added drink is later than the last logged one. It's never before the session's start, which the server would refuse.

## 7. Saving

`finishRecap` is the only thing that writes to the session. Nothing is sent while the user is tapping.

1. It reads the session again. If it isn't running in both copies any more (ended, closed or deleted elsewhere), or was shared or joined with others meanwhile, it writes nothing. The recap says so and offers to open the session, if there still is one.
2. It checks that every added drink fits: 99 units in a session, and no drink type the user counts as 0 units. If one doesn't, nothing is written.
3. It adds the drinks, one `add_entry` op each, with the rough time and the id the drink got at the first tap. Drinks already in the session are skipped. If the app refuses one all the same, it stops here and the session goes on.
4. On saving, it ends the session at its last drink. What it saves is the whole night of §3.
5. It marks the session as done, clears the draft and leaves a note for the bar on Home.

The cross does the same without step 4, and leaves no note.

**When it's refused**, by Save or by the cross, the recap says which of the added drinks don't fit and why: the night filled up on another device, or their type was set to 0 units meanwhile. "Take it back" removes just those and goes back to where the user was. "Leave without adding anything" always works, whatever the reason: the session stays as it was, and the recap counts as seen. The cross works there too, and keeps the draft for later. When no drink is in the way there's "Try again" instead.

It goes by the newest draft, so a drink tapped right before "Save" is in it. Taps after that count for nothing. If a drink from another device arrives in that moment, the end moves with it, so the bar and the screen say the end that `finishRecap` answers.

**Twice.** A second tap gets the answer of the first. If the app was closed halfway, the draft is still there and the recap goes on: the ids are the same, so no drink is added twice, on the phone or on the server. A drink that got into the session and was then taken back is removed from it.

**Offline** the ops wait in the queue in this order, so the end never overtakes a drink.

**After saving** the user is on Home, with a bar that names the new end: "Friday evening ended about 00:35", and Edit, which opens the ended session. There's no Undo: a session can't be reopened once it has ended.

**The night stays on its day.** The day comes from the session's start and its type ([day-boundary.md](day-boundary.md), section 3), and the recap changes neither. A night without a name of its own is called by the hour its owner's day starts at, on the bar like everywhere else.

**Before a tap counts** the chips check the same two things as step 2 (`checkRecapDrink`). At 99 units they stop, with a line that says why. A type counted as 0 units has no chip.

## 8. What's stored

All three stay on the device and go when the user signs out.

| Key                   | Holds                                                                                                            | Written                           |
| --------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| `MORNING_RECAP_DRAFT` | The session, the added drinks with their ids and stretches, the ids of those taken back, the step. One at a time | With every tap                    |
| `MORNING_RECAP_DONE`  | When each session's recap was saved or left. Kept for 30 days, far longer than a session can qualify             | After a save and after the cross  |
| `MORNING_RECAP_ENDED` | The session just ended, its end and whether that's "about"                                                       | After a save, for the bar on Home |

## 9. The screen

`/recap` shows the night §2 picks. With the flag off it's "not found", and with no night to show it goes Home. It fills a phone's screen and is a card over the dimmed app in a wide window, like the onboarding.

- **Opening:** 1.9 seconds, a tap skips it, reduced motion gets a cross-fade without movement. It lands on the first drink: its icon, its time, "Your first beer". A recap that was left halfway fades in where it was, without the opening.
- **First screen:** the first drink whole, the later ones as dots with no type, and a line that says how many are logged. Seeing the full list can make the missing ones harder to recall. The dots still show how long the night was and where it goes quiet. "Nothing's missing" goes straight to the end.
- **The walk:** each dot grows into its drink as the night reaches it. Drinks after the current question are still dots. The replay never takes more than four seconds, a tap ends it, and what has played once doesn't play again. With reduced motion there is none.
- **Groups on the line:** groups too close to draw apart are one mark with a number, and are named together under the clock.
- **Chips:** six drink types in the order of the live card, and "Something else" for `other`. Nothing is preselected. An added drink gets the size and strength last used for its type, or else the user's usual ones, as on the session screen. The order is set when the recap opens, and nothing on the screen moves when a drink is added, taken back or refused.
- **The line:** the last added drink sits at its own time, right before the end. Others that don't fit one by one become one mark with their number ("+4").
- **The summary:** what was logged, what was added, and when the session will end. The end and the sentence about saving are always in sight; on a short phone only the lists above them scroll. A window lower than 540 points (a phone on its side, a browser zoomed in) scrolls as a whole instead.
- **Buttons:** the way forward and Save ignore a tap for 600 ms after a screen appears, and the second click of a double click, so nobody taps through to the end by accident.
- **Going back:** the arrow and Android's back button go one step back. On the first screen Android's leaves, like the cross.
- **While it saves** nothing takes a tap. If the session was ended, deleted, shared or joined with others meanwhile, or lost its last drink, the recap says which as soon as the device knows, so nobody goes on adding drinks for nothing. What was added isn't kept then, and it says that too, unless another browser tab saved it. A shared or a joined one goes on running, and "Open the session" leads to its live screen. The message stays when the app empties the live session, as it does for one that was ended on another device.
- **Two browser tabs** share the added drinks. The cross in one closes the recap in the other.

**Recap (test)** in a session's menu shows the recap of any past session of at least one drink and at most 16 hours. It's for builds that don't come from a store, needs no flag, and saves nothing. Unless the night really was last night, it pretends to be 09:12 the morning after. The same check guards its address, `/recap/preview/<session>`.

Times are read in the session's timezone, like everywhere else ([timezones.md](timezones.md)).

## 10. Where it lives

| What                                                                | Where                                                  |
| ------------------------------------------------------------------- | ------------------------------------------------------ |
| When it opens, the plan, the times, the end, the changes to a draft | `src/libs/MorningRecap`. Pure, and always handed "now" |
| What's stored and sent                                              | `src/libs/actions/MorningRecap.ts`                     |
| The screen, its walk, line, opening and texts                       | `src/components/MorningRecap`. Reads no session itself |
| Where the night comes from, saving, leaving, and the test preview   | `src/screens/MorningRecap`                             |
| The limits                                                          | `CONST.MORNING_RECAP`                                  |
| Nights to try it on                                                 | `__tests__/utils/morningRecapNights.ts`                |

It calls the session functions everybody else uses (`addSessionEntry`, `removeSessionEntry`, `saveDrinkingSessionData`) and has no write of its own.

## 11. Not in it, and known holes

Not in the first version: nights with nothing logged, sessions the server has closed, shared and joined nights, sessions in the old format, opening it by hand (but for the test preview), setting exact times.

- Somebody who has sessions closed after less than four hours never sees it: theirs is closed before it could open.
- A watch that still holds the session can end it again, at its own "now".
- A drink tapped on Home's live card before the recap opens has the morning's time, and puts the recap off by four hours or more.
- If the server refuses one drink, the others and the end still go through, and the user isn't told. Rare: the session would have to be deleted or shared at that moment.
- A night that is joined with others while its recap is open can't be saved from it. The session goes on, without the drinks added in the recap.
- A save goes by what the phone holds. If the session was ended on another device and the phone hasn't heard yet, the recap's end replaces that one. Whatever opens the recap by itself has to wait for the server first.
- "Done" is known to one device. Another one can still offer a recap that was left with the cross.

## 12. Decisions

**Petr's:** full screen, not a card on Home. Any hour of the next day. Never for a night that was ended. The clock runs back. Every tap adds one drink. The session ends at its last drink, and one added after it moves the end. Rough times are fine. 06:00 is the same for everybody, whatever hour their day starts at.

**To confirm:**

| #   | Decision                                                               | Instead of                                                            |
| --- | ---------------------------------------------------------------------- | --------------------------------------------------------------------- |
| 1   | From 06:00, and the last drink 4 to 30 hours old                       | right after waking, or with no upper limit                            |
| 2   | Nights over 16 hours and nights typed in the next morning are left out | asking about every one                                                |
| 3   | 06:00 where the phone is now, by the server's time                     | the session's timezone, or the phone's own clock                      |
| 4   | Drinks within 10 minutes of the first are one group                    | every drink on its own                                                |
| 5   | At most two gaps, from 90 minutes                                      | every quiet stretch                                                   |
| 6   | The night's own pace, 20 to 45 minutes, and three hours at most        | a fixed one                                                           |
| 7   | A refused drink stops the save before anything is written              | saving the rest and saying which one is missing                       |
| 8   | A recap with something added goes on for as long as the session runs   | forgetting it with the night                                          |
| 9   | Edit after saving                                                      | Undo, which would mean holding the save back for a while              |
| 10  | A joined night is left out                                             | asking there too, once it can tell the others' drinks from the user's |
| 11  | "Yesterday" for a night that started between 06:00 and 17:00           | "Last night" for all of them                                          |
| 12  | A recap left halfway goes on without the opening                       | the opening every time                                                |
| 13  | "Something else" is a low row under the six types                      | a seventh chip like the others                                        |
