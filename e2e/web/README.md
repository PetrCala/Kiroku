# Web E2E (Playwright)

End-to-end suite for the react-native-web build, covering the launch-critical
flows the web surface can exercise:

- **Sign-in & boot** (`smoke.spec.ts`): email/password sign-in, booting an
  authenticated session straight to Home, and navigating the four bottom tabs
  (Home, Friends, Statistics, Settings) console-clean.
- **First run** (`onboarding.spec.ts`): with the `FIRST_RUN_SETUP` override on,
  onboarding from the terms to the usual drinks, answered and skipped, in a
  Czech browser too; Home's first drinks, which start a session with exactly the
  tapped drink, offline as well, and tag it once location is allowed; and the
  same drinks in Settings. With the flag
  off, the two steps from before. The test account plays a new one
  (`fixtures/firstRun.ts`): what the app boots with is rewritten and every write
  is answered in the browser, so nothing is written to it.
- **Drinking session lifecycle** (`session-lifecycle.spec.ts`): the core flow.
  Start a live session, log a drink, save it, re-open it through its summary to
  confirm the drink persisted across the save round-trip, then delete it; plus a
  start → log → discard path. Both self-clean, so the test account never
  accumulates sessions.
- **Deleting a saved session** (`session-delete.spec.ts`): from a row's menu and
  from under the swipe on the day overview, from the session's own page and from
  its edit screen. Covers the undo, that no request leaves before the time to
  undo is up, and that a long swipe deletes nothing by itself.
- **Your own sessions** (`own-sessions.spec.ts`): with `SESSION_FEED` on, a day
  on the Home calendar opens all of the user's sessions as feed cards. Covers
  landing on the day, the search, and deleting from a card with the undo.
- **Sessions on a profile** (`profile-sessions.spec.ts`): with `SESSION_FEED`
  on, a friend's sessions follow their calendar as feed cards. Covers the pages
  it reads, a photo card, the end of the list, a session the device still holds
  and the server no longer sends, the card's menu, "Manage" in the header bar,
  and the profile as it was with the flag off. The friend is made up in the
  page, and every write is answered there.
- **Calendar navigation** (`calendar.spec.ts`): tapping a day on the Home
  calendar opens that day's overview (a known nav-freeze transition) and backs
  out to Home.
- **Which day** (`home-day-menu.spec.ts`): with `HOME_DAY_MENU` on, the start
  button asks which day it was and "Yesterday" goes straight to the drinks, a tap
  on an empty calendar day does too, and a session that's running opens without a
  menu. The other specs work with the flag on and off.
- **Day boundary** (`day-boundary.spec.ts`): choosing the hour the day starts at
  moves the sessions of the Home calendar and "today", a refused choice is taken
  back, a friend's profile goes by the friend's hour, and nothing changes with
  the flag off. The browser is put in a timezone where it's night. Each case
  makes up its sessions in the browser and answers every write there.
- **Timezones** (`timezone.spec.ts`): a timezone picked by hand stays on the
  account and starts a session on its clock, a finished session moves to another
  timezone and day, and an automatic one follows the browser. Puts the account
  back on automatic afterwards.
- **Friends tab** (`friends.spec.ts`): the friend list settles into a
  determinate, console-clean state, and a friend-request notification link
  (`social?tab=friendRequests`) opens the friend requests screen.
- **Offline resilience** (`offline.spec.ts`): the app stays navigable across
  the cached tab roots while offline and after reconnecting. See the note on the
  offline indicator below.
- **Browser popups** (`alerts.spec.ts`): the app's alerts show up as real browser
  dialogs, which react-native-web's own `Alert` would silently drop. Covers a
  success (copying the share link), a raised app error (picking a file that is
  not an image) and the offline guard on the profile photo. Nothing is written
  to the test account.
