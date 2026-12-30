//
//  CredentialStore.swift
//  Kiroku Watch App
//
//  Keychain-backed cache for the Firebase credential the phone sends
//  (docs/apple-watch.md §6). The phone pushes {idToken, uid, expiresAt, apiEnv}
//  over WatchConnectivity; the watch persists it here so a cold-started watch
//  app can call kiroku-api without waiting for a fresh delivery. The token is
//  used until `expiresAt`; iOS will not run the phone's RN JS bridge in the
//  background, so no refresh can happen until the phone app is next alive.
//
//  A watch that swapped a link code (docs/apple-watch-offline.md) has a
//  credential of its own beside it, which doesn't need the phone.
//

import Foundation
import os
import Security

/// The credential the phone hands over. All timestamps are epoch milliseconds,
/// matching the wire contract in `ios/kiroku/WatchBridge.swift`.
struct StoredCredential: Codable, Equatable {
    /// The Firebase ID token to send as `Authorization: Bearer <idToken>`.
    let idToken: String

    /// The Firebase uid the token belongs to.
    let uid: String

    /// Epoch-millisecond expiry of `idToken` (Firebase ID tokens live ~1h).
    let expiresAt: Double

    /// Which kiroku-api backend the phone build talks to: "dev" or "prod".
    let apiEnv: String

    /// Treat the token as stale this long before actual expiry so a request
    /// never carries a token that dies in flight.
    static let stalenessMarginMs: Double = 60_000

    /// Whether the token is expired (or about to expire) at `nowMs`.
    func isStale(nowMs: Double) -> Bool {
        nowMs >= expiresAt - Self.stalenessMarginMs
    }

    /// Whether the token is expired (or about to expire) right now.
    var isStale: Bool {
        isStale(nowMs: Date().timeIntervalSince1970 * 1000)
    }

    /// When this account signed in on the phone, read from the token itself.
    /// Every token of one sign-in has the same, also after it ran out. Nil when
    /// the token can't be read.
    var signedInAtMs: Double? {
        struct Claims: Decodable {
            let signedInAt: Double

            enum CodingKeys: String, CodingKey {
                case signedInAt = "auth_time"
            }
        }
        let parts = idToken.split(separator: ".", omittingEmptySubsequences: false)
        guard parts.count == 3 else {
            return nil
        }
        var payload = parts[1].replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        payload += String(repeating: "=", count: (4 - payload.count % 4) % 4)
        return Data(base64Encoded: payload)
            .flatMap { try? JSONDecoder().decode(Claims.self, from: $0) }
            .map { $0.signedInAt * 1000 }
    }

    /// The `KirokuAPI` environment matching the phone's backend selection.
    /// Defaults to prod for unknown values; a prod token is rejected by the dev
    /// API (and vice versa), so guessing wrong fails loudly rather than writing
    /// into the wrong backend.
    var environment: KirokuEnvironment {
        apiEnv == "dev" ? .dev : .prod
    }
}

extension StoredCredential {
    /// The credential in an application context from the phone, `nil` unless it
    /// is all there.
    init?(context: [String: Any]) {
        guard context["signedIn"] as? Bool == true,
              let idToken = context["idToken"] as? String, !idToken.isEmpty,
              let uid = context["uid"] as? String,
              let expiresAt = (context["expiresAt"] as? NSNumber)?.doubleValue else {
            return nil
        }
        self.init(
            idToken: idToken,
            uid: uid,
            expiresAt: expiresAt,
            apiEnv: context["apiEnv"] as? String ?? "prod"
        )
    }
}

/// Keychain wrapper for the two credentials the watch can have: the phone's
/// sign-in token, and the watch's own credential, which outlasts it.
///
/// Both items are readable after the first unlock, so a background delivery or
/// refresh can use them while the watch is off the wrist, and neither leaves
/// this watch in a backup.
///
/// Nothing here names a `kSecAttrAccessGroup` or asks for `kSecMatchLimitAll`.
/// These items belong in the app's own access group, out of reach of its
/// extensions. An item saved without a group goes into the first one the app's
/// entitlements list, so the app's own group has to stay first there.
enum CredentialStore {
    /// The phone's sign-in token.
    private static let phoneItem = KeychainItem(
        service: "cz.kiroku.watch.credential",
        account: "firebase-id-token"
    )
    /// The watch's own credential.
    private static let ownItem = KeychainItem(
        service: "cz.kiroku.watch.credential",
        account: "watch-credential"
    )

