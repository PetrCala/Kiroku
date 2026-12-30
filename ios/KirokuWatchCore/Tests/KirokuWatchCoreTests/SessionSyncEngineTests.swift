import XCTest
@testable import KirokuWatchCore

/// What ``SessionSyncEngine`` promises: every drink logged on the watch reaches
/// the server once, in order, whatever happens in between.
@MainActor
final class SessionSyncEngineTests: XCTestCase {
    private var clock: TestClock!
    private var server: FakeServer!
    private var watch: TestWatch!

    override func setUp() async throws {
        clock = TestClock()
        server = FakeServer(clock: clock)
        watch = await TestWatch(server: server)
    }

    override func tearDown() async throws {
        XCTAssertEqual(server.appliedTwice, [], "no write is ever applied twice")
    }

    // MARK: - Logging

    func testANightOnTheWatchReachesTheServerInOrder() async {
        watch.start("s")
        watch.add("a")
        watch.add("b", count: 2)
        watch.edit("b", count: 1)
        watch.remove("a")
        await watch.settle()
        XCTAssertEqual(watch.shownIds, ["b"])
        watch.end()
        XCTAssertNil(watch.engine.session, "ending doesn't wait for the network")
        await watch.settle()

        XCTAssertEqual(server.arrivedOps, ["start", "add_entry", "add_entry", "edit_entry", "delete_entry", "end"])
        XCTAssertEqual(server.ids(in: "s"), ["b"])
        XCTAssertEqual(server.sessions["s"]?.ongoing, false)
        XCTAssertEqual(watch.engine.pendingCount, 0)
    }

    func testADrinkIsOnDiskBeforeSubmitReturns() async {
        server.fault = .offline
        watch.start("s")
        let saves = watch.disk.saves
        watch.add("a")
        XCTAssertEqual(watch.disk.saves, saves + 1)
        XCTAssertEqual(watch.shownIds, ["a"], "and on screen")
    }

    func testWhateverIsShownIsOnDisk() async {
        // Every time the engine tells the screen, start another one from the
        // same file: it has to show the same.
        let engine = watch.engine!
        let disk = watch.disk
        var checks = 0
        engine.onChange = { [server, clock] in
            let copy = FakeDisk()
            copy.stored = disk.stored
            let relaunched = SessionSyncEngine(SessionSyncEngine.Dependencies(
                storage: FakeDisk.Handle(copy),
                transport: server!,
                credential: { nil },
                now: { clock!.now }
            ))
            XCTAssertEqual(relaunched.session, engine.session)
            XCTAssertEqual(relaunched.pendingCount, engine.pendingCount)
            checks += 1
        }
        watch.start("s")
        watch.add("a", count: 2)
        await watch.settle()
        server.nextFaults = [.offline, .answerLost, .answers(.refused(code: nil, message: "no"))]
        watch.add("b")
        watch.edit("a", count: 1)
        watch.add("c")
        server.otherAdds("p", to: "s")
        await watch.pass(20_000)
        engine.phoneHas(snapshot("s", at: clock.now, entries: ["q": phoneEntry(at: clock.now)]))
        watch.remove("a")
        await watch.pass(5_000)
        watch.end()
        await watch.settle()
        watch.start("t")
        engine.discard(sessionId: "t")
        await watch.settle()
        engine.signOut()
        XCTAssertGreaterThan(checks, 20)
    }

    func testADrinkThatCouldNotBeSavedIsSavedWithoutAnotherTap() async {
        server.fault = .offline
        watch.start("s")
        watch.disk.isFull = true
        watch.add("a")
        await watch.settle()
        watch.disk.isFull = false
        await watch.pass(10_000)
        await watch.relaunch()
        XCTAssertEqual(watch.shownIds, ["a"])
    }

    func testAFullDiskKeepsTheDrinkAndSavesItWithTheNextChange() async {
        server.fault = .offline
        watch.start("s")
        watch.disk.isFull = true
        watch.add("a")
        watch.disk.isFull = false
        watch.add("b")
        await watch.settle()
        server.fault = nil
        await watch.relaunch()
        XCTAssertEqual(server.ids(in: "s"), ["a", "b"])
    }

    func testAnOfflineNightIsSentInOrderWhenTheNetworkIsBack() async {
        server.fault = .offline
        watch.start("s")
        for id in ["a", "b", "c"] { watch.add(id) }
        watch.end()
        await watch.settle()
        XCTAssertEqual(watch.engine.pendingCount, 5)
        server.fault = nil
        await watch.pass(60_000)
        XCTAssertEqual(server.arrivedOps, ["start", "add_entry", "add_entry", "add_entry", "end"])
        XCTAssertEqual(server.ids(in: "s"), ["a", "b", "c"])
    }

    // MARK: - Credentials

    func testATokenRunningOutMidSessionKeepsEveryDrinkUntilThePhoneIsBack() async {
        watch.credential = TestWatch.phone()
        watch.start("s")
        watch.add("a")
        await watch.settle()

        server.badTokens["id-token"] = .authExpired
        for id in ["b", "c", "d"] { watch.add(id) }
        await watch.settle()
        XCTAssertEqual(watch.engine.pendingCount, 3)
        XCTAssertTrue(watch.engine.needsPhone)
        XCTAssertEqual(watch.engine.accountUid, TestWatch.uid, "running out isn't signing out")
        XCTAssertEqual(watch.shownIds, ["a", "b", "c", "d"])

        await watch.launch(signedIn: false)
        XCTAssertEqual(watch.engine.accountUid, TestWatch.uid, "the account is known without a credential")
        XCTAssertTrue(watch.engine.needsPhone)
        XCTAssertEqual(watch.shownIds, ["a", "b", "c", "d"])
        watch.add("e")

        await watch.pass(3_600_000)
        XCTAssertEqual(server.ids(in: "s"), ["a"])
        watch.credential = TestWatch.phone(token: "id-token-2")
        watch.engine.signedIn(uid: TestWatch.uid)
        await watch.settle()
        XCTAssertFalse(watch.engine.needsPhone)
        XCTAssertEqual(server.arrived.compactMap { $0.op?.payload.entryId }, ["a", "b", "c", "d", "e"])
    }

    func testATurnedDownTokenIsNotTriedAgain() async {
        watch.credential = TestWatch.phone()
        server.badTokens["id-token"] = .authExpired
        watch.start("s")
        await watch.settle()
        watch.credential = TestWatch.phone()
        await watch.pass(300_000)
        XCTAssertEqual(server.tokensUsed, [], "the look before the start found out")
        XCTAssertEqual(watch.refusedCredentials.count, 1)
        XCTAssertEqual(watch.engine.pendingCount, 1)
    }

    func testA401OnThePhonesTokenKeepsEveryDrinkUntilTheNextOne() async {
        for isStandalone in [true, false] {
            let id = "s-\(isStandalone)"
            watch.isStandalone = isStandalone
            watch.credential = TestWatch.phone(token: "\(id)-1")
            await watch.relaunch()
            watch.start(id)
            watch.add("\(id)-a")
            await watch.settle()

            server.badTokens["\(id)-1"] = .authRefused(.unspecified)
            watch.add("\(id)-b")
            await watch.settle()
            XCTAssertNil(watch.credential)
            XCTAssertTrue(watch.engine.needsPhone)
            XCTAssertEqual(watch.engine.accountUid, TestWatch.uid)
            XCTAssertEqual(watch.engine.pendingCount, 1)
            XCTAssertEqual(watch.shownIds, ["\(id)-a", "\(id)-b"])

            // The same one again isn't a reason to try.
            watch.credential = TestWatch.phone(token: "\(id)-1")
            let used = server.tokensUsed.count
            await watch.pass(300_000)
            XCTAssertEqual(server.tokensUsed.count, used)

            watch.credential = TestWatch.phone(token: "\(id)-2")
            watch.engine.credentialsChanged()
            await watch.settle()
            XCTAssertEqual(server.ids(in: id), ["\(id)-a", "\(id)-b"])
            watch.end()
            await watch.settle()
        }
        XCTAssertEqual(watch.signedOutByServer, 0)
    }

    func testAnExpiredWatchCredentialGivesWayToThePhonesTokenWithoutLosingAnything() async {
        for reason in [AuthRefusal.expired, .invalid] {
            let token = "own-\(reason.rawValue)"
            server.badTokens[token] = .authRefused(reason)
            watch.credential = TestWatch.own(token: token)
            watch.start("s-\(reason.rawValue)")
            await watch.settle()
            XCTAssertNil(watch.credential)
            XCTAssertEqual(watch.engine.pendingCount, 1)
            watch.credential = TestWatch.phone(token: "id-\(reason.rawValue)")
            watch.engine.credentialsChanged()
            await watch.settle()
            XCTAssertNotNil(server.sessions["s-\(reason.rawValue)"])
            watch.end()
            await watch.settle()
        }
        XCTAssertEqual(watch.signedOutByServer, 0)
    }

