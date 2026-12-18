# Feature flags

Feature flags gate work that ships dark or needs a kill switch. There are three layers:

1. **Compile-time default:** `CONST.FEATURES` in `src/CONST.ts`. This is what a build does when nothing else says otherwise.
2. **Internal test default:** `CONST.INTERNAL_BUILD_FEATURES`. On an internal test install it replaces the compile-time default for the flags it names (see below).
3. **Remote override:** `config/feature_flags/<FLAG>` in the Realtime Database, a boolean. When it's present it wins over both defaults, so a flag can be switched without a release.

## Internal test installs

A staging deploy builds one binary per platform. It goes to TestFlight and the Play internal track first, and the production deploy later promotes that same binary to the stores. At launch, `src/setup` asks `getEnvironment()` which kind of install this is:

- iOS: a TestFlight install reports staging, an App Store install production.
- Android: staging while the installed version is newer than the latest production GitHub release. Once that version is promoted, the same install reports production.

A staging answer makes the flags in `CONST.INTERNAL_BUILD_FEATURES` default to its values, so testers can use work on production data before it reaches the stores. Ad-hoc PR builds and app-dev web report adhoc, and dev builds development, so none of them is affected. Until the check answers (a native call on iOS, a GitHub request on Android that falls back to the last answer offline), every install reads the store defaults; `useFeatureFlag` re-renders when it does.

A remote override still wins on internal installs, so `false` in `config/feature_flags` switches a flag off for testers too.

## Reading a flag

- Non-React code: `FeatureFlags.isEnabled('FLAG')` (`src/libs/FeatureFlags.ts`).
- Components and hooks: `useFeatureFlag('FLAG')` (`src/hooks/useFeatureFlag.ts`). It re-renders when an override changes, so a kill switch takes effect on screen right away. Calling `isEnabled` during a render only picks up the change on the next unrelated re-render.

Never read `CONST.FEATURES` or `CONST.INTERNAL_BUILD_FEATURES` directly.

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