- **Remote feature flags** (`feature-flags.spec.ts`): a `config.feature_flags`
  override injected into the app-open response or a simulated Pusher `config`
  broadcast (never written to the dev RTDB) is stored, survives a
  relaunch and clears again. How a flag resolves is left to the unit test.
- **Experiments and product events** (`experiments.spec.ts`): an experiment
  injected into the app-open response shows the feed in treatment and not in
  control, and a remote `false` beats it. Both groups are counted as having
  reached Home, once per launch. With counting allowed, the batches for
  `POST /v1/events` have exactly the shape of `docs/experiments.md`, and an
  endpoint that fails or never answers doesn't hold up a drink. The endpoint is
  answered by the spec, so no server sees the events.
- **Home session feed** (`session-feed.spec.ts`): with the `SESSION_FEED`
  override on (injected into the app-open response), Home lists the user's
  sessions below the calendar, asks the server for a page of older ones
  (`GET /v1/users/:uid/sessions?limit=20`), leads with a freshly started live
  session badged live, and opens it from its card. Absent with the flag off.
- **Nearby friends** (`nearby-friends.spec.ts`): turning it on in Privacy, the one
  request that carries a map square and nothing else, a friend turning up in the
  banner, on Home and on their own screen, inviting them, and turning it off from
  Home. The browser's position, the running session, the friends and every answer
  of `/v1/nearby` are made up in the page (`fixtures/nearby.ts`).
- **Notifications** (`notifications.spec.ts`): the bell's number, the list behind
  it, accepting a request there, the way back from a session it opened, and both
  on a server without the routes. Each case sets the `NOTIFICATION_BELL` flag and
  makes up its data in the browser.
- **Friend suggestions** (`friend-suggestions.spec.ts`): the row "People you may
  know" after the second session of the feed, moving it with a wheel, a finger
  and its arrows, sending a request from it, dismissing somebody, hiding it for
  30 days, and no trace of it on a server without the routes. Each case sets the
  `FRIEND_SUGGESTIONS` flag, makes up its people and sessions in the browser and
  answers every write there. A write it has no answer for is stopped and fails
  the case.
- **Kiroku Plus** (`plus.spec.ts`): the plan's page and its purchase in the lab's
  pretend store, a palette tried on and kept, our own ads (when each comes, how it
  closes, when it stays away), the limit on crews, and a member's view. The last
  group matters most: it logs a session with every ad due and compares it with the
  same steps without the plan, so an ad, a sheet or a wait on the way to a drink
  fails it. The server, the plan and the clock are faked (`fixtures/plus.ts`), so
  nothing is written to the shared account.
- **Joined sessions** (`joined-sessions.spec.ts`): two people in a browser each,
  from a code to a round, "Not mine", the undo and one entry for both on Home;
  leaving, a private part, an invite after the evening, and no request about any
  of it with the `JOINED_SESSIONS` flag off. Both browsers sign in with the one
  account, and a server played in the test (`fixtures/joinedWorld.ts`) takes
  them for two people, so nothing reaches the backend.
- **Two tabs** (`two-tabs.spec.ts`): the app open twice in one browser, which
  share one queue of unsent writes. A drink logged in a tab the other hasn't heard
  from yet, drinks logged in both at once, and what two closed tabs left unsent
  all reach the server, in order. It runs on the server of the joined sessions'
  specs, with one person in it (`joined.openTab` opens the second tab).
- **Morning recap** (`morning-recap.spec.ts`): the day after a night whose
  session was left running, the recap opens by itself, two missing drinks go in,
  and the session ends at the last of them, with a bar on Home that says so. An
  end set on another device stands, nothing is ended without a connection, the
  cross keeps the drinks and the session, a drink logged later in the same
  session closes the recap, and it stays away when it's late, unwanted or not
  due. It runs on the server of the joined sessions' specs, with one person in
  it and a clock of its own (`startsAt`): the night is a Friday in 2030, and the
  spec moves the time for the server and the browser at once. What was saved is
  read from that server. Only the sign-in is real, and its account has to have a
  verified email: the notice about it keeps the recap away.
