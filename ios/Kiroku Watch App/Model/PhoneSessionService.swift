import Combine
import Foundation

/// The live session as the phone shows it and this watch changed it, and the
/// way of those changes to the server.
///
/// Changes go out as ops through ``SessionOpOutbox``: saved first, then sent
/// one at a time with the credential the phone handed over. Without a usable
/// credential they wait. That is not being signed out: the phone brings a new
/// one the next time it is used, and the drinks are safe until then.
@MainActor
final class PhoneSessionService: SessionService {
    typealias MakeWriter = (KirokuEnvironment) -> SessionWriting

    /// The live session on disk, so that a restarted app opens on it.
    private struct SavedSession: Codable {
        var uid: String
        var session: DrinkingSession
        /// Whether the phone has shown this session. Only then does its absence
        /// there mean it is over: one started here may not have got there yet.
        var isOnPhone = false
        /// When the server took its `start`, in epoch milliseconds. From then on
        /// it was the only one going.
        var startedOnServer: Int?
    }

    /// What is on its way to the server. One thing at a time.
    private enum Delivery: Equatable {
        case op(id: String)
        case discard(sessionId: String)
    }

    /// What has to be remembered about other sessions.
    private struct Book: Codable, Equatable {
        /// Whose ops are in the queue. Another account must not send them.
        var owner: String?
        /// Ended or discarded here. The phone can go on calling such a session
        /// live for long: the `end` may still be queued, or have passed it by.
        var finished: [String] = []
        /// Drinks removed here, for the same reason, and those the server turned
        /// down.
        var removed: [String] = []
        /// Discarded here. Their drinks still in the queue go nowhere.
        var discarded: [String] = []
        /// Discarded here, and the server doesn't know yet.
        var undelivered: [String] = []
    }

    static let sessionKey = "kiroku.liveSession.v1"
    static let bookKey = "kiroku.sessionBook.v1"
    /// How many session ids are worth keeping, and how many of drinks.
    private static let remembered = 20
    private static let rememberedDrinks = 200
    /// How long to wait for WatchConnectivity before saying there is no account.
    private static let connectingLimit: TimeInterval = 5

    var session: DrinkingSession? { current?.session }
    private(set) var refusedCount = 0
    var onChange: (() -> Void)?

    private let connectivity: SessionConnectivity
    private let phone: WatchProfileStore
    private let defaults: UserDefaults
    private let outbox: SessionOpOutbox
    private let opStore: SessionOpStoring
    private let loadCredential: () -> StoredCredential?
    private let makeWriter: MakeWriter
    private let now: () -> Date

    private var current: SavedSession?
    private var book = Book()
    private var isStarted = false
    private var hasWaitedForPhone = false
    private var delivery: Delivery?
    private var retry: Task<Void, Never>?
    private var discardRetry: Task<Void, Never>?
    private var activation: AnyCancellable?

    init(
        connectivity: SessionConnectivity = .shared,
        phone: WatchProfileStore = .shared,
        defaults: UserDefaults = .standard,
        outbox: SessionOpOutbox = SessionOpOutbox(),
        opStore: SessionOpStoring = SessionOpStore(),
        loadCredential: @escaping () -> StoredCredential? = { CredentialStore.load() },
        makeWriter: @escaping MakeWriter = { KirokuAPI(environment: $0, tokenProvider: { CredentialStore.validToken() }) },
        now: @escaping () -> Date = { Date() }
    ) {
        self.connectivity = connectivity
        self.phone = phone
        self.defaults = defaults
        self.outbox = outbox
        self.opStore = opStore
        self.loadCredential = loadCredential
        self.makeWriter = makeWriter
        self.now = now
    }

    // MARK: - SessionService

    /// The phone's word, and before it has ever said one here, the account of
    /// the credential an older build left behind.
    var accountUid: String? {
        phone.hasHeard ? phone.uid : loadCredential()?.uid
    }

    var link: SessionLink {
        guard accountUid != nil else {
            let hasHeard = phone.live != nil || connectivity.isActivated || hasWaitedForPhone
            return hasHeard ? .signedOut : .connecting
        }
        let waiting = queue
        guard !waiting.isEmpty || !book.undelivered.isEmpty else {
            return .ready
        }
        let drinks = waiting.filter { $0.type == SessionOp.OpType.addEntry.rawValue }.count
        return .waiting(count: max(drinks, 1))
    }

