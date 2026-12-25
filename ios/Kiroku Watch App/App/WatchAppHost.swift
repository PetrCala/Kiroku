import Foundation
import Observation

/// Decides which app this is: the rebuilt screens or the ones before them
/// (docs/apple-watch.md §8).
///
/// It exists without a screen too, because Siri or a widget can wake the app to
/// log a drink and never show it. Only one of the two apps is ever alive: both
/// would write the same queue of ops.
@MainActor
@Observable
final class WatchAppHost {
    static let shared = WatchAppHost()

    /// The rebuilt app, `nil` while the old screens are the ones to show.
    private(set) var model: WatchModel?

    /// Counts the changes from one app to the other, so that what is left of the
    /// one before can tell that its turn is over.
    @ObservationIgnored private(set) var turn = 0

    @ObservationIgnored private let phone: WatchProfileStore
    @ObservationIgnored private let makeService: (WatchProfileStore) -> PhoneSessionService
    @ObservationIgnored private var service: PhoneSessionService?

    init(
        phone: WatchProfileStore = .shared,
        makeService: @escaping (WatchProfileStore) -> PhoneSessionService = { PhoneSessionService(phone: $0) }
    ) {
        self.phone = phone
        self.makeService = makeService
    }

    func start() {
        #if DEBUG
        if let fixture = Fixture.current {
            model = fixture.makeModel()
            return
        }
        #endif
        phone.observe(self) { [weak self] in self?.choose() }
        choose()
    }

    private func choose() {
        guard WatchAppHost.showsRebuild(isOn: phone.isRebuildOn, live: phone.live) else {
            service?.stop()
            if service != nil {
                turn += 1
            }
            service = nil
            model?.stop()
            model = nil
            DrinkLogCenter.logger = nil
            // The old screens log nothing from outside the app.
            GlanceCenter.publish(.launcher)
            return
        }
        guard model == nil else {
            return
        }
        turn += 1
        let service = makeService(phone)
        let model = WatchModel(service: service, profiles: phone)
        self.service = service
        self.model = model
        DrinkLogCenter.logger = model
    }

    /// A legacy session opens in the old screens, which are the ones that can
    /// write it.
    static func showsRebuild(isOn: Bool, live: PhoneContext.LiveSession?) -> Bool {
        guard isOn else {
            return false
        }
        if case let .session(session) = live {
            return session.isSchemaV2
        }
        return true
    }
}
