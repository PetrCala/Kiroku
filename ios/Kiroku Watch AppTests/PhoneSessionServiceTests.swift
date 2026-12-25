import XCTest
@testable import Kiroku_Watch_App

/// Takes ops as the server would, and can be told to fail.
private final class SpyServer: SessionWriting, @unchecked Sendable {
    private(set) var applied: [SessionOp] = []
    private(set) var discarded: [String] = []
    var error: KirokuAPIError?
    /// Whether answers are slow to come.
    var isHeld = false
    /// How many times a request was made, answered or not.
    private(set) var attempts = 0

    func start(_: DrinkingSession) async throws -> KirokuAPIResponse { try answer() }
    func update(_: DrinkingSession) async throws -> KirokuAPIResponse { try answer() }
    func save(_: DrinkingSession) async throws -> KirokuAPIResponse { try answer() }

    func discard(sessionId: String) async throws -> KirokuAPIResponse {
        let answer = try answer()
        discarded.append(sessionId)
        return answer
    }

    func apply(_ op: SessionOp) async throws -> KirokuAPIResponse {
        attempts += 1
        while isHeld {
            try await Task.sleep(for: .milliseconds(5))
        }
        let answer = try answer()
        applied.append(op)
        return answer
    }

    private func answer() throws -> KirokuAPIResponse {
        if let error {
            throw error
        }
        return KirokuAPIResponse(statusCode: 200, jsonCode: 200, body: Data())
    }
}

/// Tells what else is on disk at the moment the queue is written.
private final class SpyStore: SessionOpStoring, @unchecked Sendable {
    let store: SessionOpStore
    let onSave: ([SessionOp]) -> Void

    init(_ defaults: UserDefaults, onSave: @escaping ([SessionOp]) -> Void) {
        store = SessionOpStore(defaults: defaults)
        self.onSave = onSave
    }

    func load() -> [SessionOp] { store.load() }

    func save(_ ops: [SessionOp]) {
        onSave(ops)
        store.save(ops)
    }
}

private extension LiveSessionController {
    /// Show a session and end it, as the old screens do.
    func finish(_ session: DrinkingSession) {
        reflectOngoing(session)
        markFinished()
    }
}

/// What the watch keeps, sends and takes from the phone, also over a restart.
@MainActor
final class PhoneSessionServiceTests: XCTestCase {
    private let suite = "PhoneSessionServiceTests"
    private var defaults = UserDefaults.standard
    private var server = SpyServer()
    private var phone = WatchProfileStore(defaults: .standard)
    private var clock = TestClock()
    private var hasCredential = true
    private var isTokenOld = false
    private var credentialUid = Sample.uid
    /// After how long the server closes this user's sessions.
    private var autoCloseHours: Double? = 24

    override func setUp() async throws {
        defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defaults.removePersistentDomain(forName: suite)
        server = SpyServer()
        phone = WatchProfileStore(defaults: defaults)
        clock = TestClock()
        hasCredential = true
        isTokenOld = false
        credentialUid = Sample.uid
        autoCloseHours = 24
        hear(nil)
    }

    override func tearDown() async throws {
        DrinkLogCenter.logger = nil
        defaults.removePersistentDomain(forName: suite)
    }

    /// A context from the phone with this live session.
    private func hear(_ session: DrinkingSession?, uid: String? = Sample.uid, isRebuildOn: Bool = true) {
        var context: [String: Any] = [
            "v": 1, "signedIn": uid != nil, "sessionsV2Schema": true, "watchRebuild": isRebuildOn,
        ]
        context["uid"] = uid
        if uid != nil, isRebuildOn {
            context["profile"] = Sample.json(WatchProfile(autoCloseHours: autoCloseHours))
        }
        if let session {
            context["ongoingSession"] = Sample.json(session)
        }
        phone.apply(PhoneContext(context))
    }

