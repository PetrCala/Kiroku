import Foundation

/// Every text on the watch, in one language. A field without a translation
/// doesn't compile.
///
/// What the phone says too is the phone's wording, letter for letter
/// (`src/languages/en.ts`, `cs_cz.ts`). Its key is named where it isn't obvious.
struct WatchStrings: Sendable {
    /// Also tells VoiceOver whose words these are: the watch itself can be in
    /// another language.
    let locale: Locale
    /// Named as the phone names them (`drinks`).
    let drinkNames: [DrinkKey: String]
    /// Agrees with the number (`sessionNumbers.units`).
    let units: @Sendable (Double) -> String
    let drinks: @Sendable (Int) -> String
    /// 500 ml, 5% (`liveSessionScreen.serving`)
    let volumeAndStrength: @Sendable (_ ml: String, _ percent: String) -> String

    let startWithDrink: String
    let startWithout: String
    let undo: String
    let removed: String
    /// Beer removed (`drinkRemoved`)
    let drinkRemoved: @Sendable (String) -> String
    let lastDrink: String
    /// Beer at 22:41 (`entryLabel`)
    let drinkAt: @Sendable (_ drink: String, _ time: String) -> String
    let addDrink: String
    let shared: String
    let toSend: @Sendable (Int) -> String
    /// The figure, the scale and the marks beside them, read as one.
    let scaleStep: @Sendable (_ step: Int, _ steps: Int) -> String

    let addPage: String
    let detailsPage: String
    let from: @Sendable (String) -> String
    let nothingYet: String
    let sharedNote: String
    let endSession: String
    /// `discardSessionConfirm`
    let discardSession: String
    /// `discardSessionPrompt`
    let discardQuestion: String
    let endQuestion: String
    let endNote: String
    let keepGoing: String
    let removeDrink: String
    let keepIt: String
    /// Where a drink was logged from. Nothing for the phone, as there.
    let sources: [String: String]

    let endedOnPhone: String
    let done: String

    let openPhone: String
    let openPhoneNote: String
    let openPhoneToSend: String
    let loading: String

    let limitTitle: @Sendable (Int) -> String
    let limitNote: String
    /// Without a way out that is the phone's.
    let sharedLimitNote: String
    let refusedTitle: @Sendable (Int) -> String
    let refusedNote: String
    let ok: String

    static func of(_ language: WatchLanguage) -> WatchStrings {
        switch language {
        case .en: return en
        case .cs: return cs
        }
    }

    func name(of drink: DrinkKey) -> String {
        drinkNames[drink] ?? drink.rawValue
    }

    /// Beer, or Beer ×2 for two in one entry, as the phone can log them.
    func name(of drink: OwnDrink) -> String {
        [name(of: drink.key), count(of: drink)].compactMap { $0 }.joined(separator: " ")
    }

    /// `nil` for one, which goes without saying.
    func count(of drink: OwnDrink) -> String? {
        drink.count > 1 ? "×\(drink.count)" : nil
    }

    /// Whole millilitres and at most one decimal of strength
    /// (`getServingLabelParams`), with a point in both languages.
    func serving(_ serving: DrinkServing) -> String {
        volumeAndStrength(
            UnitsText.figure(serving.volumeMl),
            UnitsText.figure((serving.abv * 1000).rounded() / 10)
        )
    }

    /// 2h 13m, or 13m under an hour (`formatSessionDuration`).
    func duration(_ seconds: TimeInterval) -> String {
        let minutes = max(0, Int(seconds / 60))
        return minutes < 60 ? "\(minutes)m" : "\(minutes / 60)h \(minutes % 60)m"
    }

    /// The same in whole words, for VoiceOver.
    func spokenDuration(_ seconds: TimeInterval) -> String {
        let minutes = max(0, Int(seconds / 60))
        return Duration.seconds(minutes * 60)
            .formatted(.units(allowed: [.hours, .minutes], width: .wide).locale(locale))
    }
}

