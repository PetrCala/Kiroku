//
//  LogDrinkButtonIntents.swift
//  Kiroku Watch App and KirokuWatchWidgets
//
//  What the button in the Smart Stack and the control run. Both targets compile
//  this file: the extension to draw the button, the app to run it, because only
//  the app may touch the live session and its queue
//  (docs/apple-watch-glance.md, section 3).
//
//  There are two, because only watchOS 27 can be told to run a widget's intent
//  in the app without opening it. Before that the button opens the app, which
//  logs the drink and shows it. Neither is offered in Shortcuts or to Siri:
//  `LogDrinkIntent` is the one for people.
//
//  Neither asks "Add Beer?" first. watchOS can, when it takes a tap for an
//  accident, but it asked about ordinary taps too, and a wrong drink is undone
//  with one tap in the app.
//

import AppIntents

/// How a drink button logs, shared by both intents.
@MainActor
enum DrinkButtonAction {
    /// How long a logged drink may take to leave before the system is allowed
    /// to suspend an app it only woke for this.
    static let drainSeconds: Double = 5

    /// Logs the drink that was written on the button.
    ///
    /// - Returns: `false` when nothing was logged and the app should open
    ///   instead: signed out, switched off, no drink on the button, or a type
    ///   this build doesn't know. It never falls back to another drink, because
    ///   then the wrist would log something that wasn't on the button.
    static func log(_ drink: String?) async -> Bool {
        guard let key = drink.flatMap(DrinkKey.init(rawValue:)), let logger = DrinkLogCenter.logger else {
            return false
        }
        guard case .logged = logger.logDrinkFromOutside(key) else {
            return false
        }
        await logger.drainQueue(upTo: drainSeconds)
        return true
    }
}

/// watchOS 27: logs in the app's process, in the background. Opens the app only
/// when nothing could be logged.
@available(watchOS 27.0, *)
struct LogDrinkInBackgroundIntent: AppIntent {
    static let title = LocalizedStringResource("Log a drink", table: "DrinkButton")
    static let isDiscoverable: Bool = false
    static var supportedModes: IntentModes { [.background, .foreground(.dynamic)] }
    static var allowedExecutionTargets: ExecutionTargets { .main }

    /// The drink on the button, a `DrinkKey` raw value. Empty on a button that
    /// only opens the app.
    @Parameter(title: LocalizedStringResource("Drink", table: "DrinkButton"))
    var drink: String?

    init() {}

    init(_ drink: GlanceState.Drink?) {
        self.drink = drink?.key.rawValue
    }

    func perform() async throws -> some IntentResult {
        if await !DrinkButtonAction.log(drink) {
            try await continueInForeground(alwaysConfirm: false)
        }
        return .result()
    }
}

/// watchOS 11 to 26: opens the app, which logs the drink and shows it.
struct LogDrinkInAppIntent: AppIntent {
    static let title = LocalizedStringResource("Log a drink", table: "DrinkButton")
    static let isDiscoverable: Bool = false
    static let openAppWhenRun: Bool = true

    /// The drink on the button, a `DrinkKey` raw value. Empty on a button that
    /// only opens the app.
    @Parameter(title: LocalizedStringResource("Drink", table: "DrinkButton"))
    var drink: String?

    init() {}

    init(_ drink: GlanceState.Drink?) {
        self.drink = drink?.key.rawValue
    }

    func perform() async throws -> some IntentResult {
        // The app is open by now. When nothing was logged, it shows why.
        _ = await DrinkButtonAction.log(drink)
        return .result()
    }
}
