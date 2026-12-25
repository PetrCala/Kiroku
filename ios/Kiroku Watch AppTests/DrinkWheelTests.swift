import XCTest
@testable import Kiroku_Watch_App

final class DrinkWheelTests: XCTestCase {
    private let keys: [DrinkKey] = [.beer, .wine, .cocktail, .strongShot, .weakShot, .smallBeer, .other]

    func testItGoesRoundInBothDirections() {
        let wheel = DrinkWheel(keys: keys)
        XCTAssertEqual(wheel.key(at: 0), .beer)
        XCTAssertEqual(wheel.key(at: 7), .beer)
        XCTAssertEqual(wheel.key(at: -1), .other)
        XCTAssertEqual(wheel.key(at: -15), .other)
        XCTAssertEqual(wheel.key(at: 700), .beer)
    }

    func testItSelectsTheShorterWay() {
        var wheel = DrinkWheel(keys: keys)
        wheel.select(.other)
        XCTAssertEqual(wheel.position, -1)
        wheel.select(.wine)
        XCTAssertEqual(wheel.position, 1)
        wheel.turn(to: 13)
        wheel.select(.beer)
        XCTAssertEqual(wheel.position, 14)
        XCTAssertEqual(wheel.selected, .beer)
    }

    func testAnotherOrderKeepsTheDrinkInTheMiddle() {
        var wheel = DrinkWheel(keys: keys)
        wheel.select(.cocktail)
        wheel.replaceKeys([.other, .cocktail, .beer])
        XCTAssertEqual(wheel.selected, .cocktail)
        wheel.replaceKeys([])
        XCTAssertEqual(wheel.keys.count, 3)
    }

    func testADrinkThatIsNotOnItChangesNothing() {
        var wheel = DrinkWheel(keys: [.beer, .wine])
        wheel.select(.other)
        XCTAssertEqual(wheel.selected, .beer)
        XCTAssertFalse(DrinkWheel(keys: []).keys.isEmpty)
    }
}
