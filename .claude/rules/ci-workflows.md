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

- `deploy.yml`: Production deployment
- `preDeploy.yml`: Staging deployment
- `testBuild.yml`: PR test builds
- `test.yml`: Unit tests
- `typecheck.yml`: TypeScript validation
- `lint.yml`: Code quality checks
- `mailCanary.yml`: Daily end-to-end check that Firebase Auth mail (password reset, by proxy for all transactional mail) still reaches a real inbox; see [`contributingGuides/MAIL_CANARY.md`](../../contributingGuides/MAIL_CANARY.md)
- `claude-review.yml`: Automated PR review, **intentionally disabled** (manual `workflow_dispatch` only; do not switch to `pull_request`)
- `translation-review.yml`: AI review of translation quality, manual `workflow_dispatch` only (the always-on translation gate is the `TranslationContext` unit test)

CI dependency installs are split by workflow: all JS-only workflows (`lint.yml`, `typecheck.yml`, `react-compiler-compliance.yml`, `test.yml`, `webBuild.yml`, `deployWeb.yml`, `eslint-suppressions.yml`) install `node_modules` with Bun (`.github/actions/composite/setupBun`, keyed on `bun.lock` and the Bun version); the native-build workflows (`testBuild.yml`, `platformDeploy.yml`, `screenshots.yml`, plus the two cache-warming jobs in `preDeploy.yml`) still use npm (`setupNode`, keyed on `package-lock.json`) because dependency postinstall scripts (e.g. `@shopify/react-native-skia`) and the iOS Pods cache key depend on the npm install. Node remains the runtime for the app's build and the scripts; Bun installs, `typecheck.yml` gates on its type checker (`bun check`), `lint.yml` on its linter (`bun lint`) and `test.yml` on its test runner (`bun test`). When dependencies change, both lockfiles must be updated together: run `npm install` and then `bun install` so `package-lock.json` and `bun.lock` stay in sync. Renovate (`.github/renovate.json`) updates only `package-lock.json`, so on its npm PRs run `bun install` on the branch and push.
