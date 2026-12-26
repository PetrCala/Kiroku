import Foundation

/// The pure (Foundation-only) state machine behind the watch's live-session UI
/// (docs/apple-watch.md). It owns the single
/// source of truth (one optional ``DrinkingSession``) and the rules the SwiftUI
/// view model wraps:
///
///   - **Reflect the phone.** When the watch is idle it adopts the ongoing
///     session the phone bridges over (``reflectOngoing(_:)``), so opening the
///     watch app while a session is live on the phone shows that session.
///   - **No bounce after finishing.** A saved/discarded session's id is
///     remembered so a lagging phone snapshot of the just-finished session isn't
///     re-adopted straight back into the UI.
///   - **Watch owns its own drinks.** On a Sessions v2 session every `+`
///     appends an entry authored by the watch (`source: watch`) and `−` only
///     tombstones or reduces entries the watch itself added in this run.
///     On a legacy session there are no entry ids to own, so `+`/`−` fall back
///     to one timestamp bucket the watch picks when the session becomes active.
///     Either way a watch subtraction can never delete a drink the phone
///     logged; adopted phone drinks stay intact and still count toward the
///     displayed total.
///
///   - **A v2 session records the ops its changes imply.** Each mutation
///     appends to ``takePendingOps()``, which the view model drains into
///     ``SessionOpOutbox``. That is what retires the whole-session PUT, and
///     with it the watch/phone overwrite race: the watch's writes name only its
///     own entry keys, so the phone's drinks are untouchable by construction
///     rather than by the bucket workaround's convention.
///
///   - **Drinks have ids.** ``addDrink(_:serving:authorUid:now:entryId:)``,
///     ``removeDrink(id:now:)`` and ``restoreDrink(_:authorUid:now:entryId:)``
///     work on single entries of a v2 session, whichever device logged them,
///     and ``absorb(_:)`` brings in what another device did meanwhile. `+`/`−`
///     are for the older screens.
///
/// It performs no networking and holds no credential; the view model reads
/// ``currentSession()`` / ``makeFinalized()`` / ``takePendingOps()`` and POSTs
/// via `KirokuAPI`, then calls ``markFinished()`` on success. Keeping the state
/// transitions here (and off the main actor and WatchKit) is what makes them
/// host-unit-testable.
public final class LiveSessionController {
    /// The live session being logged, or `nil` when idle (no active session).
    public private(set) var liveSession: DrinkingSession?

    /// LEGACY ONLY. The timestamp-millisecond bucket the watch's `+`/`−`
    /// operate on in a legacy session, chosen when the session becomes active
    /// so watch units layer onto their own bucket rather than onto the phone's.
    ///
    /// It is a workaround for buckets having no identity: the watch cannot name
    /// a drink, so it claims a timestamp no one else is writing to and hopes.
    /// A Sessions v2 session needs none of it, because every drink is an entry
    /// with an id, and this field stays `nil` for one.
    private var unitBucketMillis: Int?

    /// The ids of the entries this watch added to the active Sessions v2
    /// session, oldest first. `−` only ever touches these, and a snapshot that
    /// doesn't have them yet can't take them away.
    private var watchEntryIds: [String] = []

    /// The ids of the entries removed here. A snapshot from before the removal
    /// can't bring them back; the server never does.
    private var removedEntryIds: Set<String> = []

    /// Whether the active session was ended here, so a snapshot from before
    /// that can't set it going again.
    private var endedHere = false

    /// Ids of sessions already saved/discarded from the watch, so a stale phone
    /// snapshot of one can't be re-adopted after the watch went idle.
    private var finishedIds: Set<String>

    /// Told of each session that finishes here.
    private let onFinish: ((String) -> Void)?

    /// Ops recorded for a Sessions v2 session since the last drain, oldest
    /// first. Empty on a legacy session, which writes whole sessions.
    private var pendingOps: [SessionOp] = []

