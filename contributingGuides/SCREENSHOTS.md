# Store screenshots

Fastlane `snapshot` (iOS) + `screengrab` (Android) capture App Store / Play
Store screenshots across the device + locale matrix declared in
[`fastlane/Snapfile`](../fastlane/Snapfile) and
[`fastlane/Screengrabfile`](../fastlane/Screengrabfile).

The supported way to capture screenshots is the
[`screenshots.yml`](../.github/workflows/screenshots.yml) GitHub Actions
workflow. Running locally still works (see [Local fallback](#local-fallback)
below) but requires hand-editing the Xcode project, which must NEVER be
committed.

---

## Prerequisite: the demo account's data IS the marketing copy

Both the CI and local flows log into a real Kiroku account using the
`APPLE_DEMO_EMAIL` / `APPLE_DEMO_PASSWORD` credentials (the same demo account
Apple uses for App Store Review). Its own month fills the calendar and Trends,
and its friends' evenings fill the feed and the Friends tab.

The contract for all of it (with target numbers) lives next to the shot list in
[`scripts/store-screenshots.config.mjs`](../scripts/store-screenshots.config.mjs).
Read it before dispatching a run. In short: everybody in the pictures must look
like someone **moderating**, because whatever the account contains ends up on the
App Store.

Do not shape the account by hand. kiroku-cli (its own repo) has two commands for
it. Run each with `--dry-run` first, and all of them from the main checkout: the
first one saves a backup under the checkout's `output/`, and in a worktree that
goes when the worktree does.

1. **Once per language, before its dispatch,** and after the run before it has
   finished:

   ```bash
   bun run kiroku-cli seedDemoSession --prod --locale <en|cs> --photos <folder>
   ```

   It replaces the demo account's current month and everything its six friends
   have, with the two feed photos from your folder. It fills the month before as
   well, because the month card on Home compares the two. What people typed on
   their sessions doesn't translate, hence the language. It also gives the account
   a palette and marks the feed's intro and the question about locations as seen.
   On the 1st and 2nd of a month it stops, because there is no day to fill yet.

2. **45 minutes after the dispatch,** with the time of the dispatch (Prague time)
   as the start:

   ```bash
   bun run kiroku-cli seedDemoLive --prod --start <HH:MM>
   ```

   It puts two friends under "Drinking now". The start has to be 45 minutes to 6
   hours ago. The build takes most of a run, but not always as long: runs so far
   took 66 to 175 minutes, with the shots at the end, so the first one can come
   within the hour. Early is fine, because the sessions stay up for hours. Late
   isn't: the command also deletes the demo account's own live session, which may
   be the one in the picture.

3. **When the run has finished:**

   ```bash
   bun run kiroku-cli seedDemoLive --prod --undo
   ```

If step 2 says that the demo account logged something newer than the friends'
photo cards, run step 1 again. A capture doesn't cause that by itself: the live
session it starts is discarded, and one that is left running only counts once the
server has ended it, a day later.

`seedTestSessions` is not a substitute; it flags 12% of sessions as blackouts and
itemises double-digit drink counts, both of which the contract forbids.

Screenshots are the evidence a reviewer judges the app on. App Review rejected a
version under Guideline 1.4 (Physical Harm) as "marketed as a blood alcohol
content calculator" when its shots showed per-person sobriety timers, very high
unit totals and a session of 33 drinks.

---

## CI flow (recommended)

1. Go to **Actions → "Capture App Store / Play Store screenshots" → Run
   workflow**.
2. Pick a branch (usually `master`) and the inputs:

   - `language_subset`: `cs-only` or `en-only`, the one the account is seeded
     for. It has no default. `all` crashes the runner between the languages.
   - `capture_phone` (on) and `capture_watch` (off): run one of them at a time.
   - `device_subset`: `phone-only` (the default), `ipad-only` or `all`. The
     framing pipeline derives every output size from the 6.9" iPhone master, and
     the live App Store listing has no iPad set, so leave it at `phone-only`.
   - `dump_a11y`: log the full accessibility tree for every screen. Turn this
     on whenever a selector broke.
   - `fail_slow`: keep going after a build or launch error.

3. Budget two to three hours per dispatch (the job is capped at 240 minutes,
   and building the scheme takes most of it). A capture is two dispatches
   (`cs-only` and `en-only`). **Run them one after the other, never at the same
   time.** Both sign into the same demo account, so one run photographs what the
   other does to it.

   - **Czech first, English second.** The app's language is saved on the account,
     and App Review signs into it, so the last run should leave it in English.
   - **Shoot in the evening, Prague time.** The runner is set to that zone, so the
     status bar shows the real clock, which then agrees with friends being out.
     The shots come one to three hours after the dispatch.
   - **The watch gets a dispatch of its own** (`capture_phone=false`,
     `capture_watch=true`), after the first `seedDemoSession` (or the feed's intro
     covers its start button) and before the phone ones. It leaves a live session
     open, which the next phone run throws away.

4. When the run finishes, download the `ios-screenshots-<sha>` artifact from
   the workflow summary page. PNGs are organized as
   `ios/<locale>/<device>/*.png`.
5. `ios-fastlane-logs-<sha>` is uploaded on every run, pass or fail, because
   the accessibility dump and the `[capture-miss]` lines live in the snapshot
   log and that is exactly when you want them.
6. After the last capture, and **before the images are uploaded**, sign in as the
   demo account and reset its invite link: Friends > Add friends > the three
   dots > "Reset invite link". The QR code in the published shot works, and so
   does the link printed under it, so anyone could scan their way into the
   account's friends.

### Why a green UI test is not the signal

The UI test never asserts. A step that can't reach its screen records a
`[capture-miss]` line and takes no screenshot. That way the wrong screen is never
published under another shot's filename, and one broken selector doesn't hide
the other shots. Right before each picture it also checks that no dialog is over
the screen and that the theme is right (dark for `07_Colors`, light for the
rest). A step that fails is tried three times.

`scripts/verify-captured-screenshots.mjs` is the gate instead. It runs as a
workflow step, compares the PNGs on disk against the shot manifest in
`scripts/store-screenshots.config.mjs`, and fails the job on anything missing
or suspiciously small. Run it yourself with `npm run verify-screenshots`.

When it fails, grep the fastlane log artifact for `[capture-miss]`. The line says
what was wrong each time, and the accessibility tree of the screen the step got
stuck on follows. `[capture-note]` lines have the details.

A second gate covers what that check can't see. The app's UI language is a
preference of the account, not the device locale, so a run starts in the language
the last one left and depends on the test walking Settings > Preferences >
Language. If that misses, every shot comes out in the wrong language at full
size. The **Fail if the locale switch was missed** step fails any dispatch that
logs `[capture-miss] switchLocale`.

The switch runs right after login, before the account's sessions have loaded, so
`switchLocaleIfNeeded()` waits for a day with sessions and retries. A
`[capture-retry] switchLocale` for attempt 1 is normal. The test also discards a
live session that was left open on the account, and goes back to the light theme
if the last run ended in the dark one.

A third gate is about the account, which App Review and the next capture sign
into. **Fail if the demo account wasn't put back to normal** fails on
`[capture-miss] lightTheme` and `[capture-miss] liveSession`, and when the test
never got in or died before its `[capture-summary]` line. The shots of such a run
can still be good. The account has to be checked by hand, and the step says how.

### Required GitHub secrets

| Secret                | Used for                                          |
| --------------------- | ------------------------------------------------- |
| `APPLE_DEMO_EMAIL`    | Demo account login (App Store Review credentials) |
| `APPLE_DEMO_PASSWORD` | Demo account password                             |
| `PRODUCTION_ENV_FILE` | Contents of `.env.production`                     |

`KIROKU_DEMO_EMAIL` / `KIROKU_DEMO_PASSWORD` (used inside the UI test) are
aliased from `APPLE_DEMO_*` in the workflow, so you only need one set.

### How it works

The CI workflow:

1. Checks out the branch, sets up Node + Ruby + CocoaPods.
2. Runs [`scripts/setup-screenshots-test-target.rb`](../scripts/setup-screenshots-test-target.rb)
   inside the `ios :screenshots` lane. The script:
   - Generates a `KirokuUITests` UI Testing Bundle target in
     `ios/kiroku.xcodeproj` programmatically via the `xcodeproj` Ruby gem.
   - Copies `SnapshotHelper.swift` from the bundled fastlane gem into
     `ios/KirokuUITests/`.
   - Adds the target to the `Kiroku (production)` shared scheme's
     `TestAction`.
3. Runs `fastlane ios screenshots` → `capture_ios_screenshots` → boots
   simulators and runs `ScreenshotTests`.
4. Uploads the resulting PNGs as an artifact.

The pbxproj/scheme/`SnapshotHelper.swift` diff produced by the setup script
is **intentionally throwaway**: the workflow runs on a fresh checkout each
time, so nothing leaks back into the repo.

### Why we generate the target instead of committing it

Adding a UI Testing Bundle target via Xcode's UI (Xcode 26 or later):

- Bumps `ios/kiroku.xcodeproj/project.pbxproj` to `objectVersion = 70`.
- Restructures the file using `PBXFileSystemSynchronizedRootGroup` (Xcode
  26's new format).

The `xcodeproj` Ruby gem 1.27.0 (latest released) cannot parse
`objectVersion = 70` and crashes with
`ArgumentError - Unable to find compatibility version string for object
version 70`. CocoaPods uses the `xcodeproj` gem internally, so committing
the Xcode-generated pbxproj would break `bundle exec pod install` for every
developer.

The generation script preserves `objectVersion = 54` and uses the older
PBXGroup-style layout, sidestepping the issue. See the script header for the
full rationale.

---

## From captures to framed store images

Capturing produces raw PNGs; the store needs them **framed** (a branded
background with a caption, at exact App Store Connect pixel sizes). Two
deterministic Node steps bridge the gap, both driven by the shared manifest
[`scripts/store-screenshots.config.mjs`](../scripts/store-screenshots.config.mjs)
so capture and framing can't drift:

1. **Ingest** maps the capture output into the framing inputs:

   ```bash
   # from a downloaded CI artifact:
   npm run ingest-screenshots -- --from <unzipped-artifact-dir>
   # or from a local fastlane/screenshots/ios capture:
   npm run ingest-screenshots
   ```

   It copies + renames each capture into
   `fastlane/store-screenshots/raw/<locale>/` (`01_Feed.png` → `01-feed.png`),
   remaps `cs-CZ` → `cs`, reads the `iPhone 17 Pro Max` master, and skips captures
   with no manifest entry. Add `--check` for a dry run.

2. **Frame** renders the store-sized marketing images and stages the upload
   folders:

   ```bash
   npm run frame-screenshots -- --stage
   ```

   Framed output goes to `fastlane/store-screenshots/framed/<locale>/<device>/`;
   `--stage` also writes `fastlane/store-screenshots/upload/<locale>/`, one flat
   folder per locale holding only the sizes marked `upload: true` in the config
   (today: 6.9" and the 368x448 watch shot).

Then upload one locale at a time:

```bash
node scripts/asc.mjs shots --app-id <id> --dir fastlane/store-screenshots/upload/en-US \
  --locale en-US --replace          # dry run; add --yes to write
```

Do **not** point `shots` at `framed/**`. Two of the rendered sizes collide in
App Store Connect and both failures surface late: 6.7" (1290x2796) files under
the same `APP_IPHONE_67` slot as 6.9" (1320x2868), putting every shot in it
twice, past its limit of 10, and a second Apple Watch display type is rejected with HTTP 409
`MULTIPLE_APPLE_WATCH_SCREENSHOT_TYPES_NOT_ALLOWED_IN_VERSION`. `--stage` keeps
that choice in the config instead of in your hands.

**Google Play** takes its own size: each side 320 to 3840 px and at most 2:1,
which the 1320x2868 iPhone frames fail. Framing also renders a 1080x1920
`play-phone` set (`framed/<locale>/play-phone/`), and `scripts/play.mjs` pushes
it together with the listing text from `fastlane/metadata/android/<lang>/`:

```bash
node scripts/play.mjs listing --screenshots          # dry run; add --yes to commit
```

The full runbook (seeding, the `gh` capture-dispatch commands, and how to make
changes) lives in the `store-screenshots` skill.

> **Current screen set (7):** Feed, Friends, LiveSession, AddFriends, Calendar
> (the top of Home), Trends (a Statistics tab), and Colors. Colors is the
> calendar in the dark theme and the account's own palette. The Session colors
> screen can't be used, because its sample week has a 12-unit and a 20-unit day
> and stays pinned above the palettes.

### Apple Watch screenshot (CI job, manual fallback)

The App Store build embeds the watchOS companion, so App Store Connect requires
an Apple Watch screenshot (`APP_WATCH_SERIES_4`) before the iOS version can be
submitted for review. The watch shot is **not** part of the fastlane `snapshot`
matrix: the companion is a phone-tethered remote, so a watchOS UI test on an
unpaired simulator only shows the "Open Kiroku on your phone" reconnect screen.

The `watch` job of `screenshots.yml` (off by default; `capture_watch` input)
captures it in CI: it builds the production scheme for testing, installs the
phone and watch apps on a freshly paired simulator pair, signs the phone in via
`ios/KirokuUITests/WatchCaptureSignInTests.swift` (which also best-effort opens
a live session so the watch shows the unit counter), relaunches the phone app so
`WatchBridge` pushes the credential over WatchConnectivity, launches the watch
app, and screenshots it with `simctl io`. The capture lands at
`fastlane/screenshots/ios/watch/watch.png` (the `watch-screenshot-<sha>`
artifact), `npm run ingest-screenshots` fans it out to every locale's `raw/`
folder (the watch UI follows the watch simulator's system locale, so one
English capture serves all locales; only the framed caption is localized), and
`npm run verify-screenshots -- --require watch` is the job's gate. Two gotchas
the job handles, for anyone touching it:

- On iphonesimulator the app id resolves to `com.kiroku.app.kiroku`
  while the watch app's `WKCompanionAppBundleIdentifier` expects
  `com.kiroku.app`, so the watch app refuses to install;
  `scripts/set-simulator-bundle-id.rb` scopes the fix to the `kiroku` target
  (a command-line override would poison the UI-test runner's id, and
  `-sdk iphonesimulator` breaks the watch asset catalog build).
- The phone only pushes the credential when WCSession reports the watch app
  installed, so the install happens before the sign-in test runs.

Manual fallback (e.g. to reshoot a specific watch state):

1. In Xcode, run the **`Kiroku Watch App`** target on a watch simulator paired
   with a booted iPhone that is signed in to the demo account (so a credential
   reaches the watch and it shows a live session, not the reconnect screen).
2. Start a session and log a couple of units so the screen has real content.
3. Screenshot the watch simulator (`Cmd-S` in the Simulator, or
   `xcrun simctl io booted screenshot watch.png`).
4. Drop the PNG at `fastlane/store-screenshots/raw/<locale>/watch.png` for each
   locale in the manifest (capture per locale, or reuse the same shot).
5. Run `npm run frame-screenshots -- --device watch` to render the framed
   watch outputs at `framed/<locale>/watch-368|watch-396|watch-410/`. `--device`
   takes an id or a whole kind, and errors out when it matches neither.

The framing pipeline scales any watch capture to fit the exact ASC watch slots
on the brand background with a caption; the sizes, caption, and per-device
scoping (`kind: 'watch'`) live in the manifest. Guideline 2.3.3 still applies:
the capture must be the real shipped watch UI.

---

## Local fallback

Use this if you want to iterate on `ScreenshotTests.swift` against your own
simulators without waiting for CI cycles.

### Prerequisites

```bash
export APPLE_DEMO_EMAIL="..."
export APPLE_DEMO_PASSWORD="..."
export KIROKU_DEMO_EMAIL="$APPLE_DEMO_EMAIL"
export KIROKU_DEMO_PASSWORD="$APPLE_DEMO_PASSWORD"
```

### iOS

```bash
bundle install                              # one-time
bundle exec fastlane ios screenshots
```

The `ios :screenshots` lane invokes `scripts/setup-screenshots-test-target.rb`
automatically, so you do not need to run it by hand. After capture, these files
will be modified:

- `ios/kiroku.xcodeproj/project.pbxproj`
- `ios/kiroku.xcodeproj/xcshareddata/xcschemes/Kiroku (production).xcscheme`
- `ios/KirokuUITests/SnapshotHelper.swift` (created)

> **Do NOT commit those changes.** Revert them when you're done:
>
> ```bash
> git checkout -- \
>   "ios/kiroku.xcodeproj/project.pbxproj" \
>   "ios/kiroku.xcodeproj/xcshareddata/xcschemes/Kiroku (production).xcscheme"
> rm -f ios/KirokuUITests/SnapshotHelper.swift
> ```

Output PNGs land in `fastlane/screenshots/ios/<locale>/<device>/*.png`.

If you want to add the target manually in Xcode anyway (e.g. to debug the
test in the Xcode UI), be aware that **Xcode 26 will rewrite the pbxproj** in
a way that breaks `pod install` for everyone. Do this only on a throwaway
branch and never push the result.

### Android

The `android :screenshots` lane still needs a few one-time setup steps that
are documented but not yet wired into CI:

1. **Add screengrab dependencies** to `android/app/build.gradle`:

   ```groovy
   android {
       defaultConfig {
           testInstrumentationRunner "androidx.test.runner.AndroidJUnitRunner"
       }
   }
   dependencies {
       androidTestImplementation 'tools.fastlane:screengrab:2.1.1'
       androidTestImplementation 'androidx.test:runner:1.5.2'
       androidTestImplementation 'androidx.test:rules:1.5.0'
       androidTestImplementation 'androidx.test.uiautomator:uiautomator:2.2.0'
       androidTestImplementation 'androidx.test.ext:junit:1.1.5'
   }
   ```

2. **Add the CHANGE_CONFIGURATION permission** to
   `android/app/src/debug/AndroidManifest.xml` (screengrab needs it to switch
   locales at runtime). Create the file if it doesn't exist:

   ```xml
   <manifest xmlns:android="http://schemas.android.com/apk/res/android">
       <uses-permission android:name="android.permission.CHANGE_CONFIGURATION"/>
   </manifest>
   ```

3. **Boot the AVD you want to capture against** (Pixel 7 emulator is a good
   default for the phone bucket):

   ```bash
   emulator -avd Pixel_7_API_34
   ```

4. **Run:**

   ```bash
   bundle exec fastlane android screenshots
   ```

An Android CI job isn't built. It needs the setup above on `master` first; see
the TODO at the bottom of `screenshots.yml`.

---

## Known gaps

The UI tests are
[`ScreenshotTests.swift`](../ios/KirokuUITests/ScreenshotTests.swift) (iOS) and
[`ScreenshotTest.kt`](../android/app/src/androidTest/java/com/alcohol_tracker/screenshots/ScreenshotTest.kt)
(Android).

- **Inputs lack `testID`s.** The login fields are matched as the first text and
  secure fields. The fix is `testID`s on the inputs in
  `src/screens/SignUp/AuthScreen.tsx`.
- **Buttons are matched by their labels** (tabs, the login button, the language
  menu). If the strings in `en.ts` or `cs_cz.ts` change, update the matchers.
- **The Android test is behind the app.** It opens a day by the description
  `DayMarking`, which the app doesn't set, and its shot names don't match the
  manifest.
- **`SWIFT_VERSION`:** `fastlane/Snapfile` passes `SWIFT_VERSION=5.0` because the
  `kirokuTests` target sets none.
