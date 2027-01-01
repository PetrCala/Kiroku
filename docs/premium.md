# Kiroku Plus: the paid plan

One monthly subscription, "Kiroku Plus". This is the plan (what's free, what isn't, and why), the prompts that sell it, and the machinery that lets us change the balance without a release.

Everything here is behind one flag, `KIROKU_PLUS`, which is off in every build. With it off the app is what it was before, the supporter tier and the tip jar included.

---

## 1. Decisions

| #   | Decision                | Choice                                                                                                                                                                                 |
| --- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | Name                    | **Kiroku Plus**, "Plus" for short, in every language. The app already says "Plus" on its badge.                                                                                        |
| P2  | Shape                   | **One plan, one price, monthly.** No tiers to compare, nothing to choose on the paywall.                                                                                               |
| P3  | What is never sold      | **Logging, your own history, joining what a friend started, and getting your data out.**                                                                                               |
| P4  | What was free           | **Stays free.** Plus sells new things and room above today's limits. The one exception is the custom palette (§3.2), and whoever already made one keeps it.                            |
| P5  | How it sells itself     | **Our own ads inside the app**, the way Duolingo does it. Plus takes them away.                                                                                                        |
| P6  | When the ads keep quiet | **Never during a session, never for eight hours after the last drink, never in somebody's first week.** We don't sell a subscription to a person who is out drinking.                  |
| P7  | Friction on social      | **Only for the person who starts something.** The host meets the limit, never the guest.                                                                                               |
| P8  | Shared sessions         | **Free for now.** The limit is designed and wired (§3.4), and its switch ships off.                                                                                                    |
| P9  | Who decides who has it  | **The server**, from RevenueCat's webhook. The store's answer on the phone can add to it, never take away (§6).                                                                        |
| P10 | Where the balance lives | **One table**, `src/libs/Plus/plan.ts`, with a remote override at `config/plus_plan` (§5).                                                                                             |
| P11 | Supporter tier          | **Folded into Plus.** Its badge becomes the Plus coin; its subscription is never sold (§7).                                                                                            |
| P12 | Tip jar                 | **Stays in Settings, stops asking on Home** while the plan is on (§7).                                                                                                                 |
| P13 | Price                   | **79 Kč a month** proposed, with 14 days free set in the stores (§8).                                                                                                                  |
| P14 | Push                    | **Plus is never advertised by push or by email.** Apple wants a separate opt-in for it, and a push about money is the fastest way to lose the permission we need for friends' invites. |
| P15 | Tone                    | **Cheeky and honest, no guilt, no countdowns, no "only today".** The ads say they're ads.                                                                                              |

All of these are proposals until Petr confirms them.

---

## 2. What other apps do, and what we take from it

Read in December 2026. Company figures are the companies' own.

**Duolingo**: after a lesson a free user sees either a stranger's ad or Duolingo's own ad for its plan. Its plan is also in the shop, on the home screen, and at the point where the free energy runs out. About 9 in 100 monthly users pay. In 2026 the company told shareholders that more ads and upsells had raised income and slowed its growth, and that it would stop making the free app worse.

**The best measurement of "ads make people pay"** we found is Pandora's, over 21 months and about 35 million listeners. Those were audio ads from other companies in a music app, so the direction carries over to us and the numbers may not. Each extra ad per hour made 0.14 in 100 more people pay, and 0.34 in 100 more people stop listening altogether. Tests that ran for a month saw only a third of the harm. In an app that lives on friends, everyone who leaves takes a reason to stay from the others. So our ads are capped, and §4.5 says what to watch.

**What people don't forgive:**

| What was done                                    | Who                                                                    | For us                                                        |
| ------------------------------------------------ | ---------------------------------------------------------------------- | ------------------------------------------------------------- |
| Something free became paid                       | Strava's leaderboards and yearly recap, MyFitnessPal's barcode scanner | P4: what was free stays free                                  |
| A cap or a wait on the thing the app is for      | Splitwise's daily number of expenses, Duolingo's energy                | P3: logging has no cap, no wait and no ad in front of it      |
| A prompt with a close button that hides or waits | Common complaint                                                       | Every ad closes at once, with a button that's visible at once |
| A deadline that isn't one                        | Common complaint                                                       | P15. It's also an unfair practice under EU law                |

**What seems to be liked** (our reading, nobody has measured it): Letterboxd. The whole core is free, the plan is cheap, and payment buys no ads, statistics and things others can see. Locket, Untappd and Snapchat+ sell the same kind of thing: a badge, icons, colours. DrinkCountr, an app for nights out, lets a free host have four guests in a session and leaves the guests alone, which is the idea behind P7.

