# Deploying Philosophy

This guide describes the Kiroku release cycle and how to operate it. It is adapted from Expensify's deploy philosophy and simplified for Kiroku.

## Terminology

- **`master`** - Source branch for merged application changes.
- **`staging`** - Release-candidate branch. A push to this branch deploys to closed/internal beta environments.
- **`production`** - Approved release branch. A push to this branch submits iOS for App Store review and starts a 1% staged rollout on Google Play production, which the nightly Android Rollout Bumper ramps to 100% over a week unless Crashlytics stops it.
- **StagingDeployCash** - GitHub issue label for the current staging deploy checklist.
- **DeployBlockerCash** - GitHub issue label for a blocker that prevents promotion from staging to production.
- **LockCashDeploys** - GitHub issue label that freezes staging while QA is in progress.
- **Cherry pick (CP)** - Deploying a specific already-merged PR directly to `staging` or `production`.

## Release Environments

Kiroku uses the same branch-promotion idea as Expensify:

```text
master -> staging -> production
```

For Kiroku, the environments mean:

- `master`: code has merged, but it is not necessarily in a tester-facing build yet.
- `staging`: iOS TestFlight internal testing and Android closed beta.
- `production`: the App Store (submitted for review) and Google Play production (a 1% staged rollout, ramped nightly by the Android Rollout Bumper). Play's open-testing track no longer gets new builds; its testers receive the production build once it's newer than what they have.

GitHub Releases are release records and artifact holders. Branch pushes own deployment.

## Core Rules

### All code must go to staging before production

New code is first deployed to the closed/internal beta environments from `staging`. It is promoted to `production` only after the staging deploy checklist is approved.

### Pull requests should deploy to staging automatically

When a PR is merged to `master`, CI runs. If CI passes and staging is not locked, the release workflow bumps the build version, promotes `master -> staging`, and deploys to the internal/closed beta environments.

If staging is locked, the PR remains on `master` and is deferred until the next staging cycle.

A PR that changes no app code doesn't deploy. The next deploy includes it. The checks on `master` still run, except for merges that only touch `contributingGuides/`, `jest/` or `tests/`, which don't start the workflow at all. [`hasAppChanges.sh`](../../.github/scripts/hasAppChanges.sh) holds the list of paths that don't count as app code: tests, docs, `.github/` and agent config. Everything else deploys, including `scripts/`. To deploy such a PR anyway, for example to try out a change to the deploy workflows, [cherry-pick it to staging](#i-need-a-hotfix-or-cherry-pick).

Staging deploys run one at a time. A push to `staging` during a deploy waits for it to finish, and a newer push replaces the waiting one. If a fix can't wait, cancel the running deploy in GitHub Actions and the waiting one starts.

### StagingDeployCash tracks the release candidate

Every staging release candidate is represented by one open GitHub issue labeled `StagingDeployCash`:

https://github.com/PetrCala/Kiroku/issues?q=is%3Aopen+is%3Aissue+label%3AStagingDeployCash

The checklist issue should contain:

- release version
- `production...staging` compare link
- PRs included in the release
- deploy blockers
- smoke-test checks for iOS internal testing and Android closed beta
- crash/status checks
- final approval through a `:shipit:` comment

### Lock staging while validating a candidate

Add the `🔐 LockCashDeploys 🔐` label to the open `StagingDeployCash` issue when you want to freeze the current staging candidate.

While locked, new PRs can still merge to `master`, but they will not automatically deploy to `staging`. They will be picked up after the current release cycle finishes.

### Deploy blockers prevent production promotion

If staging has a severe issue that is not present in production, create or identify the issue and add the `DeployBlockerCash` label.

Deploy blockers are added to the open staging checklist. Production promotion should not proceed until blockers are resolved or explicitly checked off.

### Production is triggered by closing StagingDeployCash

When the staging candidate is ready:

1. Check all required checklist boxes.
2. Add a final comment starting with `:shipit:`.
3. Close the `StagingDeployCash` issue.

Closing a valid checklist promotes `staging -> production`, which triggers the production deploy. The release workflow then creates a new patch version on `master` and starts the next staging cycle.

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

### I want an internal iOS or closed Android build

Merge a PR to `master`.

If checks pass and staging is unlocked, the workflows automatically:

1. bump the build version
2. promote `master -> staging`
3. deploy iOS to TestFlight internal testing
4. deploy Android to closed beta
5. create or update the `StagingDeployCash` issue

The web app is deployed too: a push to `staging` or `production` also runs `deployWeb.yml`.

### I want to freeze the current staging candidate

