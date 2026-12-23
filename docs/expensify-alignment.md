# Kiroku and Expensify: where they differ, December 2026

Kiroku's app was built on code copied from [Expensify/App](https://github.com/Expensify/App). This page says when that code was copied, what upstream did with it since, what Kiroku should take, and what it should leave alone. It compares:

- Kiroku `master` at `2bfb27ec7` (2026-12-23), before the change that added this page.
- Expensify/App `main` at `ab3d32e89dd` (2026-12-23, version 9.5.67-3).

The pages per area list the shared files with their path on both sides and a verdict:

- [Components](expensify-alignment/components.md): forms, inputs, buttons, modals, lists, app shell
- [Hooks and libs](expensify-alignment/hooks-and-libs.md): hooks, utilities, languages, setup
- [Navigation](expensify-alignment/navigation.md)
- [Onyx and requests](expensify-alignment/onyx-and-requests.md): storage, queue, network, realtime, Onyx version
- [Tooling](expensify-alignment/tooling.md): lint, TypeScript, tests, CI, dependencies, patches

`src/styles` isn't covered here. It has its own refactor and its own page.

## The short version

- The two apps have grown apart for good reasons. Upstream is now a large chat and expense product with split layouts. Most of its rewrites (navigation, selection lists, forms) solve problems Kiroku doesn't have.
- What paid off was reading upstream's bug fixes against Kiroku's older copies. Kiroku still had several of those bugs, and some were visible: phones deleted emoji from every form, and iPhones never caught up when the app came back to the foreground.
- A lot of copied code never ran in Kiroku. It's gone now, which makes the next comparison smaller.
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

## How far apart they are

Counted on Kiroku `master`, without images, fonts, sounds, other binaries and JSON:

| Files                                                                                               | Count |
| --------------------------------------------------------------------------------------------------- | ----- |
| Same path in both today                                                                             | 652   |
| of those, the same apart from formatting                                                            | 110   |
| changed on both sides since the copy                                                                | 284   |
| changed only by upstream                                                                            | 149   |
| changed only by Kiroku                                                                              | 42    |
| different, copied version not traced (native project files, guides, generated and very large files) | 67    |
| Path that upstream has since moved or deleted                                                       | 270   |

## What this change takes

### Bugs upstream had fixed, or that came with the copied code

