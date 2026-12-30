//
//  SendingTests.swift
//  Kiroku Watch AppTests
//
//  What becomes of a drink logged in the older screens: with a token that ran
//  out, without a network, across a relaunch, a discard and a change of
//  account. The view model, its queue, the store on disk and the Keychain are
//  the real ones; only the server is played.
//

import Combine
import WatchKit
import XCTest
@testable import Kiroku_Watch_App

/// The server as the watch sees it. It never touches a network.
private final class Wire: @unchecked Sendable {
    enum Kind: Equatable {
        case op(SessionOp)
        case whole(DrinkingSession)
        case discard(String)

        var name: String {
            switch self {
            case let .op(op): return op.type
            case .whole: return "whole"
            case .discard: return "discard"
            }
        }
    }

    enum Answer {
        case accept
        /// The server does its work, and the watch never hears of it.
        case answerLost
        case offline
        case expired
        case missingSession
        /// Like the server: a session is there from its `start` on.
        case missingUntilStarted
    }

    struct Request {
        let kind: Kind
        let token: String
        /// Nil while there is no answer yet.
        var isAccepted: Bool?
    }

    private struct State {
        var requests: [Request] = []
        var started: Set<String> = []
        var answer = Answer.accept
        var held: Set<String> = []
        var expiredTokens: Set<String> = []
    }

    private let lock = NSLock()
    private var state = State()

    private func with<T>(_ body: (inout State) -> T) -> T {
        lock.lock()
        defer { lock.unlock() }
        return body(&state)
    }

    /// The answer every request gets from now on.
    var answer: Answer {
        get { with { $0.answer } }
        set { with { $0.answer = newValue } }
    }

    /// The kinds of request, or the tokens, that get no answer for now.
    var held: Set<String> {
        get { with { $0.held } }
        set { with { $0.held = newValue } }
    }

    /// Tokens the server turns down whatever ``answer`` is.
    var expiredTokens: Set<String> {
        get { with { $0.expiredTokens } }
        set { with { $0.expiredTokens = newValue } }
    }

    /// Everything that left the watch, in order.
    var sent: [Request] { with { $0.requests } }
    var sentNames: [String] { sent.map(\.kind.name) }

    /// How often this op has been sent.
    func tries(of opId: String?) -> Int {
        sent.filter { request in
            guard case let .op(op) = request.kind else { return false }
            return op.opId == opId
        }.count
    }

    /// What the server took, in order.
    var accepted: [Request] { sent.filter { $0.isAccepted == true } }
    var acceptedNames: [String] { accepted.map(\.kind.name) }
    var acceptedIds: [String] {
        accepted.compactMap { request in
            guard case let .op(op) = request.kind else { return nil }
            return op.opId
        }
    }

    func exchange(_ kind: Kind, token: String?) async throws -> KirokuAPIResponse {
        guard let token else {
            throw KirokuAPIError.missingToken
        }
        let index = with { state in
            state.requests.append(Request(kind: kind, token: token))
            return state.requests.count - 1
        }
        while !held.isDisjoint(with: [kind.name, token]) {
            try? await Task.sleep(nanoseconds: 2_000_000)
        }
        let answer = with { state in
            var answer = state.expiredTokens.contains(token) ? .expired : state.answer
            if answer == .missingUntilStarted, case let .op(op) = kind {
                if op.type == "start" { state.started.insert(op.sessionId) }
                answer = state.started.contains(op.sessionId) ? .accept : .missingSession
            }
            state.requests[index].isAccepted = answer == .accept
            return answer
        }
        switch answer {
        case .accept, .missingUntilStarted: return KirokuAPIResponse(statusCode: 200, jsonCode: 200, body: Data())
        case .answerLost: throw KirokuAPIError.network(message: "timed out")
        case .offline: throw KirokuAPIError.network(message: "offline", isUnsent: true)
        case .expired: throw KirokuAPIError.tokenExpired
        case .missingSession: throw KirokuAPIError.server(statusCode: 422, jsonCode: 422, message: "No such session")
        }
    }
}

/// `KirokuAPI` over ``Wire``: it asks for the token when a request goes out.
private struct WireWriter: SessionWriting {
    let wire: Wire
    let token: @Sendable () -> String?

    func start(_ session: DrinkingSession) async throws -> KirokuAPIResponse {
        try await wire.exchange(.whole(session), token: token())
    }

    func update(_ session: DrinkingSession) async throws -> KirokuAPIResponse {
        try await wire.exchange(.whole(session), token: token())
    }

    func save(_ session: DrinkingSession) async throws -> KirokuAPIResponse {
        try await wire.exchange(.whole(session), token: token())
    }

    func discard(sessionId: String) async throws -> KirokuAPIResponse {
        try await wire.exchange(.discard(sessionId), token: token())
    }

    func apply(_ op: SessionOp) async throws -> KirokuAPIResponse {
        try await wire.exchange(.op(op), token: token())
    }
}

private final class FeltHaptics: WatchHaptics {
    private(set) var felt: [WatchHapticType] = []

    func play(_ type: WatchHapticType) { felt.append(type) }
}

/// One run of the watch app: the view model, subscribed to the phone the way
/// `InitialView` subscribes it. Letting go of it is the app being closed.
@MainActor
private final class AppRun {
    let viewModel: SessionViewModel
    let haptics = FeltHaptics()
    private var subscriptions: Set<AnyCancellable> = []

    init(
        connectivity: SessionConnectivity,
        store: SessionOpStore,
        wire: Wire,
        finished: FinishedSessions,
        retryMillis: Int,
        missingSessionGrace: TimeInterval,
        isInUse: CurrentValueSubject<Bool, Never>
    ) {
        let viewModel = SessionViewModel(
            connectivity: connectivity,
            makeController: finished.makeController,
            outbox: SessionOpOutbox(baseRetryMillis: retryMillis, maxRetryMillis: retryMillis),
            opStore: store,
            haptics: haptics,
            missingSessionGrace: missingSessionGrace,
            isInUse: isInUse,
            makeWriter: { _, token in WireWriter(wire: wire, token: token) }
        )
        self.viewModel = viewModel
        connectivity.$ongoingSession
            .sink { [weak viewModel] session in
                MainActor.assumeIsolated { viewModel?.reflect(session) }
            }
            .store(in: &subscriptions)
        connectivity.$credential
            .sink { [weak viewModel] _ in
                MainActor.assumeIsolated { viewModel?.refreshConnectivity() }
            }
            .store(in: &subscriptions)
    }
}

/// A token like the phone's: it says when its account signed in there.
func phoneToken(signedInAt millis: Int) -> String {
    let claims = #"{"name":"Jöst ÿ??>>>","auth_time":\#(millis / 1000),"exp":\#(millis / 1000 + 3600)}"#
    let payload = Data(claims.utf8).base64EncodedString()
        .replacingOccurrences(of: "+", with: "-")
        .replacingOccurrences(of: "/", with: "_")
        .replacingOccurrences(of: "=", with: "")
    return "e30.\(payload).c2lnbmF0dXJl"
}

/// Defaults that can't be read, like before the watch's first unlock.
private final class LockableDefaults: UserDefaults, @unchecked Sendable {
    var isLocked = false

    override func string(forKey defaultName: String) -> String? {
        isLocked ? nil : super.string(forKey: defaultName)
    }

