import XCTest
@testable import Kiroku_Watch_App

/// Takes writes as the server would, each key once, and can be told to fail.
private final class SpyServer: WatchTransport, WatchLinkService, @unchecked Sendable {
    /// What every request gets, `delivered` when the server does its work.
    var answer = TransportResult.delivered
    var liveSession = LiveSessionResult.answer(live: nil, known: nil)
    /// Tokens it turns down.
    var badTokens: Set<String> = []
    /// Whether answers are slow to come.
    var isHeld = false
    /// Whether it does its work and the answer gets lost.
    var losesAnswers = false
    /// How many times it was asked for the live session.
    private(set) var looks = 0
    /// How many times a request was made, answered or not.
    private(set) var attempts = 0
    /// The ops it carried out, in order.
    private(set) var applied: [SessionOp] = []
    private(set) var discarded: [String] = []
    private var keys: Set<String> = []

    @MainActor
    func send(_ write: QueuedWrite, as credential: SyncCredential) async -> TransportResult {
        await take(credential.token, key: write.id) { server in
            if let op = write.op {
                server.applied.append(op)
            } else {
                server.discarded.append(write.sessionId)
            }
        }
    }

    /// An op from the old screens.
    @MainActor
    func send(_ op: SessionOp, token: String) async -> TransportResult {
        await take(token, key: op.opId) { $0.applied.append(op) }
    }

    @MainActor
    private func take(_ token: String, key: String, _ work: (SpyServer) -> Void) async -> TransportResult {
        attempts += 1
        while isHeld {
            try? await Task.sleep(for: .milliseconds(5))
        }
        guard !badTokens.contains(token) else {
            return .authExpired
        }
        if answer == .delivered, keys.insert(key).inserted {
            work(self)
        }
        return losesAnswers ? .later : answer
    }

    @MainActor
    func liveSession(known _: String?, as _: SyncCredential) async -> LiveSessionResult {
        looks += 1
        return answer == .later ? .later(answered: false) : liveSession
    }

    func redeem(linkCode _: String, watchID _: String, environment _: KirokuEnvironment) async -> RedeemResult {
        .linked(credential: "own-token", uid: Sample.uid, expiresAt: 5)
    }

    func unlink(_: SyncCredential) async -> TransportResult { .delivered }
}

/// The server's side for the old screens.
private struct OldWriter: SessionWriting {
    let server: SpyServer
    let token: @Sendable () -> String?

    func start(_: DrinkingSession) async throws -> KirokuAPIResponse { throw KirokuAPIError.missingToken }
    func update(_: DrinkingSession) async throws -> KirokuAPIResponse { throw KirokuAPIError.missingToken }
    func save(_: DrinkingSession) async throws -> KirokuAPIResponse { throw KirokuAPIError.missingToken }
    func discard(sessionId _: String) async throws -> KirokuAPIResponse { throw KirokuAPIError.missingToken }

    func apply(_ op: SessionOp) async throws -> KirokuAPIResponse {
        guard await server.send(op, token: token() ?? "") == .delivered else {
            throw KirokuAPIError.network(message: "no answer", isUnsent: !server.losesAnswers)
        }
        return KirokuAPIResponse(statusCode: 200, jsonCode: 200, body: Data())
    }
}

private struct NoHaptics: WatchHaptics {
    func play(_: WatchHapticType) {}
}

/// The line one launch of the app has to the server.
private final class Line: WatchTransport, WatchLinkService, @unchecked Sendable {
    let server: SpyServer
    /// An app that is gone sends nothing more.
    var isAlive = true

    init(_ server: SpyServer) { self.server = server }

    @MainActor
    func send(_ write: QueuedWrite, as credential: SyncCredential) async -> TransportResult {
        isAlive ? await server.send(write, as: credential) : .later
    }

    @MainActor
    func liveSession(known: String?, as credential: SyncCredential) async -> LiveSessionResult {
        isAlive ? await server.liveSession(known: known, as: credential) : .later(answered: false)
    }

    /// All launches share one Keychain, so a swap by one that is gone would
    /// replace the credential of the one after it.
    @MainActor
    func redeem(linkCode: String, watchID: String, environment: KirokuEnvironment) async -> RedeemResult {
        isAlive ? await server.redeem(linkCode: linkCode, watchID: watchID, environment: environment) : .later
    }

    @MainActor
    func unlink(_ credential: SyncCredential) async -> TransportResult {
        isAlive ? await server.unlink(credential) : .later
    }
}

/// The disk as one launch of the app has it.
private final class Disk: SyncStorage {
    private let file: SyncFileStorage
    /// Nor does it save anything.
    var isAlive = true

    init(_ folder: URL) { file = SyncFileStorage(directory: folder) }

    func read() -> StoredSync { file.read() }

    func write(_ data: Data) throws {
        if isAlive {
            try file.write(data)
        }
    }

    func setAside() {
        if isAlive {
            file.setAside()
        }
    }

    func removeAll() {
        if isAlive {
            file.removeAll()
        }
    }
}

private extension LiveSessionController {
    /// Show a session and end it, as the old screens do.
    func finish(_ session: DrinkingSession) {
        reflectOngoing(session)
        markFinished()
    }
}

/// The rebuilt screens' model over the real queue: what the watch keeps, sends
/// and takes from the phone, also over a restart and when the flag changes. The
/// rules of the queue itself are tested in KirokuWatchCore.
@MainActor
final class SyncedSessionServiceTests: XCTestCase {
    private let suite = "SyncedSessionServiceTests"
    private var folder = FileManager.default.temporaryDirectory
    private var defaults = UserDefaults.standard
    private var server = SpyServer()
    private var clock = TestClock()

    /// The current launch of the app.
    private var phone: WatchProfileStore!
    private var connectivity: SessionConnectivity!
    private var line: Line?
    private var disk: Disk?
    private var sync: SessionSync!
    private var service: SyncedSessionService!
    private weak var host: WatchAppHost?

    /// The phone's token, and whether it still works by the time it says.
    private var token = "token-1"
    private var isTokenOld = false
    /// After how long the server closes this user's sessions.
    private var autoCloseHours: Double? = 24

    override func setUp() async throws {
        CredentialStore.clear()
        defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defaults.removePersistentDomain(forName: suite)
        folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        server = SpyServer()
        clock = TestClock()
        token = "token-1"
        isTokenOld = false
        autoCloseHours = 24
        wake()
        await hear(nil)
    }

    override func tearDown() async throws {
        kill()
        // XCTest keeps this object for the whole run. The app in it would go on
        // asking the server every minute.
        service = nil
        sync = nil
        connectivity = nil
        phone = nil
        DrinkLogCenter.logger = nil
        CredentialStore.clear()
        defaults.removePersistentDomain(forName: suite)
        try? FileManager.default.removeItem(at: folder)
    }

    // MARK: The app

