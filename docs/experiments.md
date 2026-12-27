# Experiments, product events and reading the results

Three pieces that let Kiroku try a change on some accounts and find out honestly what it did:

1. **Experiments**: a feature flag that is on for one share of accounts and off for the rest, the same way every time for the same account.
2. **Product events**: a short, closed list of things that happen in the app and that the server can't see for itself.
3. **The analysis skill**: `.claude/skills/product-analysis`, which pulls data read-only, filters it, and reads out an experiment together with what it could and couldn't have detected.

What there was before: a flag was on or off for everybody on a build (`contributingGuides/FEATURE_FLAGS.md`), with no way to give it to one account in ten. A remote `true` also switches the flag on in every older build that knows its name, finished or not. Nothing counted what happens in the app; Crashlytics and Performance only say whether it crashed or was slow.

---

## 1. Decisions

| #   | Decision               | Choice                                                                                                                                                           |
| --- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E1  | What an experiment is  | **A feature flag with a share.** Same names, same `useFeatureFlag`. No second system to learn, and any staged rollout is an experiment with a holdout.           |
| E2  | How many variants      | **Two: control (flag off) and treatment (flag on).** Every extra variant splits the same people thinner.                                                         |
| E3  | Who decides the group  | **A hash of the experiment's id and the account id**, worked out where it's needed: app, server and skill use the same few lines. Nothing is stored per account. |
| E4  | Where it's switched    | **`config/experiments/<FLAG>`**, next to the flag overrides, through admin routes in kiroku-api, broadcast live like they are.                                   |
| E5  | Kill switch            | **Two of them.** Stopping the experiment gives everybody the build's default. A remote `false` on the flag beats the experiment, as it beats everything today.   |
| E6  | Old builds             | **Never affected.** They don't read `config/experiments`, and every entry names the first version it applies to.                                                 |
| E7  | Testers                | **Not in experiments.** TestFlight and Play internal installs keep their own defaults.                                                                           |
| E8  | Which flags            | **Only flags listed as ready** in `CONST.EXPERIMENT_READY_FLAGS`. A typo in an admin call can't split a flag that decides how data is written.                   |
| E9  | Exposure               | **Logged where the two groups first differ, in both groups.**                                                                                                    |
| E10 | Product events         | **Six, from a closed list, no free text, no amounts, no drink types, no places, no ids of a person, a session or a drink.**                                      |
| E11 | Consent for events     | **Off until the person switches it on** in Settings > Privacy. The server checks the setting too.                                                                |
| E12 | Results without events | **Possible.** The group can be worked out for any account and the outcome is in the sessions already stored, so an experiment reads out with events off.         |
| E13 | Transport              | **Outside the write queue.** An event never waits in front of a drink, never signs anybody out and never raises an alert.                                        |
| E14 | What counts as better  | **How well people keep their log, never how much they drink.** Drinks per logged night are watched as a safety check and can only count against a change.        |
| E15 | Everything ships dark  | **Two flags, `EXPERIMENTS` and `PRODUCT_EVENTS`, off in every build.**                                                                                           |

All of these are proposals until Petr confirms them; the ones that need a real choice from him are in §9.

---

## 2. Experiments

### 2.1 The entry

`config/experiments/<FLAG>` in the Realtime Database:

```ts
type Experiment = {
  /** Names this run and seeds the split. A new run gets a new id, and with it a fresh split. */
  id: string; // /^[a-z][a-z0-9_]{0,39}$/
  status: 'running' | 'stopped';
  /** Share of accounts with the flag on, in percent: 0 to 100, at most two decimals */
  treatment: number;
  /** First app version that takes part, without a build number: "1.0.6" */
  min_version: string;
  /** When it started (ms) */
  started_at: number;
  /** When it's meant to end (ms), fixed at the start. Nothing happens by itself then: it's what the readout holds the experiment to. */
  planned_end_at: number;
  /** Every share it has had, oldest first, the first one included */
  steps: Array<{at: number; treatment: number}>;
  /** Set once if the two groups traded places (§2.6) */
  swapped_at?: number;
  /** When it was stopped (ms) */
  stopped_at?: number;
};
```

`config` is public: it's readable without signing in, and goes out whole on a public channel with a size limit of about 10 KB per message. So an id says nothing that shouldn't be read by a stranger, and at most ten entries exist at once.

