import XCTest
@testable import Kiroku_Watch_App

/// What a tap, a turn and a change on the phone do (docs/apple-watch.md).
@MainActor
final class WatchModelTests: XCTestCase {
    private var clock = TestClock()
    private var service = FakeService()
    private var haptics = SpyHaptics()
    private var profiles = FakeProfile(WatchProfile(locale: "en"))

    override func setUp() async throws {
        clock = TestClock()
        service = FakeService()
        haptics = SpyHaptics()
        profiles = FakeProfile(WatchProfile(locale: "en"))
    }

    private func makeModel(_ session: DrinkingSession? = nil, timing: WatchModel.Timing = .init()) -> WatchModel {
        service.session = session
        let clock = clock
        var nextId = 0
        return WatchModel(
            service: service,
            profiles: profiles,
            haptics: haptics,
            timing: timing,
            now: { clock.now },
            makeId: {
                nextId += 1
                return "id-\(nextId)"
            }
        )
    }

    // MARK: - Logging

    func testTheFirstDrinkStartsTheSession() {
        let model = makeModel()
        XCTAssertEqual(model.phase, .firstDrink)

        model.log()

        XCTAssertEqual(model.phase, .live)
        XCTAssertEqual(service.opTypes, ["start", "add_entry"])
        XCTAssertEqual(model.drinks.map(\.key), [DrinkCatalog.defaultOrder[0]])
        XCTAssertEqual(haptics.played, [.started])
    }

    func testAnotherTapLogsTheSameAgain() {
        let model = makeModel()
        model.log()
        clock.advance(1)
        model.log()

        XCTAssertEqual(model.drinks.count, 2)
        XCTAssertEqual(Set(model.drinks.map(\.key)).count, 1)
        XCTAssertEqual(haptics.played, [.started, .logged])
    }

    func testTwoTapsAtOnceAreOne() {
        let model = makeModel()
        model.log()
        clock.advance(0.2)
        model.log()
        XCTAssertEqual(model.drinks.count, 1)

        clock.advance(0.2)
        model.log()
        XCTAssertEqual(model.drinks.count, 2, "0.4 seconds after the first is a tap of its own")
    }

    func testTurningNeverLogs() {
        let model = makeModel(Sample.session(drinks: [("a", .beer, 10)]))
        model.turn(to: 3)
        model.turn(by: -8)
        XCTAssertEqual(model.drinks.count, 1)
        XCTAssertTrue(service.ops.isEmpty)
    }

    func testATurnedWheelDecidesWhatIsLogged() {
        let model = makeModel(Sample.session(drinks: [("a", .beer, 10)]))
        model.turn(by: 2)
        let chosen = model.wheel.selected
        XCTAssertNotEqual(chosen, .beer)
        model.log()
        XCTAssertEqual(model.lastDrink?.key, chosen)
        XCTAssertEqual(model.wheel.selected, chosen, "the same again is one tap")
    }

    func testTheServingIsTheOneHadTonight() {
        var session = Sample.session()
        session.entries = ["a": Sample.entry(.beer, at: Sample.start - 60000, volumeMl: 330, abv: 0.045)]
        let model = makeModel(session)
        XCTAssertEqual(model.serving(for: .beer), DrinkServing(volumeMl: 330, abv: 0.045))

        model.log()

        XCTAssertEqual(service.ops.last?.payload.volumeMl, 330)
        XCTAssertEqual(service.ops.last?.payload.abv, 0.045)
    }

    func testTheLimitSaysSoAndLogsNothing() {
        var session = Sample.session()
        session.entries = ["a": Sample.entry(.beer, at: Sample.start - 60000, count: 99)]
        let model = makeModel(session)

        model.log()

        XCTAssertEqual(model.notice, .full)
        XCTAssertTrue(service.ops.isEmpty)
        XCTAssertEqual(haptics.played, [.refused])

        model.dismissNotice()
        XCTAssertNil(model.notice)
    }

