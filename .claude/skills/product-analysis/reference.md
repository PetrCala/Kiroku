# Product analysis: definitions and methods

What each number means, how it's worked out and what it was checked against. The
code is in `scripts/product-analysis/`; every section names its file.

## What is read, and what is kept

`request.mjs`, `reduce.mjs`, `rules.mjs`, `store.mjs`

Read, all through one function that refuses anything else:

- Realtime Database, by `GET`: `users`, `user_drinking_sessions`, `user_status`,
  `user_update_log`, `config/experiments`, `config/feature_flags`.
- Sign-in accounts, by `GET`: id, creation time, address, name and which sign-in
  providers. All but the id and the time only go to the rules for who is left out.
- Cloud Logging, by the one `POST` its search uses: `product_event` lines from the
  `product-events` bucket, or the default one while that doesn't exist.

Kept, in one file only this user can open, in the system's temporary folder:

| About          | Kept                                                                                                                                                     |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A person       | the first 12 characters of the SHA-256 of the account id, when they signed up, the day last seen, for some from when they count, a bucket per experiment |
| A session      | when it was logged, the night it's about, number of drinks, live or past, days of delay                                                                  |
| A delete       | when                                                                                                                                                     |
| An event       | its name, time, listed properties, version, platform, kind of install, whether app and server agree on the group                                         |
| The whole pull | how many accounts and sessions were left out and why, the experiment entries, the flags                                                                  |

What to keep is named in the code, so a new field in the database stays out by
itself. The hash is a pseudonym and not anonymous: whoever has the account ids can
work it out again. That's why the file is private and `clean` exists.

## Who is left out

`rules.mjs`, `reduce.mjs`

| Reason                    | Rule                                                        |
| ------------------------- | ----------------------------------------------------------- |
| Robots                    | private, and only for accounts with none of the ones below  |
| Robots by the second rule | the same, and only for accounts the first rule doesn't fit  |
| Test accounts             | private                                                     |
| Admin                     | the account's role                                          |
| Seeded                    | has sessions, and none with an id of the form the app makes |
| Odd id                    | an account id that isn't 28 letters and digits              |

The private rules are in a file that isn't in this repository, because the repository is
public. Ask Petr for it. `pull` takes it from `--rules <file>` or from
`PRODUCT_ANALYSIS_RULES`, and refuses to read anything when it's missing, when one of the
three rules is, or when any part of it can't be understood. It never goes on with fewer.
The message says what is wrong and doesn't quote the file.

The file is data: conditions on what is read about an account. `rules.mjs` lists the facts
and the operators, and applies them. The reduced copy says how many were left out by which
rule, and nothing about what the rules are.

A rule in the file can ask to be applied again as of an earlier moment. An account that
still fitted it at the start of an experiment isn't compared, even if it no longer fits: what
changed later can be the doing of the experiment. The pull works out the minute from which
each such account counts and keeps only that.
Accounts made since the start have no such past, so for their own line everything known at
the pull is used.

An account can have several reasons. Data without a sign-in account is a closed
account and isn't counted as anybody.

**Records that make no sense** are skipped and counted, never fatal: a night before 2000
or more than a day ahead, over 1,000 drinks in a session, something that isn't a session.
So is a session whose id has no usable time, such as from a phone with its clock days
ahead. Its owner stays, with their other sessions.

## Definitions

`metrics.mjs`

- **Logged at**: the creation time in the session's id. Ids made over a year after
  their night belong to the history moved in June 2026; there the night is used.
- **Night**: the session's date in its own time zone. For live sessions, hours
  before 06:00 belong to the day before.
- **Active**: logged something in the last 90 days, whatever night it was for.
- **Week**: seven times 24 hours from the start of the period, so each holds every
  weekday once. Not a calendar week.
- **Weeks with something logged** (main outcome): the share of whole weeks in which
  a person logged at least one session. A week counts once, so logging more drinks
  or more nights doesn't raise it.
- **Sessions logged per week**: by the time of logging.
- **Still logging at the end**: something logged in the last two weeks of the
  period, or in the last one when it's under four weeks.
- **Drinks per logged night** (safety check): a person's drinks divided by their nights
  with any. Two sessions of one night are one night. Only nights of the period that were
  logged within it count. Logging more of the same evenings leaves it alone. It's only
  known for people who logged a night, and that happens after the start: if a change makes
  heavier evenings more likely to be logged, or a second session of the same night, it
  rises and nobody drank more.