| What went wrong                                                                                                                              | Who saw it                                                                  | Upstream                                                                                                      |
| -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Forms deleted emoji: "Pivo 🍺" was saved as "Pivo", "🍻" as nothing. Metro rewrites the Unicode regex so it matches half of an emoji         | iOS and Android, in session names, captions, notes, display names, feedback | copied code; Kiroku's own fix                                                                                 |
| Forms deleted non-breaking spaces and joined the words around them                                                                           | everyone, mostly with pasted text                                           | `b47f0f1347f`                                                                                                 |
| A name made only of a blank character, such as the Hangul filler or an empty Braille pattern, was accepted and showed as nothing             | rare                                                                        | `b9f94424fe1`                                                                                                 |
| The app didn't catch up when it returned to the foreground. All listeners shared one "previous state", and the watch bridge used it up first | iOS                                                                         | `cb0759b3004`                                                                                                 |
| Month names stayed English until a calendar had been opened                                                                                  | anyone using Czech                                                          | locale set at load in upstream's `IntlStore.ts`                                                               |
| The backdrop behind a modal faded to solid colour for over a second, then dropped to its dim, and jumped to solid on close                   | web                                                                         | Kiroku's own bug. The fix uses the CSS animation from [#104332](https://github.com/Expensify/App/pull/104332) |
| What the server sent back after a sign-out was written into the cleared store, so it could show up under the next account                    | everyone, in a narrow window                                                | cancelled on sign-out upstream                                                                                |
| Reads that waited while the queue was paused were never sent                                                                                 | everyone, after a reconnect with several writes waiting                     | [#54110](https://github.com/Expensify/App/pull/54110)                                                         |
| A write replayed after a token refresh lost its real error and was tried again                                                               | everyone                                                                    | [#107615](https://github.com/Expensify/App/pull/107615)                                                       |
| Subscribing to Pusher threw if the connection had just been closed                                                                           | rare                                                                        | [#81811](https://github.com/Expensify/App/pull/81811)                                                         |
| A screen that never got `transitionEnd` could keep its full-screen loading text                                                              | rare                                                                        | [#42026](https://github.com/Expensify/App/pull/42026)                                                         |
| `resetToHome` stayed on the current tab                                                                                                      | everyone                                                                    | copied code                                                                                                   |
| Opening the same root screen twice stacked two copies                                                                                        | everyone                                                                    | copied code; upstream has the same guard today                                                                |

Two of these differ from upstream on purpose:

- **Sign-out.** Upstream aborts every request. Kiroku aborts reads, but lets a write that is already on its way reach the server and only ignores the answer. Aborting it could lose a drink somebody has just logged. Writes still waiting in the queue are cleared at sign-out, as before.
- **Emoji.** Upstream's current function still has this regex outside Safari, so the fix is Kiroku's own.

### Copied code that never ran

- **Navigation:** the custom root router, central pane and left modal logic, partial state diffing, HybridApp hooks, screen lists that couldn't match, options no caller passes.
- **Components:** the popover provider, the native tooltip body, full-screen, mouse and session contexts, user-details tooltips, display names with tooltips, stacked avatars, HTML rendering, the header gap, the old focus manager, unused branches of the selection list, and unused props of buttons, inputs and forms.
- **Libs and keys:** digit and relative-date helpers, the current-date updater, request parameters the server never got, chat events, Onyx keys and types nothing reads, stale lint rules and path aliases, an unbuilt CI action.

No dependency, native file or workflow changed.

## What to take later

In the order I'd do them. S is a day or less, M a few days, L more than a week.

| #   | What                                                                                                                                                  | Why                                                                                                                                                                                                                                                                                                                                                                                                                 | Effort | Risk             | Needs                                                                                                                     |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ---------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 1   | A React Native patch for the Android crash `Unable to find viewState for tag`                                                                         | It's fatal and happens in production. Upstream patched it ([#84303](https://github.com/Expensify/App/pull/84303)) and has dropped the patch since, on a newer React Native. Kiroku's 0.81.4 is unguarded in `updateProps`, `updateLayout`, `updatePadding` and `updateState`. Upstream also fixed a likely cause, a queued delete that hits a reused view ([#106278](https://github.com/Expensify/App/pull/106278)) | S to M | low to medium    | The patched React Native artifacts have to be rebuilt before the merge                                                    |
| 2   | Drop packages nothing uses: `react-native-render-html`, `@gorhom/portal`, `seedrandom`, then `react-native-localize` and `react-native-picker-select` | Smaller bundle, fewer things to update                                                                                                                                                                                                                                                                                                                                                                              | S      | low              | Both lockfiles, a bundle comparison, the webpack config, two type imports in `src/styles`                                 |
| 3   | FlashList 2.0.3 to 2.3.2, or upstream's patches 010 and 016 on 2.0.3                                                                                  | Fixes a render loop on Windows screens with fractional scaling and an index error when a list shrinks. No proof yet that Kiroku users hit either                                                                                                                                                                                                                                                                    | S      | low              | JS only. Check the feed and the calendar lists                                                                            |
| 4   | Onyx 3.0.15 to about 3.0.61                                                                                                                           | Fixes three of the four Onyx problems Kiroku works around today: load order, partial first reads, late removals                                                                                                                                                                                                                                                                                                     | M      | medium to high   | Node 20.19.5, a device test of cold start and offline replay. Notifications become synchronous, which the queue relies on |
| 5   | A watchdog for a queue that stays paused, and a full reload when catching up makes no progress                                                        | Today a request that never answers can hold the queue. Kiroku's `fetch` has no timeout                                                                                                                                                                                                                                                                                                                              | M      | medium           | Nothing, but it touches the queue                                                                                         |
| 6   | Keep a write that is refused twice for an expired token (407)                                                                                         | It leaves the queue and is rolled back, so a drink could be lost. A Kiroku bug, found by reading                                                                                                                                                                                                                                                                                                                    | S      | medium           | A test with two refusals                                                                                                  |
| 7   | Give focus back to the button that opened a modal                                                                                                     | Keyboard users on web lose their place                                                                                                                                                                                                                                                                                                                                                                              | M      | medium           | Nothing                                                                                                                   |
| 8   | Draw the modal backdrop under Android's navigation bar                                                                                                | It may stop above the bar                                                                                                                                                                                                                                                                                                                                                                                           | S      | low              | A look at an Android phone, since it changes the look                                                                     |
| 9   | `usePreventRemove` for unsaved changes, and React Navigation's own `getStateFromPath`                                                                 | Less custom navigation code                                                                                                                                                                                                                                                                                                                                                                                         | S each | medium for links | Swipe back on iOS, a pass over the deep links                                                                             |
| 10  | Drop the iOS date polyfill and its time zone data (about 1.3 MB of JavaScript at start)                                                               | Faster start                                                                                                                                                                                                                                                                                                                                                                                                        | M      | medium           | An old iPhone to compare time zones and formats                                                                           |
| 11  | React Native 0.81 to upstream's level, with Expo, gesture handler, reanimated, screens                                                                | Drops most patches and several workarounds                                                                                                                                                                                                                                                                                                                                                                          | L      | high             | Its own project, after the React Native patch, FlashList and the smaller Onyx step                                        |
| 12  | Onyx 3.0.171                                                                                                                                          | Same version as upstream                                                                                                                                                                                                                                                                                                                                                                                            | L      | high             | The React Native upgrade, since it needs newer Nitro packages                                                             |

## What to leave alone

- **Navigation design.** Upstream's split navigators and router guards serve layouts Kiroku doesn't have.
- **Selection lists.** Upstream replaced its list completely. Kiroku has three short lists, so a smaller copy is the better answer.
- **Form rewrite, menus, modal provider.** More machinery than Kiroku's forms and action sheets need.
- **oxlint, oxfmt, Rspack, Re.Pack, Sentry, Storybook.** Kiroku's checks run on Bun, its crash reports go to Crashlytics, and its web build is small.
- **Kiroku's own versions that are ahead:** the boot gate and splash, the opening animation of modals, the idempotent write queue, the patch for false nested-update errors.

## To confirm

These were decided while writing this. Say if you want any of them the other way.

1. A write on its way at sign-out still reaches the server (see above).
2. On iOS the catch-up now also runs after short interruptions such as Control Center, as it does upstream. That's one more light request each time.
3. Czech dates read "pro 24, 2026", because the patterns are written in English order. They already did after opening a calendar. A Czech pattern would be a separate change.
4. Password fields get the same corrected cleaning as other fields. A password with an emoji (set on a phone) or a non-breaking space (set anywhere) was stored without it before this change, so it needs a reset.

## Doing this again

1. `git fetch` in a checkout of Expensify/App and read it with `git show origin/main:<path>`. Its files are never needed on disk.
2. Copy both versions of a file to a scratch folder that has Kiroku's `.prettierrc.js`, and run `bun fmt` there. Without that, a diff shows only formatting.
3. Compare with the file's base version, not only with today's. What upstream changed since the copy is where its bug fixes are.
4. For each fix, check first that Kiroku's code can reach the bug. In this round a good part of the promising ones couldn't.