    /// Persist the phone's credential, replacing any previous one.
    static func save(_ credential: StoredCredential) {
        phoneLock.withLock { phoneItem.save(credential) }
    }

    /// The best credential there is: the watch's own, else the phone's (stale
    /// or not; callers decide).
    static func load() -> StoredCredential? {
        loadOwn().map(StoredCredential.init(own:)) ?? loadPhone()
    }

    /// Remove both credentials (sign-out on the phone).
    static func clear() {
        clearPhone()
        clearOwn()
    }

    /// The `KirokuAPI.tokenProvider` seam: the best token that still works, or
    /// nil when there is none (which surfaces as `KirokuAPIError.missingToken`).
    static func validToken() -> String? {
        guard let credential = load(), !credential.isStale else {
            return nil
        }
        return credential.idToken
    }

    // MARK: The two items

    /// Held while the phone's token changes: a new one arrives on a queue of
    /// WatchConnectivity's, and may do so while the last one is dropped.
    private static let phoneLock = OSAllocatedUnfairLock()

    static func loadPhone() -> StoredCredential? {
        phoneItem.load(StoredCredential.self)
    }

    static func clearPhone() {
        phoneLock.withLock { phoneItem.clear() }
    }

    /// Remove the phone's token if it's still `token`. A newer one stays.
    static func dropPhone(token: String) {
        phoneLock.withLock {
            if loadPhone()?.idToken == token {
                phoneItem.clear()
            }
        }
    }

    static func loadOwn() -> OwnCredential? {
        ownItem.load(OwnCredential.self)
    }

    static func saveOwn(_ credential: OwnCredential) {
        ownItem.save(credential)
    }

    static func clearOwn() {
        ownItem.clear()
    }

    /// What ``SessionSync`` signs its requests with.
    static func syncCredential() -> SyncCredential? {
        if let own = loadOwn() {
            return own.syncCredential
        }
        guard let phone = loadPhone(), !phone.isStale else {
            return nil
        }
        return SyncCredential(
            kind: .phone,
            token: phone.idToken,
            uid: phone.uid,
            environment: phone.environment
        )
    }
}

private extension StoredCredential {
    /// The watch's own credential in the shape the older screens know. It never
    /// reads as stale: only the server knows when it ends, and says so.
    init(own: OwnCredential) {
        self.init(
            idToken: own.token,
            uid: own.uid,
            expiresAt: .greatestFiniteMagnitude,
            apiEnv: own.apiEnv
        )
    }
}

/// ``OwnCredentialStoring`` over the Keychain.
struct KeychainOwnCredentialStore: OwnCredentialStoring {
    func load() -> OwnCredential? { CredentialStore.loadOwn() }
    func save(_ credential: OwnCredential) { CredentialStore.saveOwn(credential) }
    func clear() { CredentialStore.clearOwn() }
}

/// One generic-password item holding one JSON value.
private struct KeychainItem {
    let service: String
    let account: String

    private var query: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
    }

    func save<Value: Encodable>(_ value: Value) {
        guard let data = try? JSONEncoder().encode(value) else {
            return
        }
        let attributes: [String: Any] = [
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
        ]
        // Changed in place, so a reader never finds it missing in between.
        if SecItemUpdate(query as CFDictionary, attributes as CFDictionary) == errSecSuccess {
            return
        }
        SecItemDelete(query as CFDictionary)
        SecItemAdd(query.merging(attributes) { $1 } as CFDictionary, nil)
    }

    func load<Value: Decodable>(_ type: Value.Type) -> Value? {
        var query = query
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
              let data = result as? Data else {
            return nil
        }
        return try? JSONDecoder().decode(type, from: data)
    }

    func clear() {
        SecItemDelete(query as CFDictionary)
    }
}
