# Group statistics

How the people in a group compare: one figure at a time, everybody under each other, for any week, month, half-year or year, each next to the period before.

It builds on groups ([`groups.md`](./groups.md)) and on the time control and the counting rules of the statistics screen ([`statistics.md`](./statistics.md)). Everything here is behind the `GROUP_STATISTICS` flag, off in every build (§8).

---

## 1. Decisions for Petr to confirm

Petr asked for "a quick and easy way of comparing statistics among users, between different ranges of time, in a way that is clear and accessible". How it's done below is a proposal. The ones most worth a look come first.

| #   | Decision                        | Choice                                                                                                                                                                                                                                                                                                                                                                                                                  | If you'd rather                                                                   |
| --- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| C1  | Amounts are compared, with bars | **Units, sessions and drinks, next to alcohol-free days, on one scale.** This changes G2 of `groups.md`, which kept amounts, bars and columns out of a group because they sort people for the eye. You asked for a comparison that's clear at a glance, and that can't be had without them. The price: it comes closer to what the stores call competition drinking than groups do today. What keeps it apart is in §3. | Units as numbers without bars, or only alcohol-free days. Both are small changes  |
| C2  | Never ranked                    | **You first, then everybody by name.** No places, no winner, no sorting by the figures, no colour for good or bad (§3).                                                                                                                                                                                                                                                                                                 | A "sort by figure" switch is a small change. It's also what the stores object to  |
| C3  | A yes of its own                | **Nobody's figures are here until they agree to exactly that.** Whoever agreed to the month comparison was promised "never how much" and two months, so that yes doesn't count for this.                                                                                                                                                                                                                                | None: it would break what the screen said                                         |
| C4  | Two levels                      | **Everything, or only alcohol-free days.** You see of others at most what you show yourself. Somebody who shows less stays in the list, with "Compares days only" in place of a figure.                                                                                                                                                                                                                                 | One level, all or nothing                                                         |
| C5  | Friends only                    | **As in the month comparison.** Members who aren't friends don't see each other here, and nothing says that somebody is missing.                                                                                                                                                                                                                                                                                        |                                                                                   |
| C6  | One figure at a time            | **Alcohol-free, Units, Sessions, Drinks**, one tap apart. It opens on alcohol-free days the first time, and then on what was last looked at.                                                                                                                                                                                                                                                                            | Open on units                                                                     |
| C7  | Two people side by side         | **Tap somebody for all figures of the two of you.** With only two people in the comparison the screen is that view from the start.                                                                                                                                                                                                                                                                                      |                                                                                   |
| C8  | Everybody in your own units     | **One scale for everybody: the reader's.** Units are personal, and two people's units can't be put on one line. A friend who set a beer to 1.5 units counts as 1 for you if that's your setting. Your own figures match your own Statistics.                                                                                                                                                                            | The app's default units for everybody. Then your own figure can differ from yours |
| C9  | Up to yesterday                 | **Today isn't in any figure until it's over**, as in the month comparison. Nobody's evening can be followed here.                                                                                                                                                                                                                                                                                                       | Count today in units. The figures then move while somebody is out                 |
| C10 | Its own flag                    | **`GROUP_STATISTICS`, needs `GROUPS`, doesn't look at `NEW_STATISTICS`** (§8).                                                                                                                                                                                                                                                                                                                                          |                                                                                   |

---

## 2. What others do, and what was taken

| Product      | Taken                                                                    | Left                                                                         |
| ------------ | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| Oura Circles | Each person chooses for each circle how much to share. Nobody is ranked. | Reactions to somebody's score                                                |
| Strava clubs | The same few figures for everybody                                       | The leaderboard. Only this week and last week: people ask for longer periods |
| Opal         | One plain daily figure for each friend, and nothing finer                | Needing both people to have opened the app that day                          |
| Na pivo      | Nothing: a 30-day ranking by beers                                       |                                                                              |

From writing on charts: one row per person on one shared scale, with the name and the number on the row, is read faster and more exactly than a legend, a pie or a radar. Two periods of the same person belong next to each other, on the same scale. No line for an average: it says little about anybody in a group of five, and it can pull those below it up. The sources are in §10.

---

## 3. Comparing without a contest

`groups.md` §6.1 has the reasons for caution: a comparison raises whatever it counts, Google Play forbids "competition drinking", and Apple refuses apps that encourage excessive drinking. They still hold. What makes a contest is places, winners, prizes and a list sorted by who had the most, and none of that is here:

- **The order never follows the figures.** You, then by name. The same people stand in the same places whatever is shown, which also makes flicking through figures and periods easy to follow.
- **The words are only ever about your own change.** "8 fewer than at this point in November." No sentence compares you with somebody else, and none is about somebody else's change.
- **It opens on alcohol-free days.** Amounts are one tap away and not the first thing seen.
- **No biggest day, no longest session, no streaks, no total or average of the group.** The reasons are in `groups.md` §6.4.
- **No notification, no badge, nothing on Home.** The comparison is where you go to look at it.
- **No blackouts.** They're never sent.

---

## 4. The screen

### 4.1 Getting there

The group's page keeps its "This month" (`groups.md` §4.3). What's under its rows depends on what you compare:

| You compare                  | Under the rows                                                            |
| ---------------------------- | ------------------------------------------------------------------------- |
| Statistics, at either level  | **Compare statistics**, in place of "See everyone"                        |
| Only the month (`groups.md`) | "See everyone" as before, and **Compare statistics**, which has the offer |
| Nothing                      | The offer in place of the rows (§6.1)                                     |

That's one tap from the group to everybody's figures, and it opens on what you last looked at. Whoever compares statistics has the line also while the month is loading or didn't come: the statistics are kept apart from it and can be there.

The route is `groups/:groupID/statistics`. The title is "Statistics" with the group's name under it.

### 4.2 From the top

1. **The period**: Week, Month, 6 months, Year, as on the statistics screen, but without All, because everybody started at another time. The last choice is remembered on the device, apart from that of the Statistics tab.
2. **Its name between two arrows**: "December 2026", and "vs November" under it. Tapping that switches to the same period a year earlier. This row stays in place while the list scrolls.
3. **The figure**: Alcohol-free, Units, Sessions, Drinks. Whoever compares only alcohol-free days doesn't have this row, and has a quiet line under the card instead: "Compare units, sessions and drinks too" (§6.2). With large text they take two lines. None is ever cut or hidden behind a swipe.
4. **One card.** The figure's name, a sentence about your own change, what the two bars stand for ("by 24 December", "by 24 November"), and a row for everybody.
5. **What isn't counted**: "Private sessions aren't counted. Everyone's drinks are counted in your units." The second sentence only where units are shown.
6. **Change what you share** and **Stop comparing**, quiet, at the end.

A row is the photo, the name, on the right "was 50" and **42**, and under them two bars on one scale for the whole card: a thick one for this period and a thin, paler one for the one before. For alcohol-free days the figure is "19 of 24", and the bars are measured against the days of the longer of the two periods.

**Drinks** has no bars: each row says the two kinds somebody logged most, as parts of their drinks: "64% beer · 20% wine". Small and large beer count together, and so do weak and strong shots.

### 4.3 The two of you

Tapping somebody opens a sheet from the bottom: both photos and names, the period, and a small card for each figure with your row and theirs. The figures are alcohol-free days, units, units on a day with drinks, sessions, and what each drinks. "Units on a day with drinks" is only here, because it explains the other two. At the end, **Open profile**. Your own row doesn't open anything.

If either of you compares only alcohol-free days, there's only that card. When it's them, a line under it says "Kuba compares days only".

With two people in the comparison, the cards are the screen itself, and the choice of a figure isn't shown.

### 4.4 Two people and twenty

| People | What's on the screen                                                                                                      |
| ------ | ------------------------------------------------------------------------------------------------------------------------- |
| 1      | Your own row, and "None of your friends here compare yet."                                                                |
| 2      | The two side by side, all figures (§4.3)                                                                                  |
| 3 to 7 | The whole list fits a phone without scrolling                                                                             |
| 20     | One list of 48 pt rows, about two screens. The period stays on top. Everybody is found by name, always in the same place. |
| 40     | The same. It's the largest a group can be.                                                                                |

### 4.5 What a row can say instead of a figure

Each is its own text and never a zero, because a zero would be a claim about somebody. The first one that's true is shown:

| #   | When                                                                                                  | The row says                                                                                |
| --- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 1   | They only agreed to the month comparison                                                              | "Compares only this month and last". Tapping the row opens the month screen, where they are |
| 2   | They compare only alcohol-free days, and another figure is chosen                                     | "Compares days only"                                                                        |
| 3   | No day with drinks in the period or for a while before it (§5), or none at all until after the period | "Nothing logged"                                                                            |
| 4   | Their first day with drinks is inside the period, after the period's own first day                    | The figure, with "since 12 Dec" under the name. Alcohol-free days are then "10 of 13"       |
| 5   | Their first day with drinks is inside the period compared with, after its first day                   | The figure, without "was" and the thin bar, and no sentence about your change               |
| 6   | Otherwise                                                                                             | The figure, "was", and both bars                                                            |

Two figures need drinks to say anything: what everyone drinks, and units on a day with drinks. For somebody who had none in the period they say "No drinks", while units and sessions say 0.

"Nothing logged" is one text for three reasons on purpose. It doesn't tell a new member from somebody who logs only private sessions or who has stopped using the app.

### 4.6 Loading, offline, trouble

- The period and the figures work from the start, and so do the two links at the end. Rows hold their places until everything is there.
- What was loaded last shows without a connection. A period that reaches further back than that says "Connect to see this period."
- Moving to a neighbouring period shows it at once: the app reads two periods further back than it needs.
- If a read fails with a connection, a line says so and offers to try again. Not when only the read ahead failed and what's on screen is new: the step back asks again.
- If somebody stops comparing while you look, their row goes away. A phone without a connection learns it when it's back.

### 4.7 For everybody's eyes and ears

- **A row is one element for a screen reader, with whole sentences**: "Adam: 61 units by 24 December. By 24 November it was 47." The bars themselves aren't read. What somebody drinks comes with the period too: "Kuba: 64% beer, 20% wine by 24 December." The row says that it opens the two of you side by side.
- Figures and periods are tabs, and say which one is chosen. The card's name is a heading.
- **Colour carries nothing alone.** The bars differ by thickness, every bar has its number, the chosen figure has an outline, and your row says "You" in bold. The palettes for days aren't used here: they belong to each person, and one person's red is another's pink.
- Bars and texts have the contrast of the statistics screen: at least 3:1 for bars, 4.5:1 for text.
- Everything to tap is at least 44 pt high, also where it looks smaller.
- The numbers move under the name when they don't fit next to it. Nothing is cut except a very long name, and the screen reader has it whole. Checked at 320 pt in Czech and with the largest text.
- Nothing animates by itself.

---

## 5. How it's counted

- **A day with drinks** is a day with more than 0 of its owner's units, filed under the day the session started, in the session's own time zone. As in `groups.md` §6.5. Every other day from somebody's first day with drinks on is alcohol-free. A blackout with no drinks logged is one too, unlike in Statistics: telling it apart would mean sending it.
- **Private sessions aren't counted**, also not in your own row. So your row can be lower than your own Statistics.
- **Up to yesterday.** The last day that counts is the last one that's over in the reader's time zone. On the 1st, the newest month is therefore the one that has just ended.
- **A session that's still running isn't counted until it ends**, also when it began yesterday. Nobody's drinks can be followed as they're added.
- **Sessions** are those with drinks, counted on the day they started. A session without drinks counts nowhere, and doesn't start somebody's history.
- **Weeks** start on the reader's own first day of the week, for every row.
- **Like for like.** An unfinished period is compared with the same number of days of the earlier one, as in Statistics. Whoever wasn't there from the first of those days on isn't compared with them at all: fewer days have fewer of everything in them. When that's everybody, there's no "vs" either.
- **Units** are the drinks times the reader's own setting for each kind.
- **Nothing logged** needs no day with drinks in the period, nor in the longer of the period before it and the 31 days before it. Otherwise the best row would belong to whoever stopped using the app.
- **About the same** in the sentence about units means less than one unit, or less than 10%. Days and sessions are named exactly.
- **The bars** of a card share one scale: the largest figure in it, of either period. For alcohol-free days it's the number of days of the longer of the two periods.
- One decimal, left out when it's zero, rounded once and at the end.

---

## 6. Who sees what

**The rule of `groups.md` §5.1 stays: being in a group shows a name and a photo, being friends shows the rest, by the settings that exist.** Every figure on this screen can already be worked out from that friend's calendar, day by day. What's new is the lining up, and which level somebody chose. That's what people agree to.

