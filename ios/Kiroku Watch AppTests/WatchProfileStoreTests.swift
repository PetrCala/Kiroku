import XCTest
@testable import Kiroku_Watch_App

/// Reading what the phone sends, and which of the two apps it means.
@MainActor
final class WatchProfileStoreTests: XCTestCase {
    private let suite = "WatchProfileStoreTests"
    private var defaults = UserDefaults.standard

    override func setUp() async throws {
        defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defaults.removePersistentDomain(forName: suite)
    }

    override func tearDown() async throws {
        defaults.removePersistentDomain(forName: suite)
    }

    private func context(_ more: [String: Any] = [:]) -> PhoneContext {
        let base: [String: Any] = ["v": 1, "signedIn": true, "uid": Sample.uid, "sessionsV2Schema": true]
        return PhoneContext(base.merging(more) { $1 })
    }

    func testTheProfileIsReadAndKept() {
        let profile = """
        {"units":{"beer":2.5},"orders":{"night":["wine","beer"]},"unitsToColors":{"yellow":3,"orange":6},\
        "locale":"cs_cz","visibility":"private","somethingNew":1}
        """
        let store = WatchProfileStore(defaults: defaults)
        store.apply(context(["watchRebuild": true, "profile": profile]))

        for each in [store, WatchProfileStore(defaults: defaults)] {
            XCTAssertTrue(each.isRebuildOn)
            XCTAssertEqual(each.uid, Sample.uid)
            XCTAssertEqual(each.profile.factor(for: .beer), 2.5)
            XCTAssertEqual(each.profile.locale, "cs_cz")
            XCTAssertEqual(each.profile.visibility, "private")
            XCTAssertEqual(each.profile.unitsToColors, UnitsToColors(yellow: 3, orange: 6))
        }
    }

    func testAContextWithoutTheFlagMeansTheOldScreens() {
        let store = WatchProfileStore(defaults: defaults)
        store.apply(context(["watchRebuild": true]))
        XCTAssertTrue(store.isRebuildOn)
        store.apply(context())
        XCTAssertFalse(store.isRebuildOn)
        store.apply(context(["watchRebuild": true, "sessionsV2Schema": false]))
        XCTAssertFalse(store.isRebuildOn, "the rebuilt screens write schema 2 only")
    }

    func testSigningOutKeepsTheFlagAndDropsTheProfile() {
        let store = WatchProfileStore(defaults: defaults)
        store.apply(context(["watchRebuild": true, "profile": #"{"locale":"cs_cz"}"#]))
        store.apply(PhoneContext(["v": 1, "signedIn": false]))
        XCTAssertTrue(store.isRebuildOn)
        XCTAssertNil(store.uid)
        XCTAssertEqual(store.profile, .default)
    }

    func testAMissingProfileKeepsTheLastOneOfTheSameAccount() {
        let store = WatchProfileStore(defaults: defaults)
        store.apply(context(["watchRebuild": true, "profile": #"{"locale":"cs_cz"}"#]))
        store.apply(context(["watchRebuild": true]))
        XCTAssertEqual(store.profile.locale, "cs_cz")
        store.apply(context(["watchRebuild": true, "uid": "somebody-else"]))
        XCTAssertNil(store.profile.locale)
    }

    func testALiveSessionIsReadOrKnownToBeThere() {
        XCTAssertEqual(context().live, .none)
        XCTAssertEqual(context(["ongoingSession": "{"]).live, .unreadable)
        guard case let .session(session) = context(["ongoingSession": Sample.json(Sample.session())]).live else {
            return XCTFail("not read")
        }
        XCTAssertEqual(session.id, "phone-session")

        var ended = Sample.session()
        ended.ongoing = false
        XCTAssertEqual(context(["ongoingSession": Sample.json(ended)]).live, .none)
    }

    func testALegacySessionOpensInTheOldScreens() {
        let legacy = DrinkingSession(
            id: "legacy",
            startTime: Sample.start,
            endTime: Sample.start,
            timezone: "Europe/Prague",
            type: .live,
            ongoing: true
        )
        XCTAssertFalse(WatchAppHost.showsRebuild(isOn: true, live: .session(legacy)))
        XCTAssertTrue(WatchAppHost.showsRebuild(isOn: true, live: .session(Sample.session())))
        XCTAssertTrue(WatchAppHost.showsRebuild(isOn: true, live: .unreadable))
        XCTAssertTrue(WatchAppHost.showsRebuild(isOn: true, live: nil))
        XCTAssertFalse(WatchAppHost.showsRebuild(isOn: false, live: .session(Sample.session())))
    }
}
