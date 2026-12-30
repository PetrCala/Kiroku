import XCTest
@testable import KirokuWatchCore

/// Getting the watch a credential of its own, and giving it up again.
@MainActor
final class WatchLinkerTests: XCTestCase {
    private final class Store: OwnCredentialStoring {
        var kept: OwnCredential?
        func load() -> OwnCredential? { kept }
        func save(_ credential: OwnCredential) { kept = credential }
        func clear() { kept = nil }
    }

    /// Swaps codes the way the server does: each once, except that the same
    /// watch may repeat a swap.
    @MainActor
    private final class Service: WatchLinkService {
        var owners = ["code-1": "uid-1", "code-2": "uid-2", "code-3": "uid-1"]
        var usedBy: [String: String] = [:]
        var loseAnswers = 0
        var isOffline = false
        var isSwitchedOff = false
        var onArrival: (@MainActor () async -> Void)?
        private(set) var attempts: [String] = []
        private(set) var unlinked: [String] = []
        private(set) var running = 0
        private(set) var mostAtOnce = 0

        func redeem(linkCode: String, watchID: String, environment: KirokuEnvironment) async -> RedeemResult {
            attempts.append(linkCode)
            running += 1
            mostAtOnce = max(mostAtOnce, running)
            defer { running -= 1 }
            await onArrival?()
            if isOffline { return .later }
            if isSwitchedOff { return .unsupported }
            guard let uid = owners[linkCode] else { return .refused(code: "link_code_invalid") }
            guard usedBy[linkCode, default: watchID] == watchID else { return .refused(code: "link_code_used") }
            usedBy[linkCode] = watchID
            if loseAnswers > 0 {
                loseAnswers -= 1
                return .later
            }
            return .linked(credential: "credential-\(attempts.count)", uid: uid, expiresAt: 5)
        }

        func unlink(_ credential: SyncCredential) async -> TransportResult {
            unlinked.append(credential.token)
            return .delivered
        }
    }

    private var store: Store!
    private var service: Service!
    private var linker: WatchLinker!
    private var changes = 0
    private var now: Double = 1_700_000_000_000

    override func setUp() async throws {
        store = Store()
        service = Service()
        changes = 0
        linker = WatchLinker(store: store, service: service, watchID: { "watch-1" }, now: { [unowned self] in now })
        linker.onChange = { [weak self] in self?.changes += 1 }
    }

    private func phone(
        _ uid: String = "uid-1",
        standalone: Bool? = true,
        code: String? = "code-1"
    ) -> WatchLinker.PhoneAccount {
        WatchLinker.PhoneAccount(uid: uid, apiEnv: "dev", standalone: standalone, linkCode: code)
    }

    private func settle() async {
        await linker.settle()
        await letItRun()
    }

    func testALinkCodeBecomesTheWatchsOwnCredential() async {
        linker.phoneSays(phone())
        await settle()
        XCTAssertEqual(store.kept?.uid, "uid-1")
        XCTAssertEqual(store.kept?.syncCredential.kind, .own)
        XCTAssertEqual(store.kept?.environment, .dev)
        XCTAssertEqual(linker.linkedUid, "uid-1")
        XCTAssertGreaterThan(changes, 0)
    }

    func testTheReportNamesTheCodeTheLinkWasMadeWith() async {
        XCTAssertNil(linker.report)
        // The phone computes the same value (ios/kiroku/WatchBridge.swift).
        XCTAssertEqual(WatchLinker.fingerprint(of: "abc"), "ba7816bf8f01cfea")
        linker.phoneSays(phone())
        await settle()
        let first = WatchLinker.Report(linkedUid: "uid-1", linkedWith: WatchLinker.fingerprint(of: "code-1"))
        XCTAssertEqual(linker.report, first)

        let relaunched = WatchLinker(store: store, service: service, watchID: { "watch-1" }, now: { [now] in now })
        XCTAssertEqual(relaunched.report, first, "the same after a relaunch")

        linker.phoneSays(phone(code: "code-3"))
        await settle()
        XCTAssertEqual(linker.report?.linkedUid, "uid-1")
        XCTAssertEqual(linker.report?.linkedWith, WatchLinker.fingerprint(of: "code-3"), "new with every link")
    }

