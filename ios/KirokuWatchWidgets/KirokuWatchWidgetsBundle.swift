//
//  KirokuWatchWidgetsBundle.swift
//  KirokuWatchWidgets
//
//  Entry point of the watch's WidgetKit extension.
//

import SwiftUI
import WidgetKit

@main
struct KirokuWatchWidgetsBundle: WidgetBundle {
    /// Whether the system can run a button's intent in the app without opening
    /// it. A bundle can't say "else", so the control for the versions before
    /// needs the opposite spelled out: both have one kind, and only one of them
    /// may be there.
    private var logsInBackground: Bool {
        if #available(watchOS 27.0, *) {
            return true
        }
        return false
    }

    var body: some Widget {
        GlanceWidget()
        if #available(watchOS 27.0, *) {
            LogDrinkControl()
        }
        if #available(watchOS 26.0, *), !logsInBackground {
            LogDrinkInAppControl()
        }
    }
}
