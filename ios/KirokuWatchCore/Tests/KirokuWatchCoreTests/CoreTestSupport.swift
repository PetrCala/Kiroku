import Foundation
@testable import KirokuWatchCore

let testUid = "uid-me"

/// Epoch milliseconds of an ISO 8601 time with its offset, so a test can say
/// the wall clock it means.
func millis(_ iso: String) -> Int {
    guard let date = ISO8601DateFormatter().date(from: iso) else {
        fatalError("not an ISO 8601 time: \(iso)")
    }
    return Int(date.timeIntervalSince1970 * 1000)
}

func makeEntry(
    _ key: String,
    ts: Int,
    count: Int = 1,
    volumeMl: Double? = nil,
    abv: Double? = nil,
    source: String = "phone",
    target: String = testUid,
    createdAt: Int? = nil,
    editedAt: Int? = nil,
    deleted: Bool? = nil
) -> SessionEntry {
    SessionEntry(
        ts: ts,
        key: key,
        count: count,
        volumeMl: volumeMl,
        abv: abv,
        source: source,
        authorUid: testUid,
        targetUid: target,
        createdAt: createdAt ?? ts,
        editedAt: editedAt,
        deleted: deleted
    )
}

func makeSession(
    id: String = "-S1",
    start: Int = millis("2026-12-25T19:30:00+01:00"),
    timezone: String = "Europe/Prague",
    entries: SessionEntries = [:]
) -> DrinkingSession {
    var session = DrinkingSession.newLive(id: id, now: start, timezone: timezone, schemaV2: true)
    session.entries = entries.isEmpty ? nil : entries
    return session
}
