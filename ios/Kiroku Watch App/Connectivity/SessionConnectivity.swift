//
//  SessionConnectivity.swift
//  Kiroku Watch App
//
//  Watch-side half of the bridge from the phone (docs/apple-watch.md §6).
//  The phone's `WatchBridge` native module pushes an application context with
//  the Firebase credential and the current ongoing-session snapshot; this class
//  receives it, caches the credential in the Keychain (CredentialStore), and
//  publishes both to the view model.
//
//  Wire contract (all plist-safe; `ongoingSession` travels as a JSON string):
//    v: Int (schema version, 1)
//    signedIn: Bool (false means: the phone has no token to give, so clear the
//    cached one)
//    signedOut: Bool (true beside signedIn = false: a person signed out or
//    closed the account, so clear that too, with its session and everything
//    not sent yet)
//    signedOutUid: String (beside signedIn = false: the account a person last
//    signed out of. Means the same as signedOut if it's this watch's account,
//    and nothing if it isn't)
//    idToken: String, uid: String, expiresAt: Double (epoch ms), apiEnv: String
//    ongoingSession: String (JSON of DrinkingSession fields; absent when none)
//    sessionsV2Schema: Bool (the phone's SESSIONS_V2_SCHEMA flag; absent = false)
//    watchRebuild: Bool, profile: String (JSON; both read by WatchProfileStore)
//    standalone: Bool (the phone's WATCH_STANDALONE flag; absent = no change)
//    linkCode: String (swapped once for the watch's own credential)
//
//  And back to the phone:
//    v: Int (1)
//    linkedUid: String (the account this watch has its own credential for;
//    absent when it has none, or one so old that it needs a new code)
//    linkedWith: String (which link code that was made with, see
//    `WatchLinker.fingerprint(of:)`; there whenever linkedUid is)
//

import Combine
import Foundation
import os
import WatchConnectivity

/// Receives credential + ongoing-session pushes from the phone over
/// `WCSession`. `updateApplicationContext` is last-value-wins and delivered in
/// the background, and WCSession persists the last received context across
/// launches, so between the Keychain and `receivedApplicationContext` a
/// cold-started watch app has the newest credential the phone ever sent.
///
/// `@unchecked Sendable`: the callbacks arrive on WatchConnectivity's queue, and
/// everything published changes on the main one.
final class SessionConnectivity: NSObject, ObservableObject, @unchecked Sendable {
    static let shared = SessionConnectivity()

    /// The last credential received from the phone (or restored from the
    /// Keychain on launch). Nil when the phone has none to give.
    @Published private(set) var credential: StoredCredential?

    /// The account the phone is signed in to. It outlives the credential: a
    /// token that ran out or was refused doesn't change whose drinks these are.
    /// Nil after a sign-out or before first pairing.
    @Published private(set) var accountUid: String?

    /// The phone's ongoing live-session snapshot, when one exists. The watch
    /// adopts its id so watch taps land in the same session (no duplicate).
    @Published private(set) var ongoingSession: DrinkingSession?

    /// Whether `WCSession` finished activating.
    @Published private(set) var isActivated = false

    /// Whether the phone writes new sessions as Sessions v2 (its
    /// `SESSIONS_V2_SCHEMA` flag). A session the watch starts on its own
    /// follows the same shape, so phone and watch never disagree.
    @Published private(set) var sessionsV2Schema = false

    /// What the phone last said about its account.
    enum PhoneNews: Equatable {
        /// Nothing yet in this launch.
        case none
        case signedOut
        case signedIn(PhoneContext)
    }

    struct PhoneContext: Equatable {
        let uid: String
        let session: DrinkingSession?
        /// Nil when the phone didn't say.
        let standalone: Bool?
        /// False when the phone has a session that can't be read here.
        let isSessionReadable: Bool
    }

    @MainActor private(set) var phoneNews = PhoneNews.none

    /// Called on every context from the phone, and on a sign-out by the server.
    @MainActor var onPhoneNews: (() -> Void)?

    /// Called when the credential or the activation state changed.
    @MainActor var onChange: (() -> Void)?

    private let service: WatchLinkService & WatchTransport
    private let defaults: UserDefaults
    private let isConnected: Bool
    /// Contexts whose token is saved while the rest is on its way to the main
    /// queue.
    private let arriving = OSAllocatedUnfairLock(initialState: 0)
    /// Who else reads each context.
    private let forward: @Sendable ([String: Any]) -> Void

