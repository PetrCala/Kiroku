# Feature flags

Feature flags gate work that ships dark or needs a kill switch. There are four layers, each beating the ones above it:

1. **Compile-time default:** `CONST.FEATURES` in `src/CONST.ts`. This is what a build does when nothing else says otherwise.
2. **Internal test default:** `CONST.INTERNAL_BUILD_FEATURES`. On an internal test install it replaces the compile-time default for the flags it names (see below).
3. **Experiment:** `config/experiments/<FLAG>`, for the flags in `CONST.EXPERIMENT_READY_FLAGS` and only while `EXPERIMENTS` is on. It turns the flag on for a share of accounts. Internal test installs aren't in one and stay on layer 2, except in the first moment after launch: until the app knows what kind of install it is, it counts as a store install, as it does for layer 2 (see "Trying a flag on some accounts").
4. **Remote override:** `config/feature_flags/<FLAG>` in the Realtime Database, a boolean. When it's present it wins over everything above, so a flag can be switched without a release and a kill switch also ends an experiment.

## Internal test installs

A staging deploy builds one binary per platform. It goes to TestFlight and the Play internal track first, and the production deploy later promotes that same binary to the stores. At launch, `src/setup` asks `getEnvironment()` which kind of install this is:

- iOS: a TestFlight install reports staging, an App Store install production.
- Android: staging while the installed version is newer than the latest production GitHub release. Once that version is promoted, the same install reports production.

A staging answer makes the flags in `CONST.INTERNAL_BUILD_FEATURES` default to its values, so testers can use work on production data before it reaches the stores. Ad-hoc PR builds and app-dev web report adhoc, and dev builds development, so none of them is affected. Until the check answers (a native call on iOS, a GitHub request on Android that falls back to the last answer offline), every install reads the store defaults; `useFeatureFlag` re-renders when it does.

A remote override still wins on internal installs, so `false` in `config/feature_flags` switches a flag off for testers too.

## Reading a flag

- Non-React code: `FeatureFlags.isEnabled('FLAG')` (`src/libs/FeatureFlags.ts`).
- Components and hooks: `useFeatureFlag('FLAG')` (`src/hooks/useFeatureFlag.ts`). It re-renders when an override changes, so a kill switch takes effect on screen right away. Calling `isEnabled` during a render only picks up the change on the next unrelated re-render. Where the flag is only known at run time, `useFeatureFlagResolver()` returns a function that answers for any of them the same way.

Never read `CONST.FEATURES` or `CONST.INTERNAL_BUILD_FEATURES` directly, and don't keep a copy of the answer: it can differ between two accounts on one device.

## How an override reaches the app

The override is part of the global `config` node, which the app receives:

- with every `OpenApp`
- with every reconnect catch-up
- live over the public Pusher `config` channel whenever an admin changes it

So a running app sees a change within seconds, and an app that was offline sees it when it reconnects.

Only a real boolean counts. A missing value, `null`, or anything that isn't a boolean falls back to the build's default.

## Setting an override

With admin rights, through kiroku-api, which writes the value and broadcasts the new config:

- `PUT /v1/admin/feature-flags/<FLAG>` with `{"enabled": false}` turns a flag off for everyone (the kill switch).
- `DELETE /v1/admin/feature-flags/<FLAG>` removes the override, so every build goes back to its default.
- `GET /v1/admin/feature-flags` lists the current overrides.

Prefer overrides as kill switches. Forcing a flag on also works, but only builds that contain the feature's code can act on it. Do that only for flags whose code shipped in every build still in use.

## Trying a flag on some accounts

An experiment gives a flag to a share of accounts and leaves the rest without it, so the two groups can be compared. [`docs/experiments.md`](../docs/experiments.md) has the whole contract: how accounts are split, what an entry holds, how to start, raise and stop one, and how to read the result. In the app, a flag is ready for one when:

1. Every read of it goes through the two readers above, and turning it off again leaves no data the old code can't read.
2. Its name is in `CONST.EXPERIMENT_READY_FLAGS`.
3. `useExperimentExposure('FLAG')` sits next to `useFeatureFlag('FLAG')` in the screen where the two groups first differ, and runs in both. Never put it below a check of the flag. It counts while that screen is in front.

Keep the split in `src/libs/Experiments` as it is. The server and the analysis scripts have copies of it, and the shared vectors in `__tests__/unit/Experiments.test.ts` hold them together.

## Adding a product event

Product events (`src/libs/ProductEvents`) count what the server can't see for itself. They're sent only while `PRODUCT_EVENTS` is on and the person has switched on the setting in Privacy. To add one:

1. Write down the question it answers. If the server's own data answers it, stop here.
2. Add it to the table in [`docs/experiments.md`](../docs/experiments.md) §3.1, to `src/libs/ProductEvents/events.ts`, and to the same list in kiroku-api, which has to be deployed first: it drops events it doesn't know. The analysis scripts keep the list too (`scripts/product-analysis/events.mjs` and `reduce.mjs`), or the new event is left out of every readout.
3. A property is one of a few fixed words or a whole number in a range. Never an amount, a drink, a place, typed text, or the id of a person or a session.
4. Call `ProductEvents.log('name', {...})`. It never throws and never waits, so no `try` or `await` is needed around it.