    override func data(forKey defaultName: String) -> Data? {
        isLocked ? nil : super.data(forKey: defaultName)
    }
}

@MainActor
final class SendingTests: XCTestCase {
    private static let suite = "SendingTests"
    /// Long enough that no retry fires within a test.
    private nonisolated static let noRetry = 600_000

    private var defaults: UserDefaults!
    private var store: SessionOpStore!
    private var wire: Wire!
    private var connectivity: SessionConnectivity!

    override func setUp() async throws {
        CredentialStore.clear()
        defaults = try XCTUnwrap(UserDefaults(suiteName: Self.suite))
        defaults.removePersistentDomain(forName: Self.suite)
        store = SessionOpStore(defaults: defaults)
        wire = Wire()
        connectivity = makeConnectivity()
    }

    override func tearDown() async throws {
        wire.held = []
        CredentialStore.clear()
        defaults.removePersistentDomain(forName: Self.suite)
    }

    // MARK: The phone

    private func makeConnectivity() -> SessionConnectivity {
        SessionConnectivity(service: APIWatchTransport(), defaults: defaults, isConnected: false, forward: { _ in })
    }

    private func context(
        uid: String = "uid-a",
        token: String = "token-a",
        isFresh: Bool = true,
        session: String? = nil,
        isSchemaV2: Bool = true
    ) -> [String: Any] {
        let now = Date().timeIntervalSince1970 * 1000
        var context: [String: Any] = [
            "v": 1, "signedIn": true, "idToken": token, "uid": uid, "apiEnv": "dev",
            "expiresAt": now + (isFresh ? 3_600_000 : -86_400_000), "sessionsV2Schema": isSchemaV2,
        ]
        context["ongoingSession"] = session
        return context
    }

    private func phonePushes(_ context: [String: Any]) async {
        connectivity.apply(context)
        await drainMain()
    }

    private func phoneSignsOut() async {
        await phonePushes(["v": 1, "signedIn": false, "signedOut": true])
    }

    /// Not a sign-out: the phone only has no token to give.
    private let noToken: [String: Any] = ["v": 1, "signedIn": false]

    /// The same, after a person had signed out of `uid` earlier.
    private func noToken(afterSignOutOf uid: String) -> [String: Any] {
        noToken.merging(["signedOutUid": uid]) { $1 }
    }

    /// A live schema 2 session as the phone sends it.
    private func session(_ id: String, name: String = "Friday evening") -> String {
        """
        {"id":"\(id)","start_time":1700000000000,"end_time":1700000000000,"blackout":false,"note":"",\
        "timezone":"Europe/Prague","type":"live","ongoing":true,"schema_version":2,"name":"\(name)"}
        """
    }

    // MARK: The watch

    private func launch(
        retryMillis: Int = noRetry,
        missingSessionGrace: TimeInterval = 60,
        isInUse: CurrentValueSubject<Bool, Never> = .init(true)
    ) -> AppRun {
        AppRun(
            connectivity: connectivity,
            store: store,
            wire: wire,
            finished: FinishedSessions(defaults: defaults),
            retryMillis: retryMillis,
            missingSessionGrace: missingSessionGrace,
            isInUse: isInUse
        )
    }

    /// Close the app, and check that nothing of that run is left to send anything.
    private func close(_ run: inout AppRun?) async {
        let isGone = { [weak viewModel = run?.viewModel] in viewModel == nil }
        run = nil
        await eventually("the closed app is gone", isGone)
    }

    /// Launch before the first unlock, with an `end` of `uid`'s on the disk, and
    /// unlock. By then the Keychain has the credential of "uid-a".
    private func launchLocked(withQueueOf uid: String) throws -> (run: AppRun, queued: SessionOp) {
        let queued = SessionOp.end(sessionId: "earlier", endTime: 1)
        store.save([queued], owner: uid)
        let locked = try XCTUnwrap(LockableDefaults(suiteName: Self.suite))
        locked.isLocked = true
        connectivity = SessionConnectivity(service: APIWatchTransport(), defaults: locked, isConnected: false)
        store = SessionOpStore(defaults: locked)
        let run = launch()
        XCTAssertEqual(run.viewModel.pendingOpCount, 0)
        locked.isLocked = false
        let expiresAt = Date().timeIntervalSince1970 * 1000 + 3_600_000
        CredentialStore.save(
            StoredCredential(idToken: "token-a", uid: "uid-a", expiresAt: expiresAt, apiEnv: "dev")
        )
        return (run, queued)
    }

    /// A night of a start, two drinks and an end, logged on the watch from `time` on.
    private func night(_ id: String, at time: Int) -> [SessionOp] {
        let session = DrinkingSession.newLive(id: id, now: time, schemaV2: true)
        return [SessionOp.start(session, now: time)] + drinks(in: id, at: time + 1_000)
            + [SessionOp.end(sessionId: id, endTime: time + 9_000, now: time + 9_000)]
    }

    private func drinks(in id: String, at time: Int) -> [SessionOp] {
        [time, time + 1_000].map { time in
            let entry = SessionEntry(
                ts: time, key: "beer", count: 1, source: SessionEntry.watchSource,
                authorUid: "", targetUid: "", createdAt: time
            )
            return SessionOp.addEntry(sessionId: id, entryId: PushID.generate(), entry: entry, now: time)
        }
    }

    /// Whether there are still ops without an account.
    private var hasUnowned: Bool { defaults.data(forKey: SessionOpStore.unownedKey) != nil }

    private var onDisk: [String] { store.load().map(\.type) }
    private var idsOnDisk: [String] { store.load().map(\.opId) }

    // MARK: Time

