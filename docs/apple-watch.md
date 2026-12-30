# The Apple Watch app

What the watch app is for, what is on its screens, how a drink is logged, and why. The code is in `ios/Kiroku Watch App/`, with its logic in `ios/KirokuWatchCore/`. Signing is in [apple-watch-signing.md](apple-watch-signing.md).

It is behind the feature flag `WATCH_REBUILD` (§8). With the flag off the watch shows the screens it had before, kept in `ios/Kiroku Watch App/Legacy/`.

![The main screens on a 46 mm watch, drawn by the simulator from test data](images/apple-watch-screens.webp)

## 1. What it is for

A live night out, with the phone in a pocket. The watch does three things: it logs a drink, it shows how many units tonight has, and it takes a mistake back. History, friends, notes, photos, settings, sizes and strengths stay on the phone.

The rule behind every choice below: logging a drink is never made slower or less obvious for anything else on the screen.

| Task                                             | Steps with the app in front       | Count |
| ------------------------------------------------ | --------------------------------- | ----- |
| The drink you had last                           | tap it, or double tap the fingers | 1     |
| The first drink of the night, no session running | the same                          | 1     |
| Another drink                                    | turn the crown, tap               | 2     |
| Take back the last drink, also an hour later     | Undo                              | 1     |
| Put a drink back that was removed by mistake     | Undo, within 5 seconds            | 1     |
| End the session                                  | swipe, End session, End session   | 3     |

A change to the app should keep these counts.

## 2. The control that logs

The phone's drink wheel, with its middle row grown into the Add button.

- The middle of the screen is one large button: the drink's picture, its name, the serving that will be logged, and a plus.
- The crown turns the drinks, in the user's own order, round and round. So does a vertical drag. A tap on the drink above or below turns the wheel to it. **Turning never logs.** That's why the wheel takes a drag from 12 points on, before the pages get it, and turns the page itself when the finger goes sideways: left to the button, a short flick counts as a tap.
- A tap logs one drink, now. So does the double tap gesture, on the watches that have it.
- After logging, the button is ready again at once.
- The wheel starts on the session's latest drink, and before the first one on the top of the user's order. It follows a drink logged on another device until the user turns it. If the user turned it and logged nothing, it goes back to its start once the wrist has been down for 30 seconds: a forgotten turn must not decide the next tap. It goes back at once when the drink turned to leaves the wheel, because it counts nothing any more.
- Two taps within 0.35 seconds count as one.

Four controls were compared in clickable prototypes at real watch sizes:

| Control                                 | Same again | Another drink | Target at 40 mm | Why not                                                                                                   |
| --------------------------------------- | ---------- | ------------- | --------------- | --------------------------------------------------------------------------------------------------------- |
| **The drink is the button** (built)     | 1          | 2             | 152 by 58 pt    |                                                                                                           |
| Wheel with a separate Add, as the phone | 1          | 2             | 146 by 33 pt    | The two share a very small screen, so the serving and the last drink don't fit                            |
| A list where a tap logs                 | 1          | 1 or 2        | 152 by 38 pt    | The finger that scrolls is the finger that logs, and Apple advises against double tap on a scrolling view |
| Four drinks at once                     | 1          | 1 or 2        | 73 by 63 pt     | Neighbouring targets, three types on a second page, no serving                                            |