    /// The app starts: new objects over what is on disk.
    private func wake() {
        let server = server
        let clock = clock
        let line = Line(server)
        let disk = Disk(folder)
        self.line = line
        self.disk = disk
        let phone = WatchProfileStore(defaults: defaults)
        self.phone = phone
        connectivity = SessionConnectivity(
            service: line,
            defaults: defaults,
            isConnected: false,
            forward: { context in
                let read = PhoneContext(context)
                DispatchQueue.main.async { MainActor.assumeIsolated { phone.apply(read) } }
            }
        )
        sync = SessionSync(
            connectivity: connectivity,
            storage: disk,
            transport: line,
            oldQueue: SessionOpStore(defaults: defaults),
            finished: FinishedSessions(defaults: defaults),
            connectingLimit: 0.05,
            now: { clock.now.millis },
            // A hundred times as fast.
            sleep: { try await Task.sleep(for: .microseconds($0 * 10)) }
        )
        service = SyncedSessionService(phone: phone, sync: sync)
    }

    private func kill() {
        line?.isAlive = false
        disk?.isAlive = false
    }

    /// The rebuilt screens, on screen.
    private func open() -> WatchModel {
        let clock = clock
        let model = WatchModel(
            service: service,
            profiles: phone,
            haptics: SpyHaptics(),
            now: {
                // So that no two taps in a test are too close.
                clock.advance(1)
                return clock.now
            }
        )
        sync.sceneChanged(isActive: true)
        return model
    }

    private func restart() -> WatchModel {
        kill()
        wake()
        return open()
    }

    // MARK: The phone

    /// A context from the phone with this live session.
    private func hear(
        _ session: DrinkingSession?,
        uid: String? = Sample.uid,
        isRebuildOn: Bool = true,
        _ more: [String: Any] = [:]
    ) async {
        var context: [String: Any] = ["v": 1, "signedIn": uid != nil, "sessionsV2Schema": true]
        if let uid {
            context["uid"] = uid
            context["idToken"] = token
            context["expiresAt"] = Date().timeIntervalSince1970 * 1000 + (isTokenOld ? -1 : 3_600_000)
            context["apiEnv"] = "dev"
            context["watchRebuild"] = isRebuildOn
            if isRebuildOn {
                context["profile"] = Sample.json(WatchProfile(autoCloseHours: autoCloseHours))
            }
        } else {
            context["signedOut"] = true
        }
        if let session {
            context["ongoingSession"] = Sample.json(session)
        }
        connectivity.apply(context.merging(more) { $1 })
        await settle()
    }

    /// Let what was handed to the main queue run, and a swap with it.
    private func settle() async {
        await connectivity.finishDeliveries()
        for _ in 0..<50 {
            await Task.yield()
        }
    }

    /// Long enough for whatever could still happen.
    private func pause() async {
        try? await Task.sleep(for: .milliseconds(150))
    }

    private func newToken() {
        token += "+"
        isTokenOld = false
    }

    private func waitUntilSent() async {
        await waitUntil("everything is sent") { self.service.link == .ready }
    }

    private var isAnythingWaiting: Bool {
        disk.map { SessionSyncEngine.hasWaitingWrites(in: $0) } ?? false
    }

    private var oldQueue: [SessionOp] { SessionOpStore(defaults: defaults).load() }

    // MARK: - Sending

    func testDrinksGoOutInOrder() async {
        let model = open()
        model.log()
        model.log()
        await waitUntilSent()
        XCTAssertEqual(server.applied.map(\.type), ["start", "add_entry", "add_entry"])
        XCTAssertFalse(isAnythingWaiting, "what was delivered isn't kept")
    }

    func testWithoutACredentialDrinksWaitAndGoOutLater() async {
        isTokenOld = true
        await hear(nil)
        let model = open()
        model.log()
        model.log()
        XCTAssertEqual(service.link, .waiting(count: 2))
        XCTAssertEqual(model.phase, .live)

        newToken()
        await hear(nil)
        await waitUntilSent()
        XCTAssertEqual(server.applied.count, 3)
        XCTAssertEqual(model.phase, .live, "the phone not having it yet doesn't end it")
    }

    /// A token lasts an hour and the phone may not be opened for the rest of the
    /// night. Every tap still counts, also after sending one was tried.
    /// The word "Open Kiroku on your iPhone" beside drinks that wait.
    func testItSaysWhenOnlyThePhoneCanGetTheDrinksSent() async {
        await hear(Sample.session(drinks: [("a", .beer, 20)]))
        let model = open()
        XCTAssertFalse(service.needsPhone)
        // No connection, and a token that works: the phone wouldn't help.
        server.answer = .later
        model.log()
        await waitUntil("tried") { self.server.attempts > 0 }
        XCTAssertFalse(service.needsPhone)

        // The token runs out.
        server.answer = .authExpired
        sync.refresh()
        await waitUntil("turned down") { self.service.needsPhone }
        XCTAssertEqual(service.link, .waiting(count: 1))
        model.log()
        XCTAssertEqual(model.drinks.count, 3)
        await waitUntil("on the screen") { model.isWaitingForPhone }
        XCTAssertEqual(model.waitingCount, 2)

        // The phone app is opened.
        server.answer = .delivered
        newToken()
        await hear(Sample.session(drinks: [("a", .beer, 20)]))
        await waitUntilSent()
        XCTAssertFalse(service.needsPhone)
        XCTAssertFalse(model.isWaitingForPhone)
    }

    func testTapsGoOnCountingAfterTheTokenExpired() async {
        let model = open()
        model.log()
        await waitUntilSent()

        // The watch can tell by the time.
        let sent = server.attempts
        isTokenOld = true
        await hear(nil)
        for count in 1...3 {
            model.log()
            service.refresh()
            XCTAssertEqual(service.link, .waiting(count: count))
        }
        XCTAssertEqual(model.drinks.count, 4)
        XCTAssertEqual(server.attempts, sent, "an old token isn't tried")

        // Only the server can.
        newToken()
        server.badTokens = [token]
        await hear(nil)
        await waitUntil("the server turned the token down") { self.server.attempts > sent }
        await pause()
        model.log()
        XCTAssertEqual(service.link, .waiting(count: 4))
        XCTAssertEqual(model.phase, .live)

        newToken()
        await hear(nil)
        await waitUntilSent()
        XCTAssertEqual(server.applied.filter { $0.type == "add_entry" }.count, 5)
        XCTAssertEqual(model.drinks.count, 5)
    }

    /// The timer can be a minute away. A raised wrist doesn't wait for it.
    func testARaisedWristSendsWhatIsWaiting() async {
        server.answer = .later
        let model = open()
        model.log()
        await waitUntil("tried a few times") { self.server.attempts > 3 }
        XCTAssertEqual(service.link, .waiting(count: 1))
        sync.sceneChanged(isActive: false)
        await pause()

        server.answer = .delivered
        let attempts = server.attempts
        await pause()
        XCTAssertEqual(server.attempts, attempts, "nothing is retried off screen")
        model.wristDown()
        model.wristUp()
        await waitUntilSent()
        XCTAssertEqual(server.applied.map(\.type), ["start", "add_entry"])
    }