    private func makeService(opStore: SessionOpStoring? = nil, retryMillis: Int = 10) -> PhoneSessionService {
        let server = server
        let clock = clock
        return PhoneSessionService(
            phone: phone,
            defaults: defaults,
            outbox: SessionOpOutbox(baseRetryMillis: retryMillis, maxRetryMillis: 2 * retryMillis),
            opStore: opStore ?? SessionOpStore(defaults: defaults),
            loadCredential: { [weak self] in
                MainActor.assumeIsolated {
                    guard let self, self.hasCredential else {
                        return nil
                    }
                    return StoredCredential(
                        idToken: "token",
                        uid: self.credentialUid,
                        expiresAt: Date().timeIntervalSince1970 * 1000 + (self.isTokenOld ? -1 : 3_600_000),
                        apiEnv: "dev"
                    )
                }
            },
            makeWriter: { _ in server },
            now: { clock.now }
        )
    }

    private func makeModel(_ service: PhoneSessionService) -> WatchModel {
        let clock = clock
        return WatchModel(
            service: service,
            profiles: phone,
            haptics: SpyHaptics(),
            now: {
                // So that no two taps in a test are too close.
                clock.advance(1)
                return clock.now
            }
        )
    }

    /// The app is gone and starts again: new objects, the same disk.
    private func restart(_ service: PhoneSessionService) -> PhoneSessionService {
        service.stop()
        phone = WatchProfileStore(defaults: defaults)
        return makeService()
    }

    // MARK: - Sending

    func testDrinksGoOutInOrder() async {
        let service = makeService()
        let model = makeModel(service)
        model.log()
        model.log()
        await waitUntil("all sent") { service.link == .ready }
        XCTAssertEqual(server.applied.map(\.type), ["start", "add_entry", "add_entry"])
    }

    func testWithoutACredentialDrinksWaitAndGoOutLater() async {
        hasCredential = false
        let service = makeService()
        let model = makeModel(service)
        model.log()
        model.log()
        XCTAssertEqual(service.link, .waiting(count: 2))
        XCTAssertEqual(model.phase, .live)

        hasCredential = true
        hear(nil)
        await waitUntil("all sent") { service.link == .ready }
        XCTAssertEqual(server.applied.count, 3)
        XCTAssertEqual(model.phase, .live, "the phone not having it yet doesn't end it")
    }

    /// A token lasts an hour and the phone may not be opened for the rest of the
    /// night. Every tap still counts, also after sending one was tried.
    func testTapsGoOnCountingAfterTheTokenExpired() async {
        let service = makeService()
        let model = makeModel(service)
        model.log()
        await waitUntil("the first is sent") { service.link == .ready }

        // The watch can tell by the time.
        let sent = server.attempts
        isTokenOld = true
        for count in 1...3 {
            model.log()
            service.refresh()
            XCTAssertEqual(service.link, .waiting(count: count))
        }
        XCTAssertEqual(model.drinks.count, 4)
        XCTAssertEqual(server.attempts, sent, "an old token isn't tried")

        // Only the server can: a 407, then a 401.
        isTokenOld = false
        for (count, error) in [(4, KirokuAPIError.tokenExpired), (5, .tokenRevoked)] {
            let attempts = server.attempts
            server.error = error
            service.refresh()
            model.log()
            await waitUntil("the server turned the token down") { self.server.attempts > attempts }
            XCTAssertEqual(service.link, .waiting(count: count))
            XCTAssertEqual(model.phase, .live)
        }

        server.error = nil
        service.refresh()
        await waitUntil("all sent") { service.link == .ready }
        XCTAssertEqual(server.applied.filter { $0.type == "add_entry" }.count, 6)
        XCTAssertEqual(model.drinks.count, 6)
    }

    /// What was delivered is off the disk at once, or it would go out again at
    /// every launch.
    func testWhatWasDeliveredIsNotKept() async {
        let service = makeService()
        let model = makeModel(service)
        model.log()
        await waitUntil("all sent") { service.link == .ready }
        XCTAssertEqual(SessionOpStore(defaults: defaults).load(), [])
    }

