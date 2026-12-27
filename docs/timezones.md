# Times, days and timezones

How the app stores a time, turns it into something a person reads, and decides which day it belongs to. Read this before you write code that formats a time, compares days or stores a timezone.

---

## 1. The model in five rules

1. **A time is an instant**: epoch milliseconds, the same number everywhere. Nothing else is stored or sent as a time.
2. **A timezone is an IANA name** (`Europe/Prague`), never an offset. An offset is only right for one moment; the name also knows when the clocks change.
3. **A session carries its own timezone**, the one it was started in. Every hour and day of that session is read in it, on every screen and for every reader. A night in Tokyo stays a night in Tokyo when you look at it from Prague.
4. **A day is a string**, `yyyy-MM-dd`, and days are compared as strings. A day has no instant until you say in which timezone.
5. **Only [`ZonedTime`](../src/libs/ZonedTime.ts) turns instants into clock times and back.** No other file does the arithmetic, and nothing uses the device's own clock fields (`getHours()`, `startOfDay()`) on a session's time.

---

## 2. Three timezones

| Timezone    | What it is                                                                                              | Who sets it                                                                                                                          | What it's for                                                                                  |
| ----------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| **Device**  | What the phone or browser reports now. Read afresh each time, because it changes while the app is open. | The system                                                                                                                           | "Today" in the calendar and the statistics, and the account's timezone while that is automatic |
| **Account** | `user_data.timezone`: a name and an `automatic` switch                                                  | Automatic: the app, when the device has moved, once app open has answered and then each time it comes to the front. Manual: the user | The timezone a new session starts in, and the one for a session that has none                  |
| **Session** | `session.timezone`                                                                                      | Set once, at the start. After the session ends the user can change it on the session's timezone screen                               | Every hour and day of that session                                                             |

**A session without a timezone** (some old ones) is read in the account's, and if there's no account data yet, in the device's. `getSessionTimezone(session)` decides this. The calendar, the statistics and the notifications are handed the account's timezone and use it the same way.

**A new session** takes the account's timezone. While that is automatic, it takes the device's current one, so a session started in the first second after landing is right even before the account has caught up (`DateUtils.getCurrentTimezone()`).

**Times read in the reader's timezone, on purpose.** Two live lines, a friend who's drinking now ("since 20:15") and a group's running session, and the notification list. They answer "how long ago", not "when was that night".

---

## 3. Which day a session belongs to

**The day its `start_time` is on, in its own timezone, by the hour its owner's day starts at.** That hour is midnight until somebody chooses another, and then it counts for sessions logged live only: with 6, one started at 01:30 on Saturday is on Friday. [`day-boundary.md`](day-boundary.md) has the rules and the reasons. `getSessionDay(session, dayStartHour)` returns the day. The calendar, the day list, the day filter, the Home and profile cards, the statistics, the feed's "Yesterday" and the last-session banner all use that one answer.

- A session that runs past midnight counts whole on the day it started. Its drinks keep their own hours: a drink at 01:30 is a 01:30 drink on the evening before.
- Drinks are never split across days, months or weeks.
- Whose hour it is matters: a friend's session is on the day its owner sees it on, so the hour comes from the owner's preferences.

**A day entry** (a session added afterwards for a day) has a day and no hours, and no day start hour moves it. It's stored as the first instant of the picked day in the account's timezone. If that day hasn't begun there yet, the entry takes the device's timezone, where it has: the picked day always wins, and no entry starts in the future.

**Today** is the device's day by the user's own day start hour, from `useToday()`, for everything that has a "today": the calendar, the date picker, the statistics windows, "Yesterday". It moves when the next day starts, when the user picks another hour, and when the app comes to the front. It asks `Intl` for the timezone, because `Date` can stay on the clock from launch (section 6). Outside a component the same day comes from `DateUtils.getToday()`. Don't take it from `new Date()`. The one exception is the last day a session's own date screen offers: that's today in the session's timezone, by the same hour, so a session can't be moved to a day that hasn't begun where it was. A session that has already begun can be on tomorrow's date in its own timezone (a shared session hosted further east, say). The calendar then reaches to that day, so the session isn't hidden until then.