    func testA401WithoutAReasonDoesNotCostTheWatchItsCredential() async {
        server.nextFaults = [.answers(.authRefused(.unspecified))]
        watch.start("s")
        await watch.settle()
        XCTAssertNotNil(watch.credential)
        await watch.pass(10_000)
        XCTAssertNotNil(server.sessions["s"])
    }

    // MARK: - Signing out

    func testSigningOutClearsEverythingAndSendsNothingMore() async {
        server.fault = .offline
        watch.start("s")
        watch.add("a")
        watch.engine.signOut()
        XCTAssertNil(watch.engine.accountUid)
        XCTAssertNil(watch.engine.session)
        XCTAssertEqual(watch.engine.pendingCount, 0)
        XCTAssertEqual(watch.disk.stored, .none)
        server.fault = nil
        await watch.pass(120_000)
        XCTAssertTrue(server.arrived.isEmpty)
    }

    func testASignOutHeardLateClearsWhatWasLoggedMeanwhile() async {
        server.fault = .offline
        watch.start("s")
        watch.add("a")
        await watch.settle()
        // The app starts again before the phone's news arrives.
        await watch.relaunch()
        XCTAssertEqual(watch.shownIds, ["a"])
        watch.credential = nil
        watch.engine.signOut()
        await watch.launch(signedIn: false)
        XCTAssertNil(watch.engine.accountUid)
        XCTAssertNil(watch.engine.session)
    }

    func testTheServersSignOutClearsEverything() async {
        watch.start("s")
        await watch.settle()
        server.badTokens["own"] = .authRefused(.signedOut)
        watch.add("a")
        await watch.settle()
        XCTAssertEqual(watch.signedOutByServer, 1)
        XCTAssertNil(watch.engine.accountUid)
        XCTAssertFalse(watch.engine.needsPhone, "there is no account to need it for")
        XCTAssertEqual(watch.disk.stored, .none)
    }

    func testANewLinkCodeIsSwappedBeforeAnythingIsSentWithTheOldCredential() async {
        server.fault = .offline
        watch.start("s")
        watch.add("a")
        await watch.settle()
        // Signed out and in again on the phone while the watch was away.
        server.fault = nil
        server.badTokens["own"] = .authRefused(.signedOut)
        watch.newerCodeBrings = TestWatch.own(token: "own-2")
        await watch.relaunch()
        XCTAssertEqual(server.ids(in: "s"), ["a"])
        XCTAssertEqual(Set(server.tokensUsed), ["own-2"])
        XCTAssertEqual(watch.signedOutByServer, 0)
    }

    func testALinkCodeThatArrivesMidwayIsSwappedBeforeTheNextWrite() async {
        await watch.settle()
        let before = server.tokensUsed.count
        server.onArrival = { [weak self] in
            // The first request is on its way when the phone's news comes.
            guard let self, server.arrived.isEmpty else { return }
            watch.newerCodeBrings = TestWatch.own(token: "own-2")
        }
        watch.start("s")
        watch.add("a")
        watch.add("b")
        await watch.settle()
        XCTAssertEqual(Array(server.tokensUsed[before...].drop { $0 == "own" }), ["own-2", "own-2"])
        XCTAssertEqual(server.ids(in: "s"), ["a", "b"])
    }

    func testAServersSignOutKeepsTheDrinksWhileThePhoneHasANewerLinkCode() async {
        watch.start("s")
        await watch.settle()
        server.badTokens["own"] = .authRefused(.signedOut)
        watch.newerCodeBrings = TestWatch.own(token: "own-2")
        watch.codeOutcome = .failed
        watch.add("a")
        await watch.pass(30_000)
        XCTAssertEqual(watch.signedOutByServer, 0)
        XCTAssertEqual(watch.engine.pendingCount, 1)
        XCTAssertEqual(watch.shownIds, ["a"])
        XCTAssertTrue(watch.engine.needsPhone)

        // The phone's next context has a code that works.
        watch.codeOutcome = .linked
        await watch.pass(60_000)
        XCTAssertEqual(server.ids(in: "s"), ["a"])
        XCTAssertFalse(watch.engine.needsPhone)
    }

    func testAServersSignOutWaitsForNewsThatIsStillArriving() async {
        watch.start("s")
        await watch.settle()
        server.badTokens["own"] = .authRefused(.signedOut)
        watch.isExpectingNews = true
        watch.add("a")
        await watch.pass(1_000)
        XCTAssertEqual(watch.signedOutByServer, 0)
        XCTAssertEqual(watch.engine.pendingCount, 1)

        watch.isExpectingNews = false
        await watch.pass(10_000)
        XCTAssertEqual(watch.signedOutByServer, 1, "nothing came that says otherwise")
        XCTAssertNil(watch.engine.accountUid)
        XCTAssertEqual(watch.disk.stored, .none)
    }

    func testALateRefusalOfAnOldPhoneTokenLeavesTheNewOneInUse() async {
        watch.credential = TestWatch.phone()
        watch.start("s")
        await watch.settle()
        server.badTokens["id-token"] = .authExpired
        server.onArrival = { [weak self] in
            self?.server.onArrival = nil
            self?.watch.credential = TestWatch.phone(token: "id-token-2")
        }
        watch.add("a")
        await watch.settle()
        XCTAssertEqual(watch.credential?.token, "id-token-2")
        XCTAssertFalse(watch.engine.needsPhone)
        XCTAssertEqual(server.ids(in: "s"), ["a"])
    }

    func testASignOutSaidOfAReplacedCredentialClearsNothing() async {
        watch.start("s")
        await watch.settle()
        server.badTokens["own"] = .authRefused(.signedOut)
        server.onArrival = { [weak self] in
            self?.server.onArrival = nil
            self?.watch.credential = TestWatch.own(token: "own-2")
        }
        watch.add("a")
        await watch.settle()
        XCTAssertEqual(watch.signedOutByServer, 0)
        XCTAssertEqual(server.ids(in: "s"), ["a"])
    }

    func testAnAnswerThatArrivesAfterASignOutChangesNothing() async {
        server.onArrival = { [weak self] in
            self?.server.onArrival = nil
            self?.watch.engine.signOut()
        }
        watch.start("s")
        await watch.settle()
        XCTAssertNil(watch.engine.accountUid)
        XCTAssertNil(watch.engine.session)
        XCTAssertEqual(watch.disk.stored, .none)
    }

    func testWithoutAnAccountNothingIsQueued() async {
        watch.engine.signOut()
        watch.start("s")
        XCTAssertEqual(watch.engine.pendingCount, 0)
    }

    func testTheSameAccountComingBackSendsWhatWaited() async {
        server.fault = .offline
        watch.start("s")
        watch.add("a")
        await watch.settle()
        watch.credential = nil
        await watch.launch(signedIn: false)
        server.fault = nil
        watch.credential = TestWatch.own(token: "own-2")
        watch.engine.signedIn(uid: TestWatch.uid)
        await watch.settle()
        XCTAssertEqual(server.ids(in: "s"), ["a"])
    }

    func testEachAccountHasItsOwnQueue() async {
        server.fault = .offline
        watch.start("s")
        watch.add("a")
        await watch.settle()
        server.fault = nil
        watch.credential = TestWatch.own("uid-2", token: "own-2")
        watch.engine.signedIn(uid: "uid-2")
        await watch.pass(120_000)
        XCTAssertEqual(watch.engine.accountUid, "uid-2")
        XCTAssertNil(watch.engine.session)
        XCTAssertTrue(server.arrived.isEmpty)
    }

    func testAnAnswerForTheFirstAccountDoesNotCompleteTheSecondOnesWrite() async {
        server.onArrival = { [weak self] in
            guard let self else { return }
            server.onArrival = nil
            watch.credential = nil
            watch.engine.signedIn(uid: "uid-2")
            watch.start("theirs")
        }
        watch.start("mine")
        await watch.settle()
        XCTAssertEqual(watch.engine.accountUid, "uid-2")
        XCTAssertEqual(watch.engine.pendingCount, 1, "the second account's start still has to be sent")
        XCTAssertEqual(watch.engine.session?.id, "theirs")

        watch.credential = TestWatch.own("uid-2", token: "own-2")
        watch.engine.credentialsChanged()
        await watch.settle()
        XCTAssertNotNil(server.sessions["theirs"])
        XCTAssertEqual(watch.engine.pendingCount, 0)
    }

    // MARK: - Relaunches

    func testARelaunchBeforeSendingSendsOnce() async {
        server.fault = .offline
        watch.start("s")
        watch.add("a")
        watch.kill()
        server.fault = nil
        await watch.relaunch()
        XCTAssertEqual(server.ids(in: "s"), ["a"])
        XCTAssertEqual(watch.shownIds, ["a"])
    }

    func testARelaunchAfterALostAnswerIsAnsweredFromTheRecord() async {
        watch.start("s")
        await watch.settle()
        server.nextFaults = [.answerLost]
        watch.add("a")
        await watch.settle()
        XCTAssertEqual(watch.engine.pendingCount, 1)
        XCTAssertEqual(server.ids(in: "s"), ["a"])
        await watch.relaunch()
        XCTAssertEqual(watch.engine.pendingCount, 0)
        XCTAssertEqual(server.arrived.filter { $0.op?.payload.entryId == "a" }.count, 2)
        XCTAssertEqual(watch.shownIds, ["a"])
    }

