import Foundation

/// The kiroku-api environment the watch talks to. Mirrors the dynamic root
/// selection in `src/CONFIG.ts`.
public enum KirokuEnvironment: Sendable {
    case dev
    case prod

    /// Base URL for this environment.
    public var baseURL: URL {
        switch self {
        case .dev:
            // swiftlint:disable:next force_unwrapping
            return URL(string: "https://api-dev.kiroku.cz")!
        case .prod:
            // swiftlint:disable:next force_unwrapping
            return URL(string: "https://api.kiroku.cz")!
        }
    }
}

/// Whether a failure is worth retrying, for the watch's op outbox.
public extension KirokuAPIError {
    /// `true` when the server deterministically refused this exact payload, so
    /// replaying it can never succeed and the op should be dropped rather than
    /// blocking every op behind it.
    ///
    /// Mirrors the app's `isDroppableFailure`: only an actual response with a
    /// non-retryable 4xx qualifies. A transport failure carries no status at
    /// all, and 408/425/429 mean "later", not "wrong". A 460 (permission) is a
    /// deterministic refusal like any other 4xx, so it is dropped too. An answer
    /// without a `jsonCode` isn't the API's, so it refuses nothing.
    var isDeterministicRefusal: Bool {
        guard case let .server(statusCode, _?, _) = self else {
            return false
        }
        let retryableClientErrors: Set<Int> = [408, 425, 429]
        return (400..<500).contains(statusCode)
            && !retryableClientErrors.contains(statusCode)
    }

    /// The API's message for an op on a session it doesn't have.
    internal static let missingSessionMessage = "No such session"

    /// `true` when the server doesn't have the op's session.
    var isMissingSession: Bool {
        guard case let .server(_, _?, message) = self else {
            return false
        }
        return message == Self.missingSessionMessage
    }

    /// Whether the server may have applied the request all the same. False when
    /// it never left the watch, or when the API answered that it did nothing.
    var mayHaveArrived: Bool {
        switch self {
        case .missingToken, .tokenExpired, .tokenRevoked:
            return false
        case let .network(_, isUnsent):
            return !isUnsent
        case .invalidResponse:
            return true
        case let .server(statusCode, jsonCode, _):
            // "Slow down" turns this one request away.
            return !isDeterministicRefusal && !(statusCode == 429 && jsonCode != nil)
        }
    }
}

/// A typed outcome of an API call. Mirrors the auth split documented in
/// `src/libs/HttpUtils.ts`: a `407` means the Firebase ID token is expired (the
/// app refreshes and replays), a `401` means it is revoked (the app forces
/// sign-out). On the watch, both surface as "open Kiroku on your phone to
/// reconnect"; the distinction is preserved for the credential bridge (Phase 3).
public enum KirokuAPIError: Error, Equatable, Sendable {
    /// No token was available to authorize the request.
    case missingToken
    /// HTTP/jsonCode `407` — the ID token is expired. Needs a refreshed token.
    case tokenExpired
    /// HTTP/jsonCode `401` — the token is revoked/invalid. Needs re-auth.
    case tokenRevoked
    /// Any other non-2xx response. Carries the HTTP status, any `jsonCode` from
    /// the body, and a best-effort server message.
    case server(statusCode: Int, jsonCode: Int?, message: String?)
    /// A transport-level failure (offline, timeout, DNS, TLS, …). `isUnsent`
    /// when it came before there was a connection to send the request over.
    case network(message: String, isUnsent: Bool = false)
    /// The response was not an HTTP response, or not one of the API's.
    case invalidResponse
}

/// A successful (2xx) API response. Exposes the status, any decoded `jsonCode`,
/// and the raw body so callers aren't coupled to a rigid success schema (the
/// session endpoints' success payload is not needed by the MVP).
public struct KirokuAPIResponse: Sendable {
    public let statusCode: Int
    public let jsonCode: Int?
    public let body: Data

    /// The body decoded as a JSON object, if it is one.
    public var json: [String: Any]? {
        guard !body.isEmpty,
              let object = try? JSONSerialization.jsonObject(with: body),
              let dictionary = object as? [String: Any] else {
            return nil
        }
        return dictionary
    }
}

/// Pure-Swift (`URLSession`, no Firebase SDK) client for the two kiroku-api
/// session endpoints the watch needs. The token is supplied by a caller-provided
/// closure so Phase 3 can plug in the Keychain-cached, phone-bridged credential
/// without this layer knowing anything about WatchConnectivity.
///
/// Every request sends `Content-Type: application/json` and, when a token is
/// available, `Authorization: Bearer <idToken>` — exactly as `HttpUtils.ts` does.
public final class KirokuAPI: @unchecked Sendable {
    private let environment: KirokuEnvironment
    private let urlSession: URLSession
    private let tokenProvider: @Sendable () -> String?

