//
//  WatchBridge.swift
//  Kiroku
//
//  Phone-side half of the bridge to the watch app (docs/apple-watch.md §6).
//  JS calls `updateCredential` whenever something the watch needs has changed
//  (a fresh Firebase ID token, the ongoing session, the user's preferences, a
//  feature flag); this module holds the latest payload and pushes it to the
//  watch via `WCSession.updateApplicationContext`, which is last-value-wins and
//  delivered even when the watch app is not running.
//
//  Wire contract (applicationContext; all values plist-safe, no NSNull):
//    v: Int (schema version, 1)
//    signedIn: Bool (false means: the phone has no token to give, so the watch
//      drops the one it holds, and nothing else)
//    signedOut: Bool (only `true`, and only with `signedIn: false`: a person
//      signed out on the phone or closed the account, so the watch clears its
//      own sign-in and everything it holds for that account)
//    signedOutUid: String (only with `signedIn: false`: the account a person last
//      signed out of, until somebody signs in to it again. For a watch that was
//      away and still holds that account, it means the same as `signedOut`)
//    idToken: String, uid: String, expiresAt: Double (epoch ms), apiEnv: String
//    ongoingSession: String (JSON of DrinkingSession fields; absent when none)
//    sessionsV2Schema: Bool (always true from this app: a session the watch
//      starts is schema 2. The watch reads an absent field as false)
//    watchRebuild: Bool (whether to show the rebuilt screens)
//    profile: String (JSON of WatchProfile fields; absent while watchRebuild
//      is false)
//    standalone: Bool (whether the watch may have its own sign-in; false means:
//      a linked watch unlinks itself; absent means: leave things as they are)
//    linkCode: String (single-use; the watch trades it for its own sign-in.
//      Only with `standalone`, and only until the watch says it is linked)
//
//  The watch answers with a context of its own, `{v: 1}` while it has no
//  sign-in of its own, and once it has one:
//    linkedUid: String (the account)
//    linkedWith: String (which code it used: the first 16 characters of the
//      code's SHA-256 in lowercase hex). It makes every new link a new report,
//      which WCSession would otherwise suppress for the same account.
//  JS reads it through `getWatchState`, and the `watchStateChanged` event tells
//  it when to look again.
//
//  Deliberately no per-push timestamp key: WCSession suppresses byte-identical
//  contexts and this module dedupes on the payload, both of which a
//  always-changing key would defeat.
//

import CryptoKit
import Foundation
import WatchConnectivity

@objc(WatchBridge)
final class WatchBridge: RCTEventEmitter {
    /// Serializes all state access: RN calls arrive on the module's method
    /// queue, WCSession delegate callbacks on a WatchConnectivity thread.
    private let queue = DispatchQueue(label: "cz.kiroku.watchbridge")

    /// The latest whitelisted context from JS, held so activation completing
    /// (or the watch being paired later) can push it retroactively.
    private var latest: [String: Any]?

    /// The last successfully pushed context, for dedupe.
    private var lastPushed: NSDictionary?

    /// `getWatchState` calls that wait for the session to activate: before
    /// that, WCSession knows nothing about the watch.
    private var pendingStateRequests: [RCTPromiseResolveBlock] = []

    private var hasListeners = false

    static let watchStateEvent = "watchStateChanged"

    /// The last link code that went out: whose it was, and what the watch
    /// reports once it has used it. Not the code itself.
    private struct SentCode: Equatable {
        let uid: String

        /// Nil when the login it went out in has ended. The watch may still have
        /// the sign-in it got with it, but the next login brings a new code, so
        /// no report counts until then.
        private(set) var linkedWith: String?

        var afterLogin: SentCode {
            var copy = self
            copy.linkedWith = nil
            return copy
        }

        init(uid: String, code: String) {
            self.uid = uid
            linkedWith = SHA256.hash(data: Data(code.utf8))
                .prefix(8)
                .map { String(format: "%02x", $0) }
                .joined()
        }

        init?(stored: [String: String]?) {
            guard let uid = stored?["uid"] else {
                return nil
            }
            self.uid = uid
            linkedWith = stored?["linkedWith"]
        }

