//
//  LogDrinkControl.swift
//  KirokuWatchWidgets
//
//  The same button for Control Center, the Smart Stack and the Action button of
//  an Ultra. Controls exist from watchOS 26.
//

import AppIntents
import SwiftUI
import WidgetKit

@available(watchOS 26.0, *)
private struct NextDrinkProvider: ControlValueProvider {
    var previewValue: GlanceState.Drink? {
        GlanceEntry.sample.content.next
    }

    /// `nil` makes the control a launcher: signed out, or switched off.
    func currentValue() async throws -> GlanceState.Drink? {
        GlanceTimeline(record: GlanceStore.shared.load(), now: Date()).steps[0].content.next
    }
}

@available(watchOS 26.0, *)
@MainActor
private func logDrinkControl(
    action: @escaping (GlanceState.Drink?) -> some AppIntent
) -> some ControlWidgetConfiguration {
    StaticControlConfiguration(kind: GlanceKind.control, provider: NextDrinkProvider()) { next in
        ControlWidgetButton(action: action(next)) {
            if let next {
                Label(next.name, image: "\(next.key.glanceIcon).symbol")
                    .controlWidgetActionHint("Add \(next.name)")
            } else {
                Label(String("Kiroku"), image: "kiroku.mark.symbol")
                    .controlWidgetActionHint("Open")
            }
        }
        .tint(GlanceColor.brand)
    }
    .displayName("Log a drink")
    .description("Logs the drink Kiroku has ready for you.")
}

/// Logs in the background. One control per way to log, because a control's
/// button can't choose its action by the system's version.
@available(watchOS 27.0, *)
struct LogDrinkControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        logDrinkControl(action: LogDrinkInBackgroundIntent.init)
    }
}

/// watchOS 26: opens the app, which logs the drink. The same kind as the other,
/// so a control placed on 26 stays where it is after an update.
@available(watchOS 26.0, *)
struct LogDrinkInAppControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        logDrinkControl(action: LogDrinkInAppIntent.init)
    }
}
