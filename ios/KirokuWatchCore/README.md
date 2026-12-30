# KirokuWatchCore

The logic of the Apple Watch app without its screens: the session model, what gets logged and how many units it is, the live session and how two copies of it are merged, and the requests to kiroku-api. What the app does and why is in [`docs/apple-watch.md`](../../docs/apple-watch.md).

It uses only Foundation, Security and CryptoKit, with no Firebase and no WatchConnectivity, so the same sources run in the watch app and in tests on a Mac. Where the phone has the same rule, a file names the phone's source it follows. Change both together.

## How it gets into the app

As source files, not as a package: `kiroku.xcodeproj` compiles `Sources/KirokuWatchCore/*.swift` into the watch target. A new file has to be added to the project by hand, or the tests pass and the app doesn't build. `Package.swift` is there for the tests.

## Logging without the phone

What the user logs on the watch is saved first and sent when it can be. The
design is in [`docs/apple-watch-offline.md`](../../docs/apple-watch-offline.md).

- `SessionSyncEngine.swift`: the queue and the watch's picture of the live
  session. One worker sends the oldest write, waits for the answer, then sends
  the next. The clock, the network, the credential and the disk are passed in.
- `QueuedWrite.swift`: one write and the `Idempotency-Key` it keeps for good, so
  the server applies it once however often it arrives.
- `SessionReplica.swift`: how two devices' copies of a session are combined. A
  drink is removed by a deletion or by the server's answer, never because a copy
  lacks it.
- `SyncState.swift`: the stored state and the file it's in. A file that can't be
  read is set aside, not overwritten.
- `WatchTransport.swift`: what each answer means for a write. Only the server's
  own JSON counts as an answer; a Wi-Fi sign-in page means "try later".
- `WatchLinker.swift`: swaps the phone's link code for the watch's own
  credential, and gives it up again.

The app's side (Keychain, WatchConnectivity, background time) is in
`ios/Kiroku Watch App/Connectivity/`.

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