Target size matters more here than elsewhere. In [a study of smartwatch use](https://www.uni-ulm.de/fileadmin/website_uni_ulm/iui.inst.100/institut/mitarbeiterbereiche/dobbelstein/The_Effects_of_Encumbrance_Mobility_and_Hand_On_Smartwatch_Interaction.pdf), walking raised missed taps from 2.9% to 9.7%. In [another](https://pmc.ncbi.nlm.nih.gov/articles/PMC3701672/), people at about 0.08% blood alcohol failed to stop a movement in 38% of trials against 18% sober. So: one big target, and Undo in place of "are you sure".

### What gets logged

The drink the phone's Add would log:

1. **Serving:** the serving of the user's latest drink of that type in this session, else the one the user last had it in on another night, else the type's default. A default goes out without a size and strength, anything else with both, as the phone does (`getServingOverrides`).
2. **Units:** `count × drinks_to_units[type]`, with the user's own factors. A type whose factor is 0 isn't on the wheel, as the phone refuses it.
3. An entry with `source: watch`, authored by the signed-in user.

A session holds at most 99 units. At the limit the watch says so; nothing is logged.

## 3. Taking back

- The last drink stays on the screen with its time. It answers "did I log this one?", and its Undo works for as long as it is there.
- Undo removes the drink at once. For 5 seconds the same row offers to put it back.
- Putting back writes a new entry with the same type, time and serving, because the server never restores a removed one. The phone does the same.
- It takes back the user's last drink whichever device logged it.
- Any other drink can be removed on Details: a tap opens it, "Remove drink" removes it. The offer to put it back is on Add, in the same row.
- One entry can hold several drinks of a type. It shows as "Beer ×2" and is removed as a whole.

## 4. The screens

Two pages, the same two as on the phone: **Add**, and **Details** one swipe to the left.

| State                        | What it shows                                                                                                                                                                      |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No session                   | "Start with a drink", the wheel, "Start without one". The first drink starts the session                                                                                           |
| Live, Add                    | Units, the four-step scale, the wheel, the last drink with Undo                                                                                                                    |
| Live, Details                | Name, start and running time, "End session", every drink, newest first                                                                                                             |
| Live with nothing in it      | As live. Details offers "Discard session" in place of End, as an empty session can't be ended                                                                                      |
| Ending                       | One question: "End this session?"                                                                                                                                                  |
| Discarding                   | One question: "Discard this session?" A session begun on the phone can have a note or photos                                                                                       |
| Ended                        | Name, units, the drink by drink bar, number of drinks, length, "Done"                                                                                                              |
| Ended or discarded elsewhere | The same summary, headed "Ended on your phone". Without a drink in the last 3 hours there is none, as that night isn't news. The watch never logs into a finished night            |
| Started on the phone         | The live screen, as if it had been started here                                                                                                                                    |
| Shared                       | The live screen with a "Shared" mark. The user's own units and drinks only. Ending and leaving are on the phone, and Details says so                                               |
| Drinks waiting to be sent    | "2 to send" beside the units. Nothing is blocked. When only the phone can get them sent, a phone stands there instead of the cloud, and the details page says to open Kiroku on it |
| A drink the server refused   | A notice, once. The drink leaves the list and the units                                                                                                                            |
| Not signed in                | "Open Kiroku on your iPhone". Only the phone can fix it                                                                                                                            |
| The first moment             | The wheel's outline, without words. Usually not seen, as the watch keeps what it last knew                                                                                         |
| Wrist down (Always On)       | Units, scale, last drink. The button keeps its outline only                                                                                                                        |

A question is taken back when the phone has settled it: the session emptied, was shared or ended, or the drink is gone.

"Start" has no waiting state. The session is live on the watch from the tap, and its writes follow.

### Looks

- Black behind everything, so the screen has no edge on the watch. The rest comes from the phone's dark theme (`src/styles/theme/themes/dark.ts`): cards, borders, text, and the Add button's colour. `Theme.swift` repeats those tokens and names each source.
- The scale and the drink by drink bar use the session's colour in the user's own palette.
- The app's own typeface, scaled with the watch's text size.
- Layout is worked out from the size of the screen, from 40 mm (162 by 197 pt) to 49 mm (211 by 257 pt).

### Text size, VoiceOver, motion

- Every text follows the text size set on the watch. At the accessibility sizes the neighbouring drinks give their room to the button.
- Where the last drink's name doesn't fit, its picture and time stay.
- For VoiceOver the wheel is one adjustable button, "Add drink", with the drink and its serving as the value: "Beer, 500 ml, 5%". Swiping up or down changes the drink and speaks the new one, a double tap on the screen logs it. The units and the scale are read as one sentence.
- VoiceOver speaks in the app's language, also on a watch set to another one. It names the two pages, and says how long the session has been going in hours and minutes.
- Reduce Motion replaces the turning by a fade.

### Haptics

| Moment                      | Haptic                 |
| --------------------------- | ---------------------- |
| Each drink the wheel passes | the crown's own detent |
| A drink is logged           | `success`              |
| A session starts            | `start`                |
| A drink is taken back       | `directionDown`        |
| A drink is put back         | `directionUp`          |
| The session ends            | `stop`                 |
| Refused (the 99 limit)      | `failure`              |

## 5. Language

The watch speaks the language set in the phone app, English or Czech, and until the phone has said, the watch's own. The texts are in `WatchStrings.swift`, one struct with a value per language, so a missing translation doesn't compile. Words the phone has already are the phone's, letter for letter.

A session without a name shows the phone's default name ("Friday evening", "Páteční večer"), worked out on the watch by the same rules (`src/libs/SessionName.ts`).

## 6. What the phone sends

`src/libs/WatchBridge` puts the application context together and `ios/kiroku/WatchBridge.swift` sends it. The version stays 1 and keys are only added. A reader treats a missing key as "use the default", because a context from an older phone build can reach a newer watch.

| Key              | Value                                                                                                                                                                                         |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `watchRebuild`   | Whether to show the rebuilt screens (§8)                                                                                                                                                      |
| `profile`        | JSON: what the screens need to know about the user, below. Sent only while `watchRebuild` is true                                                                                             |
| `ongoingSession` | JSON of the live session. New in it: `shared`, true in a shared session. With the rebuilt screens on it holds the user's own entries only, which are all they show and keep the message small |

`profile`:

| Field            | Value                                                                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `units`          | Units per drink type (`drinks_to_units`)                                                                                                          |
| `orders`         | The wheel's order for each part of the day: `day`, `evening`, `night`, `late`. The watch picks by the hour the session started, as the phone does |
| `servings`       | The serving each type was last had in, in another session: `{volume_ml, abv}`. Types never had are left out                                       |
| `palette`        | The five colours of the session palette, as hex                                                                                                   |
| `unitsToColors`  | The two thresholds, `yellow` and `orange`                                                                                                         |
| `locale`         | `en` or `cs_cz`                                                                                                                                   |
| `visibility`     | The default visibility for a new session. Left out when the user never chose one                                                                  |
| `autoCloseHours` | After how many hours without a drink the server closes a session by itself (`resolveAutoCloseHours`). Left out when it doesn't                    |
| `dayStartHour`   | The hour the user's day starts at, which a session's default name goes by ([`day-boundary.md`](day-boundary.md), 6). Left out at midnight         |

The watch keeps the last profile, so it is right from the first moment of a cold start. Signing out on the phone removes it.

After a start, the phone first reads everything above from its storage and finds out whether somebody is signed in. Otherwise its cold start would look like "the session has ended" or "signed out". It waits for the storage for ten seconds at most, because a read that fails at launch can leave the rest silent until the app is restarted. Then the sign-in goes out with what the phone has. A live session it hasn't read goes out as `unread`, which leaves a session on the watch's screen as it is. `profile` is left out until everything it is made of has been read, so that no defaults replace the user's settings on the watch. Only the account is waited for longer, because without it there is no token to send and a push would sign the watch out.

## 7. One session on two devices

- Every change is an op that names only what it changes, so two devices logging at the same moment can't lose each other's drinks.
- When the phone's copy of the live session arrives, the watch keeps what it knows better: drinks it logged stay, drinks it removed stay removed. For everything else the phone's copy wins (`LiveSessionController.absorb`).
- A session the phone had and no longer has was ended or discarded there.
- A session is over `autoCloseHours` after its last drink, when the server closes it too, whatever an old copy from the phone says. Without that field it never is by itself. For a shared session the server goes by the admin's hours and everybody's drinks, which the watch doesn't know, so there it can be early or late.
- A drink the server turned down is taken out, and stays out like a removed one. A summary that counted it goes too.
- With two sessions at once, the one started on the watch stands until its `start` has been settled. If the phone has one going on by then, the watch's drinks move into it. If not, the server takes the start and closes whatever else is live; after that, only a session started later replaces it.
- The live session is kept on the watch, so a restarted app opens on it. What was ended, discarded or removed on the watch stays so, whatever an old copy from the phone says.

## 8. The flag, and the target

- `WATCH_REBUILD` in `CONST.FEATURES`, off in every build. A remote override of the same name in `config/feature_flags` turns it on, and removing the override turns it off again. It reaches the watch with the next thing the phone sends. It counts only while `SESSIONS_V2_SCHEMA` is on, and a legacy session always opens in the old screens, which are the ones that can write it.
- `Legacy/` goes when the flag does.
- **watchOS 10.2**, as before. A higher minimum can't be hidden behind a flag: the next release would take the app off Series 4, Series 5 and the first SE. Newer things sit behind availability checks: the double tap gesture needs watchOS 11.
- **Swift 6 language mode**, with isolation written out: view models are `@MainActor`, the core isn't. An `async` function without an actor of its own runs on its caller's (`SWIFT_UPCOMING_FEATURE_NONISOLATED_NONSENDING_BY_DEFAULT`). The store capture (`screenshots.yml`, `fastlane/Snapfile`) forces Swift 5 on every target, so the app has to compile in both modes.

## 9. Links

| Link                     | What it does                                                                                        |
| ------------------------ | --------------------------------------------------------------------------------------------------- |
| `kiroku-watch://add`     | Opens Add. With no session it opens the same control, whose first drink starts one. It logs nothing |
| `kiroku-watch://session` | Opens the live session. With none, the same as `add`                                                |

## 10. Checking it

- `swift test --package-path ios/KirokuWatchCore` for the units, servings, names, colours and the merging of two copies.
- `ios/Kiroku Watch AppTests` for the view model.
- `ios/Kiroku Watch AppUITests` walks every state in §4 and attaches a picture of each. A test starts the app with `-KirokuFixture <name>`, which only debug builds know.
- `OldScreensTests` there uses the old screens from start to end (`-KirokuOldScreens <name>`), with a phone that speaks off the main thread and a stand-in for the server. Swift 6 stops an app whose main actor code is run there, and those screens are what users have while the flag is off.

## 11. Open, for the owner

- The watch logs the serving the phone's Add would. Should it, or always the default?
- Undo on the last drink has no time limit here. On the phone Undo follows only a removal.
- Rounds, and ending or leaving a shared session, are not on the watch.
- Changing size and strength is not on the watch.
