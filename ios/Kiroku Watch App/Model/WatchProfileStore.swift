import Foundation

/// One application context from the phone, read for the rebuilt screens
/// (docs/apple-watch.md §6).
struct PhoneContext: Equatable, Sendable {
    enum LiveSession: Equatable, Sendable {
        case none
        /// There is one, but this build can't read it. Not the same as none:
        /// the night isn't over.
        case unreadable
        case session(DrinkingSession)
    }

    /// `nil` when signed out.
    var uid: String?
    /// `nil` when the context doesn't say.
    var rebuild: Bool?
    var profile: WatchProfile?
    var live: LiveSession

    init(_ context: [String: Any]) {
        let isSignedIn = context["signedIn"] as? Bool ?? false
        uid = isSignedIn ? context["uid"] as? String : nil
        // The rebuilt screens write schema 2 sessions only.
        rebuild = (context["watchRebuild"] as? Bool).map { $0 && context["sessionsV2Schema"] as? Bool == true }
        profile = PhoneContext.decode(WatchProfile.self, from: context["profile"])
        if context["ongoingSession"] == nil {
            live = .none
        } else if let session = PhoneContext.decode(DrinkingSession.self, from: context["ongoingSession"]) {
            live = session.ongoing ? .session(session) : .none
        } else {
            live = .unreadable
        }
    }

    private static func decode<Value: Decodable>(_ type: Value.Type, from json: Any?) -> Value? {
        guard let data = (json as? String)?.data(using: .utf8) else {
            return nil
        }
        return try? JSONDecoder().decode(type, from: data)
    }
}

/// What the phone last said about the account, the flag and the user's own
/// settings, kept over restarts so that a cold start is right at once.
@MainActor
final class WatchProfileStore: ProfileSource {
    static let shared = WatchProfileStore()

    private struct Saved: Codable, Equatable {
        var uid: String?
        var rebuild = false
        var profile = WatchProfile.default
    }

    private struct Observer {
        weak var owner: AnyObject?
        let handler: @MainActor () -> Void
    }

    static let key = "kiroku.watchProfile.v1"

    private let defaults: UserDefaults
    private var saved: Saved
    /// In the order they came: whoever decides which app this is goes first.
    private var observers: [Observer] = []

    /// The phone's live session as of the last context, `nil` until this launch
    /// has seen one.
    private(set) var live: PhoneContext.LiveSession?
    /// Whether any context was ever read here. Before that, the account may be
    /// one from a build that didn't keep it.
    private(set) var hasHeard: Bool

    var uid: String? { saved.uid }
    var isRebuildOn: Bool { saved.rebuild }
    var profile: WatchProfile { saved.profile }

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        let data = defaults.data(forKey: WatchProfileStore.key)
        let kept = data.flatMap { try? JSONDecoder().decode(Saved.self, from: $0) }
        saved = kept ?? Saved()
        hasHeard = kept != nil
    }

    /// Called from WatchConnectivity's own queue, after the credential has been
    /// taken care of.
    nonisolated static func receive(_ context: [String: Any]) {
        let read = PhoneContext(context)
        DispatchQueue.main.async {
            MainActor.assumeIsolated { shared.apply(read) }
        }
    }

    func apply(_ context: PhoneContext) {
        var next = saved
        if let uid = context.uid {
            next.rebuild = context.rebuild ?? false
            if let profile = context.profile {
                next.profile = profile
            } else if uid != saved.uid {
                next.profile = .default
            }
            next.uid = uid
        } else {
            // Signing out must not bring the old screens back for a moment, so
            // the flag stays unless the phone says otherwise.
            next.rebuild = context.rebuild ?? saved.rebuild
            next.uid = nil
            next.profile = .default
        }
        live = context.uid == nil ? PhoneContext.LiveSession.none : context.live
        hasHeard = true
        if next != saved || defaults.data(forKey: WatchProfileStore.key) == nil {
            saved = next
            if let data = try? JSONEncoder().encode(next) {
                defaults.set(data, forKey: WatchProfileStore.key)
            }
        }
        // One of them can make another one leave, and that one is no longer told.
        for observer in observers where observers.contains(where: { $0.owner != nil && $0.owner === observer.owner }) {
            observer.handler()
        }
    }

    func observe(_ owner: AnyObject, _ handler: @escaping @MainActor () -> Void) {
        stopObserving(owner)
        observers.append(Observer(owner: owner, handler: handler))
    }

    func stopObserving(_ owner: AnyObject) {
        observers.removeAll { $0.owner == nil || $0.owner === owner }
    }
}
