import Foundation

/// What is known about the phone when the server calls the watch's credential
/// signed out.
public enum RelinkChance: Equatable, Sendable {
    /// Nothing speaks against it.
    case none
    /// News from the phone is still being delivered.
    case unknown
    /// The phone has sent another link code since, so it is signed in again.
    case newerCode
}

/// Keeps what the user logs on the watch until the server has it, and keeps the
/// watch's picture of the live session up to date.
///
/// **Saved first, sent second.** ``submit(_:session:)`` saves before it
/// returns, the write is sent afterwards, and it is taken off only once the
/// server has answered for it. Whatever goes wrong in between (no network, no
/// credential, the app closed at any point), the write is still there and goes
/// out again under the same key, which the server applies once.
///
/// Only a store that can't be written, or not yet, leaves a write in memory
/// alone. It counts all the same and is saved with the next try. The app ending
/// before that is the one way to lose it.
///
/// **One thing at a time, in order.** There is one worker. It sends the oldest
/// write, waits for the answer, then sends the next; it asks for the live
/// session only when nothing is waiting. So an edit can't overtake the drink it
/// edits, and an answer about the session always includes everything sent
/// before it.
///
/// It knows nothing of WatchKit, WatchConnectivity or the Keychain. Everything
/// it needs is passed in, which is what lets its tests drive time and be the
/// server.
@MainActor
public final class SessionSyncEngine {
    /// What the engine needs from the outside.
    public struct Dependencies {
        public var storage: SyncStorage
        public var transport: WatchTransport
        /// The best credential right now, nil when there is none that works.
        public var credential: @MainActor () -> SyncCredential?
        /// The server turned `credential` down. The engine doesn't use it again.
        public var credentialRefused: @MainActor (_ credential: SyncCredential) -> Void
        /// The server says the phone signed out. The engine has cleared itself.
        public var signedOutByServer: @MainActor () -> Void
        /// Awaited before every request. The place to finish swapping a new link
        /// code, because the credential it replaces may have ended. A swap that
        /// failed is worth another try when a new round begins.
        public var renewCredential: @MainActor (_ isNewRound: Bool) async -> Void
        /// Whether the phone may be signed in although the server says the
        /// watch's credential isn't any more.
        public var relinkChance: @MainActor () -> RelinkChance
        /// The time in epoch milliseconds.
        public var now: @MainActor () -> Int
        /// Wait this many milliseconds.
        public var sleep: @Sendable (Int) async throws -> Void

        public init(
            storage: SyncStorage,
            transport: WatchTransport,
            credential: @escaping @MainActor () -> SyncCredential?,
            credentialRefused: @escaping @MainActor (SyncCredential) -> Void = { _ in },
            signedOutByServer: @escaping @MainActor () -> Void = {},
            renewCredential: @escaping @MainActor (Bool) async -> Void = { _ in },
            relinkChance: @escaping @MainActor () -> RelinkChance = { .none },
            now: @escaping @MainActor () -> Int = { DrinkingSession.nowMillis() },
            sleep: @escaping @Sendable (Int) async throws -> Void = {
                try await Task.sleep(nanoseconds: UInt64($0) * 1_000_000)
            }
        ) {
            self.storage = storage
            self.transport = transport
            self.credential = credential
            self.credentialRefused = credentialRefused
            self.signedOutByServer = signedOutByServer
            self.renewCredential = renewCredential
            self.relinkChance = relinkChance
            self.now = now
            self.sleep = sleep
        }
    }

    enum Timing {
        static let firstRetryMillis = 2_000
        static let maxRetryMillis = 60_000
        /// How often an open app with a live session asks for news.
        static let pollMillis = 60_000
        /// How long to wait before believing the phone that its session is over.
        /// The phone app says so for a moment each time it starts.
        static let phoneGraceMillis = 5_000
        /// Tries of a write to a session the server doesn't have, before the
        /// watch starts that session itself. The phone's own start may be on
        /// its way.
        static let missingSessionRetries = 2
        /// Failed looks at the live session, by a server that does answer,
        /// before a start goes out without one.
        static let startCheckRetries = 4
        /// How long a drink of the phone's may take to reach the server before
        /// the server's copy counts, which doesn't have it.
        static let phoneUploadMillis = 120_000
        /// The server closes a session this long after its last drink, unless
        /// the user chose otherwise (kiroku-api, `DEFAULT_AUTO_CLOSE_HOURS`).
        static let autoCloseMillis = 24 * 60 * 60 * 1_000
    }

    private let deps: Dependencies
    private var state = SyncState()

    /// Called after anything below may have changed.
    public var onChange: (@MainActor () -> Void)?

    // MARK: State the engine doesn't save

