# The day boundary

A night out runs past midnight, a calendar day doesn't. A drink logged at 01:30 on Saturday belongs to Friday night, and yet it counted on Saturday, together with whatever came on Saturday evening ([#1924](https://github.com/PetrCala/Kiroku/issues/1924)). So everybody can choose the hour their day starts at.

Flag: `DAY_BOUNDARY`, off in every build, internal ones included, until kiroku-api stores the choice on production. Off, every day starts at midnight.

![The same sessions with a day that starts at midnight and at 06:00](images/day-boundary.webp)

It's 02:48 on the 27th in the picture. The 8 units on the 22nd were entered afterwards, so they stay.

Read [`timezones.md`](timezones.md) first: it says how an instant becomes a clock time and a day. This page is only about where a day begins.

---

## 1. The rules

1. **Everybody has a day start hour**, a whole hour from 0 (midnight) to 12. Whoever hasn't chosen is on midnight. The app proposes 6 and never applies it by itself.
2. **A session logged live is whole on the day it started.** Before the day start hour, that's the day before: with 6, a session started on Saturday at 01:30 is on Friday, and one started at 06:00 on Saturday. It's never split, however long it runs.
3. **A session entered afterwards keeps the date it was entered for.** Nothing moves it. Its stamp says the day and no hour, and most of them carry the first minutes of their date, so moving everything before 06:00 would put nearly all of them on the wrong day.
4. **The session's owner's hour decides its day**, for every reader. A friend sees it on the day the owner sees it.
5. **"Today" goes by the reader's own hour.** With 6, at 01:30 on Saturday the calendar still ends on Friday, and a new entry gets Friday's date.
6. **The day is worked out and never stored.** Choosing another hour re-tallies the whole history at once, and choosing the old one brings the old days back exactly.
7. **Clock times stay clock times.** A drink at 01:30 says 01:30.

With the flag off, and for somebody on midnight, every day, name and number is what it was before this existed. Tests hold that against output recorded from the version before (section 8).

---

## 2. When exactly a day starts

At the hour on the clock where the session took place, in the session's own timezone. Not a number of hours after midnight: on the two nights a year when the clocks change, 06:00 comes five or seven hours after it.

| Case                                                                                           | What happens                                                            |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| The hour is skipped (day starts at 2, clocks jump from 02:00 to 03:00, or from 01:00 to 03:00) | The day starts when the clocks jump, at 03:00                           |
| The hour comes twice (day starts at 3, clocks go from 03:45 back to 02:45)                     | The day starts the first time. The repeated minutes stay in the new day |
| A session in another timezone than the reader's                                                | Read on its own clock, as before                                        |

`ZonedTime.getDay(ts, timezone, dayStartHour)` and `getStartOfDay(day, timezone, dayStartHour)` are the two sides of this and always agree: every instant is in exactly one day, between its start and the next one's.

---

## 3. Which sessions the hour applies to

`SessionDay.getDayOfSession(session, timezone, dayStartHour)` decides, and nothing else does. The hour counts when the session is running or has `type: 'live'`. With `type: 'edit'` the date in its own timezone counts. Some old sessions have no `type`. They're treated as entered afterwards: a day too early would be wrong, and the date they carry is the one they've always been shown on.

An entry stays on its date when it's given hours later. Somebody who enters Friday and then sets it to 01:00 means Friday night.

**One known gap.** Drinks a shared session no longer took can be kept as a session of one's own (`LateDrinks`). It's stored as entered afterwards, though its times are real, so kept drinks from 01:30 stay on the later date.

---

## 4. The value

`preferences.day_start_hour`, in the database `user_preferences/<uid>/day_start_hour`. Absent means not chosen yet. Zero means midnight was chosen, so nobody is asked twice.

It's a preference and not a field next to the timezone, because of who has to read it. Whoever draws a friend's sessions already has that friend's preferences, for the units and the colours, in the calendar, on a profile and in the feed. So the hour is there wherever a day is needed, with the same gate (friends who may see the sessions) and without another request.

- **Writing:** `setDayStartHour(hour)` through `POST /v1/preferences`, like any preference: shown at once, kept while offline, taken back with a message if refused. The user's other devices get it live.
- **Reading:** `useDayStartHour(preferences)` with the owner's preferences, `useOwnDayStartHour()`, or `getOwnDayStartHour()` outside components. They answer midnight while the flag is off, so nothing else needs to look at the flag.
- **A friend's change** reaches a reader with the next read of their preferences, as a new colour does. In a group's month it can take up to ten minutes to show for the others, because kiroku-api keeps the counted month that long.

---

## 5. What follows the hour