    func testALostAnswerIsFollowedByTheSameSwap() async {
        service.loseAnswers = 1
        linker.phoneSays(phone())
        await settle()
        XCTAssertNil(store.kept)
        linker.retry()
        await settle()
        XCTAssertNotNil(store.kept, "the same watch may repeat its swap")
        XCTAssertEqual(service.attempts, ["code-1", "code-1"])
    }

    func testADeadCodeIsNotTriedAgainButTheNextOneIs() async {
        service.usedBy["code-1"] = "another watch"
        linker.phoneSays(phone())
        await settle()
        linker.retry()
        linker.phoneSays(phone())
        await settle()
        XCTAssertEqual(service.attempts, ["code-1"])
        XCTAssertNil(store.kept)

        linker.phoneSays(phone(code: "code-3"))
        await settle()
        XCTAssertNotNil(store.kept)
    }

    func testItCanLinkForAsLongAsThereIsACodeToSwap() async {
        XCTAssertFalse(linker.canLink)
        service.isOffline = true
        linker.phoneSays(phone())
        await settle()
        XCTAssertTrue(linker.canLink, "with a connection, the same code does it")
        service.isOffline = false
        service.usedBy["code-1"] = "another watch"
        linker.retry()
        await settle()
        XCTAssertFalse(linker.canLink, "it takes a new one from the phone")
        linker.phoneSays(phone(code: "code-3"))
        XCTAssertTrue(linker.canLink)
        await settle()
        XCTAssertNotNil(store.kept)
        XCTAssertFalse(linker.canLink, "it's linked")
        linker.phoneSays(phone(standalone: false, code: nil))
        XCTAssertFalse(linker.canLink)
    }

    func testAServerThatDoesNotLinkIsNothingToWaitFor() async {
        service.isSwitchedOff = true
        linker.phoneSays(phone())
        XCTAssertTrue(linker.canLink, "not known yet")
        await settle()
        XCTAssertFalse(linker.canLink)
        XCTAssertEqual(changes, 1)
        linker.retry()
        await settle()
        XCTAssertEqual(service.attempts, ["code-1", "code-1"], "tried again all the same")
        XCTAssertEqual(changes, 1)

        service.isSwitchedOff = false
        linker.retry()
        await settle()
        XCTAssertNotNil(store.kept)
    }

    func testOneSwapRunsAtATime() async {
        linker.phoneSays(phone())
        linker.retry()
        linker.phoneSays(phone())
        linker.retry()
        await settle()
        XCTAssertEqual(service.mostAtOnce, 1)
        XCTAssertEqual(service.attempts.count, 1)
    }

    func testANewCodeReplacesTheCredentialAndTheOldCodeIsLeftAlone() async {
        linker.phoneSays(phone())
        await settle()
        linker.phoneSays(phone())
        await settle()
        XCTAssertEqual(service.attempts, ["code-1"], "the phone's last context arrives again and again")
        XCTAssertFalse(linker.hasNewerCode)

        linker.phoneSays(phone(code: "code-3"))
        XCTAssertTrue(linker.hasNewerCode)
        XCTAssertEqual(store.kept?.token, "credential-1", "the old one is there until the new one is")
        await settle()
        XCTAssertEqual(service.attempts, ["code-1", "code-3"])
        XCTAssertEqual(store.kept?.token, "credential-2")
        XCTAssertFalse(linker.hasNewerCode)
        XCTAssertTrue(service.unlinked.isEmpty, "the server has replaced the old one itself")
    }

    func testADeadCodeDoesNotCostTheWatchItsCredential() async {
        linker.phoneSays(phone())
        await settle()
        linker.phoneSays(phone(code: "nonsense"))
        await settle()
        XCTAssertEqual(store.kept?.token, "credential-1")
        XCTAssertTrue(linker.hasNewerCode, "a refused code still says the phone was signed in")
    }

    func testARefusalOfTheOldCredentialDoesNotTouchTheNewOne() async {
        linker.phoneSays(phone())
        await settle()
        linker.phoneSays(phone(code: "code-3"))
        await settle()
        linker.credentialRefused("credential-1")
        XCTAssertEqual(store.kept?.token, "credential-2")
    }

