#if DEBUG
import SwiftUI

/// A state of the app from fixed data, for the UI tests and for looking at a
/// screen that is hard to get to. No phone, no server, nothing on disk.
///
/// `-KirokuFixture <name>` picks it. `-KirokuLanguage cs`, `-KirokuPalette
/// ocean`, `-KirokuTextSize accessibility3` and `-KirokuAlwaysOn 1` change how
/// it looks. Only debug builds have any of this.
struct Fixture: Sendable {
    enum Name: String, CaseIterable, Sendable {
        case firstDrink = "first-drink"
        case live
        case liveEmpty = "live-empty"
        case shared
        case waiting
        /// The server has just turned a drink down.
        case refused
        /// One more drink is over the limit.
        case full
        /// The phone ends the session a moment after the start.
        case endedOnPhone = "ended-on-phone"
        case signedOut = "signed-out"
        case loading
    }

    let name: Name
    let language: String
    let palette: WatchPalette
    let textSize: DynamicTypeSize?
    let isAlwaysOn: Bool

    /// The one this launch was asked for.
    static let current = Fixture(arguments: ProcessInfo.processInfo.arguments)

    init?(arguments: [String]) {
        func value(of argument: String) -> String? {
            guard let index = arguments.firstIndex(of: argument), index + 1 < arguments.count else {
                return nil
            }
            return arguments[index + 1]
        }
        guard let name = value(of: "-KirokuFixture").flatMap(Name.init(rawValue:)) else {
            return nil
        }
        self.name = name
        language = value(of: "-KirokuLanguage") == "cs" ? "cs_cz" : "en"
        palette = value(of: "-KirokuPalette") == "ocean" ? Fixture.ocean : .classic
        textSize = value(of: "-KirokuTextSize").flatMap { Fixture.textSizes[$0] }
        isAlwaysOn = value(of: "-KirokuAlwaysOn") == "1"
    }

    /// Dark enough to need an edge on black.
    private static let ocean = WatchPalette(
        green: "#3B9C8B",
        yellow: "#6FB8D6",
        orange: "#3F7EA5",
        red: "#1F3A6E",
        black: "#0A1530"
    )

    private static let textSizes: [String: DynamicTypeSize] = [
        "small": .small,
        "xxxLarge": .xxxLarge,
        "accessibility1": .accessibility1,
        "accessibility3": .accessibility3,
    ]

    @MainActor
    func makeModel() -> WatchModel {
        let launch = Date()
        // Friday 25 December 2026, 22:54 in Prague, and it goes on from there.
        let clock = { Fixture.start.addingTimeInterval(Date().timeIntervalSince(launch)) }
        var timing = WatchModel.Timing()
        timing.waitingGrace = 0
        // A test looks at things for longer than anyone else.
        timing.undo = 60
        return WatchModel(
            service: FixtureService(self),
            profiles: FixtureProfile(self),
            timing: timing,
            now: clock
        )
    }

    static let start = Date(timeIntervalSince1970: 1_798_235_640)
    static let uid = "fixture-user"

    var session: DrinkingSession? {
        switch name {
        case .firstDrink, .signedOut, .loading:
            return nil
        case .liveEmpty:
            return session(of: [])
        case .full:
            return session(of: [(.beer, 41, 99)])
        case .live, .shared, .waiting, .refused, .endedOnPhone:
            // 5.5 units: the wheel starts on a beer.
            return session(of: [
                (.beer, 131, 1), (.smallBeer, 104, 1), (.beer, 80, 1),
                (.strongShot, 56, 1), (.wine, 35, 1), (.beer, 13, 1),
            ])
        }
    }

    private func session(of drinks: [(key: DrinkKey, minutesAgo: Int, count: Int)]) -> DrinkingSession {
        let now = Fixture.start.millis
        let startedAt = now - 133 * 60000
        let entries = drinks.enumerated().map { index, drink in
            let time = now - drink.minutesAgo * 60000
            return ("fixture-\(index)", SessionEntry(
                ts: time,
                key: drink.key.rawValue,
                count: drink.count,
                volumeMl: drink.key == .wine ? 150 : nil,
                abv: drink.key == .wine ? 0.13 : nil,
                source: index == 0 ? SessionEntry.watchSource : "phone",
                authorUid: Fixture.uid,
                targetUid: Fixture.uid,
                createdAt: time
            ))
        }
        return DrinkingSession(
            id: "fixture-session",
            startTime: startedAt,
            endTime: startedAt,
            timezone: "Europe/Prague",
            type: .live,
            ongoing: true,
            schemaVersion: DrinkingSession.schemaVersionV2,
            entries: Dictionary(uniqueKeysWithValues: entries),
            shared: name == .shared ? true : nil
        )
    }
}

@MainActor
private final class FixtureProfile: ProfileSource {
    let profile: WatchProfile

    init(_ fixture: Fixture) {
        profile = WatchProfile(palette: fixture.palette, locale: fixture.language)
    }

    func observe(_: AnyObject, _: @escaping @MainActor () -> Void) {}

    func stopObserving(_: AnyObject) {}
}

/// Takes everything and sends nothing.
@MainActor
private final class FixtureService: SessionService {
    private(set) var link: SessionLink = .ready
    private(set) var session: DrinkingSession?
    private(set) var refusedCount = 0
    var onChange: (() -> Void)?
    var accountUid: String? { fixture.name == .signedOut ? nil : Fixture.uid }

    private let fixture: Fixture

    init(_ fixture: Fixture) {
        self.fixture = fixture
        session = fixture.session
        switch fixture.name {
        case .loading: link = .connecting
        case .signedOut: link = .signedOut
        case .waiting: link = .waiting(count: 2)
        case .refused: refusedCount = 1
        default: break
        }
    }

    func start() {
        guard fixture.name == .endedOnPhone else {
            return
        }
        Task { [weak self] in
            try? await Task.sleep(for: .seconds(1.5))
            self?.session = nil
            self?.onChange?()
        }
    }

    func submit(_ ops: [SessionOp], session: DrinkingSession) {
        self.session = session.ongoing ? session : nil
        if case let .waiting(count) = link, !ops.isEmpty {
            let added = ops.filter { $0.type == SessionOp.OpType.addEntry.rawValue }.count
            link = .waiting(count: count + added)
            onChange?()
        }
    }

    func discard(sessionId _: String) {
        session = nil
    }

    func refresh() {}
}

/// What the system would otherwise decide, and a view that tells a test how
/// much room the system leaves.
struct FixtureSettings: ViewModifier {
    let fixture: Fixture

    func body(content: Content) -> some View {
        GeometryReader { area in
            sized(content)
                .overlay(alignment: .topLeading) {
                    Color.clear
                        .frame(width: 1, height: 1)
                        .accessibilityElement()
                        .accessibilityLabel(metrics(of: area))
                        .accessibilityIdentifier("metrics")
                }
        }
    }

    @ViewBuilder
    private func sized(_ content: Content) -> some View {
        if let textSize = fixture.textSize {
            content
                .dynamicTypeSize(textSize)
                .environment(\.isLuminanceReduced, fixture.isAlwaysOn)
        } else {
            content
                .environment(\.isLuminanceReduced, fixture.isAlwaysOn)
        }
    }

    private func metrics(of area: GeometryProxy) -> String {
        let insets = area.safeAreaInsets
        return String(
            format: "area %.0fx%.0f insets t%.1f l%.1f b%.1f r%.1f",
            area.size.width, area.size.height, insets.top, insets.leading, insets.bottom, insets.trailing
        )
    }
}
#endif