    /// - Parameters:
    ///   - environment: dev or prod base URL.
    ///   - urlSession: injectable for tests; defaults to `.shared`.
    ///   - tokenProvider: returns the current Firebase ID token, or `nil` when
    ///     none is available (yields ``KirokuAPIError/missingToken``).
    public init(
        environment: KirokuEnvironment,
        urlSession: URLSession = .shared,
        tokenProvider: @escaping @Sendable () -> String?
    ) {
        self.environment = environment
        self.urlSession = urlSession
        self.tokenProvider = tokenProvider
    }

    /// Convenience initializer for a fixed token (e.g. the acceptance test's
    /// pasted dev token).
    public convenience init(
        environment: KirokuEnvironment,
        token: String,
        urlSession: URLSession = .shared
    ) {
        self.init(environment: environment, urlSession: urlSession, tokenProvider: { token })
    }

    // MARK: - Operations

    /// Start a live session. POSTs the whole session to `/v1/sessions/update`
    /// with `sessionIsLive: true`. (`start`, `update` and `save` share one wire
    /// contract — drinks are part of the session object; there is no per-drink
    /// endpoint. The name documents intent at the call site.)
    @discardableResult
    public func start(_ session: DrinkingSession) async throws -> KirokuAPIResponse {
        try await postSessionUpdate(session)
    }

    /// Push the current state of a live session (e.g. after +/− a unit). Same
    /// wire contract as ``start(_:)``.
    @discardableResult
    public func update(_ session: DrinkingSession) async throws -> KirokuAPIResponse {
        try await postSessionUpdate(session)
    }

    /// Save (finalize) a session. Same endpoint and envelope as ``start(_:)``;
    /// callers should pass a session with `ongoing == false` to end it.
    @discardableResult
    public func save(_ session: DrinkingSession) async throws -> KirokuAPIResponse {
        try await postSessionUpdate(session)
    }

    /// Apply one session op (Sessions v2 RFC §5). POSTs the envelope to
    /// `/v1/sessions/ops` with `opId` repeated as the `Idempotency-Key` header,
    /// which the server requires: that is what makes a resend answer from its
    /// record instead of applying the change twice.
    ///
    /// This is how the watch writes a `schema_version: 2` session. The
    /// whole-session PUT (``start(_:)`` / ``update(_:)`` / ``save(_:)``) stays
    /// for legacy sessions only.
    @discardableResult
    public func apply(_ op: SessionOp) async throws -> KirokuAPIResponse {
        try await post(
            path: "/v1/sessions/ops",
            body: op,
            idempotencyKey: op.opId
        )
    }

    /// Discard a live session. POSTs to `/v1/sessions/delete` with
    /// `{ sessionId, sessionIsLive: true }`.
    @discardableResult
    public func discard(sessionId: String) async throws -> KirokuAPIResponse {
        let body = DeleteSessionRequest(sessionId: sessionId, sessionIsLive: true)
        return try await post(path: "/v1/sessions/delete", body: body)
    }

    // MARK: - Standalone watch

    /// Swap a link code from the phone for the watch's own credential. The code
    /// is the proof, so the request carries no token. Asking again with the same
    /// `watchID` is safe when the answer got lost.
    public func redeem(linkCode: String, watchID: String) async -> RedeemResult {
        let answer = await exchange(
            method: "POST",
            path: "/v1/watch/redeem",
            body: RedeemRequest(linkCode: linkCode, watchID: watchID),
            signed: false
        )
        switch answer {
        case let .ok(json):
            guard let credential = json["credential"] as? String, !credential.isEmpty,
                  let uid = json["uid"] as? String, !uid.isEmpty else {
                return .later
            }
            let expiresAt = (json["expiresAt"] as? NSNumber)?.doubleValue ?? 0
            return .linked(credential: credential, uid: uid, expiresAt: expiresAt)
        case let .refused(_, code, _):
            return .refused(code: code)
        case .noRoute:
            return .unsupported
        case .later, .turnedAway, .authExpired, .authRefused, .notSent, nil:
            return .later
        }
    }

    /// End the credential this client signs with. For the watch's own
    /// credential only.
    public func unlink() async -> TransportResult {
        await transportResult(
            exchange(method: "POST", path: "/v1/watch/unlink", body: EmptyRequest())
        )
    }

