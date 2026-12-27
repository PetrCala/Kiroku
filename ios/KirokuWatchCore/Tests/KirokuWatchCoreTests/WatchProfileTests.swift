import XCTest
@testable import KirokuWatchCore

final class WatchProfileTests: XCTestCase {
    private let prague = TimeZone(identifier: "Europe/Prague")!

    private func decode(_ json: String) throws -> WatchProfile {
        try JSONDecoder().decode(WatchProfile.self, from: Data(json.utf8))
    }

    private func at(_ iso: String) -> Date {
        Date(timeIntervalSince1970: Double(millis(iso)) / 1000)
    }

    // MARK: - Decoding

    func testDecodesWhatThePhoneSends() throws {
        let profile = try decode("""
        {
          "units": {"beer": 1.2, "wine": 0, "small_beer": 0.5},
          "orders": {"day": ["wine", "beer"], "evening": ["cocktail"], "night": [], "late": ["other"]},
          "servings": {"beer": {"volume_ml": 400, "abv": 0.07}},
          "palette": {"green": "#3B9C8B", "yellow": "#6FB8D6", "orange": "#3F7EA5", "red": "#1F3A6E", "black": "#0A1530"},
          "unitsToColors": {"yellow": 3, "orange": 6},
          "locale": "cs_cz",
          "visibility": "private",
          "autoCloseHours": 12,
          "dayStartHour": 6
        }
        """)
        XCTAssertEqual(profile.units, ["beer": 1.2, "wine": 0, "small_beer": 0.5])
        XCTAssertEqual(profile.orders["day"], ["wine", "beer"])
        XCTAssertEqual(profile.servings, ["beer": DrinkServing(volumeMl: 400, abv: 0.07)])
        XCTAssertEqual(profile.palette.red, "#1F3A6E")
        XCTAssertEqual(profile.unitsToColors, UnitsToColors(yellow: 3, orange: 6))
        XCTAssertEqual(profile.locale, "cs_cz")
        XCTAssertEqual(profile.visibility, "private")
        XCTAssertEqual(profile.autoCloseHours, 12)
        XCTAssertEqual(profile.dayStartHour, 6)
    }

    func testMissingFieldsTakeTheirDefaults() throws {
        XCTAssertEqual(try decode("{}"), .default)
        XCTAssertEqual(WatchProfile.default.units, DrinkCatalog.defaultUnits)
        XCTAssertEqual(WatchProfile.default.palette, .classic)
        XCTAssertEqual(WatchProfile.default.unitsToColors, UnitsToColors(yellow: 5, orange: 10))
        XCTAssertNil(WatchProfile.default.locale)
        XCTAssertNil(WatchProfile.default.visibility)
        XCTAssertNil(WatchProfile.default.autoCloseHours)
        XCTAssertEqual(WatchProfile.default.dayStartHour, 0)
    }

    func testAMalformedFieldTakesOnlyItsOwnDefault() throws {
        let fields = [
            "units", "orders", "servings", "palette", "unitsToColors", "locale", "visibility",
            "autoCloseHours", "dayStartHour",
        ]
        for broken in fields {
            for value in ["null", "17", "[]"] {
                var parts = [
                    "units": #"{"beer": 2}"#,
                    "orders": #"{"day": ["wine"]}"#,
                    "servings": #"{"beer": {"volume_ml": 400, "abv": 0.07}}"#,
                    "palette": ##"{"green": "#111111", "yellow": "#222222", "orange": "#333333", "red": "#444444", "black": "#555555"}"##,
                    "unitsToColors": #"{"yellow": 3, "orange": 6}"#,
                    "locale": #""cs_cz""#,
                    "visibility": #""private""#,
                    "autoCloseHours": "12",
                    "dayStartHour": "4",
                ]
                parts[broken] = value
                let json = "{" + parts.map { "\"\($0.key)\": \($0.value)" }.joined(separator: ",") + "}"
                let profile = try decode(json)
                let label = "\(broken) = \(value)"
                XCTAssertEqual(profile.units, broken == "units" ? DrinkCatalog.defaultUnits : ["beer": 2], label)
                XCTAssertEqual(profile.orders, broken == "orders" ? [:] : ["day": ["wine"]], label)
                XCTAssertEqual(profile.servings.count, broken == "servings" ? 0 : 1, label)
                XCTAssertEqual(profile.palette.green, broken == "palette" ? "#3DA35D" : "#111111", label)
                XCTAssertEqual(profile.unitsToColors.yellow, broken == "unitsToColors" ? 5 : 3, label)
                XCTAssertEqual(profile.locale, broken == "locale" ? nil : "cs_cz", label)
                XCTAssertEqual(profile.visibility, broken == "visibility" ? nil : "private", label)
                let hours: Double? = broken == "autoCloseHours" ? (value == "17" ? 17 : nil) : 12
                XCTAssertEqual(profile.autoCloseHours, hours, label)
                XCTAssertEqual(profile.dayStartHour, broken == "dayStartHour" ? 0 : 4, label)
            }
        }
    }

