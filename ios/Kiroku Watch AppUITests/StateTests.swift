import XCTest

/// A picture of every state in docs/apple-watch.md §4.
@MainActor
final class StateTests: WatchUITestCase {
    func testFirstDrink() {
        launch("first-drink")
        expect("first-drink")
        expect("wheel")
        expect("start-empty")
        shoot("01-first-drink")
        shoot("metrics \(expect("metrics").label)")
    }

    func testLive() {
        launch("live")
        expect("units")
        expect("wheel")
        expect("last-drink")
        expect("undo")
        shoot("02-live")
    }

    func testDetails() {
        launch("live")
        openDetails()
        expect("end-session")
        shoot("03-details")
        app.swipeUp()
        shoot("03-details-scrolled")
    }

    func testDrink() {
        launch("live")
        openDetails()
        tap("drink-row-1")
        expect("remove-drink")
        expect("keep-drink")
        shoot("04-drink")
        tap("keep-drink")
        expect("session")
    }

    func testLiveWithNothingInIt() {
        launch("live-empty")
        expect("units")
        expect("wheel")
        shoot("05-live-empty")
        openDetails()
        expect("discard-session")
        shoot("05-live-empty-details")
        tap("discard-session")
        expect("confirm-discard")
        expect("keep-going")
        shoot("05-live-empty-discarding")
    }

    func testRemoved() {
        launch("live")
        tap("undo")
        expect("put-back")
        shoot("06-removed")
    }

    func testEnding() {
        launch("live")
        openDetails()
        tap("end-session")
        expect("confirm-end")
        expect("keep-going")
        shoot("07-ending")
    }

    func testEnded() {
        launch("live")
        openDetails()
        tap("end-session")
        tap("confirm-end")
        expect("summary")
        expect("done")
        shoot("08-ended")
    }

    func testEndedOnThePhone() {
        launch("ended-on-phone")
        expect("summary")
        shoot("09-ended-on-phone")
    }

    func testShared() {
        launch("shared")
        expect("units")
        shoot("10-shared")
        openDetails()
        expect("shared-note")
        XCTAssertFalse(element("end-session").exists)
        shoot("10-shared-details")
    }

    func testWaitingToBeSent() {
        launch("waiting")
        expect("units")
        expect("wheel")
        shoot("11-waiting")
        openDetails()
        XCTAssertFalse(element("phone-note").exists)
    }

    func testWaitingForThePhone() {
        launch("waiting-for-phone")
        expect("wheel")
        let value = expect("units").value as? String ?? ""
        XCTAssertTrue(value.contains("2 to send, Open Kiroku on your iPhone"), value)
        shoot("17-waiting-for-phone")
        openDetails()
        expect("end-session")
        expect("phone-note")
        shoot("17-waiting-for-phone-details")
    }

    func testRefused() {
        launch("refused")
        expect("refused")
        shoot("12-refused")
        tap("notice-ok")
        expect("wheel")
    }

    func testFull() {
        launch("full")
        let before = units
        tap("wheel")
        expect("full")
        shoot("13-full")
        tap("notice-ok")
        XCTAssertEqual(units, before)
    }

    func testSignedOut() {
        launch("signed-out")
        expect("signed-out")
        XCTAssertFalse(element("wheel").exists)
        shoot("14-signed-out")
    }

    func testLoading() {
        launch("loading")
        expect("loading")
        shoot("15-loading")
    }

    func testAlwaysOn() {
        launch("live", .alwaysOn)
        expect("units")
        expect("last-drink")
        XCTAssertFalse(element("undo").exists)
        shoot("16-always-on")
    }
}

/// The same screens where they are hardest to fit.
@MainActor
final class VariantTests: WatchUITestCase {
    func testCzechLogging() {
        launch("first-drink", .czech)
        expect("first-drink")
        shoot("20-czech-first-drink")
        launch("waiting", .czech)
        expect("units")
        shoot("21-czech-waiting")
        tap("undo")
        expect("put-back")
        shoot("22-czech-removed")
    }

    func testCzechWaitingForThePhone() {
        launch("waiting-for-phone", .czech)
        expect("units")
        shoot("28-czech-waiting-for-phone")
        openDetails()
        expect("phone-note")
        shoot("28-czech-waiting-for-phone-details")
    }

    func testCzechEnding() {
        launch("live", .czech)
        openDetails()
        shoot("23-czech-details")
        tap("end-session")
        expect("confirm-end")
        shoot("24-czech-ending")
        tap("confirm-end")
        expect("summary")
        shoot("25-czech-ended")
    }

    func testCzechMessages() {
        launch("signed-out", .czech)
        expect("signed-out")
        shoot("26-czech-signed-out")
        launch("refused", .czech)
        expect("refused")
        shoot("27-czech-refused")
    }

    func testLargestTextLogging() {
        launch("first-drink", .largestText)
        expect("first-drink")
        shoot("30-largest-first-drink")
        launch("waiting", .largestText)
        expect("units")
        shoot("31-largest-waiting")
        tap("undo")
        expect("put-back")
        shoot("32-largest-removed")
    }

