import XCTest
@testable import KirokuWatchCore

final class SessionServingTests: XCTestCase {
    private let start = millis("2026-12-25T19:30:00+01:00")
    private let strongBeer = DrinkServing(volumeMl: 500, abv: 0.07)

    private func serving(
        _ key: DrinkKey,
        _ entries: SessionEntries?,
        earlier: [String: DrinkServing] = [:]
    ) -> DrinkServing {
        var profile = WatchProfile.default
        profile.servings = earlier
        return ServingRules.serving(
            for: key,
            in: entries.map { makeSession(entries: $0) },
            uid: testUid,
            profile: profile
        )
    }

    // MARK: - Which serving a tap logs

    func testTheTypesDefaultWhenItWasNeverHad() {
        XCTAssertEqual(serving(.beer, nil), DrinkServing(volumeMl: 500, abv: 0.05))
        XCTAssertEqual(serving(.beer, ["a": makeEntry("wine", ts: start, volumeMl: 200)]), DrinkServing(volumeMl: 500, abv: 0.05))
    }

    func testTheServingOfAnotherNightBeforeTheFirstOneTonight() {
        XCTAssertEqual(serving(.beer, [:], earlier: ["beer": strongBeer]), strongBeer)
        XCTAssertEqual(serving(.beer, nil, earlier: ["beer": strongBeer]), strongBeer)
    }

    func testTheLatestOfTheTypeTonight() {
        let entries = [
            "a": makeEntry("beer", ts: start, volumeMl: 300, abv: 0.04),
            "b": makeEntry("beer", ts: start + 60_000, volumeMl: 400, abv: 0.06),
            "c": makeEntry("wine", ts: start + 90_000, volumeMl: 200, abv: 0.14),
        ]
        XCTAssertEqual(serving(.beer, entries, earlier: ["beer": strongBeer]), DrinkServing(volumeMl: 400, abv: 0.06))
    }

    func testADefaultServingTonightBeatsAnOlderCustomOne() {
        XCTAssertEqual(
            serving(.beer, ["a": makeEntry("beer", ts: start)], earlier: ["beer": strongBeer]),
            DrinkServing(volumeMl: 500, abv: 0.05)
        )
    }

    func testRemovedDrinksAndOtherPeoplesSayNothingAboutTheServing() {
        let entries = [
            "a": makeEntry("beer", ts: start, volumeMl: 300, deleted: true),
            "b": makeEntry("beer", ts: start + 1, volumeMl: 400, target: "uid-friend"),
        ]
        XCTAssertEqual(serving(.beer, entries, earlier: ["beer": strongBeer]), strongBeer)
    }

    func testAnUnknownTypeSaysNothingAboutOther() {
        let entries = ["a": makeEntry("mead", ts: start, volumeMl: 300, abv: 0.13)]
        XCTAssertEqual(serving(.other, entries), DrinkServing(volumeMl: 200, abv: 0.10))
    }

    // MARK: - What a new entry names

    func testDefaultWithinATolerance() {
        XCTAssertTrue(ServingRules.isDefault(DrinkServing(volumeMl: 500, abv: 0.05), for: .beer))
        XCTAssertTrue(ServingRules.isDefault(DrinkServing(volumeMl: 500, abv: 0.050000000000000003), for: .beer))
        XCTAssertFalse(ServingRules.isDefault(DrinkServing(volumeMl: 499, abv: 0.05), for: .beer))
        XCTAssertFalse(ServingRules.isDefault(DrinkServing(volumeMl: 500, abv: 0.051), for: .beer))
        XCTAssertFalse(ServingRules.isDefault(DrinkServing(volumeMl: 500, abv: 0.05), for: .wine))
    }

    func testOnlyAServingOfItsOwnIsNamed() {
        XCTAssertNil(ServingRules.override(DrinkServing(volumeMl: 500, abv: 0.05), for: .beer))
        XCTAssertEqual(ServingRules.override(strongBeer, for: .beer), strongBeer)
        for refused in [
            DrinkServing(volumeMl: 0, abv: 0.05),
            DrinkServing(volumeMl: .nan, abv: 0.05),
            DrinkServing(volumeMl: 500, abv: 5),
            DrinkServing(volumeMl: 500, abv: .nan),
        ] {
            XCTAssertNil(ServingRules.override(refused, for: .beer), "\(refused)")
        }
    }

    // MARK: - Where the wheel starts

    private func startingKey(_ entries: SessionEntries?, wheel: [DrinkKey] = [.wine, .beer, .cocktail]) -> DrinkKey {
        ServingRules.startingKey(
            session: entries.map { makeSession(entries: $0) },
            uid: testUid,
            wheel: wheel
        )
    }

    func testTheTopOfTheOrderBeforeTheFirstDrink() {
        XCTAssertEqual(startingKey(nil), .wine)
        XCTAssertEqual(startingKey([:]), .wine)
        XCTAssertEqual(startingKey(nil, wheel: []), .beer)
    }

    func testTheLatestDrinkByWhenItWasHad() {
        let entries = [
            "a": makeEntry("cocktail", ts: start + 60_000, createdAt: start + 60_000),
            // Logged later for an earlier time.
            "b": makeEntry("beer", ts: start, createdAt: start + 90_000),
        ]
        XCTAssertEqual(startingKey(entries), .cocktail)
    }

    func testADrinkThatIsNotOnTheWheelIsPassedOver() {
        let entries = [
            "a": makeEntry("beer", ts: start),
            "b": makeEntry("weak_shot", ts: start + 1),
            "c": makeEntry("mead", ts: start + 2),
            "d": makeEntry("wine", ts: start + 3, target: "uid-friend"),
        ]
        XCTAssertEqual(startingKey(entries), .beer)
        XCTAssertEqual(startingKey(["c": makeEntry("mead", ts: start)], wheel: [.wine, .other]), .wine)
    }
}
