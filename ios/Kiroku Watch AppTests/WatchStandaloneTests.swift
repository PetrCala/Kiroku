//
//  WatchStandaloneTests.swift
//  Kiroku Watch AppTests
//
//  The watch's own credential and the queue behind `SessionSync`, wired to the
//  real Keychain and to contexts the way the phone sends them. The rules of the
//  queue itself are tested in KirokuWatchCore.
//

import Security
import XCTest
@testable import Kiroku_Watch_App

@MainActor
final class WatchStandaloneTests: XCTestCase {
    /// Answers like the server, without a network.
    private final class Server: WatchTransport, WatchLinkService, @unchecked Sendable {
        var redeemResult = RedeemResult.linked(credential: "own-token", uid: "uid-1", expiresAt: 5)
        var sendResult = TransportResult.delivered
        var sessionResult = LiveSessionResult.answer(live: nil, known: nil)
        var redeemed: [String] = []
        /// No answer comes to a swap while this is set.
        var holdsSwaps = false
        var watchIDs: Set<String> = []
        var unlinked: [String] = []
        var sent: [(write: QueuedWrite, token: String)] = []

        @MainActor
        func send(_ write: QueuedWrite, as credential: SyncCredential) async -> TransportResult {
            sent.append((write, credential.token))
            return sendResult
        }

        @MainActor
        func liveSession(known: String?, as credential: SyncCredential) async -> LiveSessionResult {
            sessionResult
        }

        @MainActor
        func redeem(linkCode: String, watchID: String, environment: KirokuEnvironment) async -> RedeemResult {
            redeemed.append(linkCode)
            watchIDs.insert(watchID)
            while holdsSwaps {
                try? await Task.sleep(nanoseconds: 5_000_000)
            }
            return redeemResult
        }

        @MainActor
        func unlink(_ credential: SyncCredential) async -> TransportResult {
            unlinked.append(credential.token)
            return .delivered
        }
    }

    private final class Queue: SessionOpStoring {
        var ops: [SessionOp] = []
        func load() -> [SessionOp] { ops }
        func save(_ ops: [SessionOp]) { self.ops = ops }
    }

    private var server: Server!
    private var defaults: UserDefaults!
    private var connectivity: SessionConnectivity!
    private var folder: URL!
    private let suite = "WatchStandaloneTests"

    private var nowMs: Double { Date().timeIntervalSince1970 * 1000 }

    override func setUp() async throws {
        CredentialStore.clear()
        defaults = UserDefaults(suiteName: suite)
        defaults.removePersistentDomain(forName: suite)
        server = Server()
        folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        connectivity = makeConnectivity()
    }

    override func tearDown() async throws {
        // A swap that's still out would save its credential into the next test.
        server.holdsSwaps = false
        await connectivity.linker.settle()
        CredentialStore.clear()
        defaults.removePersistentDomain(forName: suite)
        try? FileManager.default.removeItem(at: folder)
    }

    private func makeConnectivity() -> SessionConnectivity {
        SessionConnectivity(service: server, defaults: defaults, isConnected: false, forward: { _ in })
    }

    private let signOut: [String: Any] = ["v": 1, "signedIn": false, "signedOut": true]
    /// Not a sign-out: the phone only has no token to give.
    private let noToken: [String: Any] = ["v": 1, "signedIn": false]

    /// The same, after a person had signed out of `uid` earlier.
    private func noToken(afterSignOutOf uid: String) -> [String: Any] {
        noToken.merging(["signedOutUid": uid]) { $1 }
    }

    private func context(
        uid: String = "uid-1",
        token: String = "id-token",
        expiresIn: Double = 3_600_000,
        _ more: [String: Any] = [:]
    ) -> [String: Any] {
        let base: [String: Any] = [
            "v": 1, "signedIn": true, "idToken": token, "uid": uid,
            "expiresAt": nowMs + expiresIn, "apiEnv": "dev", "sessionsV2Schema": true,
        ]
        return base.merging(more) { $1 }
    }

    /// Let what was handed to the main queue run, and a swap with it.
    private func settle() async {
        await connectivity.finishDeliveries()
        for _ in 0..<50 { await Task.yield() }
    }

    private func waitUntil(_ what: String, _ condition: () -> Bool) async {
        for _ in 0..<300 where !condition() {
            try? await Task.sleep(nanoseconds: 10_000_000)
        }
        XCTAssertTrue(condition(), what)
    }

    private func own(uid: String = "uid-1") -> OwnCredential {
        OwnCredential(
            token: "own-token", uid: uid, apiEnv: "dev", expiresAt: 5, linkedWith: "0123456789abcdef", linkedAt: 6
        )
    }

    // MARK: - CredentialStore

