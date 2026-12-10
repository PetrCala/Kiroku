//
//  LiveActivityBridge.swift
//  Kiroku
//
//  Phone-side half of the live drinking session on the lock screen (Sessions v2
//  RFC §8). Shaped like WatchBridge.swift: a fire-and-forget `@objc` module that
//  holds the native state JS cannot, in this case the running ActivityKit
//  activity.
//
//  JS owns the decision (it watches the ongoing session in Onyx and calls
//  `start` / `update` / `end`); this module owns the ActivityKit call and every
//  reason not to make one. Nothing here throws back into JS: a device on iOS
//  16.1 or older, a user who turned Live Activities off, and a system that
//  refuses the request all end the same way, quietly.
//
//  Wire contract (all values plist-safe, no NSNull):
//    sessionId: String, startedAt: Double (epoch ms), deepLink: String
//    name: String, unitsText: String, drinkCount: Int, drinksLabel: String
//    publicStatus, publicHint, publicSettingsHint: String (optional)
//  `end` takes nothing: it clears the lock screen whatever is on it.
//
//  One thing does travel back to JS: the activity's APNs push token, as the
//  `liveActivityPushToken` event. ActivityKit mints it per activity and may
//  rotate it, so it arrives asynchronously rather than as a return value. JS
//  hands it to kiroku-api's device registry, where W6c will look it up to push
//  an update for a shared session.
//
//  The elapsed time is deliberately NOT in the payload. It is derived from
//  `startedAt` by `Text(timerInterval:)` in the widget, so the clock keeps
//  ticking while the app is suspended and JS never sends a formatted string.
//

import ActivityKit
import Foundation

// `@unchecked Sendable` because the compiler cannot see it: every piece of
// mutable state below is only ever touched on `queue`.
@objc(LiveActivityBridge)
final class LiveActivityBridge: RCTEventEmitter, @unchecked Sendable {
    /// Serializes state access: RN calls arrive on the module's method queue,
    /// ActivityKit completions on whatever thread the system picks.
    private let queue = DispatchQueue(label: "cz.kiroku.liveactivity")

    /// The running activity. Typed `Any` because `Activity` is iOS 16.2+ while
    /// this class has to exist on every version the app supports.
    private var storedActivity: Any?

    /// The last ActivityKit call handed to `enqueue`, so the next one can wait
    /// for it.
    private var lastWork: Task<Void, Never>?

    /// Watches `pushTokenUpdates` for the running activity. Cancelled and
    /// replaced whenever the activity is.
    private var tokenObserver: Task<Void, Never>?

    /// The last token seen, held so a token that arrives before JS subscribes
    /// (or while it is torn down) is delivered rather than lost.
    private var pendingToken: (sessionId: String, token: String)?

    private var hasListeners = false

    // RCTEventEmitter declares this, so it is an override here (unlike in
    // WatchBridge, which is a plain NSObject).
    override static func requiresMainQueueSetup() -> Bool {
        false
    }

    override func supportedEvents() -> [String] {
        [Self.pushTokenEvent]
    }

    static let pushTokenEvent = "liveActivityPushToken"

    override func startObserving() {
        queue.async {
            self.hasListeners = true
            self.flushPendingToken()
        }
    }

    override func stopObserving() {
        queue.async {
            self.hasListeners = false
        }
    }

    /// Must be called on `queue`.
    private func flushPendingToken() {
        guard hasListeners, let pending = pendingToken else {
            return
        }
        pendingToken = nil
        sendEvent(
            withName: Self.pushTokenEvent,
            body: ["sessionId": pending.sessionId, "token": pending.token]
        )
    }

    /// Must be called on `queue`. Holds the token until JS is listening.
    fileprivate func deliver(token: String, for sessionId: String) {
        pendingToken = (sessionId: sessionId, token: token)
        flushPendingToken()
    }

    /// A session went live. Starts an activity, or retargets an existing one
    /// when it belongs to a different session (a session that ended while the
    /// app was dead leaves its activity behind).
    @objc
    func start(_ payload: NSDictionary) {
        queue.async {
            guard #available(iOS 16.2, *) else {
                return
            }
            self.startActivity(payload)
        }
    }

    /// Something in the session changed: a drink, a rename, the unit total.
    @objc
    func update(_ payload: NSDictionary) {
        queue.async {
            guard #available(iOS 16.2, *) else {
                return
            }
            self.updateActivity(payload)
        }
    }

    /// The session closed, or there is none to show. Takes the activity off
    /// the lock screen at once; nothing stays behind as a summary.
    @objc
    func end() {
        queue.async {
            guard #available(iOS 16.2, *) else {
                return
            }
            self.endEverything()
        }
    }

    /// Must be called on `queue`. ActivityKit's calls are async, and
    /// unstructured tasks start in no promised order, so each one waits for
    /// the one before it. Two quick drinks must not reach the lock screen
    /// newest first, and an end must not be overtaken by the update before it.
    fileprivate func enqueue(_ work: @escaping @Sendable () async -> Void) {
        let previous = lastWork
        lastWork = Task {
            _ = await previous?.value
            await work()
        }
    }
}

