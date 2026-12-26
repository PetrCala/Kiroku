import Foundation
import XCTest
@testable import KirokuWatchCore

/// Time that moves only when a test says so.
@MainActor
final class TestClock {
    private(set) var now = 1_700_000_000_000
    private var sleepers: [UUID: Sleeper] = [:]

    private struct Sleeper {
        let wakeAt: Int
        let continuation: CheckedContinuation<Void, Error>
    }

    func sleep(_ millis: Int) async throws {
        let id = UUID()
        let wakeAt = now + millis
        try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
                if Task.isCancelled {
                    continuation.resume(throwing: CancellationError())
                } else {
                    sleepers[id] = Sleeper(wakeAt: wakeAt, continuation: continuation)
                }
            }
        } onCancel: {
            Task { @MainActor in
                self.sleepers.removeValue(forKey: id)?.continuation.resume(throwing: CancellationError())
            }
        }
    }

    /// The waits still running, shortest first.
    var waits: [Int] { sleepers.values.map { $0.wakeAt - now }.sorted() }

    func advance(_ millis: Int) {
        now += millis
        for (id, sleeper) in sleepers.sorted(by: { $0.value.wakeAt < $1.value.wakeAt }) where sleeper.wakeAt <= now {
            sleepers[id] = nil
            sleeper.continuation.resume()
        }
    }
}

/// Let everything that can run without time passing run.
@MainActor
func letItRun() async {
    for _ in 0..<60 {
        await Task.yield()
    }
}

/// A server that follows the API's own rules for ops, idempotency keys and the
/// one live session a user has. It counts how often each write was applied.
@MainActor
final class FakeServer: WatchTransport {
    enum Fault {
        /// The request never arrives.
        case offline
        /// It arrives and is applied, and the answer doesn't come back.
        case answerLost
        /// Something answers without doing anything.
        case answers(TransportResult)
    }

    let clock: TestClock
    var sessions: [String: DrinkingSession] = [:]
    var latestId: String?
    /// Used up one per request; then `fault` holds.
    var nextFaults: [Fault] = []
    var fault: Fault?
    /// Overrides what asking for the live session answers.
    var liveSessionFault: LiveSessionResult?
    var hasLiveSessionRoute = true
    /// How the server sees a token, when it isn't happy with it.
    var badTokens: [String: TransportResult] = [:]
    /// Awaited by every request before anything happens.
    var onArrival: (@MainActor () async -> Void)?

    private(set) var answered: [String: TransportResult] = [:]
    /// How many times each write changed something.
    private(set) var applied: [String: Int] = [:]
    /// The writes that arrived, in order, repeats included.
    private(set) var arrived: [QueuedWrite] = []
    private(set) var tokensUsed: [String] = []
    private(set) var questions = 0

    init(clock: TestClock) {
        self.clock = clock
    }

    var appliedTwice: [String] { applied.filter { $0.value > 1 }.map(\.key) }
    var arrivedOps: [String] { arrived.map { $0.op?.type ?? "discard" } }
    var live: DrinkingSession? { latestId.flatMap { sessions[$0] }.flatMap { $0.ongoing ? $0 : nil } }

    // MARK: WatchTransport

    func attempt(_ write: QueuedWrite, as credential: SyncCredential) async -> SendAttempt {
        await onArrival?()
        let fault = nextFaults.isEmpty ? fault : nextFaults.removeFirst()
        if case .offline = fault {
            return SendAttempt(result: .later, mayHaveArrived: false)
        }
        return SendAttempt(result: answer(to: write, as: credential, fault: fault), mayHaveArrived: true)
    }

    func send(_ write: QueuedWrite, as credential: SyncCredential) async -> TransportResult {
        await attempt(write, as: credential).result
    }

    private func answer(to write: QueuedWrite, as credential: SyncCredential, fault: Fault?) -> TransportResult {
        tokensUsed.append(credential.token)
        if let bad = badTokens[credential.token] {
            return bad
        }
        if case let .answers(result) = fault {
            return result
        }
        let result = receive(write, uid: credential.uid)
        if case .answerLost = fault {
            return .later
        }
        return result
    }

