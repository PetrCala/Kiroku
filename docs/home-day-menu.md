# Which day: the plus menu, an empty calendar day, and where a session was opened from

The plus on Home asked "Live or Edit?". Those are the app's words for how it stores a session. A person only knows which day they want to add drinks to. So the menu asks for the day, and a tap on an empty day in the calendar opens the drinks for that day.

Flag: `HOME_DAY_MENU` (sections 1 and 2). Off for store installs, on for test installs. Section 3, where a session was opened from, doesn't depend on it.

| First drink of                | Taps before | Taps now |
| ----------------------------- | ----------- | -------- |
| Tonight                       | 3           | 3        |
| Last night, through the plus  | 5           | 3        |
| An empty day, in the calendar | 4           | 2        |

---

## 1. The plus menu

### 1.1 Nothing is running

A sheet with one heading and three rows. Same sheet, same rows and same colours as before, only the words, the icons and one more row are new.

| Row         | Icon        | English, under it                    | Czech, under it                     |
| ----------- | ----------- | ------------------------------------ | ----------------------------------- |
| (heading)   |             | When was it?                         | Kdy to bylo?                        |
| Today       | `Stopwatch` | Monday, Dec 28. Add drinks as you go | Pondělí 28. 12. Přidávejte průběžně |
| Yesterday   | `History`   | Sunday, Dec 27. Add what you had     | Neděle 27. 12. Doplňte drinky       |
| Another day | `Calendar`  | Pick the date, then add what you had | Vyberte datum a doplňte drinky      |

The Czech rows are Dnes, Včera and Jiný den. `History` is a new icon, a clock with an arrow running backwards.

- **Today** starts a live session and opens it, as Live did. Friends see it at once, as they did.
- **Yesterday** opens the drinks with yesterday's date filled in. Nothing is asked in between, and nothing is stored until Save.
- **Another day** opens the date screen, as Edit did. It still opens on today: somebody who wants to put tonight in all at once, without a running session, does it there with one Confirm.

The menu writes out the dates, so nobody has to work out what "today" means at one in the morning.

### 1.2 Yesterday already has a session

Yesterday opens that session, and new drinks go into it. A second session for the same evening is nearly always a mistake, and holding the day in the calendar already works this way. Several sessions: the list of that day to pick from, the one holding the day opens.

The line under the row says so: "Sunday, Dec 27. Add to what you logged" / "Neděle 27. 12. Doplňte, co máte zapsané".

A separate second session still starts from the plus on the day's own list.

### 1.3 A session is running

- **The plus opens it.** No menu: with a session on, the plus is for the next drink. An earlier day goes in from the calendar. A screen reader hears "Open the running session" instead of "Start a session".
- **Unless it looks left over.** Some live sessions aren't ended the same night, and going straight into one would put tonight's drinks in last night's session. So the menu shows when both are true:
  - 06:00 has passed on the device's clock since the session started, and
  - its last drink is at least four hours old. With no drink in it, its start counts.

  The two numbers are the morning recap's (`docs/morning-recap.md`, section 2), read from the same constants.

With a left-over session the menu has the same three rows:

| Row         | What it does                                                                   | Line under it                                                                                                                                      |
| ----------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Today       | Opens the left-over session, to end it                                         | First end the session from Dec 27 / Nejdřív ukončete relaci z 27. 12.                                                                              |
| Yesterday   | Opens the left-over session when it's yesterday's. Otherwise as in 1.1 and 1.2 | Still running, last drink: 23:40 / Ještě běží, poslední drink: 23:40. Without a drink: Still running, no drinks yet / Ještě běží, zatím bez drinků |
| Another day | As in 1.1                                                                      | As in 1.1                                                                                                                                          |

If a session that isn't left over turns up while the menu is open (started on the watch or another phone), Today says "Open the running session" and opens it.

**Today doesn't end the old session by itself.** The drawing had that ("Start a new session. Sunday's ends at 23:40"). Whether the app may end a session without being told to is a decision of its own, which waits for how the morning recap does. Until then Today says what has to happen first and takes you there. Before this menu, the same tap put you into the old session without saying so.

### 1.4 Which day is "today"

The day the calendar ends on: `useToday()`, by the hour the person's day starts at (`docs/day-boundary.md`). Midnight for everybody until `DAY_BOUNDARY` is on. So at 01:00 on Tuesday:

- with a day that starts at midnight, Today is Tuesday and Yesterday is Monday, the evening that just ended,
- with one that starts at 06:00, Today is still Monday.

Either way the menu, the calendar and the saved session agree, and the dates are written out.

### 1.5 What time the session gets

- **Today:** now. It's a live session and its times are real. Its default name comes from them ("Monday evening").
- **Yesterday, and a tap on a calendar day:** the first moment of that day, type `edit`, exactly as holding the day does. A session entered afterwards says its day and no hour, and its default name is the weekday alone ("Sunday"). Making up "20:00" would put a time in the log that nobody gave.
- **Another day:** the same stamp, moved to the day picked on the date screen, as before.

### 1.6 The first session

The location question still shows once, when the live screen opens, so for a new person it stands between Today and the first drink, as it stood between Live and the first drink. Yesterday and Another day never ask. Moving the question behind the first drink belongs to the redesign of the first run (`docs/onboarding.md`).

### 1.7 Sessions that haven't loaded

Any row that would make a new session shows the same message as before ("Sessions not loaded") until the device has the person's sessions. Opening a running session always works.

### 1.8 The look

The menu is the app's shared one (`PopoverMenu`), so its rows and spacing are those of every other menu. Text, icons, colours and sizes are as in the picked drawing. The drawing had a little more air (under the heading and at the bottom), and that wasn't worth a menu of its own. Measured at a phone 393 wide:

| What                 | Size                                                 | Light / dark          |
| -------------------- | ---------------------------------------------------- | --------------------- |
| Heading              | 13, line 20, regular                                 | `#2F3339` / `#E1E7ED` |
| Row                  | 64 high, no line between rows                        |                       |
| Icon                 | 20 by 20, 22 to the text, centred on the row         | `#F5C400` in both     |
| Title                | 15, line 20, bold                                    | `#1F2329` / `#F0F6FC` |
| Line under the title | 13, regular, 4 under the title, one line at 393 wide | `#2F3339` / `#E1E7ED` |

At 320 wide the line under Yesterday takes two lines when that day has a session.

---

## 2. A tap on an empty calendar day

On the signed-in user's own calendar (Home, the full-screen calendar, their own profile), a tap on a day without a session opens the drinks for that day. Before, it opened the list of sessions, scrolled to a day with nothing on it.

- **A day with a session** opens the list, as before.
- **Holding a day** works as before, with one repair: when the day's only session is the one running, it opens on its live screen and not as an old session to edit.
- **Somebody else's calendar** is unchanged.
- **Today counts too.** An empty today opens an entry made afterwards, as holding it does. A live session starts from the plus.

**Empty means known to be empty.** The app holds the sessions of the last months and reads older ones when they're looked at. A tap makes a new session only when all of these hold, and otherwise does what it did before:

1. the person's sessions have loaded,
2. the day isn't after today,
3. no session is on it, a running one included,
4. the device holds that day: it isn't older than where the held sessions reach (`SessionWindow.getLoadedFrom`), or it's before the account's first session.

A session deleted a moment ago, with Undo still on screen, is gone for this purpose, as it is for the calendar itself.

---

## 3. Where a session was opened from

`opened_from` on a session: one word, set when the session is made and never changed.

It answers one question: which ways of adding do people use? From 1.0.5 on the stored data doesn't show it any more, and without it nobody can tell whether this menu helped.

| Value            | The session was made by                                                   |
| ---------------- | ------------------------------------------------------------------------- |
| `plus_live`      | the plus, Live (the menu without `HOME_DAY_MENU`)                         |
| `plus_edit`      | the plus, Edit (the same)                                                 |
| `plus_today`     | the plus, Today                                                           |
| `plus_yesterday` | the plus, Yesterday                                                       |
| `plus_other_day` | the plus, Another day                                                     |
| `calendar_tap`   | a tap on an empty calendar day                                            |
| `calendar_hold`  | holding an empty calendar day                                             |
| `day_list`       | the plus on the list of sessions                                          |
| `first_drinks`   | the list of drinks on Home before the first session, or a button under it |
| `statistics`     | the button on Statistics before the first session                         |
| `group`          | a crew's page                                                             |
| `join`           | joining somebody, when the join made a session                            |
| `late_drinks`    | keeping the drinks a shared session no longer took                        |

The session's `type` says whether it was live or entered afterwards, so the values don't repeat it.

### 3.1 Only for people who said yes

The app records it exactly when it records product events (`docs/experiments.md`, section 3): `PRODUCT_EVENTS` is on, the person switched on "Share how you use Kiroku", and both are known. Otherwise the field is left out and nothing else changes.

The reason is section 4 of that document. It reads Czech law as asking for a yes before an app sends usage data the service itself doesn't need, with no exception for the company's own statistics. Kiroku works the same without this field, so it's that kind of data. It's also why product events are off, and the same things are missing for this: the sentence in the privacy policy and the store answers.

**What that means today: nothing is recorded yet**, because `PRODUCT_EVENTS` is off in every build. It starts by itself when product events do. For counts from before the new menu, product events have to be on before `HOME_DAY_MENU` is.

Two things the policy text has to say, because they differ from the events:

- it's stored on the session, so it's tied to the account, and it stays as long as the session does (events carry a shortened hash and go after 180 days),
- switching the setting off stops recording and doesn't take it off older sessions.

### 3.2 The server

- `start` in `POST /v1/sessions/ops`, the session a join makes, and `POST /v1/sessions/update` take `opened_from`.
- **It never costs anybody a session.** A word the server doesn't know is dropped and the session is stored. So a newer app works with an older server, and the other way round.
- **The server still goes first.** Its own check of the setting and its rule for friends come with that change, so `PRODUCT_EVENTS` is switched on in an environment only after its server has it.
- The server checks the person's setting too, and drops the field without a yes. A phone that was offline while the setting was switched off elsewhere sends nothing that's kept.
- **Friends never get it.** It's left out of every session another person is served, like the link between joined sessions.

### 3.3 Limits

- A session without the field was made without a yes, by an older app, or on the watch. Watch sessions can be told by their drinks (`source: "watch"`).
- The people who say yes aren't everybody. Compare shares among them, before and after, and don't read the numbers as all of Kiroku.

---

## 4. Where it is in the code

| What                             | Where                                                       |
| -------------------------------- | ----------------------------------------------------------- |
| The button and both menus        | `components/StartSessionButtonAndPopover`                   |
| Starting a session from a screen | `hooks/useStartSession`, `hooks/useStartEditSessionForDate` |
| What a day opens                 | one shared function for the plus, the tap and the hold      |
| The calendar's tap               | `components/SessionsCalendar`                               |
| The list of words                | `CONST.SESSION.OPENED_FROM`                                 |
| Whether the word may be kept     | `libs/ProductEvents`                                        |

Every function that makes a session takes the word as a required argument, so a new way in can't forget it.

---

## 5. Not part of this

- The plus opening the drinks with the days above them, the pictures for new people, drinks on Home.
- "Join with a code" in this menu ([#2092](https://github.com/PetrCala/Kiroku/pull/2092), on hold).
- Ending a left-over session, and changing the day of a running one.
- The drink screen and the look of the plus.
