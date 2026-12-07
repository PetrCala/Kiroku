---
name: verify
description: Check a change in the running Kiroku app before calling it done. Web through Playwright against the `npm run web` dev server, native through `npm run test:e2e:native` (Maestro on the iOS simulator with a CI-built app). Use when asked to verify, test end to end, smoke test or confirm a UI or flow change works, on web or on the native app.
---

# Verify a change in the running app

Unit tests and the type checker don't show whether a screen works. Pick the
surface the change lives on, run the matching check, and report what ran and
what it showed. If you couldn't run it, say so.

## Which one

| The change touches                                                                 | Run                      |
| ---------------------------------------------------------------------------------- | ------------------------ |
| Shared JS: screens, components, Onyx actions, API calls, copy                      | Web                      |
| Boot and splash, the auth gate, native navigation or tabs, native modals, keyboard | Native                   |
| A `.native.tsx` / `.ios.tsx` file, permissions, anything behind `Platform.OS`      | Native                   |
| Native code or pods (`ios/`, `patches/`, native dependencies)                      | Native, after a CI build |

Web is the default: it's faster and needs no simulator. Run native when the
change can't show up on web, or when asked to.

## Web

```bash
npm run test:e2e:web
```

Playwright against `npm run web` on http://localhost:8082, signed in as the dev
test account from `e2e/web/.env.e2e`. Run one spec with
`npx playwright test --config=e2e/web/playwright.config.ts -g "<name>"`. Details:
[`e2e/web/README.md`](../../../e2e/web/README.md).

Port 8082 is shared by every session on the machine, and it fails quietly:

- Playwright reuses whatever answers on 8082. If another checkout's dev server
  is there, the suite passes or fails against **that** checkout's code.
- `npm run web` doesn't fail when 8082 is taken. Webpack moves to 8083 without
  saying much, and the tests still go to 8082.

So before a web run, look at who owns the port (`lsof -nP -iTCP:8082 -sTCP:LISTEN`,
then the process's working directory). If it isn't this checkout, don't kill
another session's server: start yours, read the port it reports, and run with
`PLAYWRIGHT_BASE_URL=http://localhost:<port> npm run test:e2e:web`. Stop your
dev server when you're done; it holds over 1 GB.

If every test fails with `Executable doesn't exist at .../ms-playwright/...`,
the Chromium build this Playwright version wants isn't installed. That download
is the user's to run, from the main checkout: `npx playwright install chromium`.
Ask; don't install it from a worktree.

## Native

```bash
npm run test:e2e:native
```

It downloads the simulator app CI built for this checkout's native fingerprint,
boots the `Kiroku E2E` simulator, serves this checkout's JS from Metro on port
8088, runs the Maestro flows in `e2e/native` and shuts the simulator down.
Non-zero exit means a flow failed; screenshots and logs are in
`e2e/native/.artifacts/<timestamp>/`. Details:
[`e2e/native/README.md`](../../../e2e/native/README.md).

- **Never build the app locally for this.** Exit code 3 means no app exists for
  the fingerprint, which happens when the branch changed native inputs. The
  script prints the `gh workflow run iosSimulatorBuild.yml --ref <branch>`
  command; push, run it, and come back when the build is done. JS-only branches
  reuse the existing app.
- **One simulator for the machine.** The script takes a lock, waits its turn
  behind other sessions, and releases everything at exit. Don't boot another
  simulator, don't start your own Metro on 8088, and don't remove the lock
  unless its owner is gone (the script takes over stale locks itself).
- **Iterating on a flow:** `npm run test:e2e:native -- --hold` once, then
  `scripts/e2e-native-held.sh run flows/<name>.yaml` as often as needed, then
  `scripts/e2e-native-held.sh release`. Release as soon as you're done. A held
  simulator keeps about 2 GB.
- **Where local native builds or simulator boots are restricted** (a low-memory
  machine, a guard on the session), the boot is the user's call. Get everything
  else ready first, ask once, do all the runs you need in that window and shut
  the simulator down. Don't work around the restriction.

## Reporting

Say which check ran, against which checkout and build, and the result. For a
failure, give the failing step and the screenshot path. A change that only one
surface can show is not verified by a pass on the other.
