//
//  SessionSync.swift
//  Kiroku Watch App
//
//  What the screens and the intents log through: the observable face of
//  `SessionSyncEngine`, wired to the Keychain, the phone and the app's life.
//  See docs/apple-watch-offline.md.
//

import Combine
import Foundation
import WatchKit

/// Everything the user logs on the watch goes in here, and the live session to
/// show comes out. ``submit(_:session:)`` saves a drink before it's sent, and it
/// reaches the server when it can.
@MainActor
final class SessionSync: ObservableObject {
    static let shared = SessionSync()

    enum Link: Equatable {
        /// The first moment after launch, before anything is known.
        case connecting
        /// There is no account. Only the phone can change that.
        case signedOut
        /// Signed in, nothing waiting.
        case ready
        /// Signed in, with `count` writes the server doesn't have yet. Being
        /// offline is fine.
        case waiting(count: Int)
    }

    @Published private(set) var link = Link.connecting

    /// The live session to show: what the server and the phone know, plus this
    /// watch's unsent drinks. Nil when none is live. Changes when another
    /// device logs, ends or discards.
    @Published private(set) var session: DrinkingSession?

    /// The account, nil when signed out. Use it as `authorUid`.
    @Published private(set) var accountUid: String?

    /// Whether a session started here is schema 2 (what the phone says).
    @Published private(set) var sessionsV2Schema = false

    /// The account is known, but nothing can be sent until the phone app is
    /// opened. Logging still works and is kept.
    @Published private(set) var needsPhone = false

    /// How many of the waiting writes are drinks.
    @Published private(set) var waitingDrinks = 0

    /// Drinks the server refused for good, until ``refusalsSeen()``.
    @Published private(set) var refusedCount = 0

    /// Called after any of the above changed, for callers that don't observe.
    var onChange: (() -> Void)?

    /// The background refresh this asks for, by name.
    nonisolated static let refreshTask = "kiroku.sync"

    private let connectivity: SessionConnectivity
    private let storage: SyncStorage
    private let oldQueue: SessionOpStoring
    /// What the old screens and these tell each other: which sessions are over.
    private let finished: FinishedSessions
    private let connectingLimit: TimeInterval
    private let engine: SessionSyncEngine

    /// Whether the engine is in use: the new screens are on, or an earlier run
    /// of them left something to send.
    private var isRunning = false
    /// Whether the new screens are on, and with them the queue of the old ones.
    private var isStarted = false
    /// In the middle of ``asOneChange(_:)``.
    private var isChanging = false
    /// Whether the engine knows what was finished on the old screens.
    private var hasToldFinished = false
    /// Whether the phone had its time to say who is signed in.
    private var hasWaitedForPhone = false
    private var isSceneActive = false
    private var isFinishing = false

    init(
        connectivity: SessionConnectivity = .shared,
        storage: SyncStorage = SyncFileStorage.standard(),
        transport: WatchTransport = APIWatchTransport(),
        oldQueue: SessionOpStoring = SessionOpStore(),
        finished: FinishedSessions = FinishedSessions(),
        connectingLimit: TimeInterval = 5,
        now: @escaping @MainActor () -> Int = { DrinkingSession.nowMillis() },
        sleep: @escaping @Sendable (Int) async throws -> Void = { try await Task.sleep(for: .milliseconds($0)) }
    ) {
        self.connectivity = connectivity
        self.storage = storage
        self.oldQueue = oldQueue
        self.finished = finished
        self.connectingLimit = connectingLimit
        engine = SessionSyncEngine(SessionSyncEngine.Dependencies(
            storage: storage,
            transport: transport,
            credential: { CredentialStore.syncCredential() },
            credentialRefused: { [weak connectivity] in connectivity?.credentialRefused($0) },
            signedOutByServer: { [weak connectivity] in connectivity?.signedOutByServer() },
            renewCredential: { [weak connectivity] in await connectivity?.renewCredential(isNewRound: $0) },
            relinkChance: { [weak connectivity] in connectivity?.relinkChance ?? .none },
            now: now,
            sleep: sleep
        ))
        engine.onChange = { [weak self] in self?.publish() }
        connectivity.onPhoneNews = { [weak self] in self?.takePhoneNews() }
        connectivity.onChange = { [weak self] in self?.credentialsChanged() }
    }

    // MARK: - The surface

    /// When the new screens come on: at launch, or when the flag does.
    func start() {
        guard !isStarted else {
            return
        }
        isStarted = true
        asOneChange {
            run()
            if let uid = engine.accountUid {
                signedIn(uid: uid)
            }
            takeOverOldQueue()
        }
        Task { [weak self, connectingLimit] in
            try? await Task.sleep(for: .seconds(connectingLimit))
            self?.hasWaitedForPhone = true
            self?.publish()
        }
    }