### 2.2 The split

```ts
function experimentBucket(id: string, accountId: string): number {
  const text = `${id}:${accountId}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return (hash >>> 0) % 10000;
}
```

An account is in the treatment group when its bucket is below `Math.round(treatment * 100)`. It's FNV-1a with murmur3's final mix: a few synchronous lines that run the same in the app, on the server and in the skill. Over 200,000 random account ids the buckets come out even, and two ids that differ in one character give unrelated splits.

- **Raising the share only adds people.** Whoever had the feature keeps it.
- **Same account, same group**, on every device, offline, after a reinstall.
- **Two experiments at once are independent**, because the id is part of the hash.

The app, the server and the skill are all tested against these:

| id             | account id                     | bucket |
| -------------- | ------------------------------ | ------ |
| `feed_2027_01` | `AbCdEfGhIjKlMnOpQrStUvWxYz01` | 9186   |
| `feed_2027_02` | `AbCdEfGhIjKlMnOpQrStUvWxYz01` | 2617   |
| `feed_2027_01` | `zzzzzzzzzzzzzzzzzzzzzzzzzzzz` | 7201   |
| `feed_2027_01` | `0000000000000000000000000000` | 8840   |
| `aa_check_1`   | `AbCdEfGhIjKlMnOpQrStUvWxYz01` | 479    |
| `aa_check_1`   | `k3Jd8sPq1LmZx7VbN5cR2tYw9HgF` | 5851   |
| `a`            | (empty)                        | 1946   |
| `a`            | `b`                            | 9259   |

### 2.3 What a flag resolves to

First match wins:

1. The e2e and dev override, in development builds only, and only for code that asks through `isEnabled`, as today.
2. A remote boolean at `config/feature_flags/<FLAG>`.
3. **An experiment**, when all of these hold: `EXPERIMENTS` is on, the flag is in `CONST.EXPERIMENT_READY_FLAGS`, the entry is well formed and `running`, somebody is signed in, this isn't an internal test install, and the app's version is at least `min_version`. Treatment reads `true`, control reads `false`.
4. The internal default, on an internal test install.
5. The compile-time default.

An entry that is malformed in a field the app uses counts as absent. Fields the app doesn't use (the dates, the steps) are ignored, so the server can add to an entry without older apps dropping out. `EXPERIMENTS` and `PRODUCT_EVENTS` themselves can't be experimented on.

`useFeatureFlag` re-renders when any of this changes, so stopping an experiment takes effect on screen, as a kill switch does today. Signed out there's no account and so no group: screens before sign-in can't be experimented on. On an internal install the check for "is this a test install" answers a moment after launch, and until then it counts as a store install, as with the flag defaults.

### 2.4 Exposure

`useExperimentExposure('FLAG')` goes in the screen that shows the difference, next to `useFeatureFlag('FLAG')`, and **has to run in both groups**. It counts once that screen is in front. Logging it only where the new thing is drawn is the classic mistake: it compares people who saw something with people who never came near it. It records `experiment_exposed` once per app run for an account and an experiment, and nothing at all when the flag isn't decided by an experiment.

It sharpens a result by leaving out accounts that never reached the place that differs. It's not required for one (E12).

### 2.5 Admin routes

In kiroku-api, behind the same admin check as the flag overrides. Each change broadcasts the new config and logs one line.

| Route                                    | What it does                                                                                                                                                                                                |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/admin/experiments`              | Every entry, each with `overridden: true` when a remote boolean on the same flag is masking it.                                                                                                             |
| `PUT /v1/admin/experiments/<FLAG>`       | `{id, treatment, min_version, weeks}`. Starts one, or raises the share of the one that's running. `weeks` (1 to 26, whole) sets the planned end; it's needed at the start and can be left out when raising. |
| `POST /v1/admin/experiments/<FLAG>/swap` | Trades the groups, once (§2.6).                                                                                                                                                                             |
| `POST /v1/admin/experiments/<FLAG>/stop` | Everybody goes back to the build's default. The entry stays, so it can be read out.                                                                                                                         |
| `DELETE /v1/admin/experiments/<FLAG>`    | Removes a stopped one, or one the server can't read.                                                                                                                                                        |