    func testQueuedDrinksSurviveARestart() async {
        isTokenOld = true
        await hear(nil)
        var model = open()
        model.log()
        let id = model.lastDrink?.id
        XCTAssertNotNil(id)

        model = restart()
        XCTAssertEqual(model.phase, .live)
        XCTAssertEqual(model.lastDrink?.id, id)

        newToken()
        await hear(nil)
        await waitUntilSent()
        XCTAssertEqual(server.applied.map(\.type), ["start", "add_entry"])
    }

    // MARK: - A drink from outside the screens

    func testADrinkFromOutsideIsOnDiskWhenItSaysLogged() async throws {
        server.isHeld = true
        let model = open()
        guard case let .logged(key, count, _, isNew) = model.logDrinkFromOutside(.wine) else {
            return XCTFail("not logged")
        }
        // Nothing has run in between.
        guard case let .data(data)? = disk?.read() else {
            return XCTFail("nothing on disk")
        }
        let stored = try JSONDecoder().decode(SyncState.self, from: data)
        XCTAssertEqual(stored.writes.compactMap(\.op?.type), ["start", "add_entry"])
        XCTAssertEqual(stored.writes.last?.op?.payload.key, "wine")
        XCTAssertEqual(key, .wine)
        XCTAssertEqual(count, 1)
        XCTAssertTrue(isNew)
        server.isHeld = false
        await waitUntilSent()
    }

    func testDrainingWaitsForTheServerButNotForGood() async {
        server.isHeld = true
        let model = open()
        _ = model.logDrinkFromOutside(.beer)
        // A second, at the speed of this clock.
        let begin = Date()
        await model.drainQueue(upTo: 20)
        XCTAssertGreaterThan(Date().timeIntervalSince(begin), 0.15)
        XCTAssertEqual(service.link, .waiting(count: 1), "still kept")

        server.isHeld = false
        await model.drainQueue(upTo: 1000)
        XCTAssertEqual(service.link, .ready)
        XCTAssertEqual(server.applied.map(\.type), ["start", "add_entry"])
    }

    // MARK: - Refusals

    func testARefusedDrinkIsCountedAndDoesNotBlockTheNext() async {
        await hear(Sample.session(drinks: [("a", .beer, 20)]))
        var model = open()
        server.answer = .refused(code: nil, message: "no")
        model.log()
        await waitUntil("refused") { self.service.refusedCount == 1 }
        XCTAssertEqual(model.notice, .refused(count: 1))

        model = restart()
        XCTAssertEqual(model.notice, .refused(count: 1), "until the user has seen it")
        model.dismissNotice()
        XCTAssertNil(model.notice)
        server.answer = .delivered
        model.log()
        await waitUntilSent()
        XCTAssertEqual(server.applied.count, 1)
        XCTAssertNil(restart().notice)
    }

    func testARefusedDrinkIsTakenOutForGood() async {
        let stale = Sample.session(drinks: [("a", .beer, 20)])
        await hear(stale)
        var model = open()
        server.answer = .refused(code: nil, message: "no")
        model.log()
        XCTAssertEqual(model.units, 2)
        await waitUntil("refused") { self.service.refusedCount == 1 }
        XCTAssertEqual(model.drinks.map(\.id), ["a"])
        XCTAssertEqual(model.units, 1)

        server.answer = .delivered
        model.dismissNotice()
        model.log()
        await waitUntilSent()
        XCTAssertEqual(model.drinks.count, 2, "the one after it counts")
        let drinks = model.drinks.map(\.id)

        await hear(stale)
        XCTAssertEqual(model.drinks.map(\.id), drinks)
        model = restart()
        XCTAssertEqual(model.drinks.map(\.id), drinks)
        await hear(stale)
        XCTAssertEqual(model.drinks.map(\.id), drinks)
    }

    // MARK: - Following the phone and the server

    func testASessionThePhoneNoLongerHasIsOver() async {
        await hear(Sample.session(drinks: [("a", .beer, 20)]))
        let model = open()
        XCTAssertEqual(model.phase, .live)
        await hear(nil)
        await waitUntil("over") { model.phase != .live }
        guard case .ended = model.phase else {
            return XCTFail("\(model.phase)")
        }
        XCTAssertNil(service.session)
    }

    /// What the phone sends when its own storage doesn't answer: it doesn't know
    /// whether there is a session, and says nothing of the user's settings.
    func testASessionThePhoneHasNotReadIsNoNews() async {
        await hear(Sample.session(drinks: [("a", .beer, 20)]))
        var model = open()
        let unread: [String: Any] = ["ongoingSession": "unread", "profile": NSNull()]
        await hear(nil, unread)
        XCTAssertEqual(model.phase, .live)
        XCTAssertEqual(model.drinks.map(\.id), ["a"])
        XCTAssertEqual(phone.profile.autoCloseHours, 24)
        XCTAssertTrue(phone.isRebuildOn)

        // Also as the first word after a launch, and with a drink logged since.
        model = restart()
        await hear(nil, unread)
        model.log()
        await waitUntilSent()
        XCTAssertEqual(model.phase, .live)
        XCTAssertEqual(model.drinks.count, 2)
        XCTAssertEqual(server.applied.map(\.type), ["add_entry"])
        XCTAssertEqual(server.applied.map(\.sessionId), ["phone-session"])
    }

    func testASessionThePhoneHasNotReadStaysOnTheOldScreens() async {
        await hear(Sample.session(drinks: [("a", .beer, 20)]), isRebuildOn: false)
        let old = openOldScreens()
        XCTAssertTrue(old.isActive)
        await hear(nil, isRebuildOn: false, ["ongoingSession": "unread"])
        // As the view hands it on.
        old.reflect(connectivity.ongoingSession)
        XCTAssertTrue(old.isActive)
        old.addUnit()
        await waitUntil("sent") { self.server.applied.map(\.sessionId) == ["phone-session"] }
    }

    /// Only the server can name one here: with one from the phone, the old
    /// screens are shown.
    func testASessionFromBeforeSchema2IsNotForTheseScreens() async {
        await hear(nil, ["standalone": true, "linkCode": "code-1"])
        let model = open()
        await waitUntil("asked") { self.server.looks > 0 }
        var old = Sample.session(id: "old", startedMinutesAgo: 20)
        old.schemaVersion = nil
        old.entries = nil
        old.drinks = [String(Sample.start): ["beer": 2]]
        server.liveSession = .answer(live: old, known: nil)
        service.refresh()
        await waitUntil("known") { self.sync.session?.id == "old" }
        XCTAssertNil(service.session)
        XCTAssertEqual(model.phase, .firstDrink)

        // A drink doesn't go into it, and doesn't end it: it's stored as a
        // finished session of its own.
        model.log()
        await waitUntilSent()
        XCTAssertEqual(server.applied.map(\.type), ["start", "add_entry"])
        XCTAssertFalse(server.applied.contains { $0.sessionId == "old" })
        XCTAssertNotNil(server.applied.first?.payload.endTime)
    }