    /// The old view model answers for a drink it still had on its way, and writes
    /// its own queue then.
    func testTheQueueIsPutBackWhenTheOldScreensWroteOverIt() async {
        // With a request on its way nothing else writes it.
        server.isHeld = true
        let service = makeService()
        let model = makeModel(service)
        model.log()
        await waitUntil("on its way") { self.server.attempts == 1 }
        let store = SessionOpStore(defaults: defaults)
        let mine = store.load()
        XCTAssertEqual(mine.count, 2)

        store.save([])
        model.wristUp()
        XCTAssertEqual(store.load(), mine)

        server.isHeld = false
        await waitUntil("all sent") { service.link == .ready }
    }

    /// The timer can be a minute away. A raised wrist doesn't wait for it.
    func testARaisedWristSendsWhatIsWaiting() async {
        let service = makeService(retryMillis: 60000)
        let model = makeModel(service)
        server.error = .network(message: "offline")
        model.log()
        await waitUntil("tried") { self.server.attempts == 1 }
        XCTAssertEqual(service.link, .waiting(count: 1))

        server.error = nil
        await waitUntil("all sent") {
            model.wristDown()
            model.wristUp()
            return service.link == .ready
        }
        XCTAssertEqual(server.applied.map(\.type), ["start", "add_entry"])
    }

    func testQueuedDrinksSurviveARestart() async {
        hasCredential = false
        var service = makeService()
        var model = makeModel(service)
        model.log()
        let id = model.lastDrink?.id
        XCTAssertNotNil(id)

        service = restart(service)
        model = makeModel(service)
        XCTAssertEqual(model.phase, .live)
        XCTAssertEqual(model.lastDrink?.id, id)

        hasCredential = true
        service.refresh()
        await waitUntil("all sent") { service.link == .ready }
        XCTAssertEqual(server.applied.map(\.type), ["start", "add_entry"])
    }

    func testARefusedDrinkIsCountedAndDoesNotBlockTheNext() async {
        hear(Sample.session(drinks: [("a", .beer, 20)]))
        let service = makeService()
        let model = makeModel(service)
        server.error = .server(statusCode: 400, jsonCode: 400, message: nil)
        model.log()
        await waitUntil("refused") { service.refusedCount == 1 }
        XCTAssertEqual(model.notice, .refused(count: 1))

        server.error = nil
        model.dismissNotice()
        model.log()
        await waitUntil("sent") { self.server.applied.count == 1 }
        XCTAssertEqual(service.refusedCount, 1)
    }

    func testARefusedDrinkIsTakenOutForGood() async {
        let stale = Sample.session(drinks: [("a", .beer, 20)])
        hear(stale)
        var service = makeService()
        var model = makeModel(service)
        server.error = .server(statusCode: 400, jsonCode: 400, message: nil)
        model.log()
        XCTAssertEqual(model.units, 2)
        await waitUntil("refused") { service.refusedCount == 1 }
        XCTAssertEqual(model.drinks.map(\.id), ["a"])
        XCTAssertEqual(model.units, 1)

        server.error = nil
        model.dismissNotice()
        model.log()
        await waitUntil("sent") { service.link == .ready }
        XCTAssertEqual(model.drinks.count, 2, "the one after it counts")
        let drinks = model.drinks.map(\.id)

        hear(stale)
        XCTAssertEqual(model.drinks.map(\.id), drinks)
        service = restart(service)
        model = makeModel(service)
        XCTAssertEqual(model.drinks.map(\.id), drinks)
        hear(stale)
        XCTAssertEqual(model.drinks.map(\.id), drinks)
    }

