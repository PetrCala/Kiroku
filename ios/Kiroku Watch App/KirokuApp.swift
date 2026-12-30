//
//  KirokuApp.swift
//  Kiroku Watch App
//
//  Created by PetrCala on 29.06.2024.
//
// KirokuWatchCore is compiled into this target rather than linked as a
// module, so its types are already in scope with no import.
import SwiftUI

@main
struct KirokuApp: App {
    init() {
        #if DEBUG
        OldScreensFixture.current?.start()
        #endif

        // Touch the singleton at launch so WCSession starts activating (and the
        // last phone-delivered credential/session is restored) before any view
        // model action needs it.
        _ = SessionConnectivity.shared
        _ = SessionSync.shared

        // Before any screen, because a drink can be logged without one.
        WatchAppHost.shared.start()

        // No-op unless launched with -KirokuScreenshotMode, which only the
        // App Store capture job passes.
        ScreenshotMode.seed()
    }

    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            RootView(host: .shared)
        }
        .onChange(of: scenePhase, initial: true) { _, phase in
            SessionSync.shared.sceneChanged(isActive: phase == .active)
        }
        .backgroundTask(.watchConnectivity) {
            await SessionSync.shared.finishDeliveries()
        }
        .backgroundTask(.appRefresh(SessionSync.refreshTask)) {
            await SessionSync.shared.runInBackground()
        }
    }
}