    func testStartingWithoutADrink() {
        let model = makeModel()
        model.startEmpty()
        XCTAssertEqual(model.phase, .live)
        XCTAssertEqual(service.opTypes, ["start"])
        XCTAssertTrue(model.drinks.isEmpty)
    }

    // MARK: - The wheel

    func testTheWheelFollowsADrinkFromThePhoneUntilItIsTurned() {
        let model = makeModel(Sample.session(drinks: [("a", .beer, 10)]))
        XCTAssertEqual(model.wheel.selected, .beer)

        service.change { $0.session = Sample.session(drinks: [("a", .beer, 10), ("b", .wine, 5)]) }
        XCTAssertEqual(model.wheel.selected, .wine)

        model.turn(by: 1)
        let chosen = model.wheel.selected
        service.change {
            $0.session = Sample.session(drinks: [("a", .beer, 10), ("b", .wine, 5), ("c", .cocktail, 1)])
        }
        XCTAssertEqual(model.wheel.selected, chosen)
    }

    func testAForgottenTurnGoesBackAfterHalfAMinute() {
        let model = makeModel(Sample.session(drinks: [("a", .beer, 10)]))
        model.turn(by: 1)
        model.page = .details

        model.wristDown()
        clock.advance(29)
        model.wristUp()
        XCTAssertNotEqual(model.wheel.selected, .beer)
        XCTAssertEqual(model.page, .details)

        model.wristDown()
        clock.advance(31)
        model.wristUp()
        XCTAssertEqual(model.wheel.selected, .beer)
        XCTAssertEqual(model.page, .add)
    }

    func testATurnToADrinkThatCountsNothingAnyMoreIsForgotten() {
        let model = makeModel(Sample.session(drinks: [("a", .beer, 10)]))
        model.turn(by: 1)
        let chosen = model.wheel.selected
        profiles.profile.units[chosen.rawValue] = 0
        XCTAssertEqual(model.wheel.selected, .beer, "back at the start, not on a neighbour")

        // And it follows the last drink again.
        service.change { $0.session = Sample.session(drinks: [("a", .beer, 10), ("b", .cocktail, 5)]) }
        XCTAssertEqual(model.wheel.selected, .cocktail)
    }

    // MARK: - Taking back

    func testUndoTakesBackTheLastDrinkWhicheverDeviceLoggedIt() {
        let model = makeModel(Sample.session(drinks: [("a", .beer, 60), ("b", .wine, 50)]))
        model.takeBackLast()
        XCTAssertEqual(model.drinks.map(\.id), ["a"])
        XCTAssertEqual(service.opTypes, ["delete_entry"])
        XCTAssertEqual(service.ops.last?.payload.entryId, "b")
        XCTAssertEqual(model.undoOffer?.drink.key, .wine)
        XCTAssertEqual(haptics.played, [.takenBack])
    }

    func testPuttingBackIsANewEntryWithTheSameTime() {
        let model = makeModel(Sample.session(drinks: [("a", .beer, 60), ("b", .wine, 50)]))
        let removed = model.lastDrink
        model.takeBackLast()
        clock.advance(1)
        model.putBack()

        XCTAssertEqual(model.lastDrink?.key, .wine)
        XCTAssertEqual(model.lastDrink?.date, removed?.date)
        XCTAssertNotEqual(model.lastDrink?.id, removed?.id)
        XCTAssertNil(model.undoOffer)
        XCTAssertEqual(haptics.played, [.takenBack, .putBack])
    }

    func testTheSecondOfTwoQuickTapsOnUndoDoesNothing() {
        let model = makeModel(Sample.session(drinks: [("a", .beer, 60), ("b", .wine, 50)]))
        model.takeBackLast()
        clock.advance(0.2)
        model.putBack()
        XCTAssertEqual(model.drinks.map(\.id), ["a"], "the drink must not come straight back")

        clock.advance(0.2)
        model.putBack()
        XCTAssertEqual(model.drinks.count, 2, "a tap that is meant still works")

        clock.advance(0.1)
        model.takeBackLast()
        XCTAssertEqual(model.drinks.count, 2)
        model.remove(model.drinks[0])
        XCTAssertEqual(model.drinks.count, 2)
    }

