import SwiftUI

struct RootView: View {
    let host: WatchAppHost

    var body: some View {
        if let model = host.model {
            WatchScreens(model: model)
                .withFixtureSettings()
        } else {
            ContentView()
        }
    }
}

private extension View {
    /// What a UI test asked for that the system can't be asked for.
    @ViewBuilder
    func withFixtureSettings() -> some View {
        #if DEBUG
        if let fixture = Fixture.current {
            modifier(FixtureSettings(fixture: fixture))
        } else {
            self
        }
        #else
        self
        #endif
    }
}
