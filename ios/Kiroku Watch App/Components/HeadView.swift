import SwiftUI

/// Tonight's units, in the line of the system's clock, and the scale below.
struct HeadView: View {
    let model: WatchModel

    @Environment(\.watchLayout) private var layout
    @Environment(\.watchStrings) private var strings
    @Environment(\.isDimmed) private var isDimmed

    var body: some View {
        VStack(spacing: 0) {
            // From the most there is to say to the least that has to fit.
            ViewThatFits(in: .horizontal) {
                line(hasWord: true, isStatusShort: false)
                line(hasWord: true, isStatusShort: true)
                line(hasWord: false, isStatusShort: false)
                line(hasWord: false, isStatusShort: true)
            }
            .padding(.horizontal, layout.headInset)
            .padding(.top, layout.figureTop)
            .frame(height: layout.headHeight, alignment: .top)

            ScaleLine(step: model.step, palette: model.profile.palette)
                .padding(.horizontal, layout.scaleInset)
                .opacity(isDimmed ? 0.6 : 1)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(UnitsText.figure(model.units)) \(strings.units(model.units))")
        .accessibilityValue(spokenDetails)
        .accessibilityIdentifier("units")
    }

    private func line(hasWord: Bool, isStatusShort: Bool) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: layout.figureGap) {
            Figure(units: model.units)
                .fixedSize()
            if hasWord {
                Text(strings.units(model.units))
                    .neue(13)
                    .foregroundStyle(Theme.supporting.color)
                    .fixedSize()
            }
            Spacer(minLength: 0)
            if let status {
                StatusMark(picture: status.picture, text: isStatusShort ? status.short : status.text)
                    .fixedSize()
                    // Between the clock and the scale, whatever the baseline.
                    .offset(y: layout.statusDrop)
            }
        }
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
    }

    private var status: (picture: Picture, text: String, short: String?)? {
        if model.waitingCount > 0 {
            return (model.isWaitingForPhone ? .phone : .cloud, strings.toSend(model.waitingCount), "\(model.waitingCount)")
        }
        return model.isShared ? (.people, strings.shared, nil) : nil
    }

    private var spokenDetails: String {
        [
            strings.scaleStep(model.step.rawValue + 1, SessionStep.allCases.count),
            model.isShared ? strings.shared : nil,
            model.waitingCount > 0 ? strings.toSend(model.waitingCount) : nil,
            model.isWaitingForPhone ? strings.openPhone : nil,
        ]
        .compactMap { $0 }
        .joined(separator: ", ")
    }
}

/// The big number. It rolls to the next one.
struct Figure: View {
    let units: Double

    @Environment(\.watchLayout) private var layout
    @Environment(\.accessibilityReduceMotion) private var isMotionReduced

    var body: some View {
        Text(UnitsText.figure(units))
            .neue(layout.figureSize, .bold)
            .tracking(layout.figureTracking)
            .monospacedDigit()
            .foregroundStyle(Theme.text.color)
            .lineLimit(1)
            .contentTransition(isMotionReduced ? .opacity : .numericText(value: units))
            .animation(.snappy(duration: 0.3), value: units)
            // It can't grow into the clock.
            .dynamicTypeSize(...DynamicTypeSize.xxLarge)
    }
}

/// A mark for something that isn't so on most nights.
private struct StatusMark: View {
    let picture: Picture
    let text: String?

    @Environment(\.watchLayout) private var layout

    var body: some View {
        // A picture has no baseline of its own.
        let descent = layout.statusIcon * 0.16
        HStack(alignment: .firstTextBaseline, spacing: 4) {
            PictureView(picture: picture, size: layout.statusIcon)
                .alignmentGuide(.firstTextBaseline) { $0[.bottom] - descent }
            if let text {
                Text(text).neue(12)
            }
        }
        .foregroundStyle(Theme.supporting.color)
    }
}

/// The phone's four-step units scale: the steps reached are all in the colour
/// of the latest one.
struct ScaleLine: View {
    let step: SessionStep
    let palette: WatchPalette

    @Environment(\.watchLayout) private var layout

    var body: some View {
        HStack(spacing: layout.scaleGap) {
            ForEach(SessionStep.allCases, id: \.self) { segment in
                let isReached = segment.rawValue <= step.rawValue
                let color = step.rgb(in: palette)
                RoundedRectangle(cornerRadius: layout.scaleRadius)
                    .fill(isReached ? color.color : Theme.card.color)
                    .strokeBorder(
                        isReached ? color.edge(on: Theme.background).color : Theme.border.color,
                        lineWidth: layout.hairline
                    )
            }
        }
        .frame(height: layout.scaleHeight)
        .animation(.easeOut(duration: 0.25), value: step)
    }
}
