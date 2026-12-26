import AppIntents

/// "Log a drink": the action behind Siri, the Shortcuts app and the Action
/// button (docs/apple-watch-glance.md, section 2).
///
/// It runs in the app's process with no screen, and it never touches the
/// session itself. It asks the app's model through ``DrinkLogCenter``, so a
/// drink logged by voice is the same drink the Add button logs.
struct LogDrinkIntent: AppIntent {
    static let title = LocalizedStringResource("Log a drink", table: "Intents")

    static let description: IntentDescription? = IntentDescription(
        LocalizedStringResource(
            "Logs the drink that Add in Kiroku would log now, or the type you choose. Starts a session when none is running.",
            table: "Intents"
        )
    )

    /// In the background, with the right to open the app when it turns out that
    /// nothing can be logged from here. Before watchOS 26 the same is said by
    /// ``ForegroundContinuableIntent`` below.
    @available(watchOS 26.0, *)
    static var supportedModes: IntentModes {
        [.background, .foreground(.dynamic)]
    }

    /// Optional, and never asked for: "Log a drink" has to log one, not start a
    /// conversation.
    @Parameter(
        title: LocalizedStringResource("Drink", table: "Intents"),
        description: LocalizedStringResource("Leave empty to log the drink on offer in Kiroku.", table: "Intents")
    )
    var drink: DrinkChoice?

    static var parameterSummary: some ParameterSummary {
        Summary("Log \(\.$drink)", table: "Intents")
    }

    init() {}

    init(drink: DrinkChoice?) {
        self.drink = drink
    }

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog {
        let reply = await Self.log(drink, with: DrinkLogCenter.logger)

        switch Self.ending(after: reply, canOpenApp: canOpenApp) {
        case let .say(reply):
            return .result(dialog: IntentDialog("\(reply)"))
        case .openApp:
            let question = IntentDialog(LocalizedStringResource("Open Kiroku to log your drink?", table: "Intents"))
            guard #available(watchOS 26.0, *) else {
                // This one always asks first. There is no quiet way before 26.
                throw needsToContinueInForegroundError(question, continuation: nil)
            }
            throw needsToContinueInForegroundError(question, alwaysConfirm: false)
        case .sayNothingWasLogged:
            return .result(dialog: IntentDialog(
                LocalizedStringResource("Nothing was logged. Open Kiroku on your watch.", table: "Intents")
            ))
        }
    }

    /// Whether the system would bring the app forward now. Throwing the error
    /// when it wouldn't ends in a message of the system's own, which doesn't
    /// say that the drink wasn't logged.
    private var canOpenApp: Bool {
        guard #available(watchOS 26.0, *) else {
            return true
        }
        return systemContext.currentMode.canContinueInForeground
    }

    /// How the intent ends.
    enum Ending: Equatable {
        /// With the answer to a logged drink.
        case say(String)
        /// Nothing was logged, and the app opens.
        case openApp
        /// Nothing was logged, and the app can't be opened from here.
        case sayNothingWasLogged
    }

    /// - Parameter reply: what ``log(_:with:)`` gave, `nil` when nothing was
    ///   logged.
    static func ending(after reply: String?, canOpenApp: @autoclosure () -> Bool) -> Ending {
        if let reply {
            return .say(reply)
        }
        return canOpenApp() ? .openApp : .sayNothingWasLogged
    }

    /// How long an answer may wait for the drink to reach the server. The
    /// system can suspend the app as soon as the intent returns, and a drink
    /// still queued then would wait for the next launch.
    static let drainSeconds: Double = 8

    /// Logs through `logger` and gives the sentence to answer with, or `nil`
    /// when nothing was logged and the app has to be opened instead.
    @MainActor
    static func log(_ drink: DrinkChoice?, with logger: DrinkLogging?) async -> String? {
        guard let logger,
              let reply = LogDrinkReply.text(for: logger.logDrinkFromOutside(drink?.key))
        else {
            return nil
        }
        await logger.drainQueue(upTo: drainSeconds)
        return reply
    }
}

/// Lets the intent open the app on watchOS 10 and 11. The replacement is
/// `supportedModes`, which starts at 26.
extension LogDrinkIntent: ForegroundContinuableIntent {}

/// What the intent says, out loud and in the Shortcuts banner.
enum LogDrinkReply {
    /// - Returns: what was logged and how many units the session has, or `nil`
    ///   when nothing was logged. Units, because that is the figure Kiroku leads
    ///   with everywhere else.
    static func text(for outcome: DrinkLogOutcome, locale: Locale = .current) -> String? {
        guard case let .logged(key, _, units, startedSession) = outcome else {
            return nil
        }
        return [logged(key), total(units, startedSession: startedSession)].map { sentence in
            var sentence = sentence
            sentence.locale = locale
            return String(localized: sentence)
        }
        .joined(separator: " ")
    }

    /// The figure as the app prints it: up to two decimals, no trailing zeros, a
    /// decimal point in Czech too.
    ///
    /// Whole and broken numbers have a sentence each. Czech gives a fraction a
    /// form of its own ("4.5 jednotky", but "5 jednotek"), and plural rules pick
    /// by a number, which would then be printed with zeros or a comma.
    private static func total(_ units: Double, startedSession: Bool) -> LocalizedStringResource {
        let rounded = (units * 100).rounded() / 100
        if let whole = Int(exactly: rounded) {
            return startedSession
                ? LocalizedStringResource("A new session has started, \(whole) units so far.", table: "Intents")
                : LocalizedStringResource("That's \(whole) units this session.", table: "Intents")
        }
        let figure = String(rounded)
        return startedSession
            ? LocalizedStringResource("A new session has started, \(figure) units so far.", table: "Intents")
            : LocalizedStringResource("That's \(figure) units this session.", table: "Intents")
    }

    /// A sentence per type instead of one with a gap for the name: Czech
    /// changes the verb with the gender of the drink.
    private static func logged(_ key: DrinkKey) -> LocalizedStringResource {
        switch key {
        case .smallBeer: LocalizedStringResource("Logged a small beer.", table: "Intents")
        case .beer: LocalizedStringResource("Logged a beer.", table: "Intents")
        case .wine: LocalizedStringResource("Logged a wine.", table: "Intents")
        case .weakShot: LocalizedStringResource("Logged a weak shot.", table: "Intents")
        case .strongShot: LocalizedStringResource("Logged a strong shot.", table: "Intents")
        case .cocktail: LocalizedStringResource("Logged a cocktail.", table: "Intents")
        case .other: LocalizedStringResource("Logged a drink.", table: "Intents")
        }
    }
}