    func testARelaunchBetweenTheAnswerAndRecordingItSendsUnderTheSameKey() async {
        watch.start("s")
        await watch.settle()
        // The app is killed while the request is out: the server applies it,
        // and nothing the watch learns from the answer reaches the disk.
        server.onArrival = { [weak self] in
            self?.server.onArrival = nil
            self?.watch.kill()
        }
        watch.add("a")
        await watch.settle()
        XCTAssertEqual(server.ids(in: "s"), ["a"])
        await watch.relaunch()
        let keys = server.arrived.filter { $0.op?.payload.entryId == "a" }.map(\.id)
        XCTAssertEqual(keys.count, 2)
        XCTAssertEqual(Set(keys).count, 1)
        XCTAssertEqual(watch.engine.pendingCount, 0)
    }

    // MARK: - Failures

    func testOrderIsKeptWhateverFails() async {
        let faults: [FakeServer.Fault] = [
            .offline, .answerLost, .answers(.later), .answerLost, .offline, .answers(.later), .answerLost,
        ]
        watch.start("s")
        await watch.settle()
        server.nextFaults = faults
        watch.add("a", count: 3)
        watch.edit("a", count: 2)
        watch.add("b")
        watch.edit("a", count: 1)
        await watch.pass(300_000)
        var firsts: [String] = []
        for write in server.arrived where !firsts.contains(write.id) { firsts.append(write.id) }
        XCTAssertEqual(server.arrived.first { $0.id == firsts[1] }?.op?.type, "add_entry")
        XCTAssertEqual(firsts.count, 5)
        XCTAssertEqual(server.sessions["s"]?.entries?["a"]?.count, 1)
        XCTAssertEqual(server.ids(in: "s"), ["a", "b"])
    }

    func testRetriesGrowFromTwoSecondsToAMinute() async {
        server.hasLiveSessionRoute = false
        await watch.relaunch()
        server.fault = .answers(.later)
        watch.start("s")
        await watch.settle()
        var waits: [Int] = []
        for _ in 0..<7 {
            let next = clock.waits.first ?? 0
            waits.append(next)
            clock.advance(next)
            await watch.settle()
        }
        XCTAssertEqual(waits, [2_000, 4_000, 8_000, 16_000, 32_000, 60_000, 60_000])
    }

    func testATapDoesNotWaitForTheNextRetry() async {
        server.fault = .offline
        watch.start("s")
        await watch.pass(100_000)
        server.fault = nil
        watch.add("a")
        await watch.settle()
        XCTAssertEqual(server.ids(in: "s"), ["a"])
    }

    func testNothingIsRetriedWhileTheAppIsOffScreen() async {
        server.fault = .offline
        watch.start("s")
        await watch.settle()
        watch.engine.setActive(false)
        await letItRun()
        XCTAssertTrue(clock.waits.isEmpty)
        server.fault = nil
        await watch.engine.flush()
        XCTAssertNotNil(server.sessions["s"], "a moment lent by the system is enough")
    }

    func testARefusedDrinkMakesWayAndIsCounted() async {
        watch.start("s")
        await watch.settle()
        server.nextFaults = [.answers(.refused(code: nil, message: "Session has too many entries"))]
        watch.add("a")
        watch.add("b")
        await watch.settle()
        XCTAssertEqual(server.ids(in: "s"), ["b"])
        XCTAssertEqual(watch.engine.refusedCount, 1)
        XCTAssertEqual(watch.shownIds, ["b"], "it isn't shown as if it were logged")
    }

    func testADrinkDeletedElsewhereIsNotReportedAsLost() async {
        watch.start("s")
        watch.add("a")
        await watch.settle()
        server.other(.deleteEntry(sessionId: "s", entryId: "a", now: clock.now))
        watch.edit("a", count: 4)
        await watch.settle()
        XCTAssertEqual(watch.engine.refusedCount, 0)
        XCTAssertEqual(watch.shownIds, [])
    }

    // MARK: - A moment lent by the system

    func testAFlushSaysWhetherEverythingWentOut() async {
        watch.start("s")
        watch.add("a")
        var sent = await watch.engine.flush(upToMillis: 5_000)
        XCTAssertTrue(sent)
        XCTAssertEqual(server.ids(in: "s"), ["a"])
        sent = await watch.engine.flush(upToMillis: 5_000)
        XCTAssertTrue(sent, "nothing was waiting")

        server.fault = .offline
        watch.add("b")
        sent = await watch.engine.flush(upToMillis: 5_000)
        XCTAssertFalse(sent, "offline")
        watch.credential = nil
        sent = await watch.engine.flush(upToMillis: 5_000)
        XCTAssertFalse(sent, "no credential")
        XCTAssertEqual(watch.engine.pendingCount, 1, "and the drink is still there")

        server.fault = nil
        watch.credential = TestWatch.own(token: "own-2")
        sent = await watch.engine.flush(upToMillis: 5_000)
        XCTAssertTrue(sent)
        XCTAssertEqual(server.ids(in: "s"), ["a", "b"])
    }

    func testAFlushEndsWhenTheTimeIsUpAndTheDrinkStillArrives() async {
        watch.start("s")
        await watch.settle()
        server.onArrival = { [clock] in try? await clock!.sleep(30_000) }
        watch.add("a")
        let engine = watch.engine!
        let first = Task { await engine.flush(upToMillis: 5_000) }
        let second = Task { await engine.flush(upToMillis: 8_000) }
        await letItRun()
        clock.advance(5_000)
        let firstSent = await first.value
        XCTAssertFalse(firstSent)
        clock.advance(3_000)
        let secondSent = await second.value
        XCTAssertFalse(secondSent, "two at once don't get in each other's way")
        XCTAssertEqual(watch.engine.pendingCount, 1)
        server.onArrival = nil
        clock.advance(30_000)
        await watch.settle()
        XCTAssertEqual(server.ids(in: "s"), ["a"])
        XCTAssertEqual(watch.engine.pendingCount, 0)
    }

    // MARK: - News from other devices

    func testDrinksFromOtherDevicesShowUpWhileTheAppIsOpen() async {
        watch.start("s")
        await watch.settle()
        server.otherAdds("p", to: "s")
        await watch.pass(60_000)
        XCTAssertEqual(watch.shownIds, ["p"])
    }

    func testASessionStartedOnThePhoneIsShownWhenTheAppOpens() async {
        server.otherStarts("s")
        server.otherAdds("p", to: "s")
        await watch.relaunch()
        XCTAssertEqual(watch.shownIds, ["p"])
        watch.add("a")
        await watch.settle()
        XCTAssertEqual(server.ids(in: "s"), ["a", "p"])
    }

    func testASessionEndedElsewhereIsLeftAndItsWaitingDrinksStillArrive() async {
        watch.start("s")
        await watch.settle()
        server.fault = .offline
        watch.add("a")
        await watch.settle()
        server.other(.end(sessionId: "s", endTime: clock.now + 1, now: clock.now))
        server.fault = nil
        await watch.pass(10_000)
        XCTAssertNil(watch.engine.session)
        XCTAssertEqual(server.ids(in: "s"), ["a"])
        XCTAssertEqual(server.sessions["s"]?.ongoing, false)
        XCTAssertEqual(watch.engine.refusedCount, 0)
    }

    func testASessionDiscardedElsewhereIsLeftAndNotStartedAgain() async {
        watch.start("s")
        await watch.settle()
        server.fault = .offline
        watch.add("a")
        await watch.settle()
        server.receive(QueuedWrite(discarding: "s"), uid: TestWatch.uid)
        server.fault = nil
        await watch.pass(60_000)
        XCTAssertNil(server.sessions["s"])
        XCTAssertNil(watch.engine.session)
        XCTAssertEqual(watch.engine.refusedCount, 1)
        XCTAssertEqual(watch.engine.pendingCount, 0)
    }

    func testASnapshotWithoutTheWatchsDrinksNeverRemovesThem() async {
        let start = clock.now
        server.otherStarts("s", at: start)
        await watch.relaunch()
        watch.add("a")
        await watch.settle()
        // The phone doesn't know about the drink, although the server does.
        watch.engine.phoneHas(snapshot("s", at: start, entries: ["p": phoneEntry(at: start + 1)]))
        XCTAssertEqual(watch.shownIds, ["a", "p"])
        watch.add("b")
        watch.engine.phoneHas(snapshot("s", at: start))
        XCTAssertEqual(watch.shownIds, ["a", "b", "p"])
    }

    func testOnlyATombstoneOrTheServerRemovesADrink() async {
        let start = clock.now
        server.otherStarts("s", at: start)
        await watch.relaunch()
        watch.engine.phoneHas(snapshot("s", at: start, entries: [
            "p": phoneEntry(at: start + 1), "q": phoneEntry(at: start + 2),
        ]))
        watch.engine.phoneHas(snapshot("s", at: start, entries: [
            "p": phoneEntry(at: start + 1, editedAt: start + 3, deleted: true),
        ]))
        XCTAssertEqual(watch.shownIds, ["q"], "gone because it was deleted, kept because it was only missing")
        watch.engine.refresh()
        await watch.settle()
        XCTAssertEqual(watch.shownIds, [], "the server never had it, and the phone no longer does")
    }