    /// Whether the stored file has been read. Until then nothing is written.
    private var isLoaded = false
    private var lastSaved: Data?
    /// The last save failed, so the next round tries again.
    private var isUnsaved = false
    private var isActive = false
    /// Whether the phone said the watch may ask the server for the session.
    private var isStandalone = false
    /// Off for the rest of this launch once a server turns out not to have the
    /// route.
    private var canAskServer = true
    private var wantsRefresh = false
    /// How long after its last drink a session is over by itself, nil for never.
    private var autoCloseMillis: Int? = Timing.autoCloseMillis
    /// Whether that is the user's own choice, not the server's default.
    private var isAutoCloseKnown = false
    /// The phone's last snapshot, when it had a live session.
    private var phoneSession: DrinkingSession?
    /// Drinks the server has had in this launch. One it no longer has is gone,
    /// even if a copy of the phone's still shows it.
    private var seenOnServer: Set<String> = []
    /// The session the phone no longer has, while that isn't settled.
    private var droppedByPhone: String?
    private var phoneGraceIsOver = false
    /// The token at the last ``credentialsChanged()``.
    private var lastToken: String?
    /// Tokens the server turned down, so none is tried twice.
    private var refusedTokens: Set<String> = []

    /// Goes up when everything is cleared, so an answer to something from
    /// before is ignored.
    private var generation = 0
    private var worker: Task<Void, Never>?
    private var workAgain = false
    private var sending: String?
    private var failures = 0
    private var missingSessionTries: [String: Int] = [:]
    private var startCheckFailures = 0
    private var retryTimer: Task<Void, Never>?
    private var pollTimer: Task<Void, Never>?
    private var graceTimer: Task<Void, Never>?
    /// Callers of ``flush(upToMillis:)`` waiting to hear.
    private var flushes: [UUID: CheckedContinuation<Bool, Never>] = [:]

    public init(_ dependencies: Dependencies) {
        deps = dependencies
        load()
    }

    /// Whether `storage` holds writes that still have to be sent.
    public static func hasWaitingWrites(in storage: SyncStorage) -> Bool {
        guard case let .data(data) = storage.read(),
              let state = try? JSONDecoder().decode(SyncState.self, from: data) else {
            return false
        }
        return !state.writes.isEmpty
    }

    // MARK: - What there is to show

    /// The live session with this watch's waiting writes laid over it.
    public private(set) var session: DrinkingSession?

    /// The account everything here belongs to. It outlives the credential.
    public var accountUid: String? { state.uid }

    /// Writes the server doesn't have yet.
    public var pendingCount: Int { state.writes.count }

    /// How many of ``pendingCount`` are drinks.
    public var pendingDrinks: Int { state.writes.filter { $0.isOp(.addEntry) }.count }

    /// Drinks the server refused for good since the last session started here,
    /// or since ``refusalsSeen()``.
    public var refusedCount: Int { state.refusedDrinks }

    /// Whether there is an account but no credential that works for it, which
    /// only the phone can help with. Logging goes on.
    public var needsPhone: Bool { state.uid != nil && usableCredential() == nil }

    // MARK: - The user

    /// Take changes the user made on this watch, and save them before this
    /// returns if the store can be written. `copy` is the caller's copy of the
    /// session after the changes.
    ///
    /// Only ops are ever sent. A legacy session has none: it can only be written
    /// whole, over whatever the phone logged since, so it stays with the screens
    /// that do that.
    public func submit(_ ops: [SessionOp], session copy: DrinkingSession) {
        load()
        // Without an account there is nobody the drink could belong to. A store
        // that can't be read yet may well know the account, so that one waits.
        guard state.uid != nil || !isLoaded else {
            return
        }
        for op in ops where !state.writes.contains(where: { $0.id == op.opId }) {
            if let op = redirected(op) {
                take(op, copy: copy)
            }
        }
        changed()
        workNow()
    }

    /// Discard a live session: forget its waiting writes and have the server
    /// delete what it has of it.
    public func discard(sessionId: String) {
        load()
        guard state.uid != nil || !isLoaded, !state.gone.contains(sessionId) else {
            return
        }
        // One that is on the wire can't be taken back; the delete follows it.
        state.writes.removeAll { $0.sessionId == sessionId && $0.id != sending }
        state.writes.append(QueuedWrite(discarding: sessionId))
        state.gone.insert(sessionId)
        state.finish(sessionId)
        changed()
        workNow()
    }

    /// The user has been told of the drinks that were refused.
    public func refusalsSeen() {
        load()
        guard state.refusedDrinks > 0 else {
            return
        }
        state.refusedDrinks = 0
        changed()
    }

    /// Ask the server for the live session as soon as nothing is waiting.
    public func refresh() {
        wantsRefresh = true
        // Time alone can have ended the session.
        publish()
        workNow()
    }

    // MARK: - The phone and the account

    /// The account the phone is signed in to. Another account's writes are
    /// cleared; the same account's go on.
    public func signedIn(uid: String) {
        load()
        if let current = state.uid, current != uid {
            clear()
        }
        if state.uid != uid {
            state.uid = uid
            changed()
        }
        credentialsChanged()
    }

    /// The phone signed out: nothing of the account stays.
    public func signOut() {
        clear()
        deps.storage.removeAll()
        lastSaved = nil
        isLoaded = true
        publish()
    }

    /// The credential may have changed. The phone says so often, so only one that
    /// hasn't been seen yet is a reason to try again before its time.
    public func credentialsChanged() {
        publish()
        let token = usableCredential()?.token
        if token != nil, token != lastToken {
            workNow()
        }
        lastToken = token
    }

