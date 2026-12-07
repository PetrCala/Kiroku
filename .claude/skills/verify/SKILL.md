---
name: verify
description: Check a change in the running Kiroku app before calling it done. The default is web, through Playwright against the `npm run web` dev server. Native, through `npm run test:e2e:native` (Maestro on the iOS simulator with a CI-built app), is only for what web can't show and only on a Mac with 16 GB of memory or more. Use when asked to verify, test end to end, smoke test or confirm a UI or flow change works.
---

# Verify a change in the running app

Unit tests and the type checker don't show whether a screen works. Run the web
check, add the native one only where the table says so and the machine can take
it, and report what ran and what it showed. If you couldn't run something, say
so.

## Which one

Web is the default for every change. It's faster, needs no simulator, and it's
the only E2E check a machine with 8 GB of memory can run.

| The change touches                                                                 | Run                                |
| ---------------------------------------------------------------------------------- | ---------------------------------- |
| Shared JS: screens, components, Onyx actions, API calls, copy                      | Web                                |
| Boot and splash, the auth gate, native navigation or tabs, native modals, keyboard | Web, then native if the Mac allows |
| A `.native.tsx` / `.ios.tsx` file, permissions, anything behind `Platform.OS`      | Native, if the Mac allows          |
| Native code or pods (`ios/`, `patches/`, native dependencies)                      | Native, after a CI build           |

"If the Mac allows" means 16 GB of memory or more; the native script refuses
below that. On a smaller machine don't run it, don't override the refusal and
don't ask for a simulator boot. Run web, and report the native-only part as not
verified.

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
- **Under 16 GB of memory** the script exits with code 4. Treat that as the
  answer: an attempt on an 8 GB Mac drove swap to 7 GB before Metro's first
  bundle was built, and had to be stopped. Use web and say what stayed
  unverified.
- **The flows haven't passed on a simulator yet.** The first run on a machine
  that can take it will probably need selector fixes. Use `--hold` for those.

## Reporting

Say which check ran, against which checkout and build, and the result. For a
failure, give the failing step and the screenshot path. A change that only one
surface can show is not verified by a pass on the other.
