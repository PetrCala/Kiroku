import XCTest
@testable import KirokuWatchCore

/// The values are the phone's, so a change here has to be a change there first:
/// `DRINK_DEFAULTS` and `MAX_ALLOWED_UNITS` in `src/CONST.ts`,
/// `drinks_to_units` in `src/libs/actions/User.ts`.
final class DrinkCatalogTests: XCTestCase {
    func testDefaultServingsAndUnitsAreThePhones() {
        let expected: [(key: DrinkKey, ml: Double, abv: Double, units: Double)] = [
            (.smallBeer, 330, 0.05, 0.5),
            (.beer, 500, 0.05, 1),
            (.wine, 150, 0.12, 1),
            (.cocktail, 250, 0.10, 1.5),
            (.strongShot, 40, 0.40, 1),
            (.weakShot, 40, 0.20, 0.5),
            (.other, 200, 0.10, 1),
        ]
        XCTAssertEqual(Set(expected.map(\.key)), Set(DrinkKey.allCases))
        for row in expected {
            XCTAssertEqual(
                DrinkCatalog.defaultServing(for: row.key),
                DrinkServing(volumeMl: row.ml, abv: row.abv),
                row.key.rawValue
            )
            XCTAssertEqual(DrinkCatalog.defaultUnits[row.key.rawValue], row.units, row.key.rawValue)
        }
        XCTAssertEqual(DrinkCatalog.defaultUnits.count, DrinkKey.allCases.count)
        XCTAssertEqual(DrinkCatalog.maxUnits, 99)
    }

    func testDefaultOrderHasEveryTypeOnce() {
        XCTAssertEqual(
            DrinkCatalog.defaultOrder.map(\.rawValue),
            ["beer", "wine", "small_beer", "strong_shot", "cocktail", "weak_shot", "other"]
        )
        XCTAssertEqual(Set(DrinkCatalog.defaultOrder), Set(DrinkKey.allCases))
    }
}