    func start() {
        guard !isStarted else {
            return
        }
        isStarted = true
        load()
        phone.observe(self) { [weak self] in self?.readPhone() }
        activation = connectivity.$isActivated
            .removeDuplicates()
            .receive(on: DispatchQueue.main)
            .sink { [weak self] _ in
                MainActor.assumeIsolated { self?.onChange?() }
            }
        Task { [weak self] in
            try? await Task.sleep(for: .seconds(PhoneSessionService.connectingLimit))
            self?.hasWaitedForPhone = true
            self?.onChange?()
        }
        readPhone()
        refresh()
    }

    /// The order on disk is ops, book, session. If the app dies in between, a
    /// drink that is shown is always one that is queued, and a session that is
    /// over is one whose `end` is.
    func submit(_ ops: [SessionOp], session: DrinkingSession) {
        guard let uid = accountUid else {
            return
        }
        // Only the first of these can come back as something to send, and it
        // must not leave before all of them are on disk.
        var command = SessionOpOutbox.Command.none
        for op in ops {
            let next = outbox.enqueue(op)
            if next != .none {
                command = next
            }
        }
        if !ops.isEmpty {
            saveQueue()
            book.owner = uid
            remember(ops)
            saveBook()
        }

        if !session.ongoing {
            current = nil
        } else if current?.session.id == session.id {
            current?.session = session
        } else {
            current = SavedSession(uid: uid, session: session)
        }
        saveSession()

        drive(command)
        if !ops.isEmpty {
            onChange?()
        }
    }

    /// Here the book goes first: it is what keeps the session's ops, still in
    /// the queue, from being sent.
    func discard(sessionId: String) {
        remember(finished: sessionId)
        book.discarded = Array((book.discarded + [sessionId]).suffix(PhoneSessionService.remembered))
        book.undelivered.append(sessionId)
        book.owner = accountUid
        saveBook()
        saveQueue()
        if session?.id == sessionId {
            current = nil
            saveSession()
        }
        deliverDiscards()
        onChange?()
    }

    func refresh() {
        guard isStarted else {
            return
        }
        dropIfForgotten()
        // Again, because the old screens may have written theirs over it: a drink
        // on its way when these took over is answered to them.
        saveQueue()
        drive(outbox.resume())
        deliverDiscards()
    }

    /// Let go of the queue, because the old screens are about to take it over.
    /// An op on its way stays on disk and is sent again; its id makes that safe.
    func stop() {
        saveQueue()
        isStarted = false
        onChange = nil
        activation = nil
        retry?.cancel()
        discardRetry?.cancel()
        phone.stopObserving(self)
    }

    // MARK: - The phone's side

    private func readPhone() {
        guard isStarted else {
            return
        }
        guard let uid = accountUid else {
            // It stays on disk. The same user signing in again is still in the
            // middle of the same night.
            current = nil
            onChange?()
            return
        }
        takeAccount(uid)

        switch phone.live {
        case nil, .unreadable:
            break
        case .some(.none):
            if current?.isOnPhone == true {
                current = nil
                saveSession()
            }
        case let .session(theirs):
            take(theirs)
        }
        // A context usually brings a fresh credential.
        refresh()
        onChange?()
    }

    private func take(_ theirs: DrinkingSession) {
        guard let uid = accountUid, theirs.isSchemaV2, !book.finished.contains(theirs.id),
              givesWay(to: theirs), !isForgotten(theirs, uid: uid) else {
            return
        }
        var taken = SavedSession(uid: uid, session: withOwnChanges(theirs), isOnPhone: true)
        if current?.session.id == theirs.id {
            taken.startedOnServer = current?.startedOnServer
        }
        current = taken
        saveSession()
    }

    /// Two sessions at once. The server closes all others when it takes a
    /// `start`, whichever began first. So one started here stands until the
    /// server has its `start`, and after that only one begun later replaces it.
    private func givesWay(to theirs: DrinkingSession) -> Bool {
        guard let current, current.session.id != theirs.id, !current.isOnPhone else {
            return true
        }
        guard let startedOnServer = current.startedOnServer else {
            return false
        }
        return theirs.startTime > startedOnServer
    }

    /// The phone's copy, which may be from before what was done here: with the
    /// drinks logged here and without the ones removed here.
    private func withOwnChanges(_ theirs: DrinkingSession) -> DrinkingSession {
        var session = theirs
        if let mine = current?.session, mine.id == theirs.id {
            let both = LiveSessionController()
            both.adopt(mine)
            both.absorb(theirs)
            session = both.currentSession() ?? theirs
        }
        return withQueue(session)
    }