    /// Ask for the user's live session. `sessionId` is the session the watch
    /// holds, to learn whether it's still live, ended or gone.
    public func liveSession(known sessionId: String?) async -> LiveSessionResult {
        var query = URLComponents()
        query.queryItems = sessionId.map { [URLQueryItem(name: "known", value: $0)] }
        let path = "/v1/watch/session" + (query.percentEncodedQuery.map { "?\($0)" } ?? "")
        switch await exchange(method: "GET", path: path, body: Optional<EmptyRequest>.none) {
        case let .ok(json):
            return Self.parseLiveSession(json)
        case .noRoute:
            return .unsupported
        case .refused:
            return .later(answered: true)
        case .turnedAway:
            // Too many requests. It will have an answer in a while, and a start
            // that didn't wait for it could close the phone's session.
            return .later(answered: false)
        case let .later(answered):
            return .later(answered: answered)
        case .authExpired:
            return .authExpired
        case let .authRefused(reason):
            return .authRefused(reason)
        case .notSent, nil:
            return .later(answered: false)
        }
    }

    /// Send one queued write, under its own `Idempotency-Key`.
    public func deliver(_ write: QueuedWrite) async -> TransportResult {
        await attempt(write).result
    }

    /// The same, and whether the write may have arrived when no answer came.
    public func attempt(_ write: QueuedWrite) async -> SendAttempt {
        let answer: APIAnswer?
        switch write.change {
        case let .op(op):
            answer = await exchange(method: "POST", path: "/v1/sessions/ops", body: op, idempotencyKey: write.id)
        case .discard:
            let body = DeleteSessionRequest(sessionId: write.sessionId, sessionIsLive: true)
            answer = await exchange(method: "POST", path: "/v1/sessions/delete", body: body, idempotencyKey: write.id)
        }
        switch answer {
        case .notSent, .turnedAway:
            return SendAttempt(result: .later, mayHaveArrived: false)
        default:
            return SendAttempt(result: transportResult(answer), mayHaveArrived: true)
        }
    }

    private func transportResult(_ answer: APIAnswer?) -> TransportResult {
        switch answer {
        case .ok:
            return .delivered
        case let .refused(_, code, message):
            return .refused(code: code, message: message)
        case .later, .turnedAway, .noRoute, .notSent, nil:
            return .later
        case .authExpired:
            return .authExpired
        case let .authRefused(reason):
            return .authRefused(reason)
        }
    }

    /// A live session that can't be read is no answer at all: taking it for
    /// "none is live" would hide a night that's still going on.
    private static func parseLiveSession(_ json: [String: Any]) -> LiveSessionResult {
        var live: DrinkingSession?
        if let value = json["live"], !(value is NSNull) {
            guard JSONSerialization.isValidJSONObject(value),
                  let data = try? JSONSerialization.data(withJSONObject: value),
                  let session = try? JSONDecoder().decode(DrinkingSession.self, from: data) else {
                return .later(answered: true)
            }
            live = session
        }
        var known: KnownSession?
        if let value = json["known"] as? [String: Any],
           let id = value["id"] as? String,
           let state = (value["state"] as? String).flatMap(KnownSession.State.init(rawValue:)) {
            known = KnownSession(id: id, state: state)
        }
        return .answer(live: live, known: known)
    }

    /// Every request leaves through here.
    private func answer(to request: URLRequest) async throws -> (Data, URLResponse) {
        #if DEBUG && os(watchOS)
        if Self.isUnderTest {
            throw URLError(.notConnectedToInternet)
        }
        #endif
        return try await urlSession.data(for: request)
    }

    #if DEBUG && os(watchOS)
    /// The watch app is the host of its own unit tests, and watchOS ignores the
    /// `URLProtocol` a test would catch requests with. So while they run, no
    /// request goes out at all.
    static var isUnderTest: Bool {
        NSClassFromString("XCTestCase") != nil
            || ProcessInfo.processInfo.environment["XCTestConfigurationFilePath"] != nil
    }
    #endif

    /// Errors from before there was a secure connection. After any other one the
    /// server may have had the request.
    private static let unsentCodes: Set<URLError.Code> = [
        .notConnectedToInternet, .dataNotAllowed, .internationalRoamingOff, .callIsActive,
        .cannotFindHost, .dnsLookupFailed, .cannotConnectToHost,
        .secureConnectionFailed, .serverCertificateUntrusted, .serverCertificateHasUnknownRoot,
        .serverCertificateHasBadDate, .serverCertificateNotYetValid,
    ]

    private static func isUnsent(_ error: Error) -> Bool {
        (error as? URLError).map { unsentCodes.contains($0.code) } ?? false
    }

