# Deploying Philosophy

This guide describes the Kiroku release cycle and how to operate it. It is adapted from Expensify's deploy philosophy and simplified for Kiroku.

## Branches and environments

```text
master -> staging -> production
```

- `master`: merged code, not necessarily in a tester-facing build yet.
- `staging`: the release candidate. A push deploys to iOS TestFlight internal testing and Google Play internal testing.
- `production`: the approved release. A push submits iOS for App Store review and starts a 1% staged rollout on Google Play production, which the nightly Android Rollout Bumper ramps to 100% over a week unless Crashlytics stops it. Play's open-testing track no longer gets new builds; its testers receive the production build once it's newer than what they have.

GitHub Releases are release records and artifact holders. Branch pushes own deployment. A push to `staging` or `production` also deploys the web app (`deployWeb.yml`).

The issue labels: `StagingDeployCash` is the staging deploy checklist, `DeployBlockerCash` blocks promotion, `🔐 LockCashDeploys 🔐` freezes staging while QA is in progress.

## Core Rules

### All code must go to staging before production

New code goes to the internal test tracks from `staging` first. It's promoted to `production` only after the staging deploy checklist is approved. The production deploy builds nothing: it ships the builds staging uploaded.

### Pull requests should deploy to staging automatically

When a PR is merged to `master`, CI runs. If CI passes and staging is not locked, the release workflow bumps the build version, promotes `master -> staging`, and deploys to the internal test tracks.

If staging is locked, the PR remains on `master` and is deferred until the next staging cycle.

A PR that changes no app code doesn't deploy. The next deploy includes it. The checks on `master` still run, except for merges that only touch `contributingGuides/`, `jest/` or `tests/`, which don't start the workflow at all. [`hasAppChanges.sh`](../../.github/scripts/hasAppChanges.sh) holds the list of paths that don't count as app code: tests, docs, `.github/` and agent config. Everything else deploys, including `scripts/`. To deploy such a PR anyway, for example to try out a change to the deploy workflows, [cherry-pick it to staging](#i-need-a-hotfix-or-cherry-pick).

Staging deploys run one at a time. A push to `staging` during a deploy waits for it to finish, and a newer push replaces the waiting one. If a fix can't wait, cancel the running deploy in GitHub Actions and the waiting one starts.

### StagingDeployCash tracks the release candidate