    /// - Parameters:
    ///   - finishedIds: the sessions finished before the last restart. The phone's
    ///     last word on one can outlive that: WatchConnectivity repeats it at the
    ///     next launch.
    ///   - onFinish: where to keep the id of the next one.
    public init(
        liveSession: DrinkingSession? = nil,
        finishedIds: [String] = [],
        onFinish: ((String) -> Void)? = nil
    ) {
        self.liveSession = liveSession
        self.finishedIds = Set(finishedIds)
        self.onFinish = onFinish
    }

    // MARK: - Derived state

    /// Whether a live session is in progress (drives the session vs. start UI).
    public var isActive: Bool { liveSession != nil }

    /// The total units to display: every drink in the session (adopted phone
    /// drinks plus watch-added units).
    public var unitCount: Int { liveSession?.totalUnits ?? 0 }

    /// The session as it currently stands, for reads (e.g. to `discard` by id).
    public func currentSession() -> DrinkingSession? { liveSession }

    // MARK: - Adoption

    /// Whether the session was saved or discarded here. A caller that shows
    /// what the phone sends asks this first.
    public func hasFinished(_ id: String) -> Bool { finishedIds.contains(id) }

    /// Adopt the phone's ongoing session when the watch is idle. No-op (returns
    /// `false`) when a session is already active, when there is nothing ongoing,
    /// or when the snapshot is one this watch just finished. Returns whether the
    /// controller adopted (so the caller can refresh published state).
    @discardableResult
    public func reflectOngoing(
        _ session: DrinkingSession?,
        now: Int = DrinkingSession.nowMillis()
    ) -> Bool {
        guard liveSession == nil,
              let session,
              session.ongoing,
              !finishedIds.contains(session.id) else {
            return false
        }
        setActive(session, bucketMillis: now)
        return true
    }

    // MARK: - Lifecycle

    /// Begin a live session from the watch. Adopts the phone's ongoing session id
    /// when one is present (so watch taps land in the same session, no
    /// duplicate); otherwise mints a fresh session with `newId`. Returns the
    /// session to POST as the start of the session.
    ///   - schemaV2: when minting a fresh session, make it a Sessions v2 one
    ///     (the phone's `SESSIONS_V2_SCHEMA` flag, bridged as `sessionsV2Schema`).
    ///   - visibility: the visibility of a fresh Sessions v2 session, `nil` to
    ///     leave it to the server, which applies the user's own default.
    @discardableResult
    public func begin(
        adopting ongoing: DrinkingSession?,
        newId: String,
        now: Int = DrinkingSession.nowMillis(),
        timezone: String = TimeZone.current.identifier,
        schemaV2: Bool = false,
        visibility: String? = nil
    ) -> DrinkingSession {
        let session: DrinkingSession
        let isFresh: Bool
        if let ongoing, ongoing.ongoing, !finishedIds.contains(ongoing.id) {
            session = ongoing
            isFresh = false
        } else {
            session = DrinkingSession.newLive(
                id: newId,
                now: now,
                timezone: timezone,
                schemaV2: schemaV2,
                visibility: visibility
            )
            isFresh = true
        }
        setActive(session, bucketMillis: now)
        // Only a session the watch minted needs a `start`: one adopted from the
        // phone already exists on the server, and `start` against it would be a
        // no-op the server answers from the session it already has.
        if isFresh, session.isSchemaV2 {
            pendingOps.append(SessionOp.start(session, now: now))
        }
        return session
    }

