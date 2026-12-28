---
paths:
  - '.github/**'
  - 'package.json'
  - 'package-lock.json'
  - 'bun.lock'
---

# CI/CD Workflows

Actions are pinned to a full commit SHA with the version in a trailing comment (`uses: owner/action@<sha> # v1.2.3`), and every workflow declares `permissions:`. Do the same for anything new.

Key GitHub Actions workflows:

- `preDeploy.yml`: runs on every merge to `master` and updates `staging`
- `deploy.yml`: runs on pushes to `staging` and `production` and releases from them ([DEPLOYING](../../contributingGuides/philosophies/DEPLOYING.md))
- `testBuild.yml`: PR test builds
- `warmAndroidCache.yml`, `seedIosCompileCache.yml`: fill the compile caches that Android and iOS builds restore
- `test.yml`: Unit tests
- `typecheck.yml`: TypeScript validation
- `lint.yml`: Code quality checks
- `unusedStyles.yml`: Fails on keys of `src/styles/index.ts` that the app doesn't read (`scripts/findUnusedStyles.ts`, installed and run with Bun). Runs only on pull requests that touch `src/**`, the script or what it runs on, so it can't be made a required check
- `androidEmulatorTests.yml`: Drives a finished Android test build on emulators, started by hand; see [`e2e/native/README.md`](../../e2e/native/README.md)
- `mailCanary.yml`: Daily end-to-end check that Firebase Auth mail (password reset, by proxy for all transactional mail) still reaches a real inbox; see [`contributingGuides/MAIL_CANARY.md`](../../contributingGuides/MAIL_CANARY.md)
- `translation-review.yml`: AI review of translation quality, manual `workflow_dispatch` only because each run costs API credits, so do not switch it to `pull_request` (the always-on translation gate is the `TranslationContext` unit test)

CI dependency installs are split by workflow:

- JS-only workflows (`lint.yml`, `typecheck.yml`, `test.yml`, `webBuild.yml`, `deployWeb.yml`, `webCanary.yml`, `eslint-suppressions.yml`, `unusedStyles.yml`) install with Bun through `.github/actions/composite/setupBun`. It installs from scratch into a RAM disk, which is faster than any cache of `node_modules`, so don't add one. Pass `node: 'false'` where only Bun runs.
- Native-build workflows (`testBuild.yml`, `platformDeploy.yml`, `screenshots.yml`) still use npm (`setupNode`, a cache keyed on `package-lock.json`), because dependency postinstall scripts (e.g. `@shopify/react-native-skia`) and the iOS Pods cache key depend on the npm install. Two jobs in `preDeploy.yml` fill their caches from `master`, the only branch whose caches a pull request can read. The Linux one looks first (`lookUpNativeCaches`), and the macOS one starts only if something is missing. A cache key exists in both places: change them together.
- iOS builds compile C, C++ and Objective-C through ccache (`iosCompileCache`). `seedIosCompileCache.yml` fills it from `master` for test builds. The staging deploy keeps its own, because the production scheme compiles with other paths.
- Commit what `pod install` writes to `ios/Podfile.lock` and the Xcode project. While `Podfile.lock` and the cached pods differ, every iOS build installs the pods again. A Pods cache hit skips `pod install`, so anything new it reads belongs in `.github/scripts/podsCacheInputs.sh`, which the key is made from.
- Android builds also restore compiled C++ (ccache) and Gradle's outputs through `.github/actions/composite/setupAndroidBuildCache`, and never save them. `warmAndroidCache.yml` builds and saves both on `master`; `preDeploy.yml` starts it when a cache is missing: after a dependency, a patch or a Gradle file changed, or when GitHub dropped one. Pull requests from forks can read those caches, so that build gets no secrets.
- ccache can't notice a header that wasn't there before, so the compile caches of both platforms are restored on an exact key only. Don't add `restore-keys` to them.
- If Android builds stop with "Failed to load cache entry", the saved cache is damaged. Delete the `Linux-android-*` caches (`gh cache delete`) and run `warmAndroidCache.yml`.

Node remains the runtime for the app's build and the scripts; Bun installs, `typecheck.yml` gates on its type checker (`bun check`), `lint.yml` on its linter (`bun lint`) and `test.yml` on its test runner (`bun test`). When dependencies change, both lockfiles must be updated together: run `npm install` and then `bun install` so `package-lock.json` and `bun.lock` stay in sync.

The ruleset on `master` requires `ESLint check`, `typecheck`, `test (job 1)` to `test (job 3)` and `React Compiler Compliance` by name. A required check that never reports blocks every merge, so:

- Don't give those workflows `paths` filters. They run `.github/scripts/hasCodeChanges.sh` first and skip their own steps when a pull request changes only docs.
- Don't skip the test job as a whole: a skipped matrix job reports under its unexpanded name.
- `React Compiler Compliance` runs inside the `typecheck` job. The job with the required name is skipped, which counts as passed, unless the check failed.

`webBuild.yml` builds with `config/webpack/webpack.check.ts`, on a webpack cache that its runs on `master` save. What ships is always a full build without a cache (`deployWeb.yml`).
