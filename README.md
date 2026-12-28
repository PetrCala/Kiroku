<div align="center">
    <a href="https://kiroku.cz">
        <img src="https://raw.githubusercontent.com/PetrCala/Kiroku/master/assets/images/app-logo.png" 
        width="64" height="64" alt="Kiroku Icon" style="border-radius: 15%!important;">
    </a>
    <h1>
        <a href="https://kiroku.cz">
            Kiroku - Alcohol Tracker
        </a>
    </h1>
</div>
<div align="center">
    <h3>
      Track your alcohol adventures using a React Native app.
    </h3>
</div>

### Download the app

- You can either [**download the app here**][qr link] or scan the QR code below:

<div align="center">
    <img src="https://raw.githubusercontent.com/PetrCala/Kiroku/master/assets/images/kiroku-qr-code.png" width="128" height="128" alt="image">
</div>

---

## Setting up the local environment

You need:

- Node, at the version in [`.nvmrc`](.nvmrc)
- [Bun](https://bun.sh) 1.5.0 or later, for tests, lint, type checks and formatting
- For native builds: Ruby 3.3.4 and Bundler for iOS, the Android SDK for Android. macOS is the easiest platform to work on.

The app reads its settings from `.env.development`, `.env.adhoc` and `.env.production` in the root. They aren't in git.

```bash
npm install
bundle install                           # iOS only
(cd ios && bundle exec pod install)      # iOS only
```

When you change dependencies, run `npm install` and then `bun install`, so both lockfiles stay in sync.

For Android, create `android/local.properties`:

```bash
sdk.dir=/Users/USERNAME/Library/Android/sdk
```

and point `ANDROID_HOME` at the same folder (`export ANDROID_HOME=/Users/USERNAME/Library/Android/sdk`). Without it, connecting to an emulator can fail with `ENOENT`. Android compilation also needs CMake (`brew install cmake`).

## Running the app

```bash
npm run ios
npm run android
npm run web      # http://localhost:8082, /simulator.html adds a device frame
```

`sh: tsx: command not found` from `npm run web` means `node_modules` is stale: run `npm install`.

## Checks

```bash
bun run test            # unit tests
bun run typecheck
bun run lint-changed    # lint the files this branch changed
bun run format-changed
```

Web end-to-end tests are described in [`e2e/web/README.md`](e2e/web/README.md), native ones in [`e2e/native/README.md`](e2e/native/README.md).

## Local production builds

- `npm run ios-build` builds a production `.ipa` in the root directory.
- `npm run android-build` builds a production APK under `android/app/build/outputs/apk`.

Releases go through CI: see [Deploying Philosophy](contributingGuides/philosophies/DEPLOYING.md).

## Using emulators

To sign in against a local Firebase Auth emulator, add `USE_EMULATORS=true` to `.env.development`, then run:

```bash
npm run emulators       # needs firebase-tools
npm run ios             # or android
```

## Fixing dependencies

To fix invalid Expo dependencies, try `npx expo install --fix`.

## Formatting

TypeScript and JavaScript are formatted with `bun fmt`, using the options in `.prettierrc.js`.

## Platform-Specific File Extensions

Most code is shared, in a single `index.ts` or `index.tsx`. When a feature depends on the platform, add a file with one of these extensions next to it:

- `index.native.ts`: iOS and Android
- `index.ios.ts`, `index.android.ts`: one of the two
- `index.website.ts` or `index.web.ts`: web

The plain `index` file is the default for platforms without their own file. Don't combine `index.native.ts` with `index.ios.ts` or `index.android.ts` in the same module.

## Firebase rules and maintenance mode

The database and storage rules live in `kiroku-api`.

Maintenance mode is set with `kiroku-cli maintenance schedule|cancel|verify`. The app shows the maintenance screen while `config/maintenance/maintenance_mode` is on and the current time is between `start_time` and `end_time`.

[qr link]: https://kiroku.cz