    func testASessionThatCannotBeReadIsNotOver() async {
        await hear(Sample.session(drinks: [("a", .beer, 20)]))
        let model = open()
        await hear(nil, ["ongoingSession": "{not json"])
        await pause()
        XCTAssertEqual(model.phase, .live)
    }

    /// One declined on the phone just disappears. The screens keep a drink of
    /// this watch's until they are told, so the service has to.
    func testADrinkTheServerNoLongerHasLeavesTheScreens() async throws {
        await hear(nil, ["standalone": true, "linkCode": "code-1"])
        let model = open()
        model.log()
        model.log()
        await waitUntilSent()
        XCTAssertEqual(model.drinks.count, 2)
        let kept = try XCTUnwrap(model.lastDrink?.id)

        var live = try XCTUnwrap(service.session)
        live.entries = live.entries?.filter { $0.key == kept }
        server.liveSession = .answer(live: live, known: KnownSession(id: live.id, state: .live))
        service.refresh()
        await waitUntil("gone") { model.drinks.count == 1 }
        XCTAssertEqual(model.drinks.map(\.id), [kept])
        XCTAssertEqual(model.units, 1)
    }

    /// What is missing from one copy and there in the next counts again.
    func testADrinkThatWasMissingFromOneCopyComesBack() async throws {
        await hear(nil, ["standalone": true, "linkCode": "code-1"])
        let model = open()
        model.log()
        model.log()
        await waitUntilSent()
        let whole = try XCTUnwrap(service.session)
        let kept = try XCTUnwrap(model.lastDrink?.id)

        var part = whole
        part.entries = whole.entries?.filter { $0.key == kept }
        server.liveSession = .answer(live: part, known: KnownSession(id: part.id, state: .live))
        service.refresh()
        await waitUntil("gone") { model.drinks.count == 1 }
        server.liveSession = .answer(live: whole, known: KnownSession(id: whole.id, state: .live))
        service.refresh()
        await waitUntil("back") { model.drinks.count == 2 }
        XCTAssertEqual(model.units, 2)
    }

    /// The screens hand back what they were given, perhaps after the next one is
    /// already there.
    func testACopyWithoutAChangeReplacesNothing() async {
        await hear(Sample.session(drinks: [("a", .beer, 20)]))
        let model = open()
        let before = service.session
        service.submit([], session: Sample.session(id: "older", drinks: [("b", .wine, 90)]))
        XCTAssertEqual(service.session?.id, before?.id)
        XCTAssertEqual(service.session?.entries?.count, 1)
        XCTAssertEqual(model.drinks.map(\.id), ["a"])
    }

    func testWhetherASessionIsSharedComesWithIt() async {
        await hear(Sample.session(drinks: [("a", .beer, 20)], shared: true))
        let model = open()
        XCTAssertTrue(model.isShared)
        XCTAssertFalse(model.canFinish)
        model.log()
        XCTAssertTrue(model.isShared)
        XCTAssertTrue(restart().isShared)
    }

    func testALoginThatEndedByItselfChangesNothing() async {
        let model = open()
        model.log()
        await waitUntilSent()
        connectivity.apply(["v": 1, "signedIn": false])
        await settle()
        model.log()
        XCTAssertEqual(model.phase, .live)
        XCTAssertEqual(model.drinks.count, 2)
        XCTAssertEqual(service.link, .waiting(count: 1))
    }

    /// The same for a watch that was away when a person signed out.
    func testASignOutHeardOfLaterClearsThisAccountOnly() async {
        isTokenOld = true
        await hear(nil)
        let model = open()
        model.log()
        connectivity.apply(["v": 1, "signedIn": false, "signedOutUid": "somebody-else"])
        await settle()
        XCTAssertEqual(model.phase, .live)
        XCTAssertTrue(isAnythingWaiting)

        connectivity.apply(["v": 1, "signedIn": false, "signedOutUid": Sample.uid])
        await settle()
        XCTAssertEqual(model.phase, .signedOut)
        XCTAssertNil(service.session)
        XCTAssertFalse(isAnythingWaiting)
        XCTAssertEqual(phone.profile, .default)
    }

    /// The server can say it before the phone does.
    func testASignOutTheServerReportsClearsTheSettingsToo() async {
        await hear(nil, ["standalone": true, "linkCode": "code-1"])
        let model = open()
        await settle()
        XCTAssertEqual(phone.uid, Sample.uid)
        XCTAssertEqual(phone.profile.autoCloseHours, 24)

        server.answer = .authRefused(.signedOut)
        model.log()
        await waitUntil("signed out") { model.phase == .signedOut }
        await settle()
        XCTAssertNil(phone.uid)
        XCTAssertEqual(phone.profile, .default)
        XCTAssertTrue(phone.isRebuildOn, "the old screens don't come up for a moment")
        XCTAssertNil(WatchProfileStore(defaults: defaults).uid, "nor after a restart")
    }

    func testWithoutAWordFromThePhoneItIsSignedOutAfterAMoment() async {
        defaults.removePersistentDomain(forName: suite)
        CredentialStore.clear()
        let model = restart()
        XCTAssertEqual(service.link, .connecting)
        XCTAssertEqual(model.phase, .loading)
        await waitUntil("signed out") { model.phase == .signedOut }
    }

    // MARK: - What was done here stays done

    func testASessionEndedHereStaysEndedOverARestart() async {
        let stale = Sample.session(drinks: [("a", .beer, 20)])
        isTokenOld = true
        await hear(stale)
        open().end()

        let model = restart()
        XCTAssertEqual(model.phase, .firstDrink)
        await hear(stale)
        XCTAssertEqual(model.phase, .firstDrink)
        XCTAssertNil(service.session)
    }

    /// The two apps tell each other, because the phone may not know yet when the
    /// flag changes.
    func testASessionStaysEndedWhicheverScreensEndedIt() async {
        let stale = Sample.session(drinks: [("a", .beer, 20)])
        FinishedSessions(defaults: defaults).makeController().finish(stale)
        await hear(stale)
        let model = open()
        XCTAssertEqual(model.phase, .firstDrink)

        let next = Sample.session(id: "next", drinks: [("b", .beer, 5)])
        await hear(next)
        XCTAssertEqual(model.phase, .live)
        model.end()
        XCTAssertFalse(FinishedSessions(defaults: defaults).makeController().reflectOngoing(next))
    }

    func testASessionEndedHereStaysEndedAfterSigningOutAndIn() async {
        let stale = Sample.session(drinks: [("a", .beer, 20)])
        await hear(stale)
        let model = open()
        model.end()
        model.dismissSummary()

        await hear(nil, uid: nil)
        XCTAssertEqual(model.phase, .signedOut)
        await hear(stale)
        XCTAssertEqual(model.phase, .firstDrink)
    }

