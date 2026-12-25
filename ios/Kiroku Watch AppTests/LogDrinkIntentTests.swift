//
//  LogDrinkIntentTests.swift
//  Kiroku Watch AppTests
//
//  "Log a drink" from Siri, Shortcuts and the Action button: what it asks the
//  app's model for, what it answers, and when it logs nothing and opens the app.
//

import AppIntents
import XCTest
@testable import Kiroku_Watch_App

/// Stands in for the app's model and writes down what it was asked.
@MainActor
private final class FakeLogger: DrinkLogging {
    enum Call: Equatable {
        case log(DrinkKey?)
        case drain(Double)
    }

    private(set) var calls: [Call] = []

    /// Set at the end of the drain, so a caller that doesn't wait is caught.
    private(set) var hasDrained = false

    private let outcome: DrinkLogOutcome

    init(_ outcome: DrinkLogOutcome) {
        self.outcome = outcome
    }

    func logDrinkFromOutside(_ key: DrinkKey?) -> DrinkLogOutcome {
        calls.append(.log(key))
        return outcome
    }

    func drainQueue(upTo seconds: Double) async {
        calls.append(.drain(seconds))
        try? await Task.sleep(nanoseconds: 20_000_000)
        hasDrained = true
    }
}

@MainActor
final class LogDrinkIntentTests: XCTestCase {
    private let english = Locale(identifier: "en")
    private let czech = Locale(identifier: "cs")

    /// Runs `body` with `logger` registered, and puts the app's own back after.
    private func withLogger(_ logger: DrinkLogging?, _ body: () async throws -> Void) async rethrows {
        let registered = DrinkLogCenter.logger
        DrinkLogCenter.logger = logger
        defer { DrinkLogCenter.logger = registered }
        try await body()
    }

    // MARK: - Logging

    func testWithoutATypeTheModelDecidesWhatIsLogged() async {
        let logger = FakeLogger(.logged(key: .wine, drinkCount: 3, units: 2.5, startedSession: false))

        let reply = await LogDrinkIntent.log(nil, with: logger)

        XCTAssertEqual(logger.calls.first, .log(nil))
        XCTAssertEqual(reply, LogDrinkReply.text(for: .logged(key: .wine, drinkCount: 3, units: 2.5, startedSession: false)))
    }

    func testANamedTypeReachesTheModel() async {
        for key in DrinkKey.allCases {
            let logger = FakeLogger(.logged(key: key, drinkCount: 1, units: 2.5, startedSession: true))
            _ = await LogDrinkIntent.log(DrinkChoice(key), with: logger)
            XCTAssertEqual(logger.calls.first, .log(key))
        }
    }

    func testTheAnswerWaitsForTheQueue() async {
        let logger = FakeLogger(.logged(key: .beer, drinkCount: 2, units: 2.5, startedSession: false))

        _ = await LogDrinkIntent.log(.beer, with: logger)

        XCTAssertEqual(logger.calls, [.log(.beer), .drain(LogDrinkIntent.drainSeconds)])
        XCTAssertTrue(logger.hasDrained)
    }

    // MARK: - Not logging

    func testAModelThatCannotLogGivesNoAnswerAndNoWait() async {
        let logger = FakeLogger(.openApp)

        let reply = await LogDrinkIntent.log(.beer, with: logger)

        XCTAssertNil(reply)
        XCTAssertEqual(logger.calls, [.log(.beer)])
    }

    func testWithNobodyRegisteredThereIsNoAnswer() async {
        let reply = await LogDrinkIntent.log(nil, with: nil)
        XCTAssertNil(reply)
    }

    // MARK: - The whole intent

    func testPerformLogsOnceThroughTheRegisteredModel() async throws {
        let logger = FakeLogger(.logged(key: .cocktail, drinkCount: 4, units: 2.5, startedSession: false))

        try await withLogger(logger) {
            _ = try await LogDrinkIntent(drink: .cocktail).perform()
        }

        XCTAssertEqual(logger.calls, [.log(.cocktail), .drain(LogDrinkIntent.drainSeconds)])
    }

    func testOnlyALoggedDrinkEndsWithAnAnswer() {
        XCTAssertEqual(LogDrinkIntent.ending(after: "Logged a beer.", canOpenApp: true), .say("Logged a beer."))
        XCTAssertEqual(LogDrinkIntent.ending(after: nil, canOpenApp: true), .openApp)
        XCTAssertEqual(LogDrinkIntent.ending(after: nil, canOpenApp: false), .sayNothingWasLogged)
    }

    /// Signed out, switched off, or nobody registered yet. Whether the system
    /// can open the app from a test is its own business, so both ways out are
    /// allowed: the error that opens it, or the sentence that nothing was
    /// logged. Neither may sound like a logged drink.
    func testPerformNeverReportsADrinkThatWasNotLogged() async {
        let refusing = FakeLogger(.openApp)
        for logger in [refusing, nil] {
            await withLogger(logger) {
                do {
                    let result = String(reflecting: try await LogDrinkIntent(drink: .beer).perform())
                    XCTAssertTrue(result.contains("Nothing was logged"), result)
                    XCTAssertFalse(result.contains("Logged a"), result)
                } catch {
                    XCTAssertTrue(error is AppIntentError, "\(error)")
                }
            }
        }
        // Asked once, and not made to wait for a queue nothing was put in.
        XCTAssertEqual(refusing.calls, [.log(.beer)])
    }

