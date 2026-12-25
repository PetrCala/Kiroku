//
//  DrinkButtonUITests.swift
//  Kiroku Watch AppUITests
//
//  The half of the drink button that only the system can show: it runs the
//  intent as for a tap in the Smart Stack, and the app has to come forward when
//  there was nothing to log.
//

import AppIntentsTesting
import XCTest

@available(watchOS 27.0, *)
final class DrinkButtonUITests: XCTestCase {
    /// The drink is one the app doesn't know, so nothing gets logged even on a
    /// simulator where somebody is signed in.
    @MainActor
    func testAppOpensWhenNothingCouldBeLogged() async throws {
        let app = XCUIApplication()
        app.launch()
        app.terminate()
        XCTAssertTrue(app.wait(for: .notRunning, timeout: 10))

        let intents = IntentDefinitions(bundleIdentifier: "com.kiroku.app.watchkitapp").intents
        _ = try await intents["LogDrinkInBackgroundIntent"].makeIntent(drink: "cider").run()

        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 20))
    }
}