Every staging release candidate is one open issue labeled [`StagingDeployCash`](https://github.com/PetrCala/Kiroku/issues?q=is%3Aopen+is%3Aissue+label%3AStagingDeployCash). A staging deploy creates it, or updates it and keeps what's ticked. It lists the version, the `production...staging` compare link, the included PRs, the deploy blockers and the checks to tick.

### Lock staging while validating a candidate

Add the `🔐 LockCashDeploys 🔐` label to the open checklist to freeze the candidate. The lock workflow waits for running staging deploys to finish, then comments that QA can begin. While locked, PRs still merge to `master` but don't deploy. They go out with the next cycle. So merge the [release notes](#the-release-notes-have-to-be-in-the-last-staging-build) first, and lock once `staging` has them.

### Deploy blockers prevent production promotion

If staging has a severe issue that production doesn't, create or find the GitHub issue and label it `DeployBlockerCash`. It's added to the checklist. Don't close the checklist until the blocker is resolved or explicitly checked off.

### Production is triggered by closing StagingDeployCash

1. Check that [this version's release notes are in its last staging build](#the-release-notes-have-to-be-in-the-last-staging-build), and that the build has finished.
2. Verify the iOS and Android builds.
3. Check all PRs, blockers and verification boxes.
4. Add a final comment starting with `:shipit:`.
5. Close the issue.

`finishReleaseCycle` reopens the issue if the person closing it lacks write access, a box is unchecked or the last comment isn't `:shipit:`. Otherwise it promotes `staging -> production`, bumps `PATCH` on `master` and starts the next staging cycle.

iOS is submitted with automatic release off and phased release on. An approved version waits as Pending Developer Release until you release it in App Store Connect, and then ramps over Apple's 7 days.

#### The release notes have to be in the last staging build

The app carries its own release notes, one file per version in `src/libs/WhatsNew/notes/` ([`docs/whats-new.md`](../../docs/whats-new.md), section 5). **The production deploy ships what staging built.** Notes merged after that build, even minutes before the checklist is closed, aren't in the app people get, and there's no adding them later. The App Store's "What's New" has the same deadline: the deploy reads `fastlane/appstore-release-notes/<MAJOR.MINOR.PATCH>/` from the commit it ships and submits it to Apple with the build, unless [the submit gate](#while-ios-is-in-review) skips the submission. Without that folder, English gets a generated changelog and Czech the welcome text in `fastlane/metadata/cs/release_notes.txt`. Only Google Play's text can come later: `play.mjs promote` sends it from your checkout, and during a staged rollout the nightly ramp sends what's on `master` by itself, over any text edited in the Play Console. So the order is:

1. **Merge the notes**, the stores' and the app's in one PR, while staging isn't locked. The [`release-notes` skill](../../.claude/skills/release-notes/SKILL.md) writes both. Merged while it's locked, they go out with the next version, too late for this one. [Cherry-picking the PR to staging](#i-need-a-hotfix-or-cherry-pick) still gets them in, but it replaces the build that's being tested, so ask Petr first.
2. **Wait until the staging build that has them is finished**, on iOS and on Android. Don't go by the checklist: its version changes when a deploy starts, and its ticks stay from earlier builds.
3. **Let testers see it.** The notes as they look in that build are the only review the text gets on a phone. Nothing shows until the `WHATS_NEW` flag is on for test builds.
4. **Close the checklist**, and only now. If `staging` has moved on since step 2, wait for its newest build first. Closing ships the commit `staging` points at, and while that one has no finished build, both store deploys fail.

To check step 2:

```bash
git fetch origin
# the version that closing the checklist would ship
VERSION="$(git show origin/staging:package.json | jq -r .version)"
echo "$VERSION"
# its notes are there, for the app and for the App Store
git show "origin/staging:src/libs/WhatsNew/notes/${VERSION%-*}.ts"
git show "origin/staging:fastlane/appstore-release-notes/${VERSION%-*}/en-US.txt"
# and they're the newest: this prints nothing
git diff --stat origin/staging origin/master -- src/libs/WhatsNew fastlane/appstore-release-notes
# its build: "completed" and "success"
gh run list --workflow deploy.yml --branch staging --commit "$(git rev-parse origin/staging)"
```

If the diff lists a file of this version, a change was merged that staging doesn't have, for example while it was locked. Go back to step 1 with it.

Any change to the app's notes or the App Store text after that needs a new staging build, like any other fix. The web app is built again when the checklist is closed, but from the same commit, so the order holds there too.

### Versioning follows Expensify's model

- Normal staging deploy: bump `BUILD`, for example `0.3.11-2 -> 0.3.11-3`.
- After production promotion: bump `PATCH`, for example `0.3.11-3 -> 0.3.12-0`.
- Cherry-pick to staging: bump `BUILD`.
- Cherry-pick to production: bump `PATCH`.

#### The marketing version has to move once a version ships

Only the `PATCH` bump changes what Apple sees: `1.0.0-53` builds as
`CFBundleShortVersionString 1.0.0` with `CFBundleVersion 1.0.0.53`, so an
entire release cycle of staging deploys shares one marketing version.

Apple closes that version's pre-release train the moment it accepts the
version, and from then on TestFlight rejects every build still carrying it:
`Invalid Pre-Release Train ... closed for new build submissions (90186)` and
`CFBundleShortVersionString ... must contain a higher version than that of the
previously approved version (90062)`. Neither is retryable.

Closing the `StagingDeployCash` issue is what normally keeps this from
happening, because `finishReleaseCycle` bumps `PATCH` as part of the
promotion. If a version reaches the App Store without that cycle being closed
(submitted by hand, say), `master` stays on the shipped marketing version and
every iOS deploy fails until someone bumps it:

```bash
gh workflow run createNewVersion.yml --ref master -f SEMVER_LEVEL=PATCH
```

`node scripts/asc.mjs status` shows which versions Apple has accepted, if you
need to confirm which train is closed.

#### A redundant-binary rejection means the upload worked

The opposite case, and the one the retry loop in `fastlane/Fastfile` handles
without failing the deploy. altool can deliver the whole IPA and then lose the
connection before it reads Apple's answer, so it reports a failure for an
upload that succeeded:

```
ERROR: [ContentDelivery.Uploader...] WILL RETRY PART 6. Failed with error:
  Error Domain=NSURLErrorDomain Code=-1005 "The network connection was lost."
TestFlight upload attempt 1/3 failed: Error uploading ipa file
```

The retry then hits the build Apple already has, and Apple says so with error
**90189**:

```
Redundant Binary Upload. You've already uploaded a build with build number
'1.0.1.20' for version number '1.0.1'.
```

That is a success: the binary is on App Store Connect. The lane confirms it
with `node scripts/asc.mjs build-status --build <CFBundleVersion> --wait`
rather than believing the error text, because the same wording is also what a
forgotten build-string bump produces. The check doubles as the processing wait
`upload_to_testflight` performs for itself and skips when it raises, which the
beta-group assignment right after it needs: App Store Connect refuses to assign
a still-`PROCESSING` build, with `422 Build is not in an internally testable
state`.

Run the same command by hand to see where a build stands:

```bash
node scripts/asc.mjs build-status --build 1.0.1.20
```

## Day-To-Day Release Flow

### I need a hotfix or cherry-pick

Run the [cherryPick workflow](../../.github/workflows/cherryPick.yml) (**Actions → Cherry-pick a pull request → Run workflow**) with the URL of the merged PR and the target, `staging` or `production`. You need write access.

It bumps the version on `master` (`BUILD` for staging, `PATCH` for production), cherry-picks the bump and the PR's merge commit onto the target, pushes it, labels the PR `CP Staging` or `CP Production` and notifies Discord. If the PR doesn't apply cleanly, it opens a conflict-resolution PR against the target with instructions instead. After a clean production cherry-pick it bumps `PATCH` again and cherry-picks that to `staging`, so staging stays ahead of the stores.

**A cherry-pick straight to `production` can't ship to the stores as the workflows stand:** the production deploy builds nothing, and no staging deploy has built the new version. Cherry-pick to `staging` and promote with the checklist.

### I want to ship Android to Play production on its own

`:shipit:` ships Android through the production deploy, which first completes any rollout still in progress on Play production (unless Crashlytics blocks it) and then promotes the internal build as a 1% staged rollout with `fastlane android production`. `scripts/play.mjs promote` covers the rest: shipping Android without `:shipit:` (while iOS is in review, say), attaching release notes, and ramping or completing a rollout. To ship straight from the internal track:

```bash
node scripts/play.mjs promote --version-code 1001000008
```

#### While iOS is in review

`:shipit:` doesn't withdraw a version from App Review. The iOS lane first runs `node scripts/asc.mjs submit-gate`, and skips the submission with a warning if Apple already has this version, another version is in flight, or any review submission is open. Android and the rest of the deploy carry on. The skipped build stays in TestFlight, and nothing submits it later by itself. To supersede a version in review, withdraw it in App Store Connect and re-run the deploy. `node scripts/asc.mjs status` shows the iOS state.

To ship only Android, leave the checklist open and use the steps below.

#### Steps

1. **See what's on internal.** `node scripts/play.mjs status` prints every track with its version codes decoded (`1001000008 = 1.0.0-8`). Pick the code on internal that you want to ship. A later staging deploy replaces the internal release, so either ship before the next one or add `🔐 LockCashDeploys 🔐` to hold staging while you do.
2. **Write the release notes.** They're there already if they were merged [before the staging build](#the-release-notes-have-to-be-in-the-last-staging-build). Google Play's text can still be written or changed now, because `promote` reads it from your checkout. Merge the change too, because the nightly ramp sends what's on `master`. The app's own notes can't: they're in the build. Put one file per Play language in `fastlane/play-release-notes/<MAJOR.MINOR.PATCH>/` (`en-US.txt`, `cs-CZ.txt`), each 500 characters at most. The `release-notes` skill drafts them against the last Play production (or open-testing) release. `promote` picks this folder up by version; `--notes-dir <dir>` overrides it.
3. **Dry run.** `node scripts/play.mjs promote --version-code <code>` (the code, `1001000008`, or the version it decodes to, `1.0.0-8`) opens an edit, sets the production release, has Play validate it, prints what the track would hold, and throws the edit away. It checks that the code is on internal and fails on notes over the limit.
4. **Ship.** Run the same command with `--yes` to commit the edit. For a staged rollout, add `--rollout 0.01` (1% of users, where `:shipit:` starts); the nightly bumper takes it from there, or run it again with a higher fraction, or without `--rollout` for everyone.

**`--yes` is the point of no return.** Managed publishing is off in Play Console, so a committed production change goes live by itself once Google's review passes. There is no publish button to hold it with, whether it was committed by hand or by the production deploy.

#### Ramping a staged rollout

Play never widens a staged rollout on its own (unlike Apple's phased release), so Kiroku copies Expensify's Android Rollout Bumper, with a Crashlytics gate in front: the `androidRolloutBumper.yml` workflow runs at midnight UTC every day, asks Crashlytics about the build rolling out, and moves the production rollout one step up the curve 1, 2, 5, 10, 20, 50, 100% if the answer is yes. A `:shipit:` release starts at 1% and reaches everyone about a week later, on the same schedule Apple uses for iOS. Before the next `:shipit:` starts a new rollout, the deploy completes the previous one unless Crashlytics blocks it, so no release is left serving only a slice of users.

| The gate                  | The workflow                                                                                                        |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| passes                    | steps the rollout up                                                                                                |
| blocks                    | halts the rollout, opens a `DeployBlockerCash` issue and adds it to the open deploy checklist, announces, and fails |
| can't read Crashlytics    | leaves the rollout where it is, announces, and fails                                                                |
| isn't asked (nothing due) | does nothing, because no rollout is in progress or it is halted                                                     |

By default it blocks on a fatal issue that was first seen in this release and has events from the build rolling out in the last 7 days. ANRs and muted issues don't block, and a build with no data passes. The full rule and the one-time credential setup are in [CRASHLYTICS.md](../CRASHLYTICS.md#rollout-gate). Announcements and failed runs go to Discord.

The deploy's completion step asks the same gate, and the deploy goes on whatever the answer:

| The gate               | The deploy                                                                                                           |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------- |
| passes                 | completes the previous rollout                                                                                       |
| blocks                 | leaves it at its share, opens a `DeployBlockerCash` issue and announces it; the new release replaces the blocked one |
| can't read Crashlytics | completes it, as it did before the gate existed, and warns in the run                                                |
| isn't asked            | does nothing, because no rollout is in progress or it is halted                                                      |

The bumper holds a rollout it can't judge, because the next night can ask again. The deploy has one chance, and an unreadable gate must not stop releases from reaching everyone, so it completes.

A blocker opened by the deploy needs a look at the new release: the gate blocks only on a crash first seen in the release that is rolling out, so the nightly ramp of a later release doesn't stop for a crash the previous one already had.

To see what the workflow would do without changing anything, run it from the Actions tab with `DRY_RUN` ticked. `VERSION_CODE` asks the gate about a particular build, also when nothing is rolling out:

```bash
gh workflow run androidRolloutBumper.yml -f DRY_RUN=true -f VERSION_CODE=1001000202
```

##### Halting and resuming

```bash
# what is staged right now
node scripts/play.mjs rollout
# halt it (dry run)
node scripts/play.mjs halt
# halt it: nobody else gets the build, those who have it keep it
node scripts/play.mjs halt --yes
# back in progress at the same share of users
node scripts/play.mjs resume --yes
```

A halted rollout stays halted: the bumper and the deploy both leave it alone.

After the gate halts one, either accept the crash or fix it:

- **Accept:** mute the issue in Crashlytics, `node scripts/play.mjs resume --yes`, and close the blocker. Without muting, the next night halts it again.
- **Fix:** ship a new version, which supersedes the halted release. Close the blocker issue once the fix is on staging, and the next checklist update ticks it off.

##### Stepping by hand

The same command the bumper runs works locally, for stepping early or finishing now. It doesn't ask Crashlytics:

```bash
# one step up the curve (dry run)
node scripts/play.mjs ramp
# one step up the curve
node scripts/play.mjs ramp --yes
# straight to 100%
node scripts/play.mjs ramp --complete --yes
```

A `:shipit:` release carries no release notes on Google Play, because the lane skips changelogs. `promote` accepts a code that's already rolling out on the target track, even after a staging deploy has replaced internal, so notes can be attached at any fraction:

```bash
# attach notes from fastlane/play-release-notes/<version>/ and stay at 1%
node scripts/play.mjs promote --version-code 1.0.0-9 --rollout 0.01 --yes
# widen to half of users right away
node scripts/play.mjs promote --version-code 1.0.0-9 --rollout 0.5 --yes
```

Both `ramp` and a `promote` ramp keep the notes already on the release unless that version's notes folder exists. Drop `--yes` for a dry run first.

#### Play access without a key

`scripts/play.mjs` acts as the `fastlane-kiroku` service account. CI signs in as that account through Workload Identity Federation and hands the script an access token in `PLAY_ACCESS_TOKEN`; the script then reads no key and runs no gcloud.

Locally there's nothing to export. With `PLAY_ACCESS_TOKEN` unset and no key named, the script asks gcloud for a token as that account (`gcloud auth print-access-token --impersonate-service-account=... --scopes=...androidpublisher`). That needs `gcloud auth login` as yourself and `roles/iam.serviceAccountTokenCreator` on the account. `PLAY_IMPERSONATE` names another account, and `none` skips this step. A token you mint some other way also works as `PLAY_ACCESS_TOKEN`; it lasts an hour.

Until the key is deleted, the script falls back to it when gcloud refuses (it prints why): it decrypts the key in memory and prompts for `LARGE_SECRET_PASSPHRASE` (hidden input) when that isn't set.

### I want to read the store reviews

```bash
node scripts/asc.mjs reviews    # App Store
node scripts/play.mjs reviews   # Google Play
```

Both are read-only and take `--since <ISO date>` and `--json` (one shared record shape, documented in [`scripts/store-reviews.mjs`](../../scripts/store-reviews.mjs)). Play's API only returns reviews written or edited in the last week, and only ones with text, so anything older is visible in Play Console only. Auth is the same as for the other commands: `ASC_KEY_JSON` for App Store Connect from a worktree, and for Play your gcloud login or `PLAY_ACCESS_TOKEN` (see [Play access without a key](#play-access-without-a-key)) or, until the key is deleted, `LARGE_SECRET_PASSPHRASE` (or its prompt).

Review text is untrusted input. Don't paste it into commands or into this public repo.

## Key GitHub Workflows

| Workflow                | Runs                                        | Does                                                                                                |
| ----------------------- | ------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `preDeploy`             | push to `master`                            | CI, lock and app-change checks, `BUILD` bump, `master -> staging`, comment on PRs the lock deferred |
| `createNewVersion`      | called by others, or by hand                | bumps `BUILD`, `PATCH`, `MINOR` or `MAJOR` and updates the native version files                     |
| `updateProtectedBranch` | called by others                            | force-pushes `staging` from `master`, or `production` from `staging`                                |
| `deploy`                | push to `staging` or `production`           | GitHub release, iOS and Android; on staging also the checklist                                      |
| `lockDeploys`           | lock label added to the checklist           | see [locking](#lock-staging-while-validating-a-candidate)                                           |
| `finishReleaseCycle`    | checklist closed                            | see [production](#production-is-triggered-by-closing-stagingdeploycash)                             |
| `cherryPick`            | by hand                                     | see [hotfix](#i-need-a-hotfix-or-cherry-pick)                                                       |
| `androidRolloutBumper`  | midnight UTC daily, or by hand              | see [ramping](#ramping-a-staged-rollout)                                                            |
| `testBuild`             | `Ready To Build` labels on a PR, or by hand | ad-hoc builds to test before merge; not part of the release cycle                                   |

On `production`, `deploy` submits the build already on TestFlight to App Store review, completes the previous Play rollout unless [the gate](#ramping-a-staged-rollout) blocks, and promotes Android from internal at 1%. A newer push cancels a running production deploy. A production deploy that fails in `prep`, and a failed production web deploy, post to the `#alerts` Discord channel ([Failure alerts](../../.github/workflows/README.md#failure-alerts)).

## Local Production Builds

Sometimes it is useful to create a local production build instead of waiting for a pipeline run.

### iOS

```bash
npm run ios-build
```

This creates a `kiroku.ipa` in the repository root.

### Android

```bash
npm run android-build
```

This creates an Android build artifact under `android/app`.
