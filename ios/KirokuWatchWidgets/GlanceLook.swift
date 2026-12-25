//
//  GlanceLook.swift
//  KirokuWatchWidgets
//
//  The phone's look, in the sizes of a wrist: its dark theme
//  (src/styles/theme/themes/dark.ts), its typeface and its drink icons.
//

import SwiftUI
import WidgetKit

enum GlanceColor {
    /// `appBG`, and the ink on the brand yellow (`textDark`).
    static let background = Color(glanceHex: "#0D1117")
    /// `text`
    static let text = Color(glanceHex: "#F0F6FC")
    /// `textSupporting`
    static let supporting = Color(glanceHex: "#E1E7ED")
    /// `border`
    static let border = Color(glanceHex: "#3D444D")
    /// `success`, the fill of the phone's Add button
    static let brand = Color(glanceHex: "#F5C400")
}

extension Color {
    /// "#RRGGBB", the form the user's palette is stored in. A string that isn't
    /// one gives the brand yellow: a scale in the wrong colour still reads.
    init(glanceHex hex: String) {
        let digits = hex.hasPrefix("#") ? hex.dropFirst() : Substring(hex)
        let value = digits.count == 6 ? UInt32(digits, radix: 16) ?? 0xF5C400 : 0xF5C400
        self.init(
            .sRGB,
            red: Double(value >> 16) / 255,
            green: Double(value >> 8 & 0xFF) / 255,
            blue: Double(value & 0xFF) / 255
        )
    }
}

enum GlanceFont {
    /// Fixed sizes, because every size here is a share of the widget's own
    /// height, which already differs between watches.
    static func bold(_ size: CGFloat) -> Font {
        .custom("ExpensifyNeue-Bold", fixedSize: size)
    }

    static func regular(_ size: CGFloat) -> Font {
        .custom("ExpensifyNeue-Regular", fixedSize: size)
    }
}

/// How much colour there is to work with.
enum GlanceInk {
    /// The Smart Stack and a multicolour face.
    case full
    /// A tinted face. The system keeps only how opaque a pixel is and paints
    /// two groups, the accented one in the face's colour, the rest in white. A
    /// yellow button with dark letters would come out as one solid block, so
    /// everything that is a fill turns translucent here.
    case tinted
    /// Always On with the wrist down. No bright fields in a dark room.
    case dimmed

    init(mode: WidgetRenderingMode, isLuminanceReduced: Bool) {
        if mode != .fullColor {
            self = .tinted
        } else {
            self = isLuminanceReduced ? .dimmed : .full
        }
    }
}

extension DrinkKey {
    /// The icon in the asset catalog. The phone draws small beer with the beer
    /// glass, only smaller (src/libs/DrinkData).
    var glanceIcon: String {
        switch self {
        case .smallBeer, .beer: "drink.beer"
        case .wine: "drink.wine"
        case .cocktail: "drink.cocktail"
        case .weakShot: "drink.weak-shot"
        case .strongShot: "drink.strong-shot"
        case .other: "drink.other"
        }
    }

    var glanceIconScale: CGFloat {
        self == .smallBeer ? 0.8 : 1
    }
}

/// A one-colour picture from the asset catalog in a square of `size`.
struct GlanceIcon: View {
    let name: String
    let size: CGFloat
    var scale: CGFloat = 1

    var body: some View {
        Image(name)
            .resizable()
            .scaledToFit()
            .frame(width: size * scale, height: size * scale)
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}
