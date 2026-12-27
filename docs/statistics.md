# Statistics

One screen that answers three questions about a stretch of time: how much did I drink, how did that come about, and how does it compare with before.

It replaces the four tabs (Overview, Trends, Patterns, Breakdown) behind the flag `NEW_STATISTICS`. While the flag is off, the four tabs stay as they are. The old design is recorded in [`contributingGuides/STATISTICS.md`](../contributingGuides/STATISTICS.md) and [`STATISTICS_V2.md`](../contributingGuides/STATISTICS_V2.md).

---

## 1. Decisions

| #   | Decision            | Choice                                                                                                                                                                                                                                                                    |
| --- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1  | Shape               | **One scrolling screen, one time control on top.** Everything below it describes the same period. No tabs, no filters.                                                                                                                                                    |
| S2  | Periods             | **Week, Month, 6 months, Year, All.** Calendar periods, starting on the person's own first day of the week.                                                                                                                                                               |
| S3  | Comparing           | **Always on, always like for like.** Three weeks into December is compared with the first three weeks of November, never with the whole month.                                                                                                                            |
| S4  | Colour              | **A colour means what it means in the calendar.** Bars, day rows and the calendar tile of the same day share one palette: the person's own. Bars that aren't about days (weekdays, drinks, hours) and the running total are ink. Only the mono palette has greys like it. |
| S5  | The explanation     | **Units = days with drinks × units on such a day.** The screen shows both halves and says which one changed.                                                                                                                                                              |
| S6  | Words before charts | **Each card opens with a figure or a plain sentence.** The chart backs it up.                                                                                                                                                                                             |
| S7  | Tone                | **Facts, no verdicts.** No red and green arrows, no praise, no warnings, no guideline lines, no comparison with other people.                                                                                                                                             |
| S8  | Days with no log    | **Count as alcohol-free, as in the calendar, and the screen says so.** Days before the first logged session count as nothing at all.                                                                                                                                      |
| S9  | Time of day         | **From live sessions only**, and the card says how many. Drinks added afterwards carry no time.                                                                                                                                                                           |
| S10 | Every bar opens     | **Tap a bar to read it, and go from there to its sessions.**                                                                                                                                                                                                              |
| S11 | Charts are drawn in | **Plain views and `react-native-svg`.** No Skia, no Victory, so nothing heavy loads when the tab opens.                                                                                                                                                                   |
| S12 | Numbers come from   | **A ledger: one person's drinking by day** (§4). Every figure on the screen is a sum over ledger days, so two cards can't disagree.                                                                                                                                       |

Why, in short:

- **S1, S6.** Most people read the monitoring part of a drinking app and leave early (Bell 2020), and some found the graphs in one hard to read and didn't know where to start (Crane 2017). Four tabs times five ranges, a drink filter, a live filter and a compare switch asked the reader to build their own answer.
- **S3.** A partial month next to a whole one always looks like less. The old Overview did that by default.
- **S4.** A day's colour is the first thing the app teaches, and the person picks the palette. The old charts used colours of their own. The one risk is that a classic palette shows heavy days in red, which reads as a verdict elsewhere (Crane 2017); here it's the meaning the calendar already gave it, and the words beside it stay neutral.
- **S5.** Volume and pattern both matter (Rehm 2010, Wood 2018), and one total hides the pattern: 20 units over ten days and over two days are different months.
- **S7.** The app "records it and never comments on how much" ([COPY_VOICE.md](../contributingGuides/COPY_VOICE.md)). Risk labels and lecturing land badly with young drinkers (Milward 2016), and comparisons with other drinkers hardly move anyone (Foxcroft 2015).
- **S8.** Treating unlogged days as dry is a known complaint about alcohol trackers. Asking people to confirm each dry day would put work in front of logging, so the screen states the rule instead.
- **S9.** A session entered afterwards has a placeholder time near midnight. Counted in, it would add a peak that has nothing to do with when anyone drank.

Sources are in §7.

---

## 2. The screen

### 2.1 The time control

- A segmented row: Week, Month, 6 months, Year, All. The last choice is remembered (the stored `preset`; a stored `Custom` opens as Month).
- Below it, the period's name between two arrows: "December 2026", "15 to 21 Dec", "2026". The right arrow is off on the current period, the left one on the period that holds the first session.
- Tapping the name opens a list of all periods of that kind, newest first, each with its units and days with drinks. Tap one to go there. This list is also the table behind the charts, for anyone who prefers rows.
- When a comparison exists, a line under the name says with what: "vs November". Tapping it switches between the period before and the same period a year earlier ("vs December 2025"). For a year the two are the same, so it's plain text.
- 6 months is the 26 whole weeks that end with the current one, so no bar stands for a cut-off week. It's named by the months it mostly covers ("Jul to Dec 2026"). 26 weeks are a little shorter than six months, so far back a name can span five or seven; neighbours never overlap or skip a month.
- "The same period a year earlier" is the same month, or for weeks and 6 months the weeks exactly 52 weeks earlier, so that weekdays line up.

