# Apple Watch checks

[`watchChecks.yml`](../.github/workflows/watchChecks.yml) compiles the watch app, runs its Swift tests and collects screenshots from its UI tests. It's the way to see a watch change without a Mac that can build it.

## When it runs

- On a pull request that touches a watch folder under `ios/`, `ios/kiroku/WatchBridge.*`, the project file, the watch scheme or the workflow.
- On a push to a branch named `ci/watch-<something>-<number>`, to try a change before it has a pull request.
- By hand: `gh workflow run watchChecks.yml --ref <branch>`, or with `-f ref=<commit>`.

## What it runs

| Job | Does |
| --- | --- |
| KirokuWatchCore tests | `swift test` in `ios/KirokuWatchCore` |
| Watch app unit tests | `Kiroku Watch AppTests` on a simulator |
| Watch app UI tests and screenshots | `Kiroku Watch AppUITests` on a 46 mm and a 40 mm simulator |

The last two build the shared `Kiroku Watch App` scheme from `kiroku.xcodeproj`. The watch targets have no pods, so there's no `npm install` or `pod install`, and nothing is cached. Signing is "to run locally", so no certificate or secret is involved.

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

The simulator isn't paired with a phone, so the app starts signed out. A test that needs a signed-in screen launches the app with an argument that seeds the state (see `ScreenshotMode` in `KirokuApp.swift`):

```swift
app.launchArguments = ["-KirokuScreenshotMode"]
```

## When it fails

Compile errors show as annotations on the run. The `watch-results-unit` or `watch-results-ui` artifact holds the full logs and the `.xcresult` bundles, which Xcode opens.

A new Swift file must be listed in `project.pbxproj`: the watch targets name their sources one by one, so an unlisted file is silently left out of the build.
