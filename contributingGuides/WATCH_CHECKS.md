# Apple Watch checks

[`watchChecks.yml`](../.github/workflows/watchChecks.yml) compiles the watch app, runs its Swift tests and collects screenshots from its UI tests. It's the way to see a watch change without a Mac that can build it.

## When it runs

- On a pull request that touches a watch folder under `ios/`, `ios/kiroku/WatchBridge.*`, the project file, the watch scheme or the workflow.
- On a push to a branch named `ci/watch-<something>-<number>`, to try a change before it has a pull request.
- By hand: `gh workflow run watchChecks.yml --ref <branch>`, or with `-f ref=<full 40-character commit>`. Never a fork's commit: a run by hand isn't treated as untrusted. Use the fork's own pull request run.

## What it runs

| Job                                                     | Does                                                  |
| ------------------------------------------------------- | ----------------------------------------------------- |
| KirokuWatchCore tests                                   | `swift test` in `ios/KirokuWatchCore`                 |
| Watch app unit tests                                    | `Kiroku Watch AppTests` on a simulator                |
| Watch app UI tests and screenshots (46 mm), and (40 mm) | `Kiroku Watch AppUITests`, a job for each screen size |
| Watch screenshots in one artifact                       | Puts the screenshots of both sizes together           |

Nothing here compiles `ios/kiroku/WatchBridge.*`, the phone's side of the connection, although a change to it starts the run. Put the `Ready To Build - iOS` label on the pull request for that.

The jobs run side by side, so a run takes as long as the slower UI job: the first boot of its simulator and then the tests, which is about 15 minutes with 39 of them. A job in which no test ran fails.

The watch app jobs build the shared `Kiroku Watch App` scheme from `kiroku.xcodeproj`. The watch targets have no pods, so there's no `npm install` or `pod install`, and nothing is cached. Signing is "to run locally", so no certificate or secret is involved.

## Screenshots

Download the `watch-screenshots` artifact of the run:

```bash
gh run download <run-id> -n watch-screenshots -D <empty-folder>
```

The files are `<device>/<TestClass>.<testName>__<nn>-<name>.png`. Only what a test attaches appears, so add one per step:

```swift
let shot = XCTAttachment(screenshot: app.screenshot())
shot.name = "add-drink"
shot.lifetime = .keepAlways
add(shot)
```

The simulator isn't paired with a phone, so the app starts signed out. To see a signed-in screen, a test launches the app with an argument that seeds the state (see `ScreenshotMode` in `KirokuApp.swift`):

```swift
app.launchArguments = ["-KirokuScreenshotMode"]
```

That seed is good for looking at a screen, not for using it:

- Its token is a placeholder for the production API. A tap that sends something gets refused, and the app then shows its reconnect banner.
- The seeded sign-in is kept in the Keychain, so a later test on the same simulator starts signed in even without the argument.

A test that taps through a flow needs its own stubbed state.

## When it fails

Compile errors show as annotations on the run. The `watch-results-unit`, `watch-results-ui-46mm` or `watch-results-ui-40mm` artifact holds the full logs and the `.xcresult` bundles, which Xcode opens.

A new Swift file must be listed in `project.pbxproj`: the watch targets name their sources one by one, so an unlisted file is silently left out of the build.
