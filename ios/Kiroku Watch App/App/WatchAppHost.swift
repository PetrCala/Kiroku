import Combine
import Foundation
import Observation

/// Decides which app this is: the rebuilt screens or the ones before them
/// (docs/apple-watch.md §8).
///
/// It exists without a screen too, because Siri or a widget can wake the app to
/// log a drink and never show it. Only one of the two apps is ever alive. Each
/// has its own queue of what is still to be sent, see ``SessionSync``.
@MainActor
@Observable
final class WatchAppHost {
    static let shared = WatchAppHost()

    /// The rebuilt app, `nil` while the old screens are the ones to show.
    private(set) var model: WatchModel?

    /// Whether the old screens are the ones in use. They hear of a change before
    /// the other app starts.
    @ObservationIgnored let showsOldScreens = CurrentValueSubject<Bool, Never>(true)

    @ObservationIgnored private let phone: WatchProfileStore
    @ObservationIgnored private let makeService: @MainActor (WatchProfileStore) -> SessionService
    @ObservationIgnored private var service: SessionService?

    init(
        phone: WatchProfileStore = .shared,
        makeService: @escaping @MainActor (WatchProfileStore) -> SessionService = WatchAppHost.service
    ) {
        self.phone = phone
        self.makeService = makeService
    }

    private static func service(phone: WatchProfileStore) -> SessionService {
        ScreenshotMode.isEnabled ? ScreenshotService(phone: phone) : SyncedSessionService(phone: phone)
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
            service = nil
            model?.stop()
            model = nil
            DrinkLogCenter.logger = nil
            // The old screens log nothing from outside the app.
            GlanceCenter.publish(.launcher)
            showsOldScreens.send(true)
            return
        }
        guard model == nil else {
            return
        }
        showsOldScreens.send(false)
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

/// The sessions ended or thrown away on this watch, kept over a restart and
/// over a change from one app to the other. Until the phone app is opened again,
/// its last word can still call them live.
struct FinishedSessions {
    static let key = "kiroku.finishedSessions.v1"
    /// How many are worth keeping.
    private static let limit = 20

    var defaults: UserDefaults = .standard

    var ids: [String] { defaults.stringArray(forKey: Self.key) ?? [] }

    func add(_ id: String) {
        defaults.set(Array((ids.filter { $0 != id } + [id]).suffix(Self.limit)), forKey: Self.key)
    }

    /// The one behind the old screens.
    func makeController() -> LiveSessionController {
        LiveSessionController(finishedIds: ids, onFinish: add)
    }
}
