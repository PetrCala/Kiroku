---
name: store-screenshots
description: End-to-end pipeline for Kiroku's App Store / Play Store screenshots: capture real app screens, ingest, frame onto a branded gradient with a localized caption at the exact App Store Connect sizes (6.9" 1320×2868, 6.7" 1290×2796) plus a 1080×1920 Google Play size, then upload (asc.mjs for App Store Connect, play.mjs for Play, which also pushes the Play listing text). Use whenever the user wants to create, change, regenerate, restyle, or re-caption store screenshots / marketing screenshots / "the images users see on the App Store" (change a caption, add a locale, swap which screen a shot shows, re-theme the background, or capture fresh app screens). Trigger on direct and indirect phrasing: "change the store screenshots", "regenerate the App Store images", "frame my screenshots", "update the screenshot captions", "new store screenshots", "capture app screenshots". Deterministic framing (sharp + text-to-svg); never hand-edit the framed PNGs or fabricate app UI (Apple Guideline 2.3.3).
---

# Store screenshots (Kiroku)

The single front door for App Store / Play Store screenshots. Four stages, wired
to share one manifest so they can never silently drift:

**capture → ingest → frame → upload**

- **Manifest (single source of truth):** [`scripts/store-screenshots.config.mjs`](../../../scripts/store-screenshots.config.mjs)
  — the shot list (each `{snapshot, raw, caption}`), locales, capture-locale map,
  source device, and visual theme. Change captions / shots / theme / locales here.
- **Capture** (real app screens): fastlane `snapshot`, run by the
  [`screenshots.yml`](../../../.github/workflows/screenshots.yml) CI workflow.
  Internals: [`contributingGuides/SCREENSHOTS.md`](../../../contributingGuides/SCREENSHOTS.md).
- **Ingest** (capture → framing inputs): [`scripts/ingest-store-screenshots.mjs`](../../../scripts/ingest-store-screenshots.mjs) → `npm run ingest-screenshots`.
- **Frame** (marketing chrome): [`scripts/frame-app-store-screenshots.mjs`](../../../scripts/frame-app-store-screenshots.mjs) → `npm run frame-screenshots`.

## The one hard rule (Apple Guideline 2.3.3)

Screenshots must depict the SHIPPED app. This pipeline only adds marketing chrome
(background + caption) around your genuine captures. Never fabricate or
AI-generate the app UI inside a screenshot — a reviewer comparing them to the
build will reject mismatches. If asked to "AI-generate the whole screenshot", push
back; only the background/caption layer is synthesized.

## Runbook

### 0. Prerequisite: seed the demo account, once per language

Capture logs into the `APPLE_DEMO_*` account, and that account's data becomes the
App Store listing: its own month in the calendar and Trends, its friends'
evenings in the feed, and two friends who are out right now. All of it has to look
like people **moderating**. The binding contract, with target numbers, is the
"Demo-account data contract" comment block at the top of the `shots` section in
[`scripts/store-screenshots.config.mjs`](../../../scripts/store-screenshots.config.mjs).
Read it before dispatching a run, and re-read it if you are tempted to reuse an
old capture.

kiroku-cli (its own repo) does the seeding. Run the commands from its main
checkout, because the first one saves a backup under `output/`, and each with
`--dry-run` first. What they write, and the reasons for the times, are in
[`contributingGuides/SCREENSHOTS.md`](../../../contributingGuides/SCREENSHOTS.md).

| When                                   | Command                                                                             |
| -------------------------------------- | ----------------------------------------------------------------------------------- |
| Once per language, before its dispatch | `bun run kiroku-cli seedDemoSession --prod --locale <en\|cs> --photos <folder>`     |
| 45 minutes after the dispatch          | `bun run kiroku-cli seedDemoLive --prod --start <HH:MM of the dispatch, in Prague>` |
| When the run has finished              | `bun run kiroku-cli seedDemoLive --prod --undo`                                     |

- `seedDemoSession` stops on the 1st and 2nd of a month: there is no day to fill
  yet.
- Don't be late with the live step. The build usually takes over an hour but not
  always, and the step also deletes the demo account's own live session, which may
  be the one in the picture.