    /// The same on the old screens, which stay up while the account changes.
    func testTheOldScreensRememberWhatEndedAfterSigningInAgain() async {
        let session = Sample.session(drinks: [("a", .beer, 20)])
        await hear(session, isRebuildOn: false)
        let old = openOldScreens()
        await hear(nil, uid: nil, isRebuildOn: false)
        XCTAssertFalse(old.isActive)
        await hear(session, isRebuildOn: false)
        // As the view hands it on.
        old.reflect(connectivity.ongoingSession)
        XCTAssertTrue(old.isActive)
        old.saveSession()

        let relaunched = openOldScreens()
        XCTAssertFalse(relaunched.isActive)
        relaunched.reflect(connectivity.ongoingSession)
        XCTAssertFalse(relaunched.isActive)
    }

    func testADiscardedSessionStaysDiscardedAndIsDeletedLater() async {
        let stale = Sample.session()
        isTokenOld = true
        await hear(stale)
        var model = open()
        model.discard()
        XCTAssertEqual(model.phase, .firstDrink)

        model = restart()
        await hear(stale)
        XCTAssertEqual(model.phase, .firstDrink)
        XCTAssertFalse(FinishedSessions(defaults: defaults).makeController().reflectOngoing(stale))

        newToken()
        await hear(stale)
        await waitUntilSent()
        XCTAssertEqual(server.discarded, [stale.id])
    }

    func testTheDrinksOfADiscardedSessionAreNotSent() async {
        isTokenOld = true
        await hear(nil)
        let model = open()
        model.startEmpty()
        model.discard()
        XCTAssertEqual(service.link, .waiting(count: 1))

        newToken()
        await hear(nil)
        await waitUntilSent()
        XCTAssertTrue(server.applied.isEmpty, "a late start would bring the session back")
        XCTAssertEqual(server.discarded.count, 1)
    }

    /// A `start` that lands after the delete would bring the session back.
    func testDiscardingWaitsForWhatIsOnItsWay() async {
        let model = open()
        server.isHeld = true
        model.startEmpty()
        await waitUntil("on its way") { self.server.attempts == 1 }
        model.discard()
        await pause()
        XCTAssertEqual(server.attempts, 1)

        server.isHeld = false
        await waitUntilSent()
        XCTAssertEqual(server.applied.map(\.type), ["start"])
        XCTAssertEqual(server.discarded.count, 1)
    }

    /// Discarding one session must not hold up the end of the one before.
    func testDiscardingLeavesTheEndOfTheSessionBefore() async {
        let model = open()
        server.answer = .later
        model.log()
        let first = service.session?.id
        model.end()
        model.dismissSummary()
        model.startEmpty()
        let second = service.session?.id
        XCTAssertNotEqual(first, second)
        model.discard()

        server.answer = .delivered
        await waitUntilSent()
        XCTAssertEqual(server.applied.map(\.type), ["start", "add_entry", "end"])
        XCTAssertEqual(Set(server.applied.map(\.sessionId)), [first])
        XCTAssertEqual(server.discarded, [second])
    }

    func testARemovedDrinkStaysRemoved() async {
        let stale = Sample.session(drinks: [("a", .beer, 20), ("b", .wine, 10)])
        isTokenOld = true
        await hear(stale)
        var model = open()
        model.takeBackLast()
        XCTAssertEqual(model.drinks.map(\.id), ["a"])

        model = restart()
        XCTAssertEqual(model.drinks.map(\.id), ["a"])
        await hear(stale)
        XCTAssertEqual(model.drinks.map(\.id), ["a"])

        newToken()
        await hear(stale)
        await waitUntilSent()
        model = restart()
        await hear(stale)
        XCTAssertEqual(model.drinks.map(\.id), ["a"], "also after the server knows")
    }

    func testADrinkPutBackCountsAgain() async {
        let model = open()
        model.log()
        model.log()
        model.takeBackLast()
        XCTAssertEqual(model.drinks.count, 1)
        model.putBack()
        XCTAssertEqual(model.drinks.count, 2)
        await waitUntilSent()
        XCTAssertEqual(
            server.applied.map(\.type),
            ["start", "add_entry", "add_entry", "delete_entry", "add_entry"]
        )
        XCTAssertEqual(model.drinks.count, 2)
    }

    func testAQueuedDrinkIsKeptOverAnOldCopyFromThePhone() async {
        let stale = Sample.session(drinks: [("a", .beer, 20)])
        isTokenOld = true
        await hear(stale)
        var model = open()
        model.log()
        XCTAssertEqual(model.drinks.count, 2)
        await hear(stale)
        XCTAssertEqual(model.drinks.count, 2)

        model = restart()
        await hear(stale)
        XCTAssertEqual(model.drinks.count, 2)
    }

    // MARK: - Sessions that are over by themselves

    func testASessionFromThePhoneIsThereAfterARestartAndCanStillEnd() async {
        await hear(Sample.session(drinks: [("a", .beer, 20)]))
        _ = open()

        let model = restart()
        XCTAssertEqual(model.phase, .live)
        XCTAssertEqual(model.drinks.map(\.id), ["a"])

        await hear(nil)
        await waitUntil("over") { self.service.session == nil }
        XCTAssertNotEqual(model.phase, .live)
    }

    func testASessionThePhoneNeverShowedIsOverADayAfterItsLastDrink() async {
        let model = open()
        model.log()
        await waitUntilSent()

        clock.advance(23 * 3600)
        model.log()
        await waitUntilSent()
        clock.advance(23 * 3600)
        service.refresh()
        XCTAssertNotNil(service.session)

        clock.advance(2 * 3600)
        service.refresh()
        XCTAssertNil(service.session)
        XCTAssertEqual(model.phase, .firstDrink)
    }

    func testAnOldWordFromThePhoneDoesNotKeepYesterdaysSessionGoing() async {
        await hear(Sample.session(drinks: [("a", .beer, 20)]))
        let model = open()
        XCTAssertEqual(model.phase, .live)

        clock.advance(25 * 3600)
        model.wristUp()
        XCTAssertEqual(model.phase, .firstDrink)

        // The same copy of it, once more.
        await hear(Sample.session(drinks: [("a", .beer, 20)]))
        XCTAssertEqual(model.phase, .firstDrink)
    }

    func testTheHoursAreTheUsersOwn() async {
        autoCloseHours = 3
        await hear(Sample.session(drinks: [("a", .beer, 20)]))
        let model = open()
        clock.advance(2 * 3600)
        model.wristUp()
        XCTAssertEqual(model.phase, .live)
        clock.advance(3600)
        model.wristUp()
        XCTAssertEqual(model.phase, .firstDrink)
    }

    func testNothingIsOverByItselfForAUserWhoChoseNever() async {
        autoCloseHours = nil
        await hear(Sample.session(drinks: [("a", .beer, 20)]))
        let model = open()
        clock.advance(72 * 3600)
        model.wristUp()
        XCTAssertEqual(model.phase, .live)
    }

    func testASessionWithDrinksToSendIsNotDropped() async {
        isTokenOld = true
        await hear(nil)
        let model = open()
        model.log()
        clock.advance(48 * 3600)
        service.refresh()
        XCTAssertEqual(model.phase, .live)
    }

    // MARK: - Two sessions at once

