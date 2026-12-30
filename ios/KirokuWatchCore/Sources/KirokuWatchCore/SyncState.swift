import Foundation

/// What the store holds, as far as it can be told.
public enum StoredSync: Equatable, Sendable {
    /// Nothing was ever saved.
    case none
    /// Something is there but can't be read yet: the watch hasn't been unlocked
    /// since it started. Must not be written over.
    case locked
    /// Something is there and can't be read at all.
    case unreadable
    case data(Data)
}

/// Where ``SessionSyncEngine`` keeps what it must not lose.
public protocol SyncStorage {
    func read() -> StoredSync
    /// Replace what is stored, all of it or nothing.
    func write(_ data: Data) throws
    /// Move what is stored out of the way and keep it.
    func setAside()
    /// Remove everything, what was set aside included.
    func removeAll()
}

/// ``SyncStorage`` in one file of a directory of its own.
public struct SyncFileStorage: SyncStorage {
    private let directory: URL

    public static let fileName = "queue.json"

    public init(directory: URL) {
        self.directory = directory
    }

    /// The app's own store.
    public static func standard() -> SyncFileStorage {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? URL(fileURLWithPath: NSTemporaryDirectory())
        return SyncFileStorage(directory: base.appendingPathComponent("kiroku-sync", isDirectory: true))
    }

    private var file: URL { directory.appendingPathComponent(Self.fileName) }

    public func read() -> StoredSync {
        guard FileManager.default.fileExists(atPath: file.path) else {
            return .none
        }
        do {
            return .data(try Data(contentsOf: file))
        } catch CocoaError.fileReadNoPermission {
            return .locked
        } catch CocoaError.fileReadNoSuchFile {
            return .none
        } catch {
            return .unreadable
        }
    }

    public func write(_ data: Data) throws {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        // Readable after the first unlock, so a background refresh can send
        // what is waiting while the watch is off the wrist.
        try data.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }

    public func setAside() {
        let name = "unreadable-\(DrinkingSession.nowMillis())-\(UUID().uuidString).json"
        try? FileManager.default.moveItem(at: file, to: directory.appendingPathComponent(name))
    }

    public func removeAll() {
        try? FileManager.default.removeItem(at: directory)
    }
}

/// A short memory of ids, newest last, so it can't grow without end.
struct RecentIDs: Codable, Equatable {
    static let limit = 50

    private(set) var ids: [String] = []

    init() {}

    init(from decoder: Decoder) throws {
        ids = try decoder.singleValueContainer().decode([String].self)
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        try container.encode(ids)
    }

    func contains(_ id: String) -> Bool { ids.contains(id) }

    mutating func insert(_ id: String) {
        ids.removeAll { $0 == id }
        ids.append(id)
        ids.removeFirst(max(0, ids.count - Self.limit))
    }

    mutating func remove(_ id: String) {
        ids.removeAll { $0 == id }
    }
}

/// Everything ``SessionSyncEngine`` keeps between launches, in one value so it
/// is saved in one piece.
struct SyncState: Equatable {
    static let version = 1
    static let refusedKept = 20

    /// The account all of this belongs to.
    var uid: String?
    /// What still has to reach the server, oldest first.
    var writes: [QueuedWrite] = []
    /// The session to show, if one is live.
    var liveId: String?
    /// Per session, what is known to be true of it WITHOUT the waiting writes.
    var confirmed: [String: DrinkingSession] = [:]
    /// Sessions ended or discarded here, or that the server says are over. An
    /// older snapshot from the phone must not bring them back.
    var finished = RecentIDs()
    /// Sessions the server has had. One it no longer has was deleted.
    var onServer = RecentIDs()
    /// Sessions that no longer exist and must not be started again.
    var gone = RecentIDs()
    /// Sessions whose drinks went into another one, and which.
    var moved: [String: String] = [:]
    /// The live session of the phone's last snapshot.
    var phoneSessionId: String?
    /// When the server took the start of the session shown, which closed any
    /// other one going on then. Only for one started here.
    var startLanded: [String: Int] = [:]
    /// The older screens' ops that were taken over.
    var takenOver = RecentIDs()
    /// Waiting starts the server may have had without an answer reaching the
    /// watch, by write.
    var startTries: [String: StartTries] = [:]
    /// Waiting writes that no session is started for if theirs isn't there.
    var onlyIfThere: Set<String> = []
    /// The last writes the server refused, for a look at what went wrong.
    var refused: [QueuedWrite] = []
    var refusedDrinks = 0

    /// Writes of the stored file that this version couldn't read.
    var unreadableWrites = 0
}

/// When a `start` went out without an answer coming back. The server may have
/// got any of those tries, and only the first it got closed another session.
public struct StartTries: Codable, Equatable, Sendable {
    public var first: Int
    public var last: Int

    public init(first: Int, last: Int) {
        self.first = first
        self.last = last
    }

    /// One more try, after the `earlier` ones.
    public init(after earlier: StartTries?, at time: Int) {
        self.init(first: earlier?.first ?? time, last: time)
    }

    func merged(with other: StartTries) -> StartTries {
        StartTries(first: min(first, other.first), last: max(last, other.last))
    }
}

