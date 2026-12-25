import Foundation

/// A drink-type identifier, mirroring `CONST.DRINKS.KEYS`
/// (`src/CONST.ts`) and the `DrinkKey` union in `src/types/onyx/Drinks.ts`.
///
/// The raw values are the exact wire strings the API expects as keys inside a
/// session's `drinks` buckets.
public enum DrinkKey: String, Codable, CaseIterable, Sendable {
    case smallBeer = "small_beer"
    case beer
    case cocktail
    case wine
    case strongShot = "strong_shot"
    case weakShot = "weak_shot"
    case other
}