- **Drinks per week** (printed, decides nothing): the same nights, over all people and
  weeks. By the time of logging, somebody who enters last year's nights would look like a
  heavy drinker this week.
- **Sessions deleted per week**: over the part of the period the server's log still
  covers; a person with under a week of it isn't counted.
- **Time to the first drink**: each person's median, from product events.
- **Share given up**: of the logging a person finished, the share discarded.

The cuts of `summary` print their definitions beside them.

## Small groups

`cells.mjs`

One to four people print as `<5`. A share prints as `<5 people` or `all but <5` when it
would tell that few people did something, or didn't. If a hidden number could be worked out
from what else is printed, the smallest other one is hidden too (`held back`), until it
can't. The code asks how many values the hidden number could still have, and one is too few.
That covers:

- groups and their total, and who was left out against all accounts;
- a percentage of everybody below the percentages of the groups;
- shares that add up to 100%, and events whose sum is known from the lines read;
- the months of first sessions, which add up to the half-years of the retention cut;
- the number of people in one result, against its group in the setup (27 of 30 prints as
  `all but <5`) and against the other results;
- the readout: the two groups, everybody not compared and the total. The p-value of the
  shares is worked out from the sizes, so it's hidden when one of them is. "Still
  logging" isn't shown when under five people in a group did, or did not. `--json` is
  the same report, with four digits and no degrees of freedom, because both would tell
  how many people are behind a number.

When there are only a few people outside the two groups, the readout hides the total and
which kind they are. `summary` still prints that total. In general it doesn't protect
against comparing two outputs: two commands, the same table from two days, or a cut you add
yourself. Look at the totals before you put two of them side by side.

## Reading out an experiment

`experiment.mjs`, `stats.mjs`

**Who is compared.** Accounts that existed and were active in the 90 days before the
start, by the group their bucket puts them in (treatment is every bucket under
`Math.round(share * 100)`), whether or not they saw the change
or have the version that knows it. That dilutes the effect and can't bias it.
Leaving out people by what they did after the start could, so who is compared is settled by
what was known at the start. One thing is known later only: people on test builds are
recognised by the events they send during the run. The change has no say in which build
somebody runs, so that favours neither group. The person is the unit:
sessions of one person resemble each other, and counting them one by one would make
every interval far too narrow.

**Which weeks.** Whole weeks from the first step above 0%, up to the planned end, or to
the stop, the moment everybody got it, or the pull if that came earlier. A stop within a
day of the planned end counts as the planned end. Time after it is never used, and a
session logged after the end doesn't count, even for an evening before it. So the result
doesn't depend on the day somebody reads it, with two exceptions the database keeps no
history of: sessions edited or deleted since, and accounts closed since. After a raise, whoever moved from control to
treatment is left out and counted. A raise after the last whole week moves nobody.

**Is the split sound.** Pearson's chi-square of the group sizes against the shares,
and a permutation test of the two groups' 12 weeks before the start. The threshold
is 0.001 for each, because with three tests an experiment something would be under
0.05 far too often.

**The estimate** is adjusted for the 12 weeks before (CUPED). With `y` the outcome
and `x` the same person's past:

```
slope     = (cov_t(y,x)/n_t + cov_c(y,x)/n_c) / (var_t(x)/n_t + var_c(x)/n_c)
estimate  = (mean_t(y) - mean_c(y)) - slope * (mean_t(x) - mean_c(x))
```

This slope makes the estimate's variance as small as it can be when the groups
differ in size or spread. With groups of one size the estimate is that of
`lm(y ~ group + x)`. The standard error adds what estimating the slope costs, and
Welch's degrees of freedom lose one. The past explains `r^2` of the variance; the
readout prints how much it was. Twelve weeks were fixed in advance and aren't tuned
to a result.

**The p-value** comes from 10,000 random relabellings of the same people with a
fixed seed, comparing t (the difference over its standard error) and estimating the
slope again each time. It's twice the smaller tail. It is exact if the change does
nothing to anybody, however skewed the numbers are, and about right if it only does
nothing on average.

