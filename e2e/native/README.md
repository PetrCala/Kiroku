# Native E2E (Maestro, iOS simulator)

Maestro flows that drive the real iOS app on a simulator. They cover what the
Playwright web suite ([`../web`](../web)) can't see: the splash and auth gate on
cold boot, native navigation and the tab bar, native modals.

```bash
npm run test:e2e:native
```

That one command fetches a simulator app that CI built, boots a dedicated
simulator, installs the app, serves this checkout's JS from Metro, runs the
flows, and shuts the simulator down again. It exits non-zero when a flow fails.
It never builds anything locally: no `pod install`, no `xcodebuild`.

```bash
npm run test:e2e:native -- flows/cold_boot_home.yaml  # one flow
npm run test:e2e:native -- --hold                     # set up, leave simulator and Metro up
npm run test:e2e:native -- --release                  # give a held simulator back
npm run test:e2e:native -- --refetch                  # download the app again
```

## Read this first

- **Web is the default E2E check.** Use the Playwright suite in [`../web`](../web)
  for everything that shows up there. This suite is for what web can't see, on a
  machine that can take it.
- **It needs a Mac with 16 GB of memory or more.** The one attempt so far was on
  an 8 GB MacBook Air: download 37 s, simulator boot 10 s, app install 146 s,
  then Metro's first bundle next to the booted simulator took swap from 1 GB to
  7 GB in nine minutes. The bundle never finished and the run was stopped. The
  script now refuses to start below 16 GB (exit code 4;
  `KIROKU_E2E_ALLOW_LOW_MEMORY=1` overrides it) and runs Metro with two
  transform workers (`KIROKU_E2E_METRO_WORKERS`). 16 GB is a floor picked from
  that one measurement. Nobody has run this on a 16 GB machine yet.
- **The flows have not passed on a simulator yet.** They pass Maestro's syntax
  check and were written against the app's testIDs and the web suite's page
  objects, and the CI-built app installs on the simulator. No flow has been
  executed, so expect selector fixes on the first real run (`--hold` is for
  that, see below).

## What it needs

- A Mac with 16 GB of memory or more.
- Xcode with an iOS simulator runtime (the script creates an iPhone 17 simulator
  named `Kiroku E2E` the first time).