    /// The queue is written after the book, and the session last.
    func testDyingWhileADrinkIsRefusedDoesNotKeepIt() async {
        hear(Sample.session(drinks: [("a", .beer, 20)]))
        var service = makeService()
        server.error = .server(statusCode: 400, jsonCode: 400, message: nil)
        makeModel(service).log()
        let before = defaults.data(forKey: PhoneSessionService.sessionKey)
        await waitUntil("refused") { service.refusedCount == 1 }

        defaults.set(before, forKey: PhoneSessionService.sessionKey)
        service = restart(service)
        XCTAssertEqual(makeModel(service).drinks.map(\.id), ["a"])
    }

    // MARK: - Following the phone

    func testASessionThePhoneNoLongerHasIsOver() {
        hear(Sample.session(drinks: [("a", .beer, 20)]))
        let service = makeService()
        let model = makeModel(service)
        XCTAssertEqual(model.phase, .live)
        hear(nil)
        guard case .ended = model.phase else {
            return XCTFail("still \(model.phase)")
        }
        XCTAssertNil(service.session)
    }

    func testASessionThatCannotBeReadIsNotOver() {
        hear(Sample.session(drinks: [("a", .beer, 20)]))
        let service = makeService()
        let model = makeModel(service)
        phone.apply(PhoneContext([
            "signedIn": true, "uid": Sample.uid, "sessionsV2Schema": true, "watchRebuild": true,
            "ongoingSession": "{not json",
        ]))
        XCTAssertEqual(model.phase, .live)
    }

    func testAnotherAccountDoesNotSendTheseDrinks() async {
        hasCredential = false
        let service = makeService()
        let model = makeModel(service)
        model.log()

        hear(nil, uid: nil)
        XCTAssertEqual(service.link, .signedOut)
        XCTAssertEqual(model.phase, .signedOut)

        hasCredential = true
        hear(nil, uid: "somebody-else")
        XCTAssertEqual(service.link, .ready)
        XCTAssertEqual(model.phase, .firstDrink)
        try? await Task.sleep(for: .milliseconds(100))
        XCTAssertTrue(server.applied.isEmpty)
    }

    // MARK: - What was done here stays done

    func testASessionEndedHereStaysEndedOverARestart() {
        let stale = Sample.session(drinks: [("a", .beer, 20)])
        hear(stale)
        hasCredential = false
        var service = makeService()
        var model = makeModel(service)
        model.end()

        service = restart(service)
        hear(stale)
        model = makeModel(service)
        XCTAssertEqual(model.phase, .firstDrink)
        XCTAssertNil(service.session)
        hear(stale)
        XCTAssertEqual(model.phase, .firstDrink)
    }

    /// The two apps tell each other, because the phone may not know yet when the
    /// flag changes.
    func testASessionStaysEndedWhicheverScreensEndedIt() {
        let stale = Sample.session(drinks: [("a", .beer, 20)])
        FinishedSessions(defaults: defaults).makeController().finish(stale)
        hear(stale)
        let model = makeModel(makeService())
        XCTAssertEqual(model.phase, .firstDrink)

        let next = Sample.session(id: "next", drinks: [("b", .beer, 5)])
        hear(next)
        XCTAssertEqual(model.phase, .live)
        model.end()
        XCTAssertFalse(FinishedSessions(defaults: defaults).makeController().reflectOngoing(next))
    }

    func testASessionEndedHereStaysEndedAfterSigningOutAndIn() {
        let stale = Sample.session(drinks: [("a", .beer, 20)])
        hear(stale)
        let model = makeModel(makeService())
        model.end()
        model.dismissSummary()

        hear(nil, uid: nil)
        XCTAssertEqual(model.phase, .signedOut)
        hear(stale)
        XCTAssertEqual(model.phase, .firstDrink)
    }

    func testADiscardedSessionStaysDiscardedAndIsDeletedLater() async {
        let stale = Sample.session()
        hear(stale)
        hasCredential = false
        var service = makeService()
        let model = makeModel(service)
        model.discard()
        XCTAssertEqual(model.phase, .firstDrink)

        service = restart(service)
        hear(stale)
        let next = makeModel(service)
        XCTAssertEqual(next.phase, .firstDrink)

        hasCredential = true
        service.refresh()
        await waitUntil("deleted") { self.server.discarded == [stale.id] }
        await waitUntil("nothing left to send") { service.link == .ready }
    }

