# Kiroku on the wrist, outside the app

How a drink gets logged from an Apple Watch without first finding the app: Siri, the Shortcuts app, the Action button, the Smart Stack, Control Center and the watch face. And how the phone's Live Activity looks on the watch.

The app itself is in `docs/apple-watch.md`. Signing is in [`apple-watch-signing.md`](apple-watch-signing.md).

**Rule for everything here:** logging comes first. A surface earns its place by how few steps it leaves between a raised wrist and a logged drink. What it shows comes second.

---

## 1. The surfaces, by how much they shorten logging

| #   | Surface                                          | From a raised wrist                     | Logs by itself?      | Needs                                    |
| --- | ------------------------------------------------ | --------------------------------------- | -------------------- | ---------------------------------------- |
| 1   | **The "Log a drink" action** (App Intent)        | press the Action button, or say it      | yes                  | watchOS 10, nothing new to sign          |
| 2   | **Smart Stack widget** with a button             | turn the Crown, tap; on some faces, tap | yes                  | watchOS 11, the widget extension         |
| 3   | **Control**                                      | side button, tap; or the Action button  | yes                  | watchOS 26, the widget extension         |
| 4   | **Complication** on the face                     | tap, then Add in the app                | no, it opens Add     | watchOS 10, the widget extension         |
| 5   | **The phone's Live Activity** in the Smart Stack | turn the Crown, tap, then Add           | no, it opens the app | iOS 18 and watchOS 11.1, nothing to sign |

Why a complication is fourth: watchOS documents that a tap on the face opens the app, and the small ones have no room for a button. The exception is a face that shows the Smart Stack's top card, such as Siri Modular: during a session it puts the widget on the face by itself, and one tap on its button logs (seen in the watchOS 27.2 simulator).

Siri doesn't speak Czech, so saying it only helps people whose Siri is set to English. For everyone else the first row is the Action button and the Shortcuts app. The Czech phrases are there for the day it does.

The first and the fifth ship without a new target. The other three share one widget extension (§5).

## 2. What each one does

### The action

`LogDrinkIntent`, in `ios/Kiroku Watch App/Intents/`.

- **"Log a drink"** logs what Add would log now: the drink type and the serving on offer. With no session running it starts one, because a drink that waits for a session isn't logged.
- An optional drink type: "Log a beer in Kiroku".
- It answers in words, for Siri and for the Shortcuts banner: what was logged, and how many units the session has.
- It runs in the app's process, in the background. The screens show the drink at once because their own model logged it (§3).
- **"Logged" means kept on the watch.** The drink is in the app's queue, which survives a restart. The answer waits up to eight seconds for the queue to empty, because a drink left behind may wait for the next launch. When it's still there after that, with no network or an old token, the answer is the same and doesn't say so. The rebuilt app shows how many drinks are still to be sent.
- Signed out, or with the feature switched off, it opens the app and logs nothing.

![The rebuilt session screen before and after the action logged a beer](images/apple-watch-log-a-drink.webp)

Apple's own Shortcuts app has a complication with a "Run Shortcut" option, which could put logging one tap from the face without any extension of ours. Don't count on it: Apple's guide only describes shortcuts made on the iPhone, and the action lives in the watch app, so the iPhone may have nothing to offer. The same goes for the Action button's "Shortcut" choice on an Ultra. Try both on a watch before promising them to anyone.

### The widget and the complications

One widget, four families. Every family opens `kiroku-watch://add` when tapped outside a button.

| Family                 | Session running                                                     | No session                     | Launcher (switched off or signed out) |
| ---------------------- | ------------------------------------------------------------------- | ------------------------------ | ------------------------------------- |
| `accessoryRectangular` | units and elapsed time, the units scale, a button "Beer +"          | Kiroku, the same button        | Kiroku, "Open"                        |
| `accessoryCircular`    | the units figure inside the four-step scale, bent into a ring       | the Kiroku mark with a plus    | the Kiroku mark                       |
| `accessoryCorner`      | the units figure, with the word and the elapsed time along the edge | the mark, "Kiroku" on the edge | the same                              |
| `accessoryInline`      | "4.5 units"                                                         | "Kiroku"                       | "Kiroku"                              |

![The widget in the Smart Stack before and after one tap, and the app opened afterwards](images/apple-watch-widget.webp)

![The widget on the Siri Modular face before and after one tap, and the round and corner complications on Infograph](images/apple-watch-widget-face.webp)

![The widget during a session, late in a long one, without a session and signed out: in colour, tinted, dimmed and private](images/apple-watch-widget-states.webp)

- **The button says what it logs.** It carries the drink's icon and name, never a bare plus, so nothing is logged that wasn't on screen. It is the largest thing in the widget.
- **The units look as they do on the phone:** the figure in the normal text colour, the four-step scale next to it in the user's own palette, filled up to the current step in one colour. On a tinted face the scale takes the face's colour.
- **The ring isn't a goal.** It is the same scale as the phone's line. Nothing on these surfaces rewards a higher number.
- **A tap logs at once and is never asked about.** watchOS can ask when it suspects an accident (`.lowConfidenceSource`), but it asked about an ordinary tap in the simulator too, and Apple doesn't say when it does.
- **Double tap** (Series 9 and later) should press the button when the widget is in front. To check on a watch: the simulator's gesture did nothing.
- **Private when it should be.** The figure and the time are marked privacy sensitive, so a watch set to hide them in Always On does.

### The control

The same button for Control Center, the Smart Stack and the Action button of an Ultra. It logs what Add would log now. Controls exist from watchOS 26.