| Setting or choice                       | What it does here                                                                                                                                                                                                                        |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Not comparing                           | You see an offer and no figures, and nobody sees you. Nothing tells the others.                                                                                                                                                          |
| Only alcohol-free days                  | The others see your alcohol-free days for any period, and "Compares days only" elsewhere. You see everybody's alcohol-free days and nothing else. In the month comparison your usual drink isn't shown either, and you don't see theirs. |
| Everything                              | The others who show everything see your units, sessions and kinds of drink too, for any period.                                                                                                                                          |
| Only the month comparison (`groups.md`) | Nothing changes for you: alcohol-free days and the usual drink, this month and last, on the month screen. Here the others see "Compares only this month and last", and you have the offer.                                               |
| A private session                       | Isn't counted, for anybody.                                                                                                                                                                                                              |
| Hidden from all friends                 | You're out of the comparison both ways. The screen says why.                                                                                                                                                                             |
| Hidden from one friend, or a block      | The two of you don't see each other here, and neither is told.                                                                                                                                                                           |
| Not friends                             | The same.                                                                                                                                                                                                                                |

### 6.1 Saying yes

Until you say yes there are no figures, only an offer, on the group's page and on the screen itself:

> **How does everyone compare?**
> Compare alcohol-free days, units, sessions and drinks with your friends in the crew, for any week, month or year.
> Friends here who compare, now or later, see the same of you: how many alcohol-free days you had, how many units and sessions, and what kinds of drink, for any period. Private sessions are left out. Places and times are never shown.
> [Compare] [Not now]
> Compare only alcohol-free days

- It's a separate choice, for each group, never ticked in advance. "Not now" folds it away, as in `groups.md` §6.3.
- **Compare only alcohol-free days** doesn't agree to anything yet. It opens the screen below, where that choice stands with what it shows.
- Either way you also take part in the group's "This month" (`groups.md` §6), at the same level: with only alcohol-free days, without your usual drink.
- The server keeps what somebody agreed to and when, and when they took it back.

### 6.2 What you share

One screen (`groups/:groupID/sharing`), opened from the offer, from the end of the comparison, from its line for whoever compares only days, and from the group's settings, where it takes the place of the switch "Compare my month":

> **What you share**
> Friends here who compare, now or later, see what you choose, and you see the same of them. Private sessions are left out. Places and times are never shown.
>
> - **Everything.** Alcohol-free days, units, sessions and the kinds of drink you have, for any period
> - **Only alcohol-free days.** How many you had, for any period. No amounts and no drinks
> - **Nothing.** Nobody here sees your figures, and you don't see theirs

- Whoever has only the month comparison finds it here as a fourth choice, "Only this month and last. Alcohol-free days and your usual drink". Once left, it isn't offered again.
- The choice in force is marked. Tapping another one changes it, with no second question, because each says what it shows.
- Showing less, or nothing, takes effect at once for everybody who's connected.
- While you hide from all friends, only "Nothing" can be chosen, and the screen says why.

---

## 7. Contract

One new route and one changed one in `kiroku-api`. Everything else about groups stays as in `groups.md` §8.

### 7.1 Stored

```ts
// groups/{groupId}/members/{uid}
{
  role, joined_at,
  shares_month_at?: number;                    // as before: takes part in the month comparison
  shares_statistics?: 'days' | 'amounts';      // new. Never there without shares_month_at
}
// user_groups/{uid}/consents/{groupId}
{agreed_at, stopped_at?, version: 1 | 2, statistics?: 'days' | 'amounts', amounts_stopped_at?: number}
// version 1: the month comparison. Version 2: this screen, at the level in `statistics`
```

### 7.2 `POST /v1/groups/{id}/compare`

Body `{share: boolean, statistics?: 'days' | 'amounts'}`.

- `{share: true}` alone does what it does today. For somebody who already compares it changes nothing, whatever their level.
- With `statistics`, it sets that level and takes part in the month comparison too.
- With `days`, the month comparison leaves out that person's `usual`, and gives them nobody else's.
- `{share: false}` ends both. `{share: false, statistics}` is a 400.
- **Agreeing is recorded before it takes effect, and taking back after**, as today. Going from `amounts` to `days` keeps `agreed_at` and notes `amounts_stopped_at`.
- Any change of level sets `groupMonths_{id}` to `null` for the same people, because the usual drink comes or goes with it.
- Going down or stopping sets `groupStatistics_{id}` to `null` for the caller and everybody who had their row, as is done for `groupMonths_{id}`.

`Group` on the wire gets `shares_statistics?: 'days' | 'amounts'`, the reader's own choice.