        var stored: [String: String] {
            var stored = ["uid": uid]
            stored["linkedWith"] = linkedWith
            return stored
        }
    }

    private static let sentCodeKey = "WatchBridge.sentCode"

    /// Must be used on `queue`. Cleared when a person signs out, because that
    /// ends the watch's sign-in too. Stored, because it has to hold when the app
    /// is closed in between.
    private var sentCode: SentCode? {
        get {
            SentCode(stored: UserDefaults.standard.dictionary(forKey: Self.sentCodeKey) as? [String: String])
        }
        set {
            if let newValue {
                UserDefaults.standard.set(newValue.stored, forKey: Self.sentCodeKey)
            } else {
                UserDefaults.standard.removeObject(forKey: Self.sentCodeKey)
            }
        }
    }

    private static let signOutMarkKey = "WatchBridge.signOutMark"

    /// Must be used on `queue`. A person signed out, and nobody has signed in
    /// since: the account, empty when it isn't known. Stored before Firebase
    /// forgets the user, so that a launch without one can tell this from a login
    /// that ended by itself.
    private var signOutMark: String? {
        get { UserDefaults.standard.string(forKey: Self.signOutMarkKey) }
        set { UserDefaults.standard.set(newValue, forKey: Self.signOutMarkKey) }
    }

    private static let signedOutUidKey = "WatchBridge.signedOutUid"

    /// Must be used on `queue`. The account a person last signed out of, until
    /// somebody signs in to it again. It outlives the logins of other accounts:
    /// a watch that was away the whole time only gets the last context.
    private var signedOutUid: String? {
        get { UserDefaults.standard.string(forKey: Self.signedOutUidKey) }
        set { UserDefaults.standard.set(newValue, forKey: Self.signedOutUidKey) }
    }

    /// Must be used on `queue`. The account of the last credential in this
    /// launch, for a sign-out from a login that has ended already.
    private var lastUid: String?

    override static func requiresMainQueueSetup() -> Bool {
        false
    }

    override func supportedEvents() -> [String] {
        [Self.watchStateEvent]
    }

    override func startObserving() {
        queue.async {
            self.hasListeners = true
        }
    }

    override func stopObserving() {
        queue.async {
            self.hasListeners = false
        }
    }

    /// Receive a fresh credential (+ optional ongoing-session JSON) from JS and
    /// push it to the watch. Whitelists and type-checks every field so nothing
    /// non-plist-safe can reach `updateApplicationContext`.
    @objc
    func updateCredential(_ credential: NSDictionary) {
        guard WCSession.isSupported() else {
            return
        }
        queue.async {
            guard let idToken = credential["idToken"] as? String, !idToken.isEmpty else {
                return
            }
            var context: [String: Any] = ["v": 1, "signedIn": true, "idToken": idToken]
            if let uid = credential["uid"] as? String {
                context["uid"] = uid
            }
            if let expiresAt = credential["expiresAt"] as? NSNumber {
                context["expiresAt"] = expiresAt.doubleValue
            }
            if let apiEnv = credential["apiEnv"] as? String {
                context["apiEnv"] = apiEnv
            }
            if let ongoingSession = credential["ongoingSession"] as? String, !ongoingSession.isEmpty {
                context["ongoingSession"] = ongoingSession
            }
            if let sessionsV2Schema = credential["sessionsV2Schema"] as? Bool {
                context["sessionsV2Schema"] = sessionsV2Schema
            }
            if let watchRebuild = credential["watchRebuild"] as? Bool {
                context["watchRebuild"] = watchRebuild
            }
            if let profile = credential["profile"] as? String, !profile.isEmpty {
                context["profile"] = profile
            }
            if let standalone = credential["standalone"] as? Bool {
                context["standalone"] = standalone
            }
            if let linkCode = credential["linkCode"] as? String, !linkCode.isEmpty {
                context["linkCode"] = linkCode
            }
            self.lastUid = context["uid"] as? String
            self.signOutMark = nil
            if self.signedOutUid == self.lastUid {
                self.signedOutUid = nil
            }
            self.latest = context
            self.activateAndPush()
        }
    }

