import SwiftUI

/// The page every wrist raise opens on: how much it is, and one large button
/// that logs one more.
struct AddPage: View {
    let model: WatchModel
    let isFront: Bool

    @Environment(\.watchLayout) private var layout
    @Environment(\.watchStrings) private var strings

    var body: some View {
        ZStack(alignment: .top) {
            if model.phase == .firstDrink {
                title
            } else {
                HeadView(model: model)
            }
            WheelView(model: model, isFront: isFront)
                .padding(.top, layout.wheelTop)
            FootRow(model: model)
                .frame(maxHeight: .infinity, alignment: .bottom)
        }
        // With nothing in the last row the rest would sink to the middle.
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    }

    private var title: some View {
        Text(strings.startWithDrink)
            .neue(layout.titleSize, .bold)
            .fits(lines: 2, downTo: 0.5)
            .foregroundStyle(Theme.text.color)
            .frame(
                width: layout.clockClearWidth,
                height: layout.wheelTop - layout.titleTop,
                alignment: .topLeading
            )
            .padding(.leading, layout.headInset)
            .padding(.top, layout.titleTop)
            .frame(maxWidth: .infinity, alignment: .leading)
            .dynamicTypeSize(...DynamicTypeSize.accessibility1)
            .accessibilityAddTraits(.isHeader)
            .accessibilityIdentifier("first-drink")
    }
}
