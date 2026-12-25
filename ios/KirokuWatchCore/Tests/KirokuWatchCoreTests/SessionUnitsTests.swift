import XCTest
@testable import KirokuWatchCore

final class SessionUnitsTests: XCTestCase {
    private let start = millis("2026-12-25T19:30:00+01:00")

    // MARK: - Own drinks

    func testOwnDrinksAreOldestFirstWithTiesByWhenTheyWereLogged() {
        let session = makeSession(entries: [
            "a": makeEntry("wine", ts: start + 60_000),
            "b": makeEntry("beer", ts: start, createdAt: start + 9_000),
            "c": makeEntry("cocktail", ts: start, createdAt: start + 1_000),
            "e": makeEntry("other", ts: start, createdAt: start + 1_000),
        ])
        XCTAssertEqual(session.ownDrinks(uid: testUid).map(\.id), ["c", "e", "b", "a"])
    }

    func testOwnDrinksLeaveOutOtherPeoplesAndRemovedOnes() {
        let session = makeSession(entries: [
            "mine": makeEntry("beer", ts: start),
            "nobodys-name": makeEntry("beer", ts: start + 1, target: ""),
            "friends": makeEntry("beer", ts: start + 2, target: "uid-friend"),
            "unclaimed": makeEntry("beer", ts: start + 3, target: "unclaimed"),
            "removed": makeEntry("beer", ts: start + 4, deleted: true),
            "empty": makeEntry("beer", ts: start + 5, count: 0),
        ])
        XCTAssertEqual(session.ownDrinks(uid: testUid).map(\.id), ["mine", "nobodys-name"])
        XCTAssertEqual(session.units(uid: testUid, profile: .default), 2)
    }

    func testOwnDrinksOfALegacySession() {
        var session = DrinkingSession.newLive(id: "-L", now: start, timezone: "Europe/Prague")
        session.addDrinks(2, of: .smallBeer, atMillis: start)
        let drinks = session.ownDrinks(uid: testUid)
        XCTAssertEqual(drinks.map(\.key), [.smallBeer])
        XCTAssertEqual(drinks.first?.count, 2)
        XCTAssertEqual(session.units(uid: testUid, profile: .default), 1)
    }

    func testAnOwnDrinkSaysWhatItWas() throws {
        let session = makeSession(entries: [
            "a": makeEntry("beer", ts: start, count: 2, volumeMl: 400, source: "live_activity"),
            "b": makeEntry("beer", ts: start + 1, volumeMl: 500, abv: 0.05),
        ])
        let drinks = session.ownDrinks(uid: testUid)
        let custom = try XCTUnwrap(drinks.first)
        XCTAssertEqual(custom.count, 2)
        XCTAssertEqual(custom.date, Date(timeIntervalSince1970: Double(start) / 1000))
        XCTAssertEqual(custom.serving, DrinkServing(volumeMl: 400, abv: 0.05), "the strength it doesn't name is the default")
        XCTAssertFalse(custom.isDefaultServing)
        XCTAssertEqual(custom.source, "live_activity")
        XCTAssertEqual(drinks.last?.isDefaultServing, true, "a default that is spelled out is still the default")
    }

    func testATypeOnlyThePhoneKnowsReadsAsOtherAndCountsWhatThePhoneSays() {
        let session = makeSession(entries: ["a": makeEntry("mead", ts: start, count: 2)])
        XCTAssertEqual(session.ownDrinks(uid: testUid).map(\.key), [.other])
        XCTAssertEqual(session.ownDrinks(uid: testUid).map(\.rawKey), ["mead"])
        XCTAssertEqual(session.units(uid: testUid, profile: .default), 0)

        var profile = WatchProfile.default
        profile.units["mead"] = 1.5
        XCTAssertEqual(session.units(uid: testUid, profile: profile), 3)
        XCTAssertEqual(NightBar(drinks: session.ownDrinks(uid: testUid), profile: profile).blocks.count, 2)
    }

    // MARK: - Units

    func testUnitsAreCountTimesTheUsersFactor() {
        let session = makeSession(entries: [
            "a": makeEntry("beer", ts: start, count: 3, volumeMl: 1000, abv: 0.12),
            "b": makeEntry("cocktail", ts: start + 1),
            "c": makeEntry("small_beer", ts: start + 2),
        ])
        XCTAssertEqual(session.units(uid: testUid, profile: .default), 5)

        var profile = WatchProfile.default
        profile.units = ["beer": 1.1, "cocktail": 0]
        XCTAssertEqual(session.units(uid: testUid, profile: profile), 3.3, "3 times 1.1 is 3.3000000000000003")
        XCTAssertEqual(makeSession().units(uid: testUid, profile: .default), 0)
    }