    /// Make `session` the active one, whatever was active before: the session
    /// kept from the last launch, or another one going on the phone. Unlike
    /// ``reflectOngoing(_:now:)`` it asks nothing; see ``hasFinished(_:)``.
    ///
    /// Which entries the watch added is only known within a launch, so the ones
    /// with the watch's `source` count as its own, and every tombstone as
    /// removed here. Ops not yet taken stay: they name the session they are for.
    public func adopt(_ session: DrinkingSession) {
        let undrained = pendingOps
        setActive(session, bucketMillis: DrinkingSession.nowMillis())
        pendingOps = undrained
        guard session.isSchemaV2 else {
            return
        }
        let entries = (session.entries ?? [:]).sorted { ($0.value.ts, $0.key) < ($1.value.ts, $1.key) }
        watchEntryIds = entries.filter { $0.value.source == SessionEntry.watchSource }.map(\.key)
        removedEntryIds = Set(entries.filter { $0.value.deleted == true }.map(\.key))
        endedHere = !session.ongoing
    }

    // MARK: - Another device's copy

    /// What ``absorb(_:)`` made of a snapshot.
    public enum AbsorbResult: Equatable, Sendable {
        /// It is of another session, or says nothing new.
        case ignored
        /// The active session changed.
        case updated
    }

    /// Take over what another device, or the server, knows about the active
    /// session (docs/apple-watch.md §7).
    ///
    /// The snapshot is right about everything except what was done here and may
    /// not have reached it yet:
    ///   - an entry added here stays, as it is here, unless the snapshot has it
    ///     removed or edited later;
    ///   - an entry removed here stays removed;
    ///   - a session ended here stays ended.
    ///
    /// An entry that is in neither group and not in the snapshot is gone.
    /// Sessions v2 only: a legacy bucket has no identity to match by.
    @discardableResult
    public func absorb(_ snapshot: DrinkingSession) -> AbsorbResult {
        guard let current = liveSession,
              current.id == snapshot.id,
              current.isSchemaV2,
              snapshot.isSchemaV2 else {
            return .ignored
        }
        var entries = snapshot.entries ?? [:]
        for (id, mine) in current.entries ?? [:] {
            let theirs = entries[id]
            if theirs?.deleted == true {
                continue
            }
            if removedEntryIds.contains(id) {
                entries[id] = mine
            } else if watchEntryIds.contains(id), !isEdited(theirs, since: mine) {
                entries[id] = mine
            }
        }

        var merged = snapshot
        // As in a decoded session, where an empty map is no map.
        merged.entries = entries.isEmpty ? nil : entries
        if endedHere, snapshot.ongoing {
            merged.ongoing = false
            merged.endTime = current.endTime
        }
        guard merged != current else {
            return .ignored
        }
        liveSession = merged
        return .updated
    }

    /// Whether another device edited the entry after `mine` was written.
    ///
    /// An entry never edited here is compared by the edit alone, not against
    /// its time: that one is by the watch's clock and the edit by the server's,
    /// and a watch a minute ahead would hide an edit made right after.
    private func isEdited(_ theirs: SessionEntry?, since mine: SessionEntry) -> Bool {
        guard let theirEdit = theirs?.editedAt else {
            return false
        }
        guard let myEdit = mine.editedAt else {
            return true
        }
        return theirEdit > myEdit
    }

    // MARK: - Drinks by id

    /// Log one drink, now. Sessions v2 only, and only while the session is
    /// going on: the server would take a drink for a finished night too.
    ///
    /// The type's default serving goes out unsaid, as from the phone, because an
    /// entry without one reads as the default.
    ///
    /// - Returns: the new entry's id, `nil` when nothing was logged.
    @discardableResult
    public func addDrink(
        _ key: DrinkKey,
        serving: DrinkServing,
        authorUid: String,
        now: Int = DrinkingSession.nowMillis(),
        entryId: String = PushID.generate()
    ) -> String? {
        let named = ServingRules.override(serving, for: key)
        return log(
            SessionEntry(
                ts: now,
                key: key.rawValue,
                count: 1,
                volumeMl: named?.volumeMl,
                abv: named?.abv,
                source: SessionEntry.watchSource,
                authorUid: authorUid,
                targetUid: authorUid,
                createdAt: now
            ),
            id: entryId,
            now: now
        )
    }

