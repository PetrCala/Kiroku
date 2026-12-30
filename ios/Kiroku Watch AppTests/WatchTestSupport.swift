import XCTest
@testable import Kiroku_Watch_App

/// A clock a test can move.
@MainActor
final class TestClock {
    /// Friday 25 December 2026, 22:54 in Prague.
    var now = Date(timeIntervalSince1970: 1_798_235_640)

    func advance(_ seconds: TimeInterval) {
        now = now.addingTimeInterval(seconds)
    }
}

/// A service that keeps what it is given and sends nothing.
@MainActor
final class FakeService: SessionService {
    var link: SessionLink = .ready
    var needsPhone = false
    var session: DrinkingSession?
    var accountUid: String? = Sample.uid
    var refusedCount = 0
    var onChange: (() -> Void)?
    /// Called while the caller is still in the middle of its own call.
    var onSubmit: (() -> Void)?

    private(set) var ops: [SessionOp] = []
    private(set) var discarded: [String] = []

    var opTypes: [String] { ops.map(\.type) }

    func start() {}

    func submit(_ ops: [SessionOp], session: DrinkingSession) {
        self.ops += ops
        self.session = session.ongoing ? session : nil
        if !ops.isEmpty {
            onChange?()
            onSubmit?()
        }
    }

    func discard(sessionId: String) {
        discarded.append(sessionId)
        session = nil
        onChange?()
        onSubmit?()
    }

    func refusalsSeen() {}
    func refresh() {}
    func flush(upTo _: Double) async {}
    func stop() {}

    /// Something changed on the phone or the server.
    func change(_ change: (FakeService) -> Void) {
        change(self)
        onChange?()
    }
}

@MainActor
final class FakeProfile: ProfileSource {
    var profile: WatchProfile {
        didSet { handler?() }
    }

    private var handler: (@MainActor () -> Void)?

    init(_ profile: WatchProfile) {
        self.profile = profile
    }

    func observe(_: AnyObject, _ handler: @escaping @MainActor () -> Void) {
        self.handler = handler
    }

    func stopObserving(_: AnyObject) {
        handler = nil
    }
}

@MainActor
final class SpyHaptics: HapticPlaying {
    private(set) var played: [Haptic] = []

    func play(_ haptic: Haptic) {
        played.append(haptic)
    }
}

enum Sample {
    static let uid = "me"
    static let start = 1_798_235_640_000

    /// A live session from the phone. Minutes count back from 22:54.
    static func session(
        id: String = "phone-session",
        drinks: [(id: String, key: DrinkKey, minutesAgo: Int)] = [],
        startedMinutesAgo: Int = 120,
        shared: Bool? = nil
    ) -> DrinkingSession {
        var entries: SessionEntries = [:]
        for drink in drinks {
            entries[drink.id] = entry(drink.key, at: start - drink.minutesAgo * 60000)
        }
        let startedAt = start - startedMinutesAgo * 60000
        return DrinkingSession(
            id: id,
            startTime: startedAt,
            endTime: startedAt,
            timezone: "Europe/Prague",
            type: .live,
            ongoing: true,
            schemaVersion: DrinkingSession.schemaVersionV2,
            entries: entries,
            shared: shared
        )
    }

    static func entry(_ key: DrinkKey, at time: Int, count: Int = 1, volumeMl: Double? = nil, abv: Double? = nil) -> SessionEntry {
        SessionEntry(
            ts: time,
            key: key.rawValue,
            count: count,
            volumeMl: volumeMl,
            abv: abv,
            source: "phone",
            authorUid: uid,
            targetUid: uid,
            createdAt: time
        )
    }

    static func json(_ value: some Encodable) -> String {
        guard let data = try? JSONEncoder().encode(value) else {
            return ""
        }
        return String(data: data, encoding: .utf8) ?? ""
    }
}

extension XCTestCase {
    /// Wait for something that happens on the main actor a little later.
    @MainActor
    func waitUntil(
        _ message: String,
        // A busy simulator can stand still for seconds.
        timeout: TimeInterval = 15,
        file: StaticString = #filePath,
        line: UInt = #line,
        _ condition: () -> Bool
    ) async {
        let deadline = Date().addingTimeInterval(timeout)
        while !condition(), Date() < deadline {
            try? await Task.sleep(for: .milliseconds(5))
        }
        XCTAssertTrue(condition(), message, file: file, line: line)
    }
}