    private func drainMain() async {
        for _ in 0..<2 {
            await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
                DispatchQueue.main.async { done.resume() }
            }
        }
    }

    private func pause(_ millis: UInt64 = 100) async {
        try? await Task.sleep(nanoseconds: millis * 1_000_000)
    }

    private func eventually(
        _ what: String,
        file: StaticString = #filePath,
        line: UInt = #line,
        _ condition: () -> Bool
    ) async {
        for _ in 0..<1_000 where !condition() {
            await pause(5)
        }
        XCTAssertTrue(condition(), "never happened: \(what)", file: file, line: line)
    }

    // MARK: - A token that ran out

    func testEveryTapCountsAfterTheTokenRanOut() async {
        await phonePushes(context(isFresh: false, session: session("s")))
        let run = launch()
        for count in 1...3 {
            run.viewModel.addUnit()
            XCTAssertEqual(run.viewModel.unitCount, count)
            XCTAssertEqual(onDisk.count, count)
        }
        XCTAssertEqual(run.haptics.felt, [.click, .click, .click])
        XCTAssertTrue(run.viewModel.needsReconnect)
        XCTAssertNotNil(CredentialStore.load(), "time alone drops no credential")
        XCTAssertTrue(wire.sent.isEmpty)

        // The phone's next token sends them, without a tap or a timer.
        let kept = idsOnDisk
        await phonePushes(context(token: "token-a2", session: session("s")))
        await eventually("delivered") { run.viewModel.pendingOpCount == 0 }
        XCTAssertEqual(wire.acceptedIds, kept)
        XCTAssertEqual(Set(wire.sent.map(\.token)), ["token-a2"])
    }

    func testARefusedTokenIsDroppedAndTheAccountIsNot() async {
        await phonePushes(context(session: session("s")))
        wire.answer = .expired
        let run = launch(retryMillis: 10)
        run.viewModel.addUnit()
        await eventually("dropped") { CredentialStore.load() == nil }
        await eventually("on the screen") { run.viewModel.needsReconnect }
        run.viewModel.addUnit()
        run.viewModel.addUnit()
        XCTAssertEqual(run.viewModel.unitCount, 3)
        XCTAssertEqual(onDisk.count, 3)
        await pause()
        XCTAssertEqual(wire.sent.count, 1, "it waits for a token instead of trying without one")

        wire.answer = .accept
        await phonePushes(context(token: "token-a2", session: session("s")))
        await eventually("delivered") { run.viewModel.pendingOpCount == 0 }
        XCTAssertEqual(wire.acceptedNames, ["add_entry", "add_entry", "add_entry"])
    }

    func testTheReconnectScreenFollowsThePhoneAtOnce() async {
        let run = launch()
        XCTAssertTrue(run.viewModel.needsReconnect)
        await phonePushes(context())
        XCTAssertFalse(run.viewModel.needsReconnect)
        await phoneSignsOut()
        XCTAssertTrue(run.viewModel.needsReconnect)
    }

    func testTheAccountIsKnownAfterARelaunchWithoutAToken() async {
        await phonePushes(context(session: session("s")))
        connectivity.markCredentialRejected()
        await drainMain()
        XCTAssertNil(CredentialStore.load())
        connectivity = makeConnectivity()
        XCTAssertEqual(connectivity.accountUid, "uid-a")
    }

    func testASessionCanBeStartedAndEndedWithATokenThatRanOut() async {
        await phonePushes(context(isFresh: false))
        var run: AppRun? = launch()
        run?.viewModel.startSession()
        run?.viewModel.addUnit()
        XCTAssertEqual(run?.viewModel.isActive, true)
        XCTAssertEqual(run?.viewModel.unitCount, 1)
        run?.viewModel.saveSession()
        XCTAssertEqual(run?.viewModel.isActive, false)
        XCTAssertEqual(run?.haptics.felt, [.start, .click, .success])
        XCTAssertEqual(onDisk, ["start", "add_entry", "end"])

        await close(&run)
        run = launch()
        await phonePushes(context(token: "token-a2"))
        await eventually("delivered") { run?.viewModel.pendingOpCount == 0 }
        XCTAssertEqual(wire.acceptedNames, ["start", "add_entry", "end"])
    }

    func testALegacySessionStillNeedsATokenToStart() async {
        await phonePushes(context(isFresh: false, isSchemaV2: false))
        let run = launch()
        run.viewModel.startSession()
        XCTAssertFalse(run.viewModel.isActive)
        XCTAssertEqual(run.haptics.felt, [.failure])
    }

    func testALateAnswerAboutAnOldTokenKeepsTheNewOne() async {
        await phonePushes(context(session: session("s")))
        wire.held = ["add_entry"]
        let run = launch(retryMillis: 10)
        run.viewModel.addUnit()
        await eventually("on its way") { self.wire.sent.count == 1 }
        await phonePushes(context(token: "token-a2", session: session("s")))
        wire.answer = .expired
        wire.held = []
        await eventually("answered") { self.wire.sent.first?.isAccepted != nil }
        wire.answer = .accept
        run.viewModel.addUnit()
        await eventually("delivered") { run.viewModel.pendingOpCount == 0 }
        XCTAssertEqual(run.viewModel.unitCount, 2)
        XCTAssertEqual(CredentialStore.load()?.idToken, "token-a2")
        XCTAssertFalse(run.viewModel.needsReconnect)
    }

    func testALateAnswerAboutAnOldTokenKeepsTheNewOneThatIsInUseToo() async {
        await phonePushes(context(isSchemaV2: false))
        wire.held = ["token-a"]
        wire.expiredTokens = ["token-a"]
        let run = launch()
        run.viewModel.startSession()
        await eventually("on its way") { self.wire.sent.count == 1 }
        await phonePushes(context(token: "token-a2", isSchemaV2: false))
        run.viewModel.addUnit()
        await eventually("the next one is delivered") { self.wire.accepted.map(\.token) == ["token-a2"] }
        wire.held = []
        await eventually("the first one is answered") { self.wire.sent.first?.isAccepted == false }
        await pause()
        XCTAssertEqual(CredentialStore.load()?.idToken, "token-a2")
        XCTAssertFalse(run.viewModel.needsReconnect)
    }

    func testARequestIsSignedWithTheTokenItWasMadeFor() async {
        await phonePushes(context(session: session("s")))
        let run = launch()
        run.viewModel.addUnit()
        // Before the request has left.
        CredentialStore.clear()
        await eventually("delivered") { run.viewModel.pendingOpCount == 0 }
        XCTAssertEqual(wire.accepted.map(\.token), ["token-a"])
    }

    // MARK: - A phone without a token

    func testAPhoneThatHasNoTokenToGiveCostsOnlyTheToken() async {
        await phonePushes(context())
        wire.answer = .offline
        var run: AppRun? = launch()
        run?.viewModel.startSession()
        run?.viewModel.addUnit()
        run?.viewModel.addUnit()
        let kept = idsOnDisk
        XCTAssertEqual(onDisk, ["start", "add_entry", "add_entry"])

        await phonePushes(noToken)
        XCTAssertNil(CredentialStore.load())
        XCTAssertEqual(run?.viewModel.isActive, true)
        XCTAssertEqual(run?.viewModel.unitCount, 2)
        XCTAssertEqual(idsOnDisk, kept)
        XCTAssertEqual(store.owner(), "uid-a")

        // The next launch gets the same context once more.
        await close(&run)
        connectivity = makeConnectivity()
        run = launch()
        await phonePushes(noToken)
        XCTAssertEqual(idsOnDisk, kept)
        XCTAssertEqual(connectivity.accountUid, "uid-a")
        XCTAssertTrue(connectivity.sessionsV2Schema)

        wire.answer = .accept
        await phonePushes(context(token: "token-a2"))
        await eventually("delivered") { run?.viewModel.pendingOpCount == 0 }
        XCTAssertEqual(wire.acceptedIds, kept)
    }

    func testASessionStaysOnTheScreenWhileThePhoneHasNoToken() async {
        await phonePushes(context())
        wire.answer = .offline
        let run = launch()
        run.viewModel.startSession()
        run.viewModel.addUnit()
        await phonePushes(noToken)
        run.viewModel.addUnit()
        wire.answer = .accept
        await phonePushes(context(token: "token-a2"))
        await eventually("delivered") { run.viewModel.pendingOpCount == 0 }
        XCTAssertTrue(run.viewModel.isActive)
        XCTAssertEqual(run.viewModel.unitCount, 2)
        XCTAssertEqual(wire.acceptedNames, ["start", "add_entry", "add_entry"])
    }

    // MARK: - A launch before the first unlock

    func testAnAccountThatCannotBeReadIsNotForgotten() async throws {
        await phonePushes(context())
        CredentialStore.clear()
        let locked = try XCTUnwrap(LockableDefaults(suiteName: Self.suite))
        locked.isLocked = true
        let early = SessionConnectivity(service: APIWatchTransport(), defaults: locked, isConnected: false, forward: { _ in })
        XCTAssertNil(early.accountUid)
        XCTAssertEqual(makeConnectivity().accountUid, "uid-a")
    }

    func testTapsCountOnceTheCredentialCanBeRead() async {
        let run = launch()
        run.viewModel.reflect(DrinkingSession.newLive(id: "s", schemaV2: true))
        let expiresAt = Date().timeIntervalSince1970 * 1000 + 3_600_000
        CredentialStore.save(
            StoredCredential(idToken: "token-a", uid: "uid-a", expiresAt: expiresAt, apiEnv: "dev")
        )
        run.viewModel.addUnit()
        run.viewModel.addUnit()
        XCTAssertEqual(run.viewModel.unitCount, 2)
        XCTAssertEqual(store.owner(), "uid-a")
        await eventually("delivered") { run.viewModel.pendingOpCount == 0 }
    }

    func testAQueueThatCouldNotBeReadAtLaunchGoesOutBeforeTheNextDrink() async throws {
        await phonePushes(context(session: session("s")))
        wire.answer = .offline
        var run: AppRun? = launch()
        run?.viewModel.addUnit()
        run?.viewModel.addUnit()
        let kept = idsOnDisk
        await eventually("tried and failed") { self.wire.sent.first?.isAccepted == false }
        await close(&run)

        let credential = try XCTUnwrap(CredentialStore.loadPhone())
        CredentialStore.clear()
        let locked = try XCTUnwrap(LockableDefaults(suiteName: Self.suite))
        locked.isLocked = true
        connectivity = SessionConnectivity(service: APIWatchTransport(), defaults: locked, isConnected: false, forward: { _ in })
        store = SessionOpStore(defaults: locked)
        let next = launch()
        XCTAssertEqual(next.viewModel.pendingOpCount, 0)
        next.viewModel.reflect(DrinkingSession.newLive(id: "s", schemaV2: true))

        locked.isLocked = false
        CredentialStore.save(credential)
        next.viewModel.addUnit()
        XCTAssertEqual(idsOnDisk.count, 3)
        XCTAssertEqual(Array(idsOnDisk.prefix(2)), kept)
        let all = idsOnDisk
        wire.answer = .accept
        next.viewModel.resumeOutbox()
        await eventually("delivered") { next.viewModel.pendingOpCount == 0 }
        XCTAssertEqual(wire.acceptedIds, all)
    }

    func testAQueueThatCouldNotBeReadAtLaunchGoesOutWhenTheAppBecomesActive() async throws {
        let (run, queued) = try launchLocked(withQueueOf: "uid-a")
        NotificationCenter.default.post(name: WKApplication.didBecomeActiveNotification, object: nil)
        await eventually("delivered") { self.wire.acceptedIds == [queued.opId] }
        await eventually("gone") { self.onDisk.isEmpty }
        XCTAssertEqual(run.viewModel.pendingOpCount, 0)
    }

    func testAnUnreadQueueOfAnotherAccountIsNotSent() async throws {
        let (run, queued) = try launchLocked(withQueueOf: "uid-b")
        run.viewModel.resumeOutbox()
        await pause()
        XCTAssertTrue(wire.sent.isEmpty)
        XCTAssertEqual(idsOnDisk, [queued.opId], "nothing was logged that could take its place")

        run.viewModel.reflect(DrinkingSession.newLive(id: "s", schemaV2: true))
        run.viewModel.addUnit()
        await eventually("delivered") { run.viewModel.pendingOpCount == 0 }
        XCTAssertEqual(wire.sentNames, ["add_entry"])
    }

    func testSavingPutsTheEndBehindAnUnreadQueue() async throws {
        let (run, queued) = try launchLocked(withQueueOf: "uid-a")
        run.viewModel.reflect(DrinkingSession.newLive(id: "s", schemaV2: true))
        run.viewModel.saveSession()
        XCTAssertFalse(run.viewModel.isActive)
        XCTAssertEqual(store.load().map(\.sessionId), ["earlier", "s"])
        XCTAssertEqual(idsOnDisk.first, queued.opId)
    }

    func testDiscardingKeepsAnUnreadQueue() async throws {
        let (run, queued) = try launchLocked(withQueueOf: "uid-a")
        run.viewModel.reflect(DrinkingSession.newLive(id: "s", schemaV2: true))
        run.viewModel.discardSession()
        await eventually("gone") { !run.viewModel.isActive }
        await eventually("delivered") { self.wire.acceptedIds == [queued.opId] }
        XCTAssertEqual(wire.acceptedNames, ["discard", "end"])
    }

    // MARK: - A session the server doesn't have

    func testADrinkForASessionThatIsStillOnItsWayIsTriedAgain() async {
        await phonePushes(context(session: session("s")))
        wire.answer = .missingSession
        let run = launch(retryMillis: 10)
        run.viewModel.addUnit()
        run.viewModel.addUnit()
        let kept = idsOnDisk
        await eventually("tried a few times") { self.wire.sent.count >= 3 }
        XCTAssertEqual(idsOnDisk, kept)
        wire.answer = .accept
        await eventually("delivered") { run.viewModel.pendingOpCount == 0 }
        XCTAssertEqual(wire.acceptedIds, kept)
    }

    func testDrinksForASessionThatNeverComesMakeWay() async {
        await phonePushes(context(session: session("s")))
        wire.answer = .missingSession
        let run = launch(retryMillis: 10, missingSessionGrace: 0.2)
        run.viewModel.addUnit()
        run.viewModel.addUnit()
        await eventually("dropped") { run.viewModel.pendingOpCount == 0 }
        XCTAssertGreaterThan(wire.sent.count, 3)
        XCTAssertEqual(onDisk, [])
    }

    func testEveryMissingSessionGetsTheWholeTime() async {
        await phonePushes(context())
        let ends = ["s-1", "s-2"].map { SessionOp.end(sessionId: $0, endTime: 1) }
        store.save(ends, owner: "uid-a")
        wire.answer = .missingSession
        let run = launch(retryMillis: 10, missingSessionGrace: 0.5)
        await eventually("both dropped") { run.viewModel.pendingOpCount == 0 }
        for end in ends {
            XCTAssertGreaterThan(wire.tries(of: end.opId), 1, end.sessionId)
        }
    }

    func testASuccessStartsTheTimeForAMissingSessionAnew() async {
        await phonePushes(context(session: session("s")))
        wire.answer = .missingSession
        let run = launch(retryMillis: 10, missingSessionGrace: 0.5)
        run.viewModel.addUnit()
        await eventually("refused") { self.wire.sent.first?.isAccepted == false }
        wire.answer = .accept
        await eventually("delivered") { self.wire.accepted.count == 1 }
        await pause(600)

        wire.answer = .missingSession
        run.viewModel.addUnit()
        let later = idsOnDisk.last
        await eventually("tried again") { self.wire.tries(of: later) > 1 }
        wire.answer = .accept
        await eventually("delivered too") { self.wire.acceptedIds.last == later }
    }

    // MARK: - The rebuilt screens go on and off

    func testASessionSavedWhileTheRebuiltScreensGoOnIsRememberedAsOver() async throws {
        await phonePushes(context(isSchemaV2: false))
        let isInUse = CurrentValueSubject<Bool, Never>(true)
        let run = launch(isInUse: isInUse)
        run.viewModel.startSession()
        await eventually("started") { self.wire.acceptedNames == ["whole"] }
        guard case let .whole(session)? = wire.sent.first?.kind else {
            return XCTFail("no session")
        }
        wire.held = ["whole"]
        run.viewModel.saveSession()
        await eventually("on its way") { self.wire.sent.count == 2 }
        isInUse.send(false)
        XCTAssertFalse(run.viewModel.isActive)
        XCTAssertFalse(run.viewModel.isBusy)
        wire.held = []
        await eventually("remembered") { FinishedSessions(defaults: self.defaults).ids == [session.id] }
    }

    func testTheOlderScreensKnowWhatTheRebuiltOnesFinished() async {
        await phonePushes(context(session: session("s")))
        let isInUse = CurrentValueSubject<Bool, Never>(true)
        let run = launch(isInUse: isInUse)
        XCTAssertTrue(run.viewModel.isActive)
        isInUse.send(false)
        XCTAssertFalse(run.viewModel.isActive)
        FinishedSessions(defaults: defaults).add("s")
        isInUse.send(true)
        XCTAssertFalse(run.viewModel.isActive)

        await phonePushes(context(session: session("next")))
        XCTAssertTrue(run.viewModel.isActive)
    }

    // MARK: - A start that may have arrived

    /// The rebuilt screens have to know, if they take the queue over.
    func testAStartWithoutAnAnswerIsNotedUntilItHasOne() async throws {
        await phonePushes(context())
        wire.answer = .answerLost
        let run = launch(retryMillis: 10)
        run.viewModel.startSession()
        run.viewModel.addUnit()
        let start = try XCTUnwrap(idsOnDisk.first)
        await eventually("tried") { self.wire.tries(of: start) > 1 }
        XCTAssertEqual(Array(store.startTries().keys), [start])
        let first = store.startTries()[start]?.first
        await eventually("noted the last one too") {
            self.store.startTries()[start].map { $0.first == first && $0.last > $0.first } ?? false
        }

        // Later tries that never leave the watch, or are turned away, say
        // nothing about that one.
        wire.answer = .offline
        let tries = wire.tries(of: start)
        await eventually("tried again") { self.wire.tries(of: start) > tries + 2 }
        XCTAssertEqual(Array(store.startTries().keys), [start])

        wire.answer = .accept
        await eventually("delivered") { run.viewModel.pendingOpCount == 0 }
        XCTAssertEqual(store.startTries(), [:])

        wire.answer = .answerLost
        run.viewModel.addUnit()
        await eventually("tried too") { self.wire.tries(of: self.idsOnDisk.first) > 1 }
        XCTAssertEqual(store.startTries(), [:], "only a start closes another session")
    }

    func testAStartThatNeverGotThroughIsNotNoted() async {
        await phonePushes(context())
        wire.answer = .offline
        let run = launch(retryMillis: 10)
        run.viewModel.startSession()
        let start = idsOnDisk.first
        await eventually("tried") { self.wire.tries(of: start) > 1 }
        await eventually("no try is open") { self.store.startTries().isEmpty }

        wire.answer = .expired
        await eventually("turned away") { CredentialStore.load() == nil }
        await drainMain()
        XCTAssertEqual(store.startTries(), [:])
        XCTAssertEqual(idsOnDisk.first, start)
    }

    func testAnAppClosedBeforeTheAnswerLeavesTheNote() async {
        await phonePushes(context())
        wire.held = ["start"]
        var run: AppRun? = launch()
        run?.viewModel.startSession()
        await eventually("on its way") { self.wire.sentNames == ["start"] }
        await close(&run)
        XCTAssertEqual(Array(store.startTries().keys), idsOnDisk)
        wire.held = []
        await drainMain()
        XCTAssertEqual(store.startTries().count, 1)
    }

    // MARK: - When the queue is tried again

    func testBecomingActiveSendsTheQueue() async {
        await phonePushes(context(session: session("s")))
        wire.answer = .offline
        let run = launch()
        run.viewModel.addUnit()
        await eventually("tried") { self.wire.sent.first?.isAccepted == false }
        await pause()
        wire.answer = .accept
        NotificationCenter.default.post(name: WKApplication.didBecomeActiveNotification, object: nil)
        await eventually("delivered") { run.viewModel.pendingOpCount == 0 }
    }

    func testARefusalTheWatchsOwnCredentialSurvivesIsNotRetriedAtOnce() async {
        CredentialStore.saveOwn(OwnCredential(
            token: "own-token", uid: "uid-a", apiEnv: "dev", expiresAt: 5, linkedWith: "0123456789abcdef", linkedAt: 6
        ))
        connectivity = makeConnectivity()
        await phonePushes(context(session: session("s")))
        wire.answer = .expired
        let run = launch()
        run.viewModel.addUnit()
        await eventually("refused") { self.wire.sent.first?.isAccepted == false }
        await pause(300)
        XCTAssertEqual(wire.sent.map(\.token), ["own-token"])
        XCTAssertNotNil(CredentialStore.loadOwn(), "the server didn't say it's over")
        XCTAssertEqual(run.viewModel.pendingOpCount, 1)
    }

    // MARK: - The queue on disk

    func testADeliveredOpIsGoneFromTheDisk() async {
        await phonePushes(context(session: session("s")))
        var run: AppRun? = launch()
        run?.viewModel.addUnit()
        run?.viewModel.addUnit()
        await eventually("delivered") { run?.viewModel.pendingOpCount == 0 }
        XCTAssertEqual(onDisk, [])

        await close(&run)
        run = launch()
        await pause()
        XCTAssertEqual(wire.sent.count, 2, "a relaunch has nothing to send")
    }

    func testAnAnswerThatComesAfterTheScreensClosedLeavesTheDiskAlone() async {
        await phonePushes(context(session: session("s")))
        wire.held = ["add_entry"]
        var run: AppRun? = launch()
        run?.viewModel.addUnit()
        await eventually("on its way") { self.wire.sent.count == 1 }
        await close(&run)
        let newer = SessionOp.end(sessionId: "s", endTime: 1)
        store.save([newer], owner: "uid-a")
        wire.held = []
        await eventually("answered") { self.wire.accepted.count == 1 }
        await pause()
        XCTAssertEqual(idsOnDisk, [newer.opId])
    }

    func testAStoredQueueOfAnotherAccountIsNotLoaded() async {
        await phonePushes(context())
        store.save([SessionOp.end(sessionId: "s", endTime: 1)], owner: "uid-b")
        let run = launch()
        await pause()
        XCTAssertEqual(run.viewModel.pendingOpCount, 0)
        XCTAssertTrue(wire.sent.isEmpty)
        XCTAssertEqual(onDisk, [])
        XCTAssertNil(store.owner())
    }

    // MARK: - A queue without an account

    private static let signIn = 1_750_000_000_000
    private static let hour = 3_600_000

    func testANightLoggedSinceTheSignInArrivesComplete() async {
        let ops = night("s", at: Self.signIn + Self.hour)
        store.save(ops)
        // The phone's token ran out while the watch was away.
        await phonePushes(context(token: phoneToken(signedInAt: Self.signIn), isFresh: false))
        XCTAssertEqual(onDisk, [])
        let run = launch()
        XCTAssertEqual(idsOnDisk, ops.map(\.opId))
        XCTAssertEqual(store.owner(), "uid-a")
        XCTAssertEqual(store.onlyIfThere(), [])
        XCTAssertFalse(hasUnowned)
        await pause()
        XCTAssertTrue(wire.sent.isEmpty)

        await phonePushes(context(token: phoneToken(signedInAt: Self.signIn)))
        await eventually("delivered") { run.viewModel.pendingOpCount == 0 }
        XCTAssertEqual(wire.acceptedIds, ops.map(\.opId))
    }

    func testANightLoggedBeforeTheSignInMakesNoSession() async {
        let ops = night("s", at: Self.signIn - Self.hour)
        store.save(ops)
        await phonePushes(context(token: phoneToken(signedInAt: Self.signIn)))
        wire.answer = .missingSession
        let run = launch(retryMillis: 10, missingSessionGrace: 0.2)
        XCTAssertEqual(store.onlyIfThere(), Set(ops.dropFirst().map(\.opId)))
        await eventually("dropped") { run.viewModel.pendingOpCount == 0 }
        XCTAssertFalse(wire.sentNames.contains("start"))
        XCTAssertTrue(wire.accepted.isEmpty)
        XCTAssertEqual(onDisk, [])
        XCTAssertFalse(hasUnowned)
    }

    func testDrinksFromBeforeTheSignInStillReachASessionThatIsThere() async {
        let ops = night("s", at: Self.signIn - Self.hour)
        store.save(ops)
        await phonePushes(context(token: phoneToken(signedInAt: Self.signIn)))
        let run = launch()
        await eventually("delivered") { run.viewModel.pendingOpCount == 0 }
        XCTAssertEqual(wire.acceptedNames, ["add_entry", "add_entry", "end"])
    }

    // MARK: Signing in again before the watch app is opened

    /// The phone's token on the watch, as an earlier launch left it.
    private func keepToken(signedInAt millis: Int, uid: String = "uid-a") {
        CredentialStore.save(
            StoredCredential(idToken: phoneToken(signedInAt: millis), uid: uid, expiresAt: 5, apiEnv: "dev")
        )
    }

    func testANightGoesByTheTokenThatIsThereAtLaunch() async {
        keepToken(signedInAt: Self.signIn)
        let ops = night("s", at: Self.signIn + Self.hour)
        store.save(ops)
        connectivity = makeConnectivity()
        await phonePushes(context(token: phoneToken(signedInAt: Self.signIn + 20 * Self.hour)))
        let run = launch()
        await eventually("delivered") { run.viewModel.pendingOpCount == 0 }
        XCTAssertEqual(wire.acceptedIds, ops.map(\.opId))
    }

    func testANightGoesByTheFirstTokenWhenNoneIsThereAtLaunch() async {
        let ops = night("s", at: Self.signIn + Self.hour)
        store.save(ops)
        connectivity = makeConnectivity()
        XCTAssertTrue(hasUnowned)
        await phonePushes(context(token: phoneToken(signedInAt: Self.signIn + 20 * Self.hour)))
        let run = launch()
        await eventually("delivered") { run.viewModel.pendingOpCount == 0 }
        XCTAssertEqual(wire.acceptedIds, ops.dropFirst().map(\.opId), "only for a session that is there")
    }

    func testAQueueMatchedAtLaunchGoesWithItsAccount() async {
        keepToken(signedInAt: Self.signIn)
        store.save(night("s", at: Self.signIn + Self.hour))
        connectivity = makeConnectivity()
        XCTAssertEqual(store.owner(), "uid-a")
        await phonePushes(context(uid: "uid-b", token: phoneToken(signedInAt: Self.signIn)))
        XCTAssertEqual(onDisk, [])
        XCTAssertFalse(hasUnowned)
        let run = launch()
        await pause()
        XCTAssertEqual(run.viewModel.pendingOpCount, 0)
        XCTAssertTrue(wire.sent.isEmpty)
    }

    func testAQueueIsMatchedOnlyWithTheTokenOfItsAccount() throws {
        store.save(night("s", at: Self.signIn + Self.hour))
        keepToken(signedInAt: Self.signIn, uid: "uid-b")
        let token = try XCTUnwrap(CredentialStore.loadPhone())
        XCTAssertFalse(store.adoptUnowned(for: "uid-a", with: token))
        XCTAssertTrue(hasUnowned)
        XCTAssertEqual(onDisk, [])
    }

    func testANightAcrossTheSignInStartsWithTheFirstDrinkSince() async throws {
        let before = Array(night("s", at: Self.signIn - Self.hour).dropLast())
        let since = drinks(in: "s", at: Self.signIn + Self.hour)
            + [SessionOp.end(sessionId: "s", endTime: Self.signIn + 2 * Self.hour, now: Self.signIn + 2 * Self.hour)]
        store.save(before + since)
        await phonePushes(context(token: phoneToken(signedInAt: Self.signIn)))
        wire.answer = .missingUntilStarted
        let run = launch(retryMillis: 10, missingSessionGrace: 0.2)
        let queued = store.load()
        XCTAssertEqual(queued.map(\.type), ["add_entry", "add_entry", "start", "add_entry", "add_entry", "end"])
        XCTAssertEqual(store.onlyIfThere(), Set(queued.prefix(2).map(\.opId)))
        let start = try XCTUnwrap(queued.first { $0.type == "start" })
        XCTAssertEqual(start.payload.startTime, Self.signIn + Self.hour)
        XCTAssertEqual(start.payload.endTime, Self.signIn + Self.hour)
        XCTAssertEqual(start.payload.timezone, before.first?.payload.timezone)
        await eventually("sent") { run.viewModel.pendingOpCount == 0 }
        XCTAssertEqual(wire.acceptedIds, queued.dropFirst(2).map(\.opId))
    }

    func testANightWithoutDrinksSinceTheSignInIsNotStarted() async {
        let ops = Array(night("s", at: Self.signIn - Self.hour).dropLast())
            + [SessionOp.end(sessionId: "s", endTime: Self.signIn + Self.hour, now: Self.signIn + Self.hour)]
        store.save(ops)
        await phonePushes(context(token: phoneToken(signedInAt: Self.signIn)))
        _ = launch()
        XCTAssertEqual(onDisk, ["add_entry", "add_entry", "end"])
    }

    // MARK: More than one time in a queue

    func testEachOpGoesByItsOwnTime() async {
        let before = night("s-1", at: Self.signIn - Self.hour)
        let since = night("s-2", at: Self.signIn + Self.hour)
        store.save(before + since)
        await phonePushes(context(token: phoneToken(signedInAt: Self.signIn)))
        wire.answer = .offline
        var run: AppRun? = launch()
        let kept = Array(before.dropFirst()) + since
        XCTAssertEqual(idsOnDisk, kept.map(\.opId))
        await eventually("tried and failed") { self.wire.sent.first?.isAccepted == false }
        await close(&run)
        XCTAssertEqual(store.onlyIfThere(), Set(before.dropFirst().map(\.opId)), "kept with the queue")

        wire.answer = .accept
        run = launch()
        await eventually("delivered") { run?.viewModel.pendingOpCount == 0 }
        XCTAssertEqual(wire.acceptedIds, kept.map(\.opId))
        XCTAssertEqual(store.onlyIfThere(), [])
    }

    func testAQueueWithoutAnOwnerWaitsForATokenThatCanBeRead() async {
        let ops = night("s", at: Self.signIn + Self.hour)
        store.save(ops)
        let run = launch(retryMillis: 10)
        let unreadable = [
            "token-a", "", "a.b.c", "e30.e30.c2ln", phoneToken(signedInAt: Self.signIn) + ".more",
            "e30.\(Data(#"{"auth_time":"yesterday"}"#.utf8).base64EncodedString()).c2ln",
        ]
        for token in unreadable {
            await phonePushes(context(token: token))
            run.viewModel.resumeOutbox()
            await pause(20)
            XCTAssertTrue(hasUnowned, token)
        }
        XCTAssertTrue(wire.sent.isEmpty)
        XCTAssertEqual(run.viewModel.pendingOpCount, 0)

        await phonePushes(context(token: phoneToken(signedInAt: Self.signIn)))
        await eventually("delivered") { self.wire.accepted.count == ops.count }
        XCTAssertEqual(wire.acceptedIds, ops.map(\.opId))
        XCTAssertFalse(hasUnowned)
    }

    /// The watch's own credential doesn't say when the person signed in.
    func testLoggingGoesOnWhileAQueueWithoutAnOwnerWaits() async {
        CredentialStore.saveOwn(OwnCredential(
            token: "own-token", uid: "uid-a", apiEnv: "dev", expiresAt: 5, linkedWith: "0123456789abcdef", linkedAt: 6
        ))
        connectivity = makeConnectivity()
        let ops = night("s-1", at: Self.signIn + Self.hour)
        store.save(ops)
        await phonePushes(context(token: "token-a", session: session("s-2")))
        let run = launch()
        run.viewModel.addUnit()
        await eventually("delivered") { run.viewModel.pendingOpCount == 0 && self.wire.accepted.count == 1 }
        XCTAssertTrue(hasUnowned)

        // One drink is already waiting when the rest can be read.
        wire.answer = .offline
        run.viewModel.addUnit()
        await eventually("tried and failed") { self.wire.sent.last?.isAccepted == false }
        await pause()
        let waiting = idsOnDisk
        XCTAssertEqual(waiting.count, 1)
        await phonePushes(context(token: phoneToken(signedInAt: Self.signIn), session: session("s-2")))
        run.viewModel.resumeOutbox()
        XCTAssertEqual(idsOnDisk, ops.map(\.opId) + waiting)
        XCTAssertEqual(run.viewModel.pendingOpCount, 5)
        await pause()
        wire.answer = .accept
        run.viewModel.resumeOutbox()
        NotificationCenter.default.post(name: WKApplication.didBecomeActiveNotification, object: nil)
        await eventually("all of it") { run.viewModel.pendingOpCount == 0 }
        XCTAssertEqual(Array(wire.acceptedIds.dropFirst()), ops.map(\.opId) + waiting)
    }

    func testAQueueWithoutAnOwnerWaitsForTheAnswerThatIsStillOut() async {
        CredentialStore.saveOwn(OwnCredential(
            token: "own-token", uid: "uid-a", apiEnv: "dev", expiresAt: 5, linkedWith: "0123456789abcdef", linkedAt: 6
        ))
        connectivity = makeConnectivity()
        let ops = night("s-1", at: Self.signIn + Self.hour)
        store.save(ops)
        await phonePushes(context(token: "token-a", session: session("s-2")))
        wire.held = ["add_entry"]
        let run = launch()
        run.viewModel.addUnit()
        let tapped = idsOnDisk
        await eventually("on its way") { self.wire.sent.count == 1 }
        await phonePushes(context(token: phoneToken(signedInAt: Self.signIn), session: session("s-2")))
        run.viewModel.resumeOutbox()
        await pause()
        XCTAssertEqual(wire.sent.count, 1)

        wire.held = []
        await eventually("delivered") { run.viewModel.pendingOpCount == 0 }
        run.viewModel.resumeOutbox()
        await eventually("the rest too") { self.wire.accepted.count == 5 }
        XCTAssertEqual(wire.acceptedIds, tapped + ops.map(\.opId))
        XCTAssertEqual(onDisk, [])
    }

    func testAQueueWithoutAnOwnerWaitsForADiscardThatIsStillOut() async {
        CredentialStore.saveOwn(OwnCredential(
            token: "own-token", uid: "uid-a", apiEnv: "dev", expiresAt: 5, linkedWith: "0123456789abcdef", linkedAt: 6
        ))
        connectivity = makeConnectivity()
        let ops = night("s-1", at: Self.signIn + Self.hour)
        store.save(ops)
        await phonePushes(context(token: "token-a", session: session("s-2")))
        wire.held = ["discard"]
        let run = launch()
        run.viewModel.discardSession()
        await eventually("on its way") { self.wire.sentNames == ["discard"] }
        await phonePushes(context(token: phoneToken(signedInAt: Self.signIn), session: session("s-2")))
        run.viewModel.resumeOutbox()
        await pause()
        XCTAssertTrue(hasUnowned)
        XCTAssertEqual(wire.sentNames, ["discard"])

        wire.held = []
        await eventually("discarded") { !run.viewModel.isActive }
        run.viewModel.resumeOutbox()
        await eventually("the rest too") { self.wire.accepted.count == 5 }
        XCTAssertEqual(wire.acceptedIds, ops.map(\.opId))
        XCTAssertEqual(onDisk, [])
    }

    func testAQueueWithoutAnOwnerGoesWithASignOut() async {
        await phonePushes(context())
        store.save(night("s", at: Self.signIn + Self.hour))
        await phoneSignsOut()
        XCTAssertFalse(hasUnowned)
    }

    // MARK: - A queue belongs to one account

    func testSigningOutTakesTheSessionAndTheQueueAway() async {
        await phonePushes(context(session: session("s")))
        wire.answer = .offline
        let run = launch(retryMillis: 10)
        run.viewModel.addUnit()
        XCTAssertEqual(store.owner(), "uid-a")
        await phoneSignsOut()
        XCTAssertFalse(run.viewModel.isActive)
        XCTAssertEqual(run.viewModel.pendingOpCount, 0)
        let tries = wire.sent.count
        await pause()
        XCTAssertEqual(wire.sent.count, tries)
        XCTAssertEqual(onDisk, [])
    }

    func testASignOutHeardLateTakesTheSessionAndTheQueueOfThatAccountOnly() async {
        await phonePushes(context(session: session("s")))
        wire.answer = .offline
        let run = launch()
        run.viewModel.addUnit()
        await phonePushes(noToken(afterSignOutOf: "uid-b"))
        XCTAssertTrue(run.viewModel.isActive)
        XCTAssertEqual(onDisk, ["add_entry"])

        await phonePushes(noToken(afterSignOutOf: "uid-a"))
        XCTAssertFalse(run.viewModel.isActive)
        XCTAssertEqual(run.viewModel.pendingOpCount, 0)
        XCTAssertEqual(onDisk, [])
    }

    func testAnotherAccountStartsWithItsOwnSessionAndAnEmptyQueue() async {
        await phonePushes(context(session: session("s-a", name: "Evening of A")))
        wire.answer = .offline
        let run = launch()
        run.viewModel.addUnit()
        await eventually("tried") { self.wire.sent.first?.isAccepted == false }
        wire.answer = .accept
        await phonePushes(context(uid: "uid-b", token: "token-b", session: session("s-b", name: "Evening of B")))
        XCTAssertEqual(run.viewModel.sessionName, "Evening of B")
        XCTAssertEqual(run.viewModel.unitCount, 0)

        run.viewModel.addUnit()
        await eventually("delivered") { run.viewModel.pendingOpCount == 0 }
        XCTAssertEqual(wire.accepted.count, 1)
        guard case let .op(op)? = wire.accepted.first?.kind else {
            return XCTFail("no op")
        }
        XCTAssertEqual(op.sessionId, "s-b")
        XCTAssertEqual(wire.accepted.first?.token, "token-b")
    }

    func testAnOpGoesOutWithItsOwnAccountsTokenOrNotAtAll() async {
        await phonePushes(context(session: session("s")))
        wire.answer = .offline
        let run = launch()
        run.viewModel.addUnit()
        await eventually("tried") { self.wire.sent.first?.isAccepted == false }
        await pause()
        // The Keychain has the new token at once, the screens hear a moment later.
        connectivity.apply(context(uid: "uid-b", token: "token-b"))
        XCTAssertEqual(CredentialStore.load()?.uid, "uid-b")
        run.viewModel.resumeOutbox()
        run.viewModel.addUnit()
        await drainMain()
        await pause()
        XCTAssertEqual(Set(wire.sent.map(\.token)), ["token-a"])
        XCTAssertFalse(run.viewModel.isActive)
        XCTAssertEqual(onDisk, [])
    }

    func testALateAnswerDoesNotBringTheOldQueueBack() async {
        await phonePushes(context(session: session("s-a")))
        wire.held = ["add_entry", "start"]
        let run = launch()
        run.viewModel.addUnit()
        run.viewModel.addUnit()
        await eventually("on its way") { self.wire.sent.count == 1 }
        await phonePushes(context(uid: "uid-b", token: "token-b"))
        XCTAssertEqual(onDisk, [])
        run.viewModel.startSession()
        await eventually("the other account's is too") { self.wire.sentNames == ["add_entry", "start"] }

        // The other account's op has no answer yet, and this isn't it.
        wire.held = ["start"]
        await eventually("the late one is answered") { self.wire.acceptedNames == ["add_entry"] }
        await pause()
        XCTAssertEqual(run.viewModel.pendingOpCount, 1)
        XCTAssertEqual(onDisk, ["start"])

        wire.held = []
        await eventually("delivered") { run.viewModel.pendingOpCount == 0 }
        XCTAssertEqual(wire.acceptedNames, ["add_entry", "start"])
        XCTAssertEqual(wire.sent.count, 2)
        XCTAssertEqual(onDisk, [])
        XCTAssertTrue(run.viewModel.isActive)
    }

    func testADiscardThatEndsAfterAnAccountChangeLeavesTheNewSessionAlone() async {
        await phonePushes(context(session: session("s-a")))
        wire.held = ["discard"]
        let run = launch()
        run.viewModel.discardSession()
        await eventually("on its way") { self.wire.sentNames == ["discard"] }
        await phonePushes(context(uid: "uid-b", token: "token-b", session: session("s-b", name: "Evening of B")))
        XCTAssertFalse(run.viewModel.isBusy)
        run.viewModel.addUnit()
        await eventually("not held up") { self.wire.acceptedNames == ["add_entry"] }
        wire.held = []
        await eventually("answered") { self.wire.accepted.count == 2 }
        await pause()
        XCTAssertEqual(run.viewModel.sessionName, "Evening of B")
        XCTAssertEqual(run.viewModel.unitCount, 1)
    }

    // MARK: - Discarding

    func testADiscardThatFailsKeepsTheSessionsDrinks() async {
        await phonePushes(context())
        wire.answer = .offline
        let run = launch()
        run.viewModel.startSession()
        run.viewModel.addUnit()
        run.viewModel.addUnit()
        let kept = idsOnDisk
        XCTAssertEqual(onDisk, ["start", "add_entry", "add_entry"])
        await eventually("tried") { self.wire.sent.first?.isAccepted == false }

        run.viewModel.discardSession()
        await eventually("failed") { run.viewModel.lastError != nil }
        XCTAssertTrue(run.viewModel.isActive)
        XCTAssertEqual(run.viewModel.unitCount, 2)
        XCTAssertEqual(idsOnDisk, kept)
        await eventually("tried again") { self.wire.sentNames == ["start", "discard", "start"] }
        await pause()

        wire.answer = .accept
        run.viewModel.addUnit()
        await eventually("delivered") { run.viewModel.pendingOpCount == 0 }
        XCTAssertEqual(wire.acceptedNames, ["start", "add_entry", "add_entry", "add_entry"])
        XCTAssertEqual(Array(wire.acceptedIds.prefix(3)), kept)
    }

    func testADiscardFollowsTheStartOnTheWireAndNothingFollowsTheDiscard() async {
        await phonePushes(context())
        wire.held = ["start", "discard"]
        let run = launch(retryMillis: 10)
        run.viewModel.startSession()
        run.viewModel.addUnit()
        await eventually("on its way") { self.wire.sentNames == ["start"] }
        run.viewModel.discardSession()
        await pause()
        XCTAssertEqual(wire.sentNames, ["start"], "the delete waits for the start's answer")

        wire.held = ["discard"]
        await eventually("deleting") { self.wire.sentNames == ["start", "discard"] }
        run.viewModel.addUnit()
        run.viewModel.resumeOutbox()
        await pause()
        XCTAssertEqual(wire.sentNames, ["start", "discard"], "nothing in between")
        XCTAssertFalse(onDisk.isEmpty, "not given up before the answer")

        wire.held = []
        await eventually("gone") { !run.viewModel.isActive }
        await pause()
        XCTAssertEqual(wire.sentNames, ["start", "discard"])
        XCTAssertEqual(onDisk, [])
    }

    func testASessionThatNeverReachedTheServerCanBeDiscarded() async {
        await phonePushes(context())
        wire.answer = .offline
        let run = launch()
        run.viewModel.startSession()
        run.viewModel.addUnit()
        await eventually("tried") { self.wire.sent.first?.isAccepted == false }
        wire.answer = .accept
        run.viewModel.discardSession()
        await eventually("gone") { !run.viewModel.isActive }
        await pause()
        XCTAssertEqual(wire.acceptedNames, ["discard"])
        XCTAssertEqual(onDisk, [])

        // The next session goes out in full.
        run.viewModel.startSession()
        run.viewModel.addUnit()
        await eventually("delivered") { run.viewModel.pendingOpCount == 0 }
        XCTAssertEqual(wire.acceptedNames, ["discard", "start", "add_entry"])
    }

    func testDiscardingKeepsAnEarlierSessionsQueue() async {
        await phonePushes(context())
        let end = SessionOp.end(sessionId: "earlier", endTime: 1)
        store.save([end], owner: "uid-a")
        wire.held = ["end"]
        let run = launch()
        await eventually("on its way") { self.wire.sentNames == ["end"] }
        run.viewModel.startSession()
        wire.answer = .offline
        run.viewModel.discardSession()
        wire.held = []
        await eventually("failed") { run.viewModel.lastError != nil }
        XCTAssertEqual(onDisk, ["end", "start"])
        wire.answer = .accept
        run.viewModel.discardSession()
        await eventually("gone") { !run.viewModel.isActive }
        await eventually("delivered") { run.viewModel.pendingOpCount == 0 }
        XCTAssertEqual(wire.acceptedIds, [end.opId])
        XCTAssertEqual(wire.acceptedNames.filter { $0 == "start" }, [])
    }
}
