# Statistics: the four tabs

The Statistics tab while the flag `NEW_STATISTICS` is off: Overview, Trends, Patterns and Breakdown, over one stream of drink events. [`docs/statistics.md`](../docs/statistics.md) is the design that replaces it behind the flag. The Home scorecard reads the same event stream.

---

## 2. Decisions

| #   | Decision                             | Choice                                                                                                         |
| --- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| 1   | Per-drink `volume_ml` + `abv` fields | **Both optional**, with per-type defaults in `CONST.DRINK_DEFAULTS`. Units still come from `drinks_to_units`.  |
| 2   | Multi-user                           | **The data layer takes `userIds`; the UI shows only yourself.**                                                |
| 3   | Statistics shown                     | **EWMA on screen; Mann–Kendall only gates the wording.** Its result is never a number. Change points deferred. |
| 4   | Screen structure                     | **Four tabs**, in the order Overview, Trends, Patterns, Breakdown: universal first, composition last.          |
| 5   | Goal field                           | **None.** You are compared with your own past only.                                                            |

## 3. Volume and strength

`volume_ml` and `abv` (a fraction) are optional on a drink. When either is absent, standard drink units use the type's value in `CONST.DRINK_DEFAULTS`. Standard drink units are `ml × abv × 0.789` grams of ethanol over 10 g, times the count. The one implementation is `src/libs/SessionEntries/units.ts`.

## 4. The DrinkEvent stream

`buildDrinkEvents` turns sessions into one `DrinkEvent` per drink entry, and every chart is `aggregate(events, bucketer, reducer, filter)` over them (`src/libs/Statistics/`). The stream is computed on the device and never persisted: no Onyx collection, no write amplification. Screens read it through `useDrinkEvents`.

## 5. Shared filters

`StatsContextProvider` holds the range, comparison (none, previous period, previous year), drink-type filter and "Live only" for all four tabs, so switching tabs keeps them. The range, drink types and "Live only" are persisted. The comparison starts off on every mount. "Live only" affects only the time-of-day charts on Patterns, because a session entered afterwards has no real drink times.

## 6. Tabs

- **Overview**, "How are you doing?": total units with bars per sub-period, groups of figures (highlights, consumption, heavy days) and the split of days by calendar colour.
- **Trends**, "How is this changing?": weekly units with an EWMA line, the alcohol-free rate and the drink mix over time.
- **Patterns**, "When and how do you drink?": hour of day, day of week by hour, drinks per session and session length.
- **Breakdown**, "What do you drink?": a donut by drink type, a weekly line per type and a sentence on how varied the period was.

## 7. Drill-down

Tapping a chart on Trends, Patterns or Breakdown opens `StatsDrillDownSheet`, the sessions behind the tapped bucket under the active filters.

## 8. Statistical rules

**EWMA**: λ = 0.3, seeded with the mean of the first 4 weeks, drawn from 4 weeks on.

**Mann–Kendall**: over the visible weekly series. The "trending up" or "trending down" caption needs `p < 0.05` and `n >= 8`; otherwise the caption stays neutral. `tau` and `p` are never displayed.

## Tone

Drinking is a sensitive subject: progress figures motivate when a goal is met and shame when it's missed. Decision S7 in [`docs/statistics.md`](../docs/statistics.md) (facts, no verdicts, no comparison with others) holds here too. Also:

- Weeks are the default grain, so one bad day disappears into the trend.
- No streak visuals that visibly break.
- Sparse or empty data gets reassuring copy, never a bare "no data".
- Colours for how much was drunk mean what they mean in the calendar. Drink types have their own palette, so that all seven stay apart: `src/libs/Statistics/drinkKeyMeta.ts` holds both candidate palettes and the switch.

## Chart library

[Victory Native XL](https://github.com/FormidableLabs/victory-native-xl) for line, bar and area charts, imported only under `Charts/BaseChart`, and [React Native Skia](https://shopify.github.io/react-native-skia/) for custom drawing. On the web Skia needs CanvasKit, loaded only for the chart tabs. Skia has no accessibility nodes, so charts add their own labels. Rejected: `react-native-chart-kit` (abandoned), `react-native-graph` (lines only), `react-native-gifted-charts` (prop-heavy, composes poorly), `recharts` (web only).

## Data rules

- Everything is computed on the device from what's in Onyx: no server rollups and no statistics endpoints.
- Selectors are pure and take the time zone as an argument, never from a module-level variable. See [`docs/timezones.md`](../docs/timezones.md).
- Read the session structure. Each drink keeps its own timestamp; don't flatten drinks onto the session's start.
- A running session counts, as in the calendar. A session with no `end_time` is left out of durations only.

## 12. Deferred

- Change-point detection
- A multi-user view (friends side by side, group totals)
- Drink defaults by locale, set in Preferences
- Persisted server rollups
- Mood, cost, company and location inputs
- A "private stats" mode that hides the numbers while still logging
- A year in review