    /// Whether the context WatchConnectivity kept from before this launch, if
    /// any, has been taken in.
    @MainActor private var hasHeardFromSession = false

    /// Swaps the phone's link code for the watch's own credential.
    @MainActor private(set) lazy var linker: WatchLinker = {
        let defaults = defaults
        let linker = WatchLinker(store: KeychainOwnCredentialStore(), service: service) {
            if let id = defaults.string(forKey: Self.watchIDKey) {
                return id
            }
            let id = UUID().uuidString.lowercased()
            defaults.set(id, forKey: Self.watchIDKey)
            return id
        }
        linker.onChange = { [weak self] in
            self?.credential = CredentialStore.load()
            self?.reportLink()
            self?.onChange?()
        }
        return linker
    }()

    private static let accountUidKey = "kiroku.accountUid"
    private static let watchIDKey = "kiroku.watchID"
    private static let lastContextKey = "kiroku.lastContext"
    private static let signedOutKey = "kiroku.signedOutContext"
    private static let sessionsV2SchemaKey = "kiroku.sessionsV2Schema"

    /// True when the watch has no usable token, which drives the
    /// "Open Kiroku on your phone to reconnect." UI. Time passing can flip
    /// this without a publish; action paths re-check via `CredentialStore`.
    ///
    /// Read from the store: the screens ask on ``credential``'s announcement,
    /// which comes before the property has its new value.
    var needsPhoneReconnect: Bool {
        CredentialStore.load()?.isStale ?? true
    }

    override private convenience init() {
        self.init(service: APIWatchTransport(), defaults: .standard, isConnected: true)
    }