### 7.3 `GET /v1/groups/{id}/statistics?since=YYYY-MM-DD`

For a member who has `shares_statistics` and doesn't hide from everybody. Otherwise a 409 `not_sharing`. 20 a minute.

```ts
// groupStatistics_{groupId}: always `set` whole
type GroupStatistics = {
  since: string; // the first day the answer covers
  until: string; // the last day that's over for the reader
  people: Record<
    UserID,
    {
      // The lower of the reader's level and theirs. `month`: they only agreed to
      // the month comparison, and nothing else is sent about them
      shares: 'amounts' | 'days' | 'month';
      // Their first day with drinks, when their history begins after `since`.
      // Later than `until`: nothing counts yet
      from?: string;
      // The days with drinks, by YYYY-MM-DD. `true` without `amounts`
      days?: Record<
        string,
        true | {sessions: number; drinks: Record<DrinkKey, number>}
      >;
    }
  >;
};
```

- `since` goes back to the first of its month, and is never later than the first of last month. Left out, it's that. Anything but a real date is a 400.
- **The days are sent and not sums**, so that every period, every comparison and every step back is there at once, and without a connection. A friend can read the same days in the calendar, with more in them.
- `people` holds the reader and whoever `GET /{id}/month` would have: friends in both directions, no block, no ban, nobody hidden from the other or from everyone. The gates are read every time.
- `from` is found among the sessions that count. A private first session doesn't show in it.
- A session that's still running isn't sent. A drink that's worth 0 to its owner isn't either. Nor are blackouts, times, places, names, notes and photos.
- One bounded query per person, 16 at a time. **Nothing is kept in memory between requests**, so a session that was just deleted or made private is gone from the next answer. The app asks at most every ten minutes, or when it needs older days.
- Somebody whose read fails is left out.
- **Whenever `groupMonths_{id}` is set to `null` for somebody, so is `groupStatistics_{id}`.**

### 7.4 In the app

- `groupStatistics_{groupId}` is a collection like `groupMonths_`, and is cleared with it.
- What's on screen needs the days from the start of the period, of the one it's compared with, or of the stretch "Nothing logged" looks at (§5), whichever is earliest. The app asks for the start of the period two before the one on screen, or for that if it's earlier.
- A refresh asks only for what's on screen now, so older days aren't read again until somebody goes back to them. Going back further than what's stored asks from 1 January of that year, so that a year of steps costs a read or two.
- What it adds up is in `src/libs/GroupStatistics/`: pure functions from an answer, a period and the reader's units to rows. Periods come from `src/libs/Statistics/ledger/`.

---

## 8. Flag

- `GROUP_STATISTICS` in `CONST.FEATURES`: off in every build, internal ones too, until the two routes are on production. It's the same reason as for `GROUPS`.
- It needs `GROUPS`. With it off, the group's page and the month screen are as in `groups.md`.
- **It doesn't look at `NEW_STATISTICS`.** That flag decides how the Statistics tab looks. This screen uses parts of the new tab's code, which is in the build either way.
- Everything asks `useGroupStatisticsEnabled`. **If comparing ever becomes a paid feature, that hook is the one place for it.** Nothing about payment is built.

---

## 9. Later

- A list of all periods behind the period's name, as in Statistics.
- A short sentence on the group's page once the comparison is in use.
- Exporting or sharing a comparison as a picture.

## 10. Sources

- Sharing by circle and by level: [Oura Circles](https://support.ouraring.com/hc/en-us/articles/15958088640147)
- Two weeks of history, and a leaderboard: [Strava clubs](https://support.strava.com/en-us/articles/15402172-clubs-on-strava), and [a thread asking for more](https://communityhub.strava.com/strava-features-chat-5/leaderboard-reporting-653)
- One daily figure for each friend: [Opal](https://community.opalapp.com/t/completed-staying-accountable-with-friends/76)
- Ranking by beers: [Na pivo](https://na-pivo.cz/)
- Position on a shared scale is read most exactly: [Cleveland and McGill](https://vis.arc.vt.edu/%7Enpolys/projects/safas/science.pdf)
- WCAG 2.2 on [use of colour](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html), [contrast of graphics](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html) and [target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
- [Google Play on alcohol](https://support.google.com/googleplay/android-developer/answer/9878810), [App Review Guidelines, 1.4.3](https://developer.apple.com/app-store/review/guidelines/)
- On comparing and drinking: `groups.md` §12