    /// The session as the queue and the book will have it.
    private func withQueue(_ session: DrinkingSession) -> DrinkingSession {
        var session = session
        for op in outbox.pending where op.sessionId == session.id && op.type == SessionOp.OpType.addEntry.rawValue {
            guard let id = op.payload.entryId, session.entries?[id] == nil,
                  let ts = op.payload.ts, let key = op.payload.key, let uid = accountUid else {
                continue
            }
            session.addEntry(
                SessionEntry(
                    ts: ts,
                    key: key,
                    count: op.payload.count ?? 1,
                    volumeMl: op.payload.volumeMl,
                    abv: op.payload.abv,
                    source: op.payload.source ?? SessionEntry.watchSource,
                    authorUid: uid,
                    targetUid: uid,
                    createdAt: op.clientTs
                ),
                id: id
            )
        }
        for id in book.removed {
            if let entry = session.entries?[id], entry.isLive {
                session.tombstoneEntry(id: id, atMillis: entry.editedAt ?? entry.createdAt)
            }
        }
        return session
    }

    /// Carry on for `uid`: with what is on disk if it is theirs, and without a
    /// trace of it if it isn't.
    private func takeAccount(_ uid: String) {
        if let owner = book.owner, owner != uid {
            retry?.cancel()
            discardRetry?.cancel()
            delivery = nil
            outbox.restore([])
            saveQueue()
            book.undelivered = []
        }
        if book.owner != uid {
            book.owner = uid
            saveBook()
        }
        if let current, current.uid != uid {
            self.current = nil
        }
        if current == nil {
            loadSession(of: uid)
        }
    }

    /// Whether the server has closed this session by itself by now.
    ///
    /// Nobody else may say so in time: the phone never showed some sessions, and
    /// what it last said can be days old. Tonight's first drink must not go into
    /// yesterday's session. With something still to be sent it isn't over.
    private func isForgotten(_ session: DrinkingSession, uid: String) -> Bool {
        guard let hours = phone.profile.autoCloseHours,
              !queue.contains(where: { $0.sessionId == session.id }) else {
            return false
        }
        let lastDrink = session.ownDrinks(uid: uid).last?.date ?? .distantPast
        return now().timeIntervalSince(max(lastDrink, session.startDate)) > hours * 3600
    }

    private func dropIfForgotten() {
        guard let current, isForgotten(current.session, uid: current.uid) else {
            return
        }
        self.current = nil
        saveSession()
        onChange?()
    }

    // MARK: - Sending

    private func drive(_ command: SessionOpOutbox.Command) {
        switch command {
        case .none:
            break
        case let .send(op):
            send(op)
        case let .scheduleRetry(generation, delayMillis):
            retry?.cancel()
            retry = Task { [weak self] in
                try? await Task.sleep(for: .milliseconds(delayMillis))
                guard !Task.isCancelled, let self else {
                    return
                }
                self.drive(self.outbox.retryTimerFired(generation: generation))
            }
        }
    }

    private func send(_ op: SessionOp) {
        if book.discarded.contains(op.sessionId) {
            complete(op, .success)
            return
        }
        guard let writer = writer() else {
            complete(op, .transient)
            return
        }
        let mine = Delivery.op(id: op.opId)
        delivery = mine
        Task { [weak self] in
            let outcome: SessionOpOutbox.Outcome
            do {
                try await writer.apply(op)
                outcome = .success
            } catch let error as KirokuAPIError {
                outcome = error.isDeterministicRefusal ? .refused : .transient
            } catch {
                outcome = .transient
            }
            // Another account may have come in since, with a queue of its own.
            guard let self, self.isStarted, self.delivery == mine else {
                return
            }
            self.delivery = nil
            self.complete(op, outcome)
            self.deliverDiscards()
            self.onChange?()
        }
    }

