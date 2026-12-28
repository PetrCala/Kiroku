# Kiroku

An alcohol tracker for iOS, Android and web: React Native, TypeScript, Onyx, React Navigation. The backend is in `kiroku-api` (it also holds the database rules), admin tools are in `kiroku-cli`.

## Path-Scoped Rules

Guidance tied to specific files lives in [`.claude/rules/`](.claude/rules/). Each rule loads only when a matching file is read or edited. If a task concerns one of these topics before a matching file has been opened, read the rule file first.

- [`app-architecture.md`](.claude/rules/app-architecture.md) (`src/**`): offline-first, push, auth, which API a build talks to
- [`ci-workflows.md`](.claude/rules/ci-workflows.md) (`.github/**`, `package.json`, lockfiles): the workflow list and the Bun/npm install split
- [`ios-signing.md`](.claude/rules/ios-signing.md) (signing assets and script, deploy workflows): renewing the certificate and profiles
- [`localization.md`](.claude/rules/localization.md) (`src/languages/**`, store copy): translation flow, copy voice, no em-dashes in UI strings
- [`navigation.md`](.claude/rules/navigation.md) (navigation files): navigator glossary
- [`onyx-keys.md`](.claude/rules/onyx-keys.md) (`src/ONYXKEYS.ts`, Onyx types): what a new key needs
- [`react-native.md`](.claude/rules/react-native.md) (app and native code): when to use the `react-native-best-practices` skill
- [`store-screenshots.md`](.claude/rules/store-screenshots.md) (screenshot scripts, fastlane assets): the capture, ingest, frame, upload pipeline

## Code

- **Lint**: `bun lint` through `./scripts/lint.sh <files>`, rules in `eslint.config.mjs`. Don't run the full `bun run lint` locally; it needs about 1 GB. Old violations are counted per file in `eslint-suppressions.json`. When you fix one, lint fails until you run `./scripts/lint.sh <files> --prune-suppressions` and commit the file. Never add entries for new code.
- **Format**: a hook runs `bun fmt` on every file the Edit and Write tools touch. After changing files by script or shell, run `bun fmt <files>` (with no path it formats the whole repo). Don't run `npx prettier`: it formats some files differently. CI doesn't check formatting.
- **Conventions**: [`contributingGuides/STYLE.md`](contributingGuides/STYLE.md). Before adding a style, read [`contributingGuides/STYLING.md`](contributingGuides/STYLING.md): lint rejects inline style objects, local style sheets, raw colours and raw font sizes.
- **Dependencies**: update both lockfiles together. Run `npm install`, then `bun install`.

## Checks at the End of a Turn

A Stop hook (`.claude/scripts/stop-checks.sh`) checks the JS/TS files the branch has changed: lint, types (`bun check`) and the React Compiler check (see [`contributingGuides/REACT_COMPILER.md`](contributingGuides/REACT_COMPILER.md)). Failures come back once per turn, then show as a warning to the user.

- A worktree with no `node_modules` is skipped with a warning.
- Turn it off with `SKIP_STOP_CHECKS=1`, for example in the `env` block of `.claude/settings.local.json`.
- CI is still the merge gate: it lints the whole repo and runs `bun run typecheck`.

## Testing

- **Unit tests**: `bun test` with React Native Testing Library, written against Jest's API (`jest.mock` and friends). One file: `bun test <file>`. Several files or the whole suite: `bun run test`, because plain `bun test` lets files leak into each other and fail falsely.
- **Web E2E (Playwright)**: smoke suite in `e2e/web`. Iterate against a local build, not the ~30-min `deployWeb.yml` CI loop: `npm run web:static`, then `npm run web:static:build` after each edit. The `npm run web` dev server holds about 1 GB for as long as it runs. See [`e2e/web/README.md`](e2e/web/README.md).

## Delivering Changes

When asked to make a code change, deliver it as an open PR, not staged work: branch (never `master`), commit, push, `gh pr create` against `master`, report the link. Skip for read-only sessions or when told to hold. Never push `master` directly.
