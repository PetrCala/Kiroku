import SwiftUI

/// Every measurement on the screens, worked out from the size of the screen.
///
/// The drawings are made at 46 mm, where one unit of `k` is one point. Other
/// sizes scale by height; the width only stretches what fills it.
struct WatchLayout: Equatable, Sendable {
    let screen: CGSize
    /// The strip the system keeps for its clock.
    let safeTop: CGFloat
    /// At the accessibility text sizes the drinks above and below the button
    /// give their room to it.
    let isLargeText: Bool

    /// Scales distances.
    let k: CGFloat
    /// Scales text. It shrinks by half as much as the distances do, because a
    /// letter that is small on a large watch is unreadable on a small one.
    let t: CGFloat
    /// From 44 mm up the watch itself starts at a larger text size, which the
    /// drawings already contain. This takes it out again.
    private let textDefault: CGFloat

    init(screen: CGSize, safeTop: CGFloat = 0, isLargeText: Bool = false) {
        self.screen = screen
        self.safeTop = safeTop
        self.isLargeText = isLargeText
        k = screen.height / 248
        let drawn = k < 1 ? 1 - (1 - k) * 0.476 : k
        textDefault = screen.height >= 224 ? 16.0 / 17 : 1
        t = drawn * textDefault
    }

    // MARK: Head

    /// Puts the figure's baseline 42 below the top.
    var figureTop: CGFloat { 5.5 * k }
    var titleTop: CGFloat { 8.5 * k }
    var headInset: CGFloat { 17 * k }
    /// From the top to the scale.
    var headHeight: CGFloat { 54 * k }
    /// The figure and the title beside the clock end here, also with a five
    /// digit time.
    var clockClearWidth: CGFloat { screen.width * 0.64 - headInset }
    /// The figure is as much a shape as a text, so it scales as distances do.
    var figureSize: CGFloat { 38 * k * textDefault / t }
    var figureTracking: CGFloat { -0.76 * k }
    var figureGap: CGFloat { 5 }
    var titleSize: CGFloat { 17 }

    // MARK: Scale

    var scaleInset: CGFloat { 12 * k }
    var scaleHeight: CGFloat { 5 * k }
    var scaleGap: CGFloat { 3 }
    var scaleRadius: CGFloat { 3 }

    // MARK: Wheel

    var wheelTop: CGFloat { 63 * k }
    var wheelHeight: CGFloat { 134 * k }
    var buttonInset: CGFloat { 6 * k }
    var buttonHeight: CGFloat { isLargeText ? wheelHeight - 8 * k : 74 * k }
    var buttonRadius: CGFloat { 20 * k }
    var buttonLeading: CGFloat { 16 * k }
    var buttonTrailing: CGFloat { 15 * k }
    var buttonGap: CGFloat { 10 * k }
    var buttonIcon: CGFloat { 32 * k }
    var plusCircle: CGFloat { 32 * k }
    var plusGlyph: CGFloat { 18 * k }
    var neighbourIcon: CGFloat { 19 * k }
    /// From the middle of the button to the drink beside it.
    var firstRowDistance: CGFloat { isLargeText ? wheelHeight : 50 * k }
    /// From there on, from drink to drink.
    var nextRowDistance: CGFloat { 28 * k }
    /// How far a finger moves for one drink.
    var dragPerDrink: CGFloat { 44 * k }
    /// Less than this is the tap of someone walking and not a drag.
    var dragStart: CGFloat { 12 }
    /// Sideways, more than this is a swipe between the pages and no tap either.
    var swipeStart: CGFloat { 24 }
    var outline: CGFloat { 2 }

    /// Where a row is drawn whose drink is `distance` drinks from the middle.
    func rowOffset(_ distance: Double) -> CGFloat {
        let far = abs(distance)
        let offset = far <= 1
            ? CGFloat(far) * firstRowDistance
            : firstRowDistance + CGFloat(far - 1) * nextRowDistance
        return distance < 0 ? -offset : offset
    }

    // MARK: Last drink

    var footInset: CGFloat { 14 * k }
    var footBottom: CGFloat { 9 * k }
    var footHeight: CGFloat { 36 * k }
    var footPadding: CGFloat { 13 * k }
    var footIcon: CGFloat { 17 * k }
    var footGap: CGFloat { 7 * k }

    // MARK: Pages

    var dot: CGFloat { 4 }
    var dotGap: CGFloat { 4 }
    var dotBottom: CGFloat { 2 }

    // MARK: Lists and messages

    var contentTop: CGFloat { max(34 * k, safeTop) }
    var contentBottom: CGFloat { 26 }
    var listInset: CGFloat { 10 * k }
    var listTextInset: CGFloat { 6 }
    var rowGap: CGFloat { 5 }
    var rowHeight: CGFloat { 42 * k }
    var rowRadius: CGFloat { 14 }
    var rowPadding: CGFloat { 11 }
    var rowSpacing: CGFloat { 8 }
    var rowIcon: CGFloat { 18 * k }
    var messageInset: CGFloat { 14 * k }
    var messageTop: CGFloat { max(30 * k, safeTop) }
    var messageBottom: CGFloat { 12 * k }
    var messageGap: CGFloat { 7 }
    var messageIcon: CGFloat { 30 * k }
    var pillHeight: CGFloat { 42 * k }
    var line: CGFloat { 1.5 }
    var hairline: CGFloat { 1 }
    var nightHeight: CGFloat { 7 * k }
    var nightGap: CGFloat { 2 }
    var statusIcon: CGFloat { 14 * k }
    var statusDrop: CGFloat { 4.5 * k }
}

private struct WatchLayoutKey: EnvironmentKey {
    static let defaultValue = WatchLayout(screen: CGSize(width: 208, height: 248))
}

private struct WatchStringsKey: EnvironmentKey {
    static let defaultValue = WatchStrings.en
}

private struct DimmedKey: EnvironmentKey {
    static let defaultValue = false
}

extension EnvironmentValues {
    var watchLayout: WatchLayout {
        get { self[WatchLayoutKey.self] }
        set { self[WatchLayoutKey.self] = newValue }
    }

    var watchStrings: WatchStrings {
        get { self[WatchStringsKey.self] }
        set { self[WatchStringsKey.self] = newValue }
    }

    /// Always On. The system's `isLuminanceReduced` as the root view has it:
    /// inside the pages the system sets its own again, and a fixture couldn't
    /// say otherwise.
    var isDimmed: Bool {
        get { self[DimmedKey.self] }
        set { self[DimmedKey.self] = newValue }
    }
}
