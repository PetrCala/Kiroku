//
//  GlancePublisherTests.swift
//  Kiroku Watch AppTests
//
//  When a published state reaches the widgets, and when it costs a redraw.
//

import WatchKit
import XCTest
@testable import Kiroku_Watch_App

/// The store and the system's side, as the publisher sees them.
@MainActor
private final class FakeWidgets {
    var stored: GlanceStore.Reading = .empty
    var refusesToSave = false
    var appIsActive = true
    var now = Date(timeIntervalSince1970: 1_800_000_000)
    private(set) var saves: [GlanceState] = []
    private(set) var redraws = 0

    func publisher(settle: Duration = .milliseconds(50)) -> GlancePublisher {
        GlancePublisher(
            read: { self.stored },
            save: { record in
                guard !self.refusesToSave else {
                    return false
                }
                self.stored = .found(record)
                self.saves.append(record.state)
                return true
            },
            redraw: { self.redraws += 1 },
            now: { self.now },
            isActive: { self.appIsActive },
            settle: settle
        )
    }
}

@MainActor
final class GlancePublisherTests: XCTestCase {
    private let widgets = FakeWidgets()
    private var onChange: ((GlanceState) -> Void)?
    private let beer = GlanceState.Drink(key: .beer, name: "Beer")
    private let wine = GlanceState.Drink(key: .wine, name: "Wine")
    private let cocktail = GlanceState.Drink(key: .cocktail, name: "Cocktail")

    override func setUp() async throws {
        onChange = GlanceCenter.onChange
    }

    override func tearDown() async throws {
        GlanceCenter.onChange = onChange
    }

    private func running(_ figure: String, next: GlanceState.Drink) -> GlanceState {
        GlanceState(
            canLog: true,
            live: GlanceState.Live(
                startedAt: Date(timeIntervalSince1970: 1_799_990_000),
                unitsFigure: figure,
                unitsWord: "units",
                scaleStep: 1,
                scaleColor: "#FFD21F"
            ),
            next: next
        )
    }

    private func pass(_ minutes: Double) {
        widgets.now += minutes * 60
    }

    // MARK: - Reaching the store

    /// The model may be first in `KirokuApp.init`.
    func testStateReportedBeforeStartReachesTheStore() {
        let publisher = widgets.publisher()
        GlanceCenter.onChange = nil
        let state = running(UUID().uuidString, next: beer)
        GlanceCenter.publish(state)
        XCTAssertEqual(widgets.saves, [])

        publisher.start()

        XCTAssertEqual(widgets.saves, [state])
        XCTAssertEqual(widgets.redraws, 1)
    }

    func testColdLaunchWithTheStoredStateCostsNothing() {
        let state = running("4.5", next: beer)
        widgets.stored = .found(GlanceRecord(state: state, writtenAt: widgets.now))
        pass(5)

        widgets.publisher().receive(state)

        XCTAssertEqual(widgets.saves, [])
        XCTAssertEqual(widgets.redraws, 0)
    }

    /// What the widgets were drawn from isn't known, so they can't be trusted.
    func testUnreadableStoreIsWrittenAndRedrawnEvenForALauncher() {
        widgets.stored = .unreadable
        widgets.publisher().receive(.launcher)

        XCTAssertEqual(widgets.saves, [.launcher])
        XCTAssertEqual(widgets.redraws, 1)
    }

    /// Everything below calls the publisher directly. This is what makes the
    /// system's side call it.
    func testStartListensForTheAppComingBackAndLeaving() async throws {
        let publisher = widgets.publisher(settle: .seconds(60))
        publisher.start()
        publisher.receive(running("4.5", next: beer))

        publisher.receive(running("4.5", next: wine))
        XCTAssertEqual(widgets.saves.last, running("4.5", next: beer))
        try await post(WKApplication.willResignActiveNotification)
        XCTAssertEqual(widgets.saves.last, running("4.5", next: wine))

        let saves = widgets.saves.count
        pass(11)
        try await post(WKApplication.didBecomeActiveNotification)
        XCTAssertEqual(widgets.saves.count, saves + 1)

        // Nothing new to write, but a widget added in the meantime has to be drawn.
        let redraws = widgets.redraws
        try await post(WKApplication.didBecomeActiveNotification)
        XCTAssertEqual(widgets.saves.count, saves + 1)
        XCTAssertEqual(widgets.redraws, redraws + 1)
    }