- **Windowed app open** (`session-window.spec.ts`): the bootstrap
  `GET /v1/app/open` carries a `sessionsFrom` floor at the start of the month
  three months back, so app open no longer ships the whole session history. A
  read of the rest follows it (`GET /v1/users/:uid/sessions?from=0`) on the
  first launch, and the next cold start keeps that history and reads nothing
  behind app open.
- **Desktop phone frame** (`desktop-frame.spec.ts`): the wide-window centered
  phone-frame layout (#1219 / #1224).
- **Lazy CanvasKit** (`canvaskit-lazy.spec.ts`): the ~6.8 MB Skia WASM stays off
  the boot path: it is never requested on the sign-in screen or on Home, and is
  fetched exactly once, on the first open of the Statistics tab, with no refetch
  when the tab is revisited.
- **Reconnect catch-up** (`reconnect.spec.ts`): after missing a change (offline,
  or with the realtime connection cut, also before its first subscription), the
  app sends `GET /v1/app/open?updateIDFrom=<last applied update>`, gets back only
  the missed updates, and shows the change without a reload. Also covers cold start
  (full OpenApp, no catch-up), the up-to-date case (config only), and a burst of
  triggers collapsing into one request. Needs a kiroku-api with incremental
  reconnect (kiroku-api#146) on the backend the build points at; an older API
  answers with the full payload and the incremental assertions fail.
- **Idempotency keys** (`idempotency.spec.ts`): session writes carry an
  `Idempotency-Key` header (reads don't), and a save whose answer is lost on the
  way back is retried with the same key, answered from the server's record
  (`Idempotent-Replayed: true`) and applied once: on a plain retry, after a
  restart, and when the retry races its still-running original. An API-level
  spec covers the 429 a repeat gets while the original still runs and the 422
  for a key reused on another route (#1663). Needs a kiroku-api with
  kiroku-api #145; against an older one the specs skip.
- **Session ops** (`session-ops.spec.ts`): the Sessions v2 op groundwork
  (#1663): the server-time offset from `X-Server-Time` (including a shifted
  browser clock), the `/v1/sessions/ops` round trip keyed by the op id, replay
  of a lost answer, a rejected op leaving the queue, op coalescing, and a whole
  session written through ops. The spec drives them
  through dev-only page hooks (`window.kirokuE2E`, installed by `src/libs/E2EHooks` when
  `__DEV__`) and sets the session flags itself, for the page load only. It skips on
  builds without the hooks and on a kiroku-api without the ops endpoint.

> **`@dev-build` tag.** Tests that need the dev-only `window.kirokuE2E` hooks
> (`session-ops`, `session-capture`, `sessions-v2-schema` and most of
> `onboarding`) are tagged `@dev-build`. A production-grade build, such as
> app-dev.kiroku.cz (staging), has no hooks, so they would boot the app and then
> skip. When you point the suite at one, pass `--grep-invert @dev-build` to leave
> them out, as the web canary does. Local dev servers and PR preview channels are
> dev builds and run everything. The in-test `test.skip` stays as the fallback
> for unfiltered runs.

> **Builds without onboarding.** The preview channels are built with
> `SKIP_ONBOARDING=true`, and there a new account never sees the onboarding
> modal. The specs that walk through it ask the build
> (`isOnboardingSkipped` in `fixtures/e2eHooks.ts`) and skip, so run them
> against a local build. On one of those a modal that doesn't come up is a
> failure.

> **Dev flag overrides.** Every run against the dev backend picks up whatever
> `config/feature_flags` holds in the dev RTDB, on top of the build's defaults.
> Specs that go through the UI accept both session write paths
> (`/v1/sessions/update`, or `/v1/sessions/ops` with `SESSION_OPS` on). A spec
> that depends on one of them has to pin it: the queue and idempotency specs
> read `/v1/sessions/update` bodies, so they open Home with
> `openHomeOnLegacySessionWrites` (`fixtures/featureFlags.ts`), and the session
> ops and schema specs clear the overrides for their page.

Several flows rely on `testID`s added to app components (the drink steppers, the
session unit headline, the summary edit button, and calendar day cells), which
surface as `data-testid` on web and double as Maestro `id:` matchers for the
Android emulator tests (see [`../native/README.md`](../native/README.md)).

> **Simulated offline.** `context.setOffline(true)` does reach the app's
> `NETWORK` state on the web dev build: `isOffline` flips within about 6s (the
> API reachability probe fails), and back within about 10s of going online
> (`reconnect.spec.ts` relies on both). `offline.spec.ts` still asserts
> navigability rather than the `OfflineIndicator` banner itself. Note that
> simulated offline does **not** close an already-open WebSocket, so Pusher
> keeps delivering live updates "offline"; `fixtures/reconnect.ts` has a
> `PusherLink` switch for tests that need the app to actually miss updates.

- **Run locally:** copy `.env.e2e.example` to `.env.e2e`, fill in the local
  lane's account (see "Test accounts" below), then `npm run test:e2e:web` from
  the repo root. With no
  `PLAYWRIGHT_BASE_URL` set it auto-starts `npm run web` (http://localhost:8082);
  `npm run test:e2e:web:ui` opens the Playwright UI runner.
- **Point at a deployed build:** set `PLAYWRIGHT_BASE_URL` to a PR preview-channel
  URL (or a live site) and the suite runs against that instead of a local server.
  This is the same knob CI uses.
- **CI:** the `playwright` job in `.github/workflows/deployWeb.yml` runs this
  against the PR preview channel when a PR is labeled `Ready To Build - Web`,
  and `.github/workflows/webCanary.yml` runs it against app-dev.kiroku.cz after
  each staging deploy and nightly. The run's artifact holds the screenshots and
  videos of failed attempts only; the errors are in the job log.

Notes: the smoke flow (`tests/smoke.spec.ts`) runs at a mobile viewport
(393x852) -- the app's primary surface and the verified-clean layout from the
#934 / #1188 QA pass. The wide desktop layout is covered by
`tests/desktop-frame.spec.ts`, which drives the app at 1440x900 and asserts the
post-#1224 phone frame (#1219): above the 800px breakpoint the app renders its
mobile layout centered in a ~480px column rather than leaving an empty central
pane. The sign-in session is cached once per worker (`.auth/user.json`) so
navigation tests skip the login flow.

## Test accounts

Each place the suite runs from signs into a dev-backend account of its own, so
runs don't queue behind each other or trip over each other's sessions:

| Lane                 | Runs from                                                       | Account (repo secrets)                                              | Queue (concurrency group)  |
| -------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------- | -------------------------- |
| Canary               | `webCanary.yml`: after each staging deploy, nightly, on demand  | `E2E_CANARY_EMAIL`, `E2E_CANARY_PASSWORD`                           | `web-smoke-canary`         |
| Preview slots 0 to 2 | the `playwright` job of `deployWeb.yml`; slot = PR number mod 3 | `E2E_PREVIEW_<slot>_EMAIL`, `E2E_PREVIEW_<slot>_PASSWORD`           | `web-smoke-preview-<slot>` |
| Local                | your machine, through `e2e/web/.env.e2e`                        | `E2E_TEST_EMAIL`, `E2E_TEST_PASSWORD` (the original shared account) | none                       |

The Android emulator tests ([`../native`](../native/README.md)) sign into the three
preview accounts too, one per device, and wait in the same queues.

Inside a lane, runs still go one at a time (`queue: max`, nothing cancelled),
and a run uses one worker, because every worker would sign into the same
account. CI doesn't use the local account, so a local run no longer collides
with it; two local runs at the same time still do. To run on another lane's
account, delete `.auth/user.json` first: the fixture reuses the cached sign-in
whatever the account.

The canary and preview accounts hold what the suite needs and nothing more: a
verified email, the current terms accepted, onboarding complete, the feed intro
and the location prompt marked seen, English locale, and three ended sessions
from 2025. Those sit below the app-open window, so `session-window.spec.ts` sees
a history read. There are no friends, no avatar and nothing in the current month
(`reconnect.spec.ts` needs a free day there); the specs that need friends or
photos fake them at the network layer. A spec that comes to need other data on
the account should create and remove it itself (a session: with
`fixtures/sessionCleanup`, which deletes it through the API). If it can't, the
accounts have to be seeded again (the seeding script is kept with their passwords, outside
the repo).

The Actions logs are public, and when a request that Playwright sends itself gets
no answer, its error prints the request's headers, the account's token included.
So a route handler that asks the server uses `fixtures/fetchAnswer`, not
`route.fetch()`, and a spec that calls the API with the token goes through
`sendAuthorized` (`fixtures/idempotency`).

## Fast iteration (local build)

No production build or preview deploy per change. Serve the app on :8082 one of
two ways:

- **Static build** (`npm run web:static`), for agent sessions and any machine
  short of memory. It builds into `dist/` once, then a static server holds the
  result in about 40 MB; the dev server holds about 1 GB for as long as it runs.
  Needs Bun, which runs the build in less memory than Node. The first build in a
  checkout takes under a minute, later ones a few seconds (cache in
  `.webpack-cache/`). No hot reload, and no source maps: a stack trace points
  into the bundle, where module comments name the source file.
- **Dev server** (`npm run web`), for hot reload. The Playwright config starts
  it by itself if nothing is on :8082.

Then:

1. Start one of the two and leave it running.
2. Run tests against it: `npm run test:e2e:web` (full suite a few minutes the
   first time, including the one-time sign-in). The session is cached in
   `.auth/user.json`, so subsequent runs skip login -- a targeted run such as
   `npx playwright test --config=e2e/web/playwright.config.ts -g "Statistics"`
   completes in seconds.
3. Iterate: edit `src/`, run `npm run web:static:build` (with the dev server,
   wait for the webpack recompile line instead), re-run the targeted test.

Working from a git worktree: the dev server and this config read
`node_modules`, `.env.development` and `e2e/web/.env.e2e`. A worktree that
Claude Code creates has all three: it copies the env files listed in
`.worktreeinclude` and links `node_modules` to the main checkout's install
(`worktree.symlinkDirectories` in `.claude/settings.json`). In a worktree made
with plain `git worktree add`, copy the two files and make the link yourself.

The link is one install shared by every worktree, so never run `npm install`
through it, and Metro can't resolve modules through it. A branch that changes
dependencies or needs Metro gets its own copy first:
`rm node_modules && cp -c -R <main checkout>/node_modules node_modules`
(a copy-on-write clone on macOS: about half a minute and 0.5 GB).

Install the Playwright browsers once from the main checkout
(`npx playwright install chromium`), not from a worktree. Playwright registers
installs by path and prunes browser builds no registered install needs, so one
made from a worktree is forgotten when the worktree is removed. If every test
fails with `Executable doesn't exist at .../ms-playwright/...`, rerun it.

To reproduce a CI failure locally, point the suite at the preview channel
itself: `PLAYWRIGHT_BASE_URL=https://kiroku-app-dev--pr-<n>-<hash>.web.app npm
run test:e2e:web`. Failures land in `e2e/web/test-results/` with a screenshot,
video, and error context. Add `-- --trace on` for a trace of every test.

Environment caveat: `npm run web` authenticates against the **dev** Firebase
project (`.env.development`), while CI preview channels are built from the
staging env secret. A test account must exist in whichever backend the build
under test points at. Dev-only console noise (e.g. React dev-mode deprecation
warnings) is filtered via `BENIGN_CONSOLE_PATTERNS` in
`fixtures/consoleErrors.ts`.