@available(iOS 16.2, *)
private extension LiveActivityBridge {
    var activity: Activity<KirokuSessionAttributes>? {
        get { storedActivity as? Activity<KirokuSessionAttributes> }
        set { storedActivity = newValue }
    }

    func date(from payload: NSDictionary, key: String) -> Date? {
        guard let ms = payload[key] as? NSNumber else {
            return nil
        }
        return Date(timeIntervalSince1970: ms.doubleValue / 1000)
    }

    func attributes(from payload: NSDictionary) -> KirokuSessionAttributes? {
        guard let sessionId = payload["sessionId"] as? String,
              !sessionId.isEmpty,
              let startedAt = date(from: payload, key: "startedAt"),
              let deepLink = payload["deepLink"] as? String,
              !deepLink.isEmpty
        else {
            return nil
        }
        return KirokuSessionAttributes(
            sessionId: sessionId,
            startedAt: startedAt,
            deepLink: deepLink
        )
    }

    func state(from payload: NSDictionary) -> KirokuSessionAttributes.ContentState {
        KirokuSessionAttributes.ContentState(
            name: payload["name"] as? String ?? "",
            unitsText: payload["unitsText"] as? String ?? "",
            drinkCount: (payload["drinkCount"] as? NSNumber)?.intValue ?? 0,
            drinksLabel: payload["drinksLabel"] as? String ?? "",
            publicStatus: payload["publicStatus"] as? String,
            publicHint: payload["publicHint"] as? String,
            publicSettingsHint: payload["publicSettingsHint"] as? String
        )
    }

    /// Adopt an activity this process did not start. iOS keeps activities
    /// alive across app launches, so after a cold start the module's own
    /// reference is nil while the activity is still on the lock screen. Only
    /// a live one counts: one that has just been ended can still be listed
    /// for a moment, and it can no longer be updated.
    func adoptRunningActivity() {
        if activity == nil {
            activity = Activity<KirokuSessionAttributes>.activities.first {
                $0.activityState == .active
            }
        }
    }

    func startActivity(_ payload: NSDictionary) {
        guard ActivityAuthorizationInfo().areActivitiesEnabled,
              let attributes = attributes(from: payload)
        else {
            return
        }
        adoptRunningActivity()
        if let running = activity, running.attributes.sessionId == attributes.sessionId {
            // Already showing this session; a start is then just an update.
            // After a cold start nothing follows its token yet.
            if tokenObserver == nil {
                observePushToken(of: running)
            }
            updateActivity(payload)
            return
        }
        // Whatever is still up belongs to another session, and may not sit
        // next to the new activity.
        endEverything()
        do {
            // `.token` asks ActivityKit for an APNs token for this activity,
            // so the server can push an update to it (W6c).
            let started = try Activity<KirokuSessionAttributes>.request(
                attributes: attributes,
                content: ActivityContent(state: state(from: payload), staleDate: nil),
                pushType: .token
            )
            activity = started
            observePushToken(of: started)
            NSLog("[LiveActivityBridge] started an activity")
        } catch {
            // Over the system's activity budget, or disabled between the
            // check and the request. The next drink retries.
            NSLog("[LiveActivityBridge] could not start: %@", error.localizedDescription)
        }
    }

    func updateActivity(_ payload: NSDictionary) {
        adoptRunningActivity()
        guard let running = activity else {
            // Nothing to update: either the session predates the feature or
            // the user dismissed the activity. `start` is what revives it.
            return
        }
        let content = ActivityContent(state: state(from: payload), staleDate: nil)
        enqueue { await running.update(content) }
    }

    /// Ends every activity of this type, not just the one this module
    /// started, so an orphan from a previous launch cannot outlive the
    /// session it belongs to. Dismissal is immediate: a session that closed
    /// has no business on the lock screen.
    func endEverything() {
        let running = Activity<KirokuSessionAttributes>.activities
        activity = nil
        // The tokens die with their activities; one still waiting for JS to
        // subscribe must not be handed over afterwards.
        tokenObserver?.cancel()
        tokenObserver = nil
        pendingToken = nil
        guard !running.isEmpty else {
            return
        }
        enqueue {
            for one in running {
                await one.end(nil, dismissalPolicy: .immediate)
            }
        }
    }

    /// Must be called on `queue`. Follows the activity's push token for as
    /// long as it runs: ActivityKit mints the first one a moment after the
    /// request and may rotate it later. An activity adopted after a cold
    /// start already has one, which is read directly rather than trusting
    /// the sequence to replay it.
    func observePushToken(of running: Activity<KirokuSessionAttributes>) {
        tokenObserver?.cancel()
        let sessionId = running.attributes.sessionId
        if let current = running.pushToken {
            deliver(token: hexString(current), for: sessionId)
        }
        tokenObserver = Task { [weak self] in
            for await data in running.pushTokenUpdates {
                guard let self else {
                    return
                }
                let token = hexString(data)
                self.queue.async {
                    self.deliver(token: token, for: sessionId)
                }
            }
        }
    }
}

/// APNs wants the token as lowercase hex.
private func hexString(_ data: Data) -> String {
    data.map { String(format: "%02x", $0) }.joined()
}
