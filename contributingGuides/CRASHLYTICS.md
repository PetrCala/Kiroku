# Reading Crashlytics from the command line

`scripts/crashlytics.mjs` lists crashes, non-fatals and ANRs for the production iOS and Android apps. It reads the [Crashlytics REST API](https://firebase.google.com/docs/reference/crashlytics/rest) with GET requests only and needs no npm dependencies. "GET only" describes the Crashlytics calls: refreshing the `firebase` CLI login's token is a POST to Google OAuth, made by the CLI's own code.

```bash
node scripts/crashlytics.mjs issues
```

```bash
node scripts/crashlytics.mjs issues --days 28 --json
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

## Auth

On a developer machine the script uses the `firebase` CLI login (`firebase login`), through the CLI's own auth code. That is the same credential the Firebase MCP server's Crashlytics tools use. It needs the CLI installed with npm or Homebrew, not the standalone binary. This path depends on firebase-tools internals (`lib/auth.js`), so a CLI upgrade may break it.

That login can also write to the project. The script never does, but an unattended job should hold a read-only credential: set `CRASHLYTICS_ACCESS_TOKEN` to an access token of a service account. The script never falls back to the CLI login in a job: it stops if the variable is defined but empty, or if `CI` is set and the variable is not.

**The service account route is untested.** It has not been run against the API. It should need, once, in the project:

- the Firebase Crashlytics API (`firebasecrashlytics.googleapis.com`) enabled,
- the `roles/firebasecrashlytics.viewer` role on the account.

The CLI login works without enabling the API. The likely explanation is that its requests are counted against the CLI's own Google project. That project's read quota is shared with everyone who uses the CLI login, so a run can fail with HTTP 429 however little you have called. Try again a few minutes later.

## Limits

`v1alpha` can change without notice. The script stops with an error if a response no longer has the shape it expects.

Stack traces, breadcrumbs and custom keys are on the API's `events` resource, which the script does not read.
