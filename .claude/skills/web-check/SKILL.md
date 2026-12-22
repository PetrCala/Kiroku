---
name: web-check
description: Verify a Kiroku change in the running web build with the Playwright suite in e2e/web. Covers who owns the dev server on port 8082, starting one from a worktree without running the machine out of memory, picking and running the right specs, and what to rule out before blaming app code for a failure. Use before saying a UI, navigation or session change works, when asked to run, start or screenshot the app, and when a web spec or the staging web smoke fails.
---

# Check a change in the web build

The web build (react-native-web, `npm run web:static`) plus the Playwright suite in `e2e/web` is the fastest way to see a change working in the real app. On a machine with little memory it's the only local one: don't boot a simulator for this.

[`e2e/web/README.md`](../../../e2e/web/README.md) says what each spec covers and how the suite is built. This skill is about what goes wrong around a run.

Below, `<checkout>` is the absolute path of the checkout that holds your change, usually a worktree under `.claude/worktrees/`.

## What web can't show

Native modules, permission prompts, push, the lock-screen Live Activity and anything in a `.ios`, `.android` or `.native` file. Send those to a CI build (`Ready To Build` labels), or report them as not verified on native.

## 1. Find out who serves port 8082

```bash
PID=$(lsof -nP -tiTCP:8082 -sTCP:LISTEN); [ -n "$PID" ] && lsof -a -p "$PID" -d cwd -Fn | grep '^n'
```

The line it prints is the folder the server runs from (after a leading `n`).

- **No output.** The port is free.
- **Your checkout.** The server is yours. Reuse it.
- **Another checkout.** Another session's server, and `npm run test:e2e:web` reuses whatever answers on 8082 (`reuseExistingServer` in `e2e/web/playwright.config.ts`), so it would test their branch and pass or fail for their reasons. Never stop a server you didn't start.

## 2. Pick a route

A static build peaks just under 1 GB for the seconds it runs, then its server holds about 40 MB. A webpack dev server (`npm run web`) holds 1 to 1.5 GB for as long as it runs, so start one only when you need hot reload. Check the machine first:

```bash
sysctl -n kern.memorystatus_vm_pressure_level
```

`1` is normal, `2` is warn, `4` is critical.

| Situation                                                 | Route                                                        |
| --------------------------------------------------------- | ------------------------------------------------------------ |
| The server on 8082 is yours                               | A, reusing it                                                |
| The port is free and the level is `1` or `2`              | A: local static build                                        |
| Another checkout's server is up and the level is `1`, `2` | A on another port (`PORT=8083`). Stop yours once you're done |
| The level is `4`                                          | B: preview channel, no local webpack                         |
| The change is already merged                              | C: the staging site                                          |

## Route A: local static build

**What the checkout needs.** Bun, and three things git doesn't track, which the build and the Playwright config read: `node_modules`, `.env.development` and `e2e/web/.env.e2e` (the test account). The worktree note in `e2e/web/README.md` says how this repo shares them from the main checkout. A missing `node_modules` shows as a command or module not found.

**Start it** in the background, from the checkout:

```bash
(cd <checkout> && npm run web:static)
```

It builds into `<checkout>/dist`, then serves that on 8082 and stays up. The first build takes under a minute. If the port is taken it fails: `PORT=8083 npm run web:static`. Wait for the `Serving dist/` line, then run step 1 again on that port to confirm the listener's folder is `<checkout>`.

**Run the specs that cover the change**, not the whole suite:

```bash
(cd <checkout> && PLAYWRIGHT_BASE_URL=http://localhost:<port> npx playwright test --config=e2e/web/playwright.config.ts --project=chromium e2e/web/tests/<name>.spec.ts -g "<test title>")
```

- **Always set `PLAYWRIGHT_BASE_URL`**, even for 8082. With it set, the config neither starts a server nor adopts a stranger's.
- After editing `src/`, run `(cd <checkout> && npm run web:static:build)` and let it finish before rerunning. It takes a few seconds and the running server picks up the new files. If it fails, fix that first: `dist/` then holds a broken build. With the dev server, wait for the next `compiled` line instead.
- The first run in a checkout signs in and caches the session in `e2e/web/.auth/user.json`. Later runs skip the login.
- To look at a screen yourself, open `http://localhost:<port>` in the browser tools. The suite's viewport is 393x852, and `/simulator.html` is the device frame.