    /// Make a request and read the answer. Nil when there was none.
    private func exchange<Body: Encodable>(
        method: String,
        path: String,
        body: Body?,
        idempotencyKey: String? = nil,
        signed: Bool = true
    ) async -> APIAnswer? {
        guard let request = try? makeRequest(
            method: method,
            path: path,
            body: body,
            idempotencyKey: idempotencyKey,
            signed: signed
        ) else {
            return .notSent
        }
        do {
            let (data, response) = try await answer(to: request)
            return (response as? HTTPURLResponse).map { APIAnswer(status: $0.statusCode, body: data) }
        } catch {
            return Self.isUnsent(error) ? .notSent : nil
        }
    }

    // MARK: - Internals

    /// How long a request may go without an answer. The system's default is a
    /// minute, which is longer than a wrist stays up.
    static let requestTimeout: TimeInterval = 20

    private func makeRequest<Body: Encodable>(
        method: String,
        path: String,
        body: Body?,
        idempotencyKey: String?,
        signed: Bool
    ) throws -> URLRequest {
        let token = tokenProvider()
        if signed, token?.isEmpty ?? true {
            throw KirokuAPIError.missingToken
        }
        // Concatenate rather than `appendingPathComponent` so the path is exact
        // (`https://api-dev.kiroku.cz/v1/sessions/update`) with no slash surprises.
        guard let url = URL(string: environment.baseURL.absoluteString + path) else {
            throw KirokuAPIError.invalidResponse
        }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.timeoutInterval = Self.requestTimeout
        request.cachePolicy = .reloadIgnoringLocalCacheData
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if signed, let token {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        if let idempotencyKey {
            request.setValue(idempotencyKey, forHTTPHeaderField: "Idempotency-Key")
        }
        if let body {
            // Envelope keys (`sessionId`, `sessionIsLive`) are camelCase on the
            // wire; the snake_case session fields carry their own CodingKeys, so
            // the encoder must use default key coding (no global snake_case
            // strategy).
            request.httpBody = try JSONEncoder().encode(body)
        }
        return request
    }

    private func postSessionUpdate(_ session: DrinkingSession) async throws -> KirokuAPIResponse {
        let body = UpdateSessionRequest(sessionId: session.id, session: session, sessionIsLive: true)
        return try await post(path: "/v1/sessions/update", body: body)
    }

    private func post<Body: Encodable>(
        path: String,
        body: Body,
        idempotencyKey: String? = nil
    ) async throws -> KirokuAPIResponse {
        let request = try makeRequest(
            method: "POST",
            path: path,
            body: body,
            idempotencyKey: idempotencyKey,
            signed: true
        )

        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await answer(to: request)
        } catch {
            throw KirokuAPIError.network(message: error.localizedDescription, isUnsent: Self.isUnsent(error))
        }

        guard let http = response as? HTTPURLResponse else {
            throw KirokuAPIError.invalidResponse
        }

        let jsonCode = Self.parseJSONCode(from: data)
        let status = http.statusCode

        // Auth split — match on HTTP status or a `jsonCode` carried in the body.
        if status == 407 || jsonCode == 407 {
            throw KirokuAPIError.tokenExpired
        }
        if status == 401 || jsonCode == 401 {
            throw KirokuAPIError.tokenRevoked
        }

        guard (200..<300).contains(status) else {
            throw KirokuAPIError.server(
                statusCode: status,
                jsonCode: jsonCode,
                message: Self.parseMessage(from: data)
            )
        }
        guard jsonCode != nil else {
            // Some other server's page, such as a Wi-Fi sign-in.
            throw KirokuAPIError.invalidResponse
        }

        return KirokuAPIResponse(statusCode: status, jsonCode: jsonCode, body: data)
    }

    private static func parseJSONCode(from data: Data) -> Int? {
        guard let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return nil
        }
        if let code = object["jsonCode"] as? Int {
            return code
        }
        if let code = object["jsonCode"] as? String {
            return Int(code)
        }
        return nil
    }

    private static func parseMessage(from data: Data) -> String? {
        guard let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return nil
        }
        if object["code"] as? String == "no_session" {
            return KirokuAPIError.missingSessionMessage
        }
        for key in ["message", "error", "errorMessage"] {
            if let message = object[key] as? String {
                return message
            }
        }
        return nil
    }
}

// MARK: - Request envelopes

/// `{ sessionId, session, sessionIsLive }` — the body of `/v1/sessions/update`.
private struct UpdateSessionRequest: Encodable {
    let sessionId: String
    let session: DrinkingSession
    let sessionIsLive: Bool
}

/// `{ sessionId, sessionIsLive }` — the body of `/v1/sessions/delete`.
private struct DeleteSessionRequest: Encodable {
    let sessionId: String
    let sessionIsLive: Bool
}

/// `{ linkCode, watchID }`, the body of `/v1/watch/redeem`.
private struct RedeemRequest: Encodable {
    let linkCode: String
    let watchID: String
}

/// `{}`
private struct EmptyRequest: Encodable {}