    /// Nobody is signed in on the phone: tell the watch to drop the phone's
    /// token, and, after `markSignOut`, everything else too.
    @objc
    func clearCredential() {
        guard WCSession.isSupported() else {
            return
        }
        queue.async {
            var context: [String: Any] = ["v": 1, "signedIn": false]
            if let mark = self.signOutMark {
                context["signedOut"] = true
                self.sentCode = nil
                if !mark.isEmpty {
                    self.signedOutUid = mark
                }
            } else {
                // The watch keeps its own sign-in, and the next person who
                // signs out has to end that one too.
                self.sentCode = self.sentCode?.afterLogin
            }
            context["signedOutUid"] = self.signedOutUid
            self.latest = context
            self.activateAndPush()
        }
    }

    /// A person is about to sign out of `uid` or to close that account; nil when
    /// the login has ended already. Resolves once that is stored.
    /// `clearCredential` tells the watch, when Firebase is done.
    @objc(markSignOut:resolver:rejecter:)
    func markSignOut(
        _ uid: String?,
        resolver resolve: @escaping RCTPromiseResolveBlock,
        rejecter _: @escaping RCTPromiseRejectBlock
    ) {
        guard WCSession.isSupported() else {
            resolve(nil)
            return
        }
        queue.async {
            self.signOutMark = uid ?? self.lastUid ?? ""
            resolve(nil)
        }
    }

    /// The sign-out failed, and the login goes on. The server may have ended the
    /// watch's sign-in already, so the watch needs a new code.
    @objc
    func cancelSignOut() {
        queue.async {
            self.signOutMark = nil
            self.sentCode = self.sentCode?.afterLogin
        }
    }

    /// Whether a watch with the app is paired, the account it is linked to, and
    /// the account a link code has gone out for since a person last signed out.
    /// Always resolves: without a watch the answer is no.
    @objc(getWatchState:rejecter:)
    func getWatchState(
        _ resolve: @escaping RCTPromiseResolveBlock,
        rejecter _: @escaping RCTPromiseRejectBlock
    ) {
        guard WCSession.isSupported() else {
            resolve(["isWatchAppInstalled": false])
            return
        }
        queue.async {
            self.pendingStateRequests.append(resolve)
            if self.activateIfNeeded() {
                self.answerStateRequests()
            }
        }
    }

    /// Must be called on `queue`. Whether the session is active. If it isn't,
    /// starts it, and `activationDidCompleteWith` picks up from there.
    private func activateIfNeeded() -> Bool {
        let session = WCSession.default
        if session.delegate !== self {
            session.delegate = self
        }
        guard session.activationState == .activated else {
            session.activate()
            return false
        }
        return true
    }

    /// Must be called on `queue`.
    private func activateAndPush() {
        // `pushIfPossible` re-runs from `activationDidCompleteWith`; the
        // payload is held in `latest`, so nothing is dropped, only delayed.
        if activateIfNeeded() {
            pushIfPossible()
        }
    }

    /// Must be called on `queue`.
    private func answerStateRequests() {
        guard !pendingStateRequests.isEmpty else {
            return
        }
        let session = WCSession.default
        let isActivated = session.activationState == .activated
        var state: [String: Any] = [
            "isWatchAppInstalled": isActivated
                && session.isPaired
                && session.isWatchAppInstalledOrSimulator,
        ]
        if let sentCode {
            state["linkCodeSentFor"] = sentCode.uid
        }
        if isActivated, let linkedUid = linkedUid(over: session) {
            state["linkedUid"] = linkedUid
        }
        let requests = pendingStateRequests
        pendingStateRequests = []
        requests.forEach { $0(state) }
    }

    /// Must be called on `queue`. Nothing is lost without a listener: JS also
    /// asks on its own, at launch and whenever the app comes to the front. Only
    /// with the session active: JS answers with `getWatchState`, which would
    /// start a session that has just failed to start once more.
    private func notifyWatchStateChanged() {
        guard hasListeners, WCSession.default.activationState == .activated else {
            return
        }
        sendEvent(withName: Self.watchStateEvent, body: nil)
    }

