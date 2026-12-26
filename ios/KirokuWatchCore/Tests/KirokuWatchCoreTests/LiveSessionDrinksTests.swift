import XCTest
@testable import KirokuWatchCore

/// Logging, removing and putting back single drinks, and bringing in what
/// another device did meanwhile (docs/apple-watch.md §3 and §7).
final class LiveSessionDrinksTests: XCTestCase {
    private let start = millis("2026-12-25T19:30:00+01:00")
    private let beer = DrinkCatalog.defaultServing(for: .beer)

    private func controller(_ entries: SessionEntries = [:]) -> LiveSessionController {
        let controller = LiveSessionController()
        controller.adopt(makeSession(entries: entries))
        return controller
    }

    private func liveIds(_ controller: LiveSessionController) -> [String] {
        controller.currentSession()?.ownDrinks(uid: testUid).map(\.id) ?? []
    }

    // MARK: - Adding

    func testAddDrinkLogsAnEntryAndItsOp() throws {
        let controller = controller()
        let id = controller.addDrink(
            .beer,
            serving: DrinkServing(volumeMl: 400, abv: 0.07),
            authorUid: testUid,
            now: start + 1,
            entryId: "w1"
        )
        XCTAssertEqual(id, "w1")

        let entry = try XCTUnwrap(controller.currentSession()?.entries?["w1"])
        XCTAssertEqual(
            entry,
            makeEntry("beer", ts: start + 1, volumeMl: 400, abv: 0.07, source: "watch")
        )
        let ops = controller.takePendingOps()
        XCTAssertEqual(ops.map(\.type), ["add_entry"])
        XCTAssertEqual(ops.first?.sessionId, "-S1")
        XCTAssertEqual(
            ops.first?.payload,
            SessionOp.Payload(
                entryId: "w1", ts: start + 1, key: "beer", count: 1, volumeMl: 400, abv: 0.07, source: "watch"
            )
        )
    }

    func testTheDefaultServingGoesOutUnsaid() {
        let controller = controller()
        controller.addDrink(.beer, serving: beer, authorUid: testUid, now: start, entryId: "w1")
        XCTAssertNil(controller.currentSession()?.entries?["w1"]?.volumeMl)
        XCTAssertNil(controller.currentSession()?.entries?["w1"]?.abv)
        let payload = controller.takePendingOps().first?.payload
        XCTAssertNil(payload?.volumeMl)
        XCTAssertNil(payload?.abv)
    }

    func testAddDrinkRefusesWhereItHasNothingToAddTo() {
        let idle = LiveSessionController()
        XCTAssertNil(idle.addDrink(.beer, serving: beer, authorUid: testUid))

        let nobody = controller()
        XCTAssertNil(nobody.addDrink(.beer, serving: beer, authorUid: ""))

        let legacy = LiveSessionController()
        legacy.adopt(DrinkingSession.newLive(id: "-L", now: start, timezone: "Europe/Prague"))
        XCTAssertNil(legacy.addDrink(.beer, serving: beer, authorUid: testUid))

        let finished = controller()
        _ = finished.makeEndOp(now: start + 1)
        XCTAssertNil(finished.addDrink(.beer, serving: beer, authorUid: testUid))

        for controller in [idle, nobody, legacy, finished] {
            XCTAssertTrue(controller.takePendingOps().isEmpty)
        }
    }

    // MARK: - Removing and putting back

    func testRemoveDrinkTakesAnyDeviceAndReturnsWhatItWas() {
        let phones = makeEntry("wine", ts: start, count: 2, volumeMl: 200, abv: 0.13)
        let controller = controller(["p1": phones])

        XCTAssertEqual(controller.removeDrink(id: "p1", now: start + 5), phones)
        XCTAssertEqual(controller.currentSession()?.entries?["p1"]?.deleted, true)
        XCTAssertEqual(controller.currentSession()?.entries?["p1"]?.editedAt, start + 5)
        let ops = controller.takePendingOps()
        XCTAssertEqual(ops.map(\.type), ["delete_entry"])
        XCTAssertEqual(ops.first?.payload, SessionOp.Payload(entryId: "p1"))

        XCTAssertNil(controller.removeDrink(id: "p1"), "already gone")
        XCTAssertNil(controller.removeDrink(id: "unheard-of"))
        XCTAssertNil(LiveSessionController().removeDrink(id: "p1"))
        XCTAssertTrue(controller.takePendingOps().isEmpty)
    }

