# Kiroku and Expensify: where they differ, December 2026

Kiroku's app was built on code copied from [Expensify/App](https://github.com/Expensify/App). This page says when that code was copied, what Kiroku should take from upstream since, and what it should leave alone. It compares:

- Kiroku `master` at `2bfb27ec7` (2026-12-23).
- Expensify/App `main` at `ab3d32e89dd` (2026-12-23, version 9.5.67-3).

The pages per area list the shared files with their path on both sides and a verdict:

- [Components](expensify-alignment/components.md): forms, inputs, buttons, modals, lists, app shell
- [Hooks and libs](expensify-alignment/hooks-and-libs.md): hooks, utilities, languages, setup
- [Navigation](expensify-alignment/navigation.md)
- [Onyx and requests](expensify-alignment/onyx-and-requests.md): storage, queue, network, realtime, Onyx version
- [Tooling](expensify-alignment/tooling.md): lint, TypeScript, tests, CI, dependencies, patches

`src/styles` isn't covered here: see [STYLING.md](../contributingGuides/STYLING.md).

## The short version

- The two apps have grown apart for good reasons. Upstream is now a large chat and expense product with split layouts. Most of its rewrites (navigation, selection lists, forms) solve problems Kiroku doesn't have.
- What paid off was reading upstream's bug fixes against Kiroku's older copies.
- The big moves (React Native, Onyx, gesture handler) are worth doing, one at a time, each on its own.

## Fork point

There isn't a single one. Kiroku has its own history from 2023-02-21 and never contained Expensify's. Files were copied in waves, into a project that already existed.

How this was worked out: every file version in Kiroku's history was looked up in upstream's object store. That finds exact copies. Kiroku reformats copied files, so each shared path was also compared token by token with every upstream version of the same path. An upstream version is live on `main` for a known period, so files copied from one checkout must share one moment when all of them were live.

| Copied into Kiroku                   | Upstream state                                                                        | Evidence                                   |
| ------------------------------------ | ------------------------------------------------------------------------------------- | ------------------------------------------ |
| February and March 2024 (first wave) | between `b5d0d69bb6a` (2024-02-15, 1.4.42-1) and `eeb6836d886` (2024-02-19, 1.4.42-4) | all 64 identical files fit this one window |
| April 2024 (the largest wave)        | about `47f25dfab94` (2024-04-04, 1.4.60-6) to `455dce42bb9` (2024-04-09, 1.4.61-5)    | 251 of 277 identical files                 |
| September 2024                       | between `dc7b3deebb2` (2024-08-21, 9.0.23-0) and `7aae84275eb` (2024-09-04, 9.0.29-4) | 76 of 78                                   |
| October 2024 to January 2025         | about `238add948e3` (2024-11-27, 9.0.67-3)                                            | 36 of 38                                   |
| May and June 2026                    | about `413a4c3623d` (2026-05-14, 9.3.74-1)                                            | 16 of 17                                   |

If one date is needed, use **2024-02-15, Expensify 1.4.42**. For a particular file, use the base date of that file, since many were copied or refreshed later.

## What to take later

In the order I'd do them. S is a day or less, M a few days, L more than a week.

| #   | What                                                                                                                                                  | Why                                                                                                                                              | Effort | Risk             | Needs                                                                                                       |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------ | ---------------- | ----------------------------------------------------------------------------------------------------------- |
| 1   | Drop packages nothing uses: `react-native-render-html`, `@gorhom/portal`, `seedrandom`, then `react-native-localize` and `react-native-picker-select` | Smaller bundle, fewer things to update                                                                                                           | S      | low              | Both lockfiles, a bundle comparison, the webpack config, two type imports in `src/styles`                   |
| 2   | FlashList 2.0.3 to 2.3.2, or upstream's patches 010 and 016 on 2.0.3                                                                                  | Fixes a render loop on Windows screens with fractional scaling and an index error when a list shrinks. No proof yet that Kiroku users hit either | S      | low              | JS only. Check the feed and the calendar lists                                                              |
| 3   | Onyx 3.0.15 to about 3.0.61                                                                                                                           | Fixes three of the four Onyx problems Kiroku works around today: load order, partial first reads, late removals                                  | M      | medium to high   | A device test of cold start and offline replay. Notifications become synchronous, which the queue relies on |
| 4   | A watchdog for a queue that stays paused, and a full reload when catching up makes no progress                                                        | Today a request that never answers can hold the queue. Kiroku's `fetch` has no timeout                                                           | M      | medium           | Nothing, but it touches the queue                                                                           |
| 5   | Give focus back to the button that opened a modal                                                                                                     | Keyboard users on web lose their place                                                                                                           | M      | medium           | Nothing                                                                                                     |
| 6   | Draw the modal backdrop under Android's navigation bar                                                                                                | It may stop above the bar                                                                                                                        | S      | low              | A look at an Android phone, since it changes the look                                                       |
| 7   | `usePreventRemove` for unsaved changes, and React Navigation's own `getStateFromPath`                                                                 | Less custom navigation code                                                                                                                      | S each | medium for links | Swipe back on iOS, a pass over the deep links                                                               |
| 8   | React Native 0.81 to upstream's level, with Expo, gesture handler, reanimated, screens                                                                | Drops most patches and several workarounds                                                                                                       | L      | high             | Its own project, after FlashList and the smaller Onyx step                                                  |
| 9   | Onyx 3.0.171                                                                                                                                          | Same version as upstream                                                                                                                         | L      | high             | The React Native upgrade, since it needs newer Nitro packages                                               |

## What to leave alone

- **Navigation design.** Upstream's split navigators and router guards serve layouts Kiroku doesn't have.
- **Selection lists.** Upstream replaced its list completely. Kiroku has three short lists, so a smaller copy is the better answer.
- **Form rewrite, menus, modal provider.** More machinery than Kiroku's forms and action sheets need.
- **oxlint, oxfmt, Rspack, Re.Pack, Sentry, Storybook.** Kiroku's checks run on Bun, its crash reports go to Crashlytics, and its web build is small.
- **Kiroku's own versions that are ahead:** the boot gate and splash, the opening animation of modals, the idempotent write queue, the patch for false nested-update errors.
- **Sign-out differs on purpose.** Upstream aborts every request. Kiroku aborts reads, but lets a write that is already on its way reach the server and only ignores the answer, because aborting it could lose a drink somebody has just logged. Writes still waiting in the queue are cleared.
- **The emoji-safe text cleaning is Kiroku's own.** Metro rewrites upstream's Unicode regex so that it matches half of an emoji, and upstream's current function still has that regex outside Safari.

## To confirm

These were decided while writing this. Say if you want any of them the other way.

1. A write on its way at sign-out still reaches the server (see "What to leave alone").
2. On iOS the catch-up now also runs after short interruptions such as Control Center, as it does upstream. That's one more light request each time.
3. Czech dates read "pro 24, 2026", because the patterns are written in English order. They already did after opening a calendar. A Czech pattern would be a separate change.
4. Password fields get the same corrected cleaning as other fields. A password with an emoji (set on a phone) or a non-breaking space (set anywhere) was stored without it before the fix, so it needs a reset.

## Doing this again

1. `git fetch` in a checkout of Expensify/App and read it with `git show origin/main:<path>`. Its files are never needed on disk.
2. Copy both versions of a file to a scratch folder that has Kiroku's `.prettierrc.js`, and run `bun fmt` there. Without that, a diff shows only formatting.
3. Compare with the file's base version, not only with today's. What upstream changed since the copy is where its bug fixes are.
4. For each fix, check first that Kiroku's code can reach the bug. In this round a good part of the promising ones couldn't.
