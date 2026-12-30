import XCTest
@testable import KirokuWatchCore

/// A legacy session's drinks, plain and with a size of their own.
final class DrinkBucketTests: XCTestCase {
    private let sized = """
    {"id":"l","start_time":1,"end_time":1,"blackout":false,"note":"","timezone":"UTC","type":"live","ongoing":true,\
    "drinks":{"2":{"beer":{"count":2,"volume_ml":300,"abv":4.5},"wine":1},"3":{"beer":{"count":1,"abv":0}}}}
    """

    private func decode(_ json: String) throws -> DrinkingSession {
        try JSONDecoder().decode(DrinkingSession.self, from: Data(json.utf8))
    }

    private func drinks(of session: DrinkingSession) throws -> NSDictionary? {
        let json = try JSONSerialization.jsonObject(with: JSONEncoder().encode(session)) as? [String: Any]
        return json?["drinks"] as? NSDictionary
    }

    func testASizedDrinkCountsLikeAnyOther() throws {
        let session = try decode(sized)
        XCTAssertEqual(session.totalUnits, 4)
        XCTAssertEqual(session.drinks?["2"]?["beer"], 2)
        XCTAssertEqual(session.liveEntries().map(\.id), ["legacy-2-beer", "legacy-2-wine", "legacy-3-beer"])
    }

    func testWritingTheSessionBackKeepsEverySize() throws {
        var session = try decode(sized)
        session.addDrinks(1, of: .other, atMillis: 9)
        session.addDrinks(1, of: .beer, atMillis: 2)
        session.addDrinks(-1, of: .wine, atMillis: 2)
        XCTAssertEqual(try drinks(of: session), [
            "2": ["beer": ["count": 3, "volume_ml": 300, "abv": 4.5]],
            "3": ["beer": ["count": 1, "abv": 0]],
            "9": ["other": 1],
        ])
    }

    func testPlainCountsStayPlainNumbers() throws {
        var session = DrinkingSession.newLive(id: "l", now: 1, timezone: "UTC")
        session.addDrinks(2, of: .beer, atMillis: 5)
        XCTAssertEqual(try drinks(of: session), ["5": ["beer": 2]])
        XCTAssertEqual(session.drinks, ["5": ["beer": 2]])
    }

    func testAnEntryWithoutACountIsNoDrink() throws {
        let session = try decode(sized.replacingOccurrences(of: #""count":2,"#, with: ""))
        XCTAssertEqual(session.totalUnits, 2)
    }
}
