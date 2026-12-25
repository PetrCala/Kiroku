import SwiftUI

/// The bottom row of the Add page: the last drink with its Undo, a removed one
/// with the way back, or before the first drink the way to start without one.
struct FootRow: View {
    let model: WatchModel

    @Environment(\.watchLayout) private var layout
    @Environment(\.watchStrings) private var strings
    @Environment(\.isLuminanceReduced) private var isDimmed

    var body: some View {
        Group {
            if model.phase == .firstDrink {
                if !isDimmed {
                    startEmpty
                }
            } else if let offer = model.undoOffer, !isDimmed {
                removed(offer.drink)
            } else if let drink = model.lastDrink {
                last(drink)
            }
        }
        .frame(maxWidth: .infinity)
        .frame(height: layout.footHeight)
        .padding(.horizontal, layout.footInset)
        .padding(.bottom, layout.footBottom)
        .animation(.easeOut(duration: 0.2), value: model.undoOffer)
        .animation(.easeOut(duration: 0.2), value: model.lastDrink)
    }

    private var startEmpty: some View {
        Button { model.startEmpty() } label: {
            Text(strings.startWithout)
                .neue(13, .bold)
                .fits()
                .foregroundStyle(Theme.text.color)
                .padding(.horizontal, layout.footPadding)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .overlay(Capsule(style: .circular).strokeBorder(Theme.border.color, lineWidth: layout.line))
                .contentShape(Capsule())
        }
        .buttonStyle(PressStyle())
        .accessibilityIdentifier("start-empty")
    }

    private func last(_ drink: OwnDrink) -> some View {
        HStack(spacing: 0) {
            HStack(spacing: layout.footGap) {
                DrinkPicture(drink: drink.key, size: layout.footIcon)
                // The name goes first when there is no room for both: the
                // picture says it as well.
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: layout.footGap) {
                        Text(strings.name(of: drink.key))
                            .neue(13, .bold)
                            .fixedSize()
                        time(of: drink)
                            .fixedSize()
                    }
                    time(of: drink)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.leading, layout.footPadding)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(strings.lastDrink)
            .accessibilityValue(spoken(drink))
            .accessibilityIdentifier("last-drink")

            if !isDimmed {
                undo { model.takeBackLast() } label: {
                    Text(strings.undo)
                        .foregroundStyle(Theme.text.color)
                        .padding(.horizontal, layout.footPadding)
                        .frame(maxHeight: .infinity)
                        .background(Theme.border.color)
                }
                .accessibilityIdentifier("undo")
            }
        }
        .foregroundStyle(Theme.text.color)
        .background(isDimmed ? Theme.background.color : Theme.card.color)
        .clipShape(Capsule())
    }

    private func removed(_ drink: OwnDrink) -> some View {
        HStack(spacing: 0) {
            ViewThatFits(in: .horizontal) {
                Text(strings.drinkRemoved(strings.name(of: drink.key)))
                    .fixedSize()
                HStack(spacing: layout.footGap) {
                    DrinkPicture(drink: drink.key, size: layout.footIcon)
                    Text(strings.removed)
                        .fits(downTo: 0.5)
                }
            }
            .neue(13, .bold)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.leading, layout.footPadding)
            undo { model.putBack() } label: {
                Text(strings.undo)
                    .underline()
                    .padding(.horizontal, layout.footPadding)
                    .frame(maxHeight: .infinity)
            }
            .accessibilityIdentifier("put-back")
        }
        .foregroundStyle(Theme.dark.color)
        .background(Theme.text.color)
        .clipShape(Capsule())
        // A larger Undo would leave no room to say what was removed.
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
    }

    /// A small button that takes the touches around it as well.
    private func undo(_ action: @escaping () -> Void, @ViewBuilder label: () -> some View) -> some View {
        Button(action: action) {
            label()
                .neue(13, .bold)
                .fits()
                .contentShape(Rectangle().inset(by: -layout.footBottom / 2))
        }
        .buttonStyle(FadeStyle())
        .layoutPriority(1)
    }

    private func time(of drink: OwnDrink) -> some View {
        Text(ClockText.time(drink.date, in: model.timeZone))
            .neue(13)
            .foregroundStyle(Theme.supporting.color)
            .fits()
    }

    private func spoken(_ drink: OwnDrink) -> String {
        strings.drinkAt(strings.name(of: drink.key), ClockText.time(drink.date, in: model.timeZone))
    }
}

/// For a button that is part of something larger, which must not shrink away
/// from the rest of it.
struct FadeStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.opacity(configuration.isPressed ? 0.6 : 1)
    }
}