    /// Whether the watch may ask the server for the live session.
    public func setStandalone(_ standalone: Bool) {
        guard standalone != isStandalone else {
            return
        }
        isStandalone = standalone
        wantsRefresh = standalone
        publish()
        workNow()
    }

    /// The user's own choice of how long after its last drink a session is over
    /// by itself, nil for never. Until it's known, the server's default counts.
    public func setAutoClose(afterMillis millis: Int?) {
        guard !isAutoCloseKnown || millis != autoCloseMillis else {
            return
        }
        isAutoCloseKnown = true
        autoCloseMillis = millis
        publish()
    }

    /// Sessions ended or discarded on this watch, but not through here. An older
    /// snapshot from the phone must not bring them back.
    public func finishedElsewhere(_ ids: [String]) {
        load()
        let news = ids.filter { !state.finished.contains($0) }
        guard !news.isEmpty else {
            return
        }
        news.forEach { state.finish($0) }
        changed()
    }

    /// The phone's snapshot of its live session, nil when it has none.
    ///
    /// It can be behind: the phone may not know every drink the watch logged.
    /// So it only ever adds to what is known here, or removes what it carries
    /// as deleted.
    ///
    /// - Parameter isSettled: false when the phone may only be starting up. Then
    ///   having none has to last for a moment before it counts.
    public func phoneHas(_ snapshot: DrinkingSession?, isSettled: Bool = false) {
        load()
        guard let snapshot, snapshot.ongoing else {
            phoneHasNone(isSettled: isSettled)
            return
        }
        let previous = state.phoneSessionId
        phoneSession = snapshot
        state.phoneSessionId = snapshot.id
        stopDoubtingPhone()
        guard !state.finished.contains(snapshot.id) else {
            changed()
            return
        }
        let known = state.confirmed[snapshot.id]
        if isStandalone, Set((known?.entries ?? [:]).keys) != Set((snapshot.entries ?? [:]).keys) {
            // One of the two is behind. The server knows which drinks count.
            wantsRefresh = true
        }
        let news = snapshot.keepingEntries { id, _ in
            known?.entries?[id] != nil || !seenOnServer.contains(id)
        }
        state.confirmed[snapshot.id] = known.map { SessionReplica.merge(news, over: $0) } ?? news
        if let liveId = state.liveId, liveId != snapshot.id {
            // One the phone has just moved on from is over there.
            if !state.hasUnsentStart(for: liveId), previous == liveId || isLaterThanShown(snapshot) {
                state.liveId = snapshot.id
            }
            // Two different sessions: let the server say which is live.
            wantsRefresh = true
        } else {
            state.liveId = snapshot.id
        }
        changed()
        workNow()
    }

    /// Queue ops the older screens saved, each before anything logged after it.
    /// One that was taken over before isn't again. Returns whether they are
    /// safely stored.
    ///
    /// - Parameters:
    ///   - onlyIfThere: the ids of ops that are only good for a session the
    ///     server or the phone has. This watch doesn't start one for them.
    ///   - startTries: when a `start` among them went out without an answer
    ///     coming back, by op. The server may have it.
    public func takeOver(
        _ ops: [SessionOp],
        onlyIfThere: Set<String> = [],
        startTries: [String: StartTries] = [:]
    ) -> Bool {
        load()
        guard isLoaded, state.uid != nil else {
            return false
        }
        var index = 0
        for op in ops where !state.takenOver.contains(op.opId) {
            state.takenOver.insert(op.opId)
            guard !state.writes.contains(where: { $0.id == op.opId }) else {
                continue
            }
            // Never ahead of the one before it, whatever the clock said.
            index = state.writes[index...].firstIndex { write in
                write.op.map { $0.clientTs > op.clientTs } ?? false
            } ?? state.writes.endIndex
            state.writes.insert(QueuedWrite(op: op), at: index)
            index += 1
        }
        state.onlyIfThere.formUnion(onlyIfThere)
        state.startTries.merge(startTries) { $0.merged(with: $1) }
        if let start = ops.last(where: { $0.type == SessionOp.OpType.start.rawValue }),
           state.replica(of: start.sessionId)?.ongoing == true,
           isTakenOverFromShown(start) {
            state.liveId = start.sessionId
        }
        let isSaved = changed()
        workNow()
        return isSaved
    }

    /// Whether the session of a `start` the older screens saved is the one going
    /// on, and not the one shown so far. That one is over if the server got a
    /// start made after it, and an unanswered try says it may have.
    private func isTakenOverFromShown(_ start: SessionOp) -> Bool {
        guard let shown = state.shownSession, !isLeftOver(shown) else {
            return true
        }
        return state.startTries[start.opId].map { shown.startTime <= $0.last } ?? false
    }

    // MARK: - The app's life

    /// The app is on screen, or no longer is. Timers run only while it is.
    public func setActive(_ active: Bool) {
        isActive = active
        guard active else {
            retryTimer?.cancel()
            pollTimer?.cancel()
            return
        }
        load()
        refresh()
    }

    /// Try to send what is waiting, and return when that has ended one way or
    /// the other. For the moments the system lends the app in the background.
    public func flush() async {
        load()
        workNow()
        await idle()
    }