---

## 3. The plan

Three treatments:

- **Free**: everybody has it, whole.
- **Friction**: everybody has it, with a limit. Past the limit is Plus.
- **Locked**: everybody sees it and can try it on. Choosing it is Plus. What was chosen with Plus stays when Plus ends.

A **crew** is a group of friends in the app, a **round** is drinks logged for the whole table, and to **claim** one is to say it was yours.

### 3.1 The table

| Feature                                | Treatment    | Free              | Plus           | Why                                                                                                                                                     |
| -------------------------------------- | ------------ | ----------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Logging a drink, live or later         | **Free**     | all of it         | the same       | The reason the app exists. Never gated, slowed or covered.                                                                                              |
| History, calendar, day view            | **Free**     | all of it         | the same       | It's theirs.                                                                                                                                            |
| Friends, feed, captions, visibility    | **Free**     | all of it         | the same       | Everyone who posts makes the app better for everyone else.                                                                                              |
| Statistics as they are                 | **Free**     | all of it         | the same       | Free today (P4). Depth added later can be Plus (§3.5).                                                                                                  |
| Joining a crew or a friend's session   | **Free**     | always            | the same       | An invited friend is never turned away.                                                                                                                 |
| Getting your data out                  | **Free**     | on request        | the same       | It's a right, not a perk.                                                                                                                               |
| The seven palettes there are           | **Free**     | all seven         | the same       | Free today. The colour-blind-safe one must never cost anything.                                                                                         |
| `AD_FREE`: no ads for Plus             | **Locked**   | our own ads       | none           | It's the part of Duolingo's model we set out to copy, and it costs us nothing to give.                                                                  |
| `CUSTOM_PALETTE`: mix your own         | **Locked**   | keep one you have | mix and change | Kiroku's owner asked for it. Friends see a night in its owner's colours, so it's a signature.                                                           |
| `EXTRA_PALETTES`: six named for drinks | **Locked**   | try them on       | wear them      | New, cheap to add to, and seen by friends on every card.                                                                                                |
| `PLUS_COIN`: the coin by your name     | **Locked**   | see it on friends | wear it        | Already drawn. Each coin a friend sees is an ad nobody had to place.                                                                                    |
| `OWN_CREWS`: crews you started         | **Friction** | 1 at a time       | 20             | Counts the crews somebody owns; being a member is always free. A second one is where they've become the organiser, and organisers get the most from it. |
| `SESSION_PHOTOS`: photos on a session  | **Friction** | 20                | 40             | Costs storage, so the server checks it. Free keeps today's 20.                                                                                          |
| `SHARED_SESSION_PEOPLE`                | **Free** now | 40                | 40             | P8. Switched to friction later: 5 at a free host's table, 40 with Plus (§3.4).                                                                          |

### 3.2 The custom palette

It has been free in the store app, so this is the one thing P4 bends for.

- Whoever has a saved custom palette keeps it: it stays in the list, it can be put on and taken off, and it stays on their sessions.
- Changing it, or mixing a first one, is Plus.
- When Plus ends, the same rule holds. Nothing changes colour the day a subscription runs out.

### 3.3 Six new palettes

Spritz, Absinthe, Merlot, Aviation, Espresso Martini, Happy Hour. A tap on one puts it on the week at the top of the screen, so you see your calendar in it before anything is asked. Only then does the bar at the bottom offer to keep it.

Preferences store colours, not a palette's name, so one that was put on with Plus stays on after Plus ends. It can't be picked again once it's taken off.

### 3.4 Shared sessions: designed, wired, off

The rule for later: **five people at a free host's table**, forty with Plus. Five covers a table in a pub, and a bigger evening has a host who feels the difference.

- Anyone at the table with Plus lifts it for all of them, not only the host. "Marek's Plus makes room for 40" is a better ad than any we could draw.
- The limit shows on the invite screen, to the person inviting. Someone who opens a link to a full table reads that it's full and who can make room, and nothing about paying.
- Nobody who is already in is removed, whatever changes.
- **Rounds, claiming and every other way of logging stay outside it.** Adding a drink for the table is still adding a drink.

In code it's `SHARED_SESSION_PEOPLE` with treatment `free`. Setting it to `friction` is the whole switch.

### 3.5 More Plus features, ranked

The ones marked "built" are in this change. The rest have a row in the table with `isBuilt: false`: they show nowhere, and an override can't turn them on.

