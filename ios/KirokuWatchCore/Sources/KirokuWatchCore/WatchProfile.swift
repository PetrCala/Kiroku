import Foundation

/// A volume and a strength, as an entry stores them.
public struct DrinkServing: Codable, Equatable, Hashable, Sendable {
    /// Millilitres.
    public var volumeMl: Double
    /// A fraction: 0.05 is 5%.
    public var abv: Double

    private enum CodingKeys: String, CodingKey {
        case volumeMl = "volume_ml"
        case abv
    }

    public init(volumeMl: Double, abv: Double) {
        self.volumeMl = volumeMl
        self.abv = abv
    }

    /// Whether the server takes these values. It refuses the whole entry
    /// otherwise, and a refused entry is a lost drink.
    var isAcceptable: Bool {
        volumeMl.isFinite && volumeMl > 0 && abv >= 0 && abv <= 1
    }
}

/// Where the units scale changes colour (`units_to_colors`).
public struct UnitsToColors: Codable, Equatable, Sendable {
    /// The most units that are still yellow.
    public var yellow: Double
    /// The most units that are still orange. Above it is red.
    public var orange: Double

    public init(yellow: Double, orange: Double) {
        self.yellow = yellow
        self.orange = orange
    }

    public static let `default` = UnitsToColors(yellow: 5, orange: 10)
}

/// The user's session colours as `#RRGGBB`.
public struct WatchPalette: Codable, Equatable, Sendable {
    public var green: String
    public var yellow: String
    public var orange: String
    public var red: String
    public var black: String

    private enum CodingKeys: String, CodingKey {
        case green, yellow, orange, red, black
    }

    public init(green: String, yellow: String, orange: String, red: String, black: String) {
        self.green = green
        self.yellow = yellow
        self.orange = orange
        self.red = red
        self.black = black
    }

    /// A colour that is missing or isn't one takes Classic's, so a bad value
    /// can't leave a part of the scale invisible.
    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        func color(_ key: CodingKeys, _ fallback: String) -> String {
            guard let hex = try? container.decode(String.self, forKey: key),
                  hex.count == 7, hex.hasPrefix("#"),
                  hex.dropFirst().allSatisfy({ $0.isASCII && $0.isHexDigit }) else {
                return fallback
            }
            return hex
        }
        let classic = WatchPalette.classic
        self.init(
            green: color(.green, classic.green),
            yellow: color(.yellow, classic.yellow),
            orange: color(.orange, classic.orange),
            red: color(.red, classic.red),
            black: color(.black, classic.black)
        )
        if isLegacyClassic {
            self = classic
        }
    }

    public static let classic = WatchPalette(
        green: "#3DA35D",
        yellow: "#FFD21F",
        orange: "#FF9226",
        red: "#F0443A",
        black: "#000000"
    )

    /// Classic before it was recoloured. Accounts store the colours and not a
    /// palette's name, so older ones still hold this set and mean Classic
    /// (`src/libs/SessionColorPalettes.ts`).
    private var isLegacyClassic: Bool {
        [green, yellow, orange, red, black].map { $0.lowercased() }
            == ["#008000", "#ffff00", "#ffa500", "#ff0000", "#000000"]
    }
}

/// A language the watch app speaks.
public enum WatchLanguage: String, CaseIterable, Sendable {
    case en
    case cs

    /// The language of a phone locale (`en`, `cs_cz`). Until the phone has said
    /// (`nil`), the watch's own.
    public init(phoneLocale: String?) {
        guard let phoneLocale else {
            self = WatchLanguage.device(Locale.preferredLanguages)
            return
        }
        self = WatchLanguage(tag: phoneLocale) ?? .en
    }

    /// The first of the device's preferred languages the app speaks, else
    /// English.
    public static func device(_ preferred: [String]) -> WatchLanguage {
        preferred.lazy.compactMap { WatchLanguage(tag: $0) }.first ?? .en
    }

    /// Reads both `cs_cz` and `cs-CZ`.
    private init?(tag: String) {
        let language = tag.lowercased().prefix { $0 != "-" && $0 != "_" }
        self.init(rawValue: String(language))
    }
}

/// What the watch's screens need to know about the user, as the phone sends it
/// (docs/apple-watch.md §6).
///
/// Decoding never fails over a field: an older phone build can reach a newer
/// watch, and a night without one's own colours beats a night without the app.
public struct WatchProfile: Codable, Equatable, Sendable {
    /// Units per drink type (`drinks_to_units`), by `DrinkKey` raw value.
    public var units: [String: Double]
    /// The wheel's order for each part of the day: `day`, `evening`, `night`,
    /// `late`.
    public var orders: [String: [String]]
    /// The serving each type was last had in, in another session. Types never
    /// had are left out.
    public var servings: [String: DrinkServing]
    public var palette: WatchPalette
    public var unitsToColors: UnitsToColors
    /// `en` or `cs_cz`; `nil` until the phone has said.
    public var locale: String?
    /// The visibility the user chose for new sessions, `nil` when they never
    /// did. The server then applies its own default.
    public var visibility: String?
    /// How many hours after its last drink the server closes a session by
    /// itself, `nil` when it doesn't.
    public var autoCloseHours: Double?
    /// The hour the user's day starts at, 0 (midnight) to 12. A session without
    /// a name is called after its day (`SessionName`).
    public var dayStartHour: Int