Open the current `StagingDeployCash` issue and add:

```text
🔐 LockCashDeploys 🔐
```

The lock workflow waits for active staging deploys to finish, then comments that internal QA can begin.

### I found a blocker on staging

Create or reuse a GitHub issue, label it:

```text
DeployBlockerCash
```

The deploy checklist should be updated with the blocker. Do not close the checklist until the blocker is resolved or explicitly accepted.

### I want to promote to production

Use the open `StagingDeployCash` issue:

1. Verify iOS and Android builds.
2. Check all PRs, blockers, and verification boxes.
3. Add a final `:shipit:` comment.
4. Close the issue.

If validation passes, the workflows promote `staging -> production`.

### I need a hotfix or cherry-pick

Trigger the [cherryPick workflow](../../.github/workflows/cherryPick.yml) manually from the GitHub Actions UI:

1. Go to **Actions → Cherry-pick a pull request → Run workflow**.
2. Paste the full URL of the already-merged PR.
3. Choose `staging` or `production` as the target.

The workflow bumps the version, cherry-picks the PR, and pushes the target branch, which triggers the normal branch-driven deploy. If there are conflicts, it opens a conflict-resolution PR instead and notifies Discord.

For a **production** cherry-pick, the workflow also automatically bumps staging to the next patch version afterwards, so staging stays ahead of the App Store / Play Store version.

### I want to ship Android to Play production on its own

`:shipit:` ships Android through the production deploy, which first completes any rollout still in progress on Play production (unless Crashlytics blocks it) and then promotes the internal build as a 1% staged rollout with `fastlane android production`. `scripts/play.mjs promote` covers the rest: shipping Android without `:shipit:` (while iOS is in review, say), attaching release notes, and ramping or completing a rollout. To ship straight from the internal track:

```bash
node scripts/play.mjs promote --version-code 1001000008
```

#### Why `:shipit:` has to wait while iOS is in review

Closing the `StagingDeployCash` issue with `:shipit:` pushes `production`, and the same deploy runs `fastlane ios production`. That lane calls `deliver` with a newer build number and `reject_if_possible: true`, which **pulls back any iOS version that's waiting for or in App Review** and resubmits. Review then starts again from scratch.

So while an iOS version is in review (for example one submitted by hand with `node scripts/asc.mjs submit`), don't close the checklist. Ship Android with the steps below, and resume the normal `:shipit:` cycle once iOS is approved. Check the iOS state with `node scripts/asc.mjs status`.

#### Steps

1. **See what's on internal.** `node scripts/play.mjs status` prints every track with its version codes decoded (`1001000008 = 1.0.0-8`). Pick the code on internal that you want to ship. A later staging deploy replaces the internal release, so either ship before the next one or add `🔐 LockCashDeploys 🔐` to hold staging while you do.
2. **Write the release notes.** Put one file per Play language in `fastlane/play-release-notes/<MAJOR.MINOR.PATCH>/` (`en-US.txt`, `cs-CZ.txt`), each 500 characters at most. The `release-notes` skill drafts them against the last Play production (or open-testing) release. `promote` picks this folder up by version; `--notes-dir <dir>` overrides it.
3. **Dry run.** `node scripts/play.mjs promote --version-code <code>` (the code, `1001000008`, or the version it decodes to, `1.0.0-8`) opens an edit, sets the production release, has Play validate it, prints what the track would hold, and throws the edit away. It checks that the code is on internal and fails on notes over the limit.
4. **Ship.** Run the same command with `--yes` to commit the edit. For a staged rollout, add `--rollout 0.01` (1% of users, where `:shipit:` starts); the nightly bumper takes it from there, or run it again with a higher fraction, or without `--rollout` for everyone.
5. **Publish if Managed publishing is on.** Committed changes go to Google review, and with Managed publishing on they're held after review until you click publish in Play Console under **Publishing overview**. A first production release can take several days to review.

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

A `:shipit:` release carries no release notes, because the lane skips changelogs. `promote` accepts a code that's already rolling out on the target track, even after a staging deploy has replaced internal, so notes can be attached at any fraction:

```bash
# attach notes from fastlane/play-release-notes/<version>/ and stay at 1%
node scripts/play.mjs promote --version-code 1.0.0-9 --rollout 0.01 --yes
# widen to half of users right away
node scripts/play.mjs promote --version-code 1.0.0-9 --rollout 0.5 --yes
```

Both `ramp` and a `promote` ramp keep the notes already on the release unless that version's notes folder exists. Drop `--yes` for a dry run first. With Managed publishing on, each committed change waits under **Publishing overview** until you publish it.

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

