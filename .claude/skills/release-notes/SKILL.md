---
name: release-notes
description: Generate store-facing "What's New" release notes for Kiroku by comparing the last publicly shipped version on each store (App Store / Google Play) against current master. Use whenever the user wants release notes, what's-new text, a store changelog, copy for promoting a build to public release, or a user-facing summary of what changed since some version, for either or both platforms. For a release that goes to the App Store it also writes the notes the app itself shows (src/libs/WhatsNew/notes) and drafts the line for the notification bell. Trigger even on loose phrasing like "we're pushing to the Play Store, write the notes" or "what's new since 0.3.13?". Not for the automated CI TestFlight changelog (scripts/generateReleaseNotes.sh owns that).
---

# Release Notes

Produce paste-ready store release notes ("What's New") per platform and locale by summarizing every user-visible change between the last publicly shipped version and the release being shipped (usually current master). When the notes are for a version that's going to the App Store, the same pass writes the app's own notes from them (Steps 3 to 5).

The two stores almost always have **different baselines**: Google Play production lags the App Store, sometimes by several minor versions. Treat each platform as its own comparison with its own notes. The deliverable is text in the final response, formatted per the template below, so that Petr can read it. For a version that's being released there is a second one: a PR with the files that text ships from, [merged before the version's last staging build](#the-pr-and-when-it-has-to-be-merged).

## Inputs

You need, per requested platform, the last **publicly available** version:

- **iOS**: if the user doesn't supply it, read it live: `node scripts/asc.mjs status` and take the version in `READY_FOR_SALE` state.
- **Android**: if the user doesn't supply it, read it live: `node scripts/play.mjs status` and take the production track's `completed` release (each version code is printed with the internal version it decodes to). It signs in through the user's gcloud login (see "Play access without a key" in `contributingGuides/philosophies/DEPLOYING.md`), or else decrypts the old service-account key and prompts for `LARGE_SECRET_PASSPHRASE`, so let the user run it when gcloud refuses and the passphrase isn't at hand. If they only know the minor (for example "0.3.10-something"), pass the bare minor to the script. It resolves to that minor's last build, and you must state that assumption next to the output so the user can correct it.

> **The version string is not the baseline.** A version ships from one specific build, and work keeps landing on that version afterwards. `status` also prints the review submissions with their `submittedDate`: the shipped build is the one attached to the `COMPLETE`/approved submission, so the baseline commit is the last release bump before that date. This bit us on 1.0.2: `collect_changes.sh 1.0.0` resolved to 1.0.0-53 (2026-09-17) while the App Store was actually serving 1.0.0-28 (2026-09-14), and three days of finished features (the live Home card, friend invite links, offline catch-up) got announced as new in notes for a release that already contained them. When the resolved build and the shipped build can differ, say so under the platform heading and let the user correct it.

Version format mapping: the App Store displays `0.3.13.1`, which is internal version `0.3.13-1` (the deploy converts dashes to dots for iOS). The script accepts either form.

The "to" side defaults to `master`. Run `git fetch origin master:master` first if the local ref may be stale (or pass `origin/master` explicitly).

## Step 1: Collect the changes

```bash
bash .claude/skills/release-notes/scripts/collect_changes.sh <from-version> [<to-ref>]
```

The script resolves the version to a commit (release tags only exist as `X-N-staging` and old ones get pruned, so it anchors on the version-bump commit messages: `chore: release X-N` for the current era, `Version update: X-N` for releases up to ~0.3.11), then prints a header (resolved span, commit counts) followed by the commit subjects oldest-first, with release bumps, merges, deps, CI, docs, and test noise already filtered out.

If resolution fails (very old or rewritten history), find the commit by hand via `git log -S '"version": "X.Y.Z' -- package.json` and pass questions back to the user only if that also fails.

## Step 2: Write the notes

Work from the subject list, but write for a store visitor, not a developer:

- **User-visible changes only.** Skip refactors, tooling, and internal fixes that survived the filter. A fix earns a mention only if a user could have hit the bug.
- **Group thematically.** A multi-minor span (typical for Android) can contain hundreds of commits; collapse them into roughly 4 to 7 themes ("Redesigned navigation", "Faster startup", "Live session improvements"), each one short line. Lead with the change a user would notice first.
- **Cap the bullets:** 8 for the App Store, 6 for Google Play. Hitting the cap means merging themes, not writing tighter.
- **No bullet may be a commit subject in a costume.** "Session tiles are announced as buttons by screen readers" is a changelog line: true, shipped, and useless to someone deciding whether to update. Ask what the reader would notice on their next night out. If the answer is nothing, cut it.
- **Plain language.** No commit references, no PR numbers, no library names, no jargon. "Fixed a crash when editing a session" beats "fix(session): guard undefined drinks".
- **Voice.** Read `contributingGuides/COPY_VOICE.md` before drafting, its "The sound of it" and "Shapes we don't write" sections in particular. Release notes are a playful moment, but playful means a line that earns itself, not a pleasing rhythm. Concretely:
  - **The opener is a sentence with a verb,** in second person, naming what the reader does or sees. Not a noun phrase, not two phrases balanced on a comma, and never a claim that the release is good. "Photos on your sessions, and a session page worth opening" is the failure mode; "Take a photo on the night out, and it stays with the session" is the fix.
  - **No UI vocabulary.** Write "when you add a round", not "the quick-add row". The guide has the full table.
  - **No em-dashes** anywhere, in any locale (repo copy rule). Bullets start with a dash and a capital letter.
- **Don't leak unreleased plans.** Only describe what is actually in the target ref, and [on in production](#features-that-are-off-in-production).
- **Keep the App Store text within the app's limits,** in both languages, because the app shows the same words (Step 3): at most 110 characters a bullet with no full stop at the end, and at most 140 for the opener, or 100 if you think the release is a big one (Step 4).

Produce every set of notes in **both locales: `en-US` and `cs`**. Write the Czech yourself following the voice and glossary in `src/languages/context/cs_cz.md`. These are marketing copy, not UI strings, so the `translate` skill machinery (en.ts keys) does not apply.

### Features that are off in production

Merged code can still be off for everybody but the testers. Look a feature up before you write about it:

```bash
DB=https://alcohol-tracker-db-default-rtdb.europe-west1.firebasedatabase.app
# the remote overrides, which beat everything else
curl -fsS "$DB/config/feature_flags.json"
# flags that only a share of accounts has ("null" means none)
curl -fsS "$DB/config/experiments.json"
# what the build does where there's no override
git fetch origin
git show origin/master:src/CONST.ts | sed -n '/^  FEATURES: {/,/^  },/p'
```

- An override wins in every build, whether it says `true` or `false`. A flag without one has its value from `FEATURES`. The comment above a flag says which others it needs.
- `INTERNAL_BUILD_FEATURES` counts for TestFlight and Play internal installs only. Seeing a feature there doesn't mean the stores have it.
- A flag in a running experiment isn't on for everyone, so treat it as off.
- What counts is the day of the release. Ask Petr about anything he means to switch on or off with it.

The store text never mentions a feature that's off. The app's notes leave it out too, or give its line a `flag` (Step 3).

## Step 3: Write the app's notes

The app shows every version's notes on a page in Settings > About, and a big release's once on a screen of its own ([`docs/whats-new.md`](../../../docs/whats-new.md), sections 5 and 6). None of it shows until the `WHATS_NEW` flag is on. Write the file for every version all the same, because the page lists past versions too.

Do this for a version that goes to the App Store. One that goes only to Google Play gets no App Store files and no notes file: the test wants both or neither, and the next App Store notes cover its changes.

1. **Find the version:** `git fetch origin`, then `git show origin/master:package.json | grep '"version"'`, without the build number. Closing a version's checklist moves master on to the next one, and from then on it's too late for the closed one. If you were asked for another version than master's, say so before you write anything.
2. **Save the store texts:** the App Store's to `fastlane/appstore-release-notes/<version>/en-US.txt` and `cs.txt`, Google Play's to `fastlane/play-release-notes/<version>/en-US.txt` and `cs-CZ.txt`.
3. **Write `src/libs/WhatsNew/notes/<version>.ts`** from the App Store text, word for word, in both languages. The newest file in that folder is the pattern for the shape only: `opens` starts as `false` every time, and a `flag` or `picture` isn't carried over.

   | Field      | What goes in                                                                                                                                                                                                 |
   | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
   | `date`     | The day the release is meant for. Today, unless Petr named another.                                                                                                                                          |
   | `opens`    | `false`, until Petr has said the release is big (Step 4).                                                                                                                                                    |
   | `headline` | Everything above the first bullet.                                                                                                                                                                           |
   | `items`    | The bullets, in order, without the dash. English and Czech bullets have to be about the same thing, line by line.                                                                                            |
   | `icon`     | A name from [`icons.ts`](../../../src/libs/WhatsNew/icons.ts) for what the line is about, each at most once in a release. Where none fits, take the nearest or `star`. Don't add icons as part of the notes. |
   | `flag`     | On a line, the `CONST.FEATURES` key of a feature that isn't on for everyone, or is on only through an override. The line shows while the flag is on.                                                         |

4. **List it** in `notes/index.ts`: import it and put it first in `RELEASE_NOTES`.
5. **Run the tests** that hold the limits:

   ```bash
   bun test __tests__/unit/WhatsNew/notes.test.ts
   bun test __tests__/unit/CopyVoice.test.ts
   ```

The limits: a headline of at most 140 characters, or 100 where the notes open. 1 to 8 lines, the ones with a `flag` included, each at most 110 characters with no full stop at the end. Both languages, no em or en dashes, an icon from the list, a flag that exists. From 1.0.8 on, App Store notes without a notes file fail the test, and so does a notes file without App Store notes. So the two always arrive in one PR.

Three kinds of bullet don't go over as they are:

- **Over 110 characters in either language.** Shorten the store's bullet and use the new words in both places.
- **True on one platform only,** such as the Apple Watch or an Android fix. Leave it out, and say so in a comment above `const notes`, as `1.0.7.ts` does. One file serves iPhone, Android and the web. Where the text doesn't tell, look at the commits behind it. If the opener is about one platform, take Google Play's for the headline when that one is true everywhere. If that leaves no headline or no line at all, ask Petr.
- **About a feature that's off.** It isn't in the store text. Leave it out here too, or add it as a line with a `flag` when it's due to come on soon.

## Step 4: Say whether it's a big release

A big release opens its notes over Home by itself, once per account. Expect a few a year. Say whether you think this one is, and why in a sentence. Something new to do on a night out with friends can be big. Fixes and polish aren't.

**Petr decides.** Never set `opens: true` on your own judgement: the file says `false` until he has said yes for this version. Ask before the PR is merged, because changing it later takes another staging build. Without an answer it ships as `false`.

When he has said yes:

- Set `opens: true`, and get the headline down to 100 characters in both languages. Change the store's opener with it, so that the two stay the same.
- Ask whether the feature the release is about will be switched on with the release or some time after it. If so, put that feature's `flag` on the notes themselves, next to `opens`, and the screen waits until the feature is on. The page in Settings doesn't wait: it shows the headline from the first day. So tell Petr if the headline promises something people can't find yet.
- `picture` is optional, and the screen works without one. A picture is a component that somebody builds ([`docs/whats-new.md`](../../../docs/whats-new.md), 8.2), not something to make up here. Use a name only if `WhatsNewPicture` in `types.ts` has it and it shows this release's feature. If a new one would help, tell Petr: it's a PR of its own, and has to be in the same staging build.

## Step 5: Draft the line for the bell

One release, one place. A big release has its screen and gets no line, and a release with fixes only gets none either. For one in between with something worth telling, draft one line in both languages, at most 300 characters each. Draft it too when you think the release is big but Petr hasn't decided, and drop it if he says yes. It names the version and the one thing worth knowing:

> New in 1.0.7: your sessions list has a search. Tap to see everything that's new.
>
> Novinky ve verzi 1.0.7: ve svých relacích teď můžete hledat. Klepněte a uvidíte všechno, co je nového.

Give it as the body for `POST /v1/admin/announcements` ([`docs/notifications.md`](../../../docs/notifications.md), 4.4). `minVersion` is the release's own version, and keeps the line from people whose app doesn't have the notes yet. The route spells it that way; the stored field in that document is `min_version`:

```json
{
  "text": {"en": "...", "cs": "..."},
  "path": "settings/about/whats-new",
  "minVersion": "1.0.7"
}
```

Petr publishes it himself, once the release is out. Don't publish it, and don't draft one while `NOTIFICATION_BELL` or `WHATS_NEW` is off in production: there's no bell to show it in, or no page to open.

## Store constraints

| Store                    | Limit per locale | Aim for                            |
| ------------------------ | ---------------- | ---------------------------------- |
| Google Play release note | 500 chars, hard  | 350 to 480 chars                   |
| App Store "What's New"   | 4000 chars       | under 1200 chars                   |
| TestFlight changelog     | 4000 chars       | reuse the App Store text if needed |

For Google Play, print the character count next to each locale block; exceeding 500 makes the console reject the paste.

## Output format

ALWAYS use this template in the final response:

```markdown
## Android (Google Play): 0.3.10-25 -> 0.3.15-95

### en-US (412/500 chars)

- ...

### cs (438/500 chars)

- ...

## iOS (App Store): 0.3.13.1 -> 0.3.15-95

### en-US

- ...

### cs

- ...

## In the app (What's new): 1.0.8

- **Big release:** I think it is / isn't, because ... The file says `opens: false` until Petr decides (or: `opens: true` / `false`, as Petr decided)
- **Left out or behind a flag:** ...
- **Line for the bell:** the JSON, or why there is none
- **PR:** the link, and whether the tests pass
```

Drop the last block when Step 3 doesn't apply. State any baseline assumption (for example a bare minor resolved to its last build) directly under the platform heading.

## Where the text goes (and does not go)

- **The app**: `src/libs/WhatsNew/notes/<version>.ts` (Step 3). It reaches people inside the build and nowhere else.
- **Google Play**: the production deploy sends no changelog for the version it ships (`skip_upload_changelogs: true` in the Fastfile). Save each locale to `fastlane/play-release-notes/<MAJOR.MINOR.PATCH>/<play-language>.txt` (`en-US.txt`, `cs-CZ.txt`). `node scripts/play.mjs promote` sends them with the release. During a staged rollout the nightly ramp sends the ones on `master` by itself, over any text edited in the Play Console.
- **App Store**: `fastlane/appstore-release-notes/<MAJOR.MINOR.PATCH>/` (`en-US.txt`, `cs.txt`). Nobody pastes it: closing the checklist runs `fastlane ios production`, which reads the folder from the commit being shipped and submits the text to Apple for review with the build. It skips that, and the deploy stays green, while Apple already has this version, another one is in review or approved but not released, or any review submission is open. Without the folder, English gets the auto-generated `TESTFLIGHT_CHANGELOG` and Czech the welcome text in `fastlane/metadata/cs/release_notes.txt`. Do not edit `fastlane/metadata/*/release_notes.txt` as a delivery mechanism: the files in the version's folder win over it.

### The PR, and when it has to be merged

The store files and the app's notes go in one PR, merged **before the version's last staging build**. Just before the checklist is closed is too late. The production deploy ships the builds staging uploaded, and takes the App Store text from the same commit, so what's merged after it reaches neither the app nor Apple. Changing either one later takes another staging build. Only Google Play's text can wait: `play.mjs` reads it from the checkout it runs in when it promotes or ramps.

Have Petr read the texts before the PR is merged. After that nobody is asked again: closing the checklist sends the App Store text to Apple. [`DEPLOYING.md`](../../../contributingGuides/philosophies/DEPLOYING.md#the-release-notes-have-to-be-in-the-last-staging-build) has the whole order and how to check it.

## Relationship to the CI script

`scripts/generateReleaseNotes.sh` is the automated, single-release-hop TestFlight note (previous tag to HEAD, Haiku, 300 chars). It serves a different cadence and stays as is. If you change commit-filtering rules here or there, keep the two consistent.