extension WatchStrings {
    static let en = WatchStrings(
        locale: Locale(identifier: "en"),
        drinkNames: [
            .smallBeer: "Small Beer",
            .beer: "Beer",
            .wine: "Wine",
            .weakShot: "Weak Shot",
            .strongShot: "Strong Shot",
            .cocktail: "Cocktail",
            .other: "Other",
        ],
        units: { $0 == 1 ? "unit" : "units" },
        drinks: { "\($0) \($0 == 1 ? "drink" : "drinks")" },
        volumeAndStrength: { "\($0) ml, \($1)%" },
        startWithDrink: "Start with a drink",
        startWithout: "Start without one",
        undo: "Undo",
        removed: "Removed",
        drinkRemoved: { "\($0) removed" },
        lastDrink: "Last drink",
        drinkAt: { "\($0) at \($1)" },
        addDrink: "Add drink",
        shared: "Shared",
        toSend: { "\($0) to send" },
        scaleStep: { "step \($0) of \($1)" },
        addPage: "Add",
        detailsPage: "Details",
        from: { "from \($0)" },
        nothingYet: "Nothing yet. Your drinks show up here.",
        sharedNote: "You can end or leave this session on your phone.",
        endSession: "End session",
        discardSession: "Discard session",
        discardQuestion: "Discard this session?",
        endQuestion: "End this session?",
        endNote: "You can still edit it afterwards.",
        keepGoing: "Keep going",
        removeDrink: "Remove drink",
        keepIt: "Keep it",
        sources: ["watch": "Watch", "live_activity": "Lock screen", "web": "Web"],
        endedOnPhone: "Ended on your phone",
        done: "Done",
        openPhone: "Open Kiroku on your iPhone",
        openPhoneNote: "Sign in there once. The watch follows by itself.",
        openPhoneToSend: "Open Kiroku on your iPhone to send your drinks. They're kept here until then.",
        loading: "Loading",
        limitTitle: { "\($0) units is the limit" },
        limitNote: "Take a drink back, or end this session.",
        sharedLimitNote: "Take a drink back.",
        refusedTitle: { $0 == 1 ? "A drink wasn't saved" : "\($0) drinks weren't saved" },
        refusedNote: "The session may be over already. Check it on your phone.",
        ok: "OK"
    )

    static let cs = WatchStrings(
        locale: Locale(identifier: "cs"),
        drinkNames: [
            .smallBeer: "Malé pivo",
            .beer: "Pivo",
            .wine: "Víno",
            .weakShot: "Malý panák",
            .strongShot: "Velký panák",
            .cocktail: "Koktejl",
            .other: "Ostatní",
        ],
        units: { czech($0, "jednotka", "jednotky", "jednotek") },
        drinks: { "\($0) \(czech(Double($0), "drink", "drinky", "drinků"))" },
        volumeAndStrength: { "\($0) ml, \($1) %" },
        startWithDrink: "Začněte drinkem",
        startWithout: "Začít bez drinku",
        undo: "Vrátit",
        removed: "Odebráno",
        drinkRemoved: { "Odebráno: \($0)" },
        lastDrink: "Poslední drink",
        drinkAt: { "\($0) v \($1)" },
        addDrink: "Přidat drink",
        shared: "Sdílená",
        toSend: { "\($0) k odeslání" },
        scaleStep: { "stupeň \($0) ze \($1)" },
        addPage: "Přidat",
        detailsPage: "Podrobnosti",
        from: { "od \($0)" },
        nothingYet: "Zatím nic. Vaše drinky se zobrazí tady.",
        sharedNote: "Ukončit nebo opustit tuto relaci můžete na telefonu.",
        endSession: "Ukončit relaci",
        discardSession: "Zahodit relaci",
        discardQuestion: "Zahodit tuto relaci?",
        endQuestion: "Ukončit tuto relaci?",
        endNote: "Upravit ji můžete i potom.",
        keepGoing: "Pokračovat",
        removeDrink: "Odebrat drink",
        keepIt: "Ponechat",
        sources: ["watch": "Hodinky", "live_activity": "Uzamčená obrazovka", "web": "Web"],
        endedOnPhone: "Ukončeno na telefonu",
        done: "Hotovo",
        openPhone: "Otevřete Kiroku na iPhonu",
        openPhoneNote: "Stačí se tam jednou přihlásit. Hodinky se připojí samy.",
        openPhoneToSend: "Drinky se odešlou, až na iPhonu otevřete Kiroku. Do té doby zůstanou uložené tady.",
        loading: "Načítání",
        limitTitle: { "\($0) jednotek je maximum" },
        limitNote: "Odeberte některý drink, nebo relaci ukončete.",
        sharedLimitNote: "Odeberte některý drink.",
        refusedTitle: {
            $0 == 1
                ? "Drink se neuložil"
                : "\($0) \(czech(Double($0), "drink", "drinky", "drinků")) se \($0 < 5 ? "neuložily" : "neuložilo")"
        },
        refusedNote: "Relace už možná skončila. Podívejte se na telefon.",
        ok: "OK"
    )

    /// The form of a counted noun (`src/libs/pluralizeCzech.ts`): one for 1, few
    /// for 2 to 4 and for every fraction, many for the rest and for 0.
    static func czech(_ count: Double, _ one: String, _ few: String, _ many: String) -> String {
        guard count == count.rounded() else {
            return few
        }
        switch count {
        case 1: return one
        case 2 ... 4: return few
        default: return many
        }
    }
}

/// 22:41, in the timezone the session took place in, on 24 hours as everywhere
/// in Kiroku.
enum ClockText {
    static func time(_ date: Date, in timeZone: TimeZone) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        let parts = calendar.dateComponents([.hour, .minute], from: date)
        return String(format: "%02d:%02d", parts.hour ?? 0, parts.minute ?? 0)
    }

    /// How long a session has been going: 2:13 for two hours and 13 minutes.
    static func elapsed(_ seconds: TimeInterval) -> String {
        let minutes = max(0, Int(seconds / 60))
        return String(format: "%d:%02d", minutes / 60, minutes % 60)
    }
}