| #   | Feature                                                   | One line                                                                                                  | State   |
| --- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------- |
| 1   | No ads                                                    | Plus takes our own ads away.                                                                              | Built   |
| 2   | `CREW_STATS_RANGES`: a crew over any stretch of time      | The crew page as it is stays free. Any other range is Plus.                                               | Planned |
| 3   | `DEEP_STATS`: more to look at in statistics               | Year against year, your own ranges, a page per drink. On top of what's free today.                        | Planned |
| 4   | `MONTHLY_RECAP`: your month as a story                    | A few full-screen pages when a month ends, to look at and share. The newest is free, the archive is Plus. | Planned |
| 5   | Six more palettes                                         | Named for drinks, seen by friends.                                                                        | Built   |
| 6   | Your own palette                                          | Five colours, your signature on the feed.                                                                 | Built   |
| 7   | `APP_ICONS`: other icons on your home screen              | Every palette as an icon. Needs native work.                                                              | Planned |
| 8   | The coin                                                  | By your name on the feed, in lists and on your profile.                                                   | Built   |
| 9   | More crews                                                | Start as many as you have groups of friends.                                                              | Built   |
| 10  | `BIGGER_TABLES`: `SHARED_SESSION_PEOPLE`                  | Room for a whole party in one session.                                                                    | Wired   |
| 11  | `YEAR_BOOK`: the year in one PDF                          | Every night with its photos, laid out to print. Plain export stays free.                                  | Planned |
| 12  | `CARD_STYLES`: a frame for your cards on the feed         | Coaster, ticket stub, polaroid.                                                                           | Planned |
| 13  | `APP_ACCENT`: the app in another colour                   | The yellow becomes yours to pick.                                                                         | Planned |
| 14  | `WIDGET_STYLES`: home screen widgets in your palette      | The plain widget is free when there is one.                                                               | Planned |
| 15  | `PINNED_SESSIONS`: the best nights on top of your profile | Up to three.                                                                                              | Planned |
| 16  | More photos                                               | 40 on a session.                                                                                          | Built   |
| 17  | `FULL_SIZE_PHOTOS`: photos kept as they were taken        | Costs storage, so late.                                                                                   | Planned |
| 18  | `CREW_PLUS`: one person pays for a crew                   | Worth asking once we know who pays.                                                                       | Planned |

**Looked at and turned down:** quicker or smarter logging, the watch app and the lock screen (all of it is logging); reactions (they're for everybody or they're nothing); a limit on friends; hiding who saw a session; anything that rewards drinking more.

**What the ranking says about launch:** no ads, colours and the coin carry a small plan. Most of the apps we compared sell statistics, so I'd switch the plan on in the stores only once number 2 or 3 is ready to be on the paywall next to them.

---

## 4. How it sells itself

### 4.1 Surfaces

| Surface       | What it is                                                                                  | When                                                                                                                                                                                                                                                                      | Standard pace                                                                          |
| ------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `HOME_CARD`   | A card on Home, between the session banner and the month. The tip jar's old place.          | In the first frame as Home comes to the front, or with the next visit: when the app opens, comes back after an hour, or somebody returns from another screen. A new card holds back for the first 2 days after a finished session, if the full-screen page may still come | 4 quiet days after it's closed, half as long again each time, 14 at most. 6 in 30 days |
| `FEED_CARD`   | A card between friends' sessions, with the coin for a face and "Our own ad" under the name. | After the 4th session in the feed, then every 12                                                                                                                                                                                                                          | 2 in the feed at a time. Closing it gives 3 quiet days                                 |
| `FULL_SCREEN` | A yellow page over Home. The close button is there from the first moment.                   | The day after: a finished session waits for its quiet hours to pass, and the next time somebody comes back to Home from another screen, the page is there. Never as the app opens, and not once the session is 3 days old                                                 | 10 days apart, 2 in 30 days                                                            |
| `LIMIT_SHEET` | A sheet that says which limit was reached and what Plus does about it.                      | Only as the answer to a tap on something that's Plus                                                                                                                                                                                                                      | No cap: it answers a tap                                                               |
| `SETTINGS`    | A banner at the top of Settings.                                                            | Always                                                                                                                                                                                                                                                                    | No cap: it's a door, not an interruption                                               |
| `COIN`        | The coin on a friend's profile opens the plan.                                              | On a tap                                                                                                                                                                                                                                                                  | No cap                                                                                 |

