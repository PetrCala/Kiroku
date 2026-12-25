//
//  UnitsScale.swift
//  KirokuWatchWidgets
//
//  The phone's four-step units scale (src/components/DrinkingSessionWindow/
//  SessionSummaryRow.tsx): every step up to the current one is filled, all in
//  the current step's colour. Once as the phone's line, once bent into a ring.
//

import SwiftUI

/// What both shapes of the scale share.
private struct ScaleStep {
    static let count = 4

    let scaleStep: Int
    let color: Color
    let ink: GlanceInk
    /// A filled scale tells about as much as the figure, so it empties where
    /// the watch hides private things.
    let isHidden: Bool

    func isFilled(_ index: Int) -> Bool {
        !isHidden && index <= scaleStep
    }

    func color(_ index: Int) -> Color {
        guard isFilled(index) else {
            return ink == .tinted ? .white.opacity(0.25) : GlanceColor.border
        }
        switch ink {
        case .full: return color
        case .tinted: return .white
        case .dimmed: return color.opacity(0.6)
        }
    }
}

struct UnitsScaleLine: View {
    let live: GlanceState.Live
    let ink: GlanceInk
    let height: CGFloat
    @Environment(\.redactionReasons) private var redactionReasons

    var body: some View {
        let step = ScaleStep(
            scaleStep: live.scaleStep,
            color: Color(glanceHex: live.scaleColor),
            ink: ink,
            isHidden: redactionReasons.contains(.privacy)
        )
        HStack(spacing: height * 0.75) {
            ForEach(0 ..< ScaleStep.count, id: \.self) { index in
                Capsule()
                    .fill(step.color(index))
                    .widgetAccentable(step.isFilled(index))
            }
        }
        .frame(height: height)
        .accessibilityHidden(true)
    }
}

/// The scale as an open ring, first step at the lower left, last at the lower
/// right. Left open at the bottom, because a ring that can close looks like a
/// goal to reach.
struct UnitsScaleRing: View {
    let live: GlanceState.Live
    let ink: GlanceInk
    let lineWidth: CGFloat
    @Environment(\.redactionReasons) private var redactionReasons

    /// The share of the circle left open at the bottom, and between two steps
    /// on top of what the round ends take.
    private static let opening = 0.26
    private static let gap = 0.018

    var body: some View {
        let step = ScaleStep(
            scaleStep: live.scaleStep,
            color: Color(glanceHex: live.scaleColor),
            ink: ink,
            isHidden: redactionReasons.contains(.privacy)
        )
        GeometryReader { proxy in
            let diameter = min(proxy.size.width, proxy.size.height) - lineWidth
            // A round end sticks out by half the line's width.
            let cap = lineWidth / (.pi * max(diameter, 1))
            let gap = Self.gap + cap
            let length = (1 - Self.opening - gap * Double(ScaleStep.count - 1)) / Double(ScaleStep.count)
            ZStack {
                ForEach(0 ..< ScaleStep.count, id: \.self) { index in
                    let start = Self.opening / 2 + Double(index) * (length + gap)
                    Circle()
                        .trim(from: start, to: start + length)
                        .stroke(step.color(index), style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
                        .rotationEffect(.degrees(90))
                        .widgetAccentable(step.isFilled(index))
                }
            }
            .frame(width: diameter, height: diameter)
            .frame(width: proxy.size.width, height: proxy.size.height)
        }
        .accessibilityHidden(true)
    }
}
