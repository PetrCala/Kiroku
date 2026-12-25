import SwiftUI

/// The rebuilt app: which screen it is, and what lies over it.
struct WatchScreens: View {
    let model: WatchModel

    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.isLuminanceReduced) private var isDimmed
    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        GeometryReader { area in
            let layout = WatchLayout(
                screen: CGSize(
                    width: area.size.width + area.safeAreaInsets.leading + area.safeAreaInsets.trailing,
                    height: area.size.height + area.safeAreaInsets.top + area.safeAreaInsets.bottom
                ),
                safeTop: area.safeAreaInsets.top,
                isLargeText: textSize.isAccessibilitySize
            )
            ZStack {
                Theme.background.color
                screen
                    .allowsHitTesting(!isCovered)
                    .accessibilityHidden(isCovered)
                cover
            }
            .frame(width: layout.screen.width, height: layout.screen.height)
            .environment(\.watchLayout, layout)
            .environment(\.isDimmed, isDimmed)
            .environment(\.watchStrings, model.strings)
            .environment(\.locale, model.strings.locale)
            .ignoresSafeArea()
        }
        .background(Theme.background.color)
        .animation(.easeOut(duration: 0.2), value: stage)
        .animation(.easeOut(duration: 0.2), value: model.question)
        .animation(.easeOut(duration: 0.2), value: model.notice)
        .onChange(of: isAwake, initial: true) { _, isAwake in
            if isAwake {
                model.wristUp()
            } else {
                model.wristDown()
            }
        }
        .onOpenURL { model.open($0) }
    }

    private var isAwake: Bool { scenePhase == .active && !isDimmed }

    private var isCovered: Bool { model.question != nil || model.notice != nil }

    /// The screens that replace one another. The first drink turns one into the
    /// other without a change of screen.
    private enum Stage { case loading, signedOut, session, ended }

    private var stage: Stage {
        switch model.phase {
        case .loading: return .loading
        case .signedOut: return .signedOut
        case .firstDrink, .live: return .session
        case .ended: return .ended
        }
    }

    @ViewBuilder
    private var screen: some View {
        switch model.phase {
        case .loading:
            LoadingScreen()
        case .signedOut:
            SignedOutScreen()
        case .firstDrink, .live:
            SessionPages(model: model, isCovered: isCovered)
        case let .ended(summary):
            SummaryScreen(summary: summary, palette: model.profile.palette) { model.dismissSummary() }
        }
    }

    /// Not system sheets: those bring a close button of their own, and take the
    /// crown with them.
    @ViewBuilder
    private var cover: some View {
        if let notice = model.notice {
            NoticeScreen(notice: notice, isShared: model.isShared) { model.dismissNotice() }
                .transition(.opacity)
        } else if let question = model.question {
            QuestionScreen(model: model, question: question)
                .transition(.opacity)
        }
    }
}

/// Add, and Details one swipe to the left once there is a session.
private struct SessionPages: View {
    @Bindable var model: WatchModel
    let isCovered: Bool

    @Environment(\.watchLayout) private var layout
    @Environment(\.watchStrings) private var strings

    var body: some View {
        TabView(selection: $model.page) {
            AddPage(model: model, isFront: !isCovered && model.page == .add)
                .fullScreen(layout)
                .named(strings.addPage)
                .accessibilityHidden(model.page != .add)
                .tag(WatchModel.Page.add)
            if model.phase == .live {
                DetailsPage(model: model)
                    .fullScreen(layout)
                    .named(strings.detailsPage)
                    .accessibilityHidden(model.page != .details)
                    .tag(WatchModel.Page.details)
            }
        }
        .tabViewStyle(.page(indexDisplayMode: .never))
        .ignoresSafeArea()
        .overlay(alignment: .bottom) {
            if model.phase == .live {
                PageDots(page: model.page)
            }
        }
    }
}

private extension View {
    /// The pages are laid out on the whole screen, as their own top line is the
    /// clock's.
    func fullScreen(_ layout: WatchLayout) -> some View {
        frame(width: layout.screen.width, height: layout.screen.height)
            .ignoresSafeArea()
    }

    /// VoiceOver says the name on entering the page.
    func named(_ name: String) -> some View {
        accessibilityElement(children: .contain)
            .accessibilityLabel(name)
    }
}