    /// Send what is waiting for as long as `millis` allows, for a drink logged
    /// outside the app that has to get out before the app is suspended.
    ///
    /// True once nothing is waiting any more. False when the time is up, when
    /// nothing can be sent, or when the oldest write has to wait for its next
    /// try. Whatever is left stays queued.
    public func flush(upToMillis millis: Int) async -> Bool {
        load()
        guard isLoaded, !state.writes.isEmpty else {
            return isLoaded
        }
        workNow()
        let id = UUID()
        let timeUp = after(millis) { $0.finishFlush(id) }
        defer { timeUp.cancel() }
        return await withCheckedContinuation { flushes[id] = $0 }
    }

    private func finishFlush(_ id: UUID) {
        flushes.removeValue(forKey: id)?.resume(returning: state.writes.isEmpty)
    }

    private func finishFlushes() {
        flushes.keys.forEach(finishFlush)
    }

    /// Return once the worker has stopped.
    func idle() async {
        while let worker {
            await worker.value
        }
    }

    // MARK: - Storage

    /// Read the stored state, unless that has been done. Called again later
    /// when the store was still locked; what was logged until then goes after
    /// what the store holds.
    private func load() {
        guard !isLoaded else {
            return
        }
        switch deps.storage.read() {
        case .none:
            isLoaded = true
        case .locked:
            return
        case .unreadable:
            deps.storage.setAside()
            isLoaded = true
        case let .data(data):
            isLoaded = true
            guard var stored = try? JSONDecoder().decode(SyncState.self, from: data) else {
                deps.storage.setAside()
                break
            }
            lastSaved = data
            if stored.unreadableWrites > 0 {
                // Keep the file for what couldn't be read, and save the rest anew.
                deps.storage.setAside()
                lastSaved = nil
                stored.unreadableWrites = 0
            }
            let early = state
            guard early != SyncState() else {
                state = stored
                changed()
                break
            }
            stored.writes += early.writes
            stored.liveId = early.liveId ?? stored.liveId
            stored.confirmed.merge(early.confirmed) { SessionReplica.merge($1, over: $0) }
            early.gone.ids.forEach { stored.gone.insert($0) }
            early.finished.ids.forEach { stored.finished.insert($0) }
            stored.phoneSessionId = early.phoneSessionId ?? stored.phoneSessionId
            stored.startTries.merge(early.startTries) { $1 }
            if let uid = early.uid, let owner = stored.uid, uid != owner {
                // Another account signed in before the store could be read.
                stored = early
            }
            state = stored
            changed()
        }
        publish()
    }

    /// Save and tell. Returns whether the state is on disk.
    @discardableResult
    private func changed() -> Bool {
        state.prune()
        defer { publish() }
        guard isLoaded else {
            return false
        }
        let encoder = JSONEncoder()
        encoder.outputFormatting = .sortedKeys
        guard let data = try? encoder.encode(state) else {
            return false
        }
        if data == lastSaved {
            return true
        }
        do {
            try deps.storage.write(data)
            lastSaved = data
            isUnsaved = false
            return true
        } catch {
            // Still in memory. The next change or round saves all of it again.
            lastSaved = nil
            isUnsaved = true
            return false
        }
    }

    private func publish() {
        session = state.shownSession.flatMap { isLeftOver($0) ? nil : $0 }
        if state.writes.isEmpty {
            finishFlushes()
        }
        onChange?()
    }

    /// Whether `session` is over although nobody has said so: the server has
    /// closed it by itself by now. Tonight's first drink must not go into it.
    ///
    /// With only the server's default to go by, that is assumed of a session
    /// nobody is left to ask about: the phone never showed it, and the server
    /// can't be asked. Should it be live after all, the phone or the server
    /// brings it back. The user's own choice counts whatever the phone last
    /// said, because that can be days old.
    private func isLeftOver(_ session: DrinkingSession) -> Bool {
        guard !state.hasWrites(for: session.id), isPastAutoClose(session) else {
            return false
        }
        return isAutoCloseKnown || (!(isStandalone && canAskServer) && state.phoneSessionId != session.id)
    }

    private func isPastAutoClose(_ session: DrinkingSession) -> Bool {
        guard let autoCloseMillis else {
            return false
        }
        let lastDrink = session.liveEntries().map(\.entry.ts).max() ?? session.startTime
        return deps.now() - max(lastDrink, session.startTime) >= autoCloseMillis
    }

    private func clear() {
        generation += 1
        state = SyncState()
        isUnsaved = false
        seenOnServer = []
        phoneSession = nil
        failures = 0
        missingSessionTries = [:]
        startCheckFailures = 0
        refusedTokens = []
        lastToken = nil
        wantsRefresh = false
        retryTimer?.cancel()
        pollTimer?.cancel()
        stopDoubtingPhone()
    }

    // MARK: - Taking changes in

    /// `op`, pointed at the session its drinks have moved to. Nil when there is
    /// nothing left for it to do.
    private func redirected(_ op: SessionOp) -> SessionOp? {
        guard let target = state.moved[op.sessionId] else {
            return op
        }
        // Tapped in the moment before the screen followed the move. A drink
        // follows; ending the session it was tapped in must not end the other.
        guard op.isAboutAnEntry else {
            return nil
        }
        return op.moved(to: target)
    }

