//
//  LogDrinkButtonTests.swift
//  Kiroku Watch AppTests
//
//  What the button in the Smart Stack and the control do with a tap, with a
//  stand-in for the app's model.
//

import XCTest
@testable import Kiroku_Watch_App

@MainActor
private final class FakeLogger: DrinkLogging {
    var outcome = DrinkLogOutcome.logged(key: .beer, drinkCount: 1, units: 1, startedSession: true)
    private(set) var asked: [DrinkKey?] = []
    private(set) var drains: [Double] = []

    func logDrinkFromOutside(_ key: DrinkKey?) -> DrinkLogOutcome {
        asked.append(key)
        return outcome
    }

    func drainQueue(upTo seconds: Double) async {
        drains.append(seconds)
    }
}

@MainActor
final class LogDrinkButtonTests: XCTestCase {
    private let logger = FakeLogger()
    private var previous: DrinkLogging?
    private let wine = GlanceState.Drink(key: .wine, name: "Wine")

    override func setUp() async throws {
        previous = DrinkLogCenter.logger
        DrinkLogCenter.logger = logger
    }

    override func tearDown() async throws {
        DrinkLogCenter.logger = previous
    }

    /// The drink on the button, not whatever Add would log by now.
    func testLogsTheDrinkOnTheButtonOnceAndLetsItLeave() async {
        let logged = await DrinkButtonAction.log(wine.key.rawValue)

        XCTAssertTrue(logged)
        XCTAssertEqual(logger.asked, [.wine])
        XCTAssertEqual(logger.drains, [DrinkButtonAction.drainSeconds])
    }

    func testSignedOutAsksForTheAppAndDoesNotWait() async {
        logger.outcome = .openApp
        let logged = await DrinkButtonAction.log(wine.key.rawValue)

        XCTAssertFalse(logged)
        XCTAssertEqual(logger.drains, [])
    }

    func testNobodyRegisteredAsksForTheApp() async {
        DrinkLogCenter.logger = nil
        let logged = await DrinkButtonAction.log(wine.key.rawValue)

        XCTAssertFalse(logged)
    }

    /// A button left from another version, or one that names no drink.
    func testUnknownOrMissingDrinkLogsNothing() async {
        for drink in ["cider", "", nil] {
            let logged = await DrinkButtonAction.log(drink)

            XCTAssertFalse(logged)
        }
        XCTAssertEqual(logger.asked, [])
    }

    /// One tap, one drink, and no question in between.
    func testBothIntentsLogTheDrinkOnce() async throws {
        _ = try await LogDrinkInAppIntent(wine).perform()
        XCTAssertEqual(logger.asked, [.wine])

        guard #available(watchOS 27.0, *) else {
            throw XCTSkip("The other one needs watchOS 27.")
        }
        _ = try await LogDrinkInBackgroundIntent(wine).perform()
        XCTAssertEqual(logger.asked, [.wine, .wine])
    }

    func testInAppIntentLogsNothingWhenSignedOut() async throws {
        logger.outcome = .openApp
        _ = try await LogDrinkInAppIntent(wine).perform()
        _ = try await LogDrinkInAppIntent(nil).perform()

        XCTAssertEqual(logger.asked, [.wine])
        XCTAssertEqual(logger.drains, [])
    }

    func testBackgroundIntentLogsNothingWhenSignedOut() async throws {
        guard #available(watchOS 27.0, *) else {
            throw XCTSkip("Needs watchOS 27.")
        }
        logger.outcome = .openApp
        // It asks the system to open the app, which only works for an intent the
        // system started: `DrinkButtonUITests` has it start one. Here nothing may
        // be logged.
        _ = try? await LogDrinkInBackgroundIntent(wine).perform()
        _ = try? await LogDrinkInBackgroundIntent(nil).perform()

        XCTAssertEqual(logger.asked, [.wine])
        XCTAssertEqual(logger.drains, [])
    }

    func testIntentsCarryTheDrink() {
        let inApp = LogDrinkInAppIntent(wine)

        XCTAssertEqual(inApp.drink, "wine")
        XCTAssertNil(LogDrinkInAppIntent(nil).drink)
        XCTAssertTrue(LogDrinkInAppIntent.openAppWhenRun)
        XCTAssertFalse(LogDrinkInAppIntent.isDiscoverable)
    }

    func testBackgroundIntentRunsInTheAppAndMayStayInTheBackground() throws {
        guard #available(watchOS 27.0, *) else {
            throw XCTSkip("Needs watchOS 27.")
        }
        let intent = LogDrinkInBackgroundIntent(wine)

        XCTAssertEqual(intent.drink, "wine")
        XCTAssertEqual(LogDrinkInBackgroundIntent.allowedExecutionTargets, .main)
        XCTAssertTrue(LogDrinkInBackgroundIntent.supportedModes.contains(.background))
        XCTAssertFalse(LogDrinkInBackgroundIntent.isDiscoverable)
    }
}
