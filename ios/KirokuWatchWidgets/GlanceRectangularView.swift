//
//  GlanceRectangularView.swift
//  KirokuWatchWidgets
//
//  The Smart Stack widget, and the large slot on a face. From the top as on the
//  phone's session screen: units, scale, the button that logs.
//

import AppIntents
import SwiftUI

struct GlanceRectangularView: View {
    let content: GlanceContent
    let ink: GlanceInk
    /// Whether the widget has a card of its own to keep away from the edges of.
    let isOnCard: Bool
    @Environment(\.redactionReasons) private var redactionReasons

    /// All sizes below are for the 46 mm watch and scale with the height.
    private static let designHeight: CGFloat = 80.5

    var body: some View {
        GeometryReader { proxy in
            let unit = proxy.size.height / Self.designHeight
            VStack(spacing: 0) {
                header(unit)
                Spacer(minLength: 0)
                GlanceDrinkButton(content: content, ink: ink, unit: unit)
            }
            .padding(.horizontal, isOnCard ? 6 * unit : 0)
            .padding(.top, isOnCard ? 5 * unit : 2 * unit)
            .padding(.bottom, isOnCard ? 6 * unit : 1 * unit)
        }
    }

    @ViewBuilder
    private func header(_ unit: CGFloat) -> some View {
        if case let .running(live, _) = content {
            VStack(spacing: 2 * unit) {
                HStack(alignment: .firstTextBaseline, spacing: 4 * unit) {
                    Text(live.unitsFigure)
                        .font(GlanceFont.bold(22 * unit))
                        .monospacedDigit()
                        .foregroundStyle(GlanceColor.text)
                        .privacySensitive()
                        .layoutPriority(2)
                    Text(live.unitsWord)
                        .font(GlanceFont.regular(13 * unit))
                        .foregroundStyle(GlanceColor.supporting)
                        .layoutPriority(1)
                    Spacer(minLength: 2 * unit)
                    ElapsedTime(startedAt: live.startedAt)
                        .font(GlanceFont.regular(13 * unit))
                        .foregroundStyle(GlanceColor.supporting)
                        // Timer text claims all the width it can get, so it needs
                        // to be told which side to stand on.
                        .multilineTextAlignment(.trailing)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .frame(height: 22 * unit)
                UnitsScaleLine(live: live, ink: ink, height: 4 * unit)
            }
            .padding(.horizontal, 6 * unit)
            // Combined, VoiceOver reads the figure, the word and the time in one
            // go. Hidden from the eye, they must stay hidden from it too.
            .accessibilityElement(children: redactionReasons.contains(.privacy) ? .ignore : .combine)
        } else {
            HStack(spacing: 5 * unit) {
                GlanceIcon(name: "kiroku.mark", size: 19 * unit)
                    .foregroundStyle(ink == .full ? GlanceColor.brand : GlanceColor.text)
                    .widgetAccentable()
                Text(verbatim: "Kiroku")
                    .font(GlanceFont.bold(17 * unit))
                    .foregroundStyle(GlanceColor.text)
                Spacer(minLength: 0)
            }
            .lineLimit(1)
            .frame(height: 24 * unit)
            .padding(.horizontal, 6 * unit)
        }
    }
}

/// The bottom of the widget: the button that logs the drink written on it, or a
/// pill that only says what a tap opens.
struct GlanceDrinkButton: View {
    let content: GlanceContent
    let ink: GlanceInk
    let unit: CGFloat

    var body: some View {
        if let next = content.next {
            loggingButton(next)
        } else if content == .launcher {
            openPill
        } else {
            // Nothing to name, so nothing to log from here. Same look, because
            // a tap leads to the same place, one step earlier.
            DrinkPill(icon: nil, name: Text("Add a drink"), ink: ink, unit: unit, height: height)
        }
    }

    /// Without the scale above it there is room for a taller button.
    private var height: CGFloat {
        if case .running = content {
            return 37 * unit
        }
        return 42 * unit
    }

    @ViewBuilder
    private func loggingButton(_ next: GlanceState.Drink) -> some View {
        let pill = DrinkPill(icon: next.key, name: Text(verbatim: next.name), ink: ink, unit: unit, height: height)
        Group {
            if #available(watchOS 27.0, *) {
                Button(intent: LogDrinkInBackgroundIntent(next)) { pill }
                    .handGestureShortcut(.primaryAction)
            } else if #available(watchOS 11.0, *) {
                Button(intent: LogDrinkInAppIntent(next)) { pill }
                    .handGestureShortcut(.primaryAction)
            } else {
                // watchOS 10 widgets can't run anything. The tap opens Add.
                pill
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text("Add \(next.name)"))
    }

    /// Outlined and never yellow: yellow is what logs.
    private var openPill: some View {
        Text("Open")
            .font(GlanceFont.bold(17 * unit))
            .foregroundStyle(GlanceColor.text)
            .frame(maxWidth: .infinity)
            .frame(height: 38 * unit)
            .overlay {
                RoundedRectangle(cornerRadius: DrinkPill.radius * unit, style: .continuous)
                    .strokeBorder(
                        ink == .tinted ? Color.white.opacity(0.6) : GlanceColor.supporting,
                        lineWidth: 1.5 * unit
                    )
                    .widgetAccentable()
            }
    }
}

/// The phone's Add button with the drink on it.
private struct DrinkPill: View {
    /// Concentric with the card's corners at this distance from its edge.
    static let radius: CGFloat = 16

    let icon: DrinkKey?
    let name: Text
    let ink: GlanceInk
    let unit: CGFloat
    let height: CGFloat

    private var shape: RoundedRectangle {
        RoundedRectangle(cornerRadius: Self.radius * unit, style: .continuous)
    }

    private var lettering: Color {
        ink == .full ? GlanceColor.background : GlanceColor.text
    }

    var body: some View {
        HStack(spacing: 0) {
            if let icon {
                GlanceIcon(name: icon.glanceIcon, size: 27 * unit, scale: icon.glanceIconScale)
                    .padding(.trailing, 5 * unit)
            }
            name
                .font(GlanceFont.bold(18 * unit))
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.trailing, 5 * unit)
            plus
        }
        .foregroundStyle(lettering)
        .padding(.leading, icon == nil ? 14 * unit : 8 * unit)
        .padding(.trailing, 6.5 * unit)
        .frame(height: height)
        .background { field }
        .contentShape(shape)
    }

    private var plus: some View {
        Image(systemName: "plus")
            .font(.system(size: 12 * unit, weight: .heavy))
            .foregroundStyle(ink == .full ? GlanceColor.brand : GlanceColor.text)
            .frame(width: 24 * unit, height: 24 * unit)
            .background {
                switch ink {
                case .full: Circle().fill(GlanceColor.background)
                case .tinted: Circle().fill(.white.opacity(0.25))
                case .dimmed: Circle().strokeBorder(GlanceColor.border, lineWidth: 1.5 * unit)
                }
            }
    }

    @ViewBuilder
    private var field: some View {
        switch ink {
        case .full: shape.fill(GlanceColor.brand)
        case .tinted: shape.fill(.white.opacity(0.3)).widgetAccentable()
        case .dimmed: shape.strokeBorder(GlanceColor.border, lineWidth: 1.5 * unit)
        }
    }
}