The first three come by themselves; everything in §4.2 is about them. The sheet can come up during a session, when somebody adds a photo past the limit. It never comes up for a drink.

### 4.2 When they keep quiet

None of the three shows:

1. to anybody with Plus, or before the app knows whether they have it,
2. while a session is live, and for 8 hours after the last drink or the end of one. A shared session somebody is leaving counts as live until the server has taken them out: until then Home may still ask about a friend who might be nearby,
3. in the first 7 days of an account or before the third finished session,
4. within 20 hours of another one of them, for the two that open (`HOME_CARD` and `FULL_SCREEN`). The feed card is part of the list and doesn't count,
5. on top of anything: an update notice, the one-time feed screen, an invite to a session or to join one (docs/joined-sessions.md), the bar that says when last night ended, a menu. And not on a return to the app that the morning recap opened on (docs/morning-recap.md, 7), nor, for the full-screen page, one that a big release's what's new screen opened on (docs/whats-new.md, 3),
6. offline,
7. where Plus can't be bought, which is the web. Settings, the plan's page and the limits are the same there. The lab's pretend store counts as a store.

**None of them gets in the way of logging**, and none makes it slower:

- The full-screen page comes in the first moment after the return to Home or not at all, and not once somebody has touched anything there. What a screen reader presses on Home counts as a touch, though none comes with it (`TouchArea`).
- While it slides in, Home still takes every touch. A tap then does what it always does, the page is gone, and it doesn't count as seen. It isn't a native modal, because iOS holds all touches while one of those opens.
- Once it's up, its two buttons take no tap for a moment. The X, a drag down and Android's back button work from the start.
- From the tap that starts a session until Home is in front again, nothing of the ads renders or changes. They're gone when Home comes back (`src/libs/Plus/homeLook.ts` holds what they know of it).
- After somebody adds or reads an older session the page doesn't come either.

As the app opens, the server's answer on who has Plus isn't there yet. For the Home card a "no" from the last 7 days is enough until it is, and a "yes" takes the card away at once.

**None of them lies right next to a card that waits for an answer.** The Home card stays away while Home asks something, and one that's up goes when a question comes in above it. It doesn't count as answered: within 20 hours the same card is back on the first visit after the question, and later it's a new one, with the usual pace. In the feed the places are counted in cards, so sessions had together count as one. The place after the 2nd card belongs to the friend suggestions, so an ad that would come there goes one card further down, whether the plan put it there or sessions above it were deleted. That holds while there are no suggestions too, or the ad would move as they come in. A plan with `first_after: 2` is valid and works like 3.

How often each has shown is kept on the phone. Two phones count apart, and a new install starts over.

### 4.3 The ads

Each is about one thing, and one that's about a feature nobody has to pay for right now drops out by itself. The next one is the one seen the longest time ago.

| Id        | Headline                                           | Text                                                                  |
| --------- | -------------------------------------------------- | --------------------------------------------------------------------- |
| `ad_free` | We put this ad here ourselves.                     | Kiroku Plus takes it away, along with all the others.                 |
| `palette` | Your calendar comes in any color you mix.          | Friends see your nights in it too.                                    |
| `spritz`  | Your calendar would look good in a Spritz.         | Try on six palettes named for drinks, and keep any of them with Plus. |
| `coin`    | Get a coin next to your name.                      | It won't buy you a beer, but your friends will see it.                |
| `crews`   | Your work crew doesn't have to meet the other one. | Start up to 20 with Plus.                                             |
| `photos`  | 20 photos not enough?                              | Plus makes room for 40 on one session.                                |

The `crews` ad shows only while crews are on. Numbers in the texts come from the plan, so they stay true when it changes.

### 4.4 The dial

`nudges.level` moves all three at once: `off`, `gentle` (half as often), `standard`, `pushy` (twice as often). `pushy` halves the quiet days, doubles the caps and brings the feed card to every 6 sessions. The rules in §4.2 hold at every level.

### 4.5 What to watch

A louder setting always sells more in the first weeks. The cost comes later and elsewhere, so a change is judged on both:

- people who started Plus, per 100 who could have (RevenueCat has it),
- people who still log after 4 and 12 weeks, among those who **don't** pay, and whether they still have friends who log.

`KIROKU_PLUS` and `KIROKU_PLUS_B` can both be given to a share of accounts (`docs/experiments.md`). `KIROKU_PLUS_B` puts a second balance next to the first (§5.3), so two prices of patience can be compared on the same day.

---

## 5. Changing the balance

### 5.1 In the code