    private func take(_ op: SessionOp, copy: DrinkingSession) {
        let id = op.sessionId
        let write = QueuedWrite(op: op)
        if write.isOp(.start) {
            state.refusedDrinks = 0
            state.liveId = id
        } else if state.liveId == nil, !state.finished.contains(id) {
            state.liveId = id
        }
        state.writes.append(write)
        if copy.id == id, state.confirmed[id] == nil {
            state.confirmed[id] = copyWithoutWaitingEntries(copy)
        }
        if write.isOp(.end) {
            state.finish(id)
        }
    }

    /// The caller's copy already has the waiting drinks in it. What is
    /// confirmed must not, or a refused drink would stay on screen.
    private func copyWithoutWaitingEntries(_ copy: DrinkingSession) -> DrinkingSession {
        var confirmed = copy
        for write in state.writes where write.sessionId == copy.id && write.isOp(.addEntry) {
            write.op?.payload.entryId.map { confirmed.entries?[$0] = nil }
        }
        confirmed.ongoing = true
        return confirmed
    }

    /// Whether `snapshot` was started after the session shown took over. For one
    /// started here that was when the server got its start, which closed
    /// whatever else was going on by then.
    private func isLaterThanShown(_ snapshot: DrinkingSession) -> Bool {
        guard let shown = state.shownSession else {
            return true
        }
        return snapshot.startTime > max(shown.startTime, state.startLanded[shown.id] ?? 0)
    }

    private func phoneHasNone(isSettled: Bool) {
        let previous = state.phoneSessionId
        phoneSession = nil
        state.phoneSessionId = nil
        changed()
        // Only a session the phone did have can be over on the phone.
        guard let previous, previous == state.liveId, !state.hasUnsentStart(for: previous) else {
            return
        }
        stopDoubtingPhone()
        droppedByPhone = previous
        wantsRefresh = true
        if isSettled {
            phoneGraceIsOver = true
            if !(isStandalone && canAskServer) {
                believePhone()
            }
            workNow()
            return
        }
        graceTimer = after(Timing.phoneGraceMillis) { engine in
            engine.phoneGraceIsOver = true
            engine.wantsRefresh = true
            engine.workNow()
        }
        workNow()
    }

    private func stopDoubtingPhone() {
        graceTimer?.cancel()
        droppedByPhone = nil
        phoneGraceIsOver = false
    }

    /// The server couldn't be asked, so the phone's word stands. The session
    /// isn't marked as finished: if the phone has it again, it comes back.
    private func believePhone() {
        guard phoneGraceIsOver, let dropped = droppedByPhone else {
            return
        }
        stopDoubtingPhone()
        if state.liveId == dropped {
            state.liveId = nil
            changed()
        }
    }

    // MARK: - The worker

    /// Start working, or have the worker look again when it's done. The user or
    /// the system has a reason to expect it now, so earlier failures don't
    /// count.
    private func workNow() {
        failures = 0
        work()
    }

    private func work() {
        guard worker == nil else {
            workAgain = true
            return
        }
        retryTimer?.cancel()
        if isUnsaved {
            changed()
        }
        worker = Task { [weak self] in
            // Whatever was asked for up to here is part of this round.
            self?.workAgain = false
            await self?.run()
            guard let self else { return }
            self.worker = nil
            if self.workAgain {
                self.workAgain = false
                self.work()
            } else {
                self.publish()
                self.finishFlushes()
                self.armPoll()
            }
        }
    }

    private func run() async {
        var isNewRound = true
        while state.uid != nil {
            let generation = generation
            await deps.renewCredential(isNewRound)
            isNewRound = false
            guard generation == self.generation else {
                continue
            }
            guard let write = state.writes.first else {
                guard wantsRefresh else {
                    return
                }
                guard isStandalone, canAskServer, let credential = usableCredential() else {
                    wantsRefresh = false
                    believePhone()
                    return
                }
                wantsRefresh = false
                let asked = state.liveId
                let result = await deps.transport.liveSession(known: asked, as: credential)
                guard generation == self.generation else {
                    continue
                }
                if !takeAnswer(result, asked: asked, credential: credential) {
                    wantsRefresh = true
                    believePhone()
                    retryLater()
                    return
                }
                continue
            }
            guard let credential = usableCredential() else {
                return
            }
            if write.startsLiveSession {
                let next = await prepareStart(write, credential: credential)
                guard generation == self.generation else {
                    continue
                }
                switch next {
                case .send:
                    break
                case .lookAgain:
                    continue
                case .wait:
                    retryLater()
                    return
                }
            }
            let earlierTries = state.startTries[write.id]
            if write.startsLiveSession {
                // Saved first: the app may end before there is an answer.
                state.startTries[write.id] = StartTries(after: earlierTries, at: deps.now())
                changed()
            }
            sending = write.id
            let attempt = await deps.transport.attempt(write, as: credential)
            sending = nil
            guard generation == self.generation else {
                continue
            }
            if write.startsLiveSession, attempt.result != .later || !attempt.mayHaveArrived {
                // Answered or never sent, so nothing is left open by this try.
                state.startTries[write.id] = earlierTries
                changed()
            }
            if !settle(attempt.result, for: write, credential: credential) {
                retryLater()
                return
            }
        }
    }

