# Reading Crashlytics from the command line

`scripts/crashlytics.mjs` lists crashes, non-fatals and ANRs for the production iOS and Android apps. It sends only GET requests to the [Crashlytics REST API](https://firebase.google.com/docs/reference/crashlytics/rest) and needs no npm dependencies.

```bash
node scripts/crashlytics.mjs issues
```

```bash
node scripts/crashlytics.mjs issues --days 28 --json
```

`--days` takes 1 to 90 and defaults to 7. The app ids come from `ios/config/GoogleService-Info.prod.plist` and `android/app/src/production/google-services.json`.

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

On a developer machine the script uses the `firebase` CLI login (`firebase login`), through the CLI's own auth code. That is the same credential the Firebase MCP server's Crashlytics tools use. It needs the CLI installed with npm or Homebrew, not the standalone binary.

That login can also write to the project. The script never does, but an unattended job should hold a read-only credential: set `CRASHLYTICS_ACCESS_TOKEN` to an access token of a service account. A service account also needs, once, in the project:

- the Firebase Crashlytics API (`firebasecrashlytics.googleapis.com`) enabled,
- the `roles/firebasecrashlytics.viewer` role.

The CLI login works without enabling the API because its requests are counted against the CLI's own Google project.

## Limits

`v1alpha` can change without notice. The script stops with an error if a response no longer has the shape it expects.

Stack traces, breadcrumbs and custom keys are on the API's `events` resource, which the script does not read.