    /// Expected values are what `roundToTwoDecimalPlaces` in
    /// `src/libs/NumberUtils.ts` returns.
    func testRoundingIsThePhones() {
        let expected: [(units: Double, rounded: Double, figure: String)] = [
            (0, 0, "0"),
            (1, 1, "1"),
            (1.5, 1.5, "1.5"),
            (2.25, 2.25, "2.25"),
            (10, 10, "10"),
            (0.1 + 0.2, 0.3, "0.3"),
            (0.125, 0.13, "0.13"),
            (0.375, 0.38, "0.38"),
            (2.625, 2.63, "2.63"),
            (1.005, 1, "1"),
            (2.675, 2.67, "2.67"),
            (8.345, 8.35, "8.35"),
            (1.0 / 3, 0.33, "0.33"),
            (98.999, 99, "99"),
        ]
        for row in expected {
            XCTAssertEqual(UnitsText.rounded(row.units), row.rounded, "\(row.units)")
            XCTAssertEqual(UnitsText.figure(row.units), row.figure, "\(row.units)")
        }
    }

    // MARK: - The limit

    func testRoomUnderTheLimit() {
        let session = makeSession(entries: ["a": makeEntry("beer", ts: start, count: 98)])
        XCTAssertTrue(session.hasRoom(for: .beer, uid: testUid, profile: .default), "99 itself is allowed")
        XCTAssertFalse(session.hasRoom(for: .cocktail, uid: testUid, profile: .default))

        let full = makeSession(entries: ["a": makeEntry("beer", ts: start, count: 99)])
        XCTAssertFalse(full.hasRoom(for: .smallBeer, uid: testUid, profile: .default))

        var profile = WatchProfile.default
        profile.units["beer"] = 0
        XCTAssertFalse(makeSession().hasRoom(for: .beer, uid: testUid, profile: profile))
    }

    // MARK: - The scale

    func testStepsOfTheScale() {
        let expected: [(units: Double, step: SessionStep)] = [
            (0, .none), (0.5, .low), (5, .low), (5.01, .middle), (10, .middle), (10.01, .high), (99, .high),
        ]
        for row in expected {
            XCTAssertEqual(SessionStep(units: row.units, thresholds: .default), row.step, "\(row.units)")
        }
        XCTAssertEqual(SessionStep(units: 3, thresholds: UnitsToColors(yellow: 1, orange: 2)), .high)
        XCTAssertEqual(SessionStep.allCases.map(\.rawValue), [0, 1, 2, 3])
        XCTAssertEqual(
            SessionStep.allCases.map { $0.hex(in: .classic) },
            ["#3DA35D", "#FFD21F", "#FF9226", "#F0443A"]
        )
    }

    // MARK: - The drink by drink bar

    private func drinks(_ key: String, _ count: Int) -> [OwnDrink] {
        makeSession(entries: ["a": makeEntry(key, ts: start, count: count)]).ownDrinks(uid: testUid)
    }

    private func assertBlocks(
        _ bar: NightBar,
        _ expected: [(fraction: Double, step: SessionStep)],
        line: UInt = #line
    ) {
        XCTAssertEqual(bar.blocks.map(\.step), expected.map(\.step), line: line)
        for (block, row) in zip(bar.blocks, expected) {
            XCTAssertEqual(block.fraction, row.fraction, accuracy: 1e-9, line: line)
        }
    }

    func testAShortNightLeavesTheBarPartlyEmpty() {
        let session = makeSession(entries: [
            "a": makeEntry("beer", ts: start, count: 2),
            "b": makeEntry("cocktail", ts: start + 1),
        ])
        assertBlocks(
            NightBar(drinks: session.ownDrinks(uid: testUid), profile: .default),
            [(1.0 / 12, .low), (1.0 / 12, .low), (1.5 / 12, .low)]
        )
        XCTAssertTrue(NightBar(drinks: [], profile: .default).blocks.isEmpty)
    }

    func testALongNightFillsTheBarAndClimbsTheScale() {
        let bar = NightBar(drinks: drinks("beer", 14), profile: .default)
        let steps = Array(repeating: SessionStep.low, count: 5)
            + Array(repeating: .middle, count: 5)
            + Array(repeating: .high, count: 4)
        assertBlocks(bar, steps.map { (1.0 / 14, $0) })
        XCTAssertEqual(bar.blocks.reduce(0) { $0 + $1.fraction }, 1, accuracy: 1e-9)
    }

    func testADrinkThatCountsNothingHasNoBlock() {
        var profile = WatchProfile.default
        profile.units["wine"] = 0
        XCTAssertTrue(NightBar(drinks: drinks("wine", 2), profile: profile).blocks.isEmpty)
    }

    func testManyDrinksMergeByColour() {
        XCTAssertEqual(NightBar(drinks: drinks("beer", 48), profile: .default).blocks.count, 48)
        assertBlocks(
            NightBar(drinks: drinks("beer", 50), profile: .default),
            [(5.0 / 50, .low), (5.0 / 50, .middle), (40.0 / 50, .high)]
        )
        // A palette with one colour for two steps has one block for them.
        var profile = WatchProfile.default
        profile.palette.orange = profile.palette.yellow
        assertBlocks(
            NightBar(drinks: drinks("beer", 50), profile: profile),
            [(10.0 / 50, .low), (40.0 / 50, .high)]
        )
    }
}