    private func post(_ name: Notification.Name) async throws {
        NotificationCenter.default.post(name: name, object: nil)
        try await Task.sleep(for: .milliseconds(100))
    }

    // MARK: - The same state again

    func testRunningSessionGetsItsSixHoursAgainWhenTheAppComesBack() {
        let publisher = widgets.publisher()
        let state = running("4.5", next: beer)
        publisher.receive(state)

        pass(9)
        publisher.refresh()
        XCTAssertEqual(widgets.saves.count, 1)

        pass(2)
        publisher.refresh()
        XCTAssertEqual(widgets.saves, [state, state])
        XCTAssertEqual(widgets.redraws, 2)
    }

    /// Without a session there is nothing that could go stale.
    func testNoSessionIsWrittenAgainButNotRedrawn() {
        let publisher = widgets.publisher()
        publisher.receive(GlanceState(canLog: true, next: beer))

        pass(60)
        publisher.refresh()

        XCTAssertEqual(widgets.saves.count, 2)
        XCTAssertEqual(widgets.redraws, 1)
    }

    func testFailedSaveIsTriedAgainWhenTheAppComesBack() {
        let publisher = widgets.publisher()
        let state = running("4.5", next: beer)
        widgets.refusesToSave = true
        publisher.receive(state)
        XCTAssertEqual(widgets.redraws, 0)

        widgets.refusesToSave = false
        publisher.refresh()

        XCTAssertEqual(widgets.saves, [state])
        XCTAssertEqual(widgets.redraws, 1)
    }

    func testClockSetBackWritesAgain() {
        let publisher = widgets.publisher()
        publisher.receive(running("4.5", next: beer))

        pass(-24 * 60)
        publisher.refresh()

        XCTAssertEqual(widgets.saves.count, 2)
        XCTAssertEqual(widgets.redraws, 2)
    }

    // MARK: - The drink wheel

    func testTurningTheWheelWritesOnlyTheDrinkItStopsAt() async throws {
        let publisher = widgets.publisher()
        publisher.receive(running("4.5", next: beer))
        publisher.receive(running("4.5", next: wine))
        publisher.receive(running("4.5", next: cocktail))
        XCTAssertEqual(widgets.saves.count, 1)

        try await Task.sleep(for: .milliseconds(400))

        XCTAssertEqual(widgets.saves, [running("4.5", next: beer), running("4.5", next: cocktail)])
        XCTAssertEqual(widgets.redraws, 2)
    }

    func testDrinkLoggedAfterATurnIsNotHeldBackNorOverwritten() async throws {
        let publisher = widgets.publisher()
        publisher.receive(running("4.5", next: beer))
        publisher.receive(running("4.5", next: wine))
        publisher.receive(running("6", next: wine))
        XCTAssertEqual(widgets.saves, [running("4.5", next: beer), running("6", next: wine)])

        try await Task.sleep(for: .milliseconds(400))

        XCTAssertEqual(widgets.saves.count, 2)
        XCTAssertEqual(widgets.redraws, 2)
    }

    func testSigningOutDuringATurnIsImmediate() {
        let publisher = widgets.publisher(settle: .seconds(60))
        publisher.receive(running("4.5", next: beer))
        publisher.receive(running("4.5", next: wine))
        publisher.receive(.launcher)

        XCTAssertEqual(widgets.saves.last, .launcher)
    }

    /// The phone can send another language or drink order while the app sleeps.
    func testAnotherDrinkInTheBackgroundIsWrittenAtOnce() {
        let publisher = widgets.publisher(settle: .seconds(60))
        publisher.receive(running("4.5", next: beer))
        widgets.appIsActive = false
        publisher.receive(running("4.5", next: wine))

        XCTAssertEqual(widgets.saves, [running("4.5", next: beer), running("4.5", next: wine)])
    }

    func testWristDownWritesWhatTheWheelStoppedAt() {
        let publisher = widgets.publisher(settle: .seconds(60))
        publisher.receive(running("4.5", next: beer))
        publisher.receive(running("4.5", next: wine))
        publisher.settleNow()
        publisher.settleNow()

        XCTAssertEqual(widgets.saves, [running("4.5", next: beer), running("4.5", next: wine)])
    }
}
