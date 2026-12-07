# Kiroku

## Repository Overview

### Technology Stack

- **Framework**: React Native
- **Language**: TypeScript
- **State Management**: React Native Onyx
- **Navigation**: React Navigation
- **Platforms**: iOS, Android, Web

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

### Key Navigators

- **ProtectedScreens**: Authenticated app screens
- **PublicScreens**: Login and onboarding screens
- **RHP (Right Hand Panel/Pane)**: Settings and details panel
- **Central Pane**: Main content area
- **LHN (Left Hand Navigation)**: Unused currently
- **RHP**: Contextual panels and settings

## State Management

### Onyx Keys Organization

Keys are defined in `src/ONYXKEYS.ts`, grouped into:

- **Auth & Session**: Credentials and session state
- **User Data**: Profiles, private data, and location
- **Network & State**: Connectivity, persisted requests, device ID
- **Session & Activity**: Ongoing/edit drinking-session state and calendar pagination
- **UI & App State**: Modal, loading, and theme state
- **Updates & Notifications**: App-update and push-notification state
- **Forms**: Form state management
- **Collections**: Drinks, drinking sessions, feedback, bugs, downloads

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

### CI/CD Workflows

Key GitHub Actions workflows:

- `deploy.yml`: Production deployment
- `preDeploy.yml`: Staging deployment
- `testBuild.yml`: PR test builds
- `iosSimulatorBuild.yml`: Debug iOS simulator app for native E2E, uploaded as an artifact named by a fingerprint of the native inputs; manual `workflow_dispatch` only
- `test.yml`: Unit tests
- `typecheck.yml`: TypeScript validation
- `lint.yml`: Code quality checks
- `mailCanary.yml`: Daily end-to-end check that Firebase Auth mail (password reset, by proxy for all transactional mail) still reaches a real inbox; see [`contributingGuides/MAIL_CANARY.md`](contributingGuides/MAIL_CANARY.md)
- `claude-review.yml`: Automated PR review, **intentionally disabled** (manual `workflow_dispatch` only; do not switch to `pull_request`)
- `translation-review.yml`: AI review of translation quality, manual `workflow_dispatch` only (the always-on translation gate is the `TranslationContext` unit test)

CI dependency installs are split by workflow: all JS-only workflows (`lint.yml`, `typecheck.yml`, `react-compiler-compliance.yml`, `test.yml`, `webBuild.yml`, `deployWeb.yml`, `seatbelt-baseline.yml`) install `node_modules` with Bun (`.github/actions/composite/setupBun`, keyed on `bun.lock`); the native-build workflows (`testBuild.yml`, `platformDeploy.yml`, `screenshots.yml`, `iosSimulatorBuild.yml`, plus the macOS cache-warming job in `preDeploy.yml`) still use npm (`setupNode`, keyed on `package-lock.json`) because dependency postinstall scripts (e.g. `@shopify/react-native-skia`) and the iOS Pods cache key depend on the npm install. Node remains the runtime everywhere; Bun is only the installer. When dependencies change, both lockfiles must be updated together: run `npm install` and then `bun install` so `package-lock.json` and `bun.lock` stay in sync.

### iOS Code Signing

The Apple Distribution certificate and provisioning profiles (GPG-encrypted in `ios/`) expire ~yearly and break the deploy. To renew, use the `ios-signing` skill — or run `node scripts/ios-signing.mjs check --deep`, then `renew --yes`, merge the PR, and `finalize --yes`. See [`.claude/skills/ios-signing`](.claude/skills/ios-signing/SKILL.md).

### Store Screenshots

App Store / Play Store screenshots run an end-to-end pipeline: **capture** (fastlane `snapshot` via the manual `screenshots.yml` workflow) → **ingest** (`npm run ingest-screenshots`, maps captures into the framing inputs) → **frame** (`npm run frame-screenshots`, branded captions at exact ASC sizes plus a 1080x1920 Play size) → **upload** (`scripts/asc.mjs shots` for the App Store; `node scripts/play.mjs listing --screenshots` for Play, which also pushes the listing text in `fastlane/metadata/android/`). To create or change them (captions, locales, theme, or which screen a shot shows), use the `store-screenshots` skill; the shot manifest is `scripts/store-screenshots.config.mjs`. See [`contributingGuides/SCREENSHOTS.md`](contributingGuides/SCREENSHOTS.md) and [`.claude/skills/store-screenshots`](.claude/skills/store-screenshots/SKILL.md).

## Related Repositories

### kiroku-api

- **Purpose**: Backend API — server-side logic and endpoints

### kiroku-cli

- **Purpose**: Admin tools and utilities (private)

## Development Practices

### React Native Best Practices

Use the `/react-native-best-practices` skill when working on performance-sensitive code, native modules, or release preparation. This ensures code respects established best practices from the start, resulting in more consistent code, fewer review iterations, and better resilience against regressions.

The skill provides guidance on:

- **Performance**: FPS optimization, virtualized lists (FlashList), memoization, atomic state, animations
- **Bundle & App Size**: Barrel imports, tree shaking, bundle analysis, R8 shrinking
- **Startup (TTI)**: Hermes bytecode optimization, native navigation, deferred work
- **Native Modules**: Turbo Module development, threading model, Swift/Kotlin/C++ patterns
- **Memory**: JS and native memory leak detection and patterns
- **Build Compliance**: Android 16KB page alignment (Google Play requirement)
- **Platform Tooling**: Xcode/Android Studio profiling and debugging setup

