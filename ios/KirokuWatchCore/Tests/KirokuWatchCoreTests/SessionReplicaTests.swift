import XCTest
@testable import KirokuWatchCore

/// The rules for combining two devices' copies of one session.
final class SessionReplicaTests: XCTestCase {
    private let t0 = 1_700_000_000_000

    func testDrinksFromBothCopiesAreKept() {
        let a = snapshot("s", at: t0, entries: ["a": phoneEntry(at: t0)])
        let b = snapshot("s", at: t0, entries: ["b": phoneEntry(at: t0 + 1)])
        let merged = SessionReplica.merge(a, over: b)
        XCTAssertEqual(merged.liveEntries().map(\.id), ["a", "b"])
    }

    func testADeletedDrinkStaysDeletedEvenAgainstALaterEdit() {
        let deleted = ["a": phoneEntry(at: t0, editedAt: t0 + 5, deleted: true)]
        let edited = ["a": phoneEntry(count: 3, at: t0, editedAt: t0 + 900)]
        XCTAssertEqual(SessionReplica.mergeEntries(deleted, edited)["a"]?.deleted, true)
        XCTAssertEqual(SessionReplica.mergeEntries(edited, deleted)["a"]?.deleted, true)
    }

    func testTheLaterEditWinsWhicheverCopyArrivedLast() {
        let early = ["a": phoneEntry(count: 1, at: t0)]
        let late = ["a": phoneEntry(count: 4, at: t0, editedAt: t0 + 10)]
        XCTAssertEqual(SessionReplica.mergeEntries(early, late)["a"]?.count, 4)
        XCTAssertEqual(SessionReplica.mergeEntries(late, early)["a"]?.count, 4)
    }

    func testAnEndedCopyIsNotBroughtBackByALiveOne() {
        var ended = snapshot("s", at: t0)
        ended.ongoing = false
        ended.endTime = t0 + 50
        let live = snapshot("s", at: t0)
        for merged in [SessionReplica.merge(live, over: ended), SessionReplica.merge(ended, over: live)] {
            XCTAssertFalse(merged.ongoing)
            XCTAssertEqual(merged.endTime, t0 + 50)
        }
    }

    func testTheNameSurvivesACopyWithoutOne() {
        var named = snapshot("s", at: t0)
        named.name = "Friday"
        XCTAssertEqual(SessionReplica.merge(snapshot("s", at: t0), over: named).name, "Friday")
    }

    func testASharedSessionStaysSharedNextToACopyThatDoesNotSay() {
        var shared = snapshot("s", at: 1)
        shared.shared = true
        let silent = snapshot("s", at: 1)
        XCTAssertEqual(SessionReplica.merge(silent, over: shared).shared, true)
        XCTAssertEqual(SessionReplica.merge(shared, over: silent).shared, true)
        XCTAssertNil(SessionReplica.merge(silent, over: silent).shared)
    }