**The current week, month or year** is always the one today is in. Its numbers reach to the calendar's last day when that's in the same period, and never past the period's own end: on the evening of 31 December, December is still the current month, and a session already on 1 January where it takes place counts in January.

---

## 4. The hard cases

| Case                                                                                | What the app does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A clock time that doesn't exist** (02:30 on the night the clocks go forward)      | Moves forward by the gap: 02:30 becomes 03:30. Never backwards, which could land on the day before.                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| **A clock time that happens twice** (02:30 on the night they go back)               | The first one. The same on every device. This and the rule above are the `compatible` rule of `Temporal` and RFC 5545.                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **Clocks that change at midnight** (Santiago, Havana, Cairo, Beirut)                | The day starts at its first instant that exists, 01:00. Days are compared as strings, so an hour on either side can't end up on two days or on none.                                                                                                                                                                                                                                                                                                                                                                                                          |
| **Half-hour and 45-minute offsets** (Kolkata, Kathmandu, Lord Howe's half-hour DST) | Nothing special: offsets are kept in milliseconds.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| **A session across midnight**                                                       | Section 3.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **A session across a timezone border**                                              | Keeps the timezone it started in, to the end. All its times stay on one clock and in order.                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| **The account's timezone changes while a session is live**                          | The account changes, the running session doesn't. The next session gets the new one.                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| **The user changes a finished session's timezone**                                  | The instants stay, the clock times move (20:00 Prague becomes 14:00 New York). The screen asks first if that moves the session to another day.                                                                                                                                                                                                                                                                                                                                                                                                                |
| **The user moves a session to another date**                                        | The start keeps its clock time on the new day, also across a clock change. A live session from before the day start hour stays after midnight, so it starts on the date after the picked day. The end and the drinks move by the same amount, so durations and order hold.                                                                                                                                                                                                                                                                                    |
| **The user corrects a time across midnight**                                        | The end is the next such time after the start: 20:00 to 02:00 ends the next day. If the next day's time is still in the future, the screen refuses it. The old end doesn't matter, so a session somebody forgot to end is put right in one go. The start of a session that was logged live goes to the nearest such time: 00:10 corrected to 23:40 is the evening before. A session entered afterwards keeps its day. A drink's time goes inside the session if it can, else as near as it gets. A day is shown next to a time that isn't on the start's day. |
| **A name the engine doesn't know** (a newer name on an old phone, or garbage)       | Its other spellings are tried (`Europe/Kyiv`, `Europe/Kiev`), then UTC. An abbreviation such as `CEST` counts as one, because iOS takes it without an error and reads it on the device's clock. A bad name shifts a clock time at worst. It never throws and never hides a session.                                                                                                                                                                                                                                                                           |
| **The device reports `GMT`, `UTC` or an old name**                                  | Stored under its current IANA name, `Etc/UTC` for the first two.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| **The device's timezone changes while the app is open**                             | Picked up when the app comes to the front: "today", the account's timezone and the times that go by the device.                                                                                                                                                                                                                                                                                                                                                                                                                                               |

---

## 5. The functions

**[`src/libs/ZonedTime.ts`](../src/libs/ZonedTime.ts): instants, clock times and days.** Pure. Every function that turns an instant into a time or a day, or back, takes the timezone. `formatDay` only words a day and needs none.

| Function                               | Answers                                                        |
| -------------------------------------- | -------------------------------------------------------------- |
| `getUtcOffset(ts, tz)`                 | How far the clock there is from UTC at that instant (ms)       |
| `getDay(ts, tz, hour?)`                | Which day it is there: `2026-12-25`                            |
| `getTimeOfDay(ts, tz)`                 | The hour and minute there                                      |
| `getStartOfDay(day, tz, hour?)`        | The first instant of that day there                            |
| `shiftDay(day, days)`                  | The day so many days later, or earlier                         |
| `setTimeOfDay(ts, tz, hours, minutes)` | The same day at another clock time                             |
| `setDay(ts, tz, day)`                  | The same clock time on another day                             |
| `formatTime(ts, tz)`                   | `21:05`                                                        |
| `formatDay(day, pattern, locale?)`     | A day in words, by a `date-fns` pattern: `Friday, 25 December` |

`hour` is the one the day starts at, midnight if it's left out. Leave it out for a date on the clock, and hand over `getSessionDay`'s for a session's day.

**[`src/libs/TimezoneUtils.ts`](../src/libs/TimezoneUtils.ts): names.** `getDeviceTimezone()`, `getCanonicalTimezone(name)` for storing and comparing, `sanitizeTimezone(name)` for handing a name to the engine. It loads before anything else and must never throw.

**[`src/libs/DateUtils.ts`](../src/libs/DateUtils.ts): the account.** `getAccountTimezone()`, `getCurrentTimezone()` for a new session, and `getLocalizedTime` and `getLocalizedDay`, which format an instant and fall back to the account's timezone.

**[`src/libs/DrinkingSessionUtils.ts`](../src/libs/DrinkingSessionUtils.ts): sessions.** `getSessionTimezone(session)` and `getSessionDay(session, dayStartHour)`. The rule behind the second is [`SessionDay.ts`](../src/libs/SessionDay.ts).

**[`src/libs/Statistics/localParts.ts`](../src/libs/Statistics/localParts.ts)**: `resolveLocalParts(ts, tz)`, the day, month, hour, ISO week and weekday in one go, for loops over many drinks.

### Calendar dates and `Date`

A calendar grid and `date-fns` work on `Date`. When a `Date` stands for a day and not for an instant, it's **noon of that day on the device's clock** (`dateStringToDate`). Noon exists on every day in every timezone. Midnight doesn't, and `new Date('2026-12-25')` is midnight in UTC, which is still the 24th in New York. Such a `Date` is only for drawing and for counting days, never for comparing with a session's time.

---

## 6. Where the clock data comes from

**The engine's own `Intl`**: Hermes on iOS and Android, the browser on web. It uses the system's timezone database, which the system keeps current. There's no timezone library and no bundled copy. The app used to replace `Intl.DateTimeFormat` on iOS with a polyfill that carried its own database. That copy aged, so the app read a clock an hour off in every country that changed its rules after the copy was made, and it held on to the timezone from launch.

**`Date` isn't that data.** On iOS `Intl` sees a new device timezone within a second, while the fields of `Date` (`getHours()`, and all of `date-fns`) can stay on the one from launch until the app is started again. Hermes keeps it, and React Native has no way to tell it. So never mix the two: an instant goes through `ZonedTime`, and a `Date` only ever stands for a day (section 5).

An offset costs one `formatToParts` call and is kept per timezone and month: 12 calls for a year. A month with a clock change is searched once for the moment of the change, which takes 15 or 16 more. So a year in Prague, with two changes, costs about 45 calls, and three years about 130. After that everything is integer arithmetic, however many sessions there are.

**The list in the picker** ([`src/TIMEZONES.ts`](../src/TIMEZONES.ts)) is ours, because Hermes has no `Intl.supportedValuesOf`. It holds the current names; `timezoneBackwardMap` leads from old names to them. A unit test compares both with the timezones the test runtime knows, so an update of Bun or Node that brings a new timezone fails the test and names what to add.

**Stored under one name.** Engines disagree about names: Chrome says `Asia/Calcutta`, Safari `Asia/Kolkata`. Every write goes through `getCanonicalTimezone`, and so does every comparison, so two devices with the same clock don't take turns rewriting the account.

---

## 7. The server

kiroku-api keeps the instants and the names it's sent. It cuts days in one place, a group's month, by each member's day start hour and the session's timezone, then the member's account's, then UTC. The app differs in one case: it reads a friend's session without a timezone in the reader's account's timezone. It uses Node's `Intl`.

Sessions are fetched by instant, so the app asks for two days more than the months it draws: the first day of a month begins up to 26 hours apart around the world, and up to 12 later for somebody whose day starts at noon. `SessionWindow.getWindowFrom` says where such a window starts, for the user's own sessions and for a friend's.

---

## 8. Tests

- [`ZonedTime.test.ts`](../__tests__/unit/libs/ZonedTime.test.ts) pins the cases of section 4, and checks every timezone in the list against `Intl` around each clock change.
- `bun run test:timezones <files>` runs tests as if on machines in Prague, Santiago, Kathmandu and Auckland. CI does it with the whole unit suite on every pull request, next to the usual run on UTC. A test that only passes because its machine is in one place fails there.
- Write a new time test with an explicit timezone and a fixed instant, and fake the clock if the code asks for today.