    private func usableCredential() -> SyncCredential? {
        guard let credential = deps.credential(),
              credential.uid == state.uid,
              !refusedTokens.contains(credential.token) else {
            return nil
        }
        return credential
    }

    private func retryLater() {
        let delay = min(Timing.firstRetryMillis << min(failures, 16), Timing.maxRetryMillis)
        failures += 1
        guard isActive else {
            return
        }
        retryTimer?.cancel()
        retryTimer = after(delay) { $0.work() }
    }

    private func armPoll() {
        pollTimer?.cancel()
        guard isActive else {
            return
        }
        pollTimer = after(Timing.pollMillis) { engine in
            // Also what notices a token running out while the screen is on.
            if engine.session != nil {
                engine.wantsRefresh = true
            }
            engine.work()
        }
    }

    private func after(
        _ millis: Int,
        _ action: @escaping @MainActor (SessionSyncEngine) -> Void
    ) -> Task<Void, Never> {
        let sleep = deps.sleep
        return Task { [weak self] in
            try? await sleep(millis)
            guard let self, !Task.isCancelled else { return }
            action(self)
        }
    }

    // MARK: - Answers to writes

    /// Act on how sending `write` ended. False means: wait before going on.
    private func settle(_ result: TransportResult, for write: QueuedWrite, credential: SyncCredential) -> Bool {
        let id = write.sessionId
        switch result {
        case .delivered:
            missingSessionTries[write.id] = nil
            failures = 0
            state.writes.removeAll { $0.id == write.id }
            if write.change != .discard {
                state.onServer.insert(id)
                if write.startsLiveSession {
                    // After tries without an answer there's no telling which of
                    // them the server got first. It may have been the first, so
                    // a session the phone began since goes before this one.
                    state.startLanded[id] = state.startTries[write.id]?.first ?? deps.now()
                }
                write.op?.payload.entryId.map { _ = seenOnServer.insert($0) }
                if !state.gone.contains(id) {
                    state.confirmed[id] = SessionReplica.apply(
                        write,
                        to: state.confirmed[id],
                        uid: state.uid ?? ""
                    )
                }
            }
            if state.writes.isEmpty {
                wantsRefresh = true
            }
            changed()
            return true
        case let .refused(code, message):
            return settleRefusal(of: write, code: code, message: message)
        case .later:
            // The session was discarded while this was on its way.
            if write.change != .discard, state.isBeingDiscarded(id) {
                drop(write)
                return true
            }
            return false
        case .authExpired:
            refuse(credential)
            return true
        case let .authRefused(reason):
            return settleAuthRefusal(reason, credential: credential)
        }
    }

    private func settleAuthRefusal(_ reason: AuthRefusal, credential: SyncCredential) -> Bool {
        switch (credential.kind, reason) {
        case (.own, .signedOut):
            // Said of one that was replaced while this was on its way.
            guard usableCredential()?.token == credential.token else {
                refuse(credential)
                return true
            }
            switch deps.relinkChance() {
            case .none:
                signOut()
                deps.signedOutByServer()
            case .unknown:
                return false
            case .newerCode:
                // Only this credential is over. The drinks still have an owner
                // and wait for the next one, or for the phone to sign out.
                refuse(credential)
            }
        case (.own, .unspecified):
            // The API always says why. This came from something in between, and
            // the watch can't get another credential by itself.
            return false
        default:
            refuse(credential)
        }
        return true
    }

    private func refuse(_ credential: SyncCredential) {
        refusedTokens.insert(credential.token)
        deps.credentialRefused(credential)
        publish()
    }

    private func settleRefusal(of write: QueuedWrite, code: String?, message: String?) -> Bool {
        let id = write.sessionId
        let isMissing = code == "no_session" || (code == nil && message == KirokuAPIError.missingSessionMessage)
        guard isMissing, write.op != nil, !write.isOp(.start),
              !state.onServer.contains(id), !state.gone.contains(id) else {
            drop(write, refusedWith: code ?? "")
            return true
        }
        let tries = missingSessionTries[write.id, default: 0]
        guard tries >= Timing.missingSessionRetries else {
            missingSessionTries[write.id] = tries + 1
            return false
        }
        // The phone stopped showing it a moment ago, which may not last.
        guard droppedByPhone != id || phoneGraceIsOver else {
            return false
        }
        missingSessionTries[write.id] = nil
        guard state.phoneSessionId == id || !state.onlyIfThere.contains(write.id) else {
            // The same goes for the others like it.
            state.writes.filter { $0.sessionId == id && state.onlyIfThere.contains($0.id) }
                .forEach { drop($0, refusedWith: code ?? "") }
            return true
        }
        guard let start = makeStart(for: write) else {
            drop(write, refusedWith: code ?? "")
            return true
        }
        let index = state.writes.firstIndex { $0.id == write.id } ?? 0
        let startWrite = QueuedWrite(op: start)
        state.writes.insert(startWrite, at: index)
        failures = 0
        if state.phoneSessionId == id {
            changed()
        } else {
            // Over on the phone, whose own start may still be on its way.
            state.finish(id)
            startAsFinished(startWrite, endTime: endTime(of: id))
        }
        return true
    }

