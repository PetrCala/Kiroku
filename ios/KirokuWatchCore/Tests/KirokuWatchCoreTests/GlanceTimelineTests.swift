import XCTest
@testable import KirokuWatchCore

/// What the widgets show and until when (docs/apple-watch-glance.md, section 2).
final class GlanceTimelineTests: XCTestCase {
    private let now = Date(timeIntervalSince1970: 1_800_000_000)
    private let hour: TimeInterval = 60 * 60
    private let beer = GlanceState.Drink(key: .beer, name: "Beer")

    private func live() -> GlanceState.Live {
        GlanceState.Live(
            startedAt: now.addingTimeInterval(-2 * hour),
            unitsFigure: "4.5",
            unitsWord: "units",
            scaleStep: 1,
            scaleColor: "#FFD21F"
        )
    }

    private func timeline(_ state: GlanceState, writtenAgo: TimeInterval = 0) -> GlanceTimeline {
        GlanceTimeline(record: GlanceRecord(state: state, writtenAt: now.addingTimeInterval(-writtenAgo)), now: now)
    }

    func testNothingStoredIsALauncher() {
        let timeline = GlanceTimeline(record: nil, now: now)

        XCTAssertEqual(timeline.steps, [.init(date: now, content: .launcher)])
        XCTAssertNil(timeline.relevantInterval)
    }

    /// Signed out while a session was running: neither its numbers nor a button
    /// that logs may stay on the wrist.
    func testSignedOutIsALauncherWhateverElseIsStored() {
        let timeline = timeline(GlanceState(canLog: false, live: live(), next: beer))

        XCTAssertEqual(timeline.steps, [.init(date: now, content: .launcher)])
        XCTAssertNil(timeline.steps[0].content.next)
        XCTAssertNil(timeline.relevantInterval)
    }

    func testNoSessionOffersTheNextDrinkAndAsksForNoAttention() {
        let timeline = timeline(GlanceState(canLog: true, next: beer))

        XCTAssertEqual(timeline.steps, [.init(date: now, content: .idle(next: beer))])
        XCTAssertNil(timeline.relevantInterval)
    }

    func testRunningSessionLeavesTheWristSixHoursAfterTheLastWord() {
        let timeline = timeline(GlanceState(canLog: true, live: live(), next: beer), writtenAgo: hour)
        let end = now.addingTimeInterval(5 * hour)

        XCTAssertEqual(timeline.steps, [
            .init(date: now, content: .running(live(), next: beer)),
            .init(date: end, content: .idle(next: beer)),
        ])
        XCTAssertEqual(timeline.relevantInterval, DateInterval(start: now, end: end))
    }

    func testRunningSessionWithNoWordForSixHoursIsNotShown() {
        let timeline = timeline(GlanceState(canLog: true, live: live(), next: beer), writtenAgo: 6 * hour)

        XCTAssertEqual(timeline.steps, [.init(date: now, content: .idle(next: beer))])
        XCTAssertNil(timeline.relevantInterval)
    }

    /// The clock was set back a day after the record was written.
    func testNumbersFromTheFutureAreNotShown() {
        let timeline = timeline(GlanceState(canLog: true, live: live(), next: beer), writtenAgo: -24 * hour)

        XCTAssertEqual(timeline.steps, [.init(date: now, content: .idle(next: beer))])
        XCTAssertNil(timeline.relevantInterval)
    }

    func testAClockCorrectedByASecondChangesNothing() {
        let timeline = timeline(GlanceState(canLog: true, live: live(), next: beer), writtenAgo: -1)

        XCTAssertEqual(timeline.steps.first?.content, .running(live(), next: beer))
    }
}
