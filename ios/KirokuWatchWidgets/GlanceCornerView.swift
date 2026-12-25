//
//  GlanceCornerView.swift
//  KirokuWatchWidgets
//
//  The corner slot of a face, and the line of text above or below the time.
//  The system bends the corner's text and sets the inline one, so there is
//  little to draw here.
//

import SwiftUI
import WidgetKit

struct GlanceCornerView: View {
    let content: GlanceContent
    let ink: GlanceInk
    @Environment(\.redactionReasons) private var redactionReasons

    var body: some View {
        if case let .running(live, _) = content {
            Text(live.unitsFigure)
                .font(GlanceFont.bold(22))
                .monospacedDigit()
                .foregroundStyle(GlanceColor.text)
                .privacySensitive()
                .widgetCurvesContent()
                .widgetLabel {
                    CornerLabel(live: live, isHidden: redactionReasons.contains(.privacy))
                }
        } else {
            GlanceIcon(name: "kiroku.mark", size: 24)
                .foregroundStyle(ink == .full ? GlanceColor.brand : GlanceColor.text)
                .widgetAccentable()
                .widgetLabel {
                    Text(verbatim: "Kiroku")
                }
        }
    }
}

/// "units 1:24:05" along the inner edge, in the scale's colour. There is no
/// room for the scale itself, and the colour carries its step, so it goes when
/// the watch hides private things.
struct CornerLabel: View {
    let live: GlanceState.Live
    let isHidden: Bool

    var body: some View {
        Text("\(live.unitsWord) \(ElapsedTime.text(since: live.startedAt))")
            .foregroundStyle(isHidden ? GlanceColor.supporting : Color(glanceHex: live.scaleColor))
            .privacySensitive()
            .widgetAccentable()
    }
}

struct GlanceInlineView: View {
    let content: GlanceContent
    @Environment(\.redactionReasons) private var redactionReasons

    var body: some View {
        // The figure is all there is, so with it hidden the line is as good as
        // without a session.
        if case let .running(live, _) = content, !redactionReasons.contains(.privacy) {
            Text(verbatim: "\(live.unitsFigure) \(live.unitsWord)")
                .privacySensitive()
        } else {
            Text(verbatim: "Kiroku")
        }
    }
}