    func testThePhonesDrinksThatAreNotOnTheServerYetAreShown() async {
        let start = clock.now
        server.otherStarts("s", at: start)
        watch.engine.phoneHas(snapshot("s", at: start, entries: ["p": phoneEntry(at: start + 1)]))
        watch.engine.refresh()
        await watch.settle()
        XCTAssertEqual(watch.shownIds, ["p"])
    }

    func testADrinkTheServerNoLongerHasIsGoneAlthoughNothingSaysSo() async {
        let start = clock.now
        server.otherStarts("s", at: start)
        server.otherAdds("declined", to: "s")
        server.otherAdds("kept", to: "s")
        let before = server.sessions["s"]!
        await watch.relaunch()
        watch.engine.phoneHas(before)
        await watch.settle()
        watch.add("a")
        await watch.settle()
        XCTAssertEqual(watch.shownIds, ["a", "declined", "kept"])

        // Declined on the phone: it leaves no trace on either side.
        server.sessions["s"]?.entries?["declined"] = nil
        server.fault = .answers(.later)
        watch.add("queued")
        var after = before
        after.entries?["declined"] = nil
        watch.engine.phoneHas(after)
        await watch.settle()
        server.fault = nil
        await watch.pass(10_000)
        XCTAssertEqual(watch.shownIds, ["a", "kept", "queued"])
        watch.engine.phoneHas(before)
        XCTAssertEqual(watch.shownIds, ["a", "kept", "queued"], "nor does an old snapshot bring it back")
    }

    func testADrinkOnlyThePhoneHasCountsForAMomentAndThenTheServerDecides() async {
        let start = clock.now
        server.otherStarts("s", at: start)
        await watch.relaunch()
        watch.engine.phoneHas(snapshot("s", at: start, entries: ["p": phoneEntry(at: start)]))
        await watch.settle()
        XCTAssertEqual(watch.shownIds, ["p"], "it's on its way")
        await watch.pass(200_000)
        XCTAssertEqual(watch.shownIds, [])
    }

    func testAPhoneThatIsStillStartingUpDoesNotEndTheSession() async {
        watch.isStandalone = false
        let live = snapshot("s", at: clock.now)
        watch.phoneSnapshot = live
        await watch.relaunch()
        watch.engine.phoneHas(nil)
        await watch.pass(2_000)
        XCTAssertNotNil(watch.engine.session)
        watch.engine.phoneHas(live)
        await watch.pass(20_000)
        XCTAssertNotNil(watch.engine.session)
    }

    func testAPhoneThatEndedItsSessionIsBelievedWhenTheServerCannotBeAsked() async {
        for isStandalone in [false, true] {
            watch.isStandalone = isStandalone
            watch.phoneSnapshot = snapshot("s-\(isStandalone)", at: clock.now)
            await watch.relaunch()
            server.liveSessionFault = .later(answered: false)
            watch.engine.phoneHas(nil)
            await watch.pass(6_000)
            XCTAssertNil(watch.engine.session, "standalone: \(isStandalone)")
            watch.phoneSnapshot = nil
        }
    }

    func testAnOldSnapshotDoesNotBringBackASessionEndedOnTheWatch() async {
        let live = snapshot("s", at: clock.now)
        server.otherStarts("s")
        await watch.relaunch()
        watch.end()
        watch.engine.phoneHas(live)
        XCTAssertNil(watch.engine.session)
        await watch.settle()
        watch.phoneSnapshot = live
        await watch.relaunch()
        XCTAssertNil(watch.engine.session)
    }

    func testASessionThePhoneNeverShowedIsLeftAfterTheServersAutoClose() async {
        watch.isStandalone = false
        await watch.relaunch()
        let hour = 60 * 60 * 1_000
        watch.start("s")
        await watch.settle()
        await watch.pass(20 * hour)
        watch.add("a")
        await watch.settle()
        await watch.pass(23 * hour)
        XCTAssertNotNil(watch.engine.session, "counted from the last drink")
        await watch.pass(1 * hour + 60_000)
        XCTAssertNil(watch.engine.session)
        await watch.relaunch()
        XCTAssertNil(watch.engine.session)

        watch.engine.phoneHas(snapshot("s", at: 1_700_000_000_000))
        XCTAssertEqual(watch.engine.session?.id, "s", "the phone knows better")
    }

    func testAnOldSessionWithSomethingToSendIsStillShown() async {
        watch.isStandalone = false
        await watch.relaunch()
        server.fault = .offline
        watch.start("s")
        watch.add("a")
        await watch.pass(30 * 60 * 60 * 1_000)
        XCTAssertEqual(watch.shownIds, ["a"])
    }

    // MARK: - The user's own auto-close

    private static let hour = 60 * 60 * 1_000

    func testTheUsersOwnHoursCountWhateverThePhoneLastSaid() async {
        watch.isStandalone = false
        watch.phoneSnapshot = snapshot("s", at: clock.now)
        await watch.relaunch()
        watch.engine.setAutoClose(afterMillis: 3 * Self.hour)
        await watch.pass(3 * Self.hour - 60_000)
        XCTAssertNotNil(watch.engine.session)
        clock.advance(60_000)
        watch.engine.refresh()
        XCTAssertNil(watch.engine.session, "before anything is asked")
        watch.engine.phoneHas(watch.phoneSnapshot)
        XCTAssertNil(watch.engine.session, "its last word can be days old")

        watch.engine.setAutoClose(afterMillis: nil)
        XCTAssertNotNil(watch.engine.session, "never")
        await watch.pass(100 * Self.hour)
        XCTAssertNotNil(watch.engine.session)
    }

    func testTonightsDrinksDoNotGoIntoASessionTheServerHasYetToClose() async {
        server.otherStarts("yesterday")
        await watch.relaunch()
        watch.engine.setAutoClose(afterMillis: 24 * Self.hour)
        XCTAssertEqual(watch.engine.session?.id, "yesterday")
        await watch.pass(25 * Self.hour)
        XCTAssertNil(watch.engine.session)
        watch.start("tonight")
        watch.add("a")
        await watch.settle()
        XCTAssertEqual(server.live?.id, "tonight")
        XCTAssertEqual(server.ids(in: "tonight"), ["a"])
        XCTAssertEqual(server.ids(in: "yesterday"), [])
        XCTAssertEqual(watch.shownIds, ["a"])
    }

    // MARK: - The older screens beside these

    func testASessionFinishedOnTheOlderScreensIsNotShown() async {
        watch.isStandalone = false
        let live = snapshot("s", at: clock.now, entries: ["p": phoneEntry(at: clock.now)])
        watch.engine.finishedElsewhere(["s"])
        watch.engine.phoneHas(live)
        XCTAssertNil(watch.engine.session)

        watch.engine.phoneHas(snapshot("t", at: clock.now + 1))
        XCTAssertEqual(watch.engine.session?.id, "t")
        watch.engine.finishedElsewhere(["s", "t"])
        XCTAssertNil(watch.engine.session)
        await watch.relaunch()
        XCTAssertNil(watch.engine.session)
    }

    func testDrinksWaitingForASessionFinishedOnTheOlderScreensStillArrive() async {
        server.fault = .offline
        watch.start("s")
        watch.add("a")
        watch.engine.finishedElsewhere(["s"])
        XCTAssertNil(watch.engine.session)
        XCTAssertTrue(watch.engine.takeOver([.end(sessionId: "s", endTime: clock.now + 1, now: clock.now + 1)]))
        server.fault = nil
        await watch.pass(70_000)
        XCTAssertEqual(server.arrivedOps, ["start", "add_entry", "end"])
        XCTAssertEqual(server.ids(in: "s"), ["a"])
        XCTAssertEqual(server.sessions["s"]?.ongoing, false)
    }

    func testTheOlderQueueGoesInBetweenWhatWasLoggedBeforeAndAfter() async {
        server.fault = .offline
        watch.start("s")
        watch.add("before")
        let then = clock.now + 10
        clock.advance(20)
        watch.add("after")
        let old = [
            phoneAdd("old-1", to: "s", now: then),
            // The clock was set back in between.
            phoneAdd("old-2", to: "s", now: then - 100),
        ]
        XCTAssertTrue(watch.engine.takeOver(old))
        server.fault = nil
        await watch.pass(70_000)
        XCTAssertEqual(
            server.arrived.compactMap { $0.op?.payload.entryId },
            ["before", "old-1", "old-2", "after"]
        )
    }

    func testAnOlderQueueIsTakenOverOnlyOnce() async {
        let old = [SessionOp.start(snapshot("s", at: clock.now), now: clock.now), phoneAdd("a", to: "s", now: clock.now)]
        XCTAssertTrue(watch.engine.takeOver(old))
        await watch.settle()
        XCTAssertEqual(watch.engine.pendingCount, 0)
        // Whoever saved it saves it again.
        await watch.relaunch()
        XCTAssertTrue(watch.engine.takeOver(old))
        XCTAssertEqual(watch.engine.pendingCount, 0)
        await watch.settle()
        XCTAssertEqual(server.arrivedOps, ["start", "add_entry"])
    }