    func liveSession(known: String?, as credential: SyncCredential) async -> LiveSessionResult {
        await onArrival?()
        questions += 1
        if let liveSessionFault {
            return liveSessionFault
        }
        switch nextFaults.isEmpty ? fault : nil {
        case .offline, .answerLost, .answers(.later):
            return .later(answered: false)
        case .answers, nil:
            break
        }
        switch badTokens[credential.token] {
        case .authExpired:
            return .authExpired
        case let .authRefused(reason):
            return .authRefused(reason)
        default:
            break
        }
        guard hasLiveSessionRoute else {
            return .unsupported
        }
        let state: KnownSession? = known.map { id in
            KnownSession(id: id, state: sessions[id].map { $0.ongoing ? .live : .ended } ?? .missing)
        }
        return .answer(live: live, known: state)
    }

    // MARK: The rules

    /// What the idempotency middleware and the route do with one write.
    @discardableResult
    func receive(_ write: QueuedWrite, uid: String) -> TransportResult {
        arrived.append(write)
        if let answer = answered[write.id] {
            return answer
        }
        let result: TransportResult
        switch write.change {
        case let .op(op):
            result = apply(op, uid: uid)
        case .discard:
            sessions[write.sessionId] = nil
            latestId = sessions.values.max { $0.startTime < $1.startTime }?.id
            result = .delivered
        }
        // Only a success is remembered; a refused write may be tried again.
        if result == .delivered {
            answered[write.id] = result
            applied[write.id, default: 0] += 1
        }
        return result
    }

    private func apply(_ op: SessionOp, uid: String) -> TransportResult {
        let payload = op.payload
        if op.type == "start" {
            guard sessions[op.sessionId] == nil else {
                return .delivered
            }
            let isLive = payload.type != "edit"
            if isLive {
                for (id, other) in sessions where other.ongoing {
                    sessions[id]?.ongoing = false
                    sessions[id]?.endTime = other.liveEntries().last?.entry.ts ?? other.startTime
                }
                latestId = op.sessionId
            }
            sessions[op.sessionId] = DrinkingSession(
                id: op.sessionId,
                startTime: payload.startTime ?? 0,
                endTime: payload.endTime ?? payload.startTime ?? 0,
                timezone: payload.timezone ?? "UTC",
                type: isLive ? .live : .edit,
                ongoing: isLive,
                schemaVersion: 2,
                visibility: payload.visibility ?? "friends"
            )
            return .delivered
        }
        guard var session = sessions[op.sessionId] else {
            return .refused(code: "no_session", message: "No such session")
        }
        guard session.isSchemaV2 else {
            return .refused(code: nil, message: "Session is not a schema 2 session")
        }
        if op.type == "end" {
            session.ongoing = false
            session.endTime = payload.endTime ?? clock.now
            sessions[op.sessionId] = session
            return .delivered
        }
        let id = payload.entryId ?? ""
        let existing = session.entries?[id]
        if op.type != "delete_entry", existing?.deleted == true {
            return .refused(code: "entry_deleted", message: "Entry was deleted")
        }
        switch op.type {
        case "add_entry":
            session.addEntry(
                SessionEntry(
                    ts: payload.ts ?? 0,
                    key: payload.key ?? "",
                    count: payload.count ?? 0,
                    volumeMl: payload.volumeMl,
                    abv: payload.abv,
                    source: payload.source ?? "",
                    authorUid: uid,
                    targetUid: uid,
                    createdAt: existing?.createdAt ?? clock.now,
                    editedAt: existing == nil ? nil : clock.now
                ),
                id: id
            )
        case "edit_entry", "delete_entry":
            guard var entry = existing else {
                return .refused(code: "no_entry", message: "No such entry")
            }
            if op.type == "delete_entry" {
                entry.deleted = true
            } else {
                entry.count = payload.count ?? entry.count
            }
            entry.editedAt = clock.now
            session.entries?[id] = entry
        default:
            return .refused(code: nil, message: "Unknown op type")
        }
        sessions[op.sessionId] = session
        return .delivered
    }
}

/// The watch's disk. It outlives a launch; a handle to it doesn't.
final class FakeDisk {
    var stored = StoredSync.none
    var setAside: [Data] = []
    var saves = 0
    var isFull = false