    /// Take a write off that will never land. `code` is the server's reason,
    /// nil when there is nothing to report.
    private func drop(_ write: QueuedWrite, refusedWith code: String? = nil) {
        state.writes.removeAll { $0.id == write.id }
        failures = 0
        if let code {
            state.refused.append(write)
            state.refused.removeFirst(max(0, state.refused.count - SyncState.refusedKept))
            // A drink somebody deleted meanwhile isn't a lost one.
            if write.isOp(.addEntry), code != "entry_deleted", !state.isBeingDiscarded(write.sessionId) {
                state.refusedDrinks += write.op?.payload.count ?? 1
            }
            if write.isOp(.start) {
                // Without it nothing else can land either.
                state.gone.insert(write.sessionId)
                state.finish(write.sessionId)
            }
            if write.change == .discard {
                // It's still there, so it may be shown again.
                state.gone.remove(write.sessionId)
                state.finished.remove(write.sessionId)
            }
        }
        if state.writes.isEmpty {
            wantsRefresh = true
        }
        changed()
    }

    // MARK: - Starting a session

    private enum StartStep {
        case send
        case lookAgain
        case wait
    }

    /// Before a start goes out: the server closes whatever other session is
    /// live when a new one starts, and this start may be hours old. So find out
    /// first, and don't end the night the phone is in the middle of.
    private func prepareStart(_ write: QueuedWrite, credential: SyncCredential) async -> StartStep {
        let id = write.sessionId
        // The phone itself says this is the live one.
        guard state.phoneSessionId != id, !state.onServer.contains(id) else {
            return .send
        }
        // A snapshot this old says nothing about tonight.
        var other = phoneSession.flatMap { isPastAutoClose($0) ? nil : $0 }
        var isServersWord = false
        if isStandalone, canAskServer {
            let result = await deps.transport.liveSession(known: id, as: credential)
            guard state.writes.first?.id == write.id else {
                return .lookAgain
            }
            switch result {
            case let .answer(live, known):
                startCheckFailures = 0
                isServersWord = true
                if known?.id == id, known?.state != .missing {
                    state.onServer.insert(id)
                    return .send
                }
                // The server may take a while to close one that is over.
                other = live.flatMap { isAutoCloseKnown && isPastAutoClose($0) ? nil : $0 }
                if let live {
                    state.onServer.insert(live.id)
                }
            case .unsupported:
                canAskServer = false
            case let .later(answered):
                startCheckFailures += answered ? 1 : 0
                guard startCheckFailures >= Timing.startCheckRetries else {
                    return .wait
                }
                // The server works but can't answer this. Keeping the drinks
                // back for good would be worse than closing a session.
                startCheckFailures = 0
                return .send
            case .authExpired:
                refuse(credential)
                return .lookAgain
            case let .authRefused(reason):
                return settleAuthRefusal(reason, credential: credential) ? .lookAgain : .wait
            }
        }
        // A session ended here is one the user wants closed.
        guard let other, other.id != id, !state.finished.contains(other.id) else {
            return .send
        }
        let end = endTime(of: id)
        if end == nil, other.isSchemaV2, other.shared != true {
            // The server may have had this start already, and then it closed the
            // other session, which the phone hasn't heard yet. The same write
            // again settles that. A session begun since is another matter: its
            // start closed this one.
            if !isServersWord, let tries = state.startTries[write.id], other.startTime <= tries.last {
                return .send
            }
            moveDrinks(from: id, to: other)
        } else {
            startAsFinished(write, endTime: end)
            if end == nil, other.shared == true {
                goOn(in: other, after: id)
            }
        }
        return .lookAgain
    }

    /// When a session ended whose `end` is still waiting.
    private func endTime(of id: String) -> Int? {
        let end = state.writes.first { $0.sessionId == id && $0.isOp(.end) }?.op
        return end.map { $0.payload.endTime ?? $0.clientTs }
    }

    /// Both devices started a session while apart. It's one night, so this
    /// watch's drinks go into the session that is already going on.
    private func moveDrinks(from id: String, to other: DrinkingSession) {
        state.writes = state.writes.compactMap { write in
            guard write.sessionId == id, let op = write.op else {
                return write
            }
            return op.isAboutAnEntry ? QueuedWrite(op: op.moved(to: other.id)) : nil
        }
        state.moved[id] = other.id
        state.confirmed[other.id] = confirmedByServer(other)
        if state.liveId == id {
            state.liveId = other.id
        }
        state.finish(id)
        changed()
    }

    /// The phone's session has other people in it, who would see drinks logged
    /// before this watch knew of it. So those stay in a session of their own, and
    /// what's logged from here on goes into the phone's.
    private func goOn(in other: DrinkingSession, after id: String) {
        state.finish(id)
        state.confirmed[other.id] = confirmedByServer(other)
        state.liveId = other.id
        changed()
    }