    func testTheWatchsOwnCredentialComesFirstAndTakesNothingAway() {
        let phone = StoredCredential(idToken: "id-token", uid: "uid-1", expiresAt: nowMs + 3_600_000, apiEnv: "dev")
        CredentialStore.save(phone)
        CredentialStore.saveOwn(own())
        XCTAssertEqual(CredentialStore.load()?.idToken, "own-token")
        XCTAssertEqual(CredentialStore.validToken(), "own-token")
        XCTAssertEqual(CredentialStore.load()?.environment, .dev)
        XCTAssertEqual(CredentialStore.syncCredential()?.kind, .own)
        XCTAssertEqual(CredentialStore.loadPhone(), phone)

        CredentialStore.clearOwn()
        XCTAssertEqual(CredentialStore.load(), phone)
        XCTAssertEqual(CredentialStore.syncCredential()?.kind, .phone)
    }

    func testOnlyTheServerDecidesWhenTheWatchsOwnCredentialEnds() {
        CredentialStore.saveOwn(own())
        XCTAssertEqual(CredentialStore.load()?.isStale, false, "its own date is long past")
        XCTAssertEqual(CredentialStore.validToken(), "own-token")
    }

    func testAStalePhoneTokenStillNamesTheAccountButSignsNothing() {
        CredentialStore.save(StoredCredential(idToken: "old", uid: "uid-1", expiresAt: nowMs - 1, apiEnv: "dev"))
        XCTAssertEqual(CredentialStore.load()?.uid, "uid-1")
        XCTAssertNil(CredentialStore.validToken())
        XCTAssertNil(CredentialStore.syncCredential())
    }

    func testSavingAgainReplacesAndClearingRemovesBoth() {
        CredentialStore.saveOwn(own(uid: "uid-0"))
        CredentialStore.saveOwn(own())
        XCTAssertEqual(CredentialStore.loadOwn(), own())
        CredentialStore.clear()
        XCTAssertNil(CredentialStore.load())
    }

    func testDroppingATokenLeavesTheOneThatReplacedIt() {
        func phone(_ token: String) -> StoredCredential {
            StoredCredential(idToken: token, uid: "uid-1", expiresAt: nowMs + 3_600_000, apiEnv: "dev")
        }
        CredentialStore.save(phone("first"))
        CredentialStore.dropPhone(token: "other")
        XCTAssertEqual(CredentialStore.loadPhone()?.idToken, "first")
        CredentialStore.dropPhone(token: "first")
        XCTAssertNil(CredentialStore.loadPhone())

        // Also when it's replaced at the very same moment.
        let second = phone("second")
        for _ in 0..<100 {
            CredentialStore.save(phone("first"))
            DispatchQueue.concurrentPerform(iterations: 2) { index in
                if index == 0 {
                    CredentialStore.save(second)
                } else {
                    CredentialStore.dropPhone(token: "first")
                }
            }
            XCTAssertEqual(CredentialStore.loadPhone()?.idToken, "second")
        }
    }

    // MARK: - SessionConnectivity

    func testALinkCodeInTheContextGetsTheWatchItsOwnCredential() async {
        connectivity.apply(context(["standalone": true, "linkCode": "code-1"]))
        await settle()
        XCTAssertEqual(server.redeemed, ["code-1"])
        XCTAssertEqual(CredentialStore.loadOwn()?.uid, "uid-1")
        XCTAssertEqual(connectivity.linkReport as NSDictionary, [
            "v": 1, "linkedUid": "uid-1", "linkedWith": WatchLinker.fingerprint(of: "code-1"),
        ])
        XCTAssertEqual(connectivity.credential?.idToken, "own-token")
        XCTAssertFalse(connectivity.needsPhoneReconnect)

        // An hour later the phone's token is dead, and it doesn't matter.
        connectivity.apply(context(expiresIn: -1))
        await settle()
        XCTAssertFalse(connectivity.needsPhoneReconnect)
        XCTAssertEqual(server.watchIDs.count, 1)
    }

    func testAContextWithoutTheNewKeysWorksAsBefore() async {
        connectivity.apply(context())
        await settle()
        XCTAssertTrue(server.redeemed.isEmpty)
        XCTAssertEqual(connectivity.credential?.idToken, "id-token")
        XCTAssertNil(CredentialStore.loadOwn())
    }

    func testTheFlagGoingOffGoesBackToThePhonesToken() async {
        connectivity.apply(context(["standalone": true, "linkCode": "code-1"]))
        await settle()
        connectivity.apply(context(token: "id-token-2", ["standalone": false]))
        await settle()
        XCTAssertNil(CredentialStore.loadOwn())
        XCTAssertEqual(connectivity.linkReport as NSDictionary, ["v": 1])
        XCTAssertEqual(connectivity.credential?.idToken, "id-token-2")
        await waitUntil("ended on the server too") { server.unlinked == ["own-token"] }
    }

    func testSigningOutClearsBothCredentialsAndTheOldQueue() async {
        connectivity.apply(context(["standalone": true, "linkCode": "code-1"]))
        await settle()
        let queue = SessionOpStore(defaults: defaults)
        queue.save([SessionOp.end(sessionId: "s", endTime: 1)], owner: "uid-1")
        connectivity.apply(signOut)
        await settle()
        XCTAssertNil(CredentialStore.load())
        XCTAssertNil(connectivity.credential)
        XCTAssertTrue(queue.load().isEmpty)
        XCTAssertEqual(connectivity.phoneNews, .signedOut)
        XCTAssertNil(connectivity.accountUid)
        XCTAssertNil(makeConnectivity().accountUid)
    }