- If the live step says the demo account logged something newer than the friends'
  photo cards, run `seedDemoSession` again.

Without a friend's photo card in the feed `01_Feed` misses, without exactly two
friends' live sessions `02_Friends` does, and without a marked day this month
`05_Calendar` and `07_Colors` do. The photos never go into a repo. Do not reach
for `seedTestSessions`: it flags 12% of sessions as blackouts and itemises
double-digit drink counts.

Note the count is prorated by how far into the month you are. Capturing in the
first week of a month yields a calendar with only two or three marked days,
which is honest but a sparse calendar shot; mid-month or later fills the grid.

Two hard stops, both learned from the 2026-07 Guideline 1.4 rejection:

- **Never publish a shot showing the word "sober" next to a person.** The friend
  row now reads as elapsed time since a logged session ("3h" / "last session").
  A capture showing "1h sober" came from a build predating that fix.
- **Never publish red or black calendar tiles, or a session itemising
  double-digit drink counts.** Red means >10 units in a day; black is the
  self-reported blackout flag. Both read as celebrating volume (Guideline 1.4.3)
  on an app already flagged under 1.4.

### 1. Capture (slow, uses CI minutes — only when the app UI changed)

```bash
# One dispatch per language: `snapshot` relaunches the app between languages,
# which reliably crashes the runner, so `all` is not a real capture.
# Run everything SEQUENTIALLY: all of it signs into the same demo account.
# Seed for Czech first, for the watch too: the feed's intro would cover its start
# button. The watch goes before the phones, because it leaves a live session open,
# which the next phone run throws away. It ignores the language, but every dispatch
# has to name one.
gh workflow run screenshots.yml -f capture_phone=false -f capture_watch=true \
  -f language_subset=cs-only
gh run watch                                           # let it FINISH first
# The live step 45 minutes after this one, the undo when it has finished:
gh workflow run screenshots.yml -f language_subset=cs-only
gh run watch
# Seed for English, then the live step and the undo as before:
gh workflow run screenshots.yml -f language_subset=en-only
gh run watch
gh run download <run-id> -D /tmp/shots                 # ios-screenshots-<sha>
gh run download <run-id> -D /tmp/watch                 # watch-screenshot-<sha>
```

- **Shoot in the evening, Prague time.** The runner is set to that zone and the
  status bar shows the real clock. The shots come one to three hours after the
  dispatch, so send the first phone run off in the afternoon.
- **English goes last.** The app's language is saved on the account, and App
  Review signs into it.
- **When a shot is missing,** grep the `ios-fastlane-logs-<sha>` artifact for
  `[capture-miss]`. The line says what was wrong on each of the three tries, and
  the accessibility tree of the screen it got stuck on follows.
- **When "Fail if the demo account wasn't put back to normal" is red,** the shots
  can still be good, but the account needs a person: the step says what to do.
- **Afterwards, before uploading:** reset the demo account's invite link in the app (Friends > Add friends > the three
  dots > "Reset invite link"). The QR code in the published image works, and so
  does the link printed under it.

The watch job is its own ~60-minute runner and produces one English capture that
ingest fans out to every locale. Budget 2-3 hours per phone dispatch, and note
artifacts expire: re-check
`gh api repos/{owner}/{repo}/actions/runs/<id>/artifacts` before planning to reuse
an old run.

If only captions / theme / locales change (not the app screens), **skip capture**
and reuse the captures already in `raw/`.

### 2. Ingest — map captures into the framing inputs

```bash
npm run ingest-screenshots -- --from /tmp/shots/ios-screenshots-<sha> --check   # dry-run
npm run ingest-screenshots -- --from /tmp/shots/ios-screenshots-<sha>           # copy into raw/
```

Omit `--from` to ingest a local `fastlane/screenshots/ios` capture; the mapper
auto-descends into a nested `fastlane/screenshots/ios` subfolder if the artifact
still has one. It renames `01_Feed.png → 01-feed.png`, remaps `cs-CZ → cs`, reads
the `iPhone 17 Pro Max` master, and skips captures with no manifest entry.

### 3. Frame: render the store-sized images and stage the upload folders

```bash
npm run frame-screenshots -- --check     # confirm raw inputs are present
npm run frame-screenshots -- --stage     # framed/<locale>/<device>/ + upload/<locale>/
```