    func testTheDrinksOfADiscardedSessionAreNotSent() async {
        hasCredential = false
        let service = makeService()
        let model = makeModel(service)
        model.startEmpty()
        model.discard()
        XCTAssertEqual(service.link, .waiting(count: 1))

        hasCredential = true
        service.refresh()
        await waitUntil("nothing left to send") { service.link == .ready }
        XCTAssertTrue(server.applied.isEmpty, "a late start would bring the session back")
        XCTAssertEqual(server.discarded.count, 1)
    }

    /// A `start` that lands after the delete would bring the session back.
    func testDiscardingWaitsForWhatIsOnItsWay() async {
        let service = makeService()
        let model = makeModel(service)
        server.isHeld = true
        model.startEmpty()
        await waitUntil("on its way") { self.server.attempts == 1 }
        model.discard()
        try? await Task.sleep(for: .milliseconds(50))
        XCTAssertTrue(server.discarded.isEmpty)

        server.isHeld = false
        await waitUntil("nothing left to send") { service.link == .ready }
        XCTAssertEqual(server.applied.map(\.type), ["start"])
        XCTAssertEqual(server.discarded.count, 1)
    }

    /// Discarding one session must not hold up the end of the one before.
    func testDiscardingLeavesTheEndOfTheSessionBefore() async {
        let service = makeService()
        let model = makeModel(service)
        server.error = .network(message: "offline")
        model.log()
        let first = service.session?.id
        model.end()
        model.dismissSummary()
        model.startEmpty()
        let second = service.session?.id
        XCTAssertNotEqual(first, second)
        model.discard()

        server.error = nil
        await waitUntil("nothing left to send") { service.link == .ready }
        XCTAssertEqual(server.applied.map(\.type), ["start", "add_entry", "end"])
        XCTAssertEqual(Set(server.applied.map(\.sessionId)), [first])
        XCTAssertEqual(server.discarded, [second])
    }

    func testARemovedDrinkStaysRemovedOverARestart() {
        let stale = Sample.session(drinks: [("a", .beer, 20), ("b", .wine, 10)])
        hear(stale)
        hasCredential = false
        var service = makeService()
        var model = makeModel(service)
        model.takeBackLast()
        XCTAssertEqual(model.drinks.map(\.id), ["a"])

        service = restart(service)
        hear(stale)
        model = makeModel(service)
        XCTAssertEqual(model.drinks.map(\.id), ["a"])
        hear(stale)
        XCTAssertEqual(model.drinks.map(\.id), ["a"])
    }

    func testARemovedDrinkStaysRemovedAfterTheRemovalWasSent() async {
        let stale = Sample.session(drinks: [("a", .beer, 20), ("b", .wine, 10)])
        hear(stale)
        var service = makeService()
        let model = makeModel(service)
        model.takeBackLast()
        await waitUntil("sent") { service.link == .ready }

        service = restart(service)
        hear(stale)
        XCTAssertEqual(makeModel(service).drinks.map(\.id), ["a"])
    }

    func testAQueuedDrinkIsKeptOverAnOldCopyFromThePhone() {
        let stale = Sample.session(drinks: [("a", .beer, 20)])
        hear(stale)
        hasCredential = false
        var service = makeService()
        var model = makeModel(service)
        model.log()
        XCTAssertEqual(model.drinks.count, 2)

        service = restart(service)
        hear(stale)
        model = makeModel(service)
        XCTAssertEqual(model.drinks.count, 2)
    }

    // MARK: - Restarts