    func testLargestTextEnding() {
        launch("live", .largestText)
        openDetails()
        shoot("33-largest-details")
        tap("end-session")
        expect("confirm-end")
        shoot("34-largest-ending")
        tap("confirm-end")
        expect("summary")
        shoot("35-largest-ended")
    }

    func testLargestTextMessages() {
        launch("signed-out", .largestText)
        expect("signed-out")
        shoot("36-largest-signed-out")
        launch("full", .largestText)
        tap("wheel")
        expect("full")
        shoot("37-largest-full")
    }

    func testLargestTextWaitingForThePhone() {
        launch("waiting-for-phone", .largestText, .czech)
        expect("units")
        shoot("42-largest-czech-waiting-for-phone")
        openDetails()
        scrollTo("phone-note")
        shoot("42-largest-czech-waiting-for-phone-details")
    }

    func testLargestTextInCzech() {
        launch("live", .largestText, .czech)
        expect("units")
        shoot("38-largest-czech-live")
        openDetails()
        shoot("39-largest-czech-details")
    }

    func testAnotherPalette() {
        launch("live", .oceanPalette)
        expect("units")
        shoot("40-ocean-live")
        openDetails()
        tap("end-session")
        tap("confirm-end")
        expect("summary")
        shoot("41-ocean-ended")
    }
}

/// The way `screenshots.yml` opens the app for the App Store picture.
@MainActor
final class StoreCaptureTests: WatchUITestCase {
    func testTheOldScreens() {
        app.launchArguments = ["-KirokuScreenshotMode"]
        app.launch()
        XCTAssertTrue(app.buttons["+"].waitForExistence(timeout: 15), "no counter")
        XCTAssertTrue(app.staticTexts["3"].exists, "the seeded drinks are missing")
        XCTAssertFalse(element("wheel").exists)
        // Laid over the counter while there is no credential.
        let note = app.staticTexts["Open Kiroku on your phone to reconnect."]
        waitUntil("the picture has the reconnect note on it") { !note.exists }
        shoot("60-store-capture-old")
    }

    func testTheRebuiltScreens() {
        app.launchArguments = ["-KirokuScreenshotMode", "-KirokuRebuild"]
        app.launch()
        expect("wheel")
        expect("last-drink")
        shoot("61-store-capture-rebuilt")
    }
}

/// The screens users have until the flag is on, used from start to end with a
/// phone that speaks off the main thread (`OldScreensFixture`). It does its last
/// step only once the server has had every kind of request.
final class OldScreensTests: WatchUITestCase {
    private func launchOldScreens(_ fixture: String) {
        app.launchArguments = ["-KirokuOldScreens", fixture, "-AppleLanguages", "(en)"]
        app.launch()
    }

    private func startSession() {
        let start = app.buttons.matching(NSPredicate(format: "label CONTAINS 'Tap to Start Session'")).firstMatch
        XCTAssertTrue(start.waitForExistence(timeout: 20), "no start screen")
        start.tap()
        expectCount(0)
    }

    private func expectCount(_ count: Int, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertTrue(app.staticTexts["\(count)"].waitForExistence(timeout: 15), "not \(count)", file: file, line: line)
    }

    /// Two up, one down.
    private func logOne() {
        app.buttons["+"].tap()
        expectCount(1)
        app.buttons["+"].tap()
        expectCount(2)
        app.buttons["-"].tap()
        expectCount(1)
    }

    /// The buttons are on the page to the left.
    private func choose(_ button: String) {
        app.swipeRight()
        let button = app.buttons[button]
        waitUntil("no \(button)") { button.exists && button.isHittable }
        button.tap()
    }

    func testASessionWrittenAsOps() {
        launchOldScreens("schema-2")
        startSession()
        logOne()
        shoot("62-old-session")
        choose("Save")

        startSession()
        app.buttons["+"].tap()
        expectCount(1)
        choose("Discard")

        // The phone's own session, with two beers that aren't the watch's to take back.
        expectCount(2)
        app.buttons["+"].tap()
        expectCount(3)
        app.buttons["-"].tap()
        expectCount(2)
        app.buttons["-"].tap()
        RunLoop.current.run(until: Date().addingTimeInterval(1))
        expectCount(2)
        XCTAssertEqual(app.state, .runningForeground)
    }

    func testASessionWrittenWhole() {
        launchOldScreens("legacy")
        startSession()
        logOne()
        // Longer than the wait before the drinks go out.
        RunLoop.current.run(until: Date().addingTimeInterval(4))
        choose("Save")

        startSession()
        app.buttons["+"].tap()
        expectCount(1)
        choose("Discard")

        XCTAssertTrue(app.staticTexts["Open Kiroku on your phone to reconnect."].waitForExistence(timeout: 15))
        // The same words are laid over a session that is still there.
        waitUntil("the session is still there") {
            !self.app.buttons["Discard"].exists && !self.app.activityIndicators.firstMatch.exists
        }
        shoot("63-old-signed-out")
        XCTAssertEqual(app.state, .runningForeground)
    }
}
