import SwiftUI

/// The phone's dark theme, token by token (`src/styles/theme/themes/dark.ts`,
/// values in `src/styles/theme/colors.ts`). A colour that changes there changes
/// here, under the same name.
enum Theme {
    /// Black and not `appBG`: with a black one the screen has no edge on the
    /// watch.
    static let background = RGB(0x000000)
    /// `cardBG`
    static let card = RGB(0x151B23)
    /// `border`, and `buttonDefaultBG`, which is the same colour
    static let border = RGB(0x3D444D)
    /// `text`, and `inverse`, which is the same colour
    static let text = RGB(0xF0F6FC)
    /// `textSupporting`
    static let supporting = RGB(0xE1E7ED)
    /// `success`, the fill of the phone's Add button
    static let add = RGB(0xF5C400)
    /// `textDark`, what is written on `success` and on `inverse`
    static let dark = RGB(0x0D1117)
    /// `danger`
    static let danger = RGB(0xFF4949)
}

/// A colour that can be computed with, which `Color` can't.
struct RGB: Equatable, Sendable {
    let red: Double
    let green: Double
    let blue: Double

    init(red: Double, green: Double, blue: Double) {
        self.red = red
        self.green = green
        self.blue = blue
    }

    init(_ hex: UInt32) {
        self.init(
            red: Double(hex >> 16 & 0xFF) / 255,
            green: Double(hex >> 8 & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255
        )
    }

    /// `#RRGGBB`, as the palettes have it.
    init?(hex: String) {
        let digits = hex.hasPrefix("#") ? hex.dropFirst() : Substring(hex)
        guard digits.count == 6, let value = UInt32(digits, radix: 16) else {
            return nil
        }
        self.init(value)
    }

    var color: Color {
        Color(.sRGB, red: red, green: green, blue: blue)
    }

    /// The colour to outline this one in so that its shape shows on
    /// `background`: itself when it shows, otherwise lighter only as far as it
    /// takes (`getVisibleSwatchEdge` in `src/libs/SessionColorPalettes.ts`).
    func edge(on background: RGB) -> RGB {
        let leastContrast = 3.0
        var edge = self
        var mix = 0.14
        while mix <= 1, edge.contrast(to: background) < leastContrast {
            edge = mixed(with: Theme.text, by: mix)
            mix += 0.02
        }
        return edge
    }

    func contrast(to other: RGB) -> Double {
        let (a, b) = (luminance, other.luminance)
        return (max(a, b) + 0.05) / (min(a, b) + 0.05)
    }

    private func mixed(with other: RGB, by amount: Double) -> RGB {
        RGB(
            red: red + (other.red - red) * amount,
            green: green + (other.green - green) * amount,
            blue: blue + (other.blue - blue) * amount
        )
    }

    private var luminance: Double {
        func linear(_ channel: Double) -> Double {
            channel <= 0.03928 ? channel / 12.92 : pow((channel + 0.055) / 1.055, 2.4)
        }
        return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue)
    }
}

extension SessionStep {
    /// The step's colour in the user's palette.
    func rgb(in palette: WatchPalette) -> RGB {
        RGB(hex: hex(in: palette)) ?? Theme.add
    }
}