    func testTheOfferToPutBackEnds() async {
        var timing = WatchModel.Timing()
        timing.undo = 0.05
        let model = makeModel(Sample.session(drinks: [("a", .beer, 60)]), timing: timing)
        model.takeBackLast()
        XCTAssertNotNil(model.undoOffer)
        await waitUntil("the offer is withdrawn") { model.undoOffer == nil }
        model.putBack()
        XCTAssertTrue(model.drinks.isEmpty)
    }

    func testRemovingAnyDrinkOnDetails() {
        let model = makeModel(Sample.session(drinks: [("a", .beer, 60), ("b", .wine, 50)]))
        let first = model.drinks[0]
        model.ask(.drink(first))
        XCTAssertEqual(model.question, .drink(first))
        clock.advance(1)
        model.remove(first)
        XCTAssertNil(model.question)
        XCTAssertEqual(model.drinks.map(\.id), ["b"])
    }

    // MARK: - Ending

    func testEndingShowsTheNight() {
        let model = makeModel(Sample.session(drinks: [("a", .beer, 60), ("b", .wine, 50)], startedMinutesAgo: 133))
        model.ask(.ending)
        XCTAssertEqual(model.question, .ending)
        clock.advance(1)
        model.end()

        guard case let .ended(summary) = model.phase else {
            return XCTFail("no summary")
        }
        XCTAssertEqual(summary.drinkCount, 2)
        XCTAssertEqual(summary.units, 2)
        XCTAssertEqual(summary.title, "Friday evening")
        XCTAssertEqual(summary.duration.map(WatchStrings.en.duration), "2h 13m")
        XCTAssertEqual(service.opTypes, ["end"])
        XCTAssertEqual(haptics.played, [.ended])

        clock.advance(1)
        model.dismissSummary()
        XCTAssertEqual(model.phase, .firstDrink)
    }

    func testASessionEndedHereIsNotEndedOnThePhoneAsWell() {
        let session = Sample.session(drinks: [("a", .beer, 60)])
        let model = makeModel(session)
        model.end()
        // The phone hasn't heard yet, and then it has.
        service.change { $0.session = session }
        service.change { $0.session = nil }
        guard case let .ended(summary) = model.phase else {
            return XCTFail("no summary")
        }
        XCTAssertNotNil(summary.title)
    }

    /// The service can answer from within the call.
    func testEndingIsNeverMistakenForAnEndOnThePhone() {
        for isEmpty in [false, true] {
            service = FakeService()
            haptics = SpyHaptics()
            let model = makeModel(Sample.session(drinks: isEmpty ? [] : [("a", .beer, 60)]))
            var phases: [WatchModel.Phase] = []
            service.onSubmit = { phases.append(model.phase) }
            clock.advance(1)
            if isEmpty {
                model.discard()
                XCTAssertEqual(phases, [.firstDrink])
            } else {
                model.end()
                XCTAssertEqual(phases, [model.phase])
            }
            XCTAssertEqual(haptics.played, [.ended])
        }
    }

    func testAnEmptySessionIsDiscardedAndNotEnded() {
        let model = makeModel(Sample.session())
        model.ask(.ending)
        XCTAssertNil(model.question)
        model.end()
        XCTAssertEqual(model.phase, .live)

        model.discard()
        XCTAssertEqual(model.phase, .firstDrink)
        XCTAssertEqual(service.discarded, ["phone-session"])
        XCTAssertTrue(service.ops.isEmpty)
    }

    func testDiscardingAsksOnce() {
        let model = makeModel(Sample.session())
        model.ask(.discarding)
        XCTAssertEqual(model.question, .discarding)
        model.discard()
        XCTAssertEqual(model.question, .discarding, "the second of an accidental two")

        model.dismissQuestion()
        XCTAssertNil(model.question)
        XCTAssertEqual(model.phase, .live)

        clock.advance(1)
        model.ask(.discarding)
        clock.advance(1)
        model.discard()
        XCTAssertNil(model.question)
        XCTAssertEqual(model.phase, .firstDrink)
        XCTAssertEqual(service.discarded, ["phone-session"])
    }