`src/libs/Plus/plan.ts` is the whole plan: one row per feature with its treatment and limits, one row per surface with its pace. Change a value, and the gates, the paywall's list, the ads and the limit texts follow. The names of the features are types, so a gate on something that isn't in the table doesn't compile.

### 5.2 Without a release

`config/plus_plan` overrides any part of it. It arrives with the rest of `config`: on every app open, on every reconnect, and live. Only what's written there changes; the table supplies everything else.

```jsonc
{
  "features": {
    "OWN_CREWS": {"treatment": "friction", "free": 2, "plus": 20},
    "EXTRA_PALETTES": {"treatment": "free"},
  },
  "nudges": {
    "level": "gentle",
    "quiet": {
      "after_drink_hours": 8,
      "first_days": 7,
      "first_sessions": 3,
      "between_hours": 20,
    },
    "surfaces": {
      "HOME_CARD": {"is_on": true, "cooldown_days": 6, "max_per_30_days": 4},
      "FEED_CARD": {
        "first_after": 6,
        "every": 20,
        "max_in_list": 1,
        "cooldown_days": 7,
      },
      "FULL_SCREEN": {"is_on": false},
    },
  },
  "variant_b": {"features": {}, "nudges": {}},
}
```

A value of the wrong kind or out of its range counts as absent, in the app and on the server, so a typo can't lock anybody out. The eight quiet hours after a drink can be changed, but never to fewer than 6. Each feature also lists the treatments it can take and how far its numbers go: photos can't be locked or go under the 20 everybody had before, and logging isn't in the table at all.

An admin sets it through kiroku-api, which checks it and sends it to every running app:

| Route                               | What it does                                                     |
| ----------------------------------- | ---------------------------------------------------------------- |
| `GET /v1/admin/plus/plan`           | The override, and the plan that comes out of it                  |
| `PUT /v1/admin/plus/plan`           | Replaces the override. Refuses, by name, what it doesn't know    |
| `DELETE /v1/admin/plus/plan`        | Back to the table in the build                                   |
| `PUT /v1/admin/plus/grants/:uid`    | Gives an account Plus until a date, or for good, without a store |
| `DELETE /v1/admin/plus/grants/:uid` | Takes such a gift back. Never touches what somebody paid for     |

### 5.3 Two balances at once

An account with `KIROKU_PLUS_B` on gets the table, then the override, then `variant_b` on top. Give the flag to half the accounts as an experiment and the two halves live under two plans.

### 5.4 Switching the plan on and off

`KIROKU_PLUS` is a normal flag. Off means the app and the server go by the limits from before the plan (20 photos on a session, 20 crews), nothing is locked that wasn't, and the ads, the coin and the new palettes are gone. One thing stays: **somebody with a subscription can still see and end it** in Settings, whatever the flag says. That includes one that gives nothing at the moment but that the store still holds: paused, or with a payment it's trying again.

---

## 6. Who has Plus

### 6.1 The record

RevenueCat tells kiroku-api about every purchase, renewal, cancellation and refund. The server keeps the answer with the person's private data and sends it to their devices, on app open and live:

```ts
type PlusRecord = {
  status: 'active' | 'cancelled' | 'grace_period' | 'paused' | 'expired';
  since: number;
  /** Paid until (ms). Absent when it never ends. */
  expires_at?: number;
  /** A gift for good. A field of its own, because a `null` end would get lost on the way. */
  never_ends?: true;
  will_renew: boolean;
  product_id?: string;
  store?: string;
  environment?: string;
  updated_at: number;
};
```

**Somebody has Plus** when the record isn't `expired` and either never ends or ended less than 3 days ago. A record that says neither counts as no Plus. The 3 days are for a renewal we haven't heard about yet: a message that got lost must not lock out a person who paid.

One person can hold several at once (two purchases, both stores, a gift). The server keeps each apart and the record is the best of them, so the end of one never ends another.

### 6.2 The store's answer on the phone

RevenueCat's SDK knows about a purchase a moment before the server does. So the app counts somebody as Plus when **either** says so:

- it opens the client-side features right after paying, once the store says that Plus is active,
- it never takes anything away. When the store says no and the server says yes, the answer is yes.

What costs the server (photos past the limit, crews) goes by the server's record alone.

### 6.3 What the server checks

`SESSION_PHOTOS`, `OWN_CREWS` and `SHARED_SESSION_PEOPLE`, each where the thing is stored. A refusal is a 409 with `reason: "plus_limit"`, the feature and the limit, and the app answers it with the same sheet it would have shown itself.