extension SyncState: Codable {
    private enum CodingKeys: String, CodingKey {
        case version, uid, writes, liveId, confirmed, finished, onServer, gone, moved
        case phoneSessionId, startLanded, startTries, takenOver, onlyIfThere, refused, refusedDrinks
    }

    /// Reads one element without letting a bad one spoil the list it's in.
    private struct Lossy<Value: Decodable>: Decodable {
        let value: Value?

        init(from decoder: Decoder) throws {
            value = try? Value(from: decoder)
        }
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let version = try container.decode(Int.self, forKey: .version)
        guard version == Self.version else {
            throw DecodingError.dataCorruptedError(
                forKey: .version,
                in: container,
                debugDescription: "Unknown version \(version)"
            )
        }
        uid = try container.decodeIfPresent(String.self, forKey: .uid)
        let stored = try container.decode([Lossy<QueuedWrite>].self, forKey: .writes)
        writes = stored.compactMap(\.value)
        unreadableWrites = stored.count - writes.count

        // The rest only makes the watch's picture better; the server and the
        // phone can fill it in again. It must not cost the writes above.
        liveId = try? container.decodeIfPresent(String.self, forKey: .liveId)
        let sessions = try? container.decodeIfPresent([String: Lossy<DrinkingSession>].self, forKey: .confirmed)
        confirmed = (sessions ?? [:]).compactMapValues(\.value)
        finished = (try? container.decodeIfPresent(RecentIDs.self, forKey: .finished)) ?? RecentIDs()
        onServer = (try? container.decodeIfPresent(RecentIDs.self, forKey: .onServer)) ?? RecentIDs()
        gone = (try? container.decodeIfPresent(RecentIDs.self, forKey: .gone)) ?? RecentIDs()
        moved = (try? container.decodeIfPresent([String: String].self, forKey: .moved)) ?? [:]
        phoneSessionId = try? container.decodeIfPresent(String.self, forKey: .phoneSessionId)
        startLanded = (try? container.decodeIfPresent([String: Int].self, forKey: .startLanded)) ?? [:]
        takenOver = (try? container.decodeIfPresent(RecentIDs.self, forKey: .takenOver)) ?? RecentIDs()
        startTries = (try? container.decodeIfPresent([String: StartTries].self, forKey: .startTries)) ?? [:]
        onlyIfThere = (try? container.decodeIfPresent(Set<String>.self, forKey: .onlyIfThere)) ?? []
        let turnedDown = try? container.decodeIfPresent([Lossy<QueuedWrite>].self, forKey: .refused)
        refused = (turnedDown ?? []).compactMap(\.value)
        refusedDrinks = (try? container.decodeIfPresent(Int.self, forKey: .refusedDrinks)) ?? 0
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(Self.version, forKey: .version)
        try container.encodeIfPresent(uid, forKey: .uid)
        try container.encode(writes, forKey: .writes)
        try container.encodeIfPresent(liveId, forKey: .liveId)
        try container.encode(confirmed, forKey: .confirmed)
        try container.encode(finished, forKey: .finished)
        try container.encode(onServer, forKey: .onServer)
        try container.encode(gone, forKey: .gone)
        try container.encode(moved, forKey: .moved)
        try container.encodeIfPresent(phoneSessionId, forKey: .phoneSessionId)
        try container.encode(startLanded, forKey: .startLanded)
        try container.encode(takenOver, forKey: .takenOver)
        try container.encode(startTries, forKey: .startTries)
        try container.encode(onlyIfThere.sorted(), forKey: .onlyIfThere)
        try container.encode(refused, forKey: .refused)
        try container.encode(refusedDrinks, forKey: .refusedDrinks)
    }
}

extension SyncState {
    /// Whether a write that would make `sessionId` the live session is waiting.
    func hasUnsentStart(for sessionId: String) -> Bool {
        writes.contains { $0.sessionId == sessionId && $0.isOp(.start) }
    }

    func hasWrites(for sessionId: String) -> Bool {
        writes.contains { $0.sessionId == sessionId }
    }

    func isBeingDiscarded(_ sessionId: String) -> Bool {
        writes.contains { $0.sessionId == sessionId && $0.change == .discard }
    }

    /// `sessionId` as it will be once its waiting writes have landed.
    func replica(of sessionId: String) -> DrinkingSession? {
        SessionReplica.overlay(writes, on: confirmed[sessionId], sessionId: sessionId, uid: uid ?? "")
    }

    /// The session to show: the live one, unless a waiting write ends it.
    var shownSession: DrinkingSession? {
        guard let liveId, let session = replica(of: liveId), session.ongoing else {
            return nil
        }
        return session
    }

    /// Stop showing `sessionId` and remember that it's over.
    mutating func finish(_ sessionId: String) {
        finished.insert(sessionId)
        if liveId == sessionId {
            liveId = nil
        }
    }

    /// Forget the copies nothing needs any more.
    mutating func prune() {
        confirmed = confirmed.filter { id, _ in id == liveId || hasWrites(for: id) }
        startLanded = startLanded.filter { id, _ in id == liveId }
        let waiting = Set(writes.map(\.id))
        startTries = startTries.filter { waiting.contains($0.key) }
        onlyIfThere.formIntersection(waiting)
        if moved.count > RecentIDs.limit {
            moved = moved.filter { finished.contains($0.key) }
        }
    }
}