    /// When the old screens come back. They have a queue of their own, so what
    /// is still waiting here is sent from here, and nothing new comes in.
    func stop() {
        guard isStarted else {
            return
        }
        isStarted = false
        hasToldFinished = false
        onChange = nil
        link = .connecting
        session = nil
        restIfDone()
    }

    /// Everything the user logs: start, add, edit, delete, end. Saved before
    /// it's sent, sent in order, each exactly once. `session` is the caller's
    /// copy after the change.
    ///
    /// A change that can't be saved (the disk is full, or the watch hasn't been
    /// unlocked since it started) counts all the same. It stays in memory and is
    /// saved with the next try, so it's lost only if the app ends before that.
    func submit(_ ops: [SessionOp], session: DrinkingSession) {
        run()
        engine.submit(ops, session: session)
        for op in ops where op.type == SessionOp.OpType.end.rawValue {
            finished.add(op.sessionId)
        }
        finishIfOffScreen()
    }

    /// Discard a live session. Queued like the rest, so it works offline.
    func discard(sessionId: String) {
        run()
        engine.discard(sessionId: sessionId)
        finished.add(sessionId)
        finishIfOffScreen()
    }

    /// The user has been told of the drinks that were refused.
    func refusalsSeen() {
        engine.refusalsSeen()
    }

    /// The user's own choice of how long after its last drink a session is over
    /// by itself, nil for never.
    func setAutoClose(afterHours hours: Double?) {
        engine.setAutoClose(afterMillis: hours.map { Int($0 * 3_600_000) })
    }

    /// Ask the server for the live session now.
    func refresh() {
        run()
        engine.refresh()
    }

    /// Send what is waiting, for a drink logged outside the app that has to get
    /// out before watchOS suspends it. True once nothing is waiting; false when
    /// the time is up or it can't be sent now. Nothing is ever dropped.
    func flush(upTo seconds: TimeInterval) async -> Bool {
        run()
        return await engine.flush(upToMillis: Int(seconds * 1000))
    }

    // MARK: - The app's life (KirokuApp)

    func sceneChanged(isActive: Bool) {
        isSceneActive = isActive
        if isActive {
            connectivity.linker.retry()
            // The new screens were switched off with drinks still waiting.
            if !isRunning, SessionSyncEngine.hasWaitingWrites(in: storage) {
                run()
            }
        }
        guard isRunning else {
            return
        }
        engine.setActive(isActive)
        finishIfOffScreen()
    }

    /// WatchConnectivity woke the app.
    func finishDeliveries() async {
        await wait(upTo: Self.backgroundSeconds) { [self] in
            await connectivity.finishDeliveries()
            if isRunning, engine.pendingCount > 0, !Task.isCancelled {
                _ = await engine.flush(upToMillis: 5_000)
            }
        }
    }

    /// watchOS gives a background task 15 seconds in all. This is for everything
    /// one of them does here.
    nonisolated static let backgroundSeconds: TimeInterval = 10

    /// The background refresh asked for in ``finishIfOffScreen()``.
    func runInBackground(upTo seconds: TimeInterval = SessionSync.backgroundSeconds) async {
        guard isRunning || SessionSyncEngine.hasWaitingWrites(in: storage) else {
            return
        }
        run()
        await wait(upTo: seconds) { [connectivity, engine] in
            await connectivity.linker.settle()
            if !Task.isCancelled {
                _ = await engine.flush(upToMillis: Int(seconds * 1000))
            }
        }
        if engine.pendingCount > 0 {
            askForRefresh()
        }
    }

    // MARK: - Internals

    /// Return when `work` is done, the time is up or this task is cancelled,
    /// whichever comes first. A request that is out by then isn't waited for:
    /// what it carries stays queued until its answer is in.
    private func wait(upTo seconds: TimeInterval, for work: @escaping @MainActor () async -> Void) async {
        let (end, signal) = AsyncStream.makeStream(of: Void.self)
        let working = Task {
            await work()
            signal.finish()
        }
        let timer = Task {
            try? await Task.sleep(nanoseconds: UInt64(seconds * 1_000_000_000))
            signal.finish()
        }
        for await _ in end {}
        working.cancel()
        timer.cancel()
    }

    private func run() {
        guard !isRunning else {
            return
        }
        isRunning = true
        if CredentialStore.loadOwn() != nil {
            // The phone may not have said so in this launch yet.
            engine.setStandalone(true)
        }
        if let uid = connectivity.accountUid {
            signedIn(uid: uid)
        }
        // Heard before this began, so it isn't a phone that is starting up.
        takePhoneNews(isSettled: true)
        engine.credentialsChanged()
        if isSceneActive {
            engine.setActive(true)
        }
    }