The app sends its version with every request (`X-Kiroku-App-Version`). An app from before the plan couldn't explain a refusal, so the plan's limits come with the version that knows them.

### 6.4 Entitlement and products

| What                | Id                                             |
| ------------------- | ---------------------------------------------- |
| Entitlement         | `plus`. The old `supporter` counts as Plus too |
| Offering            | `plus`, with one monthly package               |
| App Store product   | `kiroku.plus.monthly`                          |
| Google Play product | `kiroku.plus.monthly`, base plan `monthly`     |

`supporter_monthly` and `supporter_annual` can't come back on the App Store, where ids are never reused. The offering has its own name so that the old supporter screen, which reads the current offering, is left alone.

---

## 7. The supporter tier, the badge and the tip jar

| Thing                                      | What happens                                                                                                                                                                                      |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Supporter subscription, monthly and yearly | **Folded in.** It sold a badge and "early access" to nothing in particular, and it was never on sale in the store app. Two subscriptions in one app would only raise the question which is which. |
| Its screens and texts                      | **Kept while the flag exists**, because with the flag off nothing may change. Removed together with the flag; the list is in §11.                                                                 |
| The badge                                  | **Kept, as the Plus coin.** Same drawing, same places, plus the cards on the feed.                                                                                                                |
| Tip jar in Settings                        | **Kept.** Some people would rather give once than owe monthly, and it still unlocks nothing. "Free and has no ads" is no longer true while the plan is on, so the line changes.                   |
| Tip jar card on Home                       | **Silent while the plan is on.** One ask for money on Home at a time.                                                                                                                             |

---

## 8. Price

**79 Kč a month.**

| Price (Kč)                                   | 49    | 59    | 69    | 79        | 99    | 129   | 149    |
| -------------------------------------------- | ----- | ----- | ----- | --------- | ----- | ----- | ------ |
| Left after 21% VAT and a 15% commission (Kč) | 34.42 | 41.45 | 48.47 | **55.50** | 69.55 | 90.62 | 104.67 |

- **79** is about half of what the well-known apps ask in the Czech App Store (Untappd 159, Strava 149, Kalorické Tabulky 199), and in the middle of the small social ones (Locket 49 and 99, noteit from 49, Splitwise from 79).
- **99** once deeper statistics are part of it (§3.5, 2 and 3).
- **49** if the plan stays colours and a coin. It leaves so much less after tax that it needs 16 people for every 10 at 79.
- The 15% is what small developers pay, and on the App Store it takes joining the Small Business Program. At Apple's full rate for the EU, 79 leaves about 48 Kč.
- Elsewhere: 3.49 € and 3.99 $ as a start, and the stores' own conversion for the rest. Both are guesses.
- **14 days free** for new subscribers, set in the stores. Two weeks hold two weekends, and the ads come back when they end. This is our judgement: the figures we found on free trials in social apps are thin and don't settle it. The app shows whatever offer the store returns and has no days of its own written in it, so dropping the trial takes no release.
- **A yearly price, as a note:** 599 to 690 Kč, seven and a half to nine months' worth. The page is built for one package now; a second one is a follow-up.

The app never writes a price itself. It shows the store's own text, in the store's currency.

---

## 9. The screens

The look: the app's own things, not stock paywall art. Calendar tiles, the drink-by-drink strip, the coin, the brand yellow.

### 9.1 The plan (`settings/plus`)

Top to bottom, on one scroll with the price and the button fixed at the bottom:

1. A close button, there at once.
2. Three weeks of calendar tiles that change palette every few seconds, going through the Plus palettes, fading into the screen. The coin sits on the lower edge. With "reduce motion" on it stands still.
3. **"Put Kiroku on your tab"**, then "A few extras for you and your crew, paid by the month."
4. The perks, from the plan table: only what is built, on, and not free right now.
5. A quiet card, "Always free": logging, your whole history, friends and statistics, and sessions together and joining a crew where the app has them.
6. Links: Restore purchases, Terms, Privacy, Subscription terms.
7. Fixed: the price as the largest text, "Renews every month until you cancel, any time, in the App Store.", and one button. With a free trial the button says how many days, and the line says what follows, from when, and that it goes on until they cancel. Another kind of lower starting price isn't shown, so none should be set up.

States:

- loading, with the close button there from the start,
- no connection or no product: "Plus can't be reached right now", with a way to try again,
- on the web: "Plus is sold in the mobile app. If you have it, it works here too.",
- paying, and a payment that waits for approval,
- paid, but the store's word isn't here yet: it says so, and there's no button to pay again,
- the store account has Plus already: Restore in place of the button, without a price. If it belongs to another Kiroku account, the page says that too,
- a member.

**A member sees the same page as a place, not an offer:** the coin, "Kiroku has you on the tab", when it renews or ends and where it was bought, the perks as links to use them, "Manage or cancel" (into the store it was bought in), Restore, and the note that deleting the app or the account doesn't end the subscription. No ads and no upsell. A failed payment gets a line at the top with the way to fix it.

**When somebody deletes their account** and pays for Plus, that screen says that deleting it doesn't end the subscription, and which store does.

**Offline**, whoever is known to have Plus has all of it. To everybody else the page says that Plus can't be reached and offers to try again.

### 9.2 The Settings banner

One row at the top of Settings, in place of any "manage subscription" row: the coin, "Kiroku Plus", and a line that depends on who's looking (what it is, when it renews, that it's paused or that a payment failed).

### 9.3 Test builds

Settings has "Plus lab" at the bottom in development and in the test builds of a pull request, for trying things on a phone without the store:

- the plan: as the flag says, on, off,
- who I am: really, free, Plus, payment failed, ended,
- the balance: A or B, and the level,
- a pretend store, with a price and each way a purchase can end,
- show each ad now, forget what was shown, pretend it's a later day,
- the treatment of each feature.

The lab is there whatever the flag says, since it's where the plan is switched on for a look. None of it exists in a build that goes to a store, TestFlight included: the screen isn't there, and what it stored is ignored.

### 9.4 Measurements

For a 393 pt wide phone. Colours are theme tokens, so every screen follows light and dark; the full-screen ad is yellow in both.

| Screen          | What                                                                                                                                                                                                                            |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The plan        | Tiles 50, gap 6, three rows starting 14 above the top edge, fading into `appBG`. Coin 84 on their lower edge. Headline 28 bold. Perks in one card, radius 16, icon 20, title 15 bold over a line of 13, hairlines between them. |
|                 | Footer: hairline, price 28 bold with "a month" beside it, button 52 high, renewal line 13. The close button is a disc of 32 in `cardBG` inside a 44 target.                                                                     |
| Hero            | One palette for 3.5 s, then 600 ms into the next: Spritz, Absinthe, Merlot, Aviation, Espresso Martini, Happy Hour. Stops when the screen isn't in front.                                                                       |
| Settings banner | Coin 44, title 17 bold, line 13, and the drink-by-drink strip as its lower edge.                                                                                                                                                |
| Home card       | Radius 16. "Our own ad" 12 over the headline. Headline 17 bold, line 13, button 40 high. On the right nine tiles of 34, turned by 8 degrees and cut by the edge.                                                                |
| Feed card       | The feed's own card: coin 40 where the photo would be, "Kiroku Plus" over "Our own ad", text 15, grey button 44 high, the strip.                                                                                                |
| Full screen     | `appColor`, ink `textOnBrand`. A dark card of tiles turned by 7 degrees, the coin at 96 turned by 10. Headline 36 bold, line 17, a dark button of 52 and "Not now" as big.                                                      |
| Limit sheet     | Radius 24. A picture of what ran out, headline 22 bold, line 15, yellow button 52, "Not now".                                                                                                                                   |

**No picture shows how much somebody drank.** Tiles have a day and a colour, never a number of units: an ad that shows off a heavy week is an ad for drinking.

The palettes, from a light day to the heaviest:

| Name             | Colours                                           |
| ---------------- | ------------------------------------------------- |
| Spritz           | `#FFD9A0` `#FFB14A` `#FF7A2F` `#D8402B` `#3A0F0A` |
| Absinthe         | `#D6F5B0` `#9BE05A` `#3FB86B` `#147A5A` `#06231C` |
| Merlot           | `#F3C6D0` `#D9738E` `#A9305A` `#7E1744` `#1E0410` |
| Aviation         | `#D9CCF7` `#A88BE8` `#6F5BC9` `#4A40A8` `#100E2B` |
| Espresso Martini | `#EAD9C3` `#C49A6C` `#8C5E3A` `#5E3C27` `#140B07` |
| Happy Hour       | `#FFE066` `#FF8FA3` `#F0509A` `#8A3FD1` `#1B0B3A` |

---

## 10. Store rules

What the rules ask, and where this plan stands. Not legal advice; the lines marked ⚖ are for a lawyer.