    private func complete(_ op: SessionOp, _ outcome: SessionOpOutbox.Outcome) {
        guard outbox.pending.first?.opId == op.opId else {
            return
        }
        let refusedDrink = outcome == .refused && op.type == SessionOp.OpType.addEntry.rawValue
            ? op.payload.entryId
            : nil
        if let refusedDrink {
            refusedCount += 1
            // Before the queue lets go of it, or an app that dies in between
            // would show it for good.
            remember(removed: refusedDrink)
            saveBook()
        }
        let next = outbox.sendCompleted(outcome)
        saveQueue()
        if refusedDrink != nil, let session, session.id == op.sessionId {
            current?.session = withQueue(session)
            saveSession()
        }
        if outcome != .transient, op.type == SessionOp.OpType.start.rawValue, op.sessionId == current?.session.id {
            // A refused `start` closed nothing, so whatever the phone has goes.
            current?.startedOnServer = outcome == .success ? now().millis : 0
            saveSession()
        }
        drive(next)
    }

    /// Discarding goes over its own endpoint. It waits for the op on the way: a
    /// drink that lands after the delete would bring the session back.
    private func deliverDiscards() {
        guard delivery == nil, let id = book.undelivered.first, let writer = writer() else {
            return
        }
        let mine = Delivery.discard(sessionId: id)
        delivery = mine
        discardRetry?.cancel()
        Task { [weak self] in
            var isDelivered = true
            do {
                try await writer.discard(sessionId: id)
            } catch let error as KirokuAPIError {
                // Refused means there is nothing to delete any more.
                isDelivered = error.isDeterministicRefusal
            } catch {
                isDelivered = false
            }
            guard let self, self.isStarted, self.delivery == mine else {
                return
            }
            self.delivery = nil
            if isDelivered {
                self.book.undelivered.removeAll { $0 == id }
                self.saveBook()
                self.deliverDiscards()
            } else {
                self.retryDiscards()
            }
            self.onChange?()
        }
    }

    private func retryDiscards() {
        discardRetry = Task { [weak self] in
            try? await Task.sleep(for: .seconds(30))
            guard !Task.isCancelled else {
                return
            }
            self?.deliverDiscards()
        }
    }

    private func writer() -> SessionWriting? {
        guard let credential = loadCredential(), !credential.isStale, credential.uid == accountUid else {
            return nil
        }
        return makeWriter(credential.environment)
    }

    // MARK: - Disk

    /// What will be sent: not the ops of a session that was thrown away.
    private var queue: [SessionOp] {
        outbox.pending.filter { !book.discarded.contains($0.sessionId) }
    }

    private func load() {
        if let data = defaults.data(forKey: PhoneSessionService.bookKey),
           let kept = try? JSONDecoder().decode(Book.self, from: data) {
            book = kept
        }
        outbox.restore(opStore.load())
        // The app can have died between writing the queue and the book.
        remember(outbox.pending)
        // Ended on the old screens, before these took over.
        FinishedSessions(defaults: defaults).ids.forEach(remember(finished:))
        if let uid = accountUid {
            loadSession(of: uid)
        }
    }

    private func loadSession(of uid: String) {
        guard let data = defaults.data(forKey: PhoneSessionService.sessionKey) else {
            return
        }
        guard var kept = try? JSONDecoder().decode(SavedSession.self, from: data),
              kept.uid == uid, !book.finished.contains(kept.session.id) else {
            defaults.removeObject(forKey: PhoneSessionService.sessionKey)
            return
        }
        kept.session = withQueue(kept.session)
        current = kept
    }

    private func saveSession() {
        guard let current, let data = try? JSONEncoder().encode(current) else {
            defaults.removeObject(forKey: PhoneSessionService.sessionKey)
            return
        }
        defaults.set(data, forKey: PhoneSessionService.sessionKey)
    }

    private func saveQueue() {
        opStore.save(queue)
    }

    /// Note which sessions and drinks these ops do away with.
    private func remember(_ ops: [SessionOp]) {
        for op in ops {
            if op.type == SessionOp.OpType.end.rawValue {
                remember(finished: op.sessionId)
            } else if op.type == SessionOp.OpType.deleteEntry.rawValue, let id = op.payload.entryId {
                remember(removed: id)
            }
        }
    }

    private func remember(removed id: String) {
        if !book.removed.contains(id) {
            book.removed = Array((book.removed + [id]).suffix(PhoneSessionService.rememberedDrinks))
        }
    }

    private func remember(finished id: String) {
        guard !book.finished.contains(id) else {
            return
        }
        book.finished = Array((book.finished + [id]).suffix(PhoneSessionService.remembered))
        FinishedSessions(defaults: defaults).add(id)
    }

    private func saveBook() {
        if let data = try? JSONEncoder().encode(book) {
            defaults.set(data, forKey: PhoneSessionService.bookKey)
        }
    }
}