    final class Handle: SyncStorage {
        let disk: FakeDisk
        /// A killed app can't save any more.
        var isAlive = true

        init(_ disk: FakeDisk) { self.disk = disk }

        func read() -> StoredSync { disk.stored }

        func write(_ data: Data) throws {
            guard isAlive else { return }
            if disk.isFull { throw CocoaError(.fileWriteOutOfSpace) }
            disk.saves += 1
            disk.stored = .data(data)
        }

        func setAside() {
            if case let .data(data) = disk.stored { disk.setAside.append(data) }
            disk.stored = .none
        }

        func removeAll() {
            guard isAlive else { return }
            disk.stored = .none
            disk.setAside = []
        }
    }
}

/// A watch with one engine at a time, driven the way the app drives it.
@MainActor
final class TestWatch {
    nonisolated static let uid = "uid-1"

    let server: FakeServer
    let clock: TestClock
    let disk = FakeDisk()
    private(set) var engine: SessionSyncEngine!
    private var handle: FakeDisk.Handle!

    var credential: SyncCredential?
    var refusedCredentials: [SyncCredential] = []
    var signedOutByServer = 0
    /// The credential a newer link code from the phone would bring, until it has.
    var newerCodeBrings: SyncCredential?
    /// News from the phone is still being delivered.
    var isExpectingNews = false
    /// What becomes of swapping it.
    var codeOutcome = CodeOutcome.linked

    enum CodeOutcome {
        case linked
        /// Refused by the server, or no answer.
        case failed
    }

    var isStandalone = true
    var phoneSnapshot: DrinkingSession?
    private var nextId = 0

    init(server: FakeServer, credential: SyncCredential? = TestWatch.own(), standalone: Bool = true) async {
        self.server = server
        clock = server.clock
        self.credential = credential
        isStandalone = standalone
        await launch()
    }

    nonisolated static func own(_ uid: String = TestWatch.uid, token: String = "own") -> SyncCredential {
        SyncCredential(kind: .own, token: token, uid: uid, environment: .dev)
    }

    nonisolated static func phone(_ uid: String = TestWatch.uid, token: String = "id-token") -> SyncCredential {
        SyncCredential(kind: .phone, token: token, uid: uid, environment: .dev)
    }

    /// Start the app the way `SessionSync` does.
    func launch(signedIn: Bool = true) async {
        kill()
        handle = FakeDisk.Handle(disk)
        let clock = clock
        engine = SessionSyncEngine(
            SessionSyncEngine.Dependencies(
                storage: handle,
                transport: server,
                credential: { [weak self] in self?.credential },
                credentialRefused: { [weak self] refused in
                    self?.refusedCredentials.append(refused)
                    if self?.credential == refused {
                        self?.credential = nil
                    }
                },
                signedOutByServer: { [weak self] in
                    self?.signedOutByServer += 1
                    self?.credential = nil
                },
                renewCredential: { [weak self] _ in await self?.swapCode() },
                relinkChance: { [weak self] in
                    guard let self else { return .none }
                    return newerCodeBrings != nil ? .newerCode : isExpectingNews ? .unknown : .none
                },
                now: { clock.now },
                sleep: { try await clock.sleep($0) }
            )
        )
        if signedIn {
            engine.signedIn(uid: credential?.uid ?? Self.uid)
        }
        engine.setStandalone(isStandalone)
        if let phoneSnapshot {
            engine.phoneHas(phoneSnapshot)
        }
        engine.setActive(true)
        await settle()
    }

    private func swapCode() async {
        await Task.yield()
        guard let new = newerCodeBrings, codeOutcome == .linked else { return }
        newerCodeBrings = nil
        credential = new
    }

    /// The app is gone, whatever it was doing.
    func kill() {
        handle?.isAlive = false
        engine?.setActive(false)
    }

    func relaunch() async {
        await launch()
    }

    func settle() async {
        await letItRun()
        await engine.idle()
        await letItRun()
    }

    /// Let time pass from one timer to the next, so timers that set timers get
    /// their turn.
    func pass(_ millis: Int) async {
        // What was asked for just now sets its timers first.
        await settle()
        var left = millis
        while left > 0 {
            let step = min(left, max(1, clock.waits.first ?? left))
            clock.advance(step)
            left -= step
            await settle()
        }
    }

