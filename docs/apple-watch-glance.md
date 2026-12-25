# Kiroku on the wrist, outside the app

How a drink gets logged from an Apple Watch without first finding the app: Siri, the Shortcuts app and the Action button. And how the phone's Live Activity looks on the watch.

The app itself is in `docs/apple-watch.md`. Signing is in [`apple-watch-signing.md`](apple-watch-signing.md).

**Rule for everything here:** logging comes first. A surface earns its place by how few steps it leaves between a raised wrist and a logged drink. What it shows comes second.

---

## 1. The surfaces, by how much they shorten logging

| Surface                                          | From a raised wrist                | Logs by itself?      | Needs                                        |
| ------------------------------------------------ | ---------------------------------- | -------------------- | -------------------------------------------- |
| **The "Log a drink" action** (App Intent)        | press the Action button, or say it | yes                  | watchOS 10                                   |
| **The phone's Live Activity** in the Smart Stack | turn the Crown, tap, then Add      | no, it opens the app | iOS 18 on the phone, watchOS 11 on the watch |

Siri doesn't speak Czech, so saying it only helps people whose Siri is set to English. For everyone else the action means the Action button and the Shortcuts app. The Czech phrases are there for the day it does.

**Not in the app yet:** a widget with a button for the Smart Stack, complications for the watch face and a control. They need a widget extension with an App ID and profiles of its own. They are built on the branch `feat/watch-glance-widgets`, and their part of this spec is there with them.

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

The rebuilt app's model also calls `GlanceCenter.publish(_:)` whenever what its screens show changes (`GlanceState.swift` in core). That is what a widget would draw. Nothing reads it yet.

## 4. Left out

| Idea                                       | Why not now                                                                                  |
| ------------------------------------------ | -------------------------------------------------------------------------------------------- |
| A plus button in the phone's Live Activity | It would run on the phone, where only JavaScript can log a drink. A phone change of its own. |

## 5. For the owner to confirm

1. With no session running, "Log a drink" starts one.
2. It logs what the app's Add would log: the drink type and serving on offer.
3. "Log a drink" says "Logged" as soon as the drink is safe on the watch, also when it hasn't been sent.