    func testAPhoneThatIsKnownToHaveNoSessionIsBelievedAtOnce() async {
        watch.isStandalone = false
        watch.phoneSnapshot = snapshot("s", at: clock.now)
        await watch.relaunch()
        XCTAssertNotNil(watch.engine.session)
        watch.engine.phoneHas(nil, isSettled: true)
        XCTAssertNil(watch.engine.session)

        // The server can say more, so it's asked first.
        watch.isStandalone = true
        server.otherStarts("s")
        await watch.relaunch()
        watch.engine.phoneHas(nil, isSettled: true)
        await watch.settle()
        XCTAssertEqual(watch.engine.session?.id, "s")
    }

    func testRefusedDrinksAreCountedUntilTheUserHasSeenIt() async {
        watch.start("s")
        await watch.settle()
        server.nextFaults = [.answers(.refused(code: nil, message: "no"))]
        watch.add("a")
        XCTAssertEqual(watch.engine.pendingDrinks, 1)
        await watch.settle()
        XCTAssertEqual(watch.engine.pendingDrinks, 0)
        await watch.relaunch()
        XCTAssertEqual(watch.engine.refusedCount, 1)
        watch.engine.refusalsSeen()
        XCTAssertEqual(watch.engine.refusedCount, 0)
        await watch.relaunch()
        XCTAssertEqual(watch.engine.refusedCount, 0)
    }

    func testOnlyDrinksCountAsWaitingDrinks() async {
        server.fault = .offline
        watch.start("s")
        XCTAssertEqual(watch.engine.pendingDrinks, 0)
        watch.add("a")
        watch.remove("a")
        XCTAssertEqual(watch.engine.pendingCount, 3)
        XCTAssertEqual(watch.engine.pendingDrinks, 1)
    }

    // MARK: - Two sessions

    func testASessionOfThePhonesFromBeforeTheStartLandedDoesNotReplaceIt() async {
        watch.isStandalone = false
        await watch.relaunch()
        server.fault = .offline
        watch.start("mine")
        watch.add("a")
        await watch.settle()
        clock.advance(60_000)
        let theirs = snapshot("theirs", at: clock.now)
        clock.advance(60_000)
        server.fault = nil
        await watch.pass(70_000)
        XCTAssertEqual(server.live?.id, "mine")
        // Begun later than the watch's, but closed by it.
        watch.engine.phoneHas(theirs)
        XCTAssertEqual(watch.engine.session?.id, "mine")
        await watch.relaunch()
        watch.engine.phoneHas(theirs)
        XCTAssertEqual(watch.engine.session?.id, "mine")
        clock.advance(1_000)
        watch.engine.phoneHas(snapshot("next", at: clock.now))
        XCTAssertEqual(watch.engine.session?.id, "next")
    }

    func testThePhoneMovingOnToAnotherSessionIsFollowed() async {
        watch.isStandalone = false
        watch.phoneSnapshot = snapshot("one", at: clock.now)
        await watch.relaunch()
        // Begun earlier: a start can be set back on the phone.
        watch.engine.phoneHas(snapshot("two", at: clock.now - 60_000))
        XCTAssertEqual(watch.engine.session?.id, "two")
    }

    func testANewerSessionOnThePhoneDoesNotReplaceOneWhoseStartIsWaiting() async {
        watch.isStandalone = false
        await watch.relaunch()
        server.fault = .offline
        watch.start("mine")
        watch.add("a")
        await watch.settle()
        clock.advance(1_000)
        watch.engine.phoneHas(snapshot("theirs", at: clock.now))
        XCTAssertEqual(watch.engine.session?.id, "mine")
        XCTAssertEqual(watch.shownIds, ["a"])
        watch.add("b")
        XCTAssertEqual(watch.shownIds, ["a", "b"])
    }

    func testDrinksOfTonightDoNotGoIntoThePhonesSessionOfYesterday() async {
        watch.isStandalone = false
        let yesterday = clock.now
        await watch.relaunch()
        server.otherStarts("yesterday", at: yesterday)
        clock.advance(25 * 60 * 60 * 1_000)
        server.fault = .offline
        watch.start("tonight")
        watch.add("a")
        watch.engine.phoneHas(snapshot("yesterday", at: yesterday))
        server.fault = nil
        await watch.pass(70_000)
        XCTAssertEqual(server.ids(in: "tonight"), ["a"])
        XCTAssertEqual(server.live?.id, "tonight")
    }

    func testALateStartMovesItsDrinksIntoTheSessionLiveOnThePhone() async {
        server.fault = .offline
        watch.start("mine")
        watch.add("a", count: 3)
        watch.edit("a", count: 2)
        await watch.settle()
        clock.advance(1_000)
        server.otherStarts("theirs")
        server.otherAdds("p", to: "theirs")
        server.fault = nil
        await watch.pass(70_000)

        XCTAssertNil(server.sessions["mine"])
        XCTAssertEqual(server.live?.id, "theirs", "the phone's night goes on")
        XCTAssertEqual(server.ids(in: "theirs"), ["a", "p"])
        XCTAssertEqual(server.sessions["theirs"]?.entries?["a"]?.count, 2)
        XCTAssertEqual(watch.engine.session?.id, "theirs")
        XCTAssertEqual(watch.shownIds, ["a", "p"])
    }

    func testDrinksFromBeforeStayOutOfASharedSession() async {
        for isStandalone in [true, false] {
            let mine = "mine-\(isStandalone)", theirs = "theirs-\(isStandalone)"
            watch.isStandalone = isStandalone
            await watch.relaunch()
            server.fault = .offline
            watch.start(mine)
            watch.add("\(mine)-a")
            await watch.settle()
            clock.advance(1_000)
            server.otherStarts(theirs)
            server.otherAdds("\(theirs)-p", to: theirs)
            server.sessions[theirs]?.shared = true
            server.fault = nil
            if !isStandalone {
                watch.engine.phoneHas(server.sessions[theirs])
            }
            await watch.pass(70_000)

            XCTAssertEqual(server.ids(in: mine), ["\(mine)-a"])
            XCTAssertEqual(server.sessions[mine]?.type, .edit)
            XCTAssertEqual(server.ids(in: theirs), ["\(theirs)-p"])
            XCTAssertEqual(server.live?.id, theirs, "it goes on")
            XCTAssertEqual(watch.engine.session?.id, theirs)
            watch.add("\(theirs)-b")
            await watch.settle()
            XCTAssertEqual(server.ids(in: theirs), ["\(theirs)-b", "\(theirs)-p"])
            watch.end()
            watch.engine.phoneHas(nil)
            await watch.settle()
        }
    }

    func testATapInTheOldSessionFollowsTheMoveAndAnEndDoesNot() async throws {
        server.fault = .offline
        watch.start("mine")
        await watch.settle()
        let old = try XCTUnwrap(watch.engine.session)
        server.otherStarts("theirs")
        server.fault = nil
        await watch.pass(70_000)
        watch.add("late", to: old)
        let end = SessionOp.end(sessionId: "mine", endTime: clock.now, now: clock.now)
        watch.engine.submit([end], session: old)
        await watch.settle()
        XCTAssertEqual(server.ids(in: "theirs"), ["late"])
        XCTAssertEqual(server.live?.id, "theirs")
    }

    func testALateStartThatAlreadyEndedIsStoredAsFinished() async {
        server.fault = .offline
        watch.start("mine")
        watch.add("a")
        clock.advance(3_000)
        watch.end()
        let endedAt = clock.now
        await watch.settle()
        server.otherStarts("theirs")
        server.fault = nil
        await watch.pass(70_000)

        XCTAssertEqual(server.live?.id, "theirs", "the phone's night goes on")
        XCTAssertEqual(server.sessions["mine"]?.ongoing, false)
        XCTAssertEqual(server.sessions["mine"]?.type, .edit)
        XCTAssertEqual(server.sessions["mine"]?.endTime, endedAt)
        XCTAssertEqual(server.ids(in: "mine"), ["a"])
        XCTAssertEqual(watch.engine.session?.id, "theirs")
    }

    func testAStartThatBecomesAFinishedSessionIsNotAnsweredFromTheRecord() async {
        // The server took the start, and the watch never heard.
        server.nextFaults = [.answerLost]
        watch.start("mine")
        await watch.settle()
        XCTAssertNotNil(server.sessions["mine"])
        server.fault = .offline
        watch.add("a")
        clock.advance(3_000)
        watch.end()
        await watch.settle()
        server.otherStarts("theirs")
        server.receive(QueuedWrite(discarding: "mine"), uid: TestWatch.uid)
        server.fault = nil
        await watch.pass(70_000)

        XCTAssertEqual(server.ids(in: "mine"), ["a"])
        XCTAssertEqual(server.sessions["mine"]?.type, .edit)
        XCTAssertEqual(server.live?.id, "theirs")
        XCTAssertEqual(watch.engine.refusedCount, 0)
    }

