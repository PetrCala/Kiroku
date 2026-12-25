import XCTest
@testable import KirokuWatchCore

/// The record the app hands to the watch face and the Smart Stack. It is stored
/// between launches and read by another process, so it has to survive encoding.
final class GlanceStateTests: XCTestCase {
    private func roundTrip(_ state: GlanceState) throws -> GlanceState {
        try JSONDecoder().decode(GlanceState.self, from: JSONEncoder().encode(state))
    }

    func testARunningSessionSurvivesEncoding() throws {
        let state = GlanceState(
            canLog: true,
            live: .init(
                startedAt: Date(timeIntervalSince1970: 1_766_700_123.456),
                unitsFigure: "4.5",
                unitsWord: "jednotky",
                scaleStep: 2,
                scaleColor: "#F5C400"
            ),
            next: .init(key: .smallBeer, name: "Malé pivo")
        )
        XCTAssertEqual(try roundTrip(state), state)
    }

    func testNoSessionAndNoDrinkSurviveEncoding() throws {
        XCTAssertEqual(try roundTrip(.launcher), .launcher)
        XCTAssertEqual(try roundTrip(GlanceState(canLog: true)), GlanceState(canLog: true))

        let idle = GlanceState(canLog: true, next: .init(key: .beer, name: "Beer"))
        XCTAssertEqual(try roundTrip(idle), idle)
    }

    func testTheLauncherCanNotLog() {
        XCTAssertFalse(GlanceState.launcher.canLog)
        XCTAssertNil(GlanceState.launcher.live)
        XCTAssertNil(GlanceState.launcher.next)
    }

    /// One test for the whole order of events, because the state is the
    /// process's own: only the first call in it can be the first publish.
    @MainActor
    func testTheFirstPublishAlwaysGoesThrough() {
        var received: [GlanceState] = []
        GlanceCenter.onChange = { received.append($0) }
        defer { GlanceCenter.onChange = nil }
        XCTAssertNil(GlanceCenter.state)

        // The widgets may still show an earlier launch's session, so even
        // "nothing to show" has to reach them once.
        GlanceCenter.publish(.launcher)
        XCTAssertEqual(received, [.launcher])

        GlanceCenter.publish(.launcher)
        XCTAssertEqual(received, [.launcher])

        let idle = GlanceState(canLog: true)
        GlanceCenter.publish(idle)
        XCTAssertEqual(received, [.launcher, idle])
        XCTAssertEqual(GlanceCenter.state, idle)
    }
}