    func testAQuestionSettledOnThePhoneIsNotAskedAnyMore() {
        let drinks: [(id: String, key: DrinkKey, minutesAgo: Int)] = [("a", .beer, 60), ("b", .wine, 50)]
        let full = Sample.session(drinks: drinks)
        let empty = Sample.session()
        func asked(_ question: WatchModel.Question, in session: DrinkingSession, then next: DrinkingSession?) -> WatchModel {
            service = FakeService()
            let model = makeModel(session)
            model.ask(question)
            XCTAssertEqual(model.question, question)
            service.change { $0.session = next }
            return model
        }
        let first = makeModel(full).drinks[0]

        XCTAssertNil(asked(.ending, in: full, then: empty).question)
        XCTAssertNil(asked(.ending, in: full, then: Sample.session(drinks: drinks, shared: true)).question)
        XCTAssertNil(asked(.ending, in: full, then: nil).question)
        XCTAssertNil(asked(.discarding, in: empty, then: full).question)
        XCTAssertNil(asked(.discarding, in: empty, then: nil).question)
        XCTAssertNil(asked(.drink(first), in: full, then: Sample.session(drinks: [drinks[1]])).question)

        // Over for too long to be summed up, so Add comes at once. The finger
        // on its way to the answer starts no new night.
        let old = Sample.session(drinks: [("a", .beer, 300)])
        for gone in [asked(.ending, in: old, then: nil), asked(.discarding, in: empty, then: nil)] {
            XCTAssertEqual(gone.phase, .firstDrink)
            gone.log()
            XCTAssertTrue(service.ops.isEmpty)
        }

        // One that still stands does.
        let model = asked(.ending, in: full, then: Sample.session(drinks: [drinks[1]]))
        XCTAssertEqual(model.question, .ending)

        // The finger on its way to the answer logs nothing.
        service.change { $0.session = empty }
        model.log()
        XCTAssertTrue(service.ops.isEmpty)
        clock.advance(1)
        model.log()
        XCTAssertEqual(service.opTypes, ["add_entry"])
    }

    func testASharedSessionIsNotEndedHere() {
        let model = makeModel(Sample.session(drinks: [("a", .beer, 60)], shared: true))
        XCTAssertTrue(model.isShared)
        XCTAssertFalse(model.canFinish)
        model.ask(.ending)
        XCTAssertNil(model.question)
        model.end()
        XCTAssertEqual(model.phase, .live)
    }

    func testASessionThatVanishesWasEndedOnThePhone() {
        let model = makeModel(Sample.session(drinks: [("a", .beer, 20)]))
        service.change { $0.session = nil }
        guard case let .ended(summary) = model.phase else {
            return XCTFail("no summary")
        }
        XCTAssertNil(summary.title, "the screen says where it ended instead")
        XCTAssertEqual(summary.drinkCount, 1)

        // The next drink is a new night.
        clock.advance(1)
        model.dismissSummary()
        clock.advance(1)
        model.log()
        XCTAssertEqual(service.opTypes, ["start", "add_entry"])
        XCTAssertNotEqual(service.session?.id, "phone-session")
    }

    func testANightLongOverIsNotNews() {
        let model = makeModel(Sample.session(drinks: [("a", .beer, 300)], startedMinutesAgo: 400))
        service.change { $0.session = nil }
        XCTAssertEqual(model.phase, .firstDrink)
    }

    func testASummaryThatWasSeenDoesNotGreetTheNextNight() {
        let model = makeModel(Sample.session(drinks: [("a", .beer, 20)]))
        model.end()
        model.wristDown()
        clock.advance(3600)
        model.wristUp()
        XCTAssertEqual(model.phase, .firstDrink)
    }

    // MARK: - The phone and the server

