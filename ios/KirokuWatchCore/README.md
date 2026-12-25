# KirokuWatchCore

The logic of the Apple Watch app without its screens: the session model, what gets logged and how many units it is, the live session and how two copies of it are merged, and the requests to kiroku-api. What the app does and why is in [`docs/apple-watch.md`](../../docs/apple-watch.md).

It uses only Foundation and Security, with no Firebase and no WatchConnectivity, so the same sources run in the watch app and in tests on a Mac. Where the phone has the same rule, a file names the phone's source it follows. Change both together.

## How it gets into the app

As source files, not as a package: `kiroku.xcodeproj` compiles `Sources/KirokuWatchCore/*.swift` into the watch target. A new file has to be added to the project by hand, or the tests pass and the app doesn't build. `Package.swift` is there for the tests.

## Tests

```bash
swift test --package-path ios/KirokuWatchCore
```

They need no network and no simulator. `Fixtures/phonePayload.json` is a sample of what the phone sends. The phone's tests (`__tests__/unit/buildWatchProfile.test.ts`, `WatchBridge.test.ts`) check that they produce exactly that file, and `PhonePayloadTests` that the watch reads it right.

`KirokuAPIRoundTripTests` is skipped unless it gets a token. With one, it creates a session on the dev server and deletes it again:

```bash
KIROKU_ID_TOKEN="<dev firebase id token>" \
  swift test --package-path ios/KirokuWatchCore --filter KirokuAPIRoundTripTests
```

[`scripts/watch-spike`](../../scripts/watch-spike/README.md) says where to get the token, which lasts an hour.