| Where                                                                  | How                                                                                                                                                                          |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Calendar (own, a friend's, full screen), day list, month totals        | Grouped by the session's day. It ends at today, or at a later day some session is already on                                                                                 |
| Date of a new entry, last day a date screen offers                     | Today by the user's hour. A session's date screen uses the hour in the session's timezone                                                                                    |
| Moving a session to another date                                       | The picked day is the one it ends up on. A session started at 01:30 and moved to Thursday starts on Friday's date at 01:30. Today isn't offered for it until that has passed |
| Changing a session's timezone                                          | The warning that it moves to another day compares days by the hour                                                                                                           |
| Statistics: units, alcohol-free days, streaks, weeks, months, weekdays | By the session's day. A drink's own hour stays the clock's                                                                                                                   |
| "Today", "Yesterday", the current week and month                       | Today by the reader's hour                                                                                                                                                   |
| Feed and profile cards, last session banner                            | "Yesterday" from the session's day and the reader's today                                                                                                                    |
| All sessions: list and search                                          | Newest day first, so an entry isn't left under a session from after midnight that belongs to the day before. Search finds a session by its day                               |
| Default names                                                          | Section 6                                                                                                                                                                    |
| How far back sessions are loaded                                       | Counted from the month today is in                                                                                                                                           |
| A group's month (kiroku-api)                                           | Each member's days by their own hour, the reader's "today" by theirs                                                                                                         |

**What doesn't follow it, on purpose:** clock times; the times in the notification list, which say when a message came; the Home feed's order, which is by start and shared with the server; the auto-close of a forgotten session, which counts hours; the drinks proposed for a time of day.

**Beside a time.** The day under a session's name is the session's. Where a clock time stands next to it and is on another date, the weekday comes with it: "Dec 25, 2026 · Sat 01:30".

**Shared sessions.** Everybody has the session in their own list and sees it there by their own hour, from the session's start, whenever they joined. Two people with different hours can have one session on two days. The other rule, the host's hour for all, would put a session on a day its owner's calendar says is over.

**The first day of tracking.** `earliest_session_at` is an instant and doesn't say what kind of session it was, so its date is taken as it is. The oldest session on the device can put the first day earlier.

---

## 6. Names

A session without a name is called after its weekday and part of the day. Before this, the hours up to 06:00 belonged to the night before for the name only, so a session called "Friday night" stood on Saturday.

- **On midnight, chosen or not:** as before.
- **With another hour:** the weekday is the session's day. Hours before the day start are its "night", and the morning begins at the day start. So with 4, a session started on Saturday at 05:00 is "Saturday morning", and with 8, one started at 07:00 is "Friday night". With 6, a session logged live has the name it had.

A group's running session is named by its host's hour when the host is the user or a friend. Where the owner's hour isn't known (an invitation, a host who's neither), the name is made as on midnight. The Apple Watch makes names itself (`SessionName.swift`), so the phone sends it the hour with the rest of the profile.

---

## 7. Data

**Nothing stored has to be rewritten.** What was checked, in the app, kiroku-api and its database paths, `kiroku-web`, `kiroku-admin-web`, `kiroku-cli`, `kiroku-ops` and the watch:

| Stored or computed outside the app                                                       | Depends on a session's day?                                                                          |
| ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Sessions (`start_time`, `end_time`, `timezone`, `type`)                                  | No, they're what the day is made from                                                                |
| `earliest_session_at`, `latest_session`, notification records, group and suggestion data | No, instants or copies                                                                               |
| `user_unconfirmed_days`                                                                  | Keyed by day, from an old version. Nothing writes or shows it any more                               |
| A group's month in kiroku-api                                                            | Yes. Counted when asked for and kept in memory for ten minutes. Moved to the hour in the same change |
| Pushes and emails                                                                        | No, none of them words a session's day                                                               |
| The watch, the lock screen, the Android notification                                     | No day and no daily total. Only the default name                                                     |
| `kiroku-web`, `kiroku-admin-web`                                                         | No sessions                                                                                          |
| Operations digest                                                                        | Counts days of the service in UTC                                                                    |
| `kiroku-cli` seed commands (development data)                                            | Yes, by calendar date in the session's timezone. Their sessions start in the evening                 |

**Older versions of the app** don't know the field. They show midnight days, their owner's and their friends', and they can't lose the value: a preference is written field by field.

**Going back.** Set `config/feature_flags/DAY_BOUNDARY` to `false`. It puts everybody on midnight and loses nothing, and a group's month goes back too. Removing the key isn't the same once the flag has been on: the app is off without it, but kiroku-api goes back to midnight only on an explicit `false`, so a group's month would keep counting by the stored hours.

---

## 8. Tests

- `ZonedTime`: every instant is in one day only, for every timezone in the list and hours 0 to 12, around each clock change.
- `SessionDay`: 05:59 and 06:00, across the boundary, an entry at 00:00, a session without a type, both DST days, a timezone other than the device's, each at several hours.
- **Same as before:** the calendar's months, the statistics, the names, the last session, the list of all own sessions and the starts of moved ones for a made-up history, recorded from the version before this one, compared with the flag off, with nothing chosen and with midnight chosen.
- Today at the boundary, a change of hour while the app is open, the last day the calendar shows, a friend with another hour than the reader.
- When the popup comes up and when it doesn't, what each way out of it stores, whose night the picture shows, and what the line under the picker says, in both languages.
- `e2e/web/tests/day-boundary-intro.spec.ts`: the popup asks once and the calendar follows it, the settings row takes it back, the cross chooses nothing, and the popup waits for a running session. The list of all own sessions, its search and the statistics follow both choices without a reload.

---

## 9. Next to the morning recap

The morning recap, a planned feature with a spec of its own, opens in the morning over a session that was left running. The two don't get in each other's way:

- It adds drinks to a session and ends it. Neither changes the start, so a night never changes day because of a recap.
- Its "next day" begins at 06:00, a fixed hour that says when a night is over. That's a question about the clock and not about counting, and it holds for people on midnight too, so it stays as it is. Somebody whose day starts later than 6 can get the recap while their calendar is still on the night before, which is right: it's about that night.
- It ends a session at its last drink. What ends one that's left running past the boundary is the recap's to say. Until then it counts whole on the day it started.

---

## 10. What the person sees

A session counts whole on the day it started, so a night that began at 20:30 and ran to 02:00 was always in one day (section 1). Only a session started between midnight and the chosen hour changes day. Every text and picture here keeps to that: it says "a session you started at 01:30", never "drinks after midnight".

![The popup at 06:00, at midnight and in Czech, and the screen in Preferences](images/day-boundary-popup.webp)

### The popup

`DayBoundaryIntro`, over Home, once per account. It has the picture, one paragraph on what the day used to do and why a later hour helps, the picker with 06:00 proposed, and a line that says what the hour on the picker does to the person's own sessions.

- The button stores the hour on the picker. At 00:00 it reads "Keep midnight" and stores 0, which is a choice too.
- The cross, Android's back button and Escape close it without a choice. The day stays at midnight and nothing is stored for the account. The device remembers it (`DAY_BOUNDARY_INTRO_CLOSED`), asks again after three days, and three times at most. After that the settings row is what's left.

It comes up when all of this holds (`isDayBoundaryIntroDue`):

1. `DAY_BOUNDARY` is on, app open has answered, and the account has no hour stored.
2. Home is in front with at least one session on it. A new account meets it only after its first session, when the calendar has something to show.
3. No session is running, no photo is up full screen and no other popup is up or due. It also keeps a day's distance from the feed's one-time screen.
4. It wasn't closed on this device in the last three days, nor three times before.

It waits a second on Home first, so it doesn't jump under a finger on its way to the plus button. Once per launch at most: if the server refuses the choice, the alert says so and the popup doesn't open again until the next launch.

### The picture

`DayBoundaryPreview` shows 24 hours from 18:00, so midnight is a quarter in and 06:00 is the middle. Each side of the line carries its day's calendar tile, drawn with the calendar's own styles, colours and totals. The bars are sessions in the colour of the day they count in; a bar the line cuts through keeps one colour.

The night is the person's own: their latest session that moves at the proposed hour. Somebody without one gets a sample with weekday names and no dates. Screen readers skip the picture, because the line under the picker says the same.

### The number

The line under the picker goes over the sessions on the device. It gives a number only once the whole history is there (`SESSIONS_LOADED_FROM` is 0). Until then it says which sessions move, without counting them.

### Settings

Preferences, "Start of the day": the same picture and picker, three short paragraphs on what the hour does, and Save. Save on 00:00 with nothing stored is an answer too and stores 0, unless app open hasn't answered yet: then another device's choice may not be here, and an hour nobody touched mustn't write over it. The line compares with the hour in force, so it also says when sessions go back to the day after.

### Popup and morning recap

The recap opens for a session that's still running, and the popup never does, so the two can't be due at once. They can follow each other: the recap ends the night, Home comes back with its bar, and a second later the popup could cover it. Whichever lands second adds the recap's bar to the popup's "nothing else is up" rule.

---

## 11. Decisions

| Decision                                         | Why                                                                                                                                        |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Whole hours, 0 to 12                             | Later than noon, "which day is Saturday lunch on?" has no good answer. Apps that offer a choice go by whole hours too                      |
| 6 is proposed                                    | The quietest hour for logging, from the issue. Two other drink trackers fix it at 6 and at 7                                               |
| History moves too                                | Nothing is lost and it can be taken back. A change from today on would leave a calendar with two meanings and no way to see where one ends |
| Owner's hour for the day, reader's for today     | One session has one day. The reader's calendar has to end where their own day is                                                           |
| A shared session goes by each member's hour      | Section 5                                                                                                                                  |
| Names follow the day                             | The name and the calendar must not name two different days                                                                                 |
| Not stored on the session                        | A stored day would have to be rewritten with each change of the hour, and by every version of the app that edits a start                   |
| Asked once, and the cross is a way out           | A popup that opens when somebody came to log must be passable without reading. The day stays at midnight until they say otherwise          |
| New accounts are asked after their first session | Before that there's no calendar to show the hour on                                                                                        |
| The popup counts the person's own sessions       | The past re-sorts, so it says by how much before anybody taps                                                                              |

Three looks were drawn for the popup. The night was picked because the reason and the effect are in one picture, and the picker moves both. The week before and after says what changes and not why, and most weeks have no session that moves. The sheet is the lightest and explains in words only.

![The night, the week before and after, and the sheet](images/day-boundary-looks.webp)
