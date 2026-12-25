import SwiftUI

/// A screen with one thing to say and at most two answers. It stands in the
/// middle while it fits and scrolls when it doesn't.
struct MessageScreen<Answers: View>: View {
    let picture: Picture?
    let title: String
    let note: String?
    let identifier: String
    @ViewBuilder let answers: Answers

    @Environment(\.watchLayout) private var layout

    var body: some View {
        FittingScreen {
            VStack(spacing: layout.messageGap) {
                if let picture {
                    PictureView(picture: picture, size: layout.messageIcon)
                        .foregroundStyle(Theme.text.color)
                }
                Text(title)
                    .neue(17, .bold)
                    .foregroundStyle(Theme.text.color)
                    .accessibilityAddTraits(.isHeader)
                    .accessibilityIdentifier(identifier)
                if let note {
                    Text(note)
                        .neue(13)
                        .foregroundStyle(Theme.supporting.color)
                        .padding(.bottom, layout.messageGap / 2)
                }
                answers
            }
            .multilineTextAlignment(.center)
            .frame(maxWidth: .infinity)
        }
        .background(Theme.background.color)
    }
}

/// Content that scrolls only if it has to, clear of the system's clock.
struct FittingScreen<Content: View>: View {
    var alignment: Alignment = .center
    @ViewBuilder let content: Content

    @Environment(\.watchLayout) private var layout

    var body: some View {
        ViewThatFits(in: .vertical) {
            padded
                .fixedSize(horizontal: false, vertical: true)
            ScrollView { padded }
                .mask { FadeAtEdges() }
        }
        .frame(width: layout.screen.width, height: layout.screen.height, alignment: alignment)
    }

    private var padded: some View {
        content
            .padding(.horizontal, layout.messageInset)
            .padding(.top, layout.messageTop)
            .padding(.bottom, layout.messageBottom)
    }
}

struct SignedOutScreen: View {
    @Environment(\.watchStrings) private var strings

    var body: some View {
        MessageScreen(
            picture: .phone,
            title: strings.openPhone,
            note: strings.openPhoneNote,
            identifier: "signed-out"
        ) {}
    }
}

/// What is there before anything is known: where the button will be. Usually it
/// is gone before it is seen.
struct LoadingScreen: View {
    @Environment(\.watchLayout) private var layout
    @Environment(\.watchStrings) private var strings

    var body: some View {
        RoundedRectangle(cornerRadius: layout.buttonRadius)
            .strokeBorder(Theme.border.color, lineWidth: layout.outline)
            .frame(height: layout.buttonHeight)
            .padding(.horizontal, layout.buttonInset)
            .frame(height: layout.wheelHeight)
            .padding(.top, layout.wheelTop)
            .frame(maxHeight: .infinity, alignment: .top)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(strings.loading)
            .accessibilityIdentifier("loading")
    }
}

/// Something to answer: ending the session, throwing it away, or one of its
/// drinks.
struct QuestionScreen: View {
    let model: WatchModel
    let question: WatchModel.Question

    @Environment(\.watchStrings) private var strings

    var body: some View {
        switch question {
        case .ending:
            MessageScreen(
                picture: nil,
                title: strings.endQuestion,
                note: strings.endNote,
                identifier: "ending"
            ) {
                Pill(strings.endSession, .main) { model.end() }
                    .accessibilityIdentifier("confirm-end")
                Pill(strings.keepGoing, .plain) { model.dismissQuestion() }
                    .accessibilityIdentifier("keep-going")
            }
        case .discarding:
            MessageScreen(
                picture: nil,
                title: strings.discardQuestion,
                note: nil,
                identifier: "discarding"
            ) {
                Pill(strings.discardSession, .danger) { model.discard() }
                    .accessibilityIdentifier("confirm-discard")
                Pill(strings.keepGoing, .plain) { model.dismissQuestion() }
                    .accessibilityIdentifier("keep-going")
            }
        case let .drink(drink):
            MessageScreen(
                picture: Picture(drink.key),
                title: strings.drinkAt(
                    strings.name(of: drink),
                    ClockText.time(drink.date, in: model.timeZone)
                ),
                note: note(on: drink),
                identifier: "drink"
            ) {
                Pill(strings.removeDrink, .danger) { model.remove(drink) }
                    .accessibilityIdentifier("remove-drink")
                Pill(strings.keepIt, .plain) { model.dismissQuestion() }
                    .accessibilityIdentifier("keep-drink")
            }
        }
    }

    /// The serving, and the device if it wasn't the phone.
    private func note(on drink: OwnDrink) -> String {
        [strings.serving(drink.serving), strings.sources[drink.source]]
            .compactMap { $0 }
            .joined(separator: " · ")
    }
}

struct NoticeScreen: View {
    let notice: WatchModel.Notice
    let isShared: Bool
    let dismiss: () -> Void

    @Environment(\.watchStrings) private var strings

    var body: some View {
        switch notice {
        case .full:
            screen(
                strings.limitTitle(Int(DrinkCatalog.maxUnits)),
                isShared ? strings.sharedLimitNote : strings.limitNote,
                "full"
            )
        case let .refused(count):
            screen(strings.refusedTitle(count), strings.refusedNote, "refused")
        }
    }

    private func screen(_ title: String, _ note: String, _ identifier: String) -> some View {
        MessageScreen(picture: nil, title: title, note: note, identifier: identifier) {
            Pill(strings.ok, .plain, action: dismiss)
                .accessibilityIdentifier("notice-ok")
        }
    }
}