    func testASessionFromThePhoneIsThereAfterARestartAndCanStillEnd() {
        hear(Sample.session(drinks: [("a", .beer, 20)]))
        var service = makeService()
        _ = makeModel(service)

        service = restart(service)
        let model = makeModel(service)
        XCTAssertEqual(model.phase, .live)
        XCTAssertEqual(model.drinks.map(\.id), ["a"])

        hear(nil)
        XCTAssertNil(service.session)
        XCTAssertNotEqual(model.phase, .live)
    }

    func testASessionThePhoneNeverShowedIsOverADayAfterItsLastDrink() async {
        let service = makeService()
        let model = makeModel(service)
        model.log()
        await waitUntil("sent") { service.link == .ready }

        clock.advance(23 * 3600)
        model.log()
        await waitUntil("sent") { service.link == .ready }
        clock.advance(23 * 3600)
        service.refresh()
        XCTAssertNotNil(service.session)

        clock.advance(2 * 3600)
        service.refresh()
        XCTAssertNil(service.session)
        XCTAssertEqual(model.phase, .firstDrink)
    }

    func testAnOldWordFromThePhoneDoesNotKeepYesterdaysSessionGoing() {
        hear(Sample.session(drinks: [("a", .beer, 20)]))
        let service = makeService()
        let model = makeModel(service)
        XCTAssertEqual(model.phase, .live)

        clock.advance(25 * 3600)
        model.wristUp()
        XCTAssertEqual(model.phase, .firstDrink)

        // The same copy of it, once more.
        hear(Sample.session(drinks: [("a", .beer, 20)]))
        XCTAssertEqual(model.phase, .firstDrink)
    }

    func testTheHoursAreTheUsersOwn() {
        let session = Sample.session(drinks: [("a", .beer, 20)])
        autoCloseHours = 3
        hear(session)
        let service = makeService()
        let model = makeModel(service)
        clock.advance(2 * 3600)
        model.wristUp()
        XCTAssertEqual(model.phase, .live)
        clock.advance(3600)
        model.wristUp()
        XCTAssertEqual(model.phase, .firstDrink)
    }

    func testNothingIsOverByItselfForAUserWhoChoseNever() {
        autoCloseHours = nil
        hear(Sample.session(drinks: [("a", .beer, 20)]))
        let model = makeModel(makeService())
        clock.advance(72 * 3600)
        model.wristUp()
        XCTAssertEqual(model.phase, .live)
    }

    func testASessionWithDrinksToSendIsNotDropped() {
        hasCredential = false
        let service = makeService()
        let model = makeModel(service)
        model.log()
        clock.advance(48 * 3600)
        service.refresh()
        XCTAssertEqual(model.phase, .live)
    }

    /// The app can die between any two writes. What is shown has to be queued,
    /// and what is over has to have its `end` queued.
    func testTheQueueIsWrittenFirst() {
        hear(Sample.session(drinks: [("a", .beer, 20)]))
        hasCredential = false
        let defaults = defaults
        var onDisk: [(ops: [SessionOp], book: String, session: String)] = []
        let store = SpyStore(defaults) { ops in
            func text(_ key: String) -> String {
                String(data: defaults.data(forKey: key) ?? Data(), encoding: .utf8) ?? ""
            }
            onDisk.append((ops, text(PhoneSessionService.bookKey), text(PhoneSessionService.sessionKey)))
        }
        let service = makeService(opStore: store)
        let model = makeModel(service)

        onDisk = []
        model.log()
        let drink = model.lastDrink?.id ?? "none"
        XCTAssertEqual(onDisk.first?.ops.last?.payload.entryId, drink)
        XCTAssertEqual(onDisk.first?.session.contains(drink), false)

        onDisk = []
        model.end()
        XCTAssertEqual(onDisk.first?.ops.last?.type, "end")
        XCTAssertEqual(onDisk.first?.book.contains("phone-session"), false)
        XCTAssertEqual(onDisk.first?.session.contains("phone-session"), true)
    }

