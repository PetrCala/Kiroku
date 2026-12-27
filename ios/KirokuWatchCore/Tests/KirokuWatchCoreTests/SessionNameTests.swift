import XCTest
@testable import KirokuWatchCore

/// The rules and the words are `src/libs/SessionName.ts` and
/// `drinkingSession.partOfDay` in `src/languages`.
final class SessionNameTests: XCTestCase {
    private func name(
        _ iso: String,
        _ language: WatchLanguage = .en,
        timezone: String = "Europe/Prague",
        dayStartHour: Int = 0
    ) -> String {
        SessionName.shown(
            for: makeSession(start: millis(iso), timezone: timezone),
            language: language,
            dayStartHour: dayStartHour
        )
    }

    func testPartsOfTheDayInBothLanguages() {
        // 25 December 2026 is a Friday.
        let expected: [(iso: String, en: String, cs: String)] = [
            ("2026-12-25T06:00:00+01:00", "Friday morning", "Páteční ráno"),
            ("2026-12-25T10:59:59+01:00", "Friday morning", "Páteční ráno"),
            ("2026-12-25T11:00:00+01:00", "Friday lunchtime", "Páteční poledne"),
            ("2026-12-25T13:59:59+01:00", "Friday lunchtime", "Páteční poledne"),
            ("2026-12-25T14:00:00+01:00", "Friday afternoon", "Páteční odpoledne"),
            ("2026-12-25T16:59:59+01:00", "Friday afternoon", "Páteční odpoledne"),
            ("2026-12-25T17:00:00+01:00", "Friday evening", "Páteční večer"),
            ("2026-12-25T21:59:59+01:00", "Friday evening", "Páteční večer"),
            ("2026-12-25T22:00:00+01:00", "Friday night", "Páteční noc"),
            ("2026-12-25T23:59:59+01:00", "Friday night", "Páteční noc"),
        ]
        for row in expected {
            XCTAssertEqual(name(row.iso), row.en, row.iso)
            XCTAssertEqual(name(row.iso, .cs), row.cs, row.iso)
        }
    }

    func testTheHoursBeforeSixBelongToTheNightBefore() {
        XCTAssertEqual(name("2026-12-26T00:00:00+01:00"), "Friday night")
        XCTAssertEqual(name("2026-12-26T01:00:00+01:00", .cs), "Páteční noc")
        XCTAssertEqual(name("2026-12-26T05:59:59+01:00"), "Friday night")
        XCTAssertEqual(name("2026-12-26T06:00:00+01:00"), "Saturday morning")
        // Across the start of the week, where the index wraps.
        XCTAssertEqual(name("2026-12-27T03:00:00+01:00"), "Saturday night")
        XCTAssertEqual(name("2026-12-28T03:00:00+01:00", .cs), "Nedělní noc")
    }

    func testWithAnotherHourTheNameGoesByTheSessionsDay() {
        // 26 December 2026 is a Saturday.
        let expected: [(time: String, hour: Int, en: String, cs: String)] = [
            ("03:59:59", 4, "Friday night", "Páteční noc"),
            ("04:00:00", 4, "Saturday morning", "Sobotní ráno"),
            ("05:30:00", 4, "Saturday morning", "Sobotní ráno"),
            ("11:00:00", 4, "Saturday lunchtime", "Sobotní poledne"),
            ("23:00:00", 4, "Saturday night", "Sobotní noc"),
            ("05:59:59", 6, "Friday night", "Páteční noc"),
            ("06:00:00", 6, "Saturday morning", "Sobotní ráno"),
            ("07:30:00", 8, "Friday night", "Páteční noc"),
            ("08:00:00", 8, "Saturday morning", "Sobotní ráno"),
            ("11:59:59", 12, "Friday night", "Páteční noc"),
            ("12:00:00", 12, "Saturday lunchtime", "Sobotní poledne"),
        ]
        for row in expected {
            let iso = "2026-12-26T\(row.time)+01:00"
            let label = "\(row.time), day from \(row.hour)"
            XCTAssertEqual(name(iso, dayStartHour: row.hour), row.en, label)
            XCTAssertEqual(name(iso, .cs, dayStartHour: row.hour), row.cs, label)
        }
        // Across the start of the week, where the index wraps.
        XCTAssertEqual(name("2026-12-27T01:00:00+01:00", dayStartHour: 4), "Saturday night")
    }