- The [Maestro CLI](https://docs.maestro.dev/getting-started/installing-maestro)
  (needs Java 17 or newer). Written against Maestro 2.13.
- `gh`, signed in, to download the app.
- A real `node_modules` in the checkout. Metro can't resolve through a symlinked
  one.
- `e2e/web/.env.e2e` with the dev test account (`E2E_TEST_EMAIL`,
  `E2E_TEST_PASSWORD`), the same file the web suite reads. Dev Firebase project
  only.

## The app comes from CI

`.github/workflows/iosSimulatorBuild.yml` builds scheme `Kiroku (development)`,
configuration `DebugDevelopment`, for the simulator and uploads it as the
artifact `kiroku-ios-sim-<fingerprint>`. It runs on `workflow_dispatch` only.

A Debug build holds native code only and loads its JS from Metro, so one build
serves every branch that doesn't change native code. Which build a checkout
needs is decided by a fingerprint of its native inputs
(`scripts/e2e-native-fingerprint.mjs`): `ios/`, `patches/`,
`package-lock.json`, `Gemfile.lock`, `firebase.json`, `app.json`,
`react-native.config.js`, the native fonts and [`build.conf`](./build.conf).
Version numbers are left out, so a release bump doesn't ask for a new build.
The fingerprint reads committed files only.

When no app exists for the fingerprint, the script exits with code 3 and prints
the command that builds one:

```bash
gh workflow run iosSimulatorBuild.yml --ref <your-branch>
```

The build takes a while (a cold one compiles every pod), so start it as soon as
a branch touches native inputs and carry on with other work. The workflow skips
the build when an artifact for the fingerprint already exists.

Things the fingerprint can't see, where you rebuild with the workflow's `force`
input: a changed `DEV_ENV_FILE` secret (the dev client config is baked into the
app) and a new Xcode on the runner. Artifacts expire after 90 days; dispatch the
workflow again when that happens.

The downloaded app is cached in `~/Library/Caches/kiroku-e2e/apps/<fingerprint>/`
(the two newest are kept).

Two build details matter to the flows. The app looks for Metro on port **8088**
(`RCT_METRO_PORT` in `build.conf`), so it never talks to a dev Metro on 8081.
And the embedded Watch app is removed from the package, because its companion
bundle id doesn't match the development app's and the simulator refuses the
install otherwise.

## One simulator, shared

A booted simulator holds about 2 GB of memory, so the whole machine shares one,
and one checkout uses it at a time.

- The lock is `~/Library/Caches/kiroku-e2e/lock`. A second run waits for it (up
  to 20 minutes) and takes over a lock whose owner has died.
- The run owns the simulator `Kiroku E2E` and Metro port 8088, and gives both
  back in an exit trap: Metro stopped, simulator shut down, lock removed.
- Metro is started from the calling checkout with `E2E_TESTING=true`. A Metro on
  8088 that serves another checkout is a leftover and gets replaced.

### Iterating on flows

Booting is the expensive part. To work on a flow, set up once and keep the
simulator:

```bash
npm run test:e2e:native -- --hold
```

```bash
scripts/e2e-native-held.sh run flows/sign_in_log_session.yaml
```

```bash
scripts/e2e-native-held.sh release
```

`e2e-native-held.sh` never boots anything. It runs flows against the held
simulator, picks up JS edits through Metro on the next app launch, and refuses
to run when the simulator, the app or this checkout's Metro isn't there. A hold
releases itself after 20 minutes (`KIROKU_E2E_HOLD_MINUTES`). Release it
yourself as soon as you're done.

## Output

Each run writes to `e2e/native/.artifacts/<timestamp>/` (gitignored):

- Maestro's output: a screenshot of the step that failed, and its logs in
  `debug/`
- the screenshots the flows take (`home_after_sign_in.png`,
  `live_session_one_beer.png`, `session_summary.png`,
  `home_after_cold_boot.png`)
- `final.png`, the screen when the run ended
- `metro.log`

The test account's email and password are masked in what the scripts print.
Maestro's own files in the artifacts folder are not masked, so don't attach
them anywhere public.

## Flows

Run in this order ([`config.yaml`](./config.yaml)), stopping at the first
failure:

1. [`flows/sign_in_log_session.yaml`](./flows/sign_in_log_session.yaml): fresh
   install, email and password sign-in, start a live session, log a beer, end
   the session, then delete it through the summary so the shared account stays
   clean.
2. [`flows/cold_boot_home.yaml`](./flows/cold_boot_home.yaml): kill the
   signed-in app, start it, and require an interactive Home screen that never
   passes through the signed-out screen.

Shared steps live in [`subflows/`](./subflows): `sign_in.yaml`,
`reach_home.yaml` (clears the gates below) and `type_slowly.yaml`.

Things the flows work around, so new ones don't rediscover them:

- **Gates after sign-in.** The dev test account is unverified, so the email
  verification modal comes back after every app start and is skipped with its
  dev-only button. A terms update shows a consent screen. iOS may offer to save
  the password. `reach_home.yaml` handles all three.
- **Typing.** The app's text inputs drop characters when typed into at full
  speed, so `type_slowly.yaml` sends one character at a time.
- **Keyboard.** It covers the submit button on the sign-in screen. The flow taps
  the header area to dismiss it.
- **Location prompt.** Flows launch with the location permission denied, which
  keeps the location tagging prompt off the live session screen.
- **Leftover session.** A run that died half way leaves a live session. The
  first flow discards it and starts over.

### Selectors

Prefer `id:` (the React Native `testID`) over `text:`. Text changes with copy
and locale. Both are regular expressions in Maestro, so `id: 'a|b'` waits for
either. The ids the flows use:

| Screen           | ids                                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Signed out       | `Initial Screen`, `initial-log-in`, `Auth Screen`, `auth-email`, `auth-password`, `auth-submit`                           |
| Gates            | `verify-email-dev-skip`, `terms-agree`, `terms-confirm`                                                                   |
| Home and tabs    | `Home Screen`, `SettingsScreen`, `tab-home`, `tab-friends`, `tab-statistics`, `tab-settings`, `calendar-day-<date>`       |
| Starting         | `fab-start-session`, `start-session-live`, `start-session-edit`                                                           |
| Session          | `Live Session Screen`, `Edit Session Screen`, `session-total-units`, `add-drink-<key>`, `session-save`, `session-discard` |
| Summary          | `Session Summary Screen`, `summary-edit-session`, `summary-close`                                                         |
| Any stack screen | `header-back`                                                                                                             |

The web suite uses the same ids as `data-testid`.

### E2E-only JS

Metro started with `E2E_TESTING=true` resolves `*.e2e.ts(x)` files ahead of the
normal ones (`metro.config.js`). Two exist for these flows and neither is in any
other build:

- `src/libs/E2EHooks/index.e2e.ts` silences LogBox, whose toasts sit over the
  bottom of the screen in dev builds and swallow taps.
- `src/components/DevMenuButton/index.e2e.tsx` hides the floating dev menu
  button, which sits over the header's right slot (the summary's edit button).

## Limits

- iOS only. Nothing builds or runs an Android emulator.
- The flows run locally. No CI job runs them. A manually dispatched one on a
  macOS runner is the natural next step, and the only way to run them from a
  machine under 16 GB. The `E2E_TEST_EMAIL` and `E2E_TEST_PASSWORD` repo secrets
  it would need already exist (`deployWeb.yml` uses them for the web suite).
- The simulator app is a public-repo artifact: any signed-in GitHub user can
  download it. It contains the dev client config, the same values the web
  preview bundle already ships.
- A branch with uncommitted native changes has no matching app. Commit, push and
  dispatch the build.

## agent-device, evaluated and not adopted

[agent-device](https://github.com/callstackincubator/agent-device) (Callstack)
lets an agent drive a simulator interactively: snapshot the screen, tap, type.
Looked at v0.21.46: MIT, ships a CLI, an MCP server and a Node API, has no npm
lifecycle scripts and no dependencies, needs Node 22.12 or newer. On first use
it builds its own XCUITest runner with `xcodebuild`, and it keeps state in
`~/.agent-device`. It has its own device ownership (`DEVICE_IN_USE`,
`device status`, `device release`), separate from the lock here. Its
ios-simulator skill says installation should be the user's decision.

It wasn't installed or tried. It is an exploration tool, where this suite is a
repeatable check with an exit code, and its first-use native build is exactly
what this setup avoids. If it's adopted later, it has to share the `Kiroku E2E`
simulator through the lock above, not bring a second one up.
