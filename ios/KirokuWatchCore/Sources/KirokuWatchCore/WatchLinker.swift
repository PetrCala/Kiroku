import CryptoKit
import Foundation

/// The watch's own credential, as it is kept.
public struct OwnCredential: Codable, Equatable, Sendable {
    public let token: String
    /// The account it logs for.
    public let uid: String
    /// "dev" or "prod", as the phone names its backend.
    public let apiEnv: String
    /// When it would have ended had it never been used (epoch milliseconds).
    /// The server moves this along with use and is the only one to know, so it
    /// decides nothing here.
    public let expiresAt: Double
    /// The ``WatchLinker/fingerprint(of:)`` of the code it was swapped for, to
    /// know that code when the phone's last context arrives again.
    public let linkedWith: String
    /// When it was made (epoch milliseconds).
    public let linkedAt: Double

    public init(
        token: String,
        uid: String,
        apiEnv: String,
        expiresAt: Double,
        linkedWith: String,
        linkedAt: Double
    ) {
        self.token = token
        self.uid = uid
        self.apiEnv = apiEnv
        self.expiresAt = expiresAt
        self.linkedWith = linkedWith
        self.linkedAt = linkedAt
    }

    public var environment: KirokuEnvironment { apiEnv == "dev" ? .dev : .prod }

    public var syncCredential: SyncCredential {
        SyncCredential(kind: .own, token: token, uid: uid, environment: environment)
    }
}

/// Where the watch's own credential is kept.
public protocol OwnCredentialStoring {
    func load() -> OwnCredential?
    func save(_ credential: OwnCredential)
    func clear()
}

/// Gets the watch a credential of its own: swaps the phone's link code for one,
/// and gives it up again when the phone says so.
///
/// A code it hasn't swapped yet is always swapped, also when the watch has a
/// credential: the phone may have signed out and in again meanwhile, which ends
/// the old one. The server keeps one credential per watch, so the new one takes
/// its place there too.
///
/// One swap runs at a time. A code whose answer got lost can be tried again by
/// the same watch, so a failed swap is repeated on ``retry()``; a code the
/// server refused is not tried again. A code whose credential the server turns
/// down is swapped once more, and then left until the next launch.
@MainActor
public final class WatchLinker {
    /// What the phone last said about its account.
    public struct PhoneAccount: Equatable, Sendable {
        public let uid: String
        public let apiEnv: String
        /// Nil when the phone didn't say, which changes nothing.
        public let standalone: Bool?
        public let linkCode: String?

        public init(uid: String, apiEnv: String, standalone: Bool?, linkCode: String?) {
            self.uid = uid
            self.apiEnv = apiEnv
            self.standalone = standalone
            self.linkCode = linkCode
        }
    }

    private let store: OwnCredentialStoring
    private let service: WatchLinkService
    private let watchID: () -> String
    private let now: () -> Double

    /// A credential ends a year after it was made, however much it is used.
    /// From this age on the phone is asked for a new code.
    static let renewAfterMillis: Double = 300 * 24 * 60 * 60 * 1000

    /// How often one code is swapped for a credential in one launch.
    static let swapsPerCode = 2

    /// Called when the watch was linked or no longer is.
    public var onChange: (@MainActor () -> Void)?

    private var phone: PhoneAccount?
    private var refusedCodes: Set<String> = []
    /// The code the server had no use for when it was last tried.
    private var unservedCode: String?
    /// How often each code was swapped in this launch.
    private var swaps: [String: Int] = [:]
    private var running: Task<Void, Never>?

    /// - Parameter watchID: an id this watch made up and keeps, so the server
    ///   can tell a repeated swap from a second watch.
    public init(
        store: OwnCredentialStoring,
        service: WatchLinkService,
        watchID: @escaping () -> String,
        now: @escaping () -> Double = { Date().timeIntervalSince1970 * 1000 }
    ) {
        self.store = store
        self.service = service
        self.watchID = watchID
        self.now = now
    }

    /// The account this watch is linked to.
    public var linkedUid: String? { store.load()?.uid }

    /// What the phone is told about the link.
    public struct Report: Equatable, Sendable {
        public let linkedUid: String
        /// Which code it was made with. The phone can tell a report about its
        /// newest code from an older one, and no two links read the same, so
        /// WatchConnectivity passes each of them on.
        public let linkedWith: String
    }

