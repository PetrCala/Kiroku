//
//  GlanceStore.swift
//  Kiroku Watch App and KirokuWatchWidgets
//
//  The one thing the watch app and its widget extension share: what the wrist
//  shows outside the app (docs/apple-watch-glance.md, section 4). The app
//  writes it, the widgets read it.
//
//  It lives in a keychain group of its own. The group is named in every query
//  here, and nothing else in the app names one. So what the app stores
//  elsewhere, the credential above all, lands in the app's default group, which
//  the extension isn't entitled to read.
//

import Foundation
import Security

struct GlanceStore: Sendable {
    /// What a look into the store came to.
    enum Reading: Equatable {
        case found(GlanceRecord)
        /// The app hasn't written anything yet.
        case empty
        /// The keychain didn't answer, for example before the first unlock
        /// after a restart. Worth another try later.
        case unreadable
    }

    /// The Info.plist key with the full name of the shared group. The build
    /// fills it in for both targets, because the name starts with the team
    /// prefix, which only the signing knows.
    static let groupInfoKey = "KirokuGlanceKeychainGroup"

    static let shared = GlanceStore(
        group: Bundle.main.object(forInfoDictionaryKey: groupInfoKey) as? String
    )

    private static let service = "cz.kiroku.watch.glance"
    private static let account = "state"

    /// `nil` when the build carries no group. Then nothing is stored: without a
    /// name the keychain would quietly fall back to the app's own group.
    let group: String?

    init(group: String?) {
        self.group = group.flatMap { $0.isEmpty ? nil : $0 }
    }

    private var query: [String: Any]? {
        group.map { group in
            [
                kSecClass as String: kSecClassGenericPassword,
                kSecAttrService as String: Self.service,
                kSecAttrAccount as String: Self.account,
                kSecAttrAccessGroup as String: group,
            ]
        }
    }

    /// Replace the stored state. Updates in place, so a widget that reads at the
    /// same moment never finds the item missing.
    @discardableResult
    func save(_ state: GlanceState, at now: Date = Date()) -> Bool {
        guard let query,
              let data = try? JSONEncoder().encode(GlanceRecord(state: state, writtenAt: now)) else {
            return false
        }
        // After the first unlock, because the phone's push wakes the app with
        // the watch locked on a charger too. This device only: a face restored
        // from a backup must not show an old evening.
        let values: [String: Any] = [
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
        ]
        let updated = SecItemUpdate(query as CFDictionary, values as CFDictionary)
        guard updated == errSecItemNotFound else {
            return updated == errSecSuccess
        }
        let item = query.merging(values) { _, new in new }
        return SecItemAdd(item as CFDictionary, nil) == errSecSuccess
    }

    func read() -> Reading {
        guard var query else {
            return .unreadable
        }
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        switch SecItemCopyMatching(query as CFDictionary, &result) {
        case errSecSuccess:
            guard let data = result as? Data,
                  let record = try? JSONDecoder().decode(GlanceRecord.self, from: data) else {
                return .unreadable
            }
            return .found(record)
        case errSecItemNotFound:
            return .empty
        default:
            return .unreadable
        }
    }

    /// The stored record, or `nil` when there is none to be had. The widgets
    /// draw a plain launcher then.
    func load() -> GlanceRecord? {
        guard case let .found(record) = read() else {
            return nil
        }
        return record
    }

    func clear() {
        if let query {
            SecItemDelete(query as CFDictionary)
        }
    }
}
