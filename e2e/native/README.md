# Android emulator tests (Maestro)

Drives a finished Android test build on emulators, on GitHub's runners, to see what the web suite
([`../web`](../web)) can't: the Android build itself, the system back button, the system keyboard,
turning the device, leaving the app and coming back, and airplane mode.

It's started by hand and gates nothing. iOS isn't covered.

## Run it

1. Put the label `Ready To Build - Android` on a pull request and wait for its test build
   (`testBuild.yml`). A build that already exists can be tested again as often as you like.
2. Start the workflow with the pull request's number:

   ```bash
   gh workflow run androidEmulatorTests.yml -f PULL_REQUEST_NUMBER=1234
   ```

   `DEVICES` picks one emulator (`small-phone`, `phone`, `tablet`), and `FLOWS` single flows by their
   file name, for example `-f DEVICES=phone -f FLOWS="10-live-session 70-back-button"`. `APK_URL`
   takes the link to an older test build.

3. The run's summary has a table per device. Its artifacts hold a screenshot per step and a video per
   flow. They're deleted after 14 days.

| Device        | Android      | Navigation    | Why                                                                                    |
| ------------- | ------------ | ------------- | -------------------------------------------------------------------------------------- |
| `small-phone` | 7.0 (API 24) | Buttons       | The oldest version the app supports, on a small screen                                 |
| `phone`       | 16 (API 36)  | Three buttons | The app draws under the system's bars from Android 15 on, and this bar is the highest  |
| `tablet`      | 16 (API 36)  | Gesture bar   | From this version on, large screens ignore the app's portrait lock (`MainActivity.kt`) |

Android 17 is left out. Its emulator images (and 16's update, API 36.1) crash their own graphics on a
machine without a GPU whenever something reads the screen, screenshots included, and the system
restarts with it. Tried in December 2026 with API 36.1, 37.0 and 37.2 and every graphics option. When
a newer image works, change the phone's `api` in the workflow.

A flow fails when a step isn't on the screen in time. A crash or an ANR of the app fails the run too,
even when every step passed: `scripts/run.sh` reads them from the device's log and prints the stack.
The table says `unknown` when the log had nothing to read, and that fails the run as well.
**A green run says nothing about looks.** A keyboard over a field or a cut-off button passes, so look
at the pictures.

## The flows

`scripts/run.sh` signs in with a clean app, runs the numbered flows in order, and signs out. Every
flow starts the app again (`flows/shared/start.yaml`), which also drops a live session that a failed
flow left open. The device is put back online and upright before each one. A flow removes what it
created, and `90-clean-up` deletes the sessions of today that a failed flow left behind. A crew left
behind has to be deleted by hand. `80-unsent-changes` checks that everything reached the server.

A step that passes only proves what it asserts, and the pictures show the rest. `72-background` has
`# starts: 2` in its first line: it fails if the log shows fewer starts of the app, because then the
system didn't kill it. Not on Android 7, which keeps the app alive, so that part is untested there.

- Elements are found by `id:` (a React Native `testID`) or by their exact text or accessibility label.
  Both are regular expressions, so escape `(`, `)`, `?` and `+`.
- Many of the ids are the ones the web suite uses, so changing one breaks both.
- When a step fails, the job log lists the texts and ids that were on the screen (only the ids for a
  private flow, see below).

## Accounts and secrets

Each device signs into one of the web preview smoke's three accounts on the dev backend, and waits in
that account's queue (see "Test accounts" in [`../web/README.md`](../web/README.md)).

This repository is public, so anyone can read a run's log and download its artifacts:

- Maestro writes everything it types to its own logs, the password too, and logcat can hold a request
  with its token. `run.sh` keeps both in a folder that isn't uploaded. Don't add them to the artifact.
- A flow with `# private` in its first line gets no pictures and no video, because the account's email
  address or its invite link is on the screen. Mark a new flow that shows either the same way.

## Why Maestro

It drives the finished APK from outside, so it tests the same build people install. Detox needs a
build of its own with its code in it. Appium can do the same as Maestro with a server and a test
program to maintain. Maestro's flows are short text files, it waits for the screen by itself, and it
has commands for the back button, orientation and airplane mode. The version is pinned in the
workflow, together with its checksum.
