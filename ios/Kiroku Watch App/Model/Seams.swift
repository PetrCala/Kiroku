import Foundation
import WatchKit

/// What stands between the watch and the server.
enum SessionLink: Equatable, Sendable {
    /// The first moment after launch, before anything is known.
    case connecting
    /// Only the phone can fix it.
    case signedOut
    /// Signed in, and everything is on the server.
    case ready
    /// Signed in, and this many drinks are still to be sent. Being offline is
    /// fine.
    case waiting(count: Int)
}

/// Where the live session comes from and where changes to it go.
@MainActor
protocol SessionService: AnyObject {
    var link: SessionLink { get }
    /// Nothing can be sent until the phone app has been opened. Logging goes on.
    var needsPhone: Bool { get }
    /// The live session to show, `nil` when there is none.
    var session: DrinkingSession? { get }
    /// The account whose drinks these are. `nil` when signed out.
    var accountUid: String? { get }
    /// How many drinks the server has turned down for good.
    var refusedCount: Int { get }
    /// Called after any of the above changed. Never from a `submit` without ops:
    /// that one is itself an answer to this.
    var onChange: (() -> Void)? { get set }

    func start()
    /// Saves before it sends, sends when it can, each op once. `session` is
    /// the caller's copy after the change. Without ops it only keeps the copy.
    func submit(_ ops: [SessionOp], session: DrinkingSession)
    func discard(sessionId: String)
    /// The user has been told of the drinks counted in ``refusedCount``.
    func refusalsSeen()
    /// A good moment to try again: the app came to the front.
    func refresh()
    /// Wait until everything is sent, but no longer than this. What isn't by
    /// then goes out later.
    func flush(upTo seconds: Double) async
    /// The old screens take over.
    func stop()
}

/// Who the user is to the screens: their units, colours, order and language.
@MainActor
protocol ProfileSource: AnyObject {
    var profile: WatchProfile { get }
    func observe(_ owner: AnyObject, _ handler: @escaping @MainActor () -> Void)
    func stopObserving(_ owner: AnyObject)
}

/// What the wrist feels (docs/apple-watch.md §4).
enum Haptic: Equatable, Sendable {
    /// A drink passed the middle of the wheel under a finger. The crown makes
    /// its own.
    case detent
    case logged
    case started
    case takenBack
    case putBack
    case ended
    case refused
}

@MainActor
protocol HapticPlaying {
    func play(_ haptic: Haptic)
}

struct WristHaptics: HapticPlaying {
    nonisolated init() {}

    func play(_ haptic: Haptic) {
        let type: WKHapticType
        switch haptic {
        case .detent: type = .click
        case .logged: type = .success
        case .started: type = .start
        case .takenBack: type = .directionDown
        case .putBack: type = .directionUp
        case .ended: type = .stop
        case .refused: type = .failure
        }
        WKInterfaceDevice.current().play(type)
    }
}
