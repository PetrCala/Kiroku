import Foundation

/// What Kiroku shows on the wrist outside the app: the watch face, the Smart
/// Stack, a control (docs/apple-watch-glance.md).
///
/// The app's model builds it and calls ``GlanceCenter/publish(_:)`` whenever its
/// own state changes. Everything here is display data. The credential, the
/// session's name, its note and its id stay out on purpose: a face is read by
/// whoever sits next to the wrist, and nothing on it needs them.
///
/// Words arrive in the app's language, like the phone's Live Activity gets
/// them, because the widget extension has no access to the app's translations.
public struct GlanceState: Codable, Equatable, Sendable {
    /// Whether a drink can be logged from outside the app: signed in, with the
    /// rebuilt app switched on. `false` turns every surface into a plain
    /// launcher, and `live` and `next` are then ignored.
    public var canLog: Bool

    /// The running session, or `nil` when there is none.
    public var live: Live?

    /// The drink Add would log now, so a button can say what a tap will log.
    public var next: Drink?

    public init(canLog: Bool, live: Live? = nil, next: Drink? = nil) {
        self.canLog = canLog
        self.live = live
        self.next = next
    }

    /// Signed out, or the rebuilt app is switched off.
    public static let launcher = GlanceState(canLog: false)

    public struct Live: Codable, Equatable, Sendable {
        /// Session start. The system counts up from here by itself.
        public var startedAt: Date
        /// The units figure as the app prints it: "4.5".
        public var unitsFigure: String
        /// The word that goes with it, in the right form: "units".
        public var unitsWord: String
        /// The step of the units scale, 0 (no units) to 3, as the phone's
        /// `getUnitsScaleStep`. Segments 0 up to this one are filled.
        public var scaleStep: Int
        /// The scale's colour at this step, "#RRGGBB" from the user's palette.
        public var scaleColor: String

        public init(startedAt: Date, unitsFigure: String, unitsWord: String, scaleStep: Int, scaleColor: String) {
            self.startedAt = startedAt
            self.unitsFigure = unitsFigure
            self.unitsWord = unitsWord
            self.scaleStep = scaleStep
            self.scaleColor = scaleColor
        }
    }

    public struct Drink: Codable, Equatable, Sendable {
        /// The drink type, for its icon.
        public var key: DrinkKey
        /// Its name in the app's language: "Beer".
        public var name: String

        public init(key: DrinkKey, name: String) {
            self.key = key
            self.name = name
        }
    }
}

/// Where the app's model reports what the wrist should show.
@MainActor
public enum GlanceCenter {
    /// The last state published in this process, `nil` before the first one.
    public private(set) static var state: GlanceState?

    /// Hands a new state to whoever stores it for the widgets. Set once, in
    /// `KirokuApp.init`; `nil` in a build without the widget extension.
    public static var onChange: ((GlanceState) -> Void)?

    /// Report the current state. Call it wherever the model syncs what its
    /// screens show; an unchanged state is dropped here, so calling too often
    /// costs nothing. The first call always goes through, because the widgets
    /// may still hold what an earlier launch left.
    public static func publish(_ next: GlanceState) {
        guard next != state else {
            return
        }
        state = next
        onChange?(next)
    }
}