    func testACopyWithoutSizesDoesNotTakeThemFromALegacyDrink() throws {
        func bucket(_ json: String) throws -> DrinkBucket {
            try JSONDecoder().decode(DrinkBucket.self, from: Data(json.utf8))
        }
        var server = DrinkingSession.newLive(id: "l", now: t0, timezone: "UTC")
        server.drinks = ["2": try bucket(#"{"beer":{"count":2,"volume_ml":300,"abv":4.5},"wine":1}"#)]
        var phone = server
        phone.drinks = ["2": ["beer": 3, "wine": 1]]
        XCTAssertEqual(
            SessionReplica.merge(phone, over: server).drinks,
            ["2": try bucket(#"{"beer":{"count":3,"volume_ml":300,"abv":4.5},"wine":1}"#)]
        )
    }

    func testLegacyBucketsFromBothCopiesAreKept() {
        var a = DrinkingSession.newLive(id: "s", now: t0, timezone: "UTC")
        a.addDrinks(1, of: .beer, atMillis: 1)
        var b = a
        b.addDrinks(2, of: .wine, atMillis: 2)
        a.addDrinks(1, of: .beer, atMillis: 1)
        XCTAssertEqual(SessionReplica.merge(a, over: b).totalUnits, 4)
    }

    func testMergingEntriesDoesNotDependOnOrderOrRepetition() {
        var random = SeededRandom(seed: 7)
        for _ in 0..<300 {
            let maps = (0..<3).map { _ in randomEntries(&random) }
            let (a, b, c) = (maps[0], maps[1], maps[2])
            let merge = SessionReplica.mergeEntries
            XCTAssertEqual(merge(a, b), merge(b, a))
            XCTAssertEqual(merge(merge(a, b), c), merge(a, merge(b, c)))
            XCTAssertEqual(merge(a, a), a)
        }
    }

    private func randomEntries(_ random: inout SeededRandom) -> SessionEntries {
        var entries: SessionEntries = [:]
        for id in ["a", "b", "c"] where Bool.random(using: &random) {
            entries[id] = phoneEntry(
                count: Int.random(in: 1...3, using: &random),
                at: t0,
                editedAt: Bool.random(using: &random) ? t0 + Int.random(in: 0...2, using: &random) : nil,
                deleted: Int.random(in: 0...3, using: &random) == 0 ? true : nil
            )
        }
        return entries
    }

    // MARK: - Waiting writes

    func testWaitingWritesAreLaidOverWhatIsConfirmed() {
        let session = snapshot("s", at: t0, entries: ["p": phoneEntry(count: 2, at: t0)])
        let writes = [
            QueuedWrite(op: phoneAdd("w", to: "s", now: t0 + 1)),
            QueuedWrite(op: .editEntryCount(sessionId: "s", entryId: "p", count: 5, now: t0 + 2)),
            QueuedWrite(op: phoneAdd("elsewhere", to: "other", now: t0 + 3)),
        ]
        let shown = SessionReplica.overlay(writes, on: session, sessionId: "s", uid: "uid-1")
        XCTAssertEqual(shown?.totalUnits, 6)
        XCTAssertNil(shown?.entries?["elsewhere"])
    }

    func testASessionOnlyKnownFromItsWaitingStartIsShown() {
        let start = SessionOp.start(snapshot("s", at: t0), now: t0)
        let writes = [QueuedWrite(op: start), QueuedWrite(op: phoneAdd("a", to: "s", now: t0 + 1))]
        let shown = SessionReplica.overlay(writes, on: nil, sessionId: "s", uid: "uid-1")
        XCTAssertEqual(shown?.isSchemaV2, true)
        XCTAssertEqual(shown?.ongoing, true)
        XCTAssertEqual(shown?.startTime, t0)
        XCTAssertEqual(shown?.totalUnits, 1)
    }

    func testAnEditThatWaitedDoesNotBringBackADrinkDeletedElsewhere() {
        let session = snapshot("s", at: t0, entries: ["p": phoneEntry(at: t0, editedAt: t0 + 1, deleted: true)])
        let writes = [
            QueuedWrite(op: .editEntryCount(sessionId: "s", entryId: "p", count: 5, now: t0 + 9)),
            QueuedWrite(op: phoneAdd("p", to: "s", now: t0 + 10)),
        ]
        let shown = SessionReplica.overlay(writes, on: session, sessionId: "s", uid: "uid-1")
        XCTAssertEqual(shown?.totalUnits, 0)
    }

    func testADiscardedSessionIsNotShown() {
        let writes = [QueuedWrite(discarding: "s")]
        XCTAssertNil(SessionReplica.overlay(writes, on: snapshot("s", at: t0), sessionId: "s", uid: "uid-1"))
    }

    // MARK: - Stored form

    func testEveryKindOfWriteSurvivesBeingStored() throws {
        let writes = [
            QueuedWrite(op: phoneAdd("a", to: "s", now: t0)),
            QueuedWrite(discarding: "s"),
        ]
        let data = try JSONEncoder().encode(writes)
        XCTAssertEqual(try JSONDecoder().decode([QueuedWrite].self, from: data), writes)
    }
}

/// A random source that repeats itself, so a failing order can be run again.
struct SeededRandom: RandomNumberGenerator {
    private var state: UInt64

    init(seed: UInt64) { state = seed &+ 0x9E37_79B9_7F4A_7C15 }

    mutating func next() -> UInt64 {
        state &+= 0x9E37_79B9_7F4A_7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
        z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
        return z ^ (z >> 31)
    }
}
