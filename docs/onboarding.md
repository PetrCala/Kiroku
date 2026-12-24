# Onboarding

How a new account gets from signing up to its first logged drink. One new question ("What do you usually drink?"), answered in a few taps or skipped, and a Home screen that turns the answer into one-tap logging.

What exists today: two steps, terms and username, then an empty Home that says to press the plus button. The steps themselves lose almost nobody. People are lost after them, on the empty Home, before the first session. So the work goes there, and the flow stays short.

Everything here is behind the `FIRST_RUN_SETUP` flag, off in every build. The usual-drinks preference needs the matching kiroku-api change, so that ships first (§6).

---

## 1. Decisions

| #   | Decision                | Choice                                                                                                                                                                                     |
| --- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| O1  | How many questions      | **One.** "What do you usually drink?", after the username. A question gets in only if the answer changes what the person sees right away.                                                  |
| O2  | Skipping                | **One tap, always on screen.** The footer button reads "Skip" until a drink is picked, then "Continue". Skipping loses nothing: Home and the wheel fall back to the general order.         |
| O3  | What's preselected      | **Nothing.** A preselected answer mostly comes back unchanged, and we couldn't tell it from a real one.                                                                                    |
| O4  | Order                   | **The order of tapping is the order of the drinks.** The first one picked is the first on the wheel. No numbers on the rows: beside a drink, a number reads as a count.                    |
| O5  | Size and strength       | **A visible default, not a question.** A picked drink shows its usual serving ("500 ml · 5%"). Tapping that opens a stepper for each, like the session screen's. Leaving it alone is fine. |
| O6  | Local servings          | **Czech and Slovak devices start from Czech pours:** small beer 300 ml, wine 200 ml. Elsewhere the app's defaults stand.                                                                   |
| O7  | Units                   | **Not asked.** What a unit is worth stays in Settings.                                                                                                                                     |
| O8  | Language                | **Taken from the device, not asked.** A new account on a Czech device goes through onboarding in Czech. The first step has a one-tap switch to the other language.                         |
| O9  | Where it ends           | **On Home, with the drinks ready to tap.** While there are no sessions, Home lists the picked drinks with a plus each. One tap starts a live session with that drink in it.                |
| O10 | How long the pick holds | **Three sessions' worth, fading.** A few logged nights outweigh it. Nights logged before the pick count for little, so a change made in Settings shows at once.                            |
| O11 | Existing users          | **Never shown the question.** The same picker is in Settings > Preferences, as "Your usual drinks".                                                                                        |
| O12 | Push permission         | **Not asked here.** It stays where it is, after the first friend request, when there's something to be notified about. It matches `docs/notifications.md`.                                 |
| O13 | What stays out          | **Goals, limits, reasons for drinking, weight, sex, a typical week, comparisons, streaks, a tutorial.** None of them helps log a drink.                                                    |

---

## 2. Why

**From how Kiroku is used** (no figures in this public file):

- The first drink tends to be logged soon after signing up, at a table and in company, so the way to it has to be short.
- The step from the end of onboarding to a first session matters more than making onboarding itself shorter.
- A first session can also be entered after the fact, so Home offers that too, not only "now".
- Units are a setting few people need.
- The app is translated into Czech but never reads the device's language, so new accounts go through onboarding in English.

**From other apps and published research:**

