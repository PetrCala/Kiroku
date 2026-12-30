import Foundation

/// The rules for combining what different devices know about one session. Pure:
/// no clock, no storage, no network.
///
/// Every drink is an entry with an id of its own, so two copies of a session
/// combine entry by entry. The same rules the server and the phone follow
/// decide the rest: a deleted entry stays deleted, the later edit wins, and a
/// session that has ended doesn't come back to life.
public enum SessionReplica {
    // MARK: - Two copies

    /// Combine two copies of the same session. `newer` is the copy that arrived
    /// last: it settles the fields that carry no time of their own (the name,
    /// the note). The drinks come out the same whichever way round they go in.
    public static func merge(_ newer: DrinkingSession, over older: DrinkingSession) -> DrinkingSession {
        var merged = newer
        if newer.isSchemaV2 || older.isSchemaV2 {
            let entries = mergeEntries(newer.entries ?? [:], older.entries ?? [:])
            merged.schemaVersion = DrinkingSession.schemaVersionV2
            merged.drinks = nil
            merged.entries = entries.isEmpty ? nil : entries
        } else {
            // Legacy buckets have no identity beyond their timestamp.
            let drinks = (older.drinks ?? [:]).merging(newer.drinks ?? [:]) { old, new in
                new.keepingSizes(of: old)
            }
            merged.drinks = drinks.isEmpty ? nil : drinks
        }
        merged.name = newer.name ?? older.name
        merged.visibility = newer.visibility ?? older.visibility
        merged.shared = newer.shared ?? older.shared

        merged.ongoing = newer.ongoing && older.ongoing
        switch (newer.ongoing, older.ongoing) {
        case (true, true):
            merged.endTime = max(newer.endTime, older.endTime)
        case (false, _):
            merged.endTime = newer.endTime
        case (true, false):
            merged.endTime = older.endTime
        }
        return merged
    }

    /// Combine two `entries` maps. Commutative, associative and idempotent.
    public static func mergeEntries(_ a: SessionEntries, _ b: SessionEntries) -> SessionEntries {
        a.merging(b) { winner($0, $1) }
    }

    private static func winner(_ a: SessionEntry, _ b: SessionEntry) -> SessionEntry {
        if a == b {
            return a
        }
        let aDeleted = a.deleted == true
        let bDeleted = b.deleted == true
        if aDeleted != bDeleted {
            return aDeleted ? a : b
        }
        let aChanged = a.editedAt ?? a.createdAt
        let bChanged = b.editedAt ?? b.createdAt
        if aChanged != bChanged {
            return aChanged > bChanged ? a : b
        }
        // Changed in the same millisecond: any rule will do, as long as every
        // device picks the same one.
        return String(describing: a) > String(describing: b) ? a : b
    }

    // MARK: - Writes that aren't on the server yet

    /// The session as it will be once `writes` have landed: `confirmed` with
    /// every write for `sessionId` applied, in order. Nil when there is no such
    /// session, or when one of the writes discards it.
    public static func overlay(
        _ writes: [QueuedWrite],
        on confirmed: DrinkingSession?,
        sessionId: String,
        uid: String
    ) -> DrinkingSession? {
        writes.filter { $0.sessionId == sessionId }.reduce(confirmed) { session, write in
            apply(write, to: session, uid: uid)
        }
    }

    /// `session` after one write, by the same rules the server applies it with.
    public static func apply(
        _ write: QueuedWrite,
        to session: DrinkingSession?,
        uid: String
    ) -> DrinkingSession? {
        switch write.change {
        case let .op(op):
            return apply(op, to: session, uid: uid)
        case .discard:
            return nil
        }
    }

    /// `session` after one op. An op that doesn't fit (an edit of an entry that
    /// isn't there, a type this version doesn't know) changes nothing.
    public static func apply(
        _ op: SessionOp,
        to session: DrinkingSession?,
        uid: String
    ) -> DrinkingSession? {
        let payload = op.payload
        if op.type == SessionOp.OpType.start.rawValue {
            return session ?? started(by: op)
        }
        guard var session else {
            return nil
        }
        switch SessionOp.OpType(rawValue: op.type) {
        case .end:
            session.ongoing = false
            session.endTime = payload.endTime ?? op.clientTs
        case .addEntry:
            guard let id = payload.entryId, session.entries?[id]?.deleted != true else {
                return session
            }
            let existing = session.entries?[id]
            session.addEntry(
                SessionEntry(
                    ts: payload.ts ?? op.clientTs,
                    key: payload.key ?? DrinkKey.other.rawValue,
                    count: payload.count ?? 1,
                    volumeMl: payload.volumeMl,
                    abv: payload.abv,
                    source: payload.source ?? SessionEntry.watchSource,
                    authorUid: uid,
                    targetUid: uid,
                    createdAt: existing?.createdAt ?? op.clientTs,
                    editedAt: existing == nil ? nil : op.clientTs
                ),
                id: id
            )
        case .editEntry:
            guard let id = payload.entryId,
                  var entry = session.entries?[id],
                  entry.deleted != true else {
                return session
            }
            entry.ts = payload.ts ?? entry.ts
            entry.key = payload.key ?? entry.key
            entry.count = payload.count ?? entry.count
            entry.volumeMl = payload.volumeMl ?? entry.volumeMl
            entry.abv = payload.abv ?? entry.abv
            entry.editedAt = op.clientTs
            session.entries?[id] = entry
        case .deleteEntry:
            if let id = payload.entryId, session.entries?[id]?.deleted != true {
                session.tombstoneEntry(id: id, atMillis: op.clientTs)
            }
        default:
            break
        }
        return session
    }

    /// The session a `start` op creates.
    private static func started(by op: SessionOp) -> DrinkingSession {
        let payload = op.payload
        let startTime = payload.startTime ?? op.clientTs
        let type = payload.type.flatMap(SessionType.init(rawValue:)) ?? .live
        return DrinkingSession(
            id: op.sessionId,
            startTime: startTime,
            endTime: payload.endTime ?? startTime,
            timezone: payload.timezone ?? TimeZone.current.identifier,
            type: type,
            ongoing: type == .live,
            schemaVersion: DrinkingSession.schemaVersionV2,
            visibility: payload.visibility
        )
    }
}
