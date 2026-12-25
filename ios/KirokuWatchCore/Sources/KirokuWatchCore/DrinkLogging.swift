import Foundation

/// The door through which a drink is logged from outside the screens: Siri,
/// Shortcuts, the Action button, a button in the Smart Stack
/// (docs/apple-watch-glance.md).
///
/// The live session, its op outbox and the serving a type would be logged at
/// belong to the app's own model, and there must be one owner per process: a
/// second controller or outbox would overwrite the first one's queue. So an
/// intent never touches them. It asks whoever is registered here, and the
/// screens show the drink because it is their model that logged it.
///
/// Nobody registered, or a model that answers ``DrinkLogOutcome/openApp``,
/// means the surfaces are plain launchers that log nothing. That is what a
/// signed-out watch and a switched-off feature flag look like from here.
@MainActor
public protocol DrinkLogging: AnyObject {
    /// Log one drink exactly as the app's Add button would, starting a live
    /// session first when none is running.
    ///
    /// - Parameter key: the drink type, or `nil` for the one Add would log now.
    ///   The serving is the model's business either way.
    /// - Returns: what happened. Must not block on the network: the drink is
    ///   queued in the outbox and sent when it can be.
    func logDrinkFromOutside(_ key: DrinkKey?) -> DrinkLogOutcome

    /// Give queued ops a chance to leave before the system suspends an app it
    /// only woke for an intent. Returns when the queue is empty or `seconds`
    /// have passed, whichever is first.
    func drainQueue(upTo seconds: Double) async
}

public extension DrinkLogging {
    func drainQueue(upTo _: Double) async {}
}

/// What a request to log from outside came to.
public enum DrinkLogOutcome: Equatable, Sendable {
    /// Logged. `key` is the type that was logged, `drinkCount` how many drinks
    /// the live session holds now, and `units` its total as the app shows it.
    case logged(key: DrinkKey, drinkCount: Int, units: Double, startedSession: Bool)
    /// Nothing was logged. The caller opens the app instead: signed out, or
    /// the rebuilt app is switched off.
    case openApp
}

/// Where the app's model registers itself, once, in `KirokuApp.init`.
@MainActor
public enum DrinkLogCenter {
    public static var logger: DrinkLogging?
}