    func testALateStartAgainstALegacySessionIsNotMovedWhereItCannotLand() async {
        server.fault = .offline
        watch.start("mine")
        watch.add("a")
        await watch.settle()
        server.sessions["old"] = DrinkingSession.newLive(id: "old", now: clock.now, timezone: "UTC")
        server.latestId = "old"
        server.fault = nil
        await watch.pass(70_000)
        XCTAssertEqual(server.ids(in: "mine"), ["a"])
        XCTAssertEqual(server.live?.id, "old")
        XCTAssertEqual(watch.engine.refusedCount, 0)
    }

    func testWithoutTheServersAnswerThePhonesSnapshotProtectsItsSession() async {
        let asked = server.questions
        watch.isStandalone = false
        await watch.relaunch()
        server.fault = .offline
        watch.start("mine")
        watch.add("a")
        await watch.settle()
        clock.advance(1_000)
        server.otherStarts("theirs")
        watch.engine.phoneHas(snapshot("theirs", at: clock.now))
        server.fault = nil
        await watch.pass(70_000)
        XCTAssertEqual(server.live?.id, "theirs")
        XCTAssertEqual(server.ids(in: "theirs"), ["a"])
        XCTAssertEqual(server.questions, asked, "it wasn't told that it may ask")
    }

    // MARK: A start the server may have taken

    /// The phone is in the middle of "theirs", and the watch starts "mine"
    /// without knowing. It can't ask the server.
    private func startBesideThePhones(_ fault: FakeServer.Fault) async -> DrinkingSession {
        watch.isStandalone = false
        watch.phoneSnapshot = nil
        await watch.relaunch()
        server.otherStarts("theirs")
        server.otherAdds("p", to: "theirs")
        let theirs = snapshot("theirs", at: clock.now)
        clock.advance(60_000)
        server.nextFaults = [fault]
        server.fault = .offline
        watch.start("mine")
        watch.add("a")
        await watch.pass(10_000)
        return theirs
    }

    func testAStartWhoseAnswerWasLostIsRepeatedAndKeepsItsDrinks() async {
        let theirs = await startBesideThePhones(.answerLost)
        XCTAssertEqual(server.live?.id, "mine")
        // Closed by now, but the phone hasn't heard.
        watch.engine.phoneHas(theirs)
        watch.phoneSnapshot = theirs
        await watch.relaunch()
        server.fault = nil
        await watch.pass(70_000)
        XCTAssertEqual(server.live?.id, "mine")
        XCTAssertEqual(server.ids(in: "mine"), ["a"])
        XCTAssertEqual(server.ids(in: "theirs"), ["p"])
        XCTAssertEqual(watch.engine.session?.id, "mine")
        XCTAssertEqual(watch.shownIds, ["a"])
    }

    func testAnAppClosedBeforeTheAnswerRepeatsTheStartToo() async {
        watch.isStandalone = false
        await watch.relaunch()
        server.otherStarts("theirs")
        let theirs = snapshot("theirs", at: clock.now)
        clock.advance(60_000)
        // It arrives, and the app is gone before anything comes back.
        server.onArrival = { [weak self] in
            self?.server.onArrival = nil
            self?.watch.kill()
        }
        watch.start("mine")
        watch.add("a")
        await watch.settle()
        XCTAssertEqual(server.live?.id, "mine")
        watch.phoneSnapshot = theirs
        await watch.relaunch()
        await watch.pass(70_000)
        XCTAssertEqual(server.ids(in: "mine"), ["a"])
        XCTAssertEqual(server.ids(in: "theirs"), [])
    }

    private func checkThatTheStartGivesWay(after fault: FakeServer.Fault) async {
        let theirs = await startBesideThePhones(fault)
        XCTAssertNil(server.sessions["mine"])
        watch.engine.phoneHas(theirs)
        server.fault = nil
        await watch.pass(70_000)
        XCTAssertNil(server.sessions["mine"])
        XCTAssertEqual(server.live?.id, "theirs", "the phone's night goes on")
        XCTAssertEqual(server.ids(in: "theirs"), ["a", "p"])
    }

    func testAStartThatNeverLeftTheWatchStillGivesWay() async {
        await checkThatTheStartGivesWay(after: .offline)
    }

    func testAStartThatWasTurnedDownStillGivesWay() async {
        await checkThatTheStartGivesWay(after: .answers(.authRefused(.unspecified)))
    }

    /// The older screens started "mine" beside the phone's session, and their
    /// queue comes over. `tried` when no answer came to that start.
    private func takeOverAStartBesideThePhones(tried: Bool) async {
        watch.isStandalone = false
        await watch.relaunch()
        server.otherStarts("theirs")
        server.otherAdds("p", to: "theirs")
        let theirs = snapshot("theirs", at: clock.now)
        clock.advance(60_000)
        let start = SessionOp.start(snapshot("mine", at: clock.now), now: clock.now)
        if tried {
            _ = await server.send(QueuedWrite(op: start), as: TestWatch.phone())
            XCTAssertEqual(server.live?.id, "mine")
        }
        watch.phoneSnapshot = theirs
        watch.engine.phoneHas(theirs)
        server.fault = .offline
        XCTAssertTrue(watch.engine.takeOver(
            [start, phoneAdd("a", to: "mine", now: clock.now)],
            startTries: tried ? [start.opId: StartTries(first: clock.now, last: clock.now)] : [:]
        ))
        // Kept over a restart.
        await watch.relaunch()
        server.fault = nil
        await watch.pass(70_000)
        XCTAssertEqual(watch.engine.pendingCount, 0)
    }

    func testAStartTheOlderScreensTriedIsRepeatedAndKeepsItsDrinks() async {
        await takeOverAStartBesideThePhones(tried: true)
        XCTAssertEqual(server.live?.id, "mine")
        XCTAssertEqual(server.ids(in: "mine"), ["a"])
        XCTAssertEqual(server.ids(in: "theirs"), ["p"])
        XCTAssertEqual(watch.engine.session?.id, "mine")
    }

    /// The first try arrived, then the phone began a session, which closed that
    /// one, and then came another try without an answer.
    func testAfterTwoUnansweredTriesTheSessionThePhoneBeganInBetweenIsFollowed() async {
        watch.isStandalone = false
        await watch.relaunch()
        let firstTry = clock.now
        let start = SessionOp.start(snapshot("mine", at: firstTry), now: firstTry)
        _ = await server.send(QueuedWrite(op: start), as: TestWatch.phone())
        clock.advance(60_000)
        server.otherStarts("theirs")
        let theirs = snapshot("theirs", at: clock.now)
        watch.engine.phoneHas(theirs)
        clock.advance(60_000)
        XCTAssertTrue(watch.engine.takeOver(
            [start, phoneAdd("a", to: "mine", now: clock.now)],
            startTries: [start.opId: StartTries(first: firstTry, last: clock.now)]
        ))
        await watch.pass(70_000)
        XCTAssertEqual(server.ids(in: "mine"), ["a"])
        // The phone says it again, as it does with every token.
        watch.engine.phoneHas(theirs)
        await watch.settle()
        XCTAssertEqual(server.live?.id, "theirs")
        XCTAssertEqual(watch.engine.session?.id, "theirs")
        watch.add("b")
        await watch.settle()
        XCTAssertEqual(server.ids(in: "theirs"), ["b"])
    }

    /// The phone began a session the watch hadn't heard of, and the watch's start
    /// closed it. Only the answer to that got lost.
    func testALostAnswerDoesNotBringBackTheSessionTheStartClosed() async {
        watch.isStandalone = false
        await watch.relaunch()
        server.fault = .offline
        watch.start("mine")
        clock.advance(3_600_000)
        server.otherStarts("theirs")
        let theirs = snapshot("theirs", at: clock.now)
        clock.advance(60_000)
        server.fault = nil
        server.nextFaults = [.answerLost]
        await watch.pass(70_000)
        XCTAssertEqual(server.live?.id, "mine")
        // The phone doesn't know yet, and says so with its next token.
        watch.engine.phoneHas(theirs)
        await watch.settle()
        XCTAssertEqual(watch.engine.session?.id, "mine")
        watch.add("a")
        await watch.settle()
        XCTAssertEqual(server.ids(in: "mine"), ["a"])
    }

    func testAStartOfTheOlderScreensIsShownOverASessionLongOver() async {
        watch.isStandalone = false
        await watch.relaunch()
        watch.start("yesterday")
        await watch.settle()
        clock.advance(30 * 3_600_000)
        watch.engine.refresh()
        XCTAssertNil(watch.engine.session)
        server.fault = .offline
        XCTAssertTrue(watch.engine.takeOver([SessionOp.start(snapshot("mine", at: clock.now), now: clock.now)]))
        XCTAssertEqual(watch.engine.session?.id, "mine")
        server.fault = nil
        await watch.pass(70_000)
        XCTAssertEqual(server.live?.id, "mine")
        XCTAssertEqual(watch.engine.session?.id, "mine")
    }

