# Kiroku

## Repository Overview

### Technology Stack

- **Framework**: React Native
- **Language**: TypeScript
- **State Management**: React Native Onyx
- **Navigation**: React Navigation
- **Platforms**: iOS, Android, Web

## Path-Scoped Rules

Guidance tied to specific files lives in [`.claude/rules/`](.claude/rules/). Each rule loads only when a matching file is read or edited. If a task concerns one of these topics before a matching file has been opened, read the rule file first.

- [`app-architecture.md`](.claude/rules/app-architecture.md) (`src/**`): architecture decisions, offline-first, mobile and security constraints, integration points
- [`ci-workflows.md`](.claude/rules/ci-workflows.md) (`.github/**`, `package.json`, lockfiles): the workflow list and the Bun/npm install split
- [`ios-signing.md`](.claude/rules/ios-signing.md) (signing assets and script, deploy workflows): renewing the certificate and profiles
- [`localization.md`](.claude/rules/localization.md) (`src/languages/**`, store copy): translation flow, copy voice, no em-dashes in UI strings
- [`navigation.md`](.claude/rules/navigation.md) (navigation files): navigator glossary
- [`onyx-keys.md`](.claude/rules/onyx-keys.md) (`src/ONYXKEYS.ts`, Onyx types): how keys are grouped
- [`react-native.md`](.claude/rules/react-native.md) (app and native code): when to use the `react-native-best-practices` skill
- [`store-screenshots.md`](.claude/rules/store-screenshots.md) (screenshot scripts, fastlane assets): the capture, ingest, frame, upload pipeline

## Core Architecture & Structure

### Entry Points

- `src/App.tsx`: Main application component with provider hierarchy
- `src/Kiroku.tsx`: Core application logic and initialization
- `index.js`: React Native entry point

### Provider Architecture

The application uses a nested provider structure for context management:

1. **SplashScreenStateContextProvider**: Manages splash screen visibility
2. **InitialURLContextProvider**: Handles deep linking
3. **ThemeProvider**: Theme management
4. **LocaleContextProvider**: Internationalization

### Data Layer

- **Onyx**: Custom data persistence layer for offline-first functionality
- **ONYXKEYS.ts**: Centralized key definitions for data store
- Supports optimistic updates and conflict resolution

## Key Features & Modules

### Core Functionality

1. **Drinking Session Management**

   - Session creation, editing, and deletion
   - Real-time session tracking
   - Drink logging within sessions
   - Session notes

2. **Calendar & History**

   - Monthly calendar view of past sessions
   - Session history browsing
   - Paginated calendar data loading

3. **User Profile & Account**

   - Profile management (display name, username, legal name, date of birth)
   - Account settings and preferences
   - Account deletion flow

4. **Preferences**

   - Theme selection (light/dark mode)
   - App-wide preference persistence

5. **Notifications**

   - Focus mode alerts

6. **Onboarding & Welcome**
   - First-run onboarding flow
   - Email verification

## Navigation & Routing

### Structure

- `src/SCREENS.ts`: Screen name constants
- `src/ROUTES.ts`: Route definitions and builders
- `src/NAVIGATORS.ts`: Navigator configuration

## State Management

### Action Modules (`src/libs/actions/`)

Major action categories:

- `App.ts`: Application lifecycle
- `Session/`: Authentication and session token management
- `DrinkingSession.ts`: Drinking session CRUD and tracking
- `Calendar.ts`: Calendar data loading and pagination
- `UserData.ts`: User data synchronization
- `User.ts`: User account operations
- `Profile.ts`: Profile updates
- `Preferences.ts`: User preference persistence

## Build & Deployment

CI workflows, iOS code signing and store screenshots are covered by the path-scoped rules listed above.

When dependencies change, both lockfiles must be updated together: run `npm install` and then `bun install` so `package-lock.json` and `bun.lock` stay in sync.

## Related Repositories

### kiroku-api

- **Purpose**: Backend API: server-side logic and endpoints

### kiroku-cli

- **Purpose**: Admin tools and utilities (private)

## Development Practices

### Code Quality

