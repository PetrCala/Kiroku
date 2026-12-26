import Foundation

/// Which drink the wheel starts on and which serving a tap logs it in: the
/// rules of `src/libs/SessionCapture/index.ts`, so the watch and the phone add
/// the same drink.
public enum ServingRules {
    /// The serving a drink of this type is logged in: that of the latest one
    /// tonight, else the one it was last had in on another night, else the
    /// type's default. A plain beer tonight therefore beats the 7% one of last
    /// week.
    public static func serving(
        for key: DrinkKey,
        in session: DrinkingSession?,
        uid: String,
        profile: WatchProfile
    ) -> DrinkServing {
        if let tonight = session?.ownDrinks(uid: uid).last(where: { $0.rawKey == key.rawValue }) {
            return tonight.serving
        }
        return profile.servings[key.rawValue] ?? DrinkCatalog.defaultServing(for: key)
    }

    /// Whether this is the type's own serving. Within less than a step the
    /// phone can enter (1 ml, 0.1%), because 5% can come back from arithmetic
    /// as 0.050000000000000003.
    public static func isDefault(_ serving: DrinkServing, for key: DrinkKey) -> Bool {
        let own = DrinkCatalog.defaultServing(for: key)
        return abs(serving.volumeMl - own.volumeMl) < 0.5 && abs(serving.abv - own.abv) < 0.0005
    }

    /// The drink the wheel starts on: the latest tonight, and before the first
    /// one the top of the user's order. A drink that isn't on the wheel, because
    /// its units were set to 0 since, can't be where it starts.
    public static func startingKey(session: DrinkingSession?, uid: String, wheel: [DrinkKey]) -> DrinkKey {
        let latest = session?.ownDrinks(uid: uid).last { $0.isKnownType && wheel.contains($0.key) }
        return latest?.key ?? wheel.first ?? DrinkCatalog.defaultOrder[0]
    }

    /// The serving an entry stands for. Each value it doesn't name is the
    /// type's default.
    static func serving(of entry: SessionEntry, key: DrinkKey) -> DrinkServing {
        let own = DrinkCatalog.defaultServing(for: key)
        return DrinkServing(volumeMl: entry.volumeMl ?? own.volumeMl, abv: entry.abv ?? own.abv)
    }

    /// The serving a new entry has to name: `nil` for the default, because an
    /// entry without one reads as the default, and for one the server would
    /// refuse the drink over.
    static func override(_ serving: DrinkServing, for key: DrinkKey) -> DrinkServing? {
        serving.isAcceptable && !isDefault(serving, for: key) ? serving : nil
    }
}