    /// Remove an entry, whichever device logged it. The caller passes the user's
    /// own (``DrinkingSession/ownDrinks(uid:)``); the server refuses others.
    ///
    /// - Returns: the entry as it was, for ``restoreDrink(_:authorUid:now:entryId:)``,
    ///   or `nil` when there is no such drink.
    @discardableResult
    public func removeDrink(id: String, now: Int = DrinkingSession.nowMillis()) -> SessionEntry? {
        guard var session = liveSession,
              session.isSchemaV2,
              let entry = session.entries?[id],
              entry.isLive else {
            return nil
        }
        session.tombstoneEntry(id: id, atMillis: now)
        removedEntryIds.insert(id)
        pendingOps.append(SessionOp.deleteEntry(sessionId: session.id, entryId: id, now: now))
        liveSession = session
        return entry
    }

    /// Put back a drink ``removeDrink(id:now:)`` took away, as a new entry at
    /// the same time: the server never revives a removed one, and the phone's
    /// Undo does the same.
    ///
    /// - Returns: the new entry's id, `nil` when nothing was put back.
    @discardableResult
    public func restoreDrink(
        _ entry: SessionEntry,
        authorUid: String,
        now: Int = DrinkingSession.nowMillis(),
        entryId: String = PushID.generate()
    ) -> String? {
        log(
            SessionEntry(
                ts: entry.ts,
                key: entry.key,
                count: entry.count,
                volumeMl: entry.volumeMl,
                abv: entry.abv,
                source: SessionEntry.watchSource,
                authorUid: authorUid,
                targetUid: authorUid,
                createdAt: now
            ),
            id: entryId,
            now: now
        )
    }

    private func log(_ entry: SessionEntry, id: String, now: Int) -> String? {
        guard var session = liveSession,
              session.isSchemaV2,
              session.ongoing,
              !entry.authorUid.isEmpty else {
            return nil
        }
        session.addEntry(entry, id: id)
        watchEntryIds.append(id)
        pendingOps.append(SessionOp.addEntry(sessionId: session.id, entryId: id, entry: entry, now: now))
        liveSession = session
        return id
    }

    // MARK: - One unit at a time

    /// Add one unit of `key`: to the watch's own bucket on a legacy session, or
    /// as a new entry authored by `authorUid` (the signed-in uid) on a Sessions
    /// v2 session. Returns whether the state changed, so the caller can gate a
    /// haptic; `false` on a v2 session without an author to attribute to.
    @discardableResult
    public func addUnit(
        of key: DrinkKey = .other,
        authorUid: String? = nil,
        now: Int = DrinkingSession.nowMillis(),
        entryId: String = PushID.generate()
    ) -> Bool {
        guard var session = liveSession else {
            return false
        }
        if session.isSchemaV2 {
            guard let authorUid, !authorUid.isEmpty else {
                return false
            }
            let entry = SessionEntry(
                ts: now,
                key: key.rawValue,
                count: 1,
                source: SessionEntry.watchSource,
                authorUid: authorUid,
                targetUid: authorUid,
                createdAt: now
            )
            session.addEntry(entry, id: entryId)
            watchEntryIds.append(entryId)
            pendingOps.append(
                SessionOp.addEntry(
                    sessionId: session.id,
                    entryId: entryId,
                    entry: entry,
                    now: now
                )
            )
        } else {
            guard let bucket = unitBucketMillis else {
                return false
            }
            session.addDrinks(1, of: key, atMillis: bucket)
        }
        liveSession = session
        return true
    }

