import Foundation

/// What Kiroku assumes about a drink type when the phone has said nothing:
/// `DRINK_DEFAULTS` and `MAX_ALLOWED_UNITS` in `src/CONST.ts`, the default
/// `drinks_to_units` in `src/libs/actions/User.ts` and `POPULATION_PRIOR` in
/// `src/libs/DrinkRanking/index.ts`.
public enum DrinkCatalog {
    /// Units one drink of a type counts for, before the user changes them.
    public static let defaultUnits: [String: Double] = [
        DrinkKey.smallBeer.rawValue: 0.5,
        DrinkKey.beer.rawValue: 1,
        DrinkKey.cocktail.rawValue: 1.5,
        DrinkKey.wine.rawValue: 1,
        DrinkKey.strongShot.rawValue: 1,
        DrinkKey.weakShot.rawValue: 0.5,
        DrinkKey.other.rawValue: 1,
    ]

    /// The wheel's order for a user without a history, most likely first.
    public static let defaultOrder: [DrinkKey] = [
        .beer, .wine, .smallBeer, .strongShot, .cocktail, .weakShot, .other,
    ]

    /// The most units a session holds. Only the clients keep to it; the server
    /// has no such limit.
    public static let maxUnits: Double = 99

    /// The serving an entry stands for when it names none.
    public static func defaultServing(for key: DrinkKey) -> DrinkServing {
        switch key {
        case .smallBeer: return DrinkServing(volumeMl: 330, abv: 0.05)
        case .beer: return DrinkServing(volumeMl: 500, abv: 0.05)
        case .wine: return DrinkServing(volumeMl: 150, abv: 0.12)
        case .cocktail: return DrinkServing(volumeMl: 250, abv: 0.10)
        case .strongShot: return DrinkServing(volumeMl: 40, abv: 0.40)
        case .weakShot: return DrinkServing(volumeMl: 40, abv: 0.20)
        case .other: return DrinkServing(volumeMl: 200, abv: 0.10)
        }
    }
}