**The interval** takes its cut-offs from the same relabelled t values, not from
Student's t. So it leaves out zero exactly when p is under 5%. The line "as seen"
is unadjusted: Welch's interval for averages, Newcombe's for "still logging".

**A swap** compares each person's first period with their second. Half the
difference between the two groups' average changes is the effect; whatever changed
for everybody, such as a season, cancels out. A habit that outlives the first
period doesn't, and pulls the estimate towards zero. No test finds that reliably, so it has
to be ruled out by the choice of what to test. If the periods aren't equally long, only the
first weeks of the longer one are used. The levels "with it" and "without" are the average of
the two groups' averages, each group weighing the same, so they differ by exactly the
estimate. An average over all people would follow the larger group, and could point the
other way.

**What it could have detected** uses the standard error the test really had, at 80%
power. The factor by which a significant result overstates, and the chance that it
points the wrong way, are Gelman and Carlin's type M and S errors for an assumed
true effect: a tenth of today's level, or `--plausible`. It must come from outside
the experiment. Using the estimate itself says nothing new.

**Safety checks** count when they went up with a one-sided p under 0.025 divided by
the number of checks measured. One without a result (under five people in a group have the
number, in a swap in both periods, or events are missing) wasn't passed. It's named at the
verdict, and in `verdict.notChecked` of `--json`.

**Before anything is called better**, the 95% interval of drinks per logged night has to
end below a quarter more than without it. The check alone isn't enough: it misses a real
rise often when groups are small. The rule is about rises of a quarter and more. A smaller
one can still pass, and one of just a quarter does so now and then (the table of verdicts
below). Its price is that a real improvement reads "can't tell" when drinks per night can't
be measured well enough. That includes not at all: with under five people who logged a
night with drinks in a group there's no interval, and nothing is called better. The same
goes for deleted sessions. The two checks from product events don't block it, because
events are off until a person switches them on and nothing could ever be better.

**Product events** are used only if they were read back to the start. A person whose events
are missing for some weeks looks like one who did nothing in them. The dedicated log bucket
keeps 180 days and Cloud Logging's own 30. The tool can't see when the bucket was made, so
an experiment that started before it has less than the readout believes.

**The exposed-only result** compares people who reached the place that differs. That comes
after the start and is known only for those who share usage data, so the groups in it are
alike only if the change has no influence on who gets there.

**False alarms, by design**: when nothing changed, "better" comes up at most 2.5% of the
time and "worse" up to 5% (2.5% from the main outcome, 2.5% from the checks).

## Power

`power.mjs`. The same formulas as R's `power.t.test` (noncentral t) and
`power.prop.test`, extended to groups of different sizes.

| Design        | Standard deviation used                                                   |
| ------------- | ------------------------------------------------------------------------- |
| Split in half | between people, over the last `--weeks` weeks                             |
| Adjusted      | that times `sqrt(1 - r^2)`, with `r` measured against the 12 weeks before |
| Swap          | of each person's change between the two halves of those weeks             |

By hand, `--rho` is the correlation between two periods of one person. The people
are those active today; the baseline is measured on those who were active when the
weeks looked at began. "People for +10%" counts both groups together.

## What the statistics were checked against

**R 4.5.1.** Quantiles and distributions (`qnorm`, `qt`, `pt` with and without
`ncp`, `pchisq`), `power.t.test`, `power.prop.test`, `t.test`, `lm`, `prop.test`,
`chisq.test`, `DescTools::BinomDiffCI`, Gelman and Carlin's `retrodesign` by
`integrate`, and a permutation test by full enumeration with `combn`. All agree to
nine digits; the permutation test, which is random, to two decimals. The values and
the calls are in `__tests__/unit/ProductAnalysisStats.test.ts`.

**Made-up drinking logs** (`simulate.mjs`), with many zeros and a long tail. From
1,000 experiments a row, 999 relabellings each. The noise of one percentage is about
0.7 points. The sizes are round numbers, small and uneven ones among them, because that's
where an interval goes wrong first.

| Groups                     | Rejects when nothing changed | Interval holds the truth | Same, Student's t |
| -------------------------- | ---------------------------- | ------------------------ | ----------------- |
| 100 and 100                | 4.5 to 5.8%                  | 94 to 96%                | 94 to 96%         |
| 30 and 30                  | 3.7 to 4.4%                  | 94 to 96%                | 95 to 97%         |
| 20 and 200                 | 4.2 to 5.1%                  | 93 to 96%                | **82 to 94%**     |
| 100 and 100 trading places | 2.7 to 4.0%                  | 93 to 97%                | 94 to 97%         |

