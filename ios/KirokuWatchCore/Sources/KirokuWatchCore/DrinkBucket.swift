import Foundation

/// A single timestamp bucket of a legacy session's drinks: `drinkKey -> count`.
///
/// The keys are `DrinkKey` raw strings, not `DrinkKey`, so the JSON is a plain
/// object with string keys, `{"beer": 2}`. A drink with a size or strength of
/// its own is stored as `{"count": 2, "volume_ml": 500, "abv": 5}` instead
/// (`DrinkEntry` in `src/types/onyx/Drinks.ts`). The watch only counts drinks,
/// but it writes a legacy session back whole, so it hands those on as they came.
public struct DrinkBucket: Equatable, Sendable {
    fileprivate struct Drink: Equatable, Sendable {
        var count: Int
        var volumeMl: Double?
        var abv: Double?

        var isSized: Bool { volumeMl != nil || abv != nil }
    }

    private var drinks: [String: Drink] = [:]

    public init() {}

    public var isEmpty: Bool { drinks.isEmpty }

    /// How many drinks of `key` there are. A new count keeps the size; nil
    /// takes the drink out.
    public subscript(key: String) -> Int? {
        get { drinks[key]?.count }
        set {
            guard let newValue else {
                drinks[key] = nil
                return
            }
            drinks[key, default: Drink(count: newValue)].count = newValue
        }
    }

    /// This bucket, with the sizes `older` has for drinks that have none here.
    /// The phone sends the watch counts alone.
    func keepingSizes(of older: DrinkBucket) -> DrinkBucket {
        var kept = self
        for (key, drink) in drinks where !drink.isSized {
            kept.drinks[key]?.volumeMl = older.drinks[key]?.volumeMl
            kept.drinks[key]?.abv = older.drinks[key]?.abv
        }
        return kept
    }
}

extension DrinkBucket: ExpressibleByDictionaryLiteral {
    public init(dictionaryLiteral elements: (String, Int)...) {
        for (key, count) in elements {
            self[key] = count
        }
    }
}

extension DrinkBucket: Sequence {
    public func makeIterator() -> AnyIterator<(key: String, value: Int)> {
        var iterator = drinks.makeIterator()
        return AnyIterator { iterator.next().map { ($0.key, $0.value.count) } }
    }
}

extension DrinkBucket: Codable {
    public init(from decoder: Decoder) throws {
        drinks = try decoder.singleValueContainer().decode([String: Drink].self)
    }

    public func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        try container.encode(drinks)
    }
}

extension DrinkBucket.Drink: Codable {
    private enum CodingKeys: String, CodingKey {
        case count
        case volumeMl = "volume_ml"
        case abv
    }

    init(from decoder: Decoder) throws {
        if let count = try? decoder.singleValueContainer().decode(Int.self) {
            self.init(count: count)
            return
        }
        let container = try decoder.container(keyedBy: CodingKeys.self)
        self.init(
            // Without a count it's no drink, on the server and the phone alike.
            count: try container.decodeIfPresent(Int.self, forKey: .count) ?? 0,
            volumeMl: try container.decodeIfPresent(Double.self, forKey: .volumeMl),
            abv: try container.decodeIfPresent(Double.self, forKey: .abv)
        )
    }

    func encode(to encoder: Encoder) throws {
        guard isSized else {
            var container = encoder.singleValueContainer()
            try container.encode(count)
            return
        }
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(count, forKey: .count)
        try container.encodeIfPresent(volumeMl, forKey: .volumeMl)
        try container.encodeIfPresent(abv, forKey: .abv)
    }
}
