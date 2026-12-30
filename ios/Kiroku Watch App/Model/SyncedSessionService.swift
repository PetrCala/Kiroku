import Foundation

/// ``SessionSync`` for the rebuilt screens: what they change goes in there, and
/// what there is to show comes from there.
///
/// It holds nothing that has to survive. The queue, the session and what is
/// over are on disk behind ``SessionSync``.
@MainActor
final class SyncedSessionService: SessionService {
    /// The live session. A drink the screens have had and that is no longer in
    /// it is in here as a removed one, because the screens keep a drink logged
    /// on this watch until they are told that it's gone.
    private(set) var session: DrinkingSession?

    var onChange: (() -> Void)?

    private let sync: SessionSync
    private let phone: WatchProfileStore

    init(phone: WatchProfileStore, sync: SessionSync = .shared) {
        self.phone = phone
        self.sync = sync
    }

    var accountUid: String? { sync.accountUid }

    var refusedCount: Int { sync.refusedCount }

    var needsPhone: Bool { sync.needsPhone }

    /// Counts drinks. A start or an end alone is still something waiting.
    var link: SessionLink {
        switch sync.link {
        case .connecting: return .connecting
        case .signedOut: return .signedOut
        case .ready: return .ready
        case .waiting: return .waiting(count: max(sync.waitingDrinks, 1))
        }
    }

    func start() {
        sync.onChange = { [weak self] in self?.follow() }
        phone.observe(self) { [weak self] in self?.readProfile() }
        readProfile()
        sync.start()
        follow()
    }

    func stop() {
        phone.stopObserving(self)
        sync.stop()
        onChange = nil
    }

    func submit(_ ops: [SessionOp], session: DrinkingSession) {
        // Without any, this is a copy of what came from here.
        if !ops.isEmpty {
            sync.submit(ops, session: session)
        }
    }

    func discard(sessionId: String) {
        sync.discard(sessionId: sessionId)
    }

    func refusalsSeen() {
        sync.refusalsSeen()
    }

    func refresh() {
        sync.refresh()
    }

    func flush(upTo seconds: Double) async {
        _ = await sync.flush(upTo: seconds)
    }

    // MARK: - Following

    private func readProfile() {
        sync.setAutoClose(afterHours: phone.profile.autoCloseHours)
    }

    private func follow() {
        let last = session
        // These screens write schema 2 only. A session from before that is one
        // for the old screens, see `WatchAppHost`.
        let live = sync.session.flatMap { $0.isSchemaV2 ? $0 : nil }
        session = live?.markingRemoved(since: last)
        onChange?()
    }
}

extension DrinkingSession {
    /// This session with every drink that `last` had and it hasn't, as a removed
    /// one. A drink that is back after that counts as edited since, or the
    /// screens would go on with the removed one.
    func markingRemoved(since last: DrinkingSession?) -> DrinkingSession {
        guard let last, last.id == id, let before = last.entries else {
            return self
        }
        var session = self
        for (entryId, entry) in before {
            let changedAt = entry.editedAt ?? entry.createdAt
            guard var now = session.entries?[entryId] else {
                session.addEntry(entry, id: entryId)
                if entry.isLive {
                    session.tombstoneEntry(id: entryId, atMillis: changedAt)
                }
                continue
            }
            if now.isLive, !entry.isLive {
                now.editedAt = max(now.editedAt ?? 0, changedAt + 1)
                session.entries?[entryId] = now
            }
        }
        return session
    }
}
