import AppIntents

/// A drink type as Siri and the Shortcuts app offer it.
///
/// A twin of ``DrinkKey`` rather than a conformance on it, because core is
/// Foundation only and its host tests run without App Intents. The raw values
/// are the same strings, and they are stored in the shortcuts people build, so
/// they must not change.
enum DrinkChoice: String, AppEnum {
    case smallBeer = "small_beer"
    case beer
    case wine
    case weakShot = "weak_shot"
    case strongShot = "strong_shot"
    case cocktail
    case other

    static let typeDisplayRepresentation = TypeDisplayRepresentation(
        name: LocalizedStringResource("Drink", table: "Intents")
    )

    /// The phone's names (`drinks` in `src/languages`), letter for letter.
    static let caseDisplayRepresentations: [DrinkChoice: DisplayRepresentation] = [
        .smallBeer: DisplayRepresentation(title: LocalizedStringResource("Small Beer", table: "Intents")),
        .beer: DisplayRepresentation(title: LocalizedStringResource("Beer", table: "Intents")),
        .wine: DisplayRepresentation(title: LocalizedStringResource("Wine", table: "Intents")),
        .weakShot: DisplayRepresentation(title: LocalizedStringResource("Weak Shot", table: "Intents")),
        .strongShot: DisplayRepresentation(title: LocalizedStringResource("Strong Shot", table: "Intents")),
        .cocktail: DisplayRepresentation(title: LocalizedStringResource("Cocktail", table: "Intents")),
        .other: DisplayRepresentation(title: LocalizedStringResource("Other", table: "Intents")),
    ]

    init(_ key: DrinkKey) {
        switch key {
        case .smallBeer: self = .smallBeer
        case .beer: self = .beer
        case .wine: self = .wine
        case .weakShot: self = .weakShot
        case .strongShot: self = .strongShot
        case .cocktail: self = .cocktail
        case .other: self = .other
        }
    }

    var key: DrinkKey {
        switch self {
        case .smallBeer: .smallBeer
        case .beer: .beer
        case .wine: .wine
        case .weakShot: .weakShot
        case .strongShot: .strongShot
        case .cocktail: .cocktail
        case .other: .other
        }
    }
}
