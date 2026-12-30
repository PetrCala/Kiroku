import Foundation

/// What the watch signs its requests with.
public struct SyncCredential: Equatable, Sendable {
    public enum Kind: Equatable, Sendable {
        /// The watch's own credential, which lasts as long as it's used.
        case own
        /// The phone's sign-in token, which lasts an hour.
        case phone
    }

    public let kind: Kind
    public let token: String
    public let uid: String
    public let environment: KirokuEnvironment

    public init(kind: Kind, token: String, uid: String, environment: KirokuEnvironment) {
        self.kind = kind
        self.token = token
        self.uid = uid
        self.environment = environment
    }
}

/// Why the server turned a credential down.
public enum AuthRefusal: String, Equatable, Sendable {
    /// The phone signed out, so this watch is signed out too.
    case signedOut = "watch_signed_out"
    /// Not used for too long.
    case expired = "watch_expired"
    /// The server doesn't know it.
    case invalid = "watch_invalid"
    /// A 401 without a reason the watch knows.
    case unspecified
}

/// How sending one write ended. Unlike ``KirokuAPIError`` it keeps the reason
/// the server gave, and it tells an answer from the API apart from one that
/// something in between made up.
public enum TransportResult: Equatable, Sendable {
    /// The server applied it, or had already applied it.
    case delivered
    /// The server refused this write and will refuse it again. `code` is its
    /// machine-readable reason, such as `no_session`.
    case refused(code: String?, message: String?)
    /// Nothing is known to have happened. Worth sending again.
    case later
    /// The phone's token has run out.
    case authExpired
    case authRefused(AuthRefusal)
}

/// How one try at sending a write went, and whether the server may have applied it.
public struct SendAttempt: Equatable, Sendable {
    public let result: TransportResult
    /// False only when it's certain that this try changed nothing: the write
    /// never left the watch, or it was turned away. An earlier try may have.
    public let mayHaveArrived: Bool

    public init(result: TransportResult, mayHaveArrived: Bool) {
        self.result = result
        self.mayHaveArrived = mayHaveArrived
    }
}

/// What the server knows about a session the watch asked about by id.
public struct KnownSession: Equatable, Sendable {
    public enum State: String, Equatable, Sendable {
        case live
        case ended
        case missing
    }

    public let id: String
    public let state: State

    public init(id: String, state: State) {
        self.id = id
        self.state = state
    }
}

/// How asking for the live session ended.
public enum LiveSessionResult: Equatable, Sendable {
    /// `live` is the user's live session, nil when they have none.
    case answer(live: DrinkingSession?, known: KnownSession?)
    /// This server has no such route yet.
    case unsupported
    /// No answer. `answered` says the server was reached and had none to give.
    case later(answered: Bool)
    case authExpired
    case authRefused(AuthRefusal)
}

/// How swapping a link code ended.
public enum RedeemResult: Equatable, Sendable {
    case linked(credential: String, uid: String, expiresAt: Double)
    /// This code will never work: it's unknown, used or too old.
    case refused(code: String?)
    /// No answer. The same code may be tried again.
    case later
    /// The server doesn't link watches, at least not now.
    case unsupported
}

/// The requests ``SessionSyncEngine`` makes, as a protocol so its tests can be
/// the server.
public protocol WatchTransport: Sendable {
    func send(_ write: QueuedWrite, as credential: SyncCredential) async -> TransportResult
    /// The same, and whether the write may have arrived when no answer came.
    func attempt(_ write: QueuedWrite, as credential: SyncCredential) async -> SendAttempt
    func liveSession(known sessionId: String?, as credential: SyncCredential) async -> LiveSessionResult
}

/// For a transport that can't tell.
public extension WatchTransport {
    func attempt(_ write: QueuedWrite, as credential: SyncCredential) async -> SendAttempt {
        SendAttempt(result: await send(write, as: credential), mayHaveArrived: true)
    }
}