### 2.2 The cards, top to bottom

**1. Total.** The units of the period, large, with a sentence under it: "8 fewer than at this point in November (50)", or "20 more than in October (92)" once the period is over. With nothing to compare, it says "60 sessions on 59 days". Then the bars.

| Period   | One bar is                                                                    |
| -------- | ----------------------------------------------------------------------------- |
| Week     | a day                                                                         |
| Month    | a day                                                                         |
| 6 months | a week                                                                        |
| Year     | a month                                                                       |
| All      | a month up to three years of history, a quarter up to ten, a year beyond that |

- A day's bar wears that day's calendar colour. A longer bar is stacked: the units drunk on light days at the bottom, on heavier days above, in the same colours. Its height says how much, its colours say how it was spread.
- A thin line marks the average per bar when a bar is a week or longer. It's labelled. It counts finished bars only, from the first logged day on.
- Days that haven't happened yet keep their slot and stay empty.
- A bar that isn't finished is drawn pale with an outline, and named by its days when selected ("1 to 23 Dec").
- Tapping or dragging across the bars selects one. The headline then shows that bar ("Fri 12 Dec, 7 units"), the other bars fade, and a "1 session" link opens the sessions behind it. Tapping the same bar again, or the period changing, goes back.

**2. How it adds up.** "9 days with drinks × 4.7 units a day". Each half carries its own change from the comparison ("2 fewer", "0.4 more"). One sentence names what drove the change: "Fewer units than at this point in November, mostly because you drank on fewer days."

**3. Running total.** Two lines of running total: this period solid, the comparison dashed and paler, ending in their values. The dashed line runs to the end of its period, so it also shows where that one went next. Not shown for Week and All.

**4. Your days.** A thin bar split by colour, and under it one row per colour with its meaning and count: Alcohol-free 14, Up to 5 units 5, 5 to 10 units 3, Over 10 units 1, Blackout 0 (left out when there is none). Two facts close it: the biggest day (opens its sessions) and the longest alcohol-free run. The footnote says that days with nothing logged count as alcohol-free.

**5. Days of the week.** Seven bars: the average units of a Monday, a Tuesday and so on, dry ones included. A sentence names the days with the tallest bars and the share of all units logged on them: "Friday and Saturday make up 61% of your units.", or says that no day of the week stands out. It ranks by the averages, as the bars do: in a month with four Tuesdays and three Saturdays, the totals can point to other days. Not shown for Week.

**6. What you drink.** One row per drink type, largest first: icon, name, a bar, drinks and units. A sentence names the largest one's share. Tapping a row opens that drink on its own: the same bars over the same period, and its sessions.

**7. Time of day.** Units by hour from noon to noon, so a night reads left to right. From live sessions, drinks logged within twelve hours of the start. The sentence names the busiest three hours. It speaks of units logged live, never of all units, and the footnote says how many sessions that is.

Lists of sessions and periods open in a sheet from the bottom, closed with its X, the back button or a tap outside. The sessions in it are for reading, as in the old screens: opening one from here would leave through a route made for the calendar.

Switching to another kind of period stays at the same place in time: from June, Year opens the year that holds it.

### 2.3 Little or no history

- Nothing logged ever: one line on what will be here and a button that starts a session.
- A card appears when it can say something true: cards 2 and 4 from the first session, 3 when a comparison exists, 5 from two weeks and three days with drinks, 6 from the first drink, 7 from five live sessions. While the whole history is too short for card 5 or 7, a last line on the current period names it and says what it needs. When only the chosen period is too short, the card is left out without a word.
- A period with no sessions: "Nothing logged in November." and the days card. For All, which can only be empty when older sessions couldn't be loaded: "Nothing logged since September 2026."
- The comparison is offered when the history covers at least half of the days it compares with. When it covers only part, the sentence says since when: "You started logging on 14 February 2025."

### 2.4 While it loads, and offline

The screen fills from the top:

1. The tabs, with grey places for the period and its cards. They stay while the screen's own code loads (a download on the web, already in the app on a phone) and until the sessions are read. The tabs already work.
2. The period's name and the Total card, always together. When the screen opens, "How it adds up" comes with them, because it's still in view on a phone.
3. The other cards, a moment later.

Going to another period is steps 2 and 3 again, so going through many quickly only draws all the cards of the last one. Until the other cards follow, they are still about the period before, all of them, and so is whatever they open.