    /// Nothing is left to send and the old screens are on.
    private func restIfDone() {
        guard isRunning, !isStarted, engine.pendingCount == 0 else {
            return
        }
        isRunning = false
        engine.setActive(false)
    }

    /// Before the engine hears of the phone's session, which can be one that is
    /// over.
    private func signedIn(uid: String) {
        let isNew = engine.accountUid != uid
        engine.signedIn(uid: uid)
        if isStarted, isNew || !hasToldFinished {
            hasToldFinished = true
            engine.finishedElsewhere(finished.ids)
        }
    }

    /// Several steps that the screens hear of once, at the end: in between, a
    /// session that is over could still look live.
    private func asOneChange(_ steps: () -> Void) {
        let isOutermost = !isChanging
        isChanging = true
        steps()
        if isOutermost {
            isChanging = false
            publish()
        }
    }

    private func takePhoneNews(isSettled: Bool = false) {
        sessionsV2Schema = connectivity.sessionsV2Schema
        guard isRunning else {
            if connectivity.phoneNews == .signedOut {
                engine.signOut()
            }
            return
        }
        asOneChange {
            switch connectivity.phoneNews {
            case .none:
                break
            case .signedOut:
                engine.signOut()
            case let .signedIn(context):
                signedIn(uid: context.uid)
                if let standalone = context.standalone {
                    engine.setStandalone(standalone)
                }
                if context.isSessionReadable {
                    engine.phoneHas(context.session, isSettled: isSettled)
                }
                takeOverOldQueue()
            }
        }
    }

    private func credentialsChanged() {
        if isRunning {
            engine.credentialsChanged()
        }
        publish()
    }

    /// Take what the old screens still had to send, if it's this account's. It
    /// stays with them until it's safely stored here.
    private func takeOverOldQueue() {
        guard isStarted, let uid = engine.accountUid else {
            return
        }
        oldQueue.adoptUnowned(for: uid, with: CredentialStore.loadPhone())
        let ops = oldQueue.load()
        guard !ops.isEmpty else {
            return
        }
        let isOurs = oldQueue.owner().map { $0 == uid } ?? true
        if !isOurs || engine.takeOver(
            ops,
            onlyIfThere: oldQueue.onlyIfThere(),
            startTries: oldQueue.startTries()
        ) {
            oldQueue.save([])
        }
    }

    private func publish() {
        guard !isChanging else {
            return
        }
        guard isStarted else {
            restIfDone()
            return
        }
        let link: Link
        if engine.accountUid == nil {
            let hasHeard = connectivity.isActivated || connectivity.phoneNews != .none || hasWaitedForPhone
            link = hasHeard ? .signedOut : .connecting
        } else {
            link = engine.pendingCount == 0 ? .ready : .waiting(count: engine.pendingCount)
        }
        // Only what changed, so the screens aren't redrawn for nothing.
        let changes = [
            set(\.accountUid, engine.accountUid),
            set(\.needsPhone, engine.needsPhone && !connectivity.linker.canLink),
            set(\.waitingDrinks, engine.pendingDrinks),
            set(\.refusedCount, engine.refusedCount),
            set(\.session, engine.session),
            set(\.link, link),
        ]
        if changes.contains(true) {
            onChange?()
        }
    }

    /// Returns whether it changed.
    private func set<Value: Equatable>(
        _ keyPath: ReferenceWritableKeyPath<SessionSync, Value>,
        _ value: Value
    ) -> Bool {
        guard self[keyPath: keyPath] != value else {
            return false
        }
        self[keyPath: keyPath] = value
        return true
    }

    /// The wrist is down, or an intent logged something without the app on
    /// screen: ask for the time to send it, and for another go later in case
    /// that isn't enough. watchOS may give neither; the drink is on disk.
    private func finishIfOffScreen() {
        guard !isSceneActive, !isFinishing, engine.pendingCount > 0 else {
            return
        }
        isFinishing = true
        askForRefresh()
        let done = DispatchSemaphore(value: 0)
        ProcessInfo.processInfo.performExpiringActivity(withReason: Self.refreshTask) { expired in
            // Called a second time, on another thread, when the time is up.
            guard !expired else {
                done.signal()
                Task { @MainActor in self.isFinishing = false }
                return
            }
            Task { @MainActor in
                _ = await self.engine.flush(upToMillis: 20_000)
                self.isFinishing = false
                done.signal()
            }
            done.wait()
        }
    }

    private func askForRefresh() {
        WKApplication.shared().scheduleBackgroundRefresh(
            withPreferredDate: Date(timeIntervalSinceNow: 15 * 60),
            userInfo: Self.refreshTask as NSString
        ) { @Sendable error in
            // WatchKit doesn't say on which thread it calls this.
            if let error {
                NSLog("[SessionSync] no background refresh: %@", error.localizedDescription)
            }
        }
    }
}