**`Executable doesn't exist at .../ms-playwright/...`** means Playwright's pinned Chromium build isn't downloaded. Don't run `playwright install` on a machine that blocks big downloads. Use the installed Chrome through a throwaway config kept outside the repo (a scratch folder), and pass it as `--config`:

```ts
import base from '<checkout>/e2e/web/playwright.config';

export default {
  ...base,
  testDir: '<checkout>/e2e/web/tests',
  // Video needs Playwright's ffmpeg build, which is missing too.
  use: {...base.use, video: 'off' as const},
  projects: (base.projects ?? []).map(project => ({
    ...project,
    use: {...project.use, channel: 'chrome'},
  })),
};
```

**Stop the server when the check is done** if you started it: `kill <pid>`, with the pid from step 1.

## Route B: preview channel

```bash
gh pr edit <number> -R PetrCala/Kiroku --add-label "Ready To Build - Web"
```

`deployWeb.yml` builds the PR, deploys it to a Firebase Hosting preview channel on the dev backend, comments the URL on the PR and runs the whole suite against it in CI. Allow about 30 minutes. The label only counts when the maintainer's account adds it. After new commits, remove the label and add it again.

To run a spec yourself against the preview, use the Route A command with `PLAYWRIGHT_BASE_URL=<preview URL>`. That costs a browser and no webpack. A preview is a production-mode bundle, so specs that drive the app through the dev-only `window.kirokuE2E` hooks skip there.

## Route C: the staging site

A push to `staging` deploys https://app-dev.kiroku.cz, and the `Web canary` workflow (`webCanary.yml`) runs the suite against it afterwards, as well as nightly. A red run there doesn't block the deploy. Read it with `gh run list -R PetrCala/Kiroku --workflow webCanary.yml` and `gh run view <id> -R PetrCala/Kiroku --log-failed`.

## One account per lane

Each place the suite runs from signs into a dev account of its own: the canary, three PR preview slots, and local runs (`e2e/web/README.md`, "Test accounts"). Every worker of a run would share that run's account, which is why the config pins `workers: 1`. The session specs (`session-*`, `sessions-v2-schema`, `live-session-card`, `queue-drop`, `idempotency`) create and delete sessions on it, so two runs on one account can break each other, and the failures look like app bugs. Seen once, back when CI and local runs shared one account: `live-session-card` found no live card after a reload while the staging smoke was running, and passed 17 times in a row once it had ended.

CI doesn't sign into the local account, so a local run doesn't wait for the canary or a preview smoke. Two things still share it: another local session running the suite, and a preview smoke dispatched from a branch whose `deployWeb.yml` predates the lanes. Before running a session spec, check that no other local session is running the suite. Tests that stay signed out (the sign-in screen checks) are safe at any time.

## Flags come from the dev database

Every build that talks to the dev backend (local dev server, preview channel, staging site) applies `config/feature_flags` from the dev Realtime Database on top of the build's defaults. The flags live outside git, so a spec can go red with no matching commit.

```bash
firebase database:get /config/feature_flags --project dev-alcohol-tracker-db
```

Compare what's there with what the spec assumes. Don't write a flag to make a spec pass: a spec that depends on one pins it for its own page load through `e2e/web/fixtures/featureFlags.ts`.

## Before blaming app code for a failure

Rule these out in order:

1. **Wrong server.** Step 1: is the listener's folder your checkout, and did webpack recompile after your last edit?
2. **Another runner on the account.** The `gh run list` check above.
3. **Flags.** The dev database holds something the spec doesn't expect.
4. **API version.** Specs for newer endpoints skip or fail against an older kiroku-api on dev. The README names the API change each one needs.

Then read `e2e/web/test-results/<test>/error-context.md` and the screenshot next to it.

## Report

Say which route you used, which specs ran and against which server (checkout and port, or the preview URL), which browser, and what the web build couldn't show.