After a release, a web page that was already open can't download the screen's code any more, because the old files are gone. The page then reloads itself, once, and only when it can be fetched at that moment: without a connection a reload would lose the open app. If the code still can't be loaded, a card says so and has a button to try again. The next visit and a new connection try again too.

The app opens with the last months and reads the rest behind it. A period that reaches below what the device holds never shows a total that is still growing: its cards hold their place until the older sessions are in. A read that has no answer after a minute counts as failed. When the older ones can't be read, the screen shows what's there and says from which day: "Showing sessions since 1 September. Connect to load older ones." All then starts on that day too. Nothing is compared until the rest is in, and periods that aren't on the device show no figures in the list. The next visit to the tab, or a new connection, tries again. When nothing at all could be read, one card says so in place of the screen.

The session that's running now counts, with every drink as it's added.

### 2.5 Accessibility

- Each chart is one adjustable element. Its label is the sentence above it, or the drink and the period in a drink's own sheet; swiping up and down (arrow keys on the web) steps through the bars and reads each one.
- Colour is never the only carrier: day rows name their range, stacked bars open into the same split in words, lines are labelled at their ends.
- Text follows the system size up to the app's cap (`variables.ts`). Bars never carry text that can be cut.
- Everything that can be tapped is at least 44 px high.
- Charts don't animate. Sheets slide and placeholders shimmer as everywhere in the app, which doesn't follow the system's reduced motion setting yet.

---

## 3. Rules behind the numbers