    /// - Parameter isConnected: false keeps WatchConnectivity out of it, for
    ///   tests that drive ``apply(_:)`` themselves.
    init(
        service: WatchLinkService & WatchTransport,
        defaults: UserDefaults,
        isConnected: Bool,
        forward: @escaping @Sendable ([String: Any]) -> Void = { WatchProfileStore.receive($0) }
    ) {
        self.service = service
        self.defaults = defaults
        self.isConnected = isConnected
        self.forward = forward
        super.init()
        // Restore from the Keychain first so a cold start is signed in even
        // before WCSession activates or delivers anything.
        credential = CredentialStore.load()
        accountUid = defaults.string(forKey: Self.accountUidKey) ?? credential?.uid
        if let accountUid {
            // Nil can also mean that nothing can be read yet.
            defaults.set(accountUid, forKey: Self.accountUidKey)
        }
        // What the phone last said, so a session started before it says it
        // again gets the right shape.
        sessionsV2Schema = defaults.bool(forKey: Self.sessionsV2SchemaKey)
        // Before the phone is heard: its next token can be from a later sign-in,
        // and what was logged since the earlier one would count as older.
        SessionOpStore(defaults: defaults).adoptUnowned(for: accountUid, with: CredentialStore.loadPhone())
        guard isConnected, WCSession.isSupported() else {
            return
        }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    /// Apply a received application context. Internal so unit tests can drive
    /// it with hand-built dictionaries (no WCSession involved).
    func apply(_ context: [String: Any]) {
        let lastUid = defaults.string(forKey: Self.accountUidKey)
        let isOwnSignOut = lastUid != nil && context["signedOutUid"] as? String == lastUid
        let isSignOut = context["signedIn"] as? Bool == false && (context["signedOut"] as? Bool == true || isOwnSignOut)
        let newCredential = StoredCredential(context: context)
        let linkCode = context["linkCode"] as? String
        if let credential = newCredential {
            let mark = ContextMark(uid: credential.uid, expiresAt: credential.expiresAt, linkCode: linkCode)
            if isFromBeforeSignOut(mark) {
                return
            }
            defaults.set(mark.stored, forKey: Self.lastContextKey)
        }

        // Tolerant decode: a snapshot that fails to parse leaves the session
        // nil without discarding the credential.
        var newSession: DrinkingSession?
        if let json = context["ongoingSession"] as? String,
           let data = json.data(using: .utf8) {
            newSession = try? JSONDecoder().decode(DrinkingSession.self, from: data)
        }
        let isSessionReadable = newSession != nil || context["ongoingSession"] == nil

        let isAnotherAccount = newCredential.map { lastUid != nil && $0.uid != lastUid } ?? false
        if isSignOut || isAnotherAccount {
            // The queue is kept per account.
            SessionOpStore(defaults: defaults).clear()
            defaults.removeObject(forKey: Self.accountUidKey)
        }
        arriving.withLock { $0 += 1 }
        if let newCredential {
            CredentialStore.save(newCredential)
            defaults.set(newCredential.uid, forKey: Self.accountUidKey)
        } else {
            CredentialStore.clearPhone()
        }
        // A phone without a token says nothing about the shape, and a session can
        // be started without one.
        let newSessionsV2Schema = newCredential != nil || isSignOut
            ? context["sessionsV2Schema"] as? Bool ?? false
            : defaults.bool(forKey: Self.sessionsV2SchemaKey)
        defaults.set(newSessionsV2Schema, forKey: Self.sessionsV2SchemaKey)
        let standalone = context["standalone"] as? Bool

        DispatchQueue.main.async {
            // The account first: what follows is that account's.
            if let newCredential {
                self.accountUid = newCredential.uid
            } else if isSignOut {
                self.accountUid = nil
            }
            if let newCredential {
                self.phoneNews = .signedIn(PhoneContext(
                    uid: newCredential.uid,
                    session: newSession,
                    standalone: standalone,
                    isSessionReadable: isSessionReadable
                ))
                self.linker.phoneSays(WatchLinker.PhoneAccount(
                    uid: newCredential.uid,
                    apiEnv: newCredential.apiEnv,
                    standalone: standalone,
                    linkCode: linkCode
                ))
            } else if isSignOut {
                self.phoneNews = .signedOut
                self.linker.phoneSays(nil)
            }
            self.credential = CredentialStore.load()
            self.ongoingSession = newSession
            self.sessionsV2Schema = newSessionsV2Schema
            self.onPhoneNews?()
            self.arriving.withLock { $0 -= 1 }
            self.onChange?()
        }
        // After the block above, so that its readers find all of the context.
        forward(context)
    }

    /// The API answered 401 or 407 to a request signed with `token`. Drop it and
    /// publish, so the reconnect banner appears immediately; the phone's next
    /// push restores the credential. One that replaced it meanwhile stays.
    ///
    /// The watch's own credential isn't dropped on that alone: the phone may be
    /// far away, and a 401 can come from something other than the API. The
    /// server is asked first.
    ///
    /// - Parameter token: nil stands for the one in use now.
    func markCredentialRejected(token: String? = nil) {
        let rejected = token ?? CredentialStore.load()?.idToken
        guard let own = CredentialStore.loadOwn(), own.token == rejected else {
            if let rejected {
                CredentialStore.dropPhone(token: rejected)
            }
            DispatchQueue.main.async {
                self.credential = CredentialStore.load()
                self.onChange?()
            }
            return
        }
        Task { @MainActor in
            // A new link code settles it without asking.
            await renewCredential(isNewRound: true)
            if CredentialStore.loadOwn() == own {
                let answer = await service.liveSession(known: nil, as: own.syncCredential)
                switch answer {
                case .authRefused(.signedOut) where CredentialStore.loadOwn() == own && relinkChance == .none:
                    signedOutByServer()
                case .authRefused(.signedOut) where relinkChance == .unknown:
                    break
                case .authRefused(.signedOut), .authRefused(.expired), .authRefused(.invalid):
                    linker.credentialRefused(own.token)
                default:
                    break
                }
            }
            credential = CredentialStore.load()
        }
    }

    /// Swap a link code that hasn't been swapped yet. A watch that already has
    /// a credential waits for the new one: the phone may have signed out and in
    /// again, and then only that one works.
    @MainActor
    func renewCredential(isNewRound: Bool) async {
        // A new token must not be used before it's known what came with it: a
        // start sent without a look at the phone's session would close that one.
        while arriving.withLock({ $0 }) > 0 {
            await withCheckedContinuation { done in
                DispatchQueue.main.async { done.resume() }
            }
        }
        if isNewRound {
            linker.retry()
        }
        if linker.linkedUid != nil {
            await linker.settle()
        }
    }

    /// Whether the phone may be signed in although the server says this watch's
    /// credential isn't any more.
    @MainActor
    var relinkChance: RelinkChance {
        if linker.hasNewerCode {
            return .newerCode
        }
        let isExpectingNews = isConnected && WCSession.isSupported()
            && (!hasHeardFromSession || WCSession.default.hasContentPending)
        return isExpectingNews ? .unknown : .none
    }

    /// ``SessionSync`` was turned down with `refused`.
    @MainActor
    func credentialRefused(_ refused: SyncCredential) {
        switch refused.kind {
        case .own:
            linker.credentialRefused(refused.token)
        case .phone:
            CredentialStore.dropPhone(token: refused.token)
            credential = CredentialStore.load()
            onChange?()
        }
    }

    /// The server says the phone signed out. The phone's own word may still be
    /// on its way, and WatchConnectivity hands out the last context again at
    /// every launch until then, so that one must not sign the watch back in.
    @MainActor
    func signedOutByServer() {
        if let last = defaults.dictionary(forKey: Self.lastContextKey) {
            defaults.set(last, forKey: Self.signedOutKey)
        }
        SessionOpStore(defaults: defaults).clear()
        defaults.removeObject(forKey: Self.accountUidKey)
        accountUid = nil
        linker.signedOut()
        CredentialStore.clear()
        phoneNews = .signedOut
        credential = nil
        ongoingSession = nil
        onPhoneNews?()
        onChange?()
        // The rebuilt screens' settings are the account's as well.
        forward(["signedIn": false, "signedOut": true])
    }

    /// What tells one context of the phone from another. The code itself stays
    /// out of the defaults.
    private struct ContextMark {
        let uid: String
        let expiresAt: Double
        let code: String?

        init(uid: String, expiresAt: Double, linkCode: String?) {
            self.uid = uid
            self.expiresAt = expiresAt
            code = linkCode.map(WatchLinker.fingerprint(of:))
        }

        var stored: [String: Any] {
            var stored: [String: Any] = ["uid": uid, "expiresAt": expiresAt]
            stored["code"] = code
            return stored
        }
    }

    /// Whether this context is the one from before the server's sign-out, or an
    /// older one. One that carries another link code never is: the phone only
    /// gets a code while it's signed in.
    private func isFromBeforeSignOut(_ context: ContextMark) -> Bool {
        guard let signedOut = defaults.dictionary(forKey: Self.signedOutKey) else {
            return false
        }
        if signedOut["uid"] as? String == context.uid,
           let expiresAt = signedOut["expiresAt"] as? Double, context.expiresAt <= expiresAt,
           context.code == nil || context.code == signedOut["code"] as? String {
            return true
        }
        defaults.removeObject(forKey: Self.signedOutKey)
        return false
    }

    /// The context for the phone.
    @MainActor
    var linkReport: [String: Any] {
        guard let report = linker.report else {
            return ["v": 1]
        }
        return ["v": 1, "linkedUid": report.linkedUid, "linkedWith": report.linkedWith]
    }

    /// Tell the phone which account this watch is linked to, so it knows
    /// whether to send a link code.
    @MainActor
    private func reportLink() {
        guard isConnected, WCSession.default.activationState == .activated else {
            return
        }
        do {
            try WCSession.default.updateApplicationContext(linkReport)
        } catch {
            // Reported again at the next activation.
            NSLog("[SessionConnectivity] could not report the link: %@", error.localizedDescription)
        }
    }

    /// Stay awake until what WatchConnectivity woke the app for has arrived and
    /// a link code in it was swapped. For the background task only.
    @MainActor
    func finishDeliveries() async {
        for _ in 0..<40 where isConnected && WCSession.default.hasContentPending {
            try? await Task.sleep(nanoseconds: 200_000_000)
        }
        // The last delivery is handed over on the main queue.
        await withCheckedContinuation { done in
            DispatchQueue.main.async { done.resume() }
        }
        await linker.settle()
    }
}

extension SessionConnectivity: WCSessionDelegate {
    // watchOS only requires this activation callback (the DidBecomeInactive /
    // DidDeactivate pair is iOS-side, for multi-watch handoff).
    func session(
        _ session: WCSession,
        activationDidCompleteWith activationState: WCSessionActivationState,
        error: Error?
    ) {
        DispatchQueue.main.async {
            self.isActivated = activationState == .activated
            self.reportLink()
            self.onChange?()
        }
        // Cold-start path: WCSession persists the last delivered context, so a
        // push sent while the watch app was dead is available right here.
        let persisted = session.receivedApplicationContext
        if !persisted.isEmpty {
            apply(persisted)
        }
        // After what `apply` left on the main queue.
        DispatchQueue.main.async {
            self.hasHeardFromSession = true
        }
    }

    func session(
        _ session: WCSession,
        didReceiveApplicationContext applicationContext: [String: Any]
    ) {
        apply(applicationContext)
    }
}
