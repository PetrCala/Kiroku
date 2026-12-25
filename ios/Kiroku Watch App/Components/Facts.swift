import SwiftUI

/// Short facts in one line with dots between them, or below one another where
/// the line is too short for them.
struct Facts: View {
    let items: [String]
    /// What VoiceOver says, where that isn't what is written.
    let spoken: [String]

    var body: some View {
        ViewThatFits(in: .horizontal) {
            Text(items.joined(separator: " · "))
                .fixedSize()
            VStack(alignment: .leading, spacing: 0) {
                ForEach(items, id: \.self) { Text($0).fits() }
            }
        }
        .neue(13)
        .foregroundStyle(Theme.supporting.color)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken.joined(separator: ", "))
    }
}
