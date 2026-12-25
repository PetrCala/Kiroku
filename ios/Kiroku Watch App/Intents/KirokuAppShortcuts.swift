import AppIntents

/// What Kiroku offers without any setup: in Siri, in the Shortcuts app and for
/// the Action button.
///
/// The first phrase is the one the system shows, so it is the shortest way to a
/// logged drink. Phrases are translated in `AppShortcuts.xcstrings`, a name the
/// system looks for. Everything else is in `Intents.xcstrings`.
struct KirokuAppShortcuts: AppShortcutsProvider {
    static let shortcutTileColor: ShortcutTileColor = .yellow

    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: LogDrinkIntent(),
            phrases: [
                "Log a drink in \(.applicationName)",
                "Log a drink with \(.applicationName)",
                "Add a drink in \(.applicationName)",
                "Add a drink to \(.applicationName)",
                "Log a \(\.$drink) in \(.applicationName)",
                "Log a \(\.$drink) with \(.applicationName)",
                "Add a \(\.$drink) in \(.applicationName)",
                "Add a \(\.$drink) to \(.applicationName)",
            ],
            shortTitle: LocalizedStringResource("Log a drink", table: "Intents"),
            systemImageName: "wineglass"
        )
    }
}
