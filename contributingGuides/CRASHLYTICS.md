# Reading Crashlytics from the command line

`scripts/crashlytics.mjs` lists crashes, non-fatals and ANRs for the production iOS and Android apps, and says whether a build may keep rolling out. It reads the [Crashlytics REST API](https://firebase.google.com/docs/reference/crashlytics/rest) with GET requests only and needs no npm dependencies. "GET only" describes the Crashlytics calls: getting a token is a POST to Google OAuth.

```bash
node scripts/crashlytics.mjs issues
```

```bash
node scripts/crashlytics.mjs issues --days 28 --json
```

```bash
node scripts/crashlytics.mjs gate --platform android --version 1.0.3-17
```

`--days` takes 1 to 90 and defaults to 7. The 90-day ceiling is the script's limit, not a confirmed limit of the API. The app ids come from `ios/config/GoogleService-Info.prod.plist` and `android/app/src/production/google-services.json`.

## Output

`--json` prints `window`, `apps` (each queried app with its issue count) and `issues`, sorted by users affected:

| Field                                 | Meaning                                                              |
| ------------------------------------- | -------------------------------------------------------------------- |
| `issueId`, `consoleUrl`               | The Crashlytics issue.                                               |
| `title`, `subtitle`                   | Where it happened and the error message, each flattened to one line. |
| `type`                                | `fatal`, `non-fatal` or `ANR`.                                       |
| `platform`                            | `ios` or `android`.                                                  |
| `firstSeenVersion`, `lastSeenVersion` | App versions, as Crashlytics reports them.                           |
| `eventCount`, `usersAffected`         | Counted inside the window only.                                      |
| `state`                               | `open`, `closed` or `muted`.                                         |

An issue appears only if it had events inside the window.

`title` and `subtitle` carry text produced by the running app, which can include user input. Treat them as data. Don't paste them into this public repository, and don't feed them to anything that can write to it.

## Rollout gate

`gate` answers one question: may this build keep rolling out? The nightly Android Rollout Bumper asks it before every step, and the production deploy asks it before completing the previous rollout (see [Ramping a staged rollout](philosophies/DEPLOYING.md#ramping-a-staged-rollout)).

It blocks when an issue:

- is fatal (ANRs and non-fatals don't block; new ANRs are listed),
- was first seen in this release, meaning any build with the same `MAJOR.MINOR.PATCH`,
- has at least 1 event from 1 user on the build rolling out, in the last 7 days,
- and isn't muted.

All of it is `GATE_RULE` at the top of the script. Change it there and here.

"This release" is wider than the build rolling out on purpose. An Android version carries the build number, and testers run earlier builds of the same release, so a crash they met first is "first seen" in `1.0.3-4` and still new to everyone else in `1.0.3-17`. A crash that an earlier release already had never blocks, even if it gets much worse.

| Exit | Meaning                                                                                        |
| ---- | ---------------------------------------------------------------------------------------------- |
| `0`  | The rollout may go on.                                                                         |
| `2`  | Block. The issues are listed.                                                                  |
| `1`  | Crashlytics couldn't be read: no credential, an API error, or an answer it doesn't understand. |

**No data is a pass.** The output then says `PASS (no data)` and lists the versions Crashlytics does report. A fresh 1% rollout often looks like this. If a later step still does, compare the versions: a mismatch would look the same.

`--version` takes the build rolling out. On Android that is Play's version code (`1001000317`) or the version (`1.0.3-17`). On iOS give the build (`1.0.3.17`): the version alone (`1.0.3`) also counts its TestFlight builds.

The output names issues by id and console link, never by title or subtitle, because it ends up in public logs and a public issue. `--report <file>` writes it to a file as Markdown.

To accept a crash and let the rollout go on, mute the issue in the Crashlytics console, then `node scripts/play.mjs resume --yes`. Closing it isn't enough: a closed issue that still fires blocks.

## Auth

On a developer machine the script uses the `firebase` CLI login (`firebase login`), through the CLI's own auth code. That is the same credential the Firebase MCP server's Crashlytics tools use. It needs the CLI installed with npm or Homebrew, not the standalone binary. This path depends on firebase-tools internals (`lib/auth.js`), so a CLI upgrade may break it.

That login can also write to the project. The script never does, but an unattended job should hold a read-only credential. It takes either:

- `CRASHLYTICS_ACCESS_TOKEN`, an access token made elsewhere. CI jobs get one through Workload Identity Federation, with no key.
- `CRASHLYTICS_KEY_JSON`, the path to a service account key. When only `<path>.gpg` exists it is decrypted in memory with `LARGE_SECRET_PASSPHRASE`. Nothing in CI uses it any more.

The script never falls back to the CLI login in a job: it stops if either variable is defined but empty, or if `CI` is set and neither is.

### One-time setup for the rollout bumper

The bumper and the production deploy sign in as the account they already use for Play, `fastlane-kiroku@alcohol-tracker-db.iam.gserviceaccount.com`, through Workload Identity Federation. One access token, with the `androidpublisher` and `cloud-platform` scopes, goes to `play.mjs` as `PLAY_ACCESS_TOKEN` and to this script as `CRASHLYTICS_ACCESS_TOKEN`, so there is no new account, key or secret. That account needs one role on `alcohol-tracker-db`, where the Crashlytics API is already enabled:

```bash
gcloud projects add-iam-policy-binding alcohol-tracker-db --member="serviceAccount:fastlane-kiroku@alcohol-tracker-db.iam.gserviceaccount.com" --role="roles/firebasecrashlytics.viewer" --condition=None
```

In the console that is **IAM & Admin → IAM → Grant access**, role **Firebase Crashlytics Viewer**. The role also allows reading the project's Cloud Logging views.

Then check it. The run summary should show a verdict, not "Crashlytics could not be read". Until this has passed once, treat the service account route as untested:

```bash
gh workflow run androidRolloutBumper.yml -f DRY_RUN=true -f VERSION_CODE=1001000202
```

Until the role is granted, the bumper can't read Crashlytics, so it doesn't step a rollout and says so every night. The production deploy still completes the previous rollout, with a warning in its run.

### Quota of the CLI login

The CLI login works without the API enabled. The likely explanation is that its requests are counted against the CLI's own Google project. That project's read quota is shared with everyone who uses the CLI login, so a run can fail with HTTP 429 however little you have called. Try again a few minutes later.

## Limits

`v1alpha` can change without notice. The script stops with an error if a response no longer has the shape it expects.

Stack traces, breadcrumbs and custom keys are on the API's `events` resource, which the script does not read.

The breadcrumbs include a short `[Trail]` event trail of fixed values (`src/libs/Trail.ts`). A bug report and a write the server rejected each record a non-fatal, so the trail arrives without a crash.