    func testASessionStartedHereStandsUntilTheServerHasItsStart() async {
        isTokenOld = true
        await hear(nil)
        var model = open()
        model.log()
        let mine = service.session?.id

        // Earlier or later: the watch's own start hasn't been settled.
        await hear(Sample.session(id: "earlier", drinks: [("x", .wine, 30)]))
        XCTAssertEqual(service.session?.id, mine)
        await hear(Sample.session(id: "later", startedMinutesAgo: -5))
        XCTAssertEqual(service.session?.id, mine)
        await hear(nil)

        newToken()
        await hear(nil)
        await waitUntilSent()
        await hear(Sample.session(id: "earlier", drinks: [("x", .wine, 30)]))
        XCTAssertEqual(service.session?.id, mine, "the server has closed it, the phone will hear")
        XCTAssertEqual(model.phase, .live)

        // One started since closed ours. Also after a restart.
        model = restart()
        XCTAssertEqual(service.session?.id, mine)
        await hear(nil)
        await hear(Sample.session(id: "earlier", drinks: [("x", .wine, 30)]))
        XCTAssertEqual(service.session?.id, mine)
        await hear(Sample.session(id: "later", drinks: [("y", .wine, -6)], startedMinutesAgo: -5))
        XCTAssertEqual(service.session?.id, "later")
        XCTAssertEqual(model.drinks.map(\.id), ["y"])
    }

    /// Both devices began one while apart. It's one night.
    func testDrinksOfASessionStartedHereGoIntoTheOneLiveOnThePhone() async {
        isTokenOld = true
        await hear(nil)
        let model = open()
        model.log()
        newToken()
        await hear(Sample.session(id: "phones", drinks: [("x", .wine, 30)]))
        await waitUntilSent()
        XCTAssertEqual(service.session?.id, "phones")
        XCTAssertEqual(model.phase, .live)
        XCTAssertEqual(model.drinks.count, 2)
        XCTAssertEqual(server.applied.map(\.type), ["add_entry"])
        XCTAssertEqual(server.applied.map(\.sessionId), ["phones"])
    }

    func testASessionFromThePhoneGivesWayToTheNextOne() async {
        await hear(Sample.session(id: "one", drinks: [("a", .beer, 20)]))
        let model = open()
        await hear(Sample.session(id: "two", drinks: [("b", .wine, 200)], startedMinutesAgo: 240))
        XCTAssertEqual(service.session?.id, "two")
        XCTAssertEqual(model.drinks.map(\.id), ["b"])
    }

    // MARK: - The flag

    private func makeHost() -> WatchAppHost {
        let host = WatchAppHost(phone: phone) { [weak self] phone in
            guard let self else {
                fatalError("the test is over")
            }
            self.service = SyncedSessionService(phone: phone, sync: self.sync)
            return self.service
        }
        self.host = host
        return host
    }

    /// The old screens, as the app makes them.
    private func openOldScreens() -> SessionViewModel {
        let server = server
        return SessionViewModel(
            connectivity: connectivity,
            makeController: FinishedSessions(defaults: defaults).makeController,
            outbox: SessionOpOutbox(baseRetryMillis: 20, maxRetryMillis: 40),
            opStore: SessionOpStore(defaults: defaults),
            haptics: NoHaptics(),
            isInUse: host?.showsOldScreens ?? .init(true),
            makeWriter: { _, token in OldWriter(server: server, token: token) }
        )
    }

    /// Off and on again in the middle of a night without a connection, with a
    /// drink logged on each side.
    func testSwitchingTheFlagLosesNothingAndSendsEveryDrinkOnce() async throws {
        let session = Sample.session(drinks: [("a", .beer, 20)])
        isTokenOld = true
        await hear(session)
        let host = makeHost()
        host.start()
        sync.sceneChanged(isActive: true)
        // Held on to, as a view can until it is drawn again.
        let first = try XCTUnwrap(host.model)
        clock.advance(1)
        first.log()
        XCTAssertEqual(first.drinks.count, 2)
        XCTAssertTrue(DrinkLogCenter.logger === first)
        XCTAssertNotNil(GlanceCenter.state?.live)

        await hear(session, isRebuildOn: false)
        XCTAssertNil(host.model)
        XCTAssertNil(DrinkLogCenter.logger)
        XCTAssertEqual(GlanceCenter.state, .launcher, "the model that is gone must not have the last word")
        XCTAssertTrue(isAnythingWaiting, "and is still to be sent")
        XCTAssertEqual(oldQueue, [], "from here, not from there as well")

        var old: SessionViewModel? = openOldScreens()
        XCTAssertEqual(old?.unitCount, 1)
        old?.addUnit()
        XCTAssertEqual(oldQueue.map(\.type), ["add_entry"])
        old = nil

        await hear(session)
        let second = try XCTUnwrap(host.model)
        XCTAssertFalse(second === first)
        XCTAssertTrue(DrinkLogCenter.logger === second)
        XCTAssertEqual(second.phase, .live)
        XCTAssertEqual(second.drinks.count, 3)
        XCTAssertNotNil(GlanceCenter.state?.live)
        XCTAssertEqual(oldQueue, [], "taken over")
        clock.advance(1)
        second.log()
        XCTAssertEqual(second.drinks.count, 4)
        XCTAssertTrue(server.applied.isEmpty)

        newToken()
        await hear(session)
        await waitUntilSent()
        XCTAssertEqual(server.applied.map(\.type), ["add_entry", "add_entry", "add_entry"])
        XCTAssertEqual(Set(server.applied.map(\.sessionId)), [session.id])
        XCTAssertEqual(Set(server.applied.compactMap(\.payload.entryId)).count, 3)
        XCTAssertEqual(server.attempts, 3, "each one once")
        XCTAssertEqual(second.drinks.count, 4)
        host.stopForTest()
    }

    /// What the rebuilt screens still had to send goes out while the old ones
    /// are shown, and the old ones send only their own.
    func testTheOldScreensNeitherHoldUpNorRepeatWhatWasLoggedBefore() async throws {
        let session = Sample.session(drinks: [("a", .beer, 20)])
        isTokenOld = true
        await hear(session)
        let host = makeHost()
        host.start()
        sync.sceneChanged(isActive: true)
        let model = try XCTUnwrap(host.model)
        clock.advance(1)
        model.log()
        await hear(session, isRebuildOn: false)
        let old = openOldScreens()
        old.addUnit()

        newToken()
        await hear(session, isRebuildOn: false)
        await waitUntil("both are sent") { self.server.applied.count == 2 }
        await pause()
        XCTAssertEqual(server.attempts, 2)
        XCTAssertFalse(isAnythingWaiting)
        XCTAssertEqual(oldQueue, [])
        XCTAssertEqual(old.pendingOpCount, 0)

        // Then nothing goes on here any more.
        old.addUnit()
        await waitUntil("sent") { self.server.applied.count == 3 }
        await hear(session, isRebuildOn: false)
        await pause()
        XCTAssertEqual(server.attempts, 3)
        host.stopForTest()
    }

