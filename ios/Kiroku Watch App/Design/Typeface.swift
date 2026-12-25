import SwiftUI

/// Expensify Neue, the app's typeface, following the watch's text size. The
/// files are in `Fonts/` and named in the Info.plist.
enum Typeface: String, CaseIterable {
    case regular = "ExpensifyNeue-Regular"
    case bold = "ExpensifyNeue-Bold"
}

private struct TypefaceModifier: ViewModifier {
    let typeface: Typeface
    let size: CGFloat
    @Environment(\.watchLayout) private var layout

    func body(content: Content) -> some View {
        content.font(.custom(typeface.rawValue, size: size * layout.t, relativeTo: .body))
    }
}

extension View {
    /// Text of `size` points in the drawings.
    func neue(_ size: CGFloat, _ typeface: Typeface = .regular) -> some View {
        modifier(TypefaceModifier(typeface: typeface, size: size))
    }

    /// Text for a place that can't grow: it gets smaller before it is cut off.
    func fits(lines: Int = 1, downTo scale: CGFloat = 0.6) -> some View {
        lineLimit(lines).minimumScaleFactor(scale)
    }
}