- **A good default beats a question.** Headspace raised course starts from 31% to 63% with a quiz and one recommended course; the recommendation without the quiz did most of it ([Irrational Labs](https://irrationallabs.com/case-studies/headspace-doubled-course-starts/)). Hence O5, O6 and O8.
- **Defaults stick.** A meta-analysis of 58 studies found a large effect. That cuts both ways: a wrong prefilled size gets saved, so the servings in O6 have to be the local ones, and O3 leaves the drinks unselected.
- **Tutorials don't help.** In a Nielsen Norman Group test, task success was 91% with a tutorial and 94% without ([NN/g](https://www.nngroup.com/articles/mobile-tutorials/)). Hence no tour.
- **An empty first screen loses people.** New users of Drink Less said they felt lost on an empty dashboard, and one judgemental screen coloured their view of the rest ([study](https://pmc.ncbi.nlm.nih.gov/articles/PMC5376568/)). Hence O9 and O13.
- **"A typical week" gets guessed at**, as MyDrinkaware's users told researchers ([study](https://pmc.ncbi.nlm.nih.gov/articles/PMC5434584)). Hence O13.
- **Fast repeat logging is what reviewers of drink trackers praise**, and extra taps are what they dislike.
- **Ask for push once there's a reason.** Apple and Android both say so. Hence O12.

Not established: nobody has published a controlled test of the number of onboarding questions, or of preselected "pick what you like" screens. O1 and O3 are judgement. The flows of Untappd, Sunnyside and Reframe were read from teardowns and reviews, not recorded on a phone.

---

## 3. The flow

### 3.1 Steps

1. **Terms** (required, exists). New: the language switch (§3.5).
2. **Username** (required, exists).
3. **Usual drinks** (new, skippable).
4. Home with the first-drink list (§3.3).

The counter reads "Step 1 of 3". With the flag off it stays "of 2", and two small things change for everybody:

- Back on a step leads to the step before, also when onboarding opened on that step.
- On iOS a swipe from the edge no longer dismisses onboarding.

### 3.2 The usual drinks step

> **What do you usually drink?**
> Start with the one you have most. They'll be first when you add a drink.

- Seven rows, one per drink type: beer, small beer, wine, strong shot, weak shot, cocktail, other. It's a reading order, so like sits with like and "Other" ends the list. Each row is the full width and at least 56 pt high: icon, name, and a check on the right when picked. The rows don't move when picked.
- Tapping a row picks it, tapping again unpicks it. Unpicking and picking again moves a drink to the end.
- Under a picked row, its serving: "500 ml · 5%". Tapping it opens two steppers in place, size and strength. They have the session screen's steps, and holding a button keeps stepping. There's no number pad here, so the value between the buttons is only text. Each row opens and closes on its own, so nothing above the finger moves.
- The serving shows only where the session screen has servings (`SESSIONS_V2_SCHEMA` on). On the older session screen it would change nothing, so it isn't there, and no serving is saved that wasn't shown.
- One footer button: "Skip" while nothing is picked, "Continue" once something is. Under it: "You can change this in Settings."
- Both finish onboarding. Neither waits for the network.
- Back returns to the username, also when the app was reopened on this step. The picks made so far are dropped. The arrow and Android's back button never lead out of onboarding; the browser's Back still can (§9).

### 3.3 Home before the first session

Replaces the welcome text while the account has no sessions, picks or not. It's gone for good after the first session.

> **Log your first drink**
> Tap what you're having to start a session.

- One row per drink: icon, name, serving (same condition as §3.2), and a plus. The whole row is the target. It's the picked drinks, at most four. With no pick, the first three of the general order.
- Tapping a row starts a live session, adds that drink with its serving, and opens the session. A second tap while it's starting does nothing.
- The session asks about location once, as any live session does, but here the drink is already in it. Allowing it tags what was logged in the last five minutes too, along with the drinks that follow.
- Under the rows, two quiet buttons: "Something else" starts a live session with nothing in it, and "Add a past night" opens the after-the-fact entry.
- The plus button stays where it is.
- When starting fails, or the session list hasn't loaded, it says what the plus button says today.

### 3.4 Settings

Settings > Preferences > Drinks and Units > **Your usual drinks**: the same picker with a "Save" button.

- Someone with a saved pick sees it. Someone without one, but with sessions, sees the drinks they log most already picked, in order, so changing a serving doesn't need a pick from scratch.
- "The drinks they log most" are the ones that make up 80% of the drinks they've logged, four at most.
- Saving only a serving leaves the order alone (§4.1).
- Saving writes what was changed on this screen and keeps the rest as this phone knows it by then. A save reaches the person's other phones at once, or when they're next opened (§6), so a changed serving doesn't undo a pick made meanwhile on another phone. Changed drinks do replace that pick: the last save wins. So does a save from a phone that was offline and hadn't heard of the other one.
- A drink that's already picked when the screen opens shows its saved serving, or the app's default. The local pours (O6) apply only to a drink picked after that, so saving never changes a serving the person didn't see.
- Unpicking everything and saving clears the pick.
- Nothing points existing users to it.

### 3.5 Language

- On the first step, once: if the account and the device have no stored language and the device's first language is Czech, the app switches to Czech and saves it as the account's language. That also makes push texts Czech.
- A small button at the top of the step names the other language in that language ("Čeština" / "English") and switches to it.
- A language somebody already chose is never overridden.
- The screens before sign-in stay in English: the flag isn't known there.

---

## 4. How the answer is used

### 4.1 What's stored

One optional object in the user's preferences:

```ts
type UsualDrinks = {
  /** In the order picked. Empty when skipped or cleared. */
  order: DrinkKey[];
  /** When the order was last answered, a skip included (ms) */
  order_at: number;
  /** Usual servings that differ from the type's default, for the drinks picked on screen. */
  servings: Array<{key: DrinkKey; volume_ml: number; abv: number}>;
};
```

- **`servings` is a list, not a map:** the app merges preferences deeply, and a map would keep a removed drink's serving.
- **The whole object is written each time.** The database drops empty arrays, so a reader treats a missing `order` or `servings` as empty. Unknown and repeated drinks are ignored, and the rest is used.
- **`order_at` changes only when the order was asked about.** The step always sets it, a skip included, which is how "skipped" differs from "never asked". Settings keeps the stored value unless the order changed; when only a serving changed and no order was ever saved, it writes an empty `order` and `order_at: 0`.
- **Friends don't see it.** The API's view of a friend's preferences is an allow list.

### 4.2 The order of drinks

`buildDrinkProfile` takes the pick and uses it as the person's own prior, in place of the general one.

- **The prior's order**: the picked drinks as picked, then the rest in the general order. Its weights fall by a fixed ratio down the list, so the wheel follows it exactly before anything is logged. The ratio is steeper for a pick than for the general order: the first pick stays first through one night of something else and gives way after two.
- **The general order**: beer, strong shot, wine, weak shot, other, cocktail, small beer. It's the app's guess for somebody who hasn't said, and it replaces the current one for accounts without a pick while the flag is on.
- **Weight**: a pick weighs as much as three sessions, less with every session logged after it, and never less than the general prior does today.
- **It's mixed into each part of the day**, not only the overall order. Otherwise one evening would outweigh it on the wheel.
- **Sessions logged before the pick count for a tenth.** When a session was logged comes from its id (`getPushIDTime`), not from its date: a night entered afterwards has an old date and is still newer information than the pick.
- The wheel and the live card rank again at the moments they do today: when the screen comes back into view, and when the first data to rank by arrives. A pick changed on another phone waits for one of those. Never under a thumb.
- **The older session screen** (`DrinkTypesView`) lists the picked drinks first, then the rest in its fixed order. Without a pick it doesn't change.

### 4.3 Servings

- The serving offered for a drink is the first of these there is: the latest drink of that type in this session, the person's latest one in any other session, their usual serving, the type's default. That holds on the wheel, on the live card's quick add and on Home's first-drink list. The first two are the session screen's own rule (`docs/serving-input.md` §6). A round in a shared session logs what the wheel shows, so everyone at the table gets that serving.
- **So a usual serving is a starting point.** It counts until a drink of that type has been logged, by hand or from the watch, and after that the last one had takes over.
- **A usual serving is stamped on the drink when it's logged.** It's never applied when reading, so changing it doesn't change history.
- Units don't change: a unit still counts drinks, not millilitres.
- The watch and the lock screen don't use the pick.

---

## 5. Edge cases

| Case                                           | What happens                                                                                                                 |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| App killed on the drinks step                  | It opens there again. The step isn't saved as the last visited path, because an older build couldn't open it.                |
| Flag turned off before the step is finished    | On the next launch the old two-step flow finishes as it does today.                                                          |
| Offline                                        | Terms, picks and finishing are queued. The username still needs a connection, as today.                                      |
| An invite link brought them                    | It's handled once onboarding ends, as today. The step costs them one tap, and the drinks are right in the session they join. |
| The API doesn't know the preference yet        | The pick works until the next app open and is then gone. That's why the API goes first.                                      |
| Flag turned off after a pick was saved         | The pick stays stored and nothing reads it.                                                                                  |
| Flag turned off while the step is on screen    | The step still finishes normally. A flag that arrives late can't strand anybody.                                             |
| Signed in on a second phone                    | It gets a new pick at once, or when it's next opened.                                                                        |
| Live session already running on another device | Home shows its live card, not the first-drink list.                                                                          |
| An old account that never logged               | Sees the first-drink list, without having been asked anything.                                                               |

---

## 6. Server

`POST /v1/preferences` accepts `usual_drinks` and stores it under `user_preferences/<uid>/usual_drinks`, replacing what was there.

- `order`: at most seven known drink keys, no repeats.
- `order_at`: a whole number, zero or more.
- `servings`: at most seven, known keys, no repeats, with the same limits on `volume_ml` and `abv` as a session entry has.
- All three fields are required, and nothing else is allowed. Anything malformed is a 400. In a call that carries another valid preference, a malformed `usual_drinks` is skipped instead, as the other checked preferences are.
- The database rules check the same shape, except for repeats.
- A saved preference, this one included, goes to the person's other phones through the update log, like a session does. Without that, a second phone would keep its old copy until a full load, and its next save here would write that copy back. The timezone is the one that isn't sent.

**Order of shipping:** kiroku-api to production, then the flag. The app can be merged at any time.

---

## 7. How to tell whether it works

No new analytics. The data already there answers it, before and after the flag:

- the share of new accounts that log a session within 10 minutes, and within a day
- the share that log at all
- how many skip (`order` empty, `order_at` set)
- how often the first drink logged is one of the picked ones

The samples are small, so expect a direction, not a proof.

---

## 8. Decisions for Petr to confirm

All of §1 is a proposal. These are the ones most worth a look:

1. **One question, and no units question** (O1, O7).
2. **Nothing preselected** (O3). [#1896](https://github.com/PetrCala/Kiroku/issues/1896) suggested preselecting the general top four.
3. **Home starts a session on one tap** (O9). It's the biggest change to what a new user sees. The drink can be undone in the session like any other.
4. **Czech pours for Czech and Slovak devices** (O6). Only in the picker: somebody who skips gets the app's defaults on Home, wine at 150 ml. Home alone could show 200 ml, but the wheel would still offer 150 ml for the same drink.
5. **The device's language for new accounts** (O8). Doing the same on the sign-in screen would be a separate, unflagged change.
6. **The pick is worth three sessions** (O10).
7. **The last serving had wins over the usual one** (§4.3), the order `docs/serving-input.md` §7 proposes. It keeps the wheel on what somebody really drinks. The price is in Settings: a serving changed there shows only for a drink type not logged yet, so for most existing users that part of the screen changes nothing. If the usual serving should win, `getQuickAddServing` is the one place to swap. If this order stays, Settings could leave the servings out.

## 9. Found on the way

- **The Czech names of the two shots are about size, the servings about strength.** "Malý panák" (small shot) is the weak shot, 40 ml at 20%, but a Czech small shot is 20 ml at 40%. The pure alcohol is the same, so statistics aren't off, but this step now shows the serving beside the name. Either the Czech name or the Czech serving should change. Not changed here, because the wheel has the same mismatch.
- **In a shared session, "the latest drink of that type" can be a friend's.** The wheel already offers the serving of whoever logged last. With this flag on, the live card's quick add does too. The person's own latest would be better, once shared sessions are on.
- **A start that fails from the plus button leaves the loading overlay up.** Home's list clears its own.
- **The browser's Back can leave onboarding** from the first step it opened on, the terms included. Home opens without the steps being finished, and onboarding is back at the next load. It was so before, and it's web only.

## 10. Later

- Typing a serving in the picker, with the session screen's number pad.
- Millilitres or ounces, and local pours for more countries, once people there use the app.
- The watch's default drink from the pick.
- Czech on the sign-in screens.
