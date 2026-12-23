---
name: product-analysis
description: Answer questions about how people use Kiroku from production data, say what an experiment could detect before it starts, and read one out honestly, via the read-only, zero-dependency scripts/product-analysis.mjs CLI. Covers robots and test accounts that have to be left out, activation, retention, activity, live or after-the-fact logging, power and sample size, split sanity checks, CUPED, permutation p-values, swaps, and the write-up. Trigger on phrasing like "how do people use X", "how many active users", "what's our retention", "did X change behaviour", "should we A/B test this", "can we test X", "how many users do we need", "read out the experiment", "what did AA_CHECK say", "is the rollout hurting anything", "product events". Use it before pulling user data any other way.
---

# Product analysis (Kiroku)

Drives [`scripts/product-analysis.mjs`](../../../scripts/product-analysis.mjs).
The contract behind experiments and product events is
[`docs/experiments.md`](../../../docs/experiments.md). Exact definitions, the
formulas and what the statistics were checked against are in
[`reference.md`](reference.md): read it before explaining a number to somebody
who will question it.

## Safety rules

- **Production figures never go into this repository, a PR, an issue or a commit
  message.** The repo is public. Reports belong outside it; ask where if nobody
  said. That includes "about how many" and screenshots of the output.
- **The tool only reads.** Don't work around it with the firebase CLI, a console
  or a script of your own. If a question needs a field the tool drops, say so.
- **Never print, copy or look up a person.** The reduced copy has hashes, no
  names. Don't open it to look at single rows, and don't turn a hash back into an
  account.
- **The rules for robots and test accounts are private**, because this repo is public.
  Don't describe them here, in a PR, an issue or a commit message, not even in part.
- `<5` and `held back` stay as they are. Don't work the number out.
- **Run `clean` when you're done.** The copy is about real people's drinking.

## Commands

```bash
export PRODUCT_ANALYSIS_RULES=<file>                       # whom to leave out; ask Petr for the file
node scripts/product-analysis.mjs pull                     # a minute or two; needs `gcloud auth login`
node scripts/product-analysis.mjs summary                  # the standard cuts, each with its definition
node scripts/product-analysis.mjs power --metric weeks_logged --weeks 4
node scripts/product-analysis.mjs power --n <people> --baseline <share> [--rho <r>]   # by hand, needs no pull
node scripts/product-analysis.mjs experiment AA_CHECK      # the readout
node scripts/product-analysis.mjs events --days 28         # funnel and logging speed
node scripts/product-analysis.mjs clean                    # deletes the reduced copies
```

- `pull` won't run without the rules for whom to leave out, given in that variable or with
  `--rules <file>`. They're private, so they aren't in the repo and there's no usual place:
  ask Petr for the file. When it says that the file can't be used, don't cut the file down
  until it can. Fewer rules count robots as people.
- `--env dev` reads the dev project, `--json` prints for a script, `--help` lists
  every flag.
- The commands after `pull` read the newest copy of that environment. Pull again
  when it's over a day old, or when an experiment's share was changed since.
- An experiment that isn't in the config: `pull --experiment-id <id>` first (the
  groups can only be worked out while the account ids are in memory), then
  `experiment <FLAG> --entry <file.json>` with an entry shaped like
  `docs/experiments.md` §2.1.
- `pull` reads events back at least 90 days, further if the oldest experiment started
  earlier, and 180 with `--experiment-id`. It never reads more than 180. When they don't
  cover the whole run, the readout says so and works nothing out from a part.

## Is an experiment the right tool?

Go down the list and stop at the first that fits.

1. **Would any result change what you do?** If not, ship it or drop it.
2. **Is it broken, or plainly easier?** Fix it. That needs no test.
3. **Do you want to know why?** Ask five people who use the screen.
4. **Do you fear harm more than you hope for a gain?** Most changes. Use a staged
   rollout and hold back a share for some weeks. It catches a disaster.
5. **Is the effect you expect above what `power` says a test finds?** Run
   `power` with the metric that matters, and compare. A change to an app that
   moves a habit by more than a fifth is rare. Below the line, go back to 4.
6. Then test it, with the design below.

| Design                             | When                                                                                                | Watch out for                                                                                     |
| ---------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| **Swap** (everybody gets both)     | Things that can be taken away without harm and leave no habit behind: a layout, an order, a wording | Not onboarding, nothing a person learns once. The longer of the two periods is cut to the shorter |
| **Split in half**                  | Things that can't be taken away again                                                               | Needs the most people. Always adjusted for the weeks before                                       |
| **Rollout with a share held back** | Anything social, anything risky                                                                     | Whoever moves group on a raise drops out of the comparison, see below                             |
| **A/A** (`AA_CHECK`)               | Before the first real one, and after any change to flags, the split or this tool                    | Its answer is part 2, the split. "Better" or "worse" comes up by bad luck about once in 13 times  |

- **Raising a share costs the comparison most of its people.** 10%, 50%, 90%
  leaves the first tenth against the last tenth. Read the result before the last
  raise, or go from half on straight to all.
- **Anything one person's friends see** (the feed, sharing) reaches the control
  group as well, so the difference looks smaller than it is.
- One main outcome, fixed before the start: weeks with something logged.

## When to stop

The end is fixed at the start: `weeks` in the admin route becomes `planned_end_at` in
the entry. At least two whole weeks. Read it out once that day has passed.

- **Read or stopped before it, the readout says "a look before the end"**, in the setup
  and again at the verdict. The 5% error rate holds for one look at the planned end;
  five looks give about 15% false alarms. An experiment stopped early for a good result
  keeps the label for good. Stopping within a day of the end is on time.