The last row but one is why the interval isn't Student's: with one group a tenth of the
other's size and counts with a long tail, the usual 95% interval holds the truth only 82 to
84% of the time. Newcombe's holds it 94 to 96% everywhere. The adjusted estimate is right on
average (within 2.5 of its own standard errors in all 32 rows) and the weeks before remove
up to 50% of the variance.

**The verdict**, from 1,000 whole readouts a row. Here people have evenings with drinks and
log a part of them. With the feature they log that many times as many, drink that much more
in a night, or both.

| Groups      | Evenings logged | Drinks a night | Weeks logged | Better | Worse  | Can't tell |
| ----------- | --------------- | -------------- | ------------ | ------ | ------ | ---------- |
| 100 and 100 | the same        | the same       | 0 points     | 2.1%   | 4.2%   | 93.7%      |
|             | x 1.25          | the same       | +7           | 42.7%  | 1.8%   | 55.5%      |
|             | x 1.5           | the same       | +12          | 87.9%  | 1.6%   | 10.5%      |
|             | x 2             | the same       | +17          | 96.7%  | 1.3%   | 2.0%       |
|             | the same        | +25%           | 0            | 0.0%   | 81.4%  | 18.6%      |
|             | x 2             | +25%           | +17          | 7.2%   | 87.2%  | 5.6%       |
|             | x 2             | +50%           | +17          | 0.0%   | 100.0% | 0.0%       |
| 30 and 30   | the same        | the same       | 0            | 1.9%   | 4.0%   | 94.1%      |
|             | x 1.25          | the same       | +7           | 9.3%   | 1.7%   | 89.0%      |
|             | x 1.5           | the same       | +12          | 24.0%  | 1.1%   | 74.9%      |
|             | x 2             | the same       | +17          | 46.3%  | 1.4%   | 52.3%      |
|             | the same        | +25%           | 0            | 0.3%   | 29.9%  | 69.8%      |
|             | x 2             | +25%           | +17          | 5.5%   | 32.9%  | 61.6%      |
|             | x 2             | +50%           | +17          | 0.0%   | 85.1%  | 14.9%      |

What the rule on the quarter does, with twice the evenings logged
(400 readouts each without the rule, 1,000 with it):

| Groups      | 25% more drinks a night, "better" without the rule | with it | Same drinks, "better" without the rule | with it |
| ----------- | -------------------------------------------------- | ------- | -------------------------------------- | ------- |
| 100 and 100 | 11.5%                                              | 7.2%    | 99.0%                                  | 96.7%   |
| 30 and 30   | 46.5%                                              | 5.5%    | 72.8%                                  | 46.3%   |

Logs can be noisier than these, and then a rise of just a quarter passes more often than
here.

The committed test runs a shorter version of both.

## What it can't know

- How often somebody looked. It only sees whether this look, or the stop, came before
  the planned end.
- Whether a remote override was on for a while and taken off again.
- People who closed their account, and those on test builds who share no events.
- What a session looked like before it was edited, or that it was there before it was
  deleted. Both can move a result a little after the end.
- Who really had the feature, except through exposure events.

## Reading

- Deng, Xu, Kohavi and Walker (2013), Improving the sensitivity of online controlled
  experiments by utilizing pre-experiment data. WSDM. (CUPED)
- Lin (2013), Agnostic notes on regression adjustments to experimental data. Annals
  of Applied Statistics 7(1).
- Wu and Ding (2021), Randomization tests for weak null hypotheses in randomized
  experiments. JASA 116.
- Newcombe (1998), Interval estimation for the difference between independent
  proportions. Statistics in Medicine 17.
- Gelman and Carlin (2014), Beyond power calculations: assessing type S and type M
  errors. Perspectives on Psychological Science 9(6).
- Fabijan and others (2019), Diagnosing sample ratio mismatch in online controlled
  experiments. KDD.
- Armitage, McPherson and Rowe (1969), Repeated significance tests on accumulating
  data. JRSS A 132. (what looking early costs)