    func testAStartTheOlderScreensNeverTriedGivesWay() async {
        await takeOverAStartBesideThePhones(tried: false)
        XCTAssertNil(server.sessions["mine"])
        XCTAssertEqual(server.live?.id, "theirs", "the phone's night goes on")
        XCTAssertEqual(server.ids(in: "theirs"), ["a", "p"])
    }

    /// What the server says is live now goes, also after a try that may have
    /// arrived: here it didn't.
    func testTheServersWordGoesBeforeRepeatingAStart() async {
        server.otherStarts("theirs")
        server.otherAdds("p", to: "theirs")
        clock.advance(60_000)
        // The watch can't ask yet, so the start goes out as it is.
        watch.isStandalone = false
        watch.phoneSnapshot = nil
        await watch.relaunch()
        server.nextFaults = [.answers(.later)]
        server.fault = .offline
        watch.start("mine")
        watch.add("a")
        await watch.pass(10_000)
        XCTAssertNil(server.sessions["mine"])

        watch.isStandalone = true
        await watch.relaunch()
        server.fault = nil
        await watch.pass(70_000)
        XCTAssertNil(server.sessions["mine"])
        XCTAssertEqual(server.live?.id, "theirs", "the phone's night goes on")
        XCTAssertEqual(server.ids(in: "theirs"), ["a", "p"])
    }

    func testASessionThePhoneStartedAfterALostAnswerTakesTheDrinks() async {
        _ = await startBesideThePhones(.answerLost)
        clock.advance(60_000)
        server.otherStarts("next")
        watch.engine.phoneHas(snapshot("next", at: clock.now))
        server.fault = nil
        await watch.pass(70_000)
        XCTAssertEqual(server.live?.id, "next")
        XCTAssertEqual(server.ids(in: "next"), ["a"])
        XCTAssertEqual(server.sessions["mine"]?.ongoing, false)
    }

    func testStartingAfterEndingOnTheWatchDoesNotGoBackToTheOldSession() async {
        server.otherStarts("first")
        await watch.relaunch()
        // The server refuses the end, so its session stays live there.
        server.nextFaults = [.answers(.refused(code: nil, message: "no"))]
        watch.end()
        clock.advance(1_000)
        watch.start("second")
        watch.add("a")
        await watch.settle()
        XCTAssertEqual(server.ids(in: "second"), ["a"])
    }

    func testAStartWaitsForTheServersAnswerButNotForGood() async {
        server.liveSessionFault = .later(answered: false)
        watch.start("s")
        await watch.pass(300_000)
        XCTAssertNil(server.sessions["s"], "offline, it may be hours late by the time it's sent")

        server.liveSessionFault = .later(answered: true)
        await watch.pass(400_000)
        XCTAssertNotNil(server.sessions["s"], "a server that can't answer this must not hold drinks back")
    }

    // MARK: - A session the server doesn't have

    func testAPhoneStartThatIsStillOnItsWayIsWaitedFor() async {
        let live = snapshot("s", at: clock.now)
        watch.engine.phoneHas(live)
        watch.add("a")
        await watch.settle()
        XCTAssertEqual(watch.engine.pendingCount, 1)
        server.otherStarts("s")
        await watch.pass(10_000)
        XCTAssertEqual(server.ids(in: "s"), ["a"])
        XCTAssertEqual(server.arrivedOps.filter { $0 == "start" }.count, 1, "the watch didn't start it too")
    }

    func testAPhoneStartThatDoesNotComeIsMadeByTheWatchAndAnswersThePhonesLater() async {
        let startedAt = clock.now
        watch.engine.phoneHas(snapshot("s", at: startedAt))
        clock.advance(500)
        watch.add("a")
        await watch.pass(20_000)
        XCTAssertEqual(server.ids(in: "s"), ["a"])
        XCTAssertEqual(server.sessions["s"]?.startTime, startedAt)
        XCTAssertEqual(watch.shownIds, ["a"])

        server.otherStarts("s", at: startedAt)
        server.otherAdds("p", to: "s")
        await watch.pass(60_000)
        XCTAssertEqual(watch.shownIds, ["a", "p"])
        XCTAssertEqual(watch.engine.refusedCount, 0)
    }

    func testDrinksForASessionThatIsOverOnThePhoneAreStoredInAFinishedOne() async {
        for isStandalone in [false, true] {
            let id = "s-\(isStandalone)"
            let startedAt = clock.now
            watch.isStandalone = isStandalone
            await watch.relaunch()
            watch.engine.phoneHas(snapshot(id, at: startedAt))
            server.fault = .offline
            clock.advance(500)
            let loggedAt = clock.now
            watch.add("a-\(isStandalone)")
            await watch.settle()
            watch.engine.phoneHas(nil)
            await watch.pass(10_000)
            server.fault = nil
            await watch.pass(120_000)
            XCTAssertEqual(server.ids(in: id), ["a-\(isStandalone)"])
            XCTAssertEqual(server.sessions[id]?.ongoing, false)
            XCTAssertEqual(server.sessions[id]?.endTime, loggedAt)
            XCTAssertNil(server.live)
            XCTAssertNil(watch.engine.session)
            XCTAssertEqual(watch.engine.refusedCount, 0)
            XCTAssertEqual(watch.engine.pendingCount, 0)

            // The phone's own start gets there after all.
            server.otherStarts(id, at: startedAt)
            XCTAssertNil(server.live)
            clock.advance(1_000)
        }
    }

    func testASessionTheWatchStoredAsFinishedDoesNotComeBackFromAnOldSnapshot() async {
        watch.isStandalone = false
        await watch.relaunch()
        let live = snapshot("s", at: clock.now)
        watch.engine.phoneHas(live)
        server.fault = .offline
        watch.add("a")
        await watch.settle()
        watch.engine.phoneHas(nil)
        await watch.pass(10_000)
        server.fault = nil
        await watch.pass(120_000)
        XCTAssertEqual(server.sessions["s"]?.ongoing, false)
        XCTAssertNil(watch.engine.session)

        watch.engine.phoneHas(live)
        XCTAssertNil(watch.engine.session)
    }

    func testAPhoneThatIsStillStartingUpDoesNotFinishASessionOnItsWay() async {
        let live = snapshot("s", at: clock.now)
        watch.engine.phoneHas(live)
        watch.add("a")
        // The last try before the watch starts the session itself is due soon.
        await watch.pass(5_500)
        watch.engine.phoneHas(nil)
        await watch.pass(2_500)
        XCTAssertNil(server.sessions["s"])
        watch.engine.phoneHas(live)
        await watch.pass(60_000)
        XCTAssertEqual(server.live?.id, "s")
        XCTAssertEqual(server.ids(in: "s"), ["a"])
        XCTAssertEqual(watch.shownIds, ["a"])
    }

    func testASessionTheServerShowedAndNoLongerHasIsNotStartedAgain() async {
        server.otherStarts("s")
        await watch.relaunch()
        XCTAssertEqual(watch.engine.session?.id, "s")
        server.fault = .offline
        watch.add("a")
        await watch.settle()
        server.receive(QueuedWrite(discarding: "s"), uid: TestWatch.uid)
        server.fault = nil
        await watch.pass(60_000)
        XCTAssertNil(server.sessions["s"])
        XCTAssertNil(watch.engine.session)
        XCTAssertEqual(watch.engine.refusedCount, 1)
        XCTAssertEqual(watch.engine.pendingCount, 0)
    }

    func testThePhonesOwnNewSessionIsNotMovedIntoTheOneItReplaces() async {
        server.otherStarts("yesterday")
        clock.advance(1_000)
        watch.engine.phoneHas(snapshot("today", at: clock.now))
        XCTAssertEqual(watch.engine.session?.id, "today")
        watch.add("a")
        await watch.pass(20_000)
        XCTAssertEqual(server.ids(in: "today"), ["a"])
        XCTAssertEqual(server.live?.id, "today")
        XCTAssertEqual(server.ids(in: "yesterday"), [])
    }

    // MARK: - Discarding

    func testDiscardingOfflineDropsWaitingDrinksAndDeletesLater() async {
        watch.start("s")
        watch.add("a")
        await watch.settle()
        server.fault = .offline
        watch.add("b")
        await watch.settle()
        watch.engine.discard(sessionId: "s")
        XCTAssertNil(watch.engine.session)
        await watch.settle()
        await watch.relaunch()
        XCTAssertNil(watch.engine.session)
        server.fault = nil
        await watch.pass(60_000)
        XCTAssertNil(server.sessions["s"])
        XCTAssertFalse(server.arrived.contains { $0.op?.payload.entryId == "b" })
        XCTAssertEqual(watch.engine.refusedCount, 0)
    }

    func testDiscardingWhileADrinkIsOnTheWireLeavesNothing() async {
        watch.start("s")
        await watch.settle()
        server.onArrival = { [weak self] in
            self?.server.onArrival = nil
            self?.watch.engine.discard(sessionId: "s")
        }
        server.nextFaults = [.answerLost]
        watch.add("a")
        await watch.pass(10_000)
        XCTAssertNil(server.sessions["s"])
        XCTAssertNil(watch.engine.session)
        XCTAssertEqual(watch.engine.pendingCount, 0)
    }