    func testAnOldCredentialAsksForACodeWhileItIsStillUsed() async {
        linker.phoneSays(phone())
        await settle()
        let day: Double = 24 * 60 * 60 * 1000
        now += 299 * day
        XCTAssertEqual(linker.report?.linkedUid, "uid-1")
        now += 2 * day
        XCTAssertNil(linker.report?.linkedUid, "so the phone sends a code")
        XCTAssertEqual(linker.linkedUid, "uid-1")
        XCTAssertNotNil(store.kept)

        linker.phoneSays(phone(code: "code-3"))
        await settle()
        XCTAssertEqual(linker.report?.linkedUid, "uid-1")
    }

    func testAPhoneThatDoesNotSayChangesNothing() async {
        linker.phoneSays(phone(standalone: nil))
        await settle()
        XCTAssertTrue(service.attempts.isEmpty)

        linker.phoneSays(phone())
        await settle()
        linker.phoneSays(phone(standalone: nil, code: nil))
        await settle()
        XCTAssertNotNil(store.kept)
        XCTAssertTrue(service.unlinked.isEmpty)
    }

    func testTheFlagGoingOffGivesTheCredentialUp() async {
        linker.phoneSays(phone())
        await settle()
        linker.phoneSays(phone(standalone: false, code: nil))
        await settle()
        XCTAssertNil(store.kept)
        XCTAssertEqual(service.unlinked, ["credential-1"], "and ends it on the server")
    }

    func testSigningOutGivesTheCredentialUp() async {
        linker.phoneSays(phone())
        await settle()
        linker.phoneSays(nil)
        await settle()
        XCTAssertNil(linker.linkedUid)
        XCTAssertEqual(service.unlinked, ["credential-1"])
    }

    func testAnotherAccountGetsItsOwnCredential() async {
        linker.phoneSays(phone())
        await settle()
        linker.phoneSays(phone("uid-2", code: "code-2"))
        await settle()
        XCTAssertEqual(store.kept?.uid, "uid-2")
        XCTAssertEqual(service.unlinked, ["credential-1"])
    }

    func testSigningOutWhileTheSwapIsRunningLeavesNothingBehind() async {
        service.onArrival = { [weak self] in self?.linker.phoneSays(nil) }
        linker.phoneSays(phone())
        await settle()
        XCTAssertNil(store.kept)
        XCTAssertEqual(service.unlinked, ["credential-1"])
    }

    func testAnotherAccountDuringTheSwapEndsUpLinked() async {
        service.onArrival = { [weak self] in
            self?.service.onArrival = nil
            self?.linker.phoneSays(self?.phone("uid-2", code: "code-2"))
        }
        linker.phoneSays(phone())
        await settle()
        XCTAssertEqual(store.kept?.uid, "uid-2")
        XCTAssertEqual(service.unlinked, ["credential-1"])
    }

    func testACredentialTheServerTurnedDownMakesRoomForANewOne() async {
        linker.phoneSays(phone())
        await settle()
        service.usedBy["code-1"] = "too long ago"
        linker.credentialRefused("credential-1")
        await settle()
        XCTAssertNil(linker.linkedUid, "so the phone is told it isn't linked and sends another code")
        linker.phoneSays(phone(code: "code-3"))
        await settle()
        XCTAssertEqual(linker.linkedUid, "uid-1")
    }

    func testACodeWhoseCredentialsAreTurnedDownIsLeftAfterASecondSwap() async {
        linker.phoneSays(phone())
        await settle()
        for _ in 0..<5 {
            store.kept.map { linker.credentialRefused($0.token) }
            linker.retry()
            linker.phoneSays(phone())
            await settle()
        }
        XCTAssertEqual(service.attempts, ["code-1", "code-1"])
        XCTAssertNil(linker.report, "so the phone sends another code")

        linker.phoneSays(phone(code: "code-3"))
        await settle()
        XCTAssertEqual(linker.linkedUid, "uid-1")
    }

    func testAfterASignOutByTheServerTheOldCodeIsNotUsed() async {
        linker.phoneSays(phone())
        await settle()
        linker.signedOut()
        linker.retry()
        await settle()
        XCTAssertNil(store.kept)
        XCTAssertEqual(service.attempts, ["code-1"])
    }
}
