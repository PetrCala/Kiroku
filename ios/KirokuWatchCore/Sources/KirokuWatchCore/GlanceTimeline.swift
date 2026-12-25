import Foundation

/// A ``GlanceState`` as the app stored it for the widgets, with the moment it
/// was written. The widgets can't ask the app anything, so the age of a record
/// is all they have to tell a current figure from a forgotten one.
public struct GlanceRecord: Codable, Equatable, Sendable {
    public var state: GlanceState
    public var writtenAt: Date

    public init(state: GlanceState, writtenAt: Date) {
        self.state = state
        self.writtenAt = writtenAt
    }
}

/// What a widget draws at one moment.
public enum GlanceContent: Equatable, Sendable {
    /// Signed out, switched off, or nothing could be read. It opens the app and
    /// logs nothing.
    case launcher
    /// Drinks can be logged, and there are no numbers to show: no session runs,
    /// or the last word about it is too old to trust.
    case idle(next: GlanceState.Drink?)
    /// A session is running.
    case running(GlanceState.Live, next: GlanceState.Drink?)

    /// The drink a button may log, `nil` where there must be no logging button.
    public var next: GlanceState.Drink? {
        switch self {
        case .launcher: nil
        case let .idle(next), let .running(_, next): next
        }
    }
}

/// Turns the stored record into what the widgets show, now and later.
public struct GlanceTimeline: Equatable, Sendable {
    public struct Step: Equatable, Sendable {
        public var date: Date
        public var content: GlanceContent

        public init(date: Date, content: GlanceContent) {
            self.date = date
            self.content = content
        }
    }

    /// How long a running session is believed without a new word from the app.
    /// After that its numbers leave the wrist: a wrong figure is worse than none.
    public static let trustedFor: TimeInterval = 6 * 60 * 60

    /// The watch corrects its clock by a little now and then. That doesn't make
    /// a record one from the future.
    private static let clockSlack: TimeInterval = 60

    /// What to show from now on, oldest first. Never empty.
    public let steps: [Step]

    /// While a session runs, the time the widget is worth raising in the Smart
    /// Stack. `nil` at any other time: nothing here nudges towards drinking.
    public let relevantInterval: DateInterval?

    public init(record: GlanceRecord?, now: Date) {
        guard let record, record.state.canLog else {
            steps = [Step(date: now, content: .launcher)]
            relevantInterval = nil
            return
        }
        let idle = GlanceContent.idle(next: record.state.next)
        let trustedUntil = record.writtenAt.addingTimeInterval(Self.trustedFor)
        // A clock set back leaves a record from the future. Nobody can say how
        // old its numbers are, so they go until the app writes again.
        let isFromTheFuture = record.writtenAt.timeIntervalSince(now) > Self.clockSlack
        guard let live = record.state.live, now < trustedUntil, !isFromTheFuture else {
            steps = [Step(date: now, content: idle)]
            relevantInterval = nil
            return
        }
        steps = [
            Step(date: now, content: .running(live, next: record.state.next)),
            Step(date: trustedUntil, content: idle),
        ]
        relevantInterval = DateInterval(start: now, end: trustedUntil)
    }
}
