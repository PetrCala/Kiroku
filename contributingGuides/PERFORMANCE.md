# Reading boot performance from the command line

Every native boot sends one Firebase Performance custom trace named `boot_splash` (see `src/libs/StartupMetrics/index.native.ts` and `src/libs/BootGate.ts`). Its duration means nothing; the data is in its custom metrics and attributes. `scripts/performance.mjs` summarizes them for the production apps. Performance Monitoring has no read API, so it queries the [BigQuery export](https://firebase.google.com/docs/perf-mon/bigquery-export). It needs no npm dependencies.

```bash
node scripts/performance.mjs boot
```

```bash
node scripts/performance.mjs boot --days 28 --json
```

`--days` takes 1 to 90 and defaults to 7. The app ids come from `ios/config/GoogleService-Info.prod.plist` and `android/app/src/production/google-services.json`.

The script lists the dataset's tables and runs one `SELECT`. The aggregation happens in the query, so no raw rows leave BigQuery, and groups too small to report are dropped there too. Output is aggregate data about real users all the same, so keep it out of this public repository.

## Enable the export

Once, in the production project `alcohol-tracker-db`, as an Owner or Firebase Admin:

1. Open the [Firebase console](https://console.firebase.google.com/), then Project settings > Integrations.
2. On the BigQuery card, click Link and include Performance Monitoring for the iOS and Android apps.
3. Pick the dataset location with care. It can't be changed later.

The first data can take up to 48 hours, and later syncs are daily, so the newest day of a window is usually missing. Until the `firebase_performance` dataset and its tables exist, the script exits 0 with `exportFound: false`.

The export itself is free. BigQuery storage and queries are billed at BigQuery prices.

## Auth

On a developer machine the script uses the `gcloud` login (`gcloud auth login`), or the `firebase` CLI login if there is no `gcloud` one.

Those logins can write to the project, so an unattended job should hold a read-only service account and set `PERFORMANCE_ACCESS_TOKEN` to its access token. In GitHub Actions, get that token from `google-github-actions/auth` (Workload Identity Federation, `token_format: access_token`), not from a key. The script never falls back to a local login in a job: it stops if the variable is defined but empty, or if `CI` is set and the variable is not. The account needs:

- `roles/bigquery.dataViewer` (BigQuery Data Viewer) on the `firebase_performance` dataset,
- `roles/bigquery.jobUser` (BigQuery Job User) on the project.

The dataset grant is only possible once the export has created the dataset. **The service account route is untested.**

## JSON contract

Another repository reads this, so change it only together with the consumer.

```json
{
  "window": {"days": 7, "from": "<ISO>", "to": "<ISO>"},
  "exportFound": true,
  "minBoots": 20,
  "suppressedGroups": 0,
  "groups": [
    {
      "platform": "ios",
      "appVersion": "9.9.9",
      "appStateAtMount": "active",
      "signedIn": true,
      "boots": 40,
      "releasedBy": {
        "gates": 35,
        "authDataCap": 5,
        "forceHide": 0,
        "none": 0
      },
      "hiddenMs": {"p50": 800, "p90": 1500},
      "gates": {
        "navigation": {"p50": 100, "p90": 200, "missing": 0, "missingAtCap": 0}
      }
    }
  ]
}
```

| Field              | Meaning                                                                                                           |
| ------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `exportFound`      | `false` when the dataset or the apps' tables don't exist. `groups` is then empty.                                 |
| `suppressedGroups` | Groups left out because they have fewer than `minBoots` boots.                                                    |
| `platform`         | `ios` or `android`.                                                                                               |
| `appVersion`       | The display version, or `other` if it doesn't look like one.                                                      |
| `appStateAtMount`  | `active`, `background` or `other`. Only `active` boots measure what a user saw.                                   |
| `signedIn`         | `true`, `false`, or `null` when auth never resolved.                                                              |
| `releasedBy`       | Boots per release reason. An unrecognized reason is counted in `boots` only.                                      |
| `hiddenMs`         | Time from gate mount until the splash was gone.                                                                   |
| `gates`            | Always the seven keys `navigation`, `auth`, `theme`, `onyxMigrated`, `userData`, `preferences`, `coldStartRoute`. |
| `p50`, `p90`       | Milliseconds from gate mount, over the boots that have the metric. `null` when none do.                           |
| `missing`          | Boots whose gate never resolved before the splash went away.                                                      |
| `missingAtCap`     | The part of `missing` among boots released by `authDataCap`.                                                      |

A signed-out boot does not wait for `userData`, `preferences` or `coldStartRoute`, so a high `missing` there is expected.

Percentiles come from BigQuery's `APPROX_QUANTILES`, so they are approximate.

## Friends tab opens

Every open of the Friends tab on a phone sends one `friends_open` trace (see `src/libs/FriendsOpenMetrics`). It runs from the tap on the tab bar (or from a notification or deep link arriving) to the first screenful of avatars, or to the tab blurring or 15 seconds, whichever comes first. As with `boot_splash`, the trace's own duration means nothing; the data is in its metrics and attributes.

```bash
node scripts/performance.mjs friends
```

```bash
node scripts/performance.mjs friends --days 28 --json
```

The output is one group per platform, app version, `source` (`tab`, `notification`, `deeplink`), `open` (`first_in_run` for the first open in an app run, `repeat` after) and `saved_list` (`yes` when a saved list could paint at once). Each group has its open count, how many opens were released by what (`released_by`), how many read the batch endpoint more than once, and p50 / p90 of every metric. Groups under 5 opens are dropped and counted, a floor far below `boot`'s so TestFlight builds show up.

| Metric               | Meaning                                                                                                   |
| -------------------- | --------------------------------------------------------------------------------------------------------- |
| `tap_to_skeleton_ms` | Tap until the placeholders. Missing when the saved list paints.                                           |
| `tap_to_request_ms`  | Tap until the first batch read starts.                                                                    |
| `request_ms`         | The first batch read, start to settle.                                                                    |
| `batch_reads`        | Batch reads started during the open (a count; 1 is the target).                                           |
| `tap_to_rows_ms`     | Tap until the first real rows are on screen.                                                              |
| `rows_to_avatars_ms` | First rows until the first screenful of avatars has loaded.                                               |
| `friends`            | Rows in the list (a count).                                                                               |
| `saved_list_age_min` | Age of the saved list shown, in minutes. Not sent yet: the cache does not record when a status was saved. |

A metric whose mark never came is left out of that open, so its `opens` count is lower than the group's. An open that showed neither placeholders nor rows (a tap that went nowhere, an arrival on another tab of the Friends screen) is not sent at all, and a read that is discarded offline is not counted in `batch_reads`. Unlike `boot`, the query leaves out Android emulators, one test phone model and Android in the US, which the Friends tab analysis counted as robots; `--all-devices` keeps them. The `--json` document has the `boot` shape with `minOpens` in place of `minBoots`, and each group carries `source`, `open`, `savedList`, `opens`, `releasedBy`, `batchReadsMany` and `metrics` (`{p50, p90, n}` per metric). Like `boot`, it is aggregate data about real users, so keep it out of this public repository.

## Limits

The export stores a trace as one `DURATION_TRACE` row and each custom metric as its own `TRACE_METRIC` row that repeats the trace's attributes. The script stops with an error if boot traces have no matching metric rows.

The export documentation doesn't state how tables are named. The script expects the app id with punctuation as underscores, then `_IOS` or `_ANDROID`. If the dataset has tables but none match, it says so on stderr and reports `exportFound: false`. **Neither the table names nor the query has been run against real export data.**
