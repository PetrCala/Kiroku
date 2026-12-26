import WatchKit
import XCTest
@testable import Kiroku_Watch_App

final class WatchStringsTests: XCTestCase {
    func testCzechCountsHaveThreeForms() {
        let units: [(Double, String)] = [
            (0, "jednotek"), (0.5, "jednotky"), (1, "jednotka"), (2, "jednotky"), (4, "jednotky"),
            (5, "jednotek"), (5.5, "jednotky"), (12, "jednotek"),
        ]
        for (count, word) in units {
            XCTAssertEqual(WatchStrings.cs.units(count), word, "\(count)")
        }
        XCTAssertEqual(WatchStrings.cs.drinks(1), "1 drink")
        XCTAssertEqual(WatchStrings.cs.drinks(3), "3 drinky")
        XCTAssertEqual(WatchStrings.cs.drinks(7), "7 drinků")
        XCTAssertEqual(WatchStrings.cs.refusedTitle(1), "Drink se neuložil")
        XCTAssertEqual(WatchStrings.cs.refusedTitle(3), "3 drinky se neuložily")
        XCTAssertEqual(WatchStrings.cs.refusedTitle(5), "5 drinků se neuložilo")
    }

    func testEnglishCounts() {
        XCTAssertEqual(WatchStrings.en.units(1), "unit")
        XCTAssertEqual(WatchStrings.en.units(0.5), "units")
        XCTAssertEqual(WatchStrings.en.drinks(1), "1 drink")
        XCTAssertEqual(WatchStrings.en.drinks(0), "0 drinks")
        XCTAssertEqual(WatchStrings.en.refusedTitle(1), "A drink wasn't saved")
    }

    func testServingsReadAsOnThePhone() {
        let serving = DrinkServing(volumeMl: 500, abv: 0.05)
        XCTAssertEqual(WatchStrings.en.serving(serving), "500 ml, 5%")
        XCTAssertEqual(WatchStrings.cs.serving(serving), "500 ml, 5 %")
        XCTAssertEqual(WatchStrings.en.serving(DrinkServing(volumeMl: 330, abv: 0.045)), "330 ml, 4.5%")
    }

    func testDurations() {
        XCTAssertEqual(WatchStrings.en.duration(35 * 60 + 59), "35m")
        XCTAssertEqual(WatchStrings.en.duration(4 * 3600 + 20 * 60), "4h 20m")
        XCTAssertEqual(WatchStrings.en.duration(-5), "0m")
        XCTAssertEqual(ClockText.elapsed(2 * 3600 + 3 * 60), "2:03")
    }

    func testATimeThatPassedIsSpokenInWords() {
        let time: TimeInterval = 2 * 3600 + 13 * 60
        let en = WatchStrings.en.spokenDuration(time)
        XCTAssertTrue(en.contains("2 hours") && en.contains("13 minutes"), en)
        let cs = WatchStrings.cs.spokenDuration(time)
        XCTAssertTrue(cs.contains("2 hodiny") && cs.contains("13 minut"), cs)
        XCTAssertEqual(WatchStrings.en.spokenDuration(60), "1 minute")
        XCTAssertEqual(WatchStrings.en.spokenDuration(5), "0 minutes")
    }

    func testMoreThanOneInAnEntryIsSaid() {
        func drink(_ count: Int) -> OwnDrink {
            OwnDrink(
                id: "a", key: .beer, count: count, date: Date(timeIntervalSince1970: 0),
                serving: DrinkServing(volumeMl: 500, abv: 0.05), isDefaultServing: true, source: "phone"
            )
        }
        XCTAssertEqual(WatchStrings.en.name(of: drink(1)), "Beer")
        XCTAssertEqual(WatchStrings.en.name(of: drink(2)), "Beer ×2")
        XCTAssertEqual(WatchStrings.cs.drinkRemoved(WatchStrings.cs.name(of: drink(3))), "Odebráno: Pivo ×3")
    }

    func testTimesAreInTheTimezoneOfTheSession() throws {
        let date = Date(timeIntervalSince1970: 1_798_235_640)
        XCTAssertEqual(ClockText.time(date, in: try XCTUnwrap(TimeZone(identifier: "Europe/Prague"))), "22:54")
        XCTAssertEqual(ClockText.time(date, in: try XCTUnwrap(TimeZone(identifier: "Asia/Tokyo"))), "06:54")
    }

    func testEveryDrinkHasANameInEveryLanguage() {
        for language in WatchLanguage.allCases {
            for drink in DrinkKey.allCases {
                XCTAssertNotNil(WatchStrings.of(language).drinkNames[drink], "\(drink) in \(language)")
            }
        }
    }

    // MARK: - What the texts are drawn with

    /// A missing font or picture is silent: the system's takes its place, or
    /// nothing does.
    func testTheFontsAndPicturesAreInTheApp() {
        for typeface in Typeface.allCases {
            XCTAssertNotNil(UIFont(name: typeface.rawValue, size: 12), typeface.rawValue)
        }
        for picture in Picture.allCases {
            XCTAssertNotNil(UIImage(named: picture.rawValue), picture.rawValue)
        }
    }

    func testAnEdgeShowsOnBlackAndOnlyWhereItIsNeeded() {
        XCTAssertEqual(Theme.add.edge(on: Theme.background), Theme.add)
        let navy = RGB(0x1F3A6E)
        let edge = navy.edge(on: Theme.background)
        XCTAssertNotEqual(edge, navy)
        XCTAssertGreaterThanOrEqual(edge.contrast(to: Theme.background), 3)
    }
}