- **TypeScript**: Strict mode enabled
- **ESLint**: Linter. Pre-existing violations are grandfathered via [`eslint-seatbelt`](https://github.com/justjake/eslint-seatbelt).
- **Prettier**: Code formatting - run `npm run prettier` after making changes
- **Patch Management**: patch-package for dependency fixes
- **TypeScript / ESLint conventions**: Kiroku-specific rules (e.g. `any` handling, module declarations) live in [`contributingGuides/STYLE.md`](contributingGuides/STYLE.md).

### Checks at the End of a Turn

A Stop hook (`.claude/scripts/stop-checks.sh`) checks the JS/TS files the branch has changed, committed or not, whenever a turn ends with them different from the last time it looked. It runs ESLint on those files, `npm run typecheck-tsgo`, and the React Compiler check (new components and hooks must compile, compiled files must not regress; see `contributingGuides/REACT_COMPILER.md`). Failures come back once per turn to be fixed. After that they show as a warning to the user.

- **Formatting**: a second hook runs Prettier on every file the Edit and Write tools touch. Files changed by a script or a shell command need `npx prettier --write <files>` by hand. CI rejects unformatted code.
- **CI is still the merge gate**: `lint.yml` lints the whole repo and `typecheck.yml` runs `npm run typecheck` (tsc). Don't run the full `npm run lint` locally; it takes about 10 minutes.
- **No `node_modules`, no checks**: the hook skips with a warning in a worktree that has no install.
- **Turning it off**: set `SKIP_STOP_CHECKS=1`, for example in the `env` block of `.claude/settings.local.json`.

### Delivering Changes

When asked to make a code change, deliver it as an open PR, not staged work. As the final step: branch (never `master`), commit, push, `gh pr create` against `master`, report the link. Skip for read-only sessions or when told to hold. Never push `master` directly.

### Worktrees

A new worktree is ready to run `npm run web` and the checks without manual setup:

- **Local-only files**: `.worktreeinclude` lists the gitignored files Claude Code copies from the main checkout (`.env.development`, `e2e/web/.env.e2e`). Never add production env files, signing material or the admin SDK keys to it.
- **`node_modules`**: every worktree owns a real `node_modules`, made by `.claude/scripts/worktree-bootstrap.sh` (a `SessionStart` hook) as a copy-on-write clone of the main checkout's install. It takes about half a minute and about 0.5 GB, against 7.6 GB for a real install. Run the script by hand in a worktree created with plain `git worktree add`.
- **Don't symlink `node_modules`** (and don't set `worktree.symlinkDirectories` for it). Metro fails to resolve modules through the symlink, the webpack dev cache and the Android build output inside `node_modules` would be shared by every running session, and an `npm install` on one branch would change the install under all the others. If a worktree still has a symlink, `.claude/scripts/worktree-bootstrap.sh --own` swaps it for a private clone.
- **When a branch changes dependencies**, run `npm install` in that worktree. It only touches that worktree's copy. The bootstrap script warns at session start when `node_modules` doesn't match `package-lock.json`.

### Testing

- **Unit Tests**: Jest with React Native Testing Library
- **Performance Tests**: Reassure framework
- **Web E2E (Playwright)**: smoke suite in `e2e/web`; iterate against the live `npm run web` dev server (hot reload, cached sign-in), not the ~30-min `deployWeb.yml` CI loop. See `e2e/web/README.md`.

## Command Reference

### Common Tasks

```bash
# Install dependencies
npm install

# Clean build artifacts
npm run clean

# Type checking (tsgo, fast, for development only)
npm run typecheck-tsgo

# Type checking (tsc, CI production gate)
npm run typecheck

# Linting
npm run lint

# Format code with Prettier
npm run prettier

# Testing
npm run test
```

### Platform Builds

```bash
# iOS build
npm run ios

# Android build
npm run android

# Web build
npm run web
```

> **Web build first-run:** `npm run web` (and `build-web`) call the `tsx` bin by name, so they need the web devDependencies installed (`tsx`, `webpack`, `webpack-dev-server`, `@svgr/webpack`, and friends). After checking out a branch that adds or bumps them, run `npm install` before `npm run web`; a stale `node_modules` fails with `sh: tsx: command not found` (exit 127). The dev server then serves on http://localhost:8082 (`/simulator.html` is the opt-in device frame).