### preDeploy

Runs after code is pushed to `master`.

Responsibilities:

- run CI gates
- check whether staging is locked
- check whether the merged PR changes the app
- create a new `BUILD` version when deployable
- promote `master -> staging`
- comment on deferred PRs when staging is locked

### createNewVersion

Creates the next app version and updates native version files.

Inputs:

- `BUILD`
- `PATCH`
- `MINOR`
- `MAJOR`

Normal release cycles mostly use `BUILD` and `PATCH`.

### updateProtectedBranch

Reusable branch-promotion workflow.

Behavior:

- `TARGET_BRANCH=staging`: force-update `staging` from `master`
- `TARGET_BRANCH=production`: force-update `production` from `staging`

### deploy

Runs on pushes to `staging` or `production`.

On `staging`:

- build/upload iOS to TestFlight internal testing
- build/upload Android to closed beta
- create or update the staging GitHub prerelease/artifacts
- create or update the deploy checklist

On `production`:

- submit the iOS build (already on TestFlight from staging) for App Store review
- ask Crashlytics about the previous Play production rollout and complete it unless the gate blocks, then promote Android from internal to Play production as a 1% staged rollout
- create or update the production GitHub release/artifacts

A production deploy that fails in `prep`, and a failed production web deploy (`deployWeb.yml`), post to the `#alerts` Discord channel. See [Failure alerts](../../.github/workflows/README.md#failure-alerts).

### createDeployChecklist

Creates or updates the `StagingDeployCash` issue for the current staging release candidate.

If a checklist is open, it updates that checklist and preserves checked state. If the latest checklist is closed, it creates a new one.

### androidRolloutBumper

Runs at midnight UTC every day (and on demand).

Behavior (see [Ramping a staged rollout](#ramping-a-staged-rollout)):

- read the Play production track, and do nothing when no rollout is in progress or it is halted
- ask Crashlytics about the build rolling out (`node scripts/crashlytics.mjs gate`)
- on a pass, move it one step up the 1, 2, 5, 10, 20, 50, 100% curve (`node scripts/play.mjs ramp --yes`)
- on a block, halt it and open a deploy blocker
- when Crashlytics can't be read, leave it where it is
- announce a block, an unreadable gate or a failure in Discord
- `DRY_RUN` reports what it would do and changes nothing

### lockDeploys

Runs when the `🔐 LockCashDeploys 🔐` label is added to the open `StagingDeployCash` issue.

Behavior:

- wait for active staging deploys to finish
- comment that internal QA can begin
- keep staging frozen until the issue is unlocked or completed

### finishReleaseCycle

Runs when a `StagingDeployCash` issue is closed.

Behavior:

- validate deployer permission
- require all checkboxes to be checked
- require the final `:shipit:` comment
- reopen the issue if validation fails
- promote `staging -> production` if validation succeeds
- create a new `PATCH` version and start the next staging cycle

### cherryPick

Manual `workflow_dispatch` for deploying a specific already-merged PR directly to `staging` or `production`, bypassing the normal release cycle.

**Inputs:**

| Input              | Required | Description                                     |
| ------------------ | -------- | ----------------------------------------------- |
| `PULL_REQUEST_URL` | Yes      | Full URL of the merged Kiroku PR to cherry-pick |
| `TARGET`           | Yes      | `staging` or `production`                       |

**What it does:**

1. Validates the actor has write/admin access and the PR is merged into `PetrCala/Kiroku`.
2. Creates a new version via `createNewVersion`:
   - `TARGET=staging` → `BUILD` bump (e.g. `0.3.11-5 → 0.3.11-6`)
   - `TARGET=production` → `PATCH` bump (e.g. `0.3.11-6 → 0.3.12-0`)
3. Cherry-picks the version bump commit and the PR's merge commit onto the target branch.
4. Pushes the target branch, triggering the normal `deploy` workflow.
5. Labels the original PR `CP Staging` or `CP Production`.
6. Notifies Discord on success, conflict, or failure.

**Conflict handling:** if the cherry-pick cannot be applied cleanly, the workflow creates a conflict-resolution branch and opens a PR against the target branch with step-by-step manual resolution instructions. Discord is notified with a link to the conflict PR.

**Post-production staging sync:** after a successful production cherry-pick, the workflow automatically performs a second `PATCH` bump on `master` and cherry-picks it to `staging`. This keeps staging's version strictly higher than production, which is required to submit new builds to the App Store and Play Store.

### testBuild

Builds ad-hoc PR apps for manual testing before merge. This is separate from the release cycle.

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