    func testRestoreDrinkIsANewEntryAtTheSameTime() throws {
        let controller = controller([
            "p1": makeEntry("wine", ts: start, count: 2, volumeMl: 200, abv: 0.13),
            "p2": makeEntry("beer", ts: start + 60_000),
        ])
        let removed = try XCTUnwrap(controller.removeDrink(id: "p1", now: start + 70_000))
        _ = controller.takePendingOps()

        XCTAssertEqual(
            controller.restoreDrink(removed, authorUid: testUid, now: start + 73_000, entryId: "w1"),
            "w1"
        )
        XCTAssertEqual(
            controller.currentSession()?.entries?["w1"],
            makeEntry("wine", ts: start, count: 2, volumeMl: 200, abv: 0.13, source: "watch", createdAt: start + 73_000)
        )
        XCTAssertEqual(liveIds(controller), ["w1", "p2"], "back in its place, before the later beer")
        XCTAssertEqual(controller.currentSession()?.entries?["p1"]?.deleted, true, "the removed one stays removed")
        XCTAssertEqual(
            controller.takePendingOps().first?.payload,
            SessionOp.Payload(
                entryId: "w1", ts: start, key: "wine", count: 2, volumeMl: 200, abv: 0.13, source: "watch"
            )
        )
    }

    func testRestoreDrinkNeedsAnAuthorAndARunningSession() {
        let removed = makeEntry("beer", ts: start)
        XCTAssertNil(controller().restoreDrink(removed, authorUid: ""))
        let finished = controller()
        _ = finished.makeEndOp(now: start + 1)
        XCTAssertNil(finished.restoreDrink(removed, authorUid: testUid))
    }

    // MARK: - Adopting

    func testAdoptReplacesTheActiveSession() {
        let controller = controller(["w1": makeEntry("beer", ts: start, source: "watch")])
        controller.adopt(makeSession(id: "-S2"))
        XCTAssertEqual(controller.currentSession()?.id, "-S2")
        XCTAssertFalse(controller.subtractUnit(of: .beer), "the first session's drinks are forgotten")
    }

    func testAdoptKeepsOpsNobodyTookYet() {
        let controller = controller()
        controller.addDrink(.beer, serving: beer, authorUid: testUid, entryId: "w1")
        controller.adopt(makeSession(id: "-S2"))
        XCTAssertEqual(controller.takePendingOps().map(\.sessionId), ["-S1"])
    }

    func testAdoptKnowsTheWatchsOwnEntriesByTheirSource() {
        let controller = controller([
            "p1": makeEntry("beer", ts: start + 9),
            "w1": makeEntry("beer", ts: start, source: "watch"),
            "w2": makeEntry("beer", ts: start + 1, source: "watch"),
        ])
        // Not sent yet, so the phone's copy has neither.
        controller.absorb(makeSession(entries: ["p1": makeEntry("beer", ts: start + 9)]))
        XCTAssertEqual(liveIds(controller), ["w1", "w2", "p1"])

        XCTAssertTrue(controller.subtractUnit(of: .beer))
        XCTAssertEqual(liveIds(controller), ["w1", "p1"], "minus takes the newest of the watch's own")
    }

    func testAdoptALegacySessionStillCountsInBuckets() {
        let controller = LiveSessionController()
        controller.adopt(DrinkingSession.newLive(id: "-L", now: start, timezone: "Europe/Prague"))
        XCTAssertTrue(controller.addUnit(of: .beer))
        XCTAssertEqual(controller.unitCount, 1)
    }

    func testFinishedIdsAreRemembered() {
        let controller = controller()
        XCTAssertFalse(controller.hasFinished("-S1"))
        controller.markFinished()
        XCTAssertTrue(controller.hasFinished("-S1"))
        XCTAssertFalse(controller.hasFinished("-S2"))
    }

    // MARK: - Absorbing