    /// Remove one unit of `key` from what the watch itself added: the watch's
    /// bucket on a legacy session, or the newest live entry the watch logged on
    /// a Sessions v2 session (tombstoned when it held one drink, reduced
    /// otherwise). Returns `false` (no haptic) when there is nothing of the
    /// watch's own to remove; a watch subtraction never deletes a drink the
    /// phone logged.
    @discardableResult
    public func subtractUnit(of key: DrinkKey = .other, now: Int = DrinkingSession.nowMillis()) -> Bool {
        guard var session = liveSession else {
            return false
        }
        if session.isSchemaV2 {
            guard let ownId = watchEntryIds.last(where: { id in
                guard let entry = session.entries?[id] else { return false }
                return entry.isLive && entry.key == key.rawValue
            }), let entry = session.entries?[ownId] else {
                return false
            }
            if entry.count > 1 {
                session.reduceEntry(id: ownId, by: 1, atMillis: now)
                // Absolute: the count it must end up with, not "one fewer", so
                // a replayed op cannot reduce it twice.
                pendingOps.append(
                    SessionOp.editEntryCount(
                        sessionId: session.id,
                        entryId: ownId,
                        count: entry.count - 1,
                        now: now
                    )
                )
            } else {
                session.tombstoneEntry(id: ownId, atMillis: now)
                removedEntryIds.insert(ownId)
                pendingOps.append(
                    SessionOp.deleteEntry(
                        sessionId: session.id,
                        entryId: ownId,
                        now: now
                    )
                )
            }
        } else {
            guard let bucket = unitBucketMillis else {
                return false
            }
            let owned = session.drinks?[String(bucket)]?[key.rawValue] ?? 0
            guard owned > 0 else {
                return false
            }
            session.addDrinks(-1, of: key, atMillis: bucket)
        }
        liveSession = session
        return true
    }

    /// The session to POST when saving a LEGACY session: a copy marked ended
    /// (`ongoing == false`, `end_time == now`). State is left untouched so a
    /// failed save can be retried; call ``markFinished()`` only once the write
    /// succeeds.
    ///
    /// A Sessions v2 session ends with ``makeEndOp(now:)`` instead: its drinks
    /// already reached the server as their own ops, so the close is one small
    /// op rather than a whole-session PUT that could overwrite whatever the
    /// phone logged in the meantime.
    public func makeFinalized(now: Int = DrinkingSession.nowMillis()) -> DrinkingSession? {
        guard var session = liveSession else {
            return nil
        }
        session.ongoing = false
        session.endTime = now
        return session
    }

    /// The `end` op that closes a Sessions v2 session, or `nil` when there is
    /// no live session or it is a legacy one (which saves through
    /// ``makeFinalized(now:)``).
    ///
    /// Also applied locally, so the controller's own copy reads as ended for
    /// the moment between the tap and the write landing.
    public func makeEndOp(now: Int = DrinkingSession.nowMillis()) -> SessionOp? {
        guard var session = liveSession, session.isSchemaV2 else {
            return nil
        }
        session.ongoing = false
        session.endTime = now
        liveSession = session
        endedHere = true
        return SessionOp.end(sessionId: session.id, endTime: now, now: now)
    }

    /// Take the ops recorded since the last drain, oldest first, and clear
    /// them. The view model hands these to ``SessionOpOutbox``; draining here
    /// keeps the controller from having to know whether a send succeeded.
    public func takePendingOps() -> [SessionOp] {
        let ops = pendingOps
        pendingOps = []
        return ops
    }

    /// Clear local state after a successful save or discard, remembering the id
    /// so a lagging phone snapshot of it isn't re-adopted (see ``reflectOngoing``).
    public func markFinished() {
        if let id = liveSession?.id {
            finishedIds.insert(id)
            onFinish?(id)
        }
        liveSession = nil
        unitBucketMillis = nil
        forgetEntries()
        pendingOps = []
    }

    // MARK: - Internals

    private func setActive(_ session: DrinkingSession, bucketMillis: Int) {
        liveSession = session
        // The bucket workaround is legacy-only now: a v2 session names its
        // drinks by entry id, so it never needs a timestamp to claim.
        unitBucketMillis = session.isSchemaV2 ? nil : bucketMillis
        forgetEntries()
        pendingOps = []
    }

    /// Drop what is only true of the session that was active.
    private func forgetEntries() {
        watchEntryIds = []
        removedEntryIds = []
        endedHere = false
    }
}