    func testDyingAfterTheQueueWasWrittenLosesNothing() {
        let stale = Sample.session(drinks: [("a", .beer, 20), ("b", .wine, 10)])
        hear(stale)
        hasCredential = false
        var service = makeService()
        var model = makeModel(service)
        let kept = [PhoneSessionService.sessionKey, PhoneSessionService.bookKey].map { ($0, defaults.data(forKey: $0)) }
        /// The book and the session as they were before what came after `kept`.
        func rewind() {
            for (key, data) in kept {
                defaults.set(data, forKey: key)
            }
        }

        model.takeBackLast()
        model.log()
        let drinks = model.drinks.map(\.id)
        rewind()
        service = restart(service)
        model = makeModel(service)
        XCTAssertEqual(model.drinks.map(\.id), drinks)

        model.end()
        rewind()
        service = restart(service)
        hear(stale)
        XCTAssertEqual(makeModel(service).phase, .firstDrink)
    }

    // MARK: - Two sessions at once

    func testASessionStartedHereStandsUntilTheServerHasItsStart() async {
        hasCredential = false
        let service = makeService()
        let model = makeModel(service)
        model.log()
        let mine = service.session?.id

        // Earlier or later, the server will close it when it takes the start.
        hear(Sample.session(id: "earlier", drinks: [("x", .wine, 30)]))
        XCTAssertEqual(service.session?.id, mine)
        hear(Sample.session(id: "later", startedMinutesAgo: -5))
        XCTAssertEqual(service.session?.id, mine)

        hasCredential = true
        hear(Sample.session(id: "earlier", drinks: [("x", .wine, 30)]))
        await waitUntil("sent") { service.link == .ready }
        hear(Sample.session(id: "earlier", drinks: [("x", .wine, 30)]))
        XCTAssertEqual(service.session?.id, mine, "the server has closed it, the phone will hear")
        XCTAssertEqual(model.phase, .live)

        // One started since closed ours. Also after a restart.
        let next = restart(service)
        let nextModel = makeModel(next)
        XCTAssertEqual(next.session?.id, mine)
        hear(Sample.session(id: "earlier", drinks: [("x", .wine, 30)]))
        XCTAssertEqual(next.session?.id, mine)
        hear(Sample.session(id: "later", drinks: [("y", .wine, -6)], startedMinutesAgo: -5))
        XCTAssertEqual(next.session?.id, "later")
        XCTAssertEqual(nextModel.drinks.map(\.id), ["y"])
    }

    func testASessionFromThePhoneGivesWayToTheNextOne() {
        hear(Sample.session(id: "one", drinks: [("a", .beer, 20)]))
        let service = makeService()
        let model = makeModel(service)
        hear(Sample.session(id: "two", drinks: [("b", .wine, 200)], startedMinutesAgo: 240))
        XCTAssertEqual(service.session?.id, "two")
        XCTAssertEqual(model.drinks.map(\.id), ["b"])
    }

    // MARK: - Letting go

    func testTheOldScreensDoNotGetTheOpsOfADiscardedSession() {
        hasCredential = false
        let service = makeService()
        let model = makeModel(service)
        model.startEmpty()
        model.discard()
        service.stop()
        XCTAssertTrue(SessionOpStore(defaults: defaults).load().isEmpty)
    }

    func testTheOldScreensGetWhatIsStillToBeSent() {
        hasCredential = false
        let service = makeService()
        let model = makeModel(service)
        model.log()
        service.stop()
        XCTAssertEqual(SessionOpStore(defaults: defaults).load().map(\.type), ["start", "add_entry"])
    }

    // MARK: - The flag

    private func makeHost() -> WatchAppHost {
        WatchAppHost(phone: phone) { [weak self] _ in
            guard let self else {
                fatalError("the test is over")
            }
            return self.makeService()
        }
    }

