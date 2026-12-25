import SwiftUI

/// A button across the screen.
struct Pill: View {
    enum Look {
        /// What most people are here to do.
        case main
        case plain
        case outline
        case danger
    }

    let title: String
    let look: Look
    let action: () -> Void

    @Environment(\.watchLayout) private var layout

    init(_ title: String, _ look: Look, action: @escaping () -> Void) {
        self.title = title
        self.look = look
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            Text(title)
                .neue(15, .bold)
                .fits()
                .foregroundStyle(ink.color)
                .padding(.horizontal, layout.rowPadding)
                .padding(.vertical, 4)
                .frame(maxWidth: .infinity, minHeight: layout.pillHeight)
                .background(fill, in: shape)
                .overlay {
                    if look == .outline {
                        shape.strokeBorder(Theme.supporting.color, lineWidth: layout.line)
                    }
                }
                .contentShape(shape)
        }
        .buttonStyle(PressStyle())
    }

    private var shape: RoundedRectangle {
        RoundedRectangle(cornerRadius: layout.pillHeight / 2, style: .circular)
    }

    private var ink: RGB {
        switch look {
        case .main: return Theme.dark
        case .plain, .outline: return Theme.text
        case .danger: return Theme.danger
        }
    }

    private var fill: Color {
        switch look {
        case .main: return Theme.add.color
        case .plain, .danger: return Theme.card.color
        case .outline: return .clear
        }
    }
}
