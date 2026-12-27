import XCTest
@testable import KirokuWatchCore

/// Reads the sample the phone's own tests are held to
/// (`__tests__/unit/buildWatchProfile.test.ts` and `WatchBridge.test.ts`), so a
/// field renamed on one side fails on the other.
final class PhonePayloadTests: XCTestCase {
    private struct Payload: Decodable {
        let profile: WatchProfile
        let ongoingSession: DrinkingSession
    }

    private func payload() throws -> Payload {
        let file = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent()
            .appendingPathComponent("Fixtures/phonePayload.json")
        return try JSONDecoder().decode(Payload.self, from: Data(contentsOf: file))
    }

    func testReadsTheProfile() throws {
        let profile = try payload().profile

        XCTAssertEqual(profile.units, [
            "small_beer": 0.6, "beer": 1.25, "cocktail": 1.5, "other": 0,
            "strong_shot": 1, "weak_shot": 0.5, "wine": 1,
        ])
        XCTAssertEqual(profile.servings, [
            "beer": DrinkServing(volumeMl: 400, abv: 0.07),
            "cocktail": DrinkServing(volumeMl: 300, abv: 0.1),
            "strong_shot": DrinkServing(volumeMl: 40, abv: 0.35),
            "wine": DrinkServing(volumeMl: 150, abv: 0.12),
        ])
        XCTAssertEqual(profile.palette, WatchPalette(
            green: "#3B9C8B", yellow: "#6FB8D6", orange: "#3F7EA5", red: "#1F3A6E", black: "#0A1530"
        ))
        XCTAssertEqual(profile.unitsToColors, UnitsToColors(yellow: 4, orange: 8))
        XCTAssertEqual(profile.visibility, "private")
        XCTAssertEqual(profile.autoCloseHours, 12)
        XCTAssertEqual(profile.dayStartHour, 5)
        XCTAssertEqual(WatchLanguage(phoneLocale: profile.locale), .cs)
    }

    func testReadsAnOrderForEachPartOfTheDay() throws {
        let profile = try payload().profile
        let prague = try XCTUnwrap(TimeZone(identifier: "Europe/Prague"))
        func wheel(at time: String) -> [DrinkKey] {
            let start = Date(timeIntervalSince1970: Double(millis("2026-11-20T\(time):00+01:00")) / 1000)
            return profile.wheelKeys(sessionStart: start, timeZone: prague)
        }

        // `other` counts 0 units for this user, so it is on none of them.
        XCTAssertEqual(wheel(at: "12:00"), [.wine, .beer, .strongShot, .cocktail, .smallBeer, .weakShot])
        XCTAssertEqual(wheel(at: "19:00"), [.cocktail, .beer, .strongShot, .wine, .smallBeer, .weakShot])
        XCTAssertEqual(wheel(at: "22:00"), [.strongShot, .beer, .wine, .cocktail, .smallBeer, .weakShot])
        XCTAssertEqual(wheel(at: "02:00"), [.beer, .strongShot, .wine, .cocktail, .smallBeer, .weakShot])
    }

    func testReadsTheSession() throws {
        let session = try payload().ongoingSession

        XCTAssertEqual(session.id, "-SamplePhoneSession0")
        XCTAssertEqual(session.startTime, millis("2026-11-20T19:00:00+01:00"))
        XCTAssertEqual(session.timezone, "Europe/Prague")
        XCTAssertEqual(session.name, "Oslava u Žofie")
        XCTAssertEqual(session.note, "made up")
        XCTAssertEqual(session.visibility, "private")
        XCTAssertEqual(session.type, .live)
        XCTAssertEqual(session.shared, true)
        XCTAssertTrue(session.ongoing)
        XCTAssertTrue(session.isSchemaV2)
        XCTAssertNil(session.drinks)
    }

    func testReadsTheDrinks() throws {
        let payload = try payload()
        let session = payload.ongoingSession
        let drinks = session.ownDrinks(uid: "uid-me")

        XCTAssertEqual(drinks.map(\.id), ["customBeer", "plainWine"])
        XCTAssertEqual(drinks.map(\.key), [.beer, .wine])
        XCTAssertEqual(drinks.map(\.serving), [
            DrinkServing(volumeMl: 400, abv: 0.07),
            DrinkServing(volumeMl: 150, abv: 0.12),
        ])
        XCTAssertEqual(drinks.map(\.isDefaultServing), [false, true])
        XCTAssertEqual(drinks.map(\.source), ["phone", "watch"])
        // One beer at 1.25 and one wine at 1. The removed shot counts nothing.
        XCTAssertEqual(session.units(uid: "uid-me", profile: payload.profile), 2.25)
    }

    func testKeepsTheRemovedDrinkForTheMerge() throws {
        let removed = try XCTUnwrap(payload().ongoingSession.entries?["removedShot"])

        XCTAssertEqual(removed.deleted, true)
        XCTAssertEqual(removed.editedAt, millis("2026-11-20T19:51:00+01:00"))
        XCTAssertFalse(removed.isLive)
    }
}