    func testSwitchingTheFlagOffAndOnDuringASession() async throws {
        let session = Sample.session(drinks: [("a", .beer, 20)])
        hasCredential = false
        hear(session)
        let host = makeHost()
        host.start()
        // Held on to, as a view can until it is drawn again.
        let first = try XCTUnwrap(host.model)
        first.log()
        let drinks = first.drinks.map(\.id)
        XCTAssertEqual(drinks.count, 2)
        XCTAssertTrue(DrinkLogCenter.logger === first)
        XCTAssertNotNil(GlanceCenter.state?.live)

        hear(session, isRebuildOn: false)
        XCTAssertNil(host.model)
        XCTAssertNil(DrinkLogCenter.logger)
        XCTAssertEqual(GlanceCenter.state, .launcher, "the model that is gone must not have the last word")
        XCTAssertEqual(
            SessionOpStore(defaults: defaults).load().map(\.type),
            ["add_entry"],
            "the old screens send what is still to be sent"
        )

        // Which they do, and the credential is back.
        hasCredential = true
        first.wristUp()
        SessionOpStore(defaults: defaults).save([])
        hear(session, isRebuildOn: false)
        try await Task.sleep(for: .milliseconds(50))
        XCTAssertTrue(server.applied.isEmpty, "two senders of one queue")

        hear(session)
        let second = try XCTUnwrap(host.model)
        XCTAssertFalse(second === first)
        XCTAssertTrue(DrinkLogCenter.logger === second)
        XCTAssertEqual(second.phase, .live)
        XCTAssertEqual(second.drinks.map(\.id), drinks)
        XCTAssertNotNil(GlanceCenter.state?.live)

        clock.advance(1)
        second.log()
        await waitUntil("sent") { self.server.applied.count == 1 }
        XCTAssertEqual(server.applied.first?.sessionId, session.id)
        XCTAssertEqual(first.drinks.count, 2)
    }

    func testASessionThatEndedWhileTheFlagWasOffIsNotShownAgain() throws {
        let session = Sample.session(drinks: [("a", .beer, 20)])
        hear(session)
        let host = makeHost()
        host.start()
        hear(session, isRebuildOn: false)
        hear(nil, isRebuildOn: false)
        hear(nil)
        XCTAssertEqual(try XCTUnwrap(host.model).phase, .firstDrink)
    }

    // MARK: - Accounts

    func testSigningInAgainGoesOnWithTheSameSession() async {
        let service = makeService()
        let model = makeModel(service)
        model.log()
        await waitUntil("sent") { service.link == .ready }
        let mine = service.session?.id

        hear(nil, uid: nil)
        XCTAssertNil(service.session)
        XCTAssertEqual(model.phase, .signedOut)

        hear(nil)
        XCTAssertEqual(service.session?.id, mine)
        XCTAssertEqual(model.phase, .live)
        XCTAssertEqual(model.drinks.count, 1)
    }

    func testAnotherAccountLeavesNothingOfTheFirst() async {
        let service = makeService()
        let model = makeModel(service)
        model.log()
        await waitUntil("sent") { service.link == .ready }

        hear(nil, uid: nil)
        hear(nil, uid: "somebody-else")
        XCTAssertNil(service.session)
        hear(nil, uid: nil)
        hear(nil)
        XCTAssertNil(service.session)
        XCTAssertEqual(model.phase, .firstDrink)
    }

    func testALateAnswerIsNotTakenForAnotherAccountsDrink() async {
        server.isHeld = true
        let service = makeService()
        let model = makeModel(service)
        model.log()

        credentialUid = "somebody-else"
        hear(nil, uid: "somebody-else")
        model.log()
        XCTAssertEqual(service.link, .waiting(count: 1))
        let theirs = service.session?.id

        server.isHeld = false
        await waitUntil("sent") { service.link == .ready }
        let sent = server.applied.filter { $0.sessionId == theirs }.map(\.type)
        XCTAssertEqual(sent, ["start", "add_entry"], "neither is lost to the answer to the other account's start")
    }
}