    /// The old screens don't use the answers, so nobody asks for them.
    /// A session begun on the old screens, which can't get through, while the
    /// phone shows an earlier one. Then the flag goes on. Returns its id.
    private func switchOnAfterAnOldStart() async throws -> String {
        let earlier = Sample.session(id: "phones", drinks: [("x", .wine, 30)])
        await hear(nil, isRebuildOn: false)
        var old: SessionViewModel? = openOldScreens()
        old?.startSession()
        old?.addUnit()
        let mine = try XCTUnwrap(oldQueue.first?.sessionId)
        let before = server.attempts
        // A try that never got through leaves no mark once the screens know.
        let isMarkLeft = server.losesAnswers
        await waitUntil("tried") {
            self.server.attempts > before + 1
                && SessionOpStore(defaults: self.defaults).startTries().isEmpty != isMarkLeft
        }
        old = nil

        let host = makeHost()
        host.start()
        sync.sceneChanged(isActive: true)
        await hear(earlier)
        server.answer = .delivered
        server.losesAnswers = false
        sync.refresh()
        await waitUntilSent()
        XCTAssertTrue(oldQueue.isEmpty)
        return mine
    }

    /// A view can hold on to the old screens until it is drawn again.
    func testTheOldScreensSendNothingOnceTheRebuiltOnesAreOn() async throws {
        isTokenOld = true
        await hear(nil, isRebuildOn: false)
        let host = makeHost()
        host.start()
        let old = openOldScreens()
        old.startSession()
        old.addUnit()
        old.addUnit()
        XCTAssertEqual(oldQueue.map(\.type), ["start", "add_entry", "add_entry"])

        // The phone has had a session all along, so the drinks go into that one.
        let phones = Sample.session(id: "phones", drinks: [("x", .wine, 30)])
        await hear(phones)
        XCTAssertNotNil(host.model)
        XCTAssertTrue(oldQueue.isEmpty)
        sync.sceneChanged(isActive: true)
        newToken()
        await hear(phones)
        await waitUntilSent()
        await pause()
        XCTAssertEqual(server.applied.map(\.type), ["add_entry", "add_entry"])
        XCTAssertEqual(server.applied.map(\.sessionId), ["phones", "phones"])
        XCTAssertEqual(old.pendingOpCount, 0)
        host.stopForTest()
    }

    /// On and off again while a request of the old screens is still out.
    func testAnAnswerFromBeforeTheSwitchDoesNotBringTheOldQueueBack() async throws {
        await hear(nil, isRebuildOn: false)
        let host = makeHost()
        host.start()
        let old = openOldScreens()
        server.isHeld = true
        old.startSession()
        old.addUnit()
        old.addUnit()
        await waitUntil("on its way") { self.server.attempts == 1 }

        // The phone has begun a session since, which takes the drinks.
        var phones = Sample.session(id: "phones", drinks: [])
        phones.startTime = DrinkingSession.nowMillis() + 60_000
        await hear(phones)
        XCTAssertNotNil(host.model)
        XCTAssertTrue(oldQueue.isEmpty)
        sync.sceneChanged(isActive: true)
        await hear(phones, isRebuildOn: false)
        XCTAssertNil(host.model)
        XCTAssertEqual(old.pendingOpCount, 0)

        server.isHeld = false
        await waitUntil("the drinks are sent") { !self.isAnythingWaiting }
        newToken()
        await hear(phones, isRebuildOn: false)
        await pause()
        let adds = server.applied.filter { $0.type == "add_entry" }
        XCTAssertEqual(adds.map(\.sessionId), ["phones", "phones"])
        XCTAssertTrue(oldQueue.isEmpty)

        // The same screens go on with the phone's session.
        XCTAssertTrue(old.isActive)
        old.addUnit()
        await waitUntil("sent") { self.server.applied.filter { $0.type == "add_entry" }.count == 3 }
        XCTAssertEqual(server.applied.last?.sessionId, "phones")
    }

    func testDrinksStayInASessionTheOldScreensMayHaveStarted() async throws {
        server.losesAnswers = true
        let mine = try await switchOnAfterAnOldStart()
        XCTAssertEqual(server.applied.map(\.type), ["start", "add_entry"])
        XCTAssertEqual(Set(server.applied.map(\.sessionId)), [mine])
        XCTAssertEqual(service.session?.id, mine)
    }

    func testDrinksOfAStartTheOldScreensNeverGotThroughGoIntoThePhones() async throws {
        server.answer = .later
        _ = try await switchOnAfterAnOldStart()
        XCTAssertEqual(server.applied.map(\.type), ["add_entry"])
        XCTAssertEqual(server.applied.map(\.sessionId), ["phones"])
        XCTAssertEqual(service.session?.id, "phones")
    }

    func testTheServerIsNotAskedForTheSessionWhileTheOldScreensAreShown() async throws {
        let session = Sample.session(drinks: [("a", .beer, 20)])
        server.liveSession = .answer(live: session, known: nil)
        await hear(session, ["standalone": true])
        let host = makeHost()
        host.start()
        sync.sceneChanged(isActive: true)
        await waitUntil("asks every minute") { self.server.looks > 2 }

        await hear(session, isRebuildOn: false, ["standalone": true])
        await pause()
        let looks = server.looks
        // Over a minute at this speed.
        try await Task.sleep(for: .milliseconds(900))
        XCTAssertEqual(server.looks, looks)
        host.stopForTest()
    }

    /// The same with a drink still waiting when the flag goes off.
    func testNothingGoesOnOnceTheLastDrinkIsOutWhileTheOldScreensAreShown() async throws {
        await hear(nil, ["standalone": true])
        let host = makeHost()
        host.start()
        sync.sceneChanged(isActive: true)
        server.answer = .later
        try XCTUnwrap(host.model).log()
        await hear(nil, isRebuildOn: false, ["standalone": true])
        XCTAssertTrue(isAnythingWaiting)
        server.answer = .delivered
        await waitUntil("sent") { self.server.applied.map(\.type) == ["start", "add_entry"] }
        await pause()

        let looks = server.looks
        sync.sceneChanged(isActive: false)
        sync.sceneChanged(isActive: true)
        // Over a minute at this speed.
        try await Task.sleep(for: .milliseconds(900))
        XCTAssertEqual(server.looks, looks)
        host.stopForTest()
    }

