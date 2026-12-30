import Foundation
import os

/// Seeds the watch with a signed-in live session for App Store screenshots.
///
/// Why this exists: the watch normally receives its credential from the phone
/// over WatchConnectivity, and that handoff does not work on a simulator pair.
/// The pair reports `isWatchAppInstalled == false` regardless of what is
/// actually installed, and WatchConnectivity enforces it, so every
/// `updateApplicationContext` is rejected with "Watch app is not installed"
/// and the watch can only ever render its reconnect screen. That is useless as
/// a store screenshot. See the watch job in .github/workflows/screenshots.yml.
///
/// Rather than fight the pairing daemon, the capture launches the watch app
/// with `-KirokuScreenshotMode` and this feeds the same payload the phone
/// would have sent, through the same entry point (`SessionConnectivity.apply`).
/// No network, no real credential, no WatchConnectivity: the screen renders
/// from local state.
///
/// A launch argument cannot be reached in a shipped build, and the seeded token
/// is a placeholder no backend would accept, so the capture stays offline by
/// construction.
///
/// It shows the old screens. With `-KirokuRebuild` added it shows the rebuilt
/// ones, with a schema 2 session and a profile.
enum ScreenshotMode {
    /// Launch argument the capture job passes to `simctl launch`.
    static let flag = "-KirokuScreenshotMode"

    /// Added to ``flag`` for the rebuilt screens.
    static let rebuildFlag = "-KirokuRebuild"

    /// The capture job looks for the line below in the watch's log. Not `NSLog`,
    /// whose text a simulator's `log show` can fail to put together.
    private static let log = Logger(subsystem: "com.kiroku.app.watchkitapp", category: "ScreenshotMode")

    /// What the app was launched with. A variable only for the tests.
    @MainActor static var arguments = ProcessInfo.processInfo.arguments

    @MainActor static var isEnabled: Bool { arguments.contains(flag) }

    private static let uid = "screenshot-mode-user"

    /// Drinks shown on the counter. Enough to look like a real evening out
    /// without implying anything a reviewer would object to.
    private static let seededDrinks = 3

    @MainActor
    static func seed(into connectivity: SessionConnectivity = .shared) {
        guard isEnabled else {
            return
        }

        let nowMs = Date().timeIntervalSince1970 * 1000
        let startedMs = nowMs - 90 * 60 * 1000

        let isRebuild = arguments.contains(rebuildFlag)
        let session = isRebuild
            ? schema2Session(now: Int(nowMs), started: Int(startedMs))
            : DrinkingSession(
                id: "screenshot-session",
                startTime: Int(startedMs),
                endTime: Int(nowMs),
                timezone: TimeZone.current.identifier,
                type: .live,
                ongoing: true,
                drinks: [String(Int(startedMs)): [DrinkKey.beer.rawValue: seededDrinks]]
            )

        guard let sessionData = try? JSONEncoder().encode(session),
              let sessionJSON = String(data: sessionData, encoding: .utf8) else {
            log.error("[ScreenshotMode] could not encode the seeded session")
            return
        }

        var context: [String: Any] = [
            "signedIn": true,
            "idToken": "screenshot-mode-placeholder-token",
            "uid": uid,
            // An hour out, so the credential never reads as stale mid-capture.
            "expiresAt": NSNumber(value: nowMs + 60 * 60 * 1000),
            "apiEnv": "prod",
            "ongoingSession": sessionJSON,
        ]
        if isRebuild {
            context["watchRebuild"] = true
            context["sessionsV2Schema"] = true
            context["profile"] = profileJSON()
        }
        connectivity.apply(context)
        log.notice("[ScreenshotMode] seeded a live session with \(seededDrinks) drinks")
    }

    /// Two beers and a small one, spread over the evening.
    private static func schema2Session(now: Int, started: Int) -> DrinkingSession {
        let step = (now - started) / seededDrinks
        let drinks: [DrinkKey] = [.beer, .smallBeer, .beer]
        let entries = drinks.enumerated().map { index, key in
            let time = started + index * step
            return ("entry-\(index)", SessionEntry(
                ts: time,
                key: key.rawValue,
                count: 1,
                source: SessionEntry.watchSource,
                authorUid: uid,
                targetUid: uid,
                createdAt: time
            ))
        }
        return DrinkingSession(
            id: "screenshot-session",
            startTime: started,
            endTime: started,
            timezone: TimeZone.current.identifier,
            type: .live,
            ongoing: true,
            schemaVersion: DrinkingSession.schemaVersionV2,
            entries: Dictionary(uniqueKeysWithValues: entries)
        )
    }

    /// The defaults, in the language of the watch: the capture has one watch
    /// per language and no phone that would say.
    private static func profileJSON() -> String {
        guard let data = try? JSONEncoder().encode(WatchProfile.default) else {
            return ""
        }
        return String(data: data, encoding: .utf8) ?? ""
    }
}

/// The seeded session for the rebuilt screens. It keeps nothing and sends
/// nothing: `SessionSync` would sign its requests with the placeholder.
@MainActor
final class ScreenshotService: SessionService {
    var link: SessionLink { phone.uid == nil ? .connecting : .ready }
    private(set) var session: DrinkingSession?
    var accountUid: String? { phone.uid }
    let needsPhone = false
    let refusedCount = 0
    var onChange: (() -> Void)?

    private let phone: WatchProfileStore

    init(phone: WatchProfileStore) {
        self.phone = phone
    }

    func start() {
        phone.observe(self) { [weak self] in self?.show() }
        show()
    }

    private func show() {
        if case let .session(session) = phone.live {
            self.session = session
        }
        onChange?()
    }

    func submit(_ ops: [SessionOp], session: DrinkingSession) {
        self.session = session.ongoing ? session : nil
    }

    func discard(sessionId _: String) {
        session = nil
    }

    func refusalsSeen() {}
    func refresh() {}
    func flush(upTo _: Double) async {}

    func stop() {
        phone.stopObserving(self)
    }
}
