//
//  GlancePublisher.swift
//  Kiroku Watch App
//
//  Carries what the app's model publishes to the widgets: writes it where they
//  can read it, then has the system draw them again.
//

import Foundation
import WidgetKit

@MainActor
enum GlancePublisher {
    /// Hooked up once, in `KirokuApp.init`.
    static func start() {
        GlanceCenter.onChange = { state in
            // A reload is worth asking for only when there is something new to
            // draw. The system counts them against a daily allowance.
            guard GlanceStore.shared.save(state) else {
                return
            }
            WidgetCenter.shared.reloadTimelines(ofKind: GlanceKind.widget)
            if #available(watchOS 11.0, *) {
                WidgetCenter.shared.invalidateRelevance(ofKind: GlanceKind.widget)
            }
            if #available(watchOS 26.0, *) {
                ControlCenter.shared.reloadControls(ofKind: GlanceKind.control)
            }
        }
    }
}