    func testADiscardTheServerRefusesShowsTheSessionAgain() async {
        watch.start("s")
        await watch.settle()
        server.nextFaults = [.answers(.refused(code: nil, message: "This session is shared"))]
        watch.engine.discard(sessionId: "s")
        await watch.settle()
        XCTAssertEqual(watch.engine.session?.id, "s", "it's still going on, so the screen says so")
    }

    // MARK: - The phone's token only

    func testWithoutTheFlagTheWatchNeverAsksAndStillKeepsItsDrinks() async {
        let asked = server.questions
        watch.isStandalone = false
        watch.credential = TestWatch.phone()
        await watch.relaunch()
        let live = snapshot("s", at: clock.now)
        server.otherStarts("s")
        watch.engine.phoneHas(live)
        watch.add("a")
        await watch.pass(180_000)
        XCTAssertEqual(server.ids(in: "s"), ["a"])
        XCTAssertEqual(server.questions, asked)
    }

    func testAServerWithoutTheRouteIsAskedOncePerLaunch() async {
        server.hasLiveSessionRoute = false
        await watch.relaunch()
        let asked = server.questions
        watch.start("s")
        watch.add("a")
        await watch.pass(300_000)
        XCTAssertEqual(server.questions, asked)
        XCTAssertEqual(server.ids(in: "s"), ["a"])
    }

    func testALegacySessionIsShownAndNeverWritten() async {
        var session = DrinkingSession.newLive(id: "old", now: clock.now, timezone: "UTC")
        session.addDrinks(2, of: .beer, atMillis: 1)
        watch.engine.phoneHas(session)
        XCTAssertEqual(watch.engine.session?.totalUnits, 2)
        // The screens hand back what they show, which can be behind the phone.
        watch.engine.submit([], session: session)
        await watch.settle()
        XCTAssertEqual(watch.engine.pendingCount, 0)
        XCTAssertTrue(server.arrived.isEmpty)
    }

    // MARK: - The queue of the older screens

    func testAnOlderQueueIsTakenOverAheadOfAnythingNewer() async {
        server.fault = .offline
        let start = SessionOp.start(snapshot("s", at: clock.now), now: clock.now)
        let old = [start, phoneAdd("a", to: "s", now: clock.now)]
        XCTAssertTrue(watch.engine.takeOver(old))
        XCTAssertEqual(watch.shownIds, ["a"])
        watch.add("b")
        XCTAssertTrue(watch.engine.takeOver(old), "a second time adds nothing")
        XCTAssertEqual(watch.engine.pendingCount, 3)
        await watch.settle()
        server.fault = nil
        await watch.pass(10_000)
        XCTAssertEqual(server.arrivedOps, ["start", "add_entry", "add_entry"])
    }

    private func olderDrinks(in id: String) -> (ops: [SessionOp], ids: Set<String>) {
        let ops = [phoneAdd("a", to: id, now: clock.now), phoneAdd("b", to: id, now: clock.now),
                   SessionOp.end(sessionId: id, endTime: clock.now, now: clock.now)]
        return (ops, Set(ops.map(\.opId)))
    }

    func testNoSessionIsStartedForOpsThatNeedOneThatIsThere() async {
        let old = olderDrinks(in: "s")
        server.fault = .offline
        XCTAssertTrue(watch.engine.takeOver(old.ops, onlyIfThere: old.ids))
        XCTAssertNil(watch.engine.session)
        await watch.relaunch()
        watch.start("t")
        watch.add("c")
        server.fault = nil
        await watch.pass(20_000)
        XCTAssertNil(server.sessions["s"])
        XCTAssertEqual(server.arrived.filter { $0.isOp(.start) }.map(\.sessionId), ["t"])
        XCTAssertEqual(server.ids(in: "t"), ["c"], "what comes after them goes on")
        XCTAssertEqual(watch.engine.pendingCount, 0)
    }

    func testDrinksThatDoNotNeedASessionToBeThereStayWhenOthersOfItAreDropped() async {
        let old = olderDrinks(in: "s")
        let since = phoneAdd("c", to: "s", now: clock.now)
        XCTAssertTrue(watch.engine.takeOver(Array(old.ops.prefix(2)) + [since], onlyIfThere: old.ids))
        await watch.pass(20_000)
        XCTAssertEqual(server.ids(in: "s"), ["c"])
        XCTAssertEqual(watch.engine.pendingCount, 0)
    }

    func testOpsThatNeedASessionReachItWhenItIsThere() async {
        server.otherStarts("s")
        let old = olderDrinks(in: "s")
        XCTAssertTrue(watch.engine.takeOver(old.ops, onlyIfThere: old.ids))
        await watch.settle()
        XCTAssertEqual(server.ids(in: "s"), ["a", "b"])
        XCTAssertEqual(server.sessions["s"]?.ongoing, false)
    }

    func testASessionThePhoneShowsIsOneThatIsThere() async {
        let live = snapshot("s", at: clock.now)
        watch.engine.phoneHas(live)
        let old = olderDrinks(in: "s")
        XCTAssertTrue(watch.engine.takeOver(Array(old.ops.prefix(2)), onlyIfThere: old.ids))
        await watch.pass(20_000)
        XCTAssertEqual(server.ids(in: "s"), ["a", "b"], "its own start is late, so the watch makes it")
    }

    func testAnOlderQueueIsLeftWhereItIsUntilItIsSafelyStored() async {
        watch.disk.isFull = true
        XCTAssertFalse(watch.engine.takeOver([phoneAdd("a", to: "s", now: clock.now)]))
        watch.engine.signOut()
        XCTAssertFalse(watch.engine.takeOver([phoneAdd("a", to: "s", now: clock.now)]))
    }

    // MARK: - The stored file

    func testAFileThatCannotBeReadIsSetAsideNotOverwritten() async {
        let broken = Data("not json".utf8)
        watch.kill()
        watch.disk.stored = .data(broken)
        await watch.relaunch()
        XCTAssertEqual(watch.disk.setAside, [broken])
        watch.start("s")
        watch.add("a")
        await watch.settle()
        XCTAssertEqual(server.ids(in: "s"), ["a"], "and logging goes on")
        XCTAssertEqual(watch.disk.setAside, [broken])
    }

    func testAFileOfANewerVersionIsSetAside() async {
        watch.kill()
        let newer = Data(#"{"version":2,"writes":[]}"#.utf8)
        watch.disk.stored = .data(newer)
        await watch.relaunch()
        XCTAssertEqual(watch.disk.setAside, [newer])
    }

    func testOneUnreadableWriteDoesNotCostTheOthers() async throws {
        server.fault = .offline
        watch.start("s")
        watch.add("a")
        await watch.settle()
        guard case let .data(data) = watch.disk.stored else { return XCTFail("Nothing stored") }
        var file = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
        var writes = try XCTUnwrap(file["writes"] as? [Any])
        writes.insert(["id": "from the future"], at: 1)
        file["writes"] = writes
        let mixed = try JSONSerialization.data(withJSONObject: file)
        watch.kill()
        watch.disk.stored = .data(mixed)
        server.fault = nil
        await watch.launch(signedIn: false)
        XCTAssertEqual(server.ids(in: "s"), ["a"])
        XCTAssertEqual(watch.disk.setAside, [mixed])
    }

    func testAStoreThatIsStillLockedIsNeitherReadAsEmptyNorOverwritten() async {
        server.fault = .offline
        watch.start("s")
        watch.add("a")
        await watch.settle()
        let stored = watch.disk.stored
        watch.kill()
        watch.disk.stored = .locked
        let saves = watch.disk.saves
        await watch.relaunch()
        let copy = snapshot("s", at: clock.now)
        watch.add("b", to: copy)
        XCTAssertEqual(watch.disk.saves, saves, "nothing is written over it")

        watch.disk.stored = stored
        server.fault = nil
        watch.engine.setActive(true)
        await watch.settle()
        XCTAssertEqual(server.arrivedOps, ["start", "add_entry", "add_entry"])
        XCTAssertEqual(server.ids(in: "s"), ["a", "b"])
    }

    func testTheRealFileSurvivesARoundTripAndIsSetAsideWhenItCannotBeRead() throws {
        let folder = FileManager.default.temporaryDirectory
            .appendingPathComponent("kiroku-sync-\(UUID().uuidString)", isDirectory: true)
        defer { try? FileManager.default.removeItem(at: folder) }
        let storage = SyncFileStorage(directory: folder)
        let file = folder.appendingPathComponent(SyncFileStorage.fileName)
        XCTAssertEqual(storage.read(), .none)
        try storage.write(Data("one".utf8))
        try storage.write(Data("two".utf8))
        XCTAssertEqual(storage.read(), .data(Data("two".utf8)))

        try FileManager.default.setAttributes([.posixPermissions: 0], ofItemAtPath: file.path)
        XCTAssertEqual(storage.read(), .locked)
        try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path)

        storage.setAside()
        XCTAssertEqual(storage.read(), .none)
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: folder.path).count, 1)
        storage.removeAll()
        XCTAssertFalse(FileManager.default.fileExists(atPath: folder.path))
    }
}