    func testSigningOutAndInAgain() {
        let session = Sample.session(drinks: [("a", .beer, 20)])
        let model = makeModel(session)
        service.change {
            $0.link = .signedOut
            $0.accountUid = nil
            $0.session = nil
        }
        XCTAssertEqual(model.phase, .signedOut)
        XCTAssertTrue(model.drinks.isEmpty)
        model.log()
        XCTAssertTrue(service.ops.isEmpty)

        service.change {
            $0.link = .ready
            $0.accountUid = Sample.uid
            $0.session = session
        }
        XCTAssertEqual(model.phase, .live)
        XCTAssertEqual(model.drinks.count, 1)
    }

    func testAnotherAccountDoesNotSeeTheNightOfTheFirst() {
        let model = makeModel(Sample.session(drinks: [("a", .beer, 20)]))
        service.change {
            $0.accountUid = "somebody-else"
            $0.session = nil
        }
        XCTAssertEqual(model.phase, .firstDrink)
        XCTAssertTrue(model.drinks.isEmpty)
    }

    func testAnotherLiveSessionIsFollowed() {
        let model = makeModel(Sample.session(drinks: [("a", .beer, 20)]))
        service.change { $0.session = Sample.session(id: "other", drinks: [("x", .wine, 3), ("y", .wine, 2)]) }
        XCTAssertEqual(model.phase, .live)
        XCTAssertEqual(model.drinks.map(\.id), ["x", "y"])
    }

    func testDrinksWaitingAreShownAndBlockNothing() {
        var timing = WatchModel.Timing()
        timing.waitingGrace = 0
        let model = makeModel(Sample.session(drinks: [("a", .beer, 20)]), timing: timing)
        XCTAssertEqual(model.waitingCount, 0)
        service.change { $0.link = .waiting(count: 2) }
        XCTAssertEqual(model.waitingCount, 2)
        model.log()
        XCTAssertEqual(model.drinks.count, 2)
        service.change { $0.link = .ready }
        XCTAssertEqual(model.waitingCount, 0)
    }

    func testDrinksThatWaitForThePhoneSaySoAndBlockNothing() {
        var timing = WatchModel.Timing()
        timing.waitingGrace = 0
        let model = makeModel(Sample.session(drinks: [("a", .beer, 20)]), timing: timing)
        service.change { $0.needsPhone = true }
        XCTAssertFalse(model.isWaitingForPhone, "there's nothing to send")
        service.change { $0.link = .waiting(count: 1) }
        XCTAssertTrue(model.isWaitingForPhone)
        model.log()
        XCTAssertEqual(model.drinks.count, 2)
        XCTAssertTrue(model.isWaitingForPhone)
        // The phone has been opened. Sending takes its time.
        service.change { $0.needsPhone = false }
        XCTAssertFalse(model.isWaitingForPhone)
        XCTAssertEqual(model.waitingCount, 1)
        service.change {
            $0.needsPhone = true
            $0.link = .ready
        }
        XCTAssertFalse(model.isWaitingForPhone)
    }

    func testAShortWaitForThePhoneIsNotWorthAWord() async {
        var timing = WatchModel.Timing()
        timing.waitingGrace = 0.2
        let model = makeModel(Sample.session(drinks: [("a", .beer, 20)]), timing: timing)
        service.change {
            $0.needsPhone = true
            $0.link = .waiting(count: 1)
        }
        XCTAssertFalse(model.isWaitingForPhone)
        await waitUntil("it says so") { model.isWaitingForPhone }
        XCTAssertEqual(model.waitingCount, 1)
    }

    func testARefusedDrinkIsToldOnce() {
        let model = makeModel(Sample.session(drinks: [("a", .beer, 20)]))
        service.change { $0.refusedCount = 1 }
        XCTAssertEqual(model.notice, .refused(count: 1))
        model.dismissNotice()
        service.change { _ in }
        XCTAssertNil(model.notice)
        service.change { $0.refusedCount = 3 }
        XCTAssertEqual(model.notice, .refused(count: 2))
    }