| Rule                                                                                                          | Here                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Apple 3.1.2: say what the price buys, the period, the price, that it renews, how to cancel; Terms and Privacy | All on the paywall, without a tap                                                                                                                           |
| Apple 3.1.1: restore                                                                                          | On the paywall and on the member's page                                                                                                                     |
| Apple 2.1: the reviewer must find it                                                                          | First row in Settings. The first subscription goes in **with an app version**, and its flag has to be on for the reviewed build                             |
| Apple 3.1.2(a): don't take away what people paid for                                                          | Nobody has paid for anything that changes                                                                                                                   |
| Google, developer agreement 3.7: what was free stays free, charge for something added ⚖                       | P4. The custom palette is the exception, with §3.2 to soften it. **The most exposed point of the plan**                                                     |
| Google: no full-screen ads that come up unexpectedly; must close                                              | Only after a finished session was closed, closes at once, 2 in 30 days. We found nothing on an app's ads for itself, so we follow the rule as if it applied |
| Apple 5.6 and Google's subscription policy: no tricks to get a purchase, own promotions included              | One price, one button, a way out at once, and texts that say it's an ad                                                                                     |
| Google: a way to manage or cancel from the app                                                                | The member's page opens the right store page                                                                                                                |
| Apple 4.5.4: promotional push needs its own consent                                                           | None sent (P14)                                                                                                                                             |
| Apple 1.4.3: don't encourage excessive drinking                                                               | No perk and no ad counts, rewards or praises drinks. §4.2 keeps ads away from a night out                                                                   |
| EU: no fake deadlines, no guilt in the "no" button                                                            | P15. The "no" says "Not now"                                                                                                                                |
| Google becomes the shop front and the developer the seller in the EEA from March 2027 ⚖                       | Withdrawal and information duties towards Android buyers may move to us                                                                                     |
| EU: 14 days to withdraw from a purchase ⚖                                                                     | Both stores handle refunds today. Whether we owe wording of our own is for the lawyer                                                                       |
| Czech law on a withdrawal button from January 2027 ⚖                                                          | To check for both stores                                                                                                                                    |

### Before it can be sold

1. **App Store Connect**: the subscription `kiroku.plus.monthly` in the existing group, renamed "Kiroku Plus", with English and Czech names, 79 Kč, a 14-day free offer for new subscribers and a review screenshot. Attached to an app version. The Paid Apps agreement signed, the Small Business Program joined, trader status declared (EU). A link to the terms in the store description.
2. **Play Console**: the subscription `kiroku.plus.monthly` with the base plan `monthly`, the same price and offer. The old `supporter_monthly` switched off. The "Ads" answer reread: our own ads may or may not count, and "contains ads" is the safe one.
3. **RevenueCat**: the entitlement `plus` with both products attached, and the offering `plus` with a monthly package. Not as the current offering: the old screen reads that one. What the webhook has to send is in the kiroku-api PR. Grace period on in both stores.
4. **Store texts**: both descriptions say "No ads" (`fastlane/metadata/*/description.txt`, `fastlane/metadata/android/*/full_description.txt`), and so does `contributingGuides/PLAY_APP_CONTENT.md`. Once the plan is on, "No ads from anyone else" is what stays true. The paid part and the price period have to be named there too.
5. **Legal texts**: the subscription terms page describes the supporter tier. The App Review notes say where the plan is and how to get to it.
6. **kiroku-api** on production before the flag is on anywhere on production.

---

## 11. Follow-ups

1. **Crew statistics over any range, and deeper statistics**: name them in the plan once their own work is in. The rows are waiting.
2. **A yearly package.**
3. **Two product events** to see which ad sells: `plus_prompt_shown` (which surface) and `plus_page_opened` (from where). They need the opt-in and the closed list of `docs/experiments.md` §3, so they aren't built here. The page already knows where it was opened from.
4. **Asking RevenueCat directly** for a person's state, on top of its messages. It needs one more secret on the server.
5. **App icons, the monthly recap, card styles** (§3.5).
6. **A moment in onboarding.** One line on the last page, "Kiroku is free. Plus adds a few extras.", with no price and no button. Not before the new onboarding is in.
7. **Removing the supporter tier** once Plus is on for everybody: `SupporterUtils`, the subscription half of `SupportKirokuScreen`, `ManageSubscriptionScreen`, `CONST.PREMIUM_FEATURES`, the `supporter.paywallScreen` and `supporter.manageSubscription` texts, the old gates in `Entitlements.ts`, and `TipJarPromptCard` with its state.
