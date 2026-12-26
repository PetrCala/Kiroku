import SwiftUI

/// The night in one look, when it is over.
struct SummaryScreen: View {
    let summary: NightSummary
    let palette: WatchPalette
    let dismiss: () -> Void

    @Environment(\.watchLayout) private var layout
    @Environment(\.watchStrings) private var strings

    var body: some View {
        FittingScreen(alignment: .bottom) {
            VStack(alignment: .leading, spacing: layout.messageGap) {
                VStack(alignment: .leading, spacing: 0) {
                    Text(summary.title ?? strings.endedOnPhone)
                        .neue(13)
                        .foregroundStyle(Theme.supporting.color)
                        .fits(lines: 2)
                    HStack(alignment: .firstTextBaseline, spacing: layout.figureGap) {
                        Figure(units: summary.units)
                        Text(strings.units(summary.units))
                            .neue(13)
                            .foregroundStyle(Theme.supporting.color)
                            .fits()
                    }
                }
                NightBarView(bar: summary.bar, palette: palette)
                Facts(items: facts(strings.duration), spoken: facts(strings.spokenDuration))
                    .padding(.bottom, layout.messageGap / 2)
                    .accessibilityIdentifier("summary")
                Pill(strings.done, .plain, action: dismiss)
                    .accessibilityIdentifier("done")
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private func facts(_ duration: (TimeInterval) -> String) -> [String] {
        [strings.drinks(summary.drinkCount), summary.duration.map(duration)].compactMap { $0 }
    }
}