/// The requests ``WatchLinker`` makes.
public protocol WatchLinkService: Sendable {
    func redeem(linkCode: String, watchID: String, environment: KirokuEnvironment) async -> RedeemResult
    /// End the watch's own credential on the server.
    func unlink(_ credential: SyncCredential) async -> TransportResult
}

/// Both of the above over ``KirokuAPI``.
public struct APIWatchTransport: WatchTransport, WatchLinkService {
    private let urlSession: URLSession

    public init(urlSession: URLSession = .shared) {
        self.urlSession = urlSession
    }

    private func api(for credential: SyncCredential) -> KirokuAPI {
        KirokuAPI(
            environment: credential.environment,
            token: credential.token,
            urlSession: urlSession
        )
    }

    public func send(_ write: QueuedWrite, as credential: SyncCredential) async -> TransportResult {
        await api(for: credential).deliver(write)
    }

    public func attempt(_ write: QueuedWrite, as credential: SyncCredential) async -> SendAttempt {
        await api(for: credential).attempt(write)
    }

    public func liveSession(known sessionId: String?, as credential: SyncCredential) async -> LiveSessionResult {
        await api(for: credential).liveSession(known: sessionId)
    }

    public func redeem(
        linkCode: String,
        watchID: String,
        environment: KirokuEnvironment
    ) async -> RedeemResult {
        await KirokuAPI(environment: environment, urlSession: urlSession, tokenProvider: { nil })
            .redeem(linkCode: linkCode, watchID: watchID)
    }

    public func unlink(_ credential: SyncCredential) async -> TransportResult {
        await api(for: credential).unlink()
    }
}

/// An HTTP answer, read as the API means it.
///
/// Every answer of the API is a JSON object with a `jsonCode`. Anything else
/// (a hotel's sign-in page, a proxy's error, a half-received body) didn't come
/// from the API and says nothing about the write, whatever its status is.
enum APIAnswer {
    case ok([String: Any])
    case refused(status: Int, code: String?, message: String?)
    case later(answered: Bool)
    /// "Slow down", said before the request is looked at.
    case turnedAway
    case noRoute
    case authExpired
    case authRefused(AuthRefusal)
    /// The request never left the watch.
    case notSent

    init(status: Int, body: Data) {
        let object = (try? JSONSerialization.jsonObject(with: body)) as? [String: Any]
        guard let json = object, let jsonCode = Self.jsonCode(of: json) else {
            self = Self.withoutEnvelope(status: status, body: body)
            return
        }
        // The body's code is the API's own verdict; an expired token, for one,
        // is a 407 inside a 200.
        switch jsonCode {
        case 200..<300:
            self = (200..<300).contains(status) ? .ok(json) : .later(answered: true)
        case 401:
            self = .authRefused((json["code"] as? String).flatMap(AuthRefusal.init(rawValue:)) ?? .unspecified)
        case 407:
            self = .authExpired
        case 408, 425:
            self = .later(answered: true)
        case 429:
            self = .turnedAway
        case 400..<500:
            self = .refused(
                status: jsonCode,
                code: json["code"] as? String,
                message: json["message"] as? String
            )
        default:
            self = .later(answered: true)
        }
    }

    private static func jsonCode(of json: [String: Any]) -> Int? {
        if let code = json["jsonCode"] as? Int {
            return code
        }
        return (json["jsonCode"] as? String).flatMap(Int.init)
    }

    /// The two plain answers the API does give: a 401 for a sign-in token it
    /// can't verify, and the 404 of a route an older version doesn't have.
    private static func withoutEnvelope(status: Int, body: Data) -> APIAnswer {
        let text = String(data: body.prefix(512), encoding: .utf8) ?? ""
        if status == 401, text.hasPrefix("Unauthorized") {
            return .authRefused(.unspecified)
        }
        if status == 404, text.contains("Cannot GET /v1/") || text.contains("Cannot POST /v1/") {
            return .noRoute
        }
        return .later(answered: false)
    }
}