The routes refuse, with a 409, what would spoil a result: lowering the share, changing `min_version` or moving the planned end while running, starting a different id over a running one, reusing the id of a stopped one, swapping after the share was raised, raising it after a swap, swapping twice, swapping a stopped one, deleting one that's running, an eleventh share in one ramp, and an eleventh entry. A stopped entry can be started over with a new id, which replaces its dates and shares, so it's read out first.

The server can ask which group an account is in (`src/lib/experiments.ts`). It doesn't know the app's version, so it answers "which group", not "is the feature on in that person's app".

### 2.6 Trading places

The design that needs the fewest people is to give everybody both versions, one after the other, and compare each person with themselves. `swap` does that: after it, whoever had the feature loses it and the other half gets it, under the same id. It suits things that can be taken away without harm and leave no habit behind, such as a layout. It doesn't suit onboarding, or anything a person learns once.

---

## 3. Product events

### 3.1 The list

Each one is there because of a question the server can't answer.

| Event                 | Properties                                                                  | The question                                                                      |
| --------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `experiment_exposed`  | `flag`, `experiment` (the id), `group`: `control`, `treatment`              | Who reached the place that differs?                                               |
| `app_opened`          | `start`: `cold`, `resume`                                                   | Who opens Kiroku without logging anything? On which version?                      |
| `tab_viewed`          | `tab`: `home`, `friends`, `statistics`, `settings`                          | Are the parts we build looked at?                                                 |
| `logging_opened`      | `mode`: `live`, `past`                                                      | How often does somebody set out to log?                                           |
| `logging_first_drink` | `mode`, `seconds` from opening, whole, 0 to 3600                            | **Is the first drink still quick to add?** The safety check for every experiment. |
| `logging_finished`    | `mode`, `outcome`: `saved`, `discarded`, `seconds` from opening, 0 to 86400 | How often is it given up?                                                         |

- `resume` counts when the app was in the background for at least 30 minutes. `tab_viewed` counts a change of tab, and the first tab of a run.
- `saved` means the person saved it, not that it has reached the server. The logging events cover sessions started in this run of the app on this device. Reopening a stored session isn't "opened", and the watch writes to the server by itself.
- Adding an event means adding it to the list in both repos, with its question in this table. A property is one of a few fixed words, a flag name, an experiment id, or a whole number in a range. Nothing else fits the types, and the server drops whatever doesn't match.

### 3.2 On the way out

- `ProductEvents.log(name, properties)` does nothing unless `PRODUCT_EVENTS` is on, the person has switched the setting on, and somebody is signed in. In the first moments of a launch, before the stored answers to those are read, an event is held in memory and then kept or thrown away. It never throws.
- Events wait in memory and leave in batches: 10 seconds after the first one waiting, when 25 have come in, and when the app goes to the background. What hasn't left is saved on the device when the app goes to the background and after a failed try (at most 200; the oldest go first, exposures last), and tried again after the next event or the next time the app comes to the front. A crash in between loses a few events, never a drink.
- Nothing is sent while the person's yes is itself still waiting to reach the server, which would throw the events away.
- They're sent by a plain request beside the API layer, not by `API.write`. The write queue sends in order, so a stuck event would hold up a drink. The shared request layer signs out on a 401 and raises an alert on a 400, and neither belongs to a counter.
- A network error, a 401, a 408, a 429 or a 5xx keeps the batch. So does a 200 whose `jsonCode` is 407: that's how the server answers an expired token. Any other refusal drops it.
- Signing out or switching the setting off throws away what's waiting. Switching it on counts from that moment: nothing that happened before is sent.
- On web nothing is saved on the device, since two open tabs would share it. What hasn't left when the tab closes is lost.

### 3.3 The route

`POST /v1/events`, signed in:

```ts
type EventsRequest = {
  app_version: string; // "1.0.6-3"
  device_platform: 'ios' | 'android' | 'web';
  install: 'store' | 'internal' | 'adhoc' | 'dev';
  /** 1 to 50 */
  events: Array<{
    /** Random, made on the device. The same event sent twice is counted once. */
    id: string; // /^[A-Za-z0-9-]{8,40}$/
    name: string;
    /** How long ago it happened, by the device's clock, when the batch left (ms) */
    age_ms: number;
    props: Record<string, string | number>;
  }>;
};
```

