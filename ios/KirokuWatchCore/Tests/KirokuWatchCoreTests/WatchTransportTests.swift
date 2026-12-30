import XCTest
@testable import KirokuWatchCore

/// What the watch makes of the server's answers, and of answers that aren't the
/// server's.
final class WatchTransportTests: XCTestCase {
    private var transport: APIWatchTransport { APIWatchTransport(urlSession: MockURLProtocol.makeSession()) }
    private let own = SyncCredential(kind: .own, token: "kw1.u.w.s", uid: "u", environment: .dev)

    override func setUp() {
        super.setUp()
        MockURLProtocol.reset()
    }

    override func tearDown() {
        MockURLProtocol.reset()
        super.tearDown()
    }

    private func answer(_ status: Int, _ body: String) {
        MockURLProtocol.handler = { request in
            (HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: nil)!,
             Data(body.utf8))
        }
    }

    private func body() throws -> [String: Any] {
        let data = try XCTUnwrap(MockURLProtocol.lastRequestBody)
        return try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
    }

    private var op: SessionOp { phoneAdd("e", to: "s", now: 1_700_000_000_000) }

    // MARK: - Reading answers

    func testAnswersToAWriteAreToldApart() async {
        let cases: [(Int, String, TransportResult, String)] = [
            (200, #"{"jsonCode":200,"onyxData":[]}"#, .delivered, "applied"),
            (422, #"{"jsonCode":422,"message":"No such session","code":"no_session"}"#,
             .refused(code: "no_session", message: "No such session"), "a refusal keeps its code"),
            (460, #"{"jsonCode":460,"message":"no"}"#, .refused(code: nil, message: "no"), "not allowed"),
            (400, #"{"jsonCode":400,"message":"bad"}"#, .refused(code: nil, message: "bad"), "malformed"),
            (429, #"{"jsonCode":429,"message":"slow down"}"#, .later, "rate limit"),
            (408, #"{"jsonCode":408}"#, .later, "timeout"),
            (500, #"{"jsonCode":500,"message":"Internal error"}"#, .later, "server error"),
            (503, "Service Unavailable", .later, "no server behind the load balancer"),
            (200, #"{"jsonCode":407,"onyxData":[]}"#, .authExpired, "an expired token inside a 200"),
            (401, #"{"jsonCode":401,"code":"watch_signed_out"}"#, .authRefused(.signedOut), "signed out"),
            (401, #"{"jsonCode":401,"code":"watch_expired"}"#, .authRefused(.expired), "expired"),
            (401, #"{"jsonCode":401,"code":"watch_invalid"}"#, .authRefused(.invalid), "unknown"),
            (401, "Unauthorized: Invalid token", .authRefused(.unspecified), "the plain 401 of a sign-in token"),
        ]
        for (status, text, expected, name) in cases {
            answer(status, text)
            let result = await transport.send(QueuedWrite(op: op), as: own)
            XCTAssertEqual(result, expected, name)
        }
    }

    func testAnswersThatAreNotTheServersNeverCountAsOne() async {
        let page = "<html><body>Welcome to the hotel Wi-Fi</body></html>"
        for status in [200, 302, 400, 401, 403, 404, 407, 422, 451, 511] {
            answer(status, page)
            let result = await transport.send(QueuedWrite(op: op), as: own)
            XCTAssertEqual(result, .later, "a sign-in page with status \(status)")
        }
        answer(200, "")
        let empty = await transport.send(QueuedWrite(op: op), as: own)
        XCTAssertEqual(empty, .later, "an empty 200")
        answer(200, #"{"jsonCode":2"#)
        let cut = await transport.send(QueuedWrite(op: op), as: own)
        XCTAssertEqual(cut, .later, "a body that was cut off")
    }

    func testNoNetworkIsLater() async {
        MockURLProtocol.handler = { _ in throw URLError(.notConnectedToInternet) }
        let result = await transport.send(QueuedWrite(op: op), as: own)
        XCTAssertEqual(result, .later)
    }

    func testOnlyARequestThatNeverLeftOrWasTurnedAwayIsSaidNotToHaveArrived() async {
        let write = QueuedWrite(op: op)
        for code in [
            URLError.Code.notConnectedToInternet, .cannotFindHost, .cannotConnectToHost, .dataNotAllowed,
            .secureConnectionFailed, .serverCertificateUntrusted, .serverCertificateHasUnknownRoot,
            .serverCertificateHasBadDate, .serverCertificateNotYetValid,
        ] {
            MockURLProtocol.handler = { _ in throw URLError(code) }
            let attempt = await transport.attempt(write, as: own)
            XCTAssertEqual(attempt, SendAttempt(result: .later, mayHaveArrived: false), "\(code)")
        }
        for code in [URLError.Code.timedOut, .networkConnectionLost, .cancelled, .badServerResponse] {
            MockURLProtocol.handler = { _ in throw URLError(code) }
            let attempt = await transport.attempt(write, as: own)
            XCTAssertEqual(attempt, SendAttempt(result: .later, mayHaveArrived: true), "\(code)")
        }
        answer(503, "Service Unavailable")
        let unavailable = await transport.attempt(write, as: own)
        XCTAssertEqual(unavailable, SendAttempt(result: .later, mayHaveArrived: true))
        answer(429, #"{"jsonCode":429,"message":"Too many requests"}"#)
        let turnedAway = await transport.attempt(write, as: own)
        XCTAssertEqual(turnedAway, SendAttempt(result: .later, mayHaveArrived: false))
        answer(429, "Too Many Requests")
        let bySomebodyElse = await transport.attempt(write, as: own)
        XCTAssertEqual(bySomebodyElse, SendAttempt(result: .later, mayHaveArrived: true), "not the API's word")
        answer(200, #"{"jsonCode":200}"#)
        let applied = await transport.attempt(write, as: own)
        XCTAssertEqual(applied.result, .delivered)
    }

    // MARK: - Requests

    func testEveryWriteCarriesItsOwnKeyAndGoesToItsRoute() async throws {
        let writes: [(QueuedWrite, String)] = [
            (QueuedWrite(op: op), "/v1/sessions/ops"),
            (QueuedWrite(discarding: "s"), "/v1/sessions/delete"),
        ]
        for (write, path) in writes {
            MockURLProtocol.handler = { request in
                XCTAssertEqual(request.url?.path, path)
                XCTAssertEqual(request.httpMethod, "POST")
                XCTAssertEqual(request.value(forHTTPHeaderField: "Idempotency-Key"), write.id)
                XCTAssertEqual(request.value(forHTTPHeaderField: "Authorization"), "Bearer kw1.u.w.s")
                XCTAssertLessThanOrEqual(request.timeoutInterval, 20, "a wrist isn't up for a minute")
                return (HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!,
                        Data(#"{"jsonCode":200}"#.utf8))
            }
            let result = await transport.send(write, as: own)
            XCTAssertEqual(result, .delivered)
        }
        XCTAssertEqual(try body()["sessionId"] as? String, "s")
    }

    func testRedeemSendsTheCodeWithoutAToken() async throws {
        MockURLProtocol.handler = { request in
            XCTAssertEqual(request.url?.absoluteString, "https://api-dev.kiroku.cz/v1/watch/redeem")
            XCTAssertNil(request.value(forHTTPHeaderField: "Authorization"))
            let json = #"{"jsonCode":200,"onyxData":[],"credential":"kw1.u.w.s","uid":"u","expiresAt":1800000000000}"#
            return (HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!,
                    Data(json.utf8))
        }
        let result = await transport.redeem(linkCode: "code", watchID: "watch", environment: .dev)
        XCTAssertEqual(result, .linked(credential: "kw1.u.w.s", uid: "u", expiresAt: 1_800_000_000_000))
        XCTAssertEqual(try body() as? [String: String], ["linkCode": "code", "watchID": "watch"])
    }

    func testRedeemTellsADeadCodeFromNoAnswer() async {
        for (status, code) in [(400, "link_code_invalid"), (409, "link_code_used"), (410, "link_code_expired")] {
            answer(status, #"{"jsonCode":\#(status),"code":"\#(code)","message":"no"}"#)
            let result = await transport.redeem(linkCode: "code", watchID: "watch", environment: .dev)
            XCTAssertEqual(result, .refused(code: code))
        }

        answer(404, "<pre>Cannot POST /v1/watch/redeem</pre>")
        var result = await transport.redeem(linkCode: "code", watchID: "watch", environment: .dev)
        XCTAssertEqual(result, .unsupported, "a server without the route says nothing about the code")

        answer(200, #"{"jsonCode":200,"onyxData":[]}"#)
        result = await transport.redeem(linkCode: "code", watchID: "watch", environment: .dev)
        XCTAssertEqual(result, .later, "an answer without a credential")
    }

    // MARK: - The live session

    func testTheLiveSessionIsRead() async {
        MockURLProtocol.handler = { request in
            XCTAssertEqual(request.httpMethod, "GET")
            XCTAssertEqual(request.url?.absoluteString, "https://api-dev.kiroku.cz/v1/watch/session?known=-Abc_1")
            let json = """
            {"jsonCode":200,"onyxData":[],"known":{"id":"-Abc_1","state":"ended"},"live":{"id":"s",\
            "start_time":1,"end_time":1,"blackout":false,"note":"","timezone":"UTC","type":"live",\
            "ongoing":true,"schema_version":2,"shared":true,"entries":{"a":{"ts":2,"key":"beer","count":2,\
            "source":"web","author_uid":"u","target_uid":"u","created_at":2}}}}
            """
            return (HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!,
                    Data(json.utf8))
        }
        guard case let .answer(live, known) = await transport.liveSession(known: "-Abc_1", as: own) else {
            return XCTFail("No answer")
        }
        XCTAssertEqual(live?.id, "s")
        XCTAssertEqual(live?.totalUnits, 2)
        XCTAssertEqual(known, KnownSession(id: "-Abc_1", state: .ended))
    }

    func testALegacySessionWithSizedDrinksIsReadAsItsCounts() async {
        answer(200, """
        {"jsonCode":200,"onyxData":[],"live":{"id":"l","start_time":1,"end_time":1,"blackout":false,"note":"",\
        "timezone":"UTC","type":"live","ongoing":true,\
        "drinks":{"2":{"beer":{"count":2,"volume_ml":300,"abv":4.5},"wine":1}}}}
        """)
        guard case let .answer(live, _) = await transport.liveSession(known: nil, as: own) else {
            return XCTFail("No answer")
        }
        XCTAssertEqual(live?.totalUnits, 3)
    }

    func testNoLiveSessionIsAnAnswerToo() async {
        answer(200, #"{"jsonCode":200,"onyxData":[],"live":null}"#)
        let result = await transport.liveSession(known: nil, as: own)
        XCTAssertEqual(result, .answer(live: nil, known: nil))
    }

    func testALiveSessionThatCannotBeReadIsNotTakenForNone() async {
        answer(200, #"{"jsonCode":200,"onyxData":[],"live":{"id":"s"}}"#)
        let result = await transport.liveSession(known: nil, as: own)
        XCTAssertEqual(result, .later(answered: true))
    }

    func testALookTheServerHasNoTimeForIsWorthWaitingFor() async {
        answer(429, #"{"jsonCode":429,"message":"slow down"}"#)
        let result = await transport.liveSession(known: nil, as: own)
        XCTAssertEqual(result, .later(answered: false))
    }

    func testOnlyTheServersOwn404MeansTheRouteIsMissing() async {
        answer(404, "<!DOCTYPE html><pre>Cannot GET /v1/watch/session</pre>")
        var result = await transport.liveSession(known: nil, as: own)
        XCTAssertEqual(result, .unsupported)
        answer(404, "<html>Please sign in</html>")
        result = await transport.liveSession(known: nil, as: own)
        XCTAssertEqual(result, .later(answered: false))
    }
}