- Looking early is for spotting harm. Stop at once for crashes, lost sessions, or a
  "worse" that comes from the main outcome.
- Running on past the end buys nothing: only the time up to the planned end is
  compared. Wanting to extend one because it's nearly significant is another look.
- Raising the share to 100% before the end cuts it short too.
- An entry given by hand may lack a planned end. The readout says so; so must the write-up.
- Stopping through the admin route keeps the entry, so it can still be read out.

## The verdict rule

The tool prints one of four sentences. It's decided in this order, by `decide` in
`scripts/product-analysis/experiment.mjs`:

1. **No verdict** before one full week has passed. No results are shown either.
2. **Don't trust this** when the split is off: the group sizes don't fit the
   shares (p under 0.001), the groups already differed in the 12 weeks before (p
   under 0.001), a remote override is on while it runs, or the app and the server
   disagree about the group of over 5% of the people who reached it (and at least
   five). No results are shown: find the cause.
3. **Can't tell** when a group has under five people.
4. **Worse** when a safety check went up, however good the main outcome is.
5. **Worse** when the main outcome's 95% interval is all below zero (which is the same
   as p under 0.05). When it's all above, it's **better**. Without an interval, because
   everybody in a group did the same, the estimate decides. Two things turn a better into
   **can't tell**: the interval of drinks per logged night reaches past a quarter more, or
   too few people had a number for that check or for deleted sessions.
6. **Can't tell** otherwise.

Safety checks are time to the first drink, share given up, sessions deleted and drinks
per logged night. Each is tested in one direction only and together they share a 2.5%
chance of a false alarm. A check that didn't go off is no proof of no harm, which is why
"better" also needs that quarter ruled out. It's not a guarantee: a rise of less than a
quarter can hide behind a "better", so quote the interval. **Fewer drinks is never
evidence for a change**, and neither is any check that went down.

**A check that wasn't made wasn't passed.** The verdict lists those under "Not checked".
Copy that too. The first two need product events, so they're often missing. They don't
stand in the way of a "better", which is why it has to be said.

**Drinks per week decide nothing.** More of the same evenings logged are more drinks a
week. When they rise next to a "better", the readout says that the log can't tell more
logging from more drinking. Copy that sentence.

## Writing it up

1. Start with the estimate and its interval, in points or in units, then what that
   would mean for the product. The p-value comes last, if at all.
2. Say how many people were in each group and what the test could have found.
3. **"Can't tell" is not "no effect".** Write "anywhere from 6 points fewer to 9
   points more" and leave it there.
4. Something significant from a small test is probably overstated. Quote the
   factor the readout prints.
5. The other two outcomes and the exposed-only result are for understanding the
   main one. Don't promote whichever came out best. Who reached the changed place is
   decided after the start, so that result has a caveat of its own: keep it.
6. **The standard cuts aren't causes.** "People who logged on the first day stayed
   longer" is fine. "Logging on the first day makes people stay" is not. Avoid
   "led to", "drove", "because of", "impact".
7. Rates from product events describe the people who chose to share usage data.
   Say so every time.
8. Say who was left out and how many. The tool prints it.
9. More logging isn't success by itself. This is a drinking tracker: never
   present more drinks, or more drinking days, as a gain.

## Traps in the data

- **Robots** sign in too, and the rules can miss some. When a cut jumps and nothing
  explains it, look at who was left out before you believe it.
- **When a session was logged** comes from its id. Its `start_time` is the night
  it's about. Several nights can be entered at once, so a busy day in the log needn't be
  a busy night.
- **Sessions entered afterwards have a date and no hour.** Times of day and
  durations exist for live ones only.
- **Early history was given new ids in June 2026.** Its logging time is unknown and
  the night is used instead.
- **Deleted sessions are gone** from the sessions. Only the server's log of
  changes shows them, since June 2026, for the newest 500 changes of a person.
- **People who closed their account are gone too**, so retention looks a little
  better than it was, and an experiment can't see somebody who left that way.
- **App version, platform and screens** exist in product events only, which are
  off until a person switches them on. An empty `events` says nothing about use.
- **People on test builds never take part** in an experiment. The tool can only
  spot them by events sent since the start.
- **Drinks per logged night only know nights that were logged.** A change that gets
  heavier evenings into the log raises them, and nobody drank more.
- **The holidays.** Weeks around New Year aren't like others. In a split both
  groups have them; `power` and `summary` take them for normal.

## Who is left out

The counts by reason are above every output: robots by either of two rules, test accounts,
admins, seeded accounts and odd ids. An account can have several reasons. If one of them
jumps, look at that rule again, in counts only. The notes next to the private file say how
sure each rule is.

## Checking the tool

```bash
bun test __tests__/unit/ProductAnalysisStats.test.ts        # against R's values
bun test __tests__/unit/ProductAnalysisPrivacy.test.ts      # read-only, nothing personal kept
bun test __tests__/unit/ProductAnalysisRules.test.ts        # the engine behind the rules, on invented ones
bun test __tests__/unit/ProductAnalysisExperiment.test.ts   # the readout and the verdict rule
bun test __tests__/unit/ProductAnalysisSummary.test.ts      # arguments, cuts, power, events
node scripts/product-analysis/simulate.mjs --runs 1000      # error rates on made-up people, minutes
```

A new event, field or address has to be named in the code before it's kept or
read, and the privacy test has to cover it. The list of events is also in
`docs/experiments.md` §3.1, the app and kiroku-api: change all four together.
