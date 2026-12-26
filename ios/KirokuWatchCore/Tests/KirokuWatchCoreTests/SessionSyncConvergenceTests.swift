import XCTest
@testable import KirokuWatchCore

/// Two devices log at once, in random order, with a network that comes and goes
/// and a watch app that gets closed. In the end both show the same night, and
/// no drink is missing or counted twice.
@MainActor
final class SessionSyncConvergenceTests: XCTestCase {
    /// A phone with a queue of its own and a copy it changes at once, which it
    /// passes to the watch now and then.
    @MainActor
    private final class Phone {
        let server: FakeServer
        var copy: DrinkingSession
        var queue: [QueuedWrite] = []

        init(server: FakeServer, session: DrinkingSession) {
            self.server = server
            copy = session
            queue = [QueuedWrite(op: SessionOp.start(session, now: server.clock.now))]
        }

        func perform(_ op: SessionOp) {
            copy = SessionReplica.apply(op, to: copy, uid: TestWatch.uid) ?? copy
            queue.append(QueuedWrite(op: op))
        }

        func sendOne() {
            guard let write = queue.first else { return }
            server.receive(write, uid: TestWatch.uid)
            queue.removeFirst()
        }

        func pull() {
            server.sessions[copy.id].map { copy = $0 }
        }
    }

    private struct Expected {
        var counts: [String: Int] = [:]
    }

    private func run(seed: UInt64, isStandalone: Bool) async {
        var random = SeededRandom(seed: seed)
        let clock = TestClock()
        let server = FakeServer(clock: clock)
        let phone = Phone(server: server, session: snapshot("s", at: clock.now))
        let watch = await TestWatch(server: server, standalone: isStandalone)
        watch.phoneSnapshot = phone.copy
        watch.engine.phoneHas(phone.copy)
        var expected = Expected()
        var watchIds: [String] = []
        var phoneIds: [String] = []

        for step in 0..<60 {
            clock.advance(Int.random(in: 1...4_000, using: &random))
            switch Int.random(in: 0..<14, using: &random) {
            case 0...2:
                let id = watch.add("w\(step)", count: Int.random(in: 1...3, using: &random), to: watch.engine.session)
                watchIds.append(id)
                expected.counts[id] = watch.engine.session?.entries?[id]?.count
            case 3...4:
                let count = Int.random(in: 1...3, using: &random)
                phone.perform(phoneAdd("p\(step)", to: "s", count: count, now: clock.now))
                phoneIds.append("p\(step)")
                expected.counts["p\(step)"] = count
            case 5:
                guard let id = watchIds.randomElement(using: &random) else { continue }
                let count = Int.random(in: 1...6, using: &random)
                watch.edit(id, count: count)
                expected.counts[id] = count
            case 6:
                guard let index = watchIds.indices.randomElement(using: &random) else { continue }
                let id = watchIds.remove(at: index)
                watch.remove(id)
                expected.counts[id] = nil
            case 7:
                guard let index = phoneIds.indices.randomElement(using: &random) else { continue }
                let id = phoneIds.remove(at: index)
                phone.perform(.deleteEntry(sessionId: "s", entryId: id, now: clock.now))
                expected.counts[id] = nil
            case 8:
                server.fault = [nil, .offline, .answerLost, .answers(.later)].randomElement(using: &random)!
            case 9:
                await watch.relaunch()
            case 10:
                watch.phoneSnapshot = phone.copy
                watch.engine.phoneHas(phone.copy)
            case 11...12:
                phone.sendOne()
            default:
                await watch.settle()
            }
            if Bool.random(using: &random) {
                await letItRun()
            }
        }

        server.fault = nil
        while !phone.queue.isEmpty { phone.sendOne() }
        await watch.pass(130_000)
        phone.pull()
        watch.engine.phoneHas(phone.copy)

        let name = "seed \(seed), standalone \(isStandalone)"
        XCTAssertEqual(watch.engine.pendingCount, 0, name)
        XCTAssertEqual(watch.engine.refusedCount, 0, name)
        XCTAssertEqual(server.appliedTwice, [], name)
        let onServer = server.sessions["s"]?.liveEntries() ?? []
        let counts = Dictionary(uniqueKeysWithValues: onServer.map { ($0.id, $0.entry.count) })
        XCTAssertEqual(counts, expected.counts, name)
        let shown = watch.engine.session?.liveEntries() ?? []
        XCTAssertEqual(Dictionary(uniqueKeysWithValues: shown.map { ($0.id, $0.entry.count) }), counts, name)
        XCTAssertEqual(phone.copy.liveEntries().map(\.id), shown.map(\.id), name)
    }

    func testTwoDevicesLoggingAtOnceEndUpWithTheSameNight() async {
        for seed in 0..<40 {
            await run(seed: UInt64(seed), isStandalone: true)
        }
    }

    func testTheSameHoldsWithThePhonesTokenAndSnapshotsOnly() async {
        for seed in 1_000..<1_020 {
            await run(seed: UInt64(seed), isStandalone: false)
        }
    }
}