    func testAPhoneWithoutATokenLeavesTheWatchsOwnCredentialAlone() async {
        connectivity.apply(context(["standalone": true, "linkCode": "code-1"]))
        await settle()
        connectivity.apply(noToken)
        await settle()
        XCTAssertEqual(CredentialStore.loadOwn()?.token, "own-token")
        XCTAssertNil(CredentialStore.loadPhone())
        XCTAssertEqual(connectivity.credential?.idToken, "own-token")
        XCTAssertEqual(connectivity.accountUid, "uid-1")
        XCTAssertEqual(connectivity.linkReport["linkedUid"] as? String, "uid-1")
        XCTAssertNotEqual(connectivity.phoneNews, .signedOut)
        XCTAssertTrue(connectivity.sessionsV2Schema)
        XCTAssertTrue(server.unlinked.isEmpty)
    }

    func testASignOutHeardLateClearsTheAccountItWasFor() async {
        connectivity.apply(context(["standalone": true, "linkCode": "code-1"]))
        await settle()
        let queue = SessionOpStore(defaults: defaults)
        queue.save([SessionOp.end(sessionId: "s", endTime: 1)], owner: "uid-1")

        // The phone had another account when it was signed out.
        connectivity.apply(noToken(afterSignOutOf: "uid-2"))
        await settle()
        XCTAssertEqual(CredentialStore.loadOwn()?.token, "own-token")
        XCTAssertNil(CredentialStore.loadPhone())
        XCTAssertEqual(queue.load().count, 1)
        XCTAssertEqual(connectivity.accountUid, "uid-1")
        XCTAssertNotEqual(connectivity.phoneNews, .signedOut)

        connectivity.apply(noToken(afterSignOutOf: "uid-1"))
        await settle()
        XCTAssertNil(CredentialStore.load())
        XCTAssertNil(connectivity.credential)
        XCTAssertTrue(queue.load().isEmpty)
        XCTAssertEqual(connectivity.phoneNews, .signedOut)
        XCTAssertNil(connectivity.accountUid)
        XCTAssertNil(makeConnectivity().accountUid)

        connectivity.apply(context(token: "id-token-2"))
        await settle()
        XCTAssertEqual(connectivity.credential?.idToken, "id-token-2", "and it can sign in again")
    }

    func testAContextThatCannotBeReadIsNotTakenForASignOut() async {
        connectivity.apply(context(["standalone": true, "linkCode": "code-1"]))
        await settle()
        connectivity.apply(["v": 1, "signedIn": true])
        await settle()
        XCTAssertNotNil(CredentialStore.loadOwn())
        XCTAssertNotEqual(connectivity.phoneNews, .signedOut)
    }

    func testAnotherAccountDoesNotKeepTheFirstOnesCredential() async {
        connectivity.apply(context(["standalone": true, "linkCode": "code-1"]))
        await settle()
        connectivity.apply(context(uid: "uid-2", token: "id-token-2"))
        await settle()
        XCTAssertNil(CredentialStore.loadOwn())
        XCTAssertEqual(connectivity.credential?.uid, "uid-2")
    }

    func testAfterASignOutByTheServerTheLastContextDoesNotSignInAgain() async {
        let old = context(["standalone": true, "linkCode": "code-1"])
        connectivity.apply(old)
        await settle()
        XCTAssertEqual(connectivity.accountUid, "uid-1")
        connectivity.signedOutByServer()
        XCTAssertNil(CredentialStore.load())
        XCTAssertNil(connectivity.accountUid)

        // The next launch gets the same context once more.
        connectivity = makeConnectivity()
        connectivity.apply(old)
        await settle()
        XCTAssertNil(CredentialStore.load())
        XCTAssertEqual(server.redeemed.count, 1)

        connectivity.apply(context(token: "id-token-2", expiresIn: 7_200_000))
        await settle()
        XCTAssertEqual(connectivity.credential?.idToken, "id-token-2", "a later sign-in counts")
    }

    func testANewLinkCodeIsNeverHeldBackByASignOut() async {
        connectivity.apply(context(expiresIn: 1_000, ["standalone": true, "linkCode": "code-1"]))
        await settle()
        connectivity.signedOutByServer()
        // Even with a token that ends sooner than the last one did.
        server.redeemResult = .linked(credential: "own-token-2", uid: "uid-1", expiresAt: 5)
        connectivity.apply(context(expiresIn: -60_000, ["standalone": true, "linkCode": "code-2"]))
        await settle()
        XCTAssertEqual(server.redeemed, ["code-1", "code-2"])
        XCTAssertEqual(connectivity.credential?.idToken, "own-token-2")
    }

    func testTheShapeOfNewSessionsIsRememberedAcrossALaunch() async {
        XCTAssertFalse(connectivity.sessionsV2Schema)
        connectivity.apply(context())
        await settle()
        XCTAssertTrue(makeConnectivity().sessionsV2Schema)
        connectivity.apply(context(["sessionsV2Schema": false]))
        await settle()
        XCTAssertFalse(makeConnectivity().sessionsV2Schema)
    }

