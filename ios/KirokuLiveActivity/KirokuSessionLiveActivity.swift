//
//  KirokuSessionLiveActivity.swift
//  KirokuLiveActivity
//
//  How a live drinking session looks on the lock screen and in the Dynamic
//  Island (Sessions v2 RFC §8).
//
//  Two rules shape everything here. The elapsed time is always
//  `Text(timerInterval:)`, so the system ticks it in its own process and the
//  clock stays right while the app is suspended or dead. And every other string
//  arrives already localized in the content state, because the extension has no
//  access to the app's translations.
//

import ActivityKit
import SwiftUI
import WidgetKit

struct KirokuSessionLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: KirokuSessionAttributes.self) { context in
            SessionActivityView(state: context.state, startedAt: context.attributes.startedAt)
                .widgetURL(URL(string: context.attributes.deepLink))
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Label(context.state.name, systemImage: "wineglass")
                        .font(.headline)
                        .lineLimit(1)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    ElapsedTime(startedAt: context.attributes.startedAt)
                        .font(.headline.monospacedDigit())
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.trailing)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    HStack {
                        Text(context.state.unitsText)
                            .font(.title3.weight(.semibold))
                        Spacer()
                        if let drinks = context.state.drinksLine {
                            Text(drinks)
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                        }
                    }
                }
            } compactLeading: {
                Image(systemName: "wineglass")
            } compactTrailing: {
                ElapsedTime(startedAt: context.attributes.startedAt)
                    .font(.caption.monospacedDigit())
                    // Without a cap the compact region grows with the timer and
                    // crowds out whatever else the system wants to show there.
                    .frame(maxWidth: 48)
            } minimal: {
                Image(systemName: "wineglass")
            }
            .widgetURL(URL(string: context.attributes.deepLink))
        }
        .supportsSmallFamily()
    }
}

private extension WidgetConfiguration {
    /// The watch's Smart Stack and CarPlay draw `.small` from iOS 18 on. Without
    /// it they put the two halves of the Dynamic Island on a card.
    func supportsSmallFamily() -> some WidgetConfiguration {
        if #available(iOS 18.0, *) {
            return supplementalActivityFamilies([.small])
        } else {
            return self
        }
    }
}

// MARK: - Which card

/// The activity outside the Dynamic Island: the lock screen's card, or the small
/// one for the watch and the car.
struct SessionActivityView: View {
    let state: KirokuSessionAttributes.ContentState
    let startedAt: Date

    var body: some View {
        if #available(iOS 18.0, *) {
            CardForFamily(state: state, startedAt: startedAt)
        } else {
            LockScreenView(state: state, startedAt: startedAt)
        }
    }

    @available(iOS 18.0, *)
    private struct CardForFamily: View {
        @Environment(\.activityFamily) private var activityFamily

        let state: KirokuSessionAttributes.ContentState
        let startedAt: Date

        var body: some View {
            switch activityFamily {
            case .small:
                SmallSessionView(state: state, startedAt: startedAt)
                    .activityBackground()
            case .medium:
                LockScreenView(state: state, startedAt: startedAt)
            @unknown default:
                LockScreenView(state: state, startedAt: startedAt)
            }
        }
    }
}

// MARK: - Lock screen

private struct LockScreenView: View {
    @Environment(\.redactionReasons) private var redactionReasons

    let state: KirokuSessionAttributes.ContentState
    let startedAt: Date

    var body: some View {
        content
            .padding()
            .activityBackground()
    }

    @ViewBuilder
    private var content: some View {
        // A user who does not allow Live Activities on a locked phone gets
        // this view redacted: blank blocks until Face ID passes. iOS reports
        // either reason. The app cannot read that setting, so the card has to
        // explain itself.
        if redactionReasons.hideSession {
            PublicSummary(state: state)
                .unredacted()
        } else {
            details
        }
    }

    private var details: some View {
        HStack(alignment: .center, spacing: 16) {
            VStack(alignment: .leading, spacing: 6) {
                Text(state.name)
                    .font(.headline)
                    .lineLimit(1)
                Text(state.unitsText)
                    .font(.title2.weight(.semibold))
                if let drinks = state.drinksLine {
                    Text(drinks)
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
            }
            Spacer(minLength: 0)
            ElapsedTime(startedAt: startedAt)
                .font(.title2.monospacedDigit())
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.trailing)
        }
    }
}

/// What anyone holding the locked phone may read. It is drawn `.unredacted()`,
/// so it must say nothing about the session itself: no name, drinks or units,
/// no wine glass, and no timer, which would tell how long it has been going.
private struct PublicSummary: View {
    let state: KirokuSessionAttributes.ContentState

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(verbatim: "Kiroku")
                .font(.headline)
            if let status = state.publicStatus {
                Text(status)
                    .font(.subheadline)
            }
            if let hint = state.publicHint {
                Text(hint)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
            if let settingsHint = state.publicSettingsHint {
                Text(settingsHint)
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                    .padding(.top, 4)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// MARK: - Background

private extension View {
    /// iOS 17 wants a widget's background declared through
    /// `containerBackground`, and warns in the log when it is not. On 16.x the
    /// modifier does not exist, so the view keeps the system default there.
    @ViewBuilder
    func activityBackground() -> some View {
        if #available(iOS 17.0, *) {
            containerBackground(for: .widget) { Color.clear }
        } else {
            self
        }
    }
}
