import SwiftUI

/// The night drink by drink, each in the colour the night had reached with it.
struct NightBarView: View {
    let bar: NightBar
    let palette: WatchPalette

    @Environment(\.watchLayout) private var layout

    var body: some View {
        GeometryReader { area in
            // The gaps come off every block alike, so that a full bar ends
            // where the screen's texts do.
            let gaps = layout.nightGap * CGFloat(max(0, bar.blocks.count - 1))
            let width = max(0, area.size.width - gaps)
            HStack(spacing: layout.nightGap) {
                ForEach(Array(bar.blocks.enumerated()), id: \.offset) { _, block in
                    let color = block.step.rgb(in: palette)
                    let shape = RoundedRectangle(cornerRadius: layout.scaleRadius)
                    shape
                        .fill(color.color)
                        .strokeBorder(color.edge(on: Theme.background).color, lineWidth: layout.hairline)
                        .frame(width: max(1, width * block.fraction))
                }
            }
        }
        .frame(height: layout.nightHeight)
        .accessibilityHidden(true)
    }
}