    func testAbsorbIgnoresWhatIsNotThisSession() {
        XCTAssertEqual(LiveSessionController().absorb(makeSession()), .ignored)

        let controller = controller()
        XCTAssertEqual(controller.absorb(makeSession(id: "-S2", entries: ["a": makeEntry("beer", ts: start)])), .ignored)
        XCTAssertEqual(controller.currentSession()?.id, "-S1")

        let legacy = DrinkingSession.newLive(id: "-S1", now: start, timezone: "Europe/Prague")
        XCTAssertEqual(controller.absorb(legacy), .ignored, "a legacy copy has no entries to match")
        let old = LiveSessionController()
        old.adopt(legacy)
        XCTAssertEqual(old.absorb(makeSession(entries: ["a": makeEntry("beer", ts: start)])), .ignored)
    }

    func testAbsorbSaysWhenNothingChanged() {
        let entries = ["p1": makeEntry("beer", ts: start)]
        let controller = controller(entries)
        XCTAssertEqual(controller.absorb(makeSession(entries: entries)), .ignored)

        let empty = LiveSessionController()
        empty.adopt(makeSession())
        var snapshot = makeSession()
        snapshot.entries = [:]
        XCTAssertEqual(empty.absorb(snapshot), .ignored, "an empty map is no map")
    }

    func testAbsorbFollowsThePhoneForItsEntriesAndTheSessionsFields() {
        let controller = controller([
            "same": makeEntry("beer", ts: start),
            "edited": makeEntry("beer", ts: start + 1),
            "removed": makeEntry("beer", ts: start + 2),
            "gone": makeEntry("beer", ts: start + 3),
        ])
        var snapshot = makeSession(entries: [
            "same": makeEntry("beer", ts: start),
            "edited": makeEntry("wine", ts: start + 1, count: 2, editedAt: start + 50),
            "removed": makeEntry("beer", ts: start + 2, editedAt: start + 50, deleted: true),
            "new": makeEntry("cocktail", ts: start + 4),
        ])
        snapshot.name = "Vánoce"
        snapshot.visibility = "private"
        snapshot.shared = true
        snapshot.startTime -= 1000

        XCTAssertEqual(controller.absorb(snapshot), .updated)
        XCTAssertEqual(controller.currentSession(), snapshot)
        XCTAssertEqual(liveIds(controller), ["same", "edited", "new"])
        XCTAssertTrue(controller.takePendingOps().isEmpty, "taking over a copy sends nothing")
    }

    func testAbsorbKeepsADrinkTheOtherCopyDoesNotHaveYet() {
        let controller = controller(["p1": makeEntry("beer", ts: start)])
        controller.addDrink(.wine, serving: DrinkCatalog.defaultServing(for: .wine), authorUid: testUid, now: start + 10, entryId: "w1")

        XCTAssertEqual(
            controller.absorb(makeSession(entries: [
                "p1": makeEntry("beer", ts: start),
                "p2": makeEntry("beer", ts: start + 5),
            ])),
            .updated
        )
        XCTAssertEqual(liveIds(controller), ["p1", "p2", "w1"])
        XCTAssertEqual(controller.takePendingOps().count, 1, "and it still goes out")

        XCTAssertEqual(controller.absorb(makeSession()), .updated)
        XCTAssertEqual(liveIds(controller), ["w1"], "also from an empty copy, which takes the phone's away")
    }

    func testAbsorbKeepsTheWatchsOwnVersionOfItsDrink() {
        let controller = controller()
        controller.addDrink(.beer, serving: beer, authorUid: testUid, now: start + 10, entryId: "w1")
        let mine = controller.currentSession()?.entries?["w1"]

        // The server's clock differs; that alone is no news.
        controller.absorb(makeSession(entries: [
            "w1": makeEntry("beer", ts: start + 10, source: "watch", createdAt: start + 999),
        ]))
        XCTAssertEqual(controller.currentSession()?.entries?["w1"], mine)
    }

    func testAbsorbTakesALaterEditOrRemovalOfTheWatchsDrink() {
        let controller = controller()
        // The watch's clock is a minute ahead of the server's.
        controller.addDrink(.beer, serving: beer, authorUid: testUid, now: start + 60_000, entryId: "w1")
        controller.addDrink(.beer, serving: beer, authorUid: testUid, now: start + 60_001, entryId: "w2")

        let edited = makeEntry("wine", ts: start + 60_000, source: "watch", createdAt: start, editedAt: start + 20_000)
        controller.absorb(makeSession(entries: [
            "w1": edited,
            "w2": makeEntry("beer", ts: start + 60_001, source: "watch", editedAt: start + 20_000, deleted: true),
        ]))
        XCTAssertEqual(controller.currentSession()?.entries?["w1"], edited)
        XCTAssertEqual(liveIds(controller), ["w1"])

        // An older copy arriving after it changes neither back.
        controller.absorb(makeSession(entries: [
            "w1": makeEntry("beer", ts: start + 60_000, source: "watch"),
            "w2": makeEntry("beer", ts: start + 60_001, source: "watch"),
        ]))
        XCTAssertEqual(controller.currentSession()?.entries?["w1"], edited)
        XCTAssertEqual(liveIds(controller), ["w1"])
    }

