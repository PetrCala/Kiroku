//
//  GlanceCircularView.swift
//  KirokuWatchWidgets
//
//  The round slot of a face: the units figure inside the scale.
//

import SwiftUI
import WidgetKit

struct GlanceCircularView: View {
    let content: GlanceContent
    let ink: GlanceInk
    @Environment(\.redactionReasons) private var redactionReasons

    var body: some View {
        GeometryReader { proxy in
            let size = min(proxy.size.width, proxy.size.height)
            ZStack {
                AccessoryWidgetBackground()
                    .clipShape(Circle())
                switch content {
                case let .running(live, _):
                    running(live, size: size)
                case .idle:
                    mark(size: size, showsPlus: true)
                case .launcher:
                    mark(size: size, showsPlus: false)
                }
            }
            .frame(width: size, height: size)
            .frame(width: proxy.size.width, height: proxy.size.height)
        }
    }

    private func running(_ live: GlanceState.Live, size: CGFloat) -> some View {
        ZStack {
            UnitsScaleRing(live: live, ink: ink, lineWidth: size * 0.09)
            Text(live.unitsFigure)
                .font(GlanceFont.bold(size * 0.37))
                .monospacedDigit()
                .lineLimit(1)
                .minimumScaleFactor(0.5)
                .foregroundStyle(GlanceColor.text)
                .privacySensitive()
                .frame(width: size * 0.64)
            plus(size: size)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: spoken(live)))
    }

    /// What VoiceOver says must not give away what the face hides.
    private func spoken(_ live: GlanceState.Live) -> String {
        redactionReasons.contains(.privacy) ? "Kiroku" : "\(live.unitsFigure) \(live.unitsWord)"
    }

    private func mark(size: CGFloat, showsPlus: Bool) -> some View {
        ZStack {
            GlanceIcon(name: "kiroku.mark", size: size * (showsPlus ? 0.52 : 0.6))
                .foregroundStyle(ink == .full ? GlanceColor.brand : GlanceColor.text)
                .widgetAccentable()
                .offset(y: showsPlus ? size * -0.07 : size * 0.01)
            if showsPlus {
                plus(size: size)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: "Kiroku"))
    }

    /// At the foot of the circle in every state that can log, in the opening of
    /// the ring: a tap opens Add.
    private func plus(size: CGFloat) -> some View {
        Image(systemName: "plus")
            .font(.system(size: size * 0.18, weight: .heavy))
            .foregroundStyle(GlanceColor.text)
            .offset(y: size * 0.37)
    }
}