    // MARK: - The older screens

    func testTodaysScreensLogWithTheWatchsOwnCredential() async {
        connectivity.apply(context(expiresIn: -1, ["standalone": true, "linkCode": "code-1"]))
        await settle()
        var tokens: [String?] = []
        let viewModel = SessionViewModel(
            connectivity: connectivity,
            opStore: SessionOpStore(defaults: defaults),
            haptics: SilentHaptics(),
            makeWriter: { environment, token in
                XCTAssertEqual(environment, .dev)
                tokens.append(token())
                return NoWriter()
            }
        )
        XCTAssertFalse(viewModel.needsReconnect)
        viewModel.startSession()
        XCTAssertTrue(viewModel.isActive)
        viewModel.addUnit()
        XCTAssertEqual(viewModel.unitCount, 1)
        await waitUntil("sent") { viewModel.pendingOpCount == 0 }
        XCTAssertFalse(tokens.isEmpty)
        XCTAssertTrue(tokens.allSatisfy { $0 == "own-token" })
    }

    func testARejectionInTodaysScreensAsksTheServerBeforeGivingTheCredentialUp() async {
        connectivity.apply(context(["standalone": true, "linkCode": "code-1"]))
        await settle()
        connectivity.markCredentialRejected()
        await settle()
        XCTAssertNotNil(CredentialStore.loadOwn(), "the server is fine with it")

        server.sessionResult = .authRefused(.invalid)
        server.redeemResult = .refused(code: "link_code_used")
        connectivity.markCredentialRejected()
        await waitUntil("given up") { CredentialStore.loadOwn() == nil }
        XCTAssertEqual(CredentialStore.load()?.idToken, "id-token", "back to the phone's")
    }

    func testALateAnswerAboutAnOldTokenKeepsTheNewOne() async {
        connectivity.apply(context(token: "first"))
        await settle()
        connectivity.apply(context(token: "second"))
        await settle()

        connectivity.markCredentialRejected(token: "first")
        await settle()
        XCTAssertEqual(connectivity.credential?.idToken, "second", "the older screens")
        let old = SyncCredential(kind: .phone, token: "first", uid: "uid-1", environment: .dev)
        connectivity.credentialRefused(old)
        XCTAssertEqual(CredentialStore.loadPhone()?.idToken, "second", "and SessionSync")

        connectivity.markCredentialRejected(token: "second")
        await settle()
        XCTAssertNil(connectivity.credential, "this time it was about the one in use")
    }

    func testNoRequestLeavesTheAppWhileItsTestsRun() async {
        guard KirokuAPI.isUnderTest else {
            return XCTFail("Requests would reach a server")
        }
        let transport = APIWatchTransport()
        let write = QueuedWrite(discarding: "s")
        let sent = await transport.send(write, as: own().syncCredential)
        XCTAssertEqual(sent, .later)
        let redeemed = await transport.redeem(linkCode: "code", watchID: "watch", environment: .dev)
        XCTAssertEqual(redeemed, .later)
    }

    #if os(watchOS)
    // The real Keychain, so not where these tests run without a watch.