    // MARK: What the user does

    func newId(_ prefix: String) -> String {
        nextId += 1
        return "\(prefix)-\(nextId)"
    }

    private func submit(_ op: SessionOp, to session: DrinkingSession?) {
        guard let copy = SessionReplica.apply(op, to: session, uid: Self.uid) else {
            return XCTFail("No session to apply \(op.type) to")
        }
        engine.submit([op], session: copy)
    }

    @discardableResult
    func start(_ id: String) -> String {
        let session = DrinkingSession.newLive(id: id, now: clock.now, timezone: "Europe/Prague", schemaV2: true)
        engine.submit([SessionOp.start(session, now: clock.now)], session: session)
        return id
    }

    @discardableResult
    func add(_ entryId: String, count: Int = 1, to session: DrinkingSession? = nil) -> String {
        guard let session = session ?? engine.session else {
            XCTFail("Nothing to add \(entryId) to")
            return entryId
        }
        let entry = SessionEntry(
            ts: clock.now,
            key: DrinkKey.beer.rawValue,
            count: count,
            source: SessionEntry.watchSource,
            authorUid: Self.uid,
            targetUid: Self.uid,
            createdAt: clock.now
        )
        submit(SessionOp.addEntry(sessionId: session.id, entryId: entryId, entry: entry, now: clock.now), to: session)
        return entryId
    }

    func edit(_ entryId: String, count: Int) {
        guard let session = engine.session else { return XCTFail("No session") }
        submit(
            SessionOp.editEntryCount(sessionId: session.id, entryId: entryId, count: count, now: clock.now),
            to: session
        )
    }

    func remove(_ entryId: String) {
        guard let session = engine.session else { return XCTFail("No session") }
        submit(SessionOp.deleteEntry(sessionId: session.id, entryId: entryId, now: clock.now), to: session)
    }

    func end() {
        guard let session = engine.session else { return XCTFail("No session") }
        submit(SessionOp.end(sessionId: session.id, endTime: clock.now, now: clock.now), to: session)
    }

    // MARK: What there is to see

    var shownIds: [String] { engine.session?.liveEntries().map(\.id).sorted() ?? [] }
}

extension FakeServer {
    /// The live drinks of a session on the server.
    func ids(in sessionId: String) -> [String] {
        sessions[sessionId]?.liveEntries().map(\.id).sorted() ?? []
    }

    /// Something another device does, straight on the server.
    func other(_ op: SessionOp) {
        let result = receive(QueuedWrite(op: op), uid: TestWatch.uid)
        XCTAssertEqual(result, .delivered, "\(op.type)")
    }

    func otherStarts(_ id: String, at time: Int? = nil) {
        let session = DrinkingSession.newLive(
            id: id, now: time ?? clock.now, timezone: "Europe/Prague", schemaV2: true
        )
        other(SessionOp.start(session, now: clock.now))
    }

    func otherAdds(_ entryId: String, to sessionId: String) {
        other(phoneAdd(entryId, to: sessionId, now: clock.now))
    }
}

/// A drink logged on the phone.
func phoneAdd(_ entryId: String, to sessionId: String, count: Int = 1, now: Int) -> SessionOp {
    let entry = phoneEntry(count: count, at: now)
    return SessionOp.addEntry(sessionId: sessionId, entryId: entryId, entry: entry, now: now)
}

func phoneEntry(count: Int = 1, at now: Int, editedAt: Int? = nil, deleted: Bool? = nil) -> SessionEntry {
    SessionEntry(
        ts: now, key: "wine", count: count, source: "phone",
        authorUid: TestWatch.uid, targetUid: TestWatch.uid, createdAt: now, editedAt: editedAt, deleted: deleted
    )
}

/// The phone's snapshot of a live session.
func snapshot(_ id: String, at start: Int, entries: SessionEntries = [:]) -> DrinkingSession {
    var session = DrinkingSession.newLive(id: id, now: start, timezone: "Europe/Prague", schemaV2: true)
    session.entries = entries.isEmpty ? nil : entries
    return session
}