### The Live Activity

The phone's Live Activity already reaches the watch: by default a glass and a timer. It gets its own small layout (`supplementalActivityFamilies([.small])`): name, elapsed time, units, drinks. The rule from the phone holds: what iOS redacts stays redacted.

![The small layout at 46 mm and 40 mm: running, dimmed, redacted, in English and Czech](images/apple-watch-live-activity.webp)

`WKSupportsLiveActivityLaunchAttributeTypes` in the watch app's Info.plist makes a tap open Kiroku on the watch, in place of a screen that says "Open on iPhone". It opens the app and does nothing else. The activity's link (`kiroku://`) is the phone's, and it stays that way for a tap that ends up on the phone. The watch app ignores it, and Apple doesn't say whether the watch gets it at all. So the tap can't pick a screen: the rebuilt app opens as on any raised wrist, which with a session running is the live screen, unless Details was open a moment ago. This key can't sit behind the feature flag: with the flag off the tap opens the watch app as it was before, which picks up the phone's session its usual way.

The small layout is also what iOS shows on CarPlay's Dashboard, so it has no button. The rebuilt watch app's flag doesn't cover it. It follows the phone's own flag for the Live Activity, `LIVE_SESSION_LOCK_SCREEN`: whoever gets a Live Activity on iOS 18 gets this layout too, on the watch and in the car.

## 3. How a drink gets from the button to the server

There is one live session and one queue of unsent changes per process, and the app's model owns both. A second owner would overwrite the first one's queue. So no surface touches them:

1. The intent runs in the app's process and calls `DrinkLogCenter.logger` (`DrinkLogging.swift` in core).
2. The rebuilt app's model, registered there in `KirokuApp.init`, logs the drink the way its Add button does. The screens follow because it is their model.
3. The drink sits in the model's queue and is sent from there, also when the token is stale or the phone is away.
4. Before it returns, the intent gives the queue up to eight seconds to empty, because the system may suspend an app it only woke for this.

**Which process.** A widget button runs in the widget extension unless told otherwise. From watchOS 27 an intent can name the process it runs in (`allowedExecutionTargets`), so the button logs without opening the app. On watchOS 11 to 26 the button opens the app, which logs the drink and shows it. The drink is logged on the first tap either way.

## 4. How the face learns the units

1. The rebuilt app's model calls `GlanceCenter.publish(_:)` whenever what its screens show changes (`GlanceState.swift` in core).
2. The app writes that small record to a keychain group it shares with the widget, and reloads the widget when it would look different. The system ignores a reload while no widget of ours is on the watch, so the app asks again each time it comes to the front, and a widget looks again by itself every hour.
3. The widget draws it. Elapsed time ticks by itself.

- **What crosses over** is only what is drawn: start time, the units figure and its word, the scale step and colour, the next drink. Not the credential, the session's name, its note or its id.
- **Why the keychain and not an App Group.** An App Group has to be registered with Apple, and adding one to the watch app would replace its existing profiles. The keychain group is covered by every profile we have (`<team>.*`, read from a build of 2026-12-25). The app's own group is listed first in its entitlements, so everything the app stored before, the token included, stays out of the widget's reach.
- **Stale numbers** are the main complaint about watch complications in other apps' reviews. Six hours after the last update, a running session drops back to the state without numbers. A wrong figure is worse than none. The same goes for a record the clock says is in the future.
- **Phone drinks.** The phone's push wakes the watch app in the background, and it publishes from there. watchOS decides when, so the face can lag behind the phone by minutes.

**Rising in the Smart Stack.** The widget tells the system it is relevant while a session is running, and at no other time. No usual hours, no places, no suggestions to start: the same rule as for notifications, nothing nudges towards drinking.

## 5. The widget extension

`ios/KirokuWatchWidgets/`, target `KirokuWatchWidgets`, embedded in the watch app.

- App ID `com.kiroku.app.watchkitapp.widgets` (and `com.kiroku.app.adhoc.watchkitapp.widgets`), no capabilities.
- Two distribution profiles, `KirokuWatchWidgets` and `KirokuWatchWidgets_AdHoc`.
- Shared keychain group: `<team>.<watch app id>.glance`.

A widget can't be hidden by a feature flag: once the extension ships, Kiroku appears in the list of complications and widgets for everyone. With the flag off it is a launcher.

## 6. Left out

| Idea                                                 | Why not now                                                                                  |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| A plus button in the phone's Live Activity           | It would run on the phone, where only JavaScript can log a drink. A phone change of its own. |
| A widget or control fixed to one drink type          | Worth having once people use the first one. Needs watchOS 26 for its settings.               |
| Suggesting the widget at bars or on weekend evenings | It nudges towards drinking.                                                                  |
| Undo in the widget                                   | The app has it. In the widget it would take room from the button.                            |
| A push from the server to the widget                 | Would keep the face exact with the phone away. Needs server work and a push certificate.     |
| `transferCurrentComplicationUserInfo` from the phone | Faster than today's push, but it reaches WidgetKit complications only from watchOS 27.       |

## 7. For the owner to confirm

1. With no session running, "Log a drink" starts one.
2. The button logs what the app's Add would log: the drink type and serving on offer.
3. The face shows the units figure, the same as the phone, and hides it where the watch is set to hide private things.
4. The widget rises in the Smart Stack only while a session runs.
5. Numbers leave the face six hours after the last update.
6. A tap logs without asking first, also when watchOS suspects an accident.
7. "Log a drink" says "Logged" as soon as the drink is safe on the watch, also when it hasn't been sent. The widget's button counts it the same way.
