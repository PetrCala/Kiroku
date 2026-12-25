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
/// one account.
protocol SessionOpStoring {
    /// The ops persisted by the last ``save(_:)``, oldest first.
    func load() -> [SessionOp]

    /// The account the persisted queue was saved for, if it was saved with one.
    func owner() -> String?

    /// Replace the persisted queue. An empty array clears it.
    func save(_ ops: [SessionOp])

    /// Replace the persisted queue with one of `owner`'s.
    func save(_ ops: [SessionOp], owner: String?)
}

/// For a store that doesn't note the account.
extension SessionOpStoring {
    func owner() -> String? { nil }
    func save(_ ops: [SessionOp], owner: String?) { save(ops) }
}

/// `UserDefaults`-backed store.
///
/// `UserDefaults` rather than the Keychain (which holds the credential): these
/// are not secrets, they are a handful of small JSON objects, and the watch app
/// is the only reader. A write happens once per queue change, which is once per
/// tap at worst.
struct SessionOpStore: SessionOpStoring {
    /// The defaults key holding the encoded queue.
    static let key = "kiroku.sessionOpOutbox.v1"
    /// The defaults key holding the account the queue is kept for.
    static let ownerKey = "kiroku.sessionOpOutbox.owner"

    private let defaults: UserDefaults

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
    }

    func load() -> [SessionOp] {
        guard let data = defaults.data(forKey: Self.key) else {
            return []
        }
        // A queue that cannot be decoded (a shape change across an app update)
        // is dropped rather than crashing the watch on launch. The drinks in it
        // are lost, which is why the envelope is versioned in the key.
        return (try? JSONDecoder().decode([SessionOp].self, from: data)) ?? []
    }

    func owner() -> String? {
        defaults.string(forKey: Self.ownerKey)
    }

    func save(_ ops: [SessionOp]) {
        save(ops, owner: nil)
    }

    func save(_ ops: [SessionOp], owner: String?) {
        guard !ops.isEmpty else {
            defaults.removeObject(forKey: Self.key)
            defaults.removeObject(forKey: Self.ownerKey)
            return
        }
        guard let data = try? JSONEncoder().encode(ops) else {
            return
        }
        if owner != self.owner() {
            // Two writes, so the old queue goes first: the app may end between
            // them, and then it must not be found under the new account.
            defaults.removeObject(forKey: Self.key)
            defaults.set(owner, forKey: Self.ownerKey)
        }
        defaults.set(data, forKey: Self.key)
    }
}