    /// Have the server store the session as one that's already over, which
    /// leaves the live one alone. Drinks can still be added to it.
    private func startAsFinished(_ write: QueuedWrite, endTime: Int?) {
        guard var op = write.op, let index = state.writes.firstIndex(where: { $0.id == write.id }) else {
            return
        }
        let startTime = op.payload.startTime ?? op.clientTs
        let lastDrink = state.replica(of: write.sessionId)?.liveEntries().last?.entry.ts
        op.opId = PushID.generate()
        op.payload.type = SessionType.edit.rawValue
        op.payload.endTime = max(startTime, endTime ?? lastDrink ?? startTime)
        state.writes[index] = QueuedWrite(op: op)
        changed()
    }

    /// A `start` for the session `write` needs, from what is known of it. Nil
    /// when nothing is known and there is no drink to save.
    private func makeStart(for write: QueuedWrite) -> SessionOp? {
        let known = state.confirmed[write.sessionId]
        guard known != nil || write.isOp(.addEntry) else {
            return nil
        }
        let startTime = known?.startTime ?? write.op?.payload.ts ?? deps.now()
        return SessionOp(
            opId: PushID.generate(),
            sessionId: write.sessionId,
            type: .start,
            payload: SessionOp.Payload(
                startTime: startTime,
                timezone: known?.timezone ?? TimeZone.current.identifier,
                type: SessionType.live.rawValue,
                visibility: known?.visibility,
                endTime: max(startTime, known?.endTime ?? startTime)
            ),
            clientTs: deps.now()
        )
    }

    // MARK: - Answers about the live session

    /// Act on the server's answer. False means: ask again later.
    private func takeAnswer(_ result: LiveSessionResult, asked: String?, credential: SyncCredential) -> Bool {
        switch result {
        case let .answer(live, known):
            failures = 0
            if phoneGraceIsOver {
                stopDoubtingPhone()
            }
            take(live: live, known: known?.id == asked ? known : nil)
            changed()
            return true
        case .unsupported:
            canAskServer = false
            believePhone()
            return true
        case .later:
            return false
        case .authExpired:
            refuse(credential)
            wantsRefresh = true
            return true
        case let .authRefused(reason):
            wantsRefresh = true
            return settleAuthRefusal(reason, credential: credential)
        }
    }

    private func take(live: DrinkingSession?, known: KnownSession?) {
        if let known, known.state != .missing {
            state.onServer.insert(known.id)
        }
        let shown = state.liveId
        if let live {
            state.onServer.insert(live.id)
            let isEndingHere = state.writes.contains {
                $0.sessionId == live.id && ($0.isOp(.end) || $0.change == .discard)
            }
            guard !isEndingHere else {
                return
            }
            state.finished.remove(live.id)
            state.confirmed[live.id] = confirmedByServer(live)
            guard let shown, shown != live.id else {
                state.liveId = live.id
                return
            }
            // Started here and not sent yet: the start settles it. Started on
            // the phone and not there yet: it will be.
            guard !state.hasUnsentStart(for: shown), !isOnItsWayFromPhone(shown, after: live) else {
                return
            }
            if known?.id == shown, known?.state != .live {
                state.finish(shown)
            }
            state.liveId = live.id
            return
        }
        guard let shown, !state.hasUnsentStart(for: shown) else {
            return
        }
        switch known?.state {
        case .ended:
            state.finish(shown)
        case .missing where state.onServer.contains(shown):
            state.gone.insert(shown)
            state.finish(shown)
        case .missing, .live, nil:
            break
        }
    }

    /// The server's copy, which replaces what was known before: a drink it
    /// lacks is gone, whether or not anything says so (a declined one just
    /// disappears). Only a drink the phone logged a moment ago may still be on
    /// its way there.
    private func confirmedByServer(_ live: DrinkingSession) -> DrinkingSession {
        let onServer = live.entries ?? [:]
        defer { seenOnServer.formUnion(onServer.keys) }
        guard let phoneSession, phoneSession.id == live.id else {
            return live
        }
        let justLogged = deps.now() - Timing.phoneUploadMillis
        return SessionReplica.merge(live, over: phoneSession.keepingEntries { id, entry in
            onServer[id] != nil || (!seenOnServer.contains(id) && entry.createdAt > justLogged)
        })
    }

    private func isOnItsWayFromPhone(_ id: String, after live: DrinkingSession) -> Bool {
        guard state.phoneSessionId == id, !state.onServer.contains(id),
              let session = state.confirmed[id] else {
            return false
        }
        return session.startTime >= live.startTime
    }
}

private extension DrinkingSession {
    func keepingEntries(_ isKept: (String, SessionEntry) -> Bool) -> DrinkingSession {
        var session = self
        session.entries = entries?.filter { isKept($0.key, $0.value) }
        return session
    }
}

private extension SessionOp {
    /// Whether this changes one drink, and nothing about the session itself.
    var isAboutAnEntry: Bool {
        payload.entryId != nil
    }

    /// The same change in another session. A new id, because the server may
    /// remember an answer under the old one.
    func moved(to sessionId: String) -> SessionOp {
        var op = self
        op.opId = PushID.generate()
        op.sessionId = sessionId
        return op
    }
}