    /// The other way round: a queue the old screens left goes over once, whoever
    /// is shown by the time it can be sent.
    func testTheOldQueueGoesOverOnce() async throws {
        let session = Sample.session(drinks: [("a", .beer, 20)])
        isTokenOld = true
        await hear(session, isRebuildOn: false)
        let host = makeHost()
        host.start()
        sync.sceneChanged(isActive: true)
        XCTAssertNil(host.model)
        let old = openOldScreens()
        old.addUnit()
        old.addUnit()
        let queue = oldQueue
        XCTAssertEqual(queue.count, 2)

        await hear(session)
        XCTAssertEqual(host.model?.drinks.count, 3)
        XCTAssertEqual(oldQueue, [])

        // Its last answer comes in late, and it saves what it has.
        SessionOpStore(defaults: defaults).save(queue, owner: Sample.uid)
        await hear(session)
        XCTAssertEqual(host.model?.drinks.count, 3)
        XCTAssertEqual(oldQueue, [])

        await hear(session, isRebuildOn: false)
        XCTAssertNil(host.model)
        newToken()
        await hear(session)
        await waitUntilSent()
        // The old screens are still held on to here, and have the same two.
        await pause()
        SessionOpStore(defaults: defaults).save(queue, owner: Sample.uid)
        await hear(session)
        await waitUntilSent()
        XCTAssertEqual(server.applied.map(\.opId), queue.map(\.opId))
        XCTAssertEqual(host.model?.drinks.count, 3)
        host.stopForTest()
        withExtendedLifetime(old) {}
    }

    func testASessionThatEndedWhileTheFlagWasOffIsNotShownAgain() async throws {
        let session = Sample.session(drinks: [("a", .beer, 20)])
        await hear(session)
        let host = makeHost()
        host.start()
        XCTAssertEqual(try XCTUnwrap(host.model).phase, .live)
        await hear(session, isRebuildOn: false)
        await hear(nil, isRebuildOn: false)
        await hear(nil)
        XCTAssertEqual(try XCTUnwrap(host.model).phase, .firstDrink)

        // Ended on the old screens, and the phone doesn't know yet.
        await hear(session)
        XCTAssertEqual(try XCTUnwrap(host.model).phase, .live)
        await hear(session, isRebuildOn: false)
        openOldScreens().saveSession()
        await hear(session)
        XCTAssertEqual(try XCTUnwrap(host.model).phase, .firstDrink)
        host.stopForTest()
    }

    /// Then the old queue is empty and says nothing of it.
    func testASessionTheOldScreensEndedAndSentIsNotShownAgain() async throws {
        let session = Sample.session(drinks: [("a", .beer, 20)])
        await hear(session)
        let host = makeHost()
        host.start()
        XCTAssertEqual(try XCTUnwrap(host.model).phase, .live)
        await hear(session, isRebuildOn: false)
        let old = openOldScreens()
        old.saveSession()
        await waitUntil("sent") { self.server.applied.map(\.type) == ["end"] && self.oldQueue.isEmpty }
        await hear(session)
        XCTAssertEqual(try XCTUnwrap(host.model).phase, .firstDrink)
        host.stopForTest()
    }

    func testNothingStartsWhileTheOldScreensAreShown() async {
        await hear(nil, isRebuildOn: false)
        let host = makeHost()
        host.start()
        sync.sceneChanged(isActive: true)
        await hear(Sample.session(drinks: [("a", .beer, 20)]), isRebuildOn: false)
        XCTAssertNil(host.model)
        XCTAssertEqual(sync.link, .connecting)
        XCTAssertEqual(disk?.read(), StoredSync.none)
        host.stopForTest()
    }

    // MARK: - Accounts

    func testAnotherAccountDoesNotSendTheseDrinks() async {
        isTokenOld = true
        await hear(nil)
        let model = open()
        model.log()

        await hear(nil, uid: nil)
        XCTAssertEqual(service.link, .signedOut)
        XCTAssertEqual(model.phase, .signedOut)

        newToken()
        await hear(nil, uid: "somebody-else")
        XCTAssertEqual(service.link, .ready)
        XCTAssertEqual(model.phase, .firstDrink)
        await pause()
        XCTAssertTrue(server.applied.isEmpty)
    }

    /// Nothing of the account stays on the watch. The phone brings the session
    /// back.
    func testSigningInAgainGoesOnWithTheSessionThePhoneHas() async {
        let model = open()
        model.log()
        await waitUntilSent()
        guard let mine = service.session else {
            return XCTFail("no session")
        }

        await hear(nil, uid: nil)
        XCTAssertNil(service.session)
        XCTAssertEqual(model.phase, .signedOut)

        await hear(mine)
        XCTAssertEqual(service.session?.id, mine.id)
        XCTAssertEqual(model.phase, .live)
        XCTAssertEqual(model.drinks.count, 1)
    }

    func testAnotherAccountLeavesNothingOfTheFirst() async {
        let model = open()
        model.log()
        await waitUntilSent()

        await hear(nil, uid: "somebody-else")
        XCTAssertNil(service.session)
        XCTAssertEqual(model.phase, .firstDrink)
        await hear(nil)
        XCTAssertNil(service.session)
        XCTAssertEqual(model.phase, .firstDrink)
    }

    func testALateAnswerIsNotTakenForAnotherAccountsDrink() async {
        server.isHeld = true
        let model = open()
        model.log()
        await waitUntil("on its way") { self.server.attempts == 1 }

        await hear(nil, uid: "somebody-else")
        model.log()
        XCTAssertEqual(service.link, .waiting(count: 1))
        let theirs = service.session?.id

        server.isHeld = false
        await waitUntilSent()
        let sent = server.applied.filter { $0.sessionId == theirs }.map(\.type)
        XCTAssertEqual(sent, ["start", "add_entry"], "neither is lost to the answer to the other account's start")
    }

    // MARK: - The store screenshots

    /// The capture signs in with a placeholder. Nothing may be sent with it.
    func testTheScreenshotsShowTheirSessionWithoutTheQueue() async {
        await hear(Sample.session(drinks: [("a", .beer, 20)]))
        let screenshots = ScreenshotService(phone: phone)
        let model = WatchModel(service: screenshots, profiles: phone, haptics: SpyHaptics())
        XCTAssertEqual(model.phase, .live)
        XCTAssertEqual(model.drinks.map(\.id), ["a"])
        model.log()
        await pause()
        XCTAssertEqual(model.drinks.count, 2)
        XCTAssertEqual(server.attempts, 0)
        XCTAssertEqual(sync.link, .connecting)
        model.stop()
        screenshots.stop()
    }

    /// The app chooses that service by itself, from what it was launched with.
    func testACaptureNeverStartsTheQueue() async throws {
        let launch = ScreenshotMode.arguments
        defer { ScreenshotMode.arguments = launch }
        ScreenshotMode.arguments = [ScreenshotMode.flag, ScreenshotMode.rebuildFlag]
        ScreenshotMode.seed(into: connectivity)
        await settle()
        let host = WatchAppHost(phone: phone)
        host.start()
        let model = try XCTUnwrap(host.model)
        XCTAssertEqual(model.phase, .live, "shown without a word from the queue")
        let count = model.drinks.count
        model.log()
        await pause()
        XCTAssertEqual(model.drinks.count, count + 1)
        XCTAssertEqual(SessionSync.shared.link, .connecting)
        XCTAssertNil(SessionSync.shared.session)
        host.stopForTest()
    }
}

private extension WatchAppHost {
    /// Let go of what the test looked at.
    func stopForTest() {
        model?.stop()
        DrinkLogCenter.logger = nil
        GlanceCenter.publish(.launcher)
    }
}