- **Day.** A session counts on the day it started, in its own time zone, whole. That is the calendar's rule, read through one function (`sessionDay`), so there is one place to change. It doesn't follow the hour a person's day starts at yet (`docs/day-boundary.md`, `DAY_BOUNDARY`, off): with that flag on, the calendar would put a session from after midnight on the day before, and this screen wouldn't. A day entry keeps the date the person picked, so it must never be moved by shifting its placeholder time.
- **Day colour.** The calendar's steps: 0 is the first, up to the first limit the second, up to the second limit the third, above it the fourth, a blackout its own. Limits and palette are the person's.
- **Alcohol-free day.** 0 units and no blackout, from the first logged day to today.
- **Units.** The person's own conversion, through `entryUnits`.
- **Today.** The device's day. A session in a zone that's already a day ahead, running or just ended, moves it forward, so that session is never missing. A session dated later than that (the device's clock was wrong, say) is left out of the whole screen until its day comes, as in the calendar, and then appears by itself. Until then someone with no other sessions sees what a person with nothing logged sees.
- **Elapsed.** The current period runs to today. Its comparison is cut to the same number of days.
- **About the same.** A change under one unit or under 10% of the earlier figure is called "about the same as".
- **What drove it.** With D days and A units a day, the change in units is `ln(D/D0) + ln(A/A0)`. A half that carries two thirds or more is named as the reason. When the two pull in opposite directions, the sentence says both: "You drank on more days, but less each time."
- **Rounding.** One decimal, left out when it's zero. A total is rounded once, from the unrounded sum, and the parts of a split always add up to the total shown.

---

## 4. Data

`src/libs/Statistics/ledger/`: pure functions, no React, no Onyx.

```ts
/** Days since 1970-01-01 in the session's own calendar. */
type DayNumber = number;
type DayWindow = {start: DayNumber; end: DayNumber}; // inclusive

/** What one person drank in one session. */
type SessionRecord = {
  sessionId: string;
  day: DayNumber;
  startMs: number;
  units: number;
  sdu: number;
  drinks: number;
  byDrink: ReadonlyArray<{key: DrinkKey; units: number; drinks: number}>;
  isLive: boolean;
  isBlackout: boolean;
};

type DayRecord = {
  day: DayNumber;
  units: number;
  sdu: number;
  drinks: number;
  isBlackout: boolean;
  sessions: readonly SessionRecord[];
};

/** One person's drinking, by day, oldest first. Only days with a session. */
type Ledger = {
  personId: UserID;
  days: readonly DayRecord[];
  firstDay: DayNumber | undefined;
};

buildLedger(sessions, {personId, drinksToUnits, timezone}): Ledger;
personEntries(entries, personId): SessionEntryWithId[]; // one member of a shared session
ledgerUntil(ledger, lastDay): Ledger; // without the sessions dated later

summarizeWindow(ledger, window, {limits, weekStart, today}): WindowSummary;
bucketWindow(ledger, window, grain, {limits, weekStart, today, drinkKey?}): Bucket[];
runningTotal(ledger, window): RunningPoint[];
hoursOfDay(ledger, window): HoursOfDay;
compareWindows(current: WindowSummary, before: WindowSummary): Comparison;

getPeriod(kind, offset, {today, weekStart, firstDay}): Period;
getReference(period, 'previous' | 'yearBefore', …): Reference | undefined;
listPeriods(ledger, kind, …): PeriodTotals[];
```

- **Speed.** Turning a session into a `SessionRecord` is the only expensive step (time zones), and it's cached per session object, so an edit costs one session and not the history. A period is then a slice of an array with at most one row per day.
- **More people.** A ledger belongs to one person and nothing in it knows who is looking. For a shared session, a person's own copy already holds only their drinks; from the shared document, `personEntries` picks one member's (unclaimed and declined drinks are nobody's). Comparing friends or a group is summarising several ledgers over one window. Units are personal, so build them all with one `drinksToUnits`, or compare `sdu`, which comes from volume and strength.
- **Reading.** `useLedger` reads sessions through `useCachedDrinkingSessions` (so a deleted session disappears during its undo), lays the live session over them, leaves out those dated after today, and knows how far back the device's history goes. It reads the older sessions itself, without widening what Home's calendar loads.
- **No server work.** The whole history is on the device soon after opening, and even a long one is small enough to add up there.

---

## 5. Decisions for Petr to confirm

| #   | Decision                                          | Why this way                                                                                        | If you'd rather                                                 |
| --- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| P1  | One screen instead of four tabs                   | One story per period; the old tabs repeated the same units in seven chart types                     | Cards can move behind a "More" row                              |
| P2  | Calendar colours in the bars                      | One meaning for a colour across the app, and it shows the spread                                    | One accent colour for all bars                                  |
| P3  | The custom date range is gone                     | The list of periods is faster for looking back, and every comparison stays like for like            | It can come back as a sixth choice                              |
| P4  | The drink filter and "Live only" are gone         | Tapping a drink answers the first; the second was a data problem the reader shouldn't have to solve | A drink filter can return in the time control                   |
| P5  | Session length is gone                            | Live sessions are often left running or ended late, so the figure measured phone habits             | It can return once sessions end more reliably                   |
| P6  | No recommended limit on any chart                 | Units are personal, Czech sources disagree, and the app doesn't judge                               | An own limit that the person sets would fit as a line on card 1 |
| P7  | On for TestFlight and Play internal installs      | It takes a long history to judge the screen, and accounts made for testing don't have one           | Take `NEW_STATISTICS` out of `INTERNAL_BUILD_FEATURES`          |
| P8  | Unlogged days count as alcohol-free               | Same as the calendar                                                                                | Ask about gaps longer than, say, two weeks                      |
| P9  | Weekday, drink and hour bars are grey, not yellow | The brand yellow and orange already mean "up to 5" and "5 to 10" in the calendar                    | The brand yellow, at the price of one colour with two meanings  |

---

## 6. Later, not in this change

- Removing the old tabs, Victory and Skia once the flag is on for everyone. That takes the 6.8 MB CanvasKit download off the web app and both libraries out of the native builds.
- Comparing with friends or a group (built on §4).
- The hour a person's day starts at (Kiroku#1924). It has to come before `DAY_BOUNDARY` is turned on together with this screen.
- An own weekly limit (P6), a yearly recap.
- Opening a session from the lists in the sheets.

---

## 7. Sources

- Bell L. et al. 2020, how people use the Drink Less app over time. [J Med Internet Res 22(12)](https://doi.org/10.2196/23369)
- Crane D. et al. 2017, think-aloud study of an alcohol reduction app: hard graphs, an empty first screen, a tone that felt judging. [Front. Public Health 5](https://doi.org/10.3389/fpubh.2017.00039)
- Milward J. et al. 2016, what young adults want from an alcohol app. [JMIR mHealth uHealth 4](https://pmc.ncbi.nlm.nih.gov/articles/PMC4897297)
- Rehm J. et al. 2010, volume and pattern both relate to harm. [Addiction 105](https://doi.org/10.1111/j.1360-0443.2010.02899.x)
- Wood A. et al. 2018, risk thresholds in 599,912 drinkers. [Lancet 391](<https://doi.org/10.1016/S0140-6736(18)30134-X>)
- Foxcroft D. et al. 2015, social norms feedback has little effect. [Cochrane CD006748](https://doi.org/10.1002/14651858.CD006748.pub4)
- Kaner E. et al. 2017, digital feedback and a small drop in drinking. [Cochrane CD011479](https://doi.org/10.1002/14651858.CD011479.pub2)
- Strava, [relative effort against one's own range](https://support.strava.com/hc/en-us/articles/360000197364-Relative-Effort) and [weeks that open their activities](https://support.strava.com/en-us/articles/15401618-progress-summary-chart)
- Apple Fitness trends, [weekday comparison and "Needs More Data"](https://www.cultofmac.com/how-to/check-apple-watch-activity-trends)
- MyDrinkaware reviews, [history that stops after two weeks](https://apps.apple.com/gb/app/mydrinkaware-alcohol-tracker/id901389586)