    func testASummaryGoesWithADrinkTheServerRefused() {
        let model = makeModel(Sample.session(drinks: [("a", .beer, 20)]))
        model.end()
        guard case .ended = model.phase else {
            return XCTFail("no summary")
        }
        service.change { $0.refusedCount = 1 }
        XCTAssertEqual(model.notice, .refused(count: 1))
        XCTAssertEqual(model.phase, .firstDrink)
    }

    func testLinksOpenAddAndLogNothing() throws {
        let model = makeModel(Sample.session(drinks: [("a", .beer, 20)]))
        for link in ["kiroku-watch://add", "kiroku-watch://session"] {
            model.page = .details
            model.open(try XCTUnwrap(URL(string: link)))
            XCTAssertEqual(model.page, .add, link)
        }
        model.page = .details
        model.open(try XCTUnwrap(URL(string: "kiroku-watch://unknown")))
        XCTAssertEqual(model.page, .details)
        XCTAssertTrue(service.ops.isEmpty)
    }

    // MARK: - From outside

    func testLoggingFromOutsideTheApp() {
        let model = makeModel()
        let first = DrinkCatalog.defaultOrder[0]
        XCTAssertEqual(
            model.logDrinkFromOutside(nil),
            .logged(key: first, drinkCount: 1, units: model.units, startedSession: true)
        )
        XCTAssertEqual(
            model.logDrinkFromOutside(.wine),
            .logged(key: .wine, drinkCount: 2, units: model.units, startedSession: false)
        )
    }

    func testLoggingFromOutsideOpensTheAppWhenItCannotLog() {
        profiles.profile.units["other"] = 0
        let model = makeModel()
        XCTAssertEqual(model.logDrinkFromOutside(.other), .openApp)
        XCTAssertNil(model.notice, "the limit isn't why")

        service.change {
            $0.link = .signedOut
            $0.accountUid = nil
        }
        XCTAssertEqual(model.logDrinkFromOutside(nil), .openApp)
    }

    // MARK: - The watch face

    func testTheWatchFaceHearsOfADrink() {
        let model = makeModel()
        model.log()
        XCTAssertEqual(GlanceCenter.state, GlanceState(
            canLog: true,
            live: GlanceState.Live(
                startedAt: clock.now,
                unitsFigure: "1",
                unitsWord: "unit",
                scaleStep: 1,
                scaleColor: WatchPalette.classic.yellow
            ),
            next: GlanceState.Drink(key: .beer, name: "Beer")
        ))

        model.turn(to: model.wheel.position + 1)
        XCTAssertEqual(GlanceCenter.state?.next?.key, model.wheel.selected)
    }

    func testTheWatchFaceIsALauncherWhenSignedOut() {
        let model = makeModel(Sample.session(drinks: [("a", .beer, 20)]))
        XCTAssertEqual(GlanceCenter.state?.canLog, true)
        service.change {
            $0.link = .signedOut
            $0.accountUid = nil
            $0.session = nil
        }
        XCTAssertEqual(model.phase, .signedOut)
        XCTAssertEqual(GlanceCenter.state, .launcher)
    }

    /// Each change of the face uses up some of the updates a day allows.
    func testTheWatchFaceKeepsItsStateWhileTheAppStarts() {
        let before = GlanceState(canLog: true, live: nil, next: GlanceState.Drink(key: .wine, name: "Wine"))
        GlanceCenter.publish(before)
        service.link = .connecting
        service.accountUid = nil
        let model = makeModel()
        XCTAssertEqual(model.phase, .loading)
        XCTAssertEqual(GlanceCenter.state, before)
    }

    func testTheWatchFaceSpeaksCzech() {
        let model = makeModel(Sample.session(drinks: [("a", .beer, 20), ("b", .beer, 10)]))
        profiles.profile.locale = "cs_cz"
        XCTAssertEqual(GlanceCenter.state?.live?.unitsWord, "jednotky")
        XCTAssertEqual(GlanceCenter.state?.next?.name, "Pivo")
        XCTAssertEqual(model.strings.undo, "Vrátit")
    }
}
