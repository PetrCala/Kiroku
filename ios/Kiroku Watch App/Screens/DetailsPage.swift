import SwiftUI

/// The session as a list, newest drink first, and the way to end it.
struct DetailsPage: View {
    let model: WatchModel

    @Environment(\.watchLayout) private var layout
    @Environment(\.watchStrings) private var strings

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: layout.rowGap) {
                heading
                    .padding(.horizontal, layout.listTextInset)
                finish
                    .padding(.vertical, layout.rowGap / 2)
                if model.isWaitingForPhone {
                    note(strings.openPhoneToSend)
                        .padding(.bottom, layout.rowGap / 2)
                        .accessibilityIdentifier("phone-note")
                }
                if model.drinks.isEmpty {
                    note(strings.nothingYet)
                }
                ForEach(Array(model.drinks.reversed().enumerated()), id: \.element.id) { index, drink in
                    Button { model.ask(.drink(drink)) } label: {
                        DrinkRow(drink: drink, timeZone: model.timeZone)
                    }
                    .buttonStyle(PressStyle())
                    .accessibilityHint(strings.removeDrink)
                    .accessibilityIdentifier("drink-row-\(index)")
                }
            }
            .padding(.horizontal, layout.listInset)
            .padding(.top, layout.contentTop)
            .padding(.bottom, layout.contentBottom)
        }
        .foregroundStyle(Theme.text.color)
        .mask { FadeAtEdges(bottom: layout.contentBottom / 2) }
    }

    private var heading: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(model.sessionName)
                .neue(17, .bold)
                .fits(lines: 3)
                .accessibilityAddTraits(.isHeader)
            // The minute it shows can be a little late. It must not cost a
            // redraw every second.
            TimelineView(.everyMinute) { _ in
                Facts(items: times(ClockText.elapsed), spoken: times(strings.spokenDuration))
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("session")
    }

    /// When it began and how long it has been. Spoken, 2:13 would be a time of
    /// day too.
    private func times(_ elapsed: (TimeInterval) -> String) -> [String] {
        guard let startedAt = model.startedAt else {
            return []
        }
        return [
            strings.from(ClockText.time(startedAt, in: model.timeZone)),
            elapsed(model.now().timeIntervalSince(startedAt)),
        ]
    }

    @ViewBuilder
    private var finish: some View {
        if !model.canFinish {
            note(strings.sharedNote)
                .accessibilityIdentifier("shared-note")
        } else if model.drinks.isEmpty {
            Pill(strings.discardSession, .danger) { model.ask(.discarding) }
                .accessibilityIdentifier("discard-session")
        } else {
            Pill(strings.endSession, .outline) { model.ask(.ending) }
                .accessibilityIdentifier("end-session")
        }
    }

    private func note(_ text: String) -> some View {
        Text(text)
            .neue(13)
            .foregroundStyle(Theme.supporting.color)
            .padding(.horizontal, layout.listTextInset)
    }
}

private struct DrinkRow: View {
    let drink: OwnDrink
    let timeZone: TimeZone

    @Environment(\.watchLayout) private var layout
    @Environment(\.watchStrings) private var strings

    var body: some View {
        HStack(spacing: layout.rowSpacing) {
            DrinkPicture(drink: drink.key, size: layout.rowIcon)
            // At the largest text sizes the time goes below the name.
            ViewThatFits(in: .horizontal) {
                HStack(spacing: layout.rowSpacing) {
                    texts.fixedSize()
                    Spacer(minLength: 0)
                    time
                }
                VStack(alignment: .leading, spacing: 1) {
                    texts
                    time
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .padding(.horizontal, layout.rowPadding)
        .padding(.vertical, 5)
        .frame(maxWidth: .infinity, minHeight: layout.rowHeight, alignment: .leading)
        .background(Theme.card.color, in: RoundedRectangle(cornerRadius: layout.rowRadius))
        .contentShape(RoundedRectangle(cornerRadius: layout.rowRadius))
        .accessibilityElement(children: .combine)
    }

    private var texts: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(strings.name(of: drink))
                .neue(14, .bold)
            if !drink.isDefaultServing {
                Text(strings.serving(drink.serving))
                    .neue(11)
                    .foregroundStyle(Theme.supporting.color)
            }
        }
    }

    private var time: some View {
        Text(ClockText.time(drink.date, in: timeZone))
            .neue(13)
            .foregroundStyle(Theme.supporting.color)
            .fixedSize()
    }
}

/// Lets a scrolled list fade out before it reaches the system's clock, and at
/// the bottom before it reaches the page dots.
struct FadeAtEdges: View {
    var bottom: CGFloat = 0

    @Environment(\.watchLayout) private var layout

    var body: some View {
        VStack(spacing: 0) {
            LinearGradient(
                stops: [
                    .init(color: .clear, location: 0.55),
                    .init(color: .black, location: 1),
                ],
                startPoint: .top,
                endPoint: .bottom
            )
            .frame(height: layout.contentTop)
            Color.black
            LinearGradient(colors: [.black, .clear], startPoint: .top, endPoint: .bottom)
                .frame(height: bottom)
        }
        .ignoresSafeArea()
    }
}