    func testTheHourLeavesASessionEnteredAfterwardsOnItsDate() {
        var session = makeSession(start: millis("2026-12-25T01:00:00+01:00"))
        session.type = .edit
        session.ongoing = false
        session.endTime = session.startTime
        XCTAssertEqual(SessionName.shown(for: session, language: .en, dayStartHour: 6), "Friday")
        session.endTime = session.startTime + 1
        XCTAssertEqual(SessionName.shown(for: session, language: .en, dayStartHour: 6), "Friday night")
    }

    func testEveryWeekday() {
        let expected: [(day: Int, en: String, cs: String)] = [
            (20, "Sunday evening", "Nedělní večer"),
            (21, "Monday evening", "Pondělní večer"),
            (22, "Tuesday evening", "Úterní večer"),
            (23, "Wednesday evening", "Středeční večer"),
            (24, "Thursday evening", "Čtvrteční večer"),
            (25, "Friday evening", "Páteční večer"),
            (26, "Saturday evening", "Sobotní večer"),
        ]
        for row in expected {
            let iso = "2026-12-\(row.day)T19:00:00+01:00"
            XCTAssertEqual(name(iso), row.en)
            XCTAssertEqual(name(iso, .cs), row.cs)
        }
    }

    func testTheClockIsTheSessionsOwn() {
        let iso = "2026-12-25T23:30:00Z"
        XCTAssertEqual(name(iso, timezone: "America/New_York"), "Friday evening")
        XCTAssertEqual(name(iso, timezone: "Asia/Tokyo"), "Saturday morning")
        XCTAssertFalse(name(iso, timezone: "Nowhere/Atall").isEmpty)
    }

    func testDaylightSavingChanges() {
        // Prague skips 02:00 to 03:00 on Sunday 29 March 2026.
        XCTAssertEqual(name("2026-03-29T00:30:00Z"), "Saturday night")
        XCTAssertEqual(name("2026-03-29T01:00:00Z"), "Saturday night")
        XCTAssertEqual(name("2026-03-29T03:59:00Z"), "Saturday night")
        XCTAssertEqual(name("2026-03-29T04:00:00Z"), "Sunday morning")
        // And has it twice on Sunday 25 October.
        XCTAssertEqual(name("2026-10-25T00:30:00Z"), "Saturday night")
        XCTAssertEqual(name("2026-10-25T01:30:00Z"), "Saturday night")
        XCTAssertEqual(name("2026-10-25T04:59:00Z"), "Saturday night")
        XCTAssertEqual(name("2026-10-25T05:00:00Z"), "Sunday morning")
        XCTAssertEqual(name("2026-10-25T23:30:00Z"), "Sunday night")
    }

    func testTheUsersOwnNameWins() {
        var session = makeSession()
        session.name = "  Vánoce \n"
        XCTAssertEqual(SessionName.shown(for: session, language: .en), "Vánoce")
        session.name = "   "
        XCTAssertEqual(SessionName.shown(for: session, language: .en), "Friday evening")
    }

    func testASessionWithADayAndNoTime() {
        let expected: [(day: Int, en: String, cs: String)] = [
            (20, "Sunday", "Neděle"),
            (21, "Monday", "Pondělí"),
            (22, "Tuesday", "Úterý"),
            (23, "Wednesday", "Středa"),
            (24, "Thursday", "Čtvrtek"),
            (25, "Friday", "Pátek"),
            (26, "Saturday", "Sobota"),
        ]
        for row in expected {
            // Just after midnight, where an entered day usually lands: it is
            // still that day, not the night before.
            let start = millis("2026-12-\(row.day)T00:05:00+01:00")
            var session = makeSession(start: start)
            session.type = .edit
            session.ongoing = false
            XCTAssertEqual(SessionName.shown(for: session, language: .en), row.en)
            XCTAssertEqual(SessionName.shown(for: session, language: .cs), row.cs)
        }

        var timed = makeSession(start: millis("2026-12-25T00:05:00+01:00"))
        timed.type = .edit
        timed.ongoing = false
        timed.endTime = timed.startTime + 1
        XCTAssertEqual(SessionName.shown(for: timed, language: .en), "Thursday night", "an end makes the start a time")
    }

    func testAnEndedLiveSessionKeepsItsTimeOfDay() {
        var session = makeSession()
        session.ongoing = false
        XCTAssertEqual(SessionName.shown(for: session, language: .en), "Friday evening")
    }
}