    // MARK: - Drink types

    func testEveryDrinkKeyHasAChoiceAndBack() {
        XCTAssertEqual(DrinkChoice.allCases.count, DrinkKey.allCases.count)
        for key in DrinkKey.allCases {
            XCTAssertEqual(DrinkChoice(key).key, key)
            // Shortcuts people build store the raw value.
            XCTAssertEqual(DrinkChoice(key).rawValue, key.rawValue)
            XCTAssertNotNil(DrinkChoice.caseDisplayRepresentations[DrinkChoice(key)])
        }
    }

    // MARK: - Words

    private func answer(_ key: DrinkKey, units: Double, started: Bool = false, in locale: Locale) -> String? {
        // A drink count unlike any figure here, so that it can't pass for the units.
        let outcome = DrinkLogOutcome.logged(key: key, drinkCount: 77, units: units, startedSession: started)
        return LogDrinkReply.text(for: outcome, locale: locale)
    }

    func testTheAnswerSaysWhatWasLoggedAndTheUnits() {
        XCTAssertEqual(answer(.beer, units: 4.5, in: english), "Logged a beer. That's 4.5 units this session.")
        XCTAssertEqual(answer(.smallBeer, units: 1, in: english), "Logged a small beer. That's 1 unit this session.")
        XCTAssertEqual(answer(.wine, units: 4, in: english), "Logged a wine. That's 4 units this session.")
        XCTAssertEqual(answer(.other, units: 0, in: english), "Logged a drink. That's 0 units this session.")
    }

    func testTheAnswerSaysThatASessionStarted() {
        XCTAssertEqual(
            answer(.wine, units: 1, started: true, in: english),
            "Logged a wine. A new session has started, 1 unit so far."
        )
        XCTAssertEqual(
            answer(.wine, units: 1.5, started: true, in: english),
            "Logged a wine. A new session has started, 1.5 units so far."
        )
        XCTAssertEqual(
            answer(.wine, units: 1, started: true, in: czech),
            "Víno je zapsané. Začala nová relace, zatím 1 jednotka."
        )
        XCTAssertEqual(
            answer(.wine, units: 1.5, started: true, in: czech),
            "Víno je zapsané. Začala nová relace, zatím 1.5 jednotky."
        )
    }

    /// The forms of `pluralizeCzech` on the phone, in the case the sentence needs.
    func testCzechCountsInItsOwnForms() {
        let expected: [(Double, String)] = [
            (0, "0 jednotek"), (1, "1 jednotku"), (2, "2 jednotky"), (4, "4 jednotky"),
            (5, "5 jednotek"), (22, "22 jednotek"), (0.5, "0.5 jednotky"), (14.5, "14.5 jednotky"),
        ]
        for (units, words) in expected {
            XCTAssertEqual(
                answer(.strongShot, units: units, in: czech),
                "Velký panák je zapsaný. V relaci máte \(words)."
            )
        }
    }

    func testTheFigureIsPrintedLikeOnThePhone() {
        XCTAssertEqual(answer(.beer, units: 2.25, in: english), "Logged a beer. That's 2.25 units this session.")
        // A sum of tenths is not exact, and must not be read out digit by digit.
        XCTAssertEqual(answer(.beer, units: 0.1 + 0.2, in: english), "Logged a beer. That's 0.3 units this session.")
        XCTAssertEqual(answer(.beer, units: 2.999_999_9, in: english), "Logged a beer. That's 3 units this session.")
    }

    func testEveryTypeIsNamedInBothLanguages() {
        for locale in [english, czech] {
            let answers = DrinkKey.allCases.compactMap {
                LogDrinkReply.text(for: .logged(key: $0, drinkCount: 2, units: 2.5, startedSession: false), locale: locale)
            }
            XCTAssertEqual(Set(answers).count, DrinkKey.allCases.count)
        }
    }

    func testNothingLoggedHasNoWords() {
        XCTAssertNil(LogDrinkReply.text(for: .openApp))
    }
}

/// The states the app reports for the watch face and the Smart Stack.
@MainActor
final class GlanceCenterTests: XCTestCase {
    private var received: [GlanceState] = []

    /// A state nobody else has published in this process.
    private func freshState() -> GlanceState {
        GlanceState(
            canLog: true,
            live: .init(
                startedAt: Date(),
                unitsFigure: UUID().uuidString,
                unitsWord: "units",
                scaleStep: 1,
                scaleColor: "#FFFF00"
            )
        )
    }

    private func recording(_ body: () -> Void) {
        let registered = GlanceCenter.onChange
        GlanceCenter.onChange = { self.received.append($0) }
        body()
        GlanceCenter.onChange = registered
    }

    func testANewStateIsHandedOnAndAnUnchangedOneIsDropped() {
        let first = freshState()
        let second = freshState()

        recording {
            GlanceCenter.publish(first)
            GlanceCenter.publish(first)
            GlanceCenter.publish(second)
            GlanceCenter.publish(second)
            GlanceCenter.publish(first)
        }

        XCTAssertEqual(received, [first, second, first])
        XCTAssertEqual(GlanceCenter.state, first)
    }

    func testAStateIsRememberedWithNobodyListening() {
        let registered = GlanceCenter.onChange
        GlanceCenter.onChange = nil
        defer { GlanceCenter.onChange = registered }

        let state = freshState()
        GlanceCenter.publish(state)

        XCTAssertEqual(GlanceCenter.state, state)
    }
}
