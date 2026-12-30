//
//  SessionOpStore.swift
//  Kiroku Watch App
//
//  Sessions v2 W2: the watch's op outbox has to survive the app being
//  backgrounded or killed, because an op is a delta. A drink that was queued
//  and never sent is a drink that no longer exists anywhere: unlike the old
//  whole-session PUT, nothing later re-sends it.
//

import Foundation

/// Where the watch keeps its queued ops between launches. A queue belongs to
/// one account. One without an account waits beside it until
/// ``adoptUnowned(for:with:)`` can match it by time.
protocol SessionOpStoring {
    /// The ops persisted by the last ``save(_:)``, oldest first.
    func load() -> [SessionOp]

    /// The account the persisted queue was saved for, if it was saved with one.
    func owner() -> String?

    /// Replace the persisted queue. An empty array clears it.
    func save(_ ops: [SessionOp])

    /// Replace the persisted queue with one of `owner`'s.
    func save(_ ops: [SessionOp], owner: String?)

    /// The ids of persisted ops that are only good for a session the account
    /// already has. No session is made for them.
    func onlyIfThere() -> Set<String>

    /// When a persisted `start` went out without an answer coming back, by op.
    /// The server may have applied it.
    func startTries() -> [String: StartTries]

    /// Note the open tries of the persisted `start` with this id, nil when there
    /// are none.
    func noteStart(_ opId: String, tries: StartTries?)

    /// Match the ops without an account by time, and put them ahead of the
    /// persisted queue. As long as there's no time to go by, they stay where
    /// they are and nothing of them is sent. Returns whether the queue has
    /// changed.
    ///
    /// - Parameter credential: the phone's token, which may have run out.
    @discardableResult
    func adoptUnowned(for uid: String?, with credential: StoredCredential?) -> Bool

    /// Remove everything, what has no owner included.
    func clear()
}

/// For a store that doesn't note the account.
extension SessionOpStoring {
    func owner() -> String? { nil }
    func save(_ ops: [SessionOp], owner: String?) { save(ops) }
    func onlyIfThere() -> Set<String> { [] }
    func startTries() -> [String: StartTries] { [:] }
    func noteStart(_ opId: String, tries: StartTries?) {}
    func adoptUnowned(for uid: String?, with credential: StoredCredential?) -> Bool { false }
    func clear() { save([]) }
}

/// `UserDefaults`-backed store.
///
/// `UserDefaults` rather than the Keychain (which holds the credential): these
/// are not secrets, they are a handful of small JSON objects, and the watch app
/// is the only reader. A write happens once per queue change, which is once per
/// tap at worst.
struct SessionOpStore: SessionOpStoring {
    /// The defaults key holding the queue and its account, in one value so that
    /// the two always belong together.
    static let key = "kiroku.sessionOpOutbox.v2"
    /// The defaults key holding ops without an account.
    static let unownedKey = "kiroku.sessionOpOutbox.v1"

    private struct Queue: Codable {
        let owner: String
        var ops: [SessionOp] = []
        var onlyIfThere: Set<String> = []
        /// Nil in a queue from a build that didn't note this.
        var startTries: [String: StartTries]?

        /// Leave no marks of ops that aren't in it any more.
        mutating func prune() {
            let ids = Set(ops.map(\.opId))
            onlyIfThere.formIntersection(ids)
            startTries = startTries?.filter { ids.contains($0.key) }
        }
    }

    private let defaults: UserDefaults

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
    }

    // A value that cannot be decoded (a shape change across an app update) is
    // dropped rather than crashing the watch on launch. The drinks in it are
    // lost, which is why the envelope is versioned in the key.
    private func value<Value: Decodable>(_ type: Value.Type, under key: String) -> Value? {
        defaults.data(forKey: key).flatMap { try? JSONDecoder().decode(type, from: $0) }
    }

    private func set<Value: Encodable>(_ value: Value, under key: String) {
        if let data = try? JSONEncoder().encode(value) {
            defaults.set(data, forKey: key)
        }
    }

    private var queue: Queue? { value(Queue.self, under: Self.key) }
    private var unowned: [SessionOp] { value([SessionOp].self, under: Self.unownedKey) ?? [] }

    func load() -> [SessionOp] { queue?.ops ?? [] }
    func owner() -> String? { queue?.owner }
    func onlyIfThere() -> Set<String> { queue?.onlyIfThere ?? [] }
    func startTries() -> [String: StartTries] { queue?.startTries ?? [:] }

    func noteStart(_ opId: String, tries: StartTries?) {
        guard var queue, queue.ops.contains(where: { $0.opId == opId }),
              queue.startTries?[opId] != tries else {
            return
        }
        queue.startTries = queue.startTries ?? [:]
        queue.startTries?[opId] = tries
        set(queue, under: Self.key)
    }

    func save(_ ops: [SessionOp]) {
        save(ops, owner: nil)
    }

    func save(_ ops: [SessionOp], owner: String?) {
        guard !ops.isEmpty else {
            defaults.removeObject(forKey: Self.key)
            return
        }
        guard let owner else {
            let kept = unowned
            set(kept + ops.filter { op in !kept.contains { $0.opId == op.opId } }, under: Self.unownedKey)
            return
        }
        var queue = queue.flatMap { $0.owner == owner ? $0 : nil } ?? Queue(owner: owner)
        queue.ops = ops
        queue.prune()
        set(queue, under: Self.key)
    }

    func clear() {
        defaults.removeObject(forKey: Self.key)
        defaults.removeObject(forKey: Self.unownedKey)
    }

    /// Each op has the time it was logged, and the phone's token has the time
    /// its account signed in. What was logged since then goes out complete, the
    /// rest only into sessions the account has.
    ///
    /// So a `start` from before is left out. If drinks were logged in its
    /// session since, the session starts with the first of those. That changes
    /// nothing for one the account has.
    @discardableResult
    func adoptUnowned(for uid: String?, with credential: StoredCredential?) -> Bool {
        let found = unowned
        guard !found.isEmpty, let uid, let credential, credential.uid == uid,
              let signedInAt = credential.signedInAtMs else {
            return false
        }
        func isLoggedSince(_ op: SessionOp) -> Bool { Double(op.clientTs) >= signedInAt }

        var queue = queue.flatMap { $0.owner == uid ? $0 : nil } ?? Queue(owner: uid)
        var adopted: [SessionOp] = []
        var leftOut: [String: SessionOp] = [:]
        for op in found where !queue.ops.contains(where: { $0.opId == op.opId }) {
            if op.type == SessionOp.OpType.start.rawValue, !isLoggedSince(op) {
                leftOut[op.sessionId] = op
                continue
            }
            if op.type == SessionOp.OpType.addEntry.rawValue, isLoggedSince(op),
               var start = leftOut.removeValue(forKey: op.sessionId) {
                let time = op.payload.ts ?? op.clientTs
                start.payload.startTime = time
                start.payload.endTime = time
                start.clientTs = op.clientTs
                adopted.append(start)
            }
            adopted.append(op)
        }
        queue.ops = adopted + queue.ops
        queue.onlyIfThere.formUnion(adopted.filter { !isLoggedSince($0) }.map(\.opId))
        // In this order: should the app end in between, all of this happens
        // again and adds nothing.
        if !queue.ops.isEmpty {
            set(queue, under: Self.key)
        }
        defaults.removeObject(forKey: Self.unownedKey)
        return true
    }
}
