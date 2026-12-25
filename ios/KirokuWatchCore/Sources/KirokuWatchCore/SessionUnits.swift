import Foundation

/// One of the user's drinks in a session, ready to be shown.
public struct OwnDrink: Identifiable, Equatable, Sendable {
    /// The entry's id.
    public var id: String
    /// The type to picture and name. A type this build doesn't know reads as
    /// `other`.
    public var key: DrinkKey
    public var count: Int
    /// When it was had.
    public var date: Date
    public var serving: DrinkServing
    /// Whether that is the type's own serving. Lists only name the others.
    public var isDefaultServing: Bool
    /// The device it was logged on: `phone`, `watch`, `live_activity`, `web`.
    public var source: String
    /// The type as the entry has it. Units go by this one, so a type only the
    /// phone knows still counts what the phone counts for it.
    public var rawKey: String

    public init(
        id: String,
        key: DrinkKey,
        count: Int = 1,
        date: Date,
        serving: DrinkServing,
        isDefaultServing: Bool,
        source: String,
        rawKey: String? = nil
    ) {
        self.id = id
        self.key = key
        self.count = count
        self.date = date
        self.serving = serving
        self.isDefaultServing = isDefaultServing
        self.source = source
        self.rawKey = rawKey ?? key.rawValue
    }

    /// Whether `rawKey` is a type this build knows, so a drink like this one
    /// can be logged again.
    var isKnownType: Bool {
        DrinkKey(rawValue: rawKey) != nil
    }
}

public extension DrinkingSession {
    /// The user's own drinks, oldest first. A shared session can hold other
    /// people's, which belong to them and not to the user's count. An entry
    /// that names nobody is from a time before sessions were shared, and is the
    /// owner's.
    ///
    /// Drinks had at the same time are in the order they were logged in, then
    /// by id (`isLaterEntry` in `src/libs/SessionCapture/index.ts`).
    func ownDrinks(uid: String) -> [OwnDrink] {
        liveEntries(ownerUid: uid)
            .filter { $0.entry.targetUid.isEmpty || $0.entry.targetUid == uid }
            .sorted { a, b in
                (a.entry.ts, a.entry.createdAt, a.id) < (b.entry.ts, b.entry.createdAt, b.id)
            }
            .map { id, entry in
                let key = DrinkKey(rawValue: entry.key) ?? .other
                let serving = ServingRules.serving(of: entry, key: key)
                return OwnDrink(
                    id: id,
                    key: key,
                    count: entry.count,
                    date: Date(timeIntervalSince1970: Double(entry.ts) / 1000),
                    serving: serving,
                    isDefaultServing: ServingRules.isDefault(serving, for: key),
                    source: entry.source,
                    rawKey: entry.key
                )
            }
    }

    /// The user's units in this session, by their own factors, rounded as the
    /// phone rounds them. Size and strength don't change units.
    func units(uid: String, profile: WatchProfile) -> Double {
        UnitsText.rounded(unroundedUnits(uid: uid, profile: profile))
    }

    /// Whether one more `key` fits under ``DrinkCatalog/maxUnits``, and counts
    /// at all: the phone refuses a type whose factor is 0.
    func hasRoom(for key: DrinkKey, uid: String, profile: WatchProfile) -> Bool {
        let factor = profile.factor(for: key)
        return factor > 0 && factor <= DrinkCatalog.maxUnits - unroundedUnits(uid: uid, profile: profile)
    }

    private func unroundedUnits(uid: String, profile: WatchProfile) -> Double {
        ownDrinks(uid: uid).reduce(0) { sum, drink in
            sum + Double(drink.count) * profile.factor(forRawKey: drink.rawKey)
        }
    }
}

/// The units figure as text.
public enum UnitsText {
    /// "1", "1.5", "2.25". With a decimal point in Czech too, as on the phone.
    public static func figure(_ units: Double) -> String {
        let text = String(rounded(units))
        return text.hasSuffix(".0") ? String(text.dropLast(2)) : text
    }

    /// `roundToTwoDecimalPlaces` in `src/libs/NumberUtils.ts`.
    ///
    /// `%.2f` alone isn't enough: it rounds an exact half to the even digit
    /// (0.125 to 0.12), JavaScript's `toFixed` rounds it up (0.13), and factors
    /// like 0.125 are the user's to set. An exact half at the third decimal is
    /// always an odd number of eighths.
    static func rounded(_ units: Double) -> Double {
        let eighths = units * 8
        if units > 0, units < 1_000_000, eighths == eighths.rounded(), Int(eighths) % 2 == 1 {
            return (units * 1000 + 5) / 1000
        }
        return Double(String(format: "%.2f", units)) ?? units
    }
}

/// A step of the four-step units scale (`getUnitsScaleStep` in
/// `src/libs/DataHandling.ts`). `none` is a session without units, not a
/// missing one, and has a colour of its own.
public enum SessionStep: Int, CaseIterable, Sendable {
    case none
    case low
    case middle
    case high

    public init(units: Double, thresholds: UnitsToColors) {
        if units <= 0 {
            self = .none
        } else if units <= thresholds.yellow {
            self = .low
        } else if units <= thresholds.orange {
            self = .middle
        } else {
            self = .high
        }
    }

    /// The step's colour in the user's palette.
    public func hex(in palette: WatchPalette) -> String {
        switch self {
        case .none: return palette.green
        case .low: return palette.yellow
        case .middle: return palette.orange
        case .high: return palette.red
        }
    }
}

/// The night drink by drink, as the phone's `SessionNumberBlock` draws it: a
/// block per drink, as wide as its units, in the colour the night had reached
/// with it.
public struct NightBar: Equatable, Sendable {
    public struct Block: Equatable, Sendable {
        /// The part of the whole bar it takes, 0 to 1.
        public var fraction: Double
        public var step: SessionStep

        public init(fraction: Double, step: SessionStep) {
            self.fraction = fraction
            self.step = step
        }
    }

    /// A bar is full at this many units, and a longer night fills it whole.
    static let fullScale: Double = 12

    /// Above this many drinks, neighbours of one colour become one block: the
    /// gaps between more of them would leave nothing to see.
    static let maxSingleBlocks = 48

    public var blocks: [Block]

    /// - Parameter drinks: oldest first, as ``DrinkingSession/ownDrinks(uid:)``
    ///   gives them.
    public init(drinks: [OwnDrink], profile: WatchProfile) {
        let counted = drinks
            .map { (count: $0.count, factor: profile.factor(forRawKey: $0.rawKey)) }
            .filter { $0.factor > 0 && $0.count > 0 }
        let isMerged = counted.reduce(0) { $0 + $1.count } > NightBar.maxSingleBlocks

        var total = 0.0
        var steps: [(units: Double, step: SessionStep)] = []
        for (count, factor) in counted {
            for _ in 0 ..< count {
                total += factor
                let step = SessionStep(units: UnitsText.rounded(total), thresholds: profile.unitsToColors)
                // By colour, not by step: a palette can use one for two steps.
                if isMerged, let last = steps.last, last.step.hex(in: profile.palette) == step.hex(in: profile.palette) {
                    steps[steps.count - 1].units += factor
                } else {
                    steps.append((factor, step))
                }
            }
        }
        let scale = max(NightBar.fullScale, UnitsText.rounded(total))
        blocks = steps.map { Block(fraction: $0.units / scale, step: $0.step) }
    }
}