    private enum CodingKeys: String, CodingKey {
        case units, orders, servings, palette, unitsToColors, locale, visibility, autoCloseHours, dayStartHour
    }

    public init(
        units: [String: Double] = DrinkCatalog.defaultUnits,
        orders: [String: [String]] = [:],
        servings: [String: DrinkServing] = [:],
        palette: WatchPalette = .classic,
        unitsToColors: UnitsToColors = .default,
        locale: String? = nil,
        visibility: String? = nil,
        autoCloseHours: Double? = nil,
        dayStartHour: Int = 0
    ) {
        self.units = units
        self.orders = orders
        self.servings = servings
        self.palette = palette
        self.unitsToColors = unitsToColors
        self.locale = locale
        self.visibility = visibility
        self.autoCloseHours = autoCloseHours
        self.dayStartHour = dayStartHour
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        func field<Value: Decodable>(_ key: CodingKeys) -> Value? {
            try? container.decode(Value.self, forKey: key)
        }
        let units: LossyMap<Double>? = field(.units)
        let orders: LossyMap<[String]>? = field(.orders)
        let servings: LossyMap<DrinkServing>? = field(.servings)
        let visibility: String? = field(.visibility)
        let autoCloseHours: Double? = field(.autoCloseHours)
        let dayStartHour: Int? = field(.dayStartHour)
        self.init(
            // An empty map is a phone that hasn't loaded the preferences, not
            // a user for whom nothing counts.
            units: units.flatMap { $0.values.isEmpty ? nil : $0.values } ?? DrinkCatalog.defaultUnits,
            orders: orders?.values ?? [:],
            servings: servings?.values.filter { $0.value.isAcceptable } ?? [:],
            palette: field(.palette) ?? .classic,
            unitsToColors: field(.unitsToColors) ?? .default,
            locale: field(.locale),
            // The server refuses a `start` with any other word in it, and with
            // the start the whole night.
            visibility: visibility.flatMap { ["friends", "private"].contains($0) ? $0 : nil },
            // With none at all, a session would be over as soon as it began.
            autoCloseHours: autoCloseHours.flatMap { $0 > 0 ? $0 : nil },
            // The phone leaves it out at midnight.
            dayStartHour: dayStartHour.flatMap { (0 ... 12).contains($0) ? $0 : nil } ?? 0
        )
    }

    /// What holds until the phone has said anything.
    public static let `default` = WatchProfile()

    /// Units one drink of `key` counts for. 0 for a type missing from the
    /// phone's map, as on the phone.
    public func factor(for key: DrinkKey) -> Double {
        factor(forRawKey: key.rawValue)
    }

    /// The same for an entry's own key, which can be a type this build doesn't
    /// know but the phone has a factor for.
    func factor(forRawKey key: String) -> Double {
        guard let factor = units[key], factor.isFinite, factor > 0 else {
            return 0
        }
        return factor
    }

    /// The drinks on the wheel, in the user's order for the part of the day the
    /// session started in (`rankDrinkKeys` in `src/libs/DrinkRanking/index.ts`).
    ///
    /// A type that counts 0 units is left out, because the phone refuses to add
    /// one. If that leaves nothing, all of them are back: a wheel has to have
    /// something on it.
    public func wheelKeys(sessionStart: Date, timeZone: TimeZone) -> [DrinkKey] {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        let bucket = WatchProfile.timeBucket(hour: calendar.component(.hour, from: sessionStart))

        var ranked: [DrinkKey] = []
        let sent = (orders[bucket] ?? []).compactMap(DrinkKey.init(rawValue:))
        for key in sent + DrinkCatalog.defaultOrder where !ranked.contains(key) {
            ranked.append(key)
        }
        let countable = ranked.filter { factor(for: $0) > 0 }
        return countable.isEmpty ? ranked : countable
    }

    /// `getTimeBucket` in `src/libs/DrinkRanking/index.ts`.
    static func timeBucket(hour: Int) -> String {
        switch hour {
        case 5 ..< 17: return "day"
        case 17 ..< 21: return "evening"
        case 1 ..< 5: return "late"
        default: return "night"
        }
    }
}

/// A JSON object read value by value: one that can't be read is left out and
/// the others stay.
struct LossyMap<Value: Decodable>: Decodable {
    let values: [String: Value]

    private struct Key: CodingKey {
        let stringValue: String
        var intValue: Int? { nil }
        init(stringValue: String) { self.stringValue = stringValue }
        init?(intValue _: Int) { nil }
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: Key.self)
        var values: [String: Value] = [:]
        for key in container.allKeys {
            if let value = try? container.decode(Value.self, forKey: key) {
                values[key.stringValue] = value
            }
        }
        self.values = values
    }
}