    /// Must be called on `queue`, with the session active. The account the watch
    /// has its own sign-in for. A report counts only when it names the last code
    /// sent: any other is about a sign-in that has ended or been replaced.
    private func linkedUid(over session: WCSession) -> String? {
        let report = session.receivedApplicationContext
        guard let sentCode,
              let linkedWith = sentCode.linkedWith,
              report["linkedUid"] as? String == sentCode.uid,
              report["linkedWith"] as? String == linkedWith else {
            return nil
        }
        return sentCode.uid
    }

    /// Must be called on `queue`, with the session active. The payload from JS
    /// plus what JS may not know yet after a launch: `standalone` and `linkCode`
    /// from the last context sent, which this one replaces and which the watch
    /// may not have read. The code only within one login. A watch that is linked
    /// has used its code, so then there is none.
    private func contextToSend(_ payload: [String: Any], over session: WCSession) -> [String: Any] {
        var context = payload
        guard let uid = payload["uid"] as? String else {
            return context
        }
        let lastSent = session.applicationContext
        if lastSent["uid"] as? String == uid {
            if context["standalone"] == nil {
                context["standalone"] = lastSent["standalone"]
            }
            if context["linkCode"] == nil,
               let code = lastSent["linkCode"] as? String,
               sentCode == SentCode(uid: uid, code: code) {
                context["linkCode"] = code
            }
        }
        if (context["standalone"] as? Bool) != true || linkedUid(over: session) == uid {
            context["linkCode"] = nil
        }
        return context
    }

    /// Must be called on `queue`.
    private func pushIfPossible() {
        let session = WCSession.default
        guard session.activationState == .activated,
              session.isPaired,
              session.isWatchAppInstalledOrSimulator,
              let latest else {
            return
        }
        let context = contextToSend(latest, over: session)
        let candidate = context as NSDictionary
        guard !candidate.isEqual(to: lastPushed as? [AnyHashable: Any] ?? [:]) else {
            return
        }
        do {
            try session.updateApplicationContext(context)
            lastPushed = candidate
            if let uid = context["uid"] as? String, let code = context["linkCode"] as? String {
                sentCode = SentCode(uid: uid, code: code)
            }
            // Keys only, never values: the payload carries the auth token.
            NSLog("[WatchBridge] pushed application context: %@", context.keys.sorted().joined(separator: ","))
        } catch {
            // Never let a watch push take the app down; the next trigger
            // (foreground, token refresh, session change) retries.
            NSLog("[WatchBridge] updateApplicationContext failed: %@", error.localizedDescription)
        }
    }
}

private extension WCSession {
    /// `isWatchAppInstalled` is the right gate on a device, but a paired
    /// simulator pair always reports `appInstalled: NO` even with the watch
    /// app installed and running: the simulator keeps no installation record
    /// for the companion to read. Gating on it there means the credential is
    /// never pushed and the watch can only ever show its reconnect screen,
    /// which is what the App Store screenshot capture needs to get past.
    /// Compiled out of every device build, so the real gate is untouched.
    var isWatchAppInstalledOrSimulator: Bool {
        #if targetEnvironment(simulator)
            return true
        #else
            return isWatchAppInstalled
        #endif
    }
}

extension WatchBridge: WCSessionDelegate {
    func session(
        _ session: WCSession,
        activationDidCompleteWith activationState: WCSessionActivationState,
        error: Error?
    ) {
        queue.async {
            self.pushIfPossible()
            self.answerStateRequests()
            // Also runs when another watch takes over.
            self.notifyWatchStateChanged()
        }
    }

    /// The watch linked or unlinked itself. Pushes again, because a code it
    /// has used goes out of the context.
    func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        queue.async {
            self.pushIfPossible()
            self.notifyWatchStateChanged()
        }
    }

    // iOS-side required stubs for multi-watch handoff.
    func sessionDidBecomeInactive(_ session: WCSession) {}

    func sessionDidDeactivate(_ session: WCSession) {
        session.activate()
    }

    /// Pairing or watch-app installation changed: re-send the held payload
    /// (dedupe reset so a re-paired watch is not skipped as "already sent").
    func sessionWatchStateDidChange(_ session: WCSession) {
        queue.async {
            self.lastPushed = nil
            self.pushIfPossible()
            self.notifyWatchStateChanged()
        }
    }
}
