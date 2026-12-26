import XCTest

/// The main ways through the app, by touch and by crown.
@MainActor
final class FlowTests: WatchUITestCase {
    func testTheFirstDrinkStartsTheSessionAndTheNextTapLogsTheSame() {
        launch("first-drink")
        let chosen = drink
        tap("wheel")
        expect("last-drink")
        let first = units
        XCTAssertEqual(drink, chosen)
        shoot("50-first-drink-logged")

        tap("wheel")
        waitUntil("the second tap logged nothing") { self.units != first }
        XCTAssertEqual(drink, chosen)
    }

    func testStartingWithoutADrink() {
        launch("first-drink")
        tap("start-empty")
        expect("units")
        XCTAssertFalse(element("last-drink").exists)
        openDetails()
        tap("discard-session")
        tap("keep-going")
        expect("session")
        tap("discard-session")
        tap("confirm-discard")
        expect("first-drink")
    }

    func testTheCrownTurnsTheWheelAndLogsNothing() {
        launch("live")
        let before = (drink: drink, units: units)
        turnCrown(from: before.drink)
        XCTAssertEqual(units, before.units)
        shoot("51-turned-by-crown")

        let chosen = drink
        tap("wheel")
        waitUntil("the tap logged nothing") { self.units != before.units }
        XCTAssertEqual(drink, chosen)
        shoot("52-logged-after-turning")
    }

    func testAFingerTurnsTheWheelAndLogsNothing() {
        launch("live")
        let before = (drink: drink, units: units)
        element("wheel").swipeUp()
        waitUntil("the swipe didn't turn the wheel") { self.drink != before.drink }
        XCTAssertEqual(units, before.units)

        let turned = drink
        element("wheel").coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.08)).tap()
        waitUntil("a tap on the drink above didn't turn to it") { self.drink != turned }
        XCTAssertEqual(units, before.units)
    }

    func testTakingBackAndPuttingBack() {
        launch("live")
        let before = units
        tap("undo")
        expect("put-back")
        waitUntil("nothing was taken back") { self.units != before }

        tap("put-back")
        waitUntil("nothing was put back") { self.units == before }
        expect("undo")
        expectGone("put-back")
    }

    func testRemovingADrinkOnDetails() {
        launch("live")
        let before = units
        openDetails()
        tap("drink-row-2")
        tap("remove-drink")
        expectGone("remove-drink")
        shoot("53-details-after-removing")
        app.swipeRight()
        expect("wheel")
        XCTAssertNotEqual(units, before)
        expect("put-back")
    }

    func testEnding() {
        launch("live")
        openDetails()
        tap("end-session")
        tap("keep-going")
        expect("session")
        tap("end-session")
        tap("confirm-end")
        expect("summary")
        tap("done")
        expect("first-drink")
    }

    func testPagingFromOnTopOfTheWheel() {
        launch("live")
        let before = (drink: drink, units: units)
        element("wheel").swipeLeft()
        expect("session")
        expectGone("wheel")
        app.swipeRight()
        expect("wheel")
        XCTAssertEqual(units, before.units, "the swipe logged a drink")
        XCTAssertEqual(drink, before.drink, "the swipe turned the wheel")

        // The crown is the wheel's again.
        turnCrown(from: before.drink)
        XCTAssertEqual(units, before.units)
    }

    func testPagingFromTheLastDrink() {
        launch("live")
        let before = units
        element("last-drink").swipeLeft()
        expect("session")
        app.swipeRight()
        expect("wheel")
        XCTAssertEqual(units, before, "the swipe took a drink back")
    }

    /// How far a finger goes that means neither a tap nor a whole turn.
    func testAShortFlickLogsNothing() {
        launch("live")
        let before = units
        let middle = element("wheel").coordinate(withNormalizedOffset: CGVector(dx: 0.4, dy: 0.5))
        for move in [CGVector(dx: 0, dy: -20), CGVector(dx: 0, dy: 20), CGVector(dx: 30, dy: 0)] {
            middle.press(forDuration: 0.05, thenDragTo: middle.withOffset(move), withVelocity: 200, thenHoldForDuration: 0)
            RunLoop.current.run(until: Date().addingTimeInterval(1))
            XCTAssertEqual(units, before, "\(move) logged a drink")
        }
    }

    func testTheCrownComesBackAfterAQuestion() {
        launch("full")
        let before = drink
        tap("wheel")
        tap("notice-ok")
        expect("wheel")
        turnCrown(from: before)
    }

    /// The crown moves in uneven steps on a simulator, so it is turned until
    /// the drink is another one.
    private func turnCrown(from before: String, file: StaticString = #filePath, line: UInt = #line) {
        // The wheel asks for the crown when it comes to the front.
        RunLoop.current.run(until: Date().addingTimeInterval(1))
        for _ in 0 ..< 4 where drink == before {
            XCUIDevice.shared.rotateDigitalCrown(delta: -0.25, velocity: .default)
            RunLoop.current.run(until: Date().addingTimeInterval(0.7))
        }
        XCTAssertNotEqual(drink, before, "the crown didn't turn the wheel", file: file, line: line)
    }
}