    func testOneBadValueInAMapLeavesTheOthers() throws {
        let profile = try decode("""
        {
          "units": {"beer": 2, "wine": "one"},
          "orders": {"day": ["wine"], "night": [1, 2]},
          "servings": {
            "beer": {"volume_ml": 400, "abv": 0.07},
            "wine": {"volume_ml": 0, "abv": 0.12},
            "cocktail": {"volume_ml": 250, "abv": 12},
            "other": {"volume_ml": 100}
          },
          "palette": {"green": "green", "yellow": "#FFF", "orange": "#ABCDEF", "red": "#12345G", "black": 0}
        }
        """)
        XCTAssertEqual(profile.units, ["beer": 2])
        XCTAssertEqual(profile.orders, ["day": ["wine"]])
        XCTAssertEqual(
            profile.servings,
            ["beer": DrinkServing(volumeMl: 400, abv: 0.07)],
            "a serving the server would refuse never reaches the Add button"
        )
        var palette = WatchPalette.classic
        palette.orange = "#ABCDEF"
        XCTAssertEqual(profile.palette, palette)
    }

    func testAnEmptyUnitsMapIsAPhoneThatHasNotLoadedThem() throws {
        XCTAssertEqual(try decode(#"{"units": {}}"#).units, DrinkCatalog.defaultUnits)
    }

    func testAVisibilityTheServerWouldRefuseIsLeftOut() throws {
        XCTAssertEqual(try decode(#"{"visibility": "friends"}"#).visibility, "friends")
        XCTAssertNil(try decode(#"{"visibility": "everyone"}"#).visibility)
    }

    func testNoHoursAtAllMeansNothingClosesByItself() throws {
        XCTAssertNil(try decode(#"{"autoCloseHours": 0}"#).autoCloseHours)
        XCTAssertNil(try decode(#"{"autoCloseHours": "never"}"#).autoCloseHours)
        XCTAssertEqual(try decode(#"{"autoCloseHours": 1.5}"#).autoCloseHours, 1.5)
    }

    func testADayStartsAtAWholeHourUntilNoonOrAtMidnight() throws {
        for hour in 0 ... 12 {
            XCTAssertEqual(try decode("{\"dayStartHour\": \(hour)}").dayStartHour, hour)
        }
        for invalid in ["-1", "13", "5.5", "\"6\"", "true"] {
            XCTAssertEqual(try decode("{\"dayStartHour\": \(invalid)}").dayStartHour, 0, invalid)
        }
    }

    func testTheOldClassicColoursAreClassic() throws {
        let old = ##"{"green": "#008000", "yellow": "#FFFF00", "orange": "#FFA500", "red": "#FF0000", "black": "#000000"}"##
        XCTAssertEqual(try decode("{\"palette\": \(old)}").palette, .classic)
        XCTAssertEqual(try decode("{\"palette\": \(old.lowercased())}").palette, .classic)
        // One colour changed makes it the user's own.
        let own = old.replacingOccurrences(of: "#FF0000", with: "#FF0001")
        XCTAssertEqual(try decode("{\"palette\": \(own)}").palette.green, "#008000")
    }

    func testRoundTrip() throws {
        var profile = WatchProfile.default
        profile.units["beer"] = 1.25
        profile.orders = ["late": ["wine"]]
        profile.servings = ["wine": DrinkServing(volumeMl: 200, abv: 0.135)]
        profile.locale = "en"
        profile.visibility = "friends"
        profile.autoCloseHours = 6
        profile.dayStartHour = 4
        let data = try JSONEncoder().encode(profile)
        XCTAssertEqual(try JSONDecoder().decode(WatchProfile.self, from: data), profile)
        let object = try XCTUnwrap(try JSONSerialization.jsonObject(with: data) as? [String: Any])
        let servings = try XCTUnwrap(object["servings"] as? [String: [String: Double]])
        XCTAssertEqual(servings["wine"], ["volume_ml": 200, "abv": 0.135])
    }

    // MARK: - Factors

    func testAFactorMissingFromThePhonesMapIsZero() throws {
        let profile = try decode(#"{"units": {"beer": 1.2, "wine": -1}}"#)
        XCTAssertEqual(profile.factor(for: .beer), 1.2)
        XCTAssertEqual(profile.factor(for: .cocktail), 0)
        XCTAssertEqual(profile.factor(for: .wine), 0)
        XCTAssertEqual(WatchProfile.default.factor(for: .cocktail), 1.5)
    }

    // MARK: - The wheel

    func testTimeBucketsHaveThePhonesBoundaries() {
        let expected = [
            0: "night", 1: "late", 4: "late", 5: "day", 16: "day",
            17: "evening", 20: "evening", 21: "night", 23: "night",
        ]
        for (hour, bucket) in expected {
            XCTAssertEqual(WatchProfile.timeBucket(hour: hour), bucket, "\(hour):00")
        }
    }

    func testTheWheelFollowsTheHourTheSessionStartedAt() {
        var profile = WatchProfile.default
        profile.orders = ["day": ["wine"], "evening": ["cocktail"], "night": ["strong_shot"], "late": ["other"]]
        let expected: [(iso: String, top: DrinkKey)] = [
            ("2026-12-25T16:59:00+01:00", .wine),
            ("2026-12-25T17:00:00+01:00", .cocktail),
            ("2026-12-25T21:00:00+01:00", .strongShot),
            ("2026-12-26T00:59:00+01:00", .strongShot),
            ("2026-12-26T01:00:00+01:00", .other),
            ("2026-12-26T05:00:00+01:00", .wine),
        ]
        for row in expected {
            XCTAssertEqual(profile.wheelKeys(sessionStart: at(row.iso), timeZone: prague).first, row.top, row.iso)
        }
    }

    func testTheHourIsTheSessionsOwnAndKnowsDaylightSaving() {
        var profile = WatchProfile.default
        profile.orders = ["day": ["wine"], "evening": ["cocktail"], "night": ["strong_shot"], "late": ["other"]]
        // 15:30 UTC is 16:30 in Prague in winter and 17:30 in summer.
        XCTAssertEqual(profile.wheelKeys(sessionStart: at("2026-12-25T15:30:00Z"), timeZone: prague).first, .wine)
        XCTAssertEqual(profile.wheelKeys(sessionStart: at("2026-07-25T15:30:00Z"), timeZone: prague).first, .cocktail)
        // And half past midnight in Tokyo.
        let tokyo = TimeZone(identifier: "Asia/Tokyo")!
        XCTAssertEqual(profile.wheelKeys(sessionStart: at("2026-12-25T15:30:00Z"), timeZone: tokyo).first, .strongShot)
    }

    func testTheWheelDropsUnknownAndRepeatedTypesAndAddsTheMissingOnes() {
        var profile = WatchProfile.default
        profile.orders = ["evening": ["cocktail", "mead", "beer", "cocktail"]]
        XCTAssertEqual(
            profile.wheelKeys(sessionStart: at("2026-12-25T19:00:00+01:00"), timeZone: prague),
            [.cocktail, .beer, .wine, .smallBeer, .strongShot, .weakShot, .other]
        )
    }

    func testTheWheelLeavesOutWhatCountsNothing() {
        var profile = WatchProfile.default
        profile.units = ["beer": 0, "wine": 1, "other": 0.5]
        XCTAssertEqual(
            profile.wheelKeys(sessionStart: at("2026-12-25T19:00:00+01:00"), timeZone: prague),
            [.wine, .other]
        )
    }

    func testTheWheelIsNeverEmpty() {
        var profile = WatchProfile.default
        profile.units = ["beer": 0]
        profile.orders = ["evening": ["wine"]]
        let keys = profile.wheelKeys(sessionStart: at("2026-12-25T19:00:00+01:00"), timeZone: prague)
        XCTAssertEqual(keys.first, .wine)
        XCTAssertEqual(keys.count, DrinkKey.allCases.count)
    }

    // MARK: - Language

    func testLanguage() {
        XCTAssertEqual(WatchLanguage(phoneLocale: "en"), .en)
        XCTAssertEqual(WatchLanguage(phoneLocale: "cs_cz"), .cs)
        XCTAssertEqual(WatchLanguage(phoneLocale: "de"), .en)
        XCTAssertEqual(WatchLanguage(phoneLocale: nil), .device(Locale.preferredLanguages))

        XCTAssertEqual(WatchLanguage.device(["cs-CZ", "en-US"]), .cs)
        XCTAssertEqual(WatchLanguage.device(["en-GB", "cs-CZ"]), .en)
        XCTAssertEqual(WatchLanguage.device(["de-DE", "cs"]), .cs, "the first one the app speaks")
        XCTAssertEqual(WatchLanguage.device(["csb-PL"]), .en, "Kashubian isn't Czech")
        XCTAssertEqual(WatchLanguage.device([]), .en)
    }
}