### Localization & Translations

`src/languages/en.ts` is the source of truth; every other locale mirrors its key structure. Do **not** hand-write non-English translations in a feature PR — add English keys only, then fill other locales with the `translate` skill, which translates against each language's glossary in `src/languages/context/`. Every locale needs a context file (enforced by a unit test). An optional AI quality review can be run manually via the `translation-review` workflow.

**Copy voice.** Every user-facing string (UI, store listing, release notes, screenshot captions) follows [`contributingGuides/COPY_VOICE.md`](contributingGuides/COPY_VOICE.md): plain utility copy by default, playfulness only in chosen moments, and translations that adapt playful lines instead of translating them word for word. Read it before writing or changing copy.

**Avoid em-dashes (`—`) in UI strings.** They read as artificial in running prose. Prefer two short sentences, a comma, or parentheses. This applies to the English source in `en.ts` and to every translation; the per-language guides in `src/languages/context/` restate the rule for translators.

### Code Quality

- **TypeScript**: Strict mode enabled
- **ESLint**: Linter. Pre-existing violations are grandfathered via [`eslint-seatbelt`](https://github.com/justjake/eslint-seatbelt).
- **Prettier**: Code formatting - run `npm run prettier` after making changes
- **Patch Management**: patch-package for dependency fixes
- **TypeScript / ESLint conventions**: Kiroku-specific rules (e.g. `any` handling, module declarations) live in [`contributingGuides/STYLE.md`](contributingGuides/STYLE.md).

### Post-Edit Checklist (IMPORTANT)

**ALWAYS run these steps after making code changes, before committing:**

1. **Prettier**: Run `npx prettier --write <changed files>` on every file you modified. This is mandatory - CI will reject unformatted code.
2. **ESLint**: Run `npm run lint-changed` (scoped to the git diff, auto-fixes). Do NOT run full-repo `npm run lint` locally — it takes ~10 minutes; the `lint.yml` CI workflow is the gate.
3. **TypeScript**: Run `npm run typecheck-tsgo` after changes that may affect typing (types, interfaces, or function signatures). It is ~10x faster and usually stricter than tsc. CI validates with `npm run typecheck` (tsc), which remains the required merge gate.
4. **React Compiler**: If you added new React components/hooks or modified existing ones, run `npm run react-compiler-compliance-check check-changed` to verify they compile with React Compiler. This applies the same rules as CI: new components/hooks must compile, and existing compiled files must not regress. See `contributingGuides/REACT_COMPILER.md` for details and common fixes.

### Delivering Changes

When asked to make a code change, deliver it as an open PR, not staged work. As the final step: branch (never `master`), commit, push, `gh pr create` against `master`, report the link. Skip for read-only sessions or when told to hold. Never push `master` directly.

### Testing

- **Unit Tests**: Jest with React Native Testing Library
- **Performance Tests**: Reassure framework
- **Web E2E (Playwright)**: the default way to check a change end to end. Smoke suite in `e2e/web`; iterate against the live `npm run web` dev server (hot reload, cached sign-in), not the ~30-min `deployWeb.yml` CI loop. See `e2e/web/README.md`.
- **Native E2E (Maestro)**: `npm run test:e2e:native` runs the flows in `e2e/native` on the iOS simulator, using a simulator app built in CI (`iosSimulatorBuild.yml`) and this checkout's JS from Metro. It never builds the app locally; with no prebuilt app for the checkout it prints the command that starts the CI build. One simulator is shared by the whole machine through a lock. It needs a Mac with 16 GB of memory or more and refuses to start below that; on a smaller machine use the web suite and report native-only behavior as not verified. The flows have not passed on a simulator yet. See `e2e/native/README.md`.
- **Which check to run for a change**: the `verify` skill (`.claude/skills/verify/SKILL.md`).

## Special Considerations

### Offline-First Architecture

- All features work offline
- Optimistic updates with rollback
- Queue-based request handling
- Conflict resolution strategies

### Mobile-Specific Notes

- Push notifications via Pusher
- Image picker, camera access, and image processing
- Local SQLite database for offline storage

### Security

- Firebase Authentication as primary auth provider (email/password and Google Sign-In)
- Encrypted auth token storage (`encryptedAuthToken`) persisted in Onyx
- Session tokens treated as opaque credentials — no client-side JWT parsing
- Runtime permissions managed via `react-native-permissions`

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

# Native E2E on the iOS simulator (CI-built app, never a local build; needs 16 GB of memory)
npm run test:e2e:native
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

## Architecture Decisions

### React Native New Architecture

- Fabric renderer enabled
- TurboModules for native module integration
- Hermes JavaScript engine

### State Management Choice

- Custom Onyx library for offline-first capabilities
- Optimistic updates as default pattern
- Centralized action layer for API calls
- Direct key-value storage with automatic persistence

### Navigation Strategy

- React Navigation for cross-platform consistency
- Custom navigation state management
- Deep linking support

## Known Integration Points

### With kiroku-api

- REST API communication over `fetch`
- Dynamic staging/production API root selection
- Offline request queue replayed on reconnection

### With Firebase

- Auth provider for email/password and Google Sign-In
- Session lifecycle managed in `src/libs/actions/Session/`