    /// The link to tell the phone about. Without one, the phone sends a code.
    /// An old credential isn't reported, though it's still used.
    public var report: Report? {
        guard let own = store.load(), now() - own.linkedAt < Self.renewAfterMillis else {
            return nil
        }
        return Report(linkedUid: own.uid, linkedWith: own.linkedWith)
    }

    /// A short name for a link code, the same on the phone and the watch: the
    /// first 16 hex characters of its SHA-256.
    public nonisolated static func fingerprint(of linkCode: String) -> String {
        SHA256.hash(data: Data(linkCode.utf8)).prefix(8).map { String(format: "%02x", $0) }.joined()
    }

    /// Whether the phone's last context holds another code than the one this
    /// watch's credential was made with. It got that code while signed in, so
    /// it signed in again or wants a new link. Also true for a code the server
    /// refused: the phone asks for a new one at every launch, and the server
    /// only takes the last.
    public var hasNewerCode: Bool {
        guard let phone, phone.standalone == true, let code = phone.linkCode, !code.isEmpty else {
            return false
        }
        return store.load()?.linkedWith != Self.fingerprint(of: code)
    }

    /// Whether the watch has a code to swap, as far as it knows. All that takes is
    /// a connection, not the phone.
    public var canLink: Bool {
        phone.flatMap(swappableCode).map { $0 != unservedCode } ?? false
    }

    /// The phone's account, nil when it signed out.
    public func phoneSays(_ account: PhoneAccount?) {
        phone = account
        if let own = store.load(), account == nil || account?.uid != own.uid || account?.standalone == false {
            giveUp(own)
        }
        retry()
    }

    /// Swap the phone's code, unless that has been done.
    public func retry() {
        guard running == nil, let phone, let code = swappableCode(for: phone) else {
            return
        }
        running = Task { [weak self] in
            await self?.swap(code, for: phone)
            guard let self else { return }
            self.running = nil
            // The phone may have sent another code, or another account.
            if let now = self.phone, now != phone {
                self.retry()
            }
        }
    }

    /// The server turned `token` down. The next credential takes a new code,
    /// unless the last one was swapped so recently that it works once more.
    public func credentialRefused(_ token: String) {
        // Said of one that has been replaced since.
        guard store.load()?.token == token else {
            return
        }
        store.clear()
        onChange?()
        retry()
    }

    /// The server says the phone signed out. The code came from before that.
    public func signedOut() {
        phone = nil
        store.clear()
        onChange?()
    }

    /// Return once no swap is running.
    public func settle() async {
        while let running {
            await running.value
        }
    }

    private func swappableCode(for phone: PhoneAccount) -> String? {
        guard phone.standalone == true, let code = phone.linkCode, !code.isEmpty,
              !refusedCodes.contains(code), swaps[code, default: 0] < Self.swapsPerCode,
              store.load()?.linkedWith != Self.fingerprint(of: code) else {
            return nil
        }
        return code
    }

    private func swap(_ code: String, for account: PhoneAccount) async {
        let environment: KirokuEnvironment = account.apiEnv == "dev" ? .dev : .prod
        switch await service.redeem(linkCode: code, watchID: watchID(), environment: environment) {
        case let .linked(token, uid, expiresAt):
            swaps[code, default: 0] += 1
            let own = OwnCredential(
                token: token,
                uid: uid,
                apiEnv: account.apiEnv,
                expiresAt: expiresAt,
                linkedWith: Self.fingerprint(of: code),
                linkedAt: now()
            )
            // The phone may have signed out while the answer was on its way.
            guard uid == phone?.uid, phone?.standalone != false else {
                if uid != account.uid {
                    refusedCodes.insert(code)
                }
                endOnServer(own)
                return
            }
            store.save(own)
            onChange?()
        case .refused:
            refusedCodes.insert(code)
            onChange?()
        case .unsupported:
            // Tried again like one without an answer, but nothing to wait for.
            if unservedCode != code {
                unservedCode = code
                onChange?()
            }
        case .later:
            break
        }
    }

    private func giveUp(_ own: OwnCredential) {
        store.clear()
        endOnServer(own)
        onChange?()
    }

    /// Best effort. The credential is gone from this watch either way, and one
    /// nobody uses runs out by itself.
    private func endOnServer(_ own: OwnCredential) {
        let service = service
        Task { _ = await service.unlink(own.syncCredential) }
    }
}