- The answer is the usual envelope with an empty `onyxData`. A request that isn't this shape gets a 400. A single event that isn't on the list is dropped and the rest are kept, so a new app can talk to an older server.
- The server reads the person's setting first. If it isn't on, nothing is logged.
- An age instead of a time keeps a wrong device clock out of the data. Older than 30 days is dropped.
- At most 30 requests a minute per account.
- For `experiment_exposed` the server works out the group itself and logs whether it agrees. Within a minute of a change it may not, since both sides hold on to the entry for a moment.
- An exposure that names an experiment the server doesn't have, running or stopped, is dropped: both names are text a client could choose. So exposures still waiting on a device are lost once the entry is deleted or started over, one more reason to read it out first.
- The logged event id is a hash of the one that was sent, because that one is text a client could choose.

### 3.4 Where they're kept

Each event is one structured line in Cloud Logging, `product_event`, with the shortened hash of the account id that request lines already carry. No raw id. Lines are copied to a log bucket of their own, `product-events`, that keeps them 180 days; the default is 30, less than one experiment takes.

- **Not the Realtime Database**: it's backed up whole, and copies outlive the data.
- **Not an analytics SDK**: a native dependency on both platforms, a third party that learns how somebody uses a drinking log, and nothing here needs it.
- A closed account's lines can't be picked out and erased, they expire. Once the account is gone nothing is left that links the hash to a person, except in backups until those expire.

---

## 4. Privacy

- **Asking first.** Czech law (§ 89(3) of the Electronic Communications Act, from Article 5(3) of the ePrivacy Directive) asks for consent before an app sends usage data that the service itself doesn't need, with no exception for a company's own statistics. When somebody uses a drinking log is also close enough to health data to treat it as that. A switch that starts off, says plainly what it sends, and is obeyed on both ends answers both. This is a reading of the law, not legal advice.
- **The cost.** Most people never touch a setting, so events will come from a minority who chose to. Rates from events describe those people. Experiment results don't depend on them (E12).
- **Experiments without events** use an account id and the sessions already stored. That needs a sentence in the privacy policy too: that Kiroku tries versions of a feature on some accounts and compares how the app is used.
- **Before `PRODUCT_EVENTS` is on in any build that reaches the stores**: the privacy policy in both languages; App Store privacy answers, "Product Interaction", linked to the person, not used for tracking; Google Play data safety, "App interactions", collected, optional. No tracking prompt is needed.

The switch is in the Diagnostics section of Settings > Privacy, under crash reporting, and is only drawn while `PRODUCT_EVENTS` is on:

|             | English                                                                                                                                                        | Czech                                                                                                                                                                  |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Title       | Share how you use Kiroku                                                                                                                                       | Sdílet, jak používáte Kiroku                                                                                                                                           |
| Description | Sends which parts of the app you open, when you log a session and how long that takes. Never what or how much you drink, where you are, or anything you write. | Odesílá, které části aplikace otevíráte, kdy zaznamenáváte relaci a jak dlouho vám to trvá. Nikdy neodesílá, co a kolik pijete, kde jste, ani nic z toho, co napíšete. |

The time of each event goes along with it, and so do the app version, the platform, the kind of install (store, test build) and, for an experiment, its name and the group. The privacy policy has to name them, because the description only has room for the main things.

Stored as `usage_data_enabled` in the account's preferences. Absent means off.

---

## 5. What can be detected

The smallest true difference that a test finds four times in five, at the usual 5% level, with the accounts split in half. "Per group" is people who actually reached the feature.

| People per group | A share that is 50% today has to become | An average has to move by (in standard deviations) | Same, each person compared with themselves (standard deviations of the change) |
| ---------------- | --------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------ |
| 25               | 86%                                     | 0.81                                               | 0.58                                                                           |
| 50               | 77%                                     | 0.57                                               | 0.40                                                                           |
| 100              | 69%                                     | 0.40                                               | 0.28                                                                           |
| 1,000            | 56%                                     | 0.13                                               | 0.09                                                                           |
| 10,000           | 52%                                     | 0.04                                               | 0.03                                                                           |

Hardly any change to an app does as much as the first rows ask for. With groups like that:

- **A finished experiment usually says "somewhere between a bit worse and a lot better".** The readout gives that range first, and never turns "we couldn't tell" into "no effect".
- **An underpowered test that does come out significant overstates the effect**, by about two and a half times at 17% power. The readout prints that factor.
- **Looking early costs.** Five looks at the 5% level give about 15% false alarms. The end date is set at the start.

What helps, best first:

1. **Each person compared with themselves** (§2.6). When a person's weeks resemble each other, this needs a fraction of the people.
2. **Using what people did before the experiment** to remove the differences they came with (CUPED). It leaves `1 - r²` of the variance, where `r` is how well the weeks before predict the weeks after.
3. **A staged rollout with a holdout.** 10%, 50%, 90%, with the last tenth held back for some weeks. It catches a disaster (crashes, slower logging, people leaving), which is worth more than a small gain measured badly.
4. **Asking.** Five people using a screen say more about why than fifty split in half.

An experiment is worth running when the decision depends on it and the plausible effect is above the line in the table. Otherwise ship it as a staged rollout, or just ship it.

**Friends make it harder.** When one person's Home shows another's session, the control group is affected too, and the difference looks smaller than it is. Splitting by groups of friends needs far more people than splitting by account. Prefer things a person sees alone, and read anything social as a rollout check.

---

## 6. The analysis skill

`.claude/skills/product-analysis/SKILL.md`, driving `scripts/product-analysis.mjs`:

| Command             | What it does                                                                                                                                                   |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pull`              | Reads what the analysis needs and writes a reduced copy to a private temporary folder: hashed ids, dates, counts. No names, emails, notes, captions or places. |
| `summary`           | The standard cuts: activation, retention, activity, live or past, delay between drinking and logging, app versions where events know them.                     |
| `power`             | What a test could detect, from the real data (`--metric`) or from numbers given by hand, for each design in §5, and what to do instead.                        |
| `experiment <FLAG>` | The readout (§6.2).                                                                                                                                            |
| `events`            | Counts, funnel and logging speed from `product_event` lines.                                                                                                   |
| `clean`             | Deletes the reduced copy.                                                                                                                                      |

### 6.1 Rules it can't break

- **It only reads.** One function talks to the network, and it can send `GET`, or the one `POST` that Cloud Logging uses for a search. Every database path comes from a fixed list.
- **Raw data never touches the disk**, and the reduced copy can't be written inside a git repository.
- **Aggregates only.** Groups under five print as `<5`.
- **Robots, testers and Kiroku's own accounts are left out** of every number, and how many were left out is always printed. The rules for robots and test accounts are in a private file, because this repo is public, and `pull` doesn't run without it.
- **Production figures stay out of the repo**: this one is public.

### 6.2 The readout

In this order, so that nobody sees a p-value before knowing whether to believe it:

1. **The setup**: id, dates, the planned end, shares, version, how many accounts of each group were active in the 90 days before the start. Read before the planned end, or stopped before it, it says so here and again at the verdict: the error rates only hold for a look at the planned end.
2. **Is the split sound?** A sample ratio check with a threshold of 0.001, and the same accounts' behaviour before the start, which should match.
3. **What it could have detected** with these people.
4. **The outcome**, each with an estimate, a 95% interval and a permutation p-value: weeks with something logged (the main one), sessions logged per week, still logging at the end. Adjusted for the weeks before.
5. **Safety checks**: time to the first drink, share given up, sessions deleted, drinks per logged night. Drinks per logged night can only count against a change. A clear rise makes it worse, and "better" also needs the interval to rule out a rise of a quarter or more; otherwise it's "can't tell". That costs some real gains, most of all in small groups, and it's the right side to be wrong on. A check that couldn't be made never counts as passed: "better" needs this one and the deleted sessions, and the two that come from product events are named as missing when events are off. Drinks per week are printed but don't decide anything: somebody who logs more of the same evenings gets more drinks per week without drinking more. When they go up next to a better main outcome, the readout says that the log can't tell more logging from more drinking.
6. **A verdict in one of four sentences**: better, worse, can't tell, or don't trust this (the split is off).

Accounts that moved from control to treatment while the share was being raised are left out of the comparison and counted. After a ramp to 90% only the first tenth and the last tenth are left to compare, so a rollout is best read before its last raise. At 100% there's no control group and nothing to compare. After a swap it switches to comparing each person with themselves, over two periods of the same length.

Only what was known at the end counts: a session logged after the end is left out even if it's about an evening before it, so reading a result later doesn't change it. Two things can still move it a little, later edits and deletions, because the database keeps no history of them. Who is compared is settled by what was known at the start.

---

## 7. What to run first

1. **`AA_CHECK`**: a flag that changes nothing. Half on, half off, for two weeks. It shows that the split, the counting and the readout agree before anything depends on them. A sound setup still gives a false "better" or "worse" about once in 13 tries (5% from the main outcome, 2.5% from the safety checks), so one alarm there means running it again, not taking the thing apart. It's the only flag added here besides the two switches.
2. **The Home feed** (`SESSION_FEED`) was meant to go out as a staged rollout with a holdout. It's on for everyone since 1.0.5 instead. An experiment can still take it away from a control group, and the exposure hook is in place. It's social, so read it as a check for harm.

How data is written (`SESSION_OPS`, `SESSIONS_V2_SCHEMA`) isn't on the ready list and shouldn't be: taking it away again leaves half the sessions in the other form.

---

## 8. Looked at and not built

- **Rust.** Nothing measured so far points to a spot it would fix: the server mostly waits for the database, and the slow parts found in the app were about loading and rendering. If a profile ever shows time spent computing, that's when to look again.
- **Ranking the feed.** Ruled out before (`docs/session-feed.md`).
- **Firebase A/B Testing and Remote Config, GrowthBook, Statsig.** All need an SDK or a second place to switch things. The hashing here follows GrowthBook's approach, so moving there later wouldn't be a rewrite.
- **More than two variants, targeting by country or age, mutual exclusion.** Nothing to use them on yet.
- **An admin screen.** The routes work from the command line; the admin web can follow once an experiment has been run.

---

## 9. Decisions for Petr to confirm

1. **Do we collect product events at all?** The experiments work without them. Proposal: yes, once the policy text is out, because "is the first drink still quick to add" can't be measured any other way.
2. **Consent: off until switched on** (§4). The alternative, on until switched off, gives far more data and, as read here, isn't allowed.
3. **180 days** for product events.
4. **When `EXPERIMENTS` goes on for store installs.** Proposal: a one-line change of the default in the release after this one, then `AA_CHECK`. No remote override needed.
5. **The Home feed as the first real rollout**, with a tenth held back for four weeks.
6. **The main outcome is "weeks with something logged".** It rewards keeping a log. It doesn't reward drinking on more days, because a week counts once. What it can't rule out is somebody drinking in a week they otherwise wouldn't have, which is why drinks per logged night and per week are printed next to it.
7. **No "better" while a quarter more drinks per logged night can't be ruled out** (§6.2). Stricter than usual on purpose: a real gain will more often read "can't tell", the more so the fewer people take part.
8. **The English and Czech texts** of the switch (§4).
9. **Server facts before more events** (§10.4): the version, platform and kind of install on every request, the date a friendship began, and a line for each push sent.
10. **That the version header needs no consent**, only its sentence in the privacy policy (§10.4). Worth a lawyer's look together with §4.
11. **Four more events, and the rules for adding one** (§10.3, §10.5), among them a limit of twelve events.
12. **Asking once with a card** (§10.6): after the third saved session, with a no that is final, the texts of its two buttons, and the switch's description with notifications in it.

Items 9 to 12 were confirmed on 2026-12-27. Items 1 to 8 are still open.

---

## 10. Proposed next: what else to record, and where

Confirmed on 2026-12-27 (items 9 to 12 of §9), and not built yet. The list that the app, the server and the scripts hold is still §3.1. Nothing below is on it until a PR adds it in every place `contributingGuides/FEATURE_FLAGS.md` lists.

The question behind this section: large social apps record a great deal of what people do in them. How much of that should Kiroku do, without measuring screens that are about to change?

### 10.1 What to take from large apps

They record every card shown and every tap for two reasons. A ranking model is fed by it, and with millions of accounts a change of one in a hundred shows up. Neither holds here: the feed isn't ranked (§8), and §5 says how big a difference has to be before groups of Kiroku's size show it. A count per button would be too small to read, and it would break with every redesign.

What's worth taking is how they keep it in order: one closed list, each event named after what the person set out to do, and a question written next to each. §3 already works that way.

### 10.2 Where a fact goes

To the first of these that can hold it:

1. **The server, from what it stores anyway.** A session, a drink, a friendship and a photo are writes. They're there for every account, they need no switch, and no redesign changes them. What the server can know, the app doesn't report.
2. **A product event (§3)**, for what only the device knows: that something was looked at, that it was started and given up, how long it took. These come from the people who switched them on.
3. **Diagnostics.** Crashlytics and Performance say whether it crashed or was slow. They stay apart and carry nothing about what somebody did.

### 10.3 Rules for adding an event

On top of §3.1's "a question the server can't answer":

- **Named after what the person set out to do, or what came of it**, never after a control. `logging_first_drink` means the same after any redesign of the logging screen. "Plus button pressed" wouldn't.
- **Recorded in an action or in the navigation root**, where five of the six are now (`libs/actions/DrinkingSession.ts`, `libs/ProductEvents/AppUse.ts`), not in a component's press handler. Screens get rebuilt far more often than actions. The sixth, `experiment_exposed`, has to sit where the two groups first differ (§2.4), and that is a screen.
- **A state, when the moment comes too early.** Nothing from before the person's yes is ever sent (§3.2), and the first days are before it. What happened then can only be learned from how things stand now.
- **A new event, never a new property on an old one.** The server drops an event whose properties aren't exactly the ones it has listed (§3.1), so a changed event is lost from every build on the other side of the change.
- **The decision it would change**, written next to its question. If no answer would change what gets built, the event isn't added.
- **Twelve at most.** A thirteenth replaces one, and an event that no readout has used for two releases comes off the list.
- **Nothing inside a flow whose design is still moving.** Which control somebody used, how far they scrolled, how long a screen stayed open: a device test or watching five people answers that sooner (§5). The times across a flow, from opening it to the first drink and to the end, hold whatever the flow looks like.

### 10.4 Server facts to add first

They cover everybody, so they come before any new event. All three are changes in kiroku-api.

| Fact                                      | Today                                                                                                                                                          | Proposal                                                                                                                                            | What it answers                                                                         |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| App version, platform and kind of install | The server's request line has the route, the status, the time taken and the hashed account. Version and platform come with product events, so from few people. | The app sends the three in a header with every request, and the request line records them.                                                          | Which builds are still in use, and whether iOS and Android differ, for every account.   |
| When a friendship began                   | Stored as `true`, with no date.                                                                                                                                | The date is kept wherever a friendship is made (a request accepted, an invite redeemed, a shared session joined), beside the value old builds read. | Whether people with friends keep their log longer. That needs to know which came first. |
| A push that was sent                      | Only a failed send leaves a line.                                                                                                                              | One line for each push sent, with its type and the hashed account.                                                                                  | How many pushes of each type go out, to set against how many are opened (§10.5).        |

- The version and platform are something the service needs to answer a request correctly and to find a fault, which is why they're read here as needing no consent. They still need their sentence in the privacy policy. This is a reading, not legal advice (§4).
- Request lines are kept for Cloud Logging's default of 30 days. That's enough for "which builds are in use". A question about a longer time needs the lines copied to a bucket of their own, as in §3.4.
- The date of a friendship is the service's own record, like the friendship. It's erased with the account.
- Which session was deleted used to be lost. The update log keeps it now, for as long as the entry stays among the newest it holds, so it isn't in this table.

### 10.5 Four more events

For what the app is being built around now: the feed, and what friends see of each other.

| Event            | Properties                                                                               | The question                                                                           | The decision it would change                                    |
| ---------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `feed_seen`      | `cards`: whole, 1 to 100                                                                 | Do people look past the top of the feed?                                               | How much work goes into the feed below its first cards.         |
| `session_viewed` | `owner`: `own`, `friend`; `from`: `home`, `profile`, `calendar`, `notification`, `other` | Are friends' sessions opened, and from where?                                          | Which of those places earns its room.                           |
| `push_opened`    | `type`: one of `CONST.NOTIFICATIONS.TYPE`, or `other`                                    | Does a push bring somebody back?                                                       | Which pushes stay, and whether more kinds are worth adding.     |
| `push_state`     | `permission`: `granted`, `undetermined`, `blocked`; `asked`: `yes`, `no`                 | Where no device is registered for push: never asked, said no, or did registering fail? | Whether to fix registering, ask at another moment, or leave it. |

- `feed_seen` is sent once when Home is left or the app goes to the background, with how many different cards were on screen. 100 stands for 100 or more, and a visit that showed no card sends nothing. Like an exposure, it needs a component, because only the list knows what was visible. One hook holds it.
- `session_viewed` counts a stored session's summary being opened. The summary that follows saving a session isn't a view. `from` is the tab or screen underneath, read in the navigation root, so no screen has to pass it along, and what can't be told is `other`. It's `home` and not `feed` because Home opens a session from more than one place. If the feed has to be told apart, the feed passes that along.
- `push_opened` is an event of its own and not a property of `app_opened`, by the rule in §10.3. It's logged where a tapped notification becomes a route (`libs/actions/PushNotification.ts`), for a tap that brought the app to the front. A tap on the banner shown inside the app isn't counted, since it brought nobody back. On a cold start only the route is kept today, so the type has to be carried along. A type the app's list doesn't have is sent as `other`: the server can push a type before the app knows it.
- `push_state` goes with each cold start, on devices that have push. It's a state because the question about push usually comes before anybody has switched events on. `asked` is whether Kiroku's own question has been shown on this device. It's needed because a no to that question never reaches the system, which stays `undetermined`. Today the question only comes after somebody sends a friend request, so `undetermined` with `asked: no` is everybody who never sent one. Set against the accounts that have a device on the server, `granted` with none points at registering.
- Reactions and comments, when they come, are writes. They need no event.

That makes ten of the twelve.

### 10.6 Asking once

The switch (§4) is in Settings > Privacy. Most people never open that screen, so events would come from very few. The setting has to start off (§4), which leaves asking as the only way to hear from more people.

- **One card, once.** The title and description of the switch, and two buttons of the same weight. A no is final: the card never comes back. The switch in Settings stays the way to change one's mind, either way.
- **Never in the way of logging.** On Home, after a session has been saved. Never while a session is running, never over the logging screen, and not in the same visit as the push question or the feed's first-time screen.
- **Not in the first days.** After the third saved session. Before that, somebody is still finding out what the app is.
- **Nothing counts before the yes** (§3.2). The answer itself isn't an event. How many said yes is the number of accounts with the setting on.
- **Only while `PRODUCT_EVENTS` is on**, so it reaches nobody before the policy text (§4).
- It's built like the push question: a stored "has been shown" and an action that takes the answer.

Consent has to be as easy to refuse as to give, which is what the equal buttons and the single asking are for. A reading, not legal advice.

**The description has to cover what's sent.** §4's text names the parts of the app somebody opens and the timing of logging. It says nothing about notifications, which two of the events in §10.5 are about. With them it would read as below. A yes covers what the text said when it was given, so the list of events is settled before the first person is asked, even if some are built later. A kind of event the text doesn't cover means asking again.

|             | English                                                                                                                                                                                                                  | Czech                                                                                                                                                                                                                |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Description | Sends which parts of the app you open, which notifications you open and whether they're allowed, when you log a session and how long that takes. Never what or how much you drink, where you are, or anything you write. | Odesílá, které části aplikace otevíráte, která oznámení otevíráte a zda jsou povolená, kdy zaznamenáváte relaci a jak dlouho vám to trvá. Nikdy neodesílá, co a kolik pijete, kde jste, ani nic z toho, co napíšete. |
| Yes         | Share                                                                                                                                                                                                                    | Sdílet                                                                                                                                                                                                               |
| No          | No thanks                                                                                                                                                                                                                | Ne, děkuji                                                                                                                                                                                                           |

### 10.7 The order

1. **The three server facts.** Everybody is covered, and the only thing they wait for is the policy sentence about the header.
2. **The list of events settled** (§10.5), built or not, because the texts name what's sent.
3. **The policy text, the store answers and the switch's description** (§4, §10.6), naming the header and every event on the list.
4. **`PRODUCT_EVENTS` on**, with the events that are built and the card.
5. **Any event still to build**, the server first: it drops what it doesn't know (§3.3).

Each step is one PR, or one in each repo.