    private let tokenItem: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "cz.kiroku.watch.credential",
        kSecAttrAccount as String: "firebase-id-token",
    ]

    /// The accessibility of each item that holds the phone's token.
    private func accessibilities() -> [String] {
        let all: [String: Any] = [kSecMatchLimit as String: kSecMatchLimitAll, kSecReturnAttributes as String: true]
        var found: CFTypeRef?
        let status = SecItemCopyMatching(tokenItem.merging(all) { $1 } as CFDictionary, &found)
        XCTAssertEqual(status, errSecSuccess)
        return (found as? [[String: Any]] ?? []).compactMap { $0[kSecAttrAccessible as String] as? String }
    }

    func testSavingReplacesATokenWithAnotherAccessibilityInPlace() throws {
        let old = StoredCredential(idToken: "old", uid: "uid-1", expiresAt: 5, apiEnv: "dev")
        let saved: [String: Any] = [
            kSecValueData as String: try JSONEncoder().encode(old),
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock,
        ]
        XCTAssertEqual(SecItemAdd(tokenItem.merging(saved) { $1 } as CFDictionary, nil), errSecSuccess)
        XCTAssertEqual(CredentialStore.loadPhone(), old)
        XCTAssertEqual(accessibilities(), [kSecAttrAccessibleAfterFirstUnlock as String], "reading changes nothing")

        let new = StoredCredential(idToken: "new", uid: "uid-1", expiresAt: 6, apiEnv: "dev")
        CredentialStore.save(new)
        XCTAssertEqual(CredentialStore.loadPhone(), new)
        XCTAssertEqual(accessibilities(), [kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly as String])
        CredentialStore.clear()
        XCTAssertNil(CredentialStore.loadPhone())
    }
    #endif

    // MARK: - SessionSync

    private func makeSync(queue: SessionOpStoring = Queue()) -> SessionSync {
        SessionSync(
            connectivity: connectivity,
            storage: SyncFileStorage(directory: folder),
            transport: server,
            oldQueue: queue,
            finished: FinishedSessions(defaults: defaults)
        )
    }

    private func newSession(_ id: String) -> DrinkingSession {
        DrinkingSession.newLive(id: id, now: 1_700_000_000_000, timezone: "Europe/Prague", schemaV2: true)
    }

    func testAPhoneThatSignsInMakesTheWatchReadyAndADrinkGoesOut() async {
        let sync = makeSync()
        XCTAssertEqual(sync.link, .connecting)
        sync.start()
        connectivity.apply(context(["standalone": true, "linkCode": "code-1"]))
        await settle()
        XCTAssertEqual(sync.link, .ready)
        XCTAssertEqual(sync.accountUid, "uid-1")
        XCTAssertTrue(sync.sessionsV2Schema)
        XCTAssertFalse(sync.needsPhone)

        let session = newSession("s")
        sync.submit([SessionOp.start(session)], session: session)
        XCTAssertEqual(sync.link, .waiting(count: 1))
        XCTAssertEqual(sync.session?.id, "s")
        let sent = await sync.flush(upTo: 5)
        XCTAssertTrue(sent)
        XCTAssertEqual(sync.link, .ready)
        XCTAssertEqual(server.sent.map(\.token), ["own-token"])
    }

    func testATokenThatRanOutNeedsThePhoneAndIsNotASignOut() async {
        let sync = makeSync()
        sync.start()
        connectivity.apply(context(expiresIn: -1))
        await settle()
        XCTAssertEqual(sync.link, .ready)
        XCTAssertTrue(sync.needsPhone)
        let session = newSession("s")
        sync.submit([SessionOp.start(session)], session: session)
        let sent = await sync.flush(upTo: 1)
        XCTAssertFalse(sent)
        XCTAssertEqual(sync.link, .waiting(count: 1))

        let next = makeSync()
        next.start()
        XCTAssertEqual(next.accountUid, "uid-1")
        XCTAssertEqual(next.session?.id, "s", "still there after a relaunch")

        connectivity.apply(context(token: "id-token-2"))
        await settle()
        await waitUntil("sent with the next token") { next.link == .ready }
        XCTAssertFalse(next.needsPhone)
        // The first one is still around in this test, unlike an app that was
        // closed, and may send too. The key is what makes that harmless.
        XCTAssertEqual(Set(server.sent.map(\.token)), ["id-token-2"])
        XCTAssertEqual(Set(server.sent.map(\.write.id)).count, 1)
    }

    func testAWatchWithACodeToSwapNeedsAConnectionAndNotThePhone() async {
        let sync = makeSync()
        sync.start()
        server.redeemResult = .later
        connectivity.apply(context(expiresIn: -1, ["standalone": true, "linkCode": "code-1"]))
        await settle()
        XCTAssertEqual(Set(server.redeemed), ["code-1"])
        XCTAssertFalse(sync.needsPhone)

        server.redeemResult = .refused(code: "link_code_used")
        connectivity.linker.retry()
        await waitUntil("the code is no good") { sync.needsPhone }

        server.redeemResult = .unsupported
        connectivity.apply(context(expiresIn: -1, ["standalone": true, "linkCode": "code-3"]))
        await waitUntil("asked") { self.server.redeemed.contains("code-3") }
        await waitUntil("the server doesn't link") { sync.needsPhone }

        server.redeemResult = .linked(credential: "own-token", uid: "uid-1", expiresAt: 5)
        connectivity.apply(context(expiresIn: -1, ["standalone": true, "linkCode": "code-2"]))
        await waitUntil("linked") { !sync.needsPhone }
        XCTAssertNotNil(CredentialStore.loadOwn())
    }

    func testATokenTheServerTurnsDownKeepsTheDrinksUntilTheNextOne() async {
        for refusal in [TransportResult.authExpired, .authRefused(.unspecified)] {
            connectivity.apply(context())
            await settle()
            let sync = makeSync()
            sync.start()
            sync.sceneChanged(isActive: true)
            server.sendResult = refusal
            let session = newSession("s")
            sync.submit([SessionOp.start(session)], session: session)
            await waitUntil("turned down") { sync.needsPhone }
            XCTAssertNil(CredentialStore.load(), "\(refusal)")
            XCTAssertEqual(sync.accountUid, "uid-1", "that isn't a sign-out")
            XCTAssertEqual(sync.link, .waiting(count: 1))
            XCTAssertEqual(server.sent.count, 1)

            server.sendResult = .delivered
            connectivity.apply(context(token: "id-token-2"))
            await waitUntil("sent with the next token") { sync.link == .ready }
            XCTAssertEqual(server.sent.map(\.token), ["id-token", "id-token-2"])
            XCTAssertEqual(Set(server.sent.map(\.write.id)).count, 1)
            server.sent = []
            connectivity.apply(signOut)
            await settle()
        }
    }

    /// The server may have the session although no answer came. The phone hasn't
    /// heard of it, and still shows the one it closed.
    func testDrinksStayInASessionTheServerMayHaveStarted() async throws {
        server.sendResult = .later
        connectivity.apply(context())
        await settle()
        let sync = makeSync()
        sync.start()
        let now = Int(nowMs)
        let mine = DrinkingSession.newLive(id: "mine", now: now, schemaV2: true)
        sync.submit([SessionOp.start(mine)], session: mine)
        _ = await sync.flush(upTo: 1)
        XCTAssertGreaterThan(server.sent.count, 0)

        let theirs = DrinkingSession.newLive(id: "theirs", now: now - 3_600_000, schemaV2: true)
        let json = String(data: try JSONEncoder().encode(theirs), encoding: .utf8)
        server.sendResult = .delivered
        connectivity.apply(context(["ongoingSession": json ?? ""]))
        await settle()
        let sent = await sync.flush(upTo: 1)
        XCTAssertTrue(sent)
        XCTAssertEqual(sync.session?.id, "mine")
        XCTAssertEqual(Set(server.sent.map(\.write.id)).count, 1, "the same write again")
    }

    func testSigningOutAndInAgainOnThePhoneKeepsTheDrinksOfAWatchThatWasAway() async {
        server.sendResult = .later
        connectivity.apply(context(["standalone": true, "linkCode": "code-1"]))
        await settle()
        let sync = makeSync()
        sync.start()
        // On screen, so nothing is sent in the background meanwhile.
        sync.sceneChanged(isActive: true)
        let session = newSession("s")
        sync.submit([SessionOp.start(session)], session: session)
        _ = await sync.flush(upTo: 1)
        server.sent = []

        // The watch hears nothing of the sign-out, only of the sign-in after it.
        server.sendResult = .delivered
        server.redeemResult = .linked(credential: "own-token-2", uid: "uid-1", expiresAt: 5)
        connectivity.apply(context(token: "id-token-2", ["standalone": true, "linkCode": "code-2"]))
        await settle()
        await waitUntil("sent") { sync.link == .ready }
        XCTAssertEqual(server.sent.map(\.write.sessionId), ["s"])
        XCTAssertEqual(server.sent.map(\.token), ["own-token-2"])
    }

    func testADeadLinkCodeKeepsTheDrinksUntilTheNextContext() async {
        let sync = makeSync()
        sync.start()
        server.redeemResult = .refused(code: "link_code_invalid")
        connectivity.apply(context(expiresIn: -1, ["standalone": true, "linkCode": "code-1"]))
        await settle()
        let session = newSession("s")
        sync.submit([SessionOp.start(session)], session: session)
        _ = await sync.flush(upTo: 1)
        XCTAssertEqual(sync.link, .waiting(count: 1))
        XCTAssertTrue(sync.needsPhone)
        XCTAssertEqual(server.redeemed, ["code-1"])

        server.redeemResult = .linked(credential: "own-token", uid: "uid-1", expiresAt: 5)
        connectivity.apply(context(expiresIn: -1, ["standalone": true, "linkCode": "code-2"]))
        await settle()
        await waitUntil("sent") { sync.link == .ready }
        XCTAssertEqual(server.sent.map(\.token), ["own-token"])
    }

    func testSigningOutOnThePhoneClearsTheQueue() async {
        server.sendResult = .later
        let sync = makeSync()
        sync.start()
        connectivity.apply(context())
        await settle()
        let session = newSession("s")
        sync.submit([SessionOp.start(session)], session: session)
        connectivity.apply(signOut)
        await settle()
        XCTAssertEqual(sync.link, .signedOut)
        XCTAssertNil(sync.session)
        XCTAssertEqual(SyncFileStorage(directory: folder).read(), .none)
    }

    func testASignOutHeardLateClearsTheQueueAtTheNextLaunch() async {
        server.sendResult = .later
        connectivity.apply(context())
        await settle()
        var sync: SessionSync? = makeSync()
        sync?.start()
        sync?.sceneChanged(isActive: true)
        let session = newSession("s")
        sync?.submit([SessionOp.start(session)], session: session)
        sync?.sceneChanged(isActive: false)
        sync = nil

        connectivity = makeConnectivity()
        let next = makeSync()
        next.start()
        next.sceneChanged(isActive: true)
        XCTAssertEqual(next.link, .waiting(count: 1))
        connectivity.apply(noToken(afterSignOutOf: "uid-1"))
        await settle()
        XCTAssertEqual(next.link, .signedOut)
        XCTAssertNil(next.session)
        XCTAssertEqual(SyncFileStorage(directory: folder).read(), .none)
    }

    func testSigningOutClearsTheQueueWhileTheNewScreensAreOff() async throws {
        let storage = SyncFileStorage(directory: folder)
        for signOut in [signOut, noToken(afterSignOutOf: "uid-1")] {
            // Left there by a launch with the new screens on.
            var left = SyncState()
            left.uid = "uid-1"
            left.writes = [QueuedWrite(op: .end(sessionId: "s", endTime: 1))]
            try storage.write(JSONEncoder().encode(left))
            connectivity.apply(context())
            await settle()
            let sync = makeSync()
            connectivity.apply(noToken)
            await settle()
            XCTAssertTrue(SessionSyncEngine.hasWaitingWrites(in: storage))

            connectivity.apply(signOut)
            await settle()
            XCTAssertEqual(storage.read(), .none)
            XCTAssertEqual(sync.link, .connecting, "it never started")
        }
    }

    func testAPhoneThatHasNoTokenToGiveCostsTheQueueNothing() async {
        server.sendResult = .later
        connectivity.apply(context())
        await settle()
        var sync: SessionSync? = makeSync()
        sync?.start()
        sync?.sceneChanged(isActive: true)
        let now = Int(nowMs)
        var session = DrinkingSession.newLive(id: "s", now: now, timezone: "Europe/Prague", schemaV2: true)
        sync?.submit([SessionOp.start(session)], session: session)
        for id in ["a", "b"] {
            let entry = SessionEntry(
                ts: now, key: "beer", count: 1, source: SessionEntry.watchSource,
                authorUid: "uid-1", targetUid: "uid-1", createdAt: now
            )
            session.addEntry(entry, id: id)
            sync?.submit([SessionOp.addEntry(sessionId: "s", entryId: id, entry: entry)], session: session)
        }
        connectivity.apply(noToken)
        await settle()
        XCTAssertEqual(sync?.link, .waiting(count: 3))
        XCTAssertEqual(sync?.session?.totalUnits, 2)

        // The next launch gets the same context once more.
        sync?.sceneChanged(isActive: false)
        sync = nil
        connectivity = makeConnectivity()
        let next = makeSync()
        next.start()
        next.sceneChanged(isActive: true)
        connectivity.apply(noToken)
        await settle()
        XCTAssertEqual(next.link, .waiting(count: 3))
        XCTAssertEqual(next.session?.totalUnits, 2)
        XCTAssertTrue(next.needsPhone)
        XCTAssertTrue(next.sessionsV2Schema)

        server.sent = []
        server.sendResult = .delivered
        connectivity.apply(context(token: "id-token-2"))
        await settle()
        await waitUntil("sent") { next.link == .ready }
        XCTAssertEqual(server.sent.compactMap(\.write.op?.type), ["start", "add_entry", "add_entry"])
        XCTAssertEqual(next.session?.id, "s")
        XCTAssertEqual(next.session?.totalUnits, 2)
    }

    func testASessionOfThePhonesThatCannotBeReadIsNotTakenForNone() async throws {
        let sync = makeSync()
        sync.start()
        connectivity.apply(context(["ongoingSession": """
        {"id":"p","start_time":1700000000000,"end_time":1700000000000,"blackout":false,"note":"",\
        "timezone":"Europe/Prague","type":"live","ongoing":true,"schema_version":2}
        """]))
        await settle()
        XCTAssertEqual(sync.session?.id, "p")
        XCTAssertEqual(try storedState().phoneSessionId, "p")

        connectivity.apply(context(["ongoingSession": "{\"id\":7}"]))
        await settle()
        XCTAssertEqual(try storedState().phoneSessionId, "p")

        connectivity.apply(context())
        await settle()
        XCTAssertNil(try storedState().phoneSessionId, "now it has none")
    }

    private func storedState() throws -> SyncState {
        guard case let .data(data) = SyncFileStorage(directory: folder).read() else {
            throw CocoaError(.fileReadNoSuchFile)
        }
        return try JSONDecoder().decode(SyncState.self, from: data)
    }

    // MARK: - A background refresh

    /// A watch with a drink waiting, and a code swap that gets no answer.
    private func syncWithASwapThatHangs() async -> SessionSync {
        server.holdsSwaps = true
        connectivity.apply(context(expiresIn: -1, ["standalone": true, "linkCode": "code-1"]))
        await waitUntil("swapping") { !server.redeemed.isEmpty }
        let sync = makeSync()
        sync.start()
        sync.sceneChanged(isActive: true)
        let session = newSession("s")
        sync.submit([SessionOp.start(session)], session: session)
        return sync
    }

    func testABackgroundRefreshHasOneDeadlineForEverything() async {
        let sync = await syncWithASwapThatHangs()
        let begin = Date()
        await sync.runInBackground(upTo: 0.3)
        XCTAssertGreaterThan(Date().timeIntervalSince(begin), 0.2)
        XCTAssertLessThan(Date().timeIntervalSince(begin), 3)
        XCTAssertEqual(sync.link, .waiting(count: 1))
        XCTAssertLessThan(SessionSync.backgroundSeconds, 15)
    }

    func testABackgroundRefreshEndsWhenTheSystemCancelsIt() async {
        let sync = await syncWithASwapThatHangs()
        let begin = Date()
        let refresh = Task { await sync.runInBackground(upTo: 30) }
        try? await Task.sleep(nanoseconds: 100_000_000)
        refresh.cancel()
        await refresh.value
        XCTAssertLessThan(Date().timeIntervalSince(begin), 5)
        XCTAssertEqual(sync.link, .waiting(count: 1))
    }

    func testABackgroundRefreshSendsWhatIsWaitingOnceTheWatchIsLinked() async {
        let sync = await syncWithASwapThatHangs()
        let refresh = Task { await sync.runInBackground(upTo: 10) }
        try? await Task.sleep(nanoseconds: 50_000_000)
        server.holdsSwaps = false
        await refresh.value
        XCTAssertEqual(sync.link, .ready)
        XCTAssertEqual(server.sent.map(\.token), ["own-token"])
    }

    func testThePhonesSessionIsShownAndItsDrinksCount() async {
        let sync = makeSync()
        sync.start()
        connectivity.apply(context(["ongoingSession": """
        {"id":"p","start_time":1700000000000,"end_time":1700000000000,"blackout":false,"note":"",\
        "timezone":"Europe/Prague","type":"live","ongoing":true,"schema_version":2,\
        "entries":{"a":{"ts":1700000001000,"key":"beer","count":2,"source":"phone",\
        "author_uid":"uid-1","target_uid":"uid-1","created_at":1700000001000}}}
        """]))
        await settle()
        XCTAssertEqual(sync.session?.totalUnits, 2)
    }

    func testStartTakesOverWhatTheOldScreensStillHadToSend() async {
        server.sendResult = .later
        connectivity.apply(context())
        await settle()
        let queue = Queue()
        queue.ops = [SessionOp.start(newSession("s")), SessionOp.end(sessionId: "s", endTime: 1_700_000_000_001)]
        let sync = makeSync(queue: queue)
        await settle()
        XCTAssertEqual(queue.ops.count, 2, "not touched while the old screens are on")
        sync.start()
        XCTAssertTrue(queue.ops.isEmpty)
        XCTAssertEqual(sync.link, .waiting(count: 2))
    }

    func testStartTakesOverAQueueWithoutAnOwnerOnceItCanBeRead() async {
        server.sendResult = .later
        let signIn = 1_750_000_000_000
        connectivity.apply(context())
        await settle()
        let queue = SessionOpStore(defaults: defaults)
        let before = SessionOp.end(sessionId: "s-1", endTime: signIn - 1, now: signIn - 1)
        let since = SessionOp.start(newSession("s-2"), now: signIn + 1)
        queue.save([SessionOp.start(newSession("s-1"), now: signIn - 2), before, since])
        let sync = makeSync(queue: queue)
        sync.start()
        await settle()
        XCTAssertEqual(sync.link, .ready, "this token can't be read")
        XCTAssertNotNil(defaults.data(forKey: SessionOpStore.unownedKey))

        connectivity.apply(context(token: phoneToken(signedInAt: signIn)))
        await settle()
        XCTAssertEqual(sync.link, .waiting(count: 2))
        XCTAssertTrue(queue.load().isEmpty)
        XCTAssertNil(defaults.data(forKey: SessionOpStore.unownedKey))
        guard case let .data(data) = SyncFileStorage(directory: folder).read(),
              let state = try? JSONDecoder().decode(SyncState.self, from: data) else {
            return XCTFail("nothing stored")
        }
        XCTAssertEqual(state.writes.map(\.id), [before.opId, since.opId])
        XCTAssertEqual(state.onlyIfThere, [before.opId])
    }

    func testStartTakesNothingOverThatIsAnotherAccounts() async {
        connectivity.apply(context())
        await settle()
        let queue = SessionOpStore(defaults: defaults)
        queue.save([SessionOp.start(newSession("s"))], owner: "uid-2")
        let sync = makeSync(queue: queue)
        sync.start()
        await settle()
        XCTAssertEqual(sync.link, .ready)
        XCTAssertNil(sync.session)
        XCTAssertTrue(server.sent.isEmpty)
        XCTAssertTrue(queue.load().isEmpty)
    }

    func testWithTheOldScreensOnNothingRuns() async {
        let sync = makeSync()
        connectivity.apply(context(["standalone": true, "linkCode": "code-1"]))
        await settle()
        sync.sceneChanged(isActive: true)
        await settle()
        XCTAssertEqual(sync.link, .connecting)
        XCTAssertTrue(server.sent.isEmpty)
        XCTAssertEqual(SyncFileStorage(directory: folder).read(), .none)
    }
}

private struct SilentHaptics: WatchHaptics {
    func play(_ type: WatchHapticType) {}
}

private struct NoWriter: SessionWriting {
    private var done: KirokuAPIResponse { KirokuAPIResponse(statusCode: 200, jsonCode: 200, body: Data()) }

    func start(_ session: DrinkingSession) async throws -> KirokuAPIResponse { done }
    func update(_ session: DrinkingSession) async throws -> KirokuAPIResponse { done }
    func save(_ session: DrinkingSession) async throws -> KirokuAPIResponse { done }
    func discard(sessionId: String) async throws -> KirokuAPIResponse { done }
    func apply(_ op: SessionOp) async throws -> KirokuAPIResponse { done }
}
