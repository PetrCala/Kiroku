import SwiftUI

/// Where one is of the two pages. The system's own dots sit higher and larger
/// than the last drink's row leaves room for.
struct PageDots: View {
    let page: WatchModel.Page

    @Environment(\.watchLayout) private var layout

    var body: some View {
        HStack(spacing: layout.dotGap) {
            ForEach([WatchModel.Page.add, .details], id: \.self) { each in
                Circle()
                    .fill(each == page ? Theme.supporting.color : Theme.border.color)
                    .frame(width: layout.dot, height: layout.dot)
            }
        }
        .animation(.easeOut(duration: 0.2), value: page)
        .padding(.bottom, layout.dotBottom)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}