    func testAbsorbComparesEditsWhenBothSidesHaveOne() {
        func snapshot(editedAt: Int) -> DrinkingSession {
            makeSession(entries: ["w1": makeEntry("beer", ts: start, count: 5, source: "watch", editedAt: editedAt)])
        }
        let controller = controller(["w1": makeEntry("beer", ts: start, count: 3, source: "watch")])
        XCTAssertTrue(controller.subtractUnit(of: .beer, now: start + 100), "3 becomes 2, edited here")

        controller.absorb(snapshot(editedAt: start + 50))
        XCTAssertEqual(controller.currentSession()?.entries?["w1"]?.count, 2, "an edit from before ours")
        controller.absorb(snapshot(editedAt: start + 150))
        XCTAssertEqual(controller.currentSession()?.entries?["w1"]?.count, 5, "an edit from after ours")
    }

    func testAbsorbNeverBringsBackADrinkRemovedHere() {
        let controller = controller([
            "p1": makeEntry("beer", ts: start),
            "w1": makeEntry("beer", ts: start + 1, source: "watch"),
        ])
        controller.removeDrink(id: "p1", now: start + 10)
        controller.removeDrink(id: "w1", now: start + 11)

        // From before the removal, and one with a later edit on top.
        controller.absorb(makeSession(entries: [
            "p1": makeEntry("beer", ts: start, count: 2, editedAt: start + 500),
            "w1": makeEntry("beer", ts: start + 1, source: "watch"),
            "p2": makeEntry("wine", ts: start + 2),
        ]))
        XCTAssertEqual(liveIds(controller), ["p2"])

        // A copy without them doesn't make the watch forget it either.
        controller.absorb(makeSession(entries: ["p2": makeEntry("wine", ts: start + 2)]))
        controller.absorb(makeSession(entries: [
            "p1": makeEntry("beer", ts: start),
            "p2": makeEntry("wine", ts: start + 2),
        ]))
        XCTAssertEqual(liveIds(controller), ["p2"])
    }

    func testARemovalSurvivesARestart() {
        let before = controller(["p1": makeEntry("beer", ts: start)])
        before.removeDrink(id: "p1", now: start + 10)

        let after = LiveSessionController()
        after.adopt(before.currentSession()!)
        after.absorb(makeSession(entries: ["p1": makeEntry("beer", ts: start)]))
        XCTAssertEqual(liveIds(after), [])
    }

    func testASessionEndedElsewhereEndsHere() {
        let controller = controller()
        controller.addDrink(.beer, serving: beer, authorUid: testUid, now: start + 1, entryId: "w1")
        var ended = makeSession()
        ended.ongoing = false
        ended.endTime = start + 9_000

        XCTAssertEqual(controller.absorb(ended), .updated)
        XCTAssertEqual(controller.currentSession()?.ongoing, false)
        XCTAssertEqual(controller.currentSession()?.endTime, start + 9_000)
        XCTAssertEqual(liveIds(controller), ["w1"])
    }

    func testASessionEndedHereStaysEnded() {
        let controller = controller()
        _ = controller.makeEndOp(now: start + 5_000)
        var older = makeSession(entries: ["p1": makeEntry("beer", ts: start)])
        older.endTime = start + 10

        XCTAssertEqual(controller.absorb(older), .updated, "the drink is news")
        XCTAssertEqual(controller.currentSession()?.ongoing, false)
        XCTAssertEqual(controller.currentSession()?.endTime, start + 5_000)

        // The next session is a new start.
        controller.adopt(makeSession(id: "-S2"))
        var newer = makeSession(id: "-S2")
        newer.name = "Second"
        controller.absorb(newer)
        XCTAssertEqual(controller.currentSession()?.ongoing, true)
    }
}