Scope while iterating with `--locale cs` / `--device 6.9` (`--device` takes an id
or a whole kind, e.g. `watch`, and errors out when it matches neither). Each
output is verified to be exactly the required pixel size before it's written.

`--stage` writes `fastlane/store-screenshots/upload/<locale>/`, one FLAT folder
per locale holding only the sizes marked `upload: true` in the config, renumbered
so filename order is store order. It refuses to run under a `--device` scope,
because it rewrites the whole folder.

### 4. Upload to App Store Connect

`scripts/asc.mjs shots` uploads one locale from one FLAT folder of PNGs, in
filename order, and picks each ASC slot from the image's own pixel size. Point it
at the staged folder, one locale per run:

```bash
node scripts/asc.mjs shots --app-id <id> --dir fastlane/store-screenshots/upload/en-US --locale en-US --replace          # dry run
node scripts/asc.mjs shots --app-id <id> --dir fastlane/store-screenshots/upload/en-US --locale en-US --replace --yes    # write
```

**Never point it at `framed/**`.\*\* The staged folder is 6.9 plus one watch size
because the other three rendered sizes collide, and both collisions surface hours
later rather than as an error:

- **6.7 is skipped.** Both 1320x2868 and 1290x2796 map to `APP_IPHONE_67`, so
  feeding both puts every shot in it twice, past the slot's limit of 10. Upload
  the 6.9 set and let Apple scale.
- **Exactly one watch size ships, the 368x448 `APP_WATCH_SERIES_4`.** A version
  may carry only one Apple Watch display type; a second set fails with HTTP 409
  `MULTIPLE_APPLE_WATCH_SCREENSHOT_TYPES_NOT_ALLOWED_IN_VERSION`. SERIES_4 is
  also the slot ASC demands before it accepts a submission whose build embeds
  the watch app.

`--replace` deletes what is in each touched set first; without it the upload
appends to the existing screenshots. Apple processes assets asynchronously, so
confirm every screenshot reports `assetDeliveryState` `COMPLETE` before
submitting.

### 5. Google Play

Play rejects the iPhone frames (each side must be 320 to 3840 px and at most
2:1; 1320x2868 is 2.17:1), so framing also renders a 1080x1920 `play-phone`
size into `framed/<locale>/play-phone/` (phone shots only, no watch). The
listing text lives in `fastlane/metadata/android/<lang>/` (`title.txt`,
`short_description.txt`, `full_description.txt`; Play limits 30 / 80 / 4000).
`scripts/play.mjs` pushes both in one edit:

```bash
node scripts/play.mjs listing --screenshots          # dry run: a throwaway edit Play validates
node scripts/play.mjs listing --screenshots --yes    # commit
```

`screenshots` alone replaces only the images. Both remove the stale 7" / 10"
tablet screenshots (Play doesn't require them; `--keep-tablet` keeps them).
Play has no subtitle or keywords, so the short description is the search hook.
The non-production Android deploy (`upload_beta_to_play_store`, fastlane
supply) also pushes those text files, so edit the files, not the console.

It pushes the banner too: `node scripts/generate-feature-graphic.mjs` renders one
per listing language into that folder, and **committing the PNGs publishes them**
with the next staging deploy. Look at a change with `--out <dir>` first.

## Making changes

- **Captions / shot order / which screens shown:** edit the `shots` array in the
  config. English is authoritative; run the `translate` skill for non-English
  captions rather than hand-writing them. Keep Kiroku's harm-reduction framing —
  never celebrate drinking _volume_.
- **Background / fonts / sizing / corner radius:** edit `theme` in the config.
- **Locales / device sizes:** edit `locales` / `devices` (sizes must stay exact
  ASC dimensions); add the matching `captureLocales` entry for a new locale.
- **Which screens get captured:** edit the UI test
  (`ios/KirokuUITests/ScreenshotTests.swift`) and the `snapshot` fields in the
  config together, then re-capture. Every shot in the config has to be captured;
  `npm run verify-screenshots` fails the run otherwise. The Android test
  (`ScreenshotTest.kt`) still walks an older set and feeds nothing.
