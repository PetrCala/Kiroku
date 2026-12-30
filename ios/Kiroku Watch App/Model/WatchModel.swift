import Foundation
import Observation

/// Everything the rebuilt screens show and do. The rules are in
/// docs/apple-watch.md; the numbers in comments are its sections.
///
/// The session itself belongs to ``LiveSessionController``, and getting it to
/// the server to the ``SessionService``. This decides what a tap means.
@MainActor
@Observable
final class WatchModel {
    enum Phase: Equatable {
        case loading
        case signedOut
        case firstDrink
        case live
        case ended(NightSummary)
    }

    enum Page: Hashable {
        case add
        case details
    }

    /// Something to answer before going on.
    enum Question: Equatable {
        case ending
        case discarding
        case drink(OwnDrink)
    }

    /// Something to be told, once.
    enum Notice: Equatable {
        case full
        case refused(count: Int)
    }

    /// A drink just taken back, for as long as it can be put back.
    struct UndoOffer: Equatable {
        let drink: OwnDrink
        fileprivate let entry: SessionEntry
        fileprivate let until: Date
    }

    struct Timing: Sendable {
        /// Two taps closer than this are one (§2), on Add and on Undo alike.
        var repeatGuard: TimeInterval = 0.35
        /// How long a removed drink can be put back (§3).
        var undo: TimeInterval = 5
        /// After this long with the wrist down, a turned wheel is forgotten (§2).
        var forgetTurn: TimeInterval = 30
        /// After this long with the wrist down, a summary that was seen is too:
        /// it must not stand in front of the next night's first drink.
        var forgetSummary: TimeInterval = 600
        /// Sending takes a moment even on a good connection. Only a wait longer
        /// than this is worth a mark.
        var waitingGrace: TimeInterval = 4
    }

    private(set) var phase: Phase = .loading
    private(set) var session: DrinkingSession?
    /// The user's own drinks, oldest first.
    private(set) var drinks: [OwnDrink] = []
    private(set) var units: Double = 0
    private(set) var wheel = DrinkWheel()
    private(set) var profile = WatchProfile.default
    private(set) var undoOffer: UndoOffer?
    private(set) var question: Question?
    private(set) var notice: Notice?
    /// Drinks that have been waiting to be sent for a while.
    private(set) var waitingCount = 0
    /// They wait for the phone app to be opened, not for a connection.
    private(set) var isWaitingForPhone = false
    var page: Page = .add

    @ObservationIgnored let now: () -> Date
    @ObservationIgnored private let service: SessionService
    @ObservationIgnored private let profiles: ProfileSource
    @ObservationIgnored private let haptics: HapticPlaying
    @ObservationIgnored private let timing: Timing
    @ObservationIgnored private let makeId: () -> String
    @ObservationIgnored private var controller = LiveSessionController()
    /// Whose session the controller has.
    @ObservationIgnored private var uid: String?

    /// The user turned the wheel, so it no longer follows the last drink.
    @ObservationIgnored private var isWheelTurned = false
    @ObservationIgnored private var lastTap: Date?
    @ObservationIgnored private var lastUndoTap: Date?
    /// The last tap that put another screen under the finger.
    @ObservationIgnored private var lastScreenTap: Date?
    @ObservationIgnored private var wristDownSince: Date?
    @ObservationIgnored private var isSummarySeen = false
    @ObservationIgnored private var refusalsTold = 0
    @ObservationIgnored private var undoTimer: Task<Void, Never>?
    @ObservationIgnored private var wristTimer: Task<Void, Never>?
    @ObservationIgnored private var waitingTimer: Task<Void, Never>?

    init(
        service: SessionService,
        profiles: ProfileSource,
        haptics: HapticPlaying = WristHaptics(),
        timing: Timing = Timing(),
        now: @escaping () -> Date = { Date() },
        makeId: @escaping () -> String = { PushID.generate() }
    ) {
        self.service = service
        self.profiles = profiles
        self.haptics = haptics
        self.timing = timing
        self.now = now
        self.makeId = makeId

        service.onChange = { [weak self] in self?.follow() }
        profiles.observe(self) { [weak self] in self?.readProfile() }
        service.start()
        readProfile()
        follow()
    }

    /// The old screens take over. A view can hold on to this for a moment
    /// longer, and it must not tell the watch face anything any more.
    func stop() {
        profiles.stopObserving(self)
        for timer in [undoTimer, wristTimer, waitingTimer] {
            timer?.cancel()
        }
    }

    // MARK: - What the screens read

    var strings: WatchStrings { .of(WatchLanguage(phoneLocale: profile.locale)) }

    var step: SessionStep { SessionStep(units: units, thresholds: profile.unitsToColors) }

    var isShared: Bool { session?.shared == true }

    var lastDrink: OwnDrink? { drinks.last }

    var startedAt: Date? { session.map(\.startDate) }

    var sessionName: String {
        session.map { name(of: $0) } ?? ""
    }

    /// The timezone the session's times are shown in.
    var timeZone: TimeZone { session?.localTimeZone ?? .current }

    /// The serving a tap would log this drink in (§2).
    func serving(for drink: DrinkKey) -> DrinkServing {
        ServingRules.serving(for: drink, in: session, uid: service.accountUid ?? "", profile: profile)
    }

    // MARK: - The wheel

    /// Turning never logs.
    func turn(to place: Int) {
        guard place != wheel.position else {
            return
        }
        wheel.turn(to: place)
        isWheelTurned = true
        publishGlance()
    }

    /// Turn by touch or by voice, which make no detents of their own.
    func turn(by steps: Int) {
        guard steps != 0 else {
            return
        }
        turn(to: wheel.position + steps)
        haptics.play(.detent)
    }

    // MARK: - Logging

    /// The Add button: one of the drink in the middle, now.
    func log() {
        guard phase == .firstDrink || phase == .live, question == nil, notice == nil,
              !isTooSoon(after: lastTap), !isTooSoon(after: lastScreenTap) else {
            return
        }
        lastTap = now()
        add(wheel.selected)
    }

    /// Whether this tap is the second of an accidental two.
    private func isTooSoon(after tap: Date?) -> Bool {
        guard let tap else {
            return false
        }
        return abs(now().timeIntervalSince(tap)) < timing.repeatGuard
    }

    /// Begin a session without a drink in it.
    func startEmpty() {
        guard phase == .firstDrink, service.accountUid != nil, !isTooSoon(after: lastScreenTap) else {
            return
        }
        begin(at: now())
        phase = .live
        send()
        haptics.play(.started)
    }

    @discardableResult
    private func add(_ drink: DrinkKey) -> Bool {
        guard let uid = service.accountUid, phase != .loading, phase != .signedOut else {
            return false
        }
        let current = controller.currentSession()
        guard current?.hasRoom(for: drink, uid: uid, profile: profile) ?? (profile.factor(for: drink) > 0) else {
            // A type that counts nothing is refused as well, and there the
            // limit isn't why.
            if profile.factor(for: drink) > 0 {
                notice = .full
            }
            haptics.play(.refused)
            return false
        }

        let time = now()
        let serving = ServingRules.serving(for: drink, in: current, uid: uid, profile: profile)
        if current == nil {
            begin(at: time)
        }
        guard controller.addDrink(
            drink,
            serving: serving,
            authorUid: uid,
            now: time.millis,
            entryId: makeId()
        ) != nil else {
            return false
        }
        phase = .live
        withdrawOffer()
        // The drink in the middle is now also the last one, which is where the
        // wheel starts.
        isWheelTurned = false
        send()
        haptics.play(current == nil ? .started : .logged)
        return true
    }

    private func begin(at time: Date) {
        controller.begin(
            adopting: nil,
            newId: makeId(),
            now: time.millis,
            schemaV2: true,
            visibility: profile.visibility
        )
        page = .add
        question = nil
    }

    // MARK: - Taking back

    /// Undo on the last drink, whichever device logged it.
    func takeBackLast() {
        guard let last = drinks.last else {
            return
        }
        remove(last)
    }

    /// Take back any of the user's drinks.
    func remove(_ drink: OwnDrink) {
        // What Undo does changes with the first tap, so the second of an
        // accidental two would undo the undo.
        guard !isTooSoon(after: lastUndoTap), !isTooSoon(after: lastScreenTap) else {
            return
        }
        lastUndoTap = now()
        question = nil
        guard drinks.contains(where: { $0.id == drink.id }),
              let entry = controller.removeDrink(id: drink.id, now: now().millis) else {
            return
        }
        // The wheel stays where it is: it must not move under a finger that is
        // about to log the right drink.
        isWheelTurned = true
        offerBack(drink, entry: entry)
        send()
        haptics.play(.takenBack)
    }

    /// Put back what was just removed.
    func putBack() {
        guard let undoOffer, let uid = service.accountUid, !isTooSoon(after: lastUndoTap) else {
            return
        }
        lastUndoTap = now()
        withdrawOffer()
        guard controller.restoreDrink(
            undoOffer.entry,
            authorUid: uid,
            now: now().millis,
            entryId: makeId()
        ) != nil else {
            return
        }
        send()
        haptics.play(.putBack)
    }

    private func offerBack(_ drink: OwnDrink, entry: SessionEntry) {
        undoOffer = UndoOffer(drink: drink, entry: entry, until: now().addingTimeInterval(timing.undo))
        undoTimer?.cancel()
        undoTimer = after(timing.undo) { $0.withdrawOffer() }
    }

    private func withdrawOffer() {
        undoTimer?.cancel()
        undoTimer = nil
        undoOffer = nil
    }

    // MARK: - Details

    /// Whether the session can be ended or discarded here. Those of a shared
    /// one are the phone's.
    var canFinish: Bool { phase == .live && !isShared }

    func ask(_ question: Question) {
        guard canAsk(question) else {
            return
        }
        lastScreenTap = now()
        self.question = question
    }

    private func canAsk(_ question: Question) -> Bool {
        switch question {
        case .ending: return canFinish && !drinks.isEmpty
        case .discarding: return canFinish && drinks.isEmpty
        case let .drink(drink): return phase == .live && drinks.contains { $0.id == drink.id }
        }
    }

    /// The phone can settle what is asked here: empty the session, share it,
    /// remove the drink.
    private func dropSettledQuestion() {
        guard let question, !canAsk(question) else {
            return
        }
        // A finger on its way to the answer must not land on Add.
        lastScreenTap = now()
        self.question = nil
    }

    func dismissQuestion() {
        lastScreenTap = now()
        question = nil
    }

    func end() {
        guard canFinish, !drinks.isEmpty, !isTooSoon(after: lastScreenTap),
              let end = controller.makeEndOp(now: now().millis),
              let ended = controller.currentSession() else {
            return
        }
        lastScreenTap = now()
        let summary = summary(of: ended, isElsewhere: false)
        let ops = controller.takePendingOps() + [end]
        // Before the service hears of it: it answers at once, and a session
        // still going here but not there reads as ended on the phone.
        controller.markFinished()
        finish(.ended(summary))
        service.submit(ops, session: ended)
        haptics.play(.ended)
    }

    /// Throw away a session with nothing in it, which can't be ended.
    func discard() {
        guard canFinish, drinks.isEmpty, !isTooSoon(after: lastScreenTap),
              let id = controller.currentSession()?.id else {
            return
        }
        lastScreenTap = now()
        controller.markFinished()
        finish(.firstDrink)
        service.discard(sessionId: id)
        haptics.play(.ended)
    }

    func dismissSummary() {
        guard case .ended = phase else {
            return
        }
        lastScreenTap = now()
        finish(.firstDrink)
        follow()
    }

    func dismissNotice() {
        lastScreenTap = now()
        notice = nil
        service.refusalsSeen()
        refusalsTold = service.refusedCount
    }

    private func finish(_ phase: Phase) {
        self.phase = phase
        page = .add
        if question != nil {
            // A finger on its way to the answer must not land on Add.
            lastScreenTap = now()
            question = nil
        }
        isSummarySeen = false
        isWheelTurned = false
        withdrawOffer()
        mirror()
    }

    /// Details is there once there is a session.
    func showDetails() {
        if phase == .live {
            page = .details
        }
    }

    // MARK: - The wrist

    /// The screen went dark or the app to the back.
    func wristDown() {
        guard wristDownSince == nil else {
            return
        }
        wristDownSince = now()
        if case .ended = phase {
            isSummarySeen = true
        }
        // While the app stays in front, the dimmed screen should show it too.
        wristTimer = after(timing.forgetTurn) { $0.forget() }
    }

    func wristUp() {
        wristTimer?.cancel()
        wristTimer = nil
        forgetIfDue()
        wristDownSince = nil
        if let undoOffer, undoOffer.until <= now() {
            withdrawOffer()
        }
        service.refresh()
    }

    private func forgetIfDue() {
        guard let wristDownSince else {
            return
        }
        let down = now().timeIntervalSince(wristDownSince)
        if down >= timing.forgetTurn {
            forget()
        }
        if down >= timing.forgetSummary, isSummarySeen, case .ended = phase {
            finish(.firstDrink)
        }
    }

    /// Back to the screen every wrist raise should open on: Add, with the wheel
    /// at its start.
    private func forget() {
        isWheelTurned = false
        page = .add
        question = nil
        mirror()
    }

    // MARK: - Links

    /// `kiroku-watch://add` and `kiroku-watch://session` (§9). Neither logs.
    /// With a session both are the live screen, without one the first drink.
    func open(_ url: URL) {
        guard url.scheme == WatchModel.urlScheme, ["add", "session"].contains(url.host ?? "") else {
            return
        }
        dismissSummary()
        question = nil
        page = .add
    }

    static let urlScheme = "kiroku-watch"

    // MARK: - Following the phone and the server

    private func readProfile() {
        profile = profiles.profile
        mirror()
    }

    /// Bring the screens in line with what the service knows now (§7).
    private func follow() {
        defer {
            followWaiting()
            followRefusals()
        }
        if let uid, let next = service.accountUid, next != uid {
            // Nobody gets to see the night of another account.
            controller = LiveSessionController()
            finish(.loading)
        }
        uid = service.accountUid ?? uid

        guard service.link != .signedOut else {
            // Not `markFinished`: signing in again brings the session back.
            controller = LiveSessionController()
            if phase != .signedOut {
                finish(.signedOut)
            }
            return
        }

        if let theirs = service.session, !controller.hasFinished(theirs.id) {
            if controller.currentSession()?.id == theirs.id {
                controller.absorb(theirs)
            } else {
                controller.adopt(theirs)
                finish(.live)
            }
            // Kept in any case: a session known only from the phone has to be
            // there after a restart too.
            if let merged = controller.currentSession() {
                service.submit([], session: merged)
            }
            phase = .live
            mirror()
            return
        }

        if let mine = controller.currentSession() {
            // The phone had it and no longer has: ended or discarded there. Not
            // `markFinished`, because the phone may turn out to have it still.
            controller = LiveSessionController()
            let isWorthShowing = !drinks.isEmpty && !isLongAgo(drinks.last?.date)
            finish(isWorthShowing ? .ended(summary(of: mine, isElsewhere: true)) : .firstDrink)
            return
        }
        if case .ended = phase {
            return
        }
        let next: Phase = service.link == .connecting ? .loading : .firstDrink
        if phase != next {
            phase = next
        }
        mirror()
    }

    /// Yesterday's night, noticed only now, isn't news. It would stand between
    /// the user and tonight's first drink.
    private func isLongAgo(_ date: Date?) -> Bool {
        guard let date else {
            return true
        }
        return now().timeIntervalSince(date) > 3 * 3600
    }

    private func followWaiting() {
        guard case let .waiting(count) = service.link else {
            waitingTimer?.cancel()
            waitingTimer = nil
            showWaiting(0)
            return
        }
        if waitingCount > 0 || timing.waitingGrace <= 0 {
            showWaiting(count)
        } else if waitingTimer == nil {
            waitingTimer = after(timing.waitingGrace) { model in
                model.waitingTimer = nil
                if case let .waiting(count) = model.service.link {
                    model.showWaiting(count)
                }
            }
        }
    }

    private func showWaiting(_ count: Int) {
        waitingCount = count
        isWaitingForPhone = count > 0 && service.needsPhone
    }

    private func followRefusals() {
        let count = service.refusedCount
        if count < refusalsTold {
            refusalsTold = count
        }
        guard count > refusalsTold, notice != .refused(count: count - refusalsTold) else {
            return
        }
        notice = .refused(count: count - refusalsTold)
        haptics.play(.refused)
        if case .ended = phase {
            // Its figures counted the drink. The notice sends the user to the
            // phone, which has the right ones.
            finish(.firstDrink)
            follow()
        }
    }

    // MARK: - Keeping in step

    /// Hand what changed to the service, which has it on disk when this returns.
    private func send() {
        mirror()
        if let current = controller.currentSession() {
            service.submit(controller.takePendingOps(), session: current)
        }
    }

    /// Repeat the controller's session in the properties the screens watch.
    private func mirror() {
        let uid = service.accountUid ?? ""
        session = controller.currentSession()
        drinks = session?.ownDrinks(uid: uid) ?? []
        units = session?.units(uid: uid, profile: profile) ?? 0
        let keys = profile.wheelKeys(sessionStart: startedAt ?? now(), timeZone: timeZone)
        if !keys.contains(wheel.selected) {
            // The drink turned to counts nothing any more. Its neighbour isn't
            // what the user meant.
            isWheelTurned = false
        }
        wheel.replaceKeys(keys)
        if !isWheelTurned {
            wheel.select(ServingRules.startingKey(session: session, uid: uid, wheel: wheel.keys))
        }
        dropSettledQuestion()
        publishGlance()
    }

    /// Tell the watch face and the widgets. An unchanged state is dropped there.
    private func publishGlance() {
        // Not known yet. Until it is, the face goes on showing the last launch's
        // state: each change of it uses up some of the updates a day allows.
        guard phase != .loading else {
            return
        }
        guard phase != .signedOut else {
            GlanceCenter.publish(.launcher)
            return
        }
        let words = strings
        let live = session.map {
            GlanceState.Live(
                startedAt: $0.startDate,
                unitsFigure: UnitsText.figure(units),
                unitsWord: words.units(units),
                scaleStep: step.rawValue,
                scaleColor: step.hex(in: profile.palette)
            )
        }
        GlanceCenter.publish(GlanceState(
            canLog: true,
            live: live,
            next: GlanceState.Drink(key: wheel.selected, name: words.name(of: wheel.selected))
        ))
    }

    private func name(of session: DrinkingSession) -> String {
        SessionName.shown(
            for: session,
            language: WatchLanguage(phoneLocale: profile.locale),
            dayStartHour: profile.dayStartHour
        )
    }

    private func summary(of session: DrinkingSession, isElsewhere: Bool) -> NightSummary {
        let uid = service.accountUid ?? ""
        let drinks = session.ownDrinks(uid: uid)
        // When it was ended elsewhere, this is only about right if it was
        // noticed at once. With the last drink a while ago it says nothing.
        let isTimeKnown = !isElsewhere || now().timeIntervalSince(drinks.last?.date ?? .distantPast) < 3600
        return NightSummary(
            title: isElsewhere ? nil : name(of: session),
            units: session.units(uid: uid, profile: profile),
            drinkCount: drinks.reduce(0) { $0 + $1.count },
            duration: isTimeKnown ? now().timeIntervalSince(session.startDate) : nil,
            bar: NightBar(drinks: drinks, profile: profile)
        )
    }

    private func after(
        _ seconds: TimeInterval,
        _ action: @escaping @MainActor (WatchModel) -> Void
    ) -> Task<Void, Never> {
        Task { [weak self] in
            try? await Task.sleep(for: .seconds(seconds))
            guard !Task.isCancelled, let self else {
                return
            }
            action(self)
        }
    }
}

/// The night in one look, when it is over.
struct NightSummary: Equatable, Sendable {
    /// `nil` when it was ended on another device, which the screen then says
    /// instead.
    let title: String?
    let units: Double
    let drinkCount: Int
    let duration: TimeInterval?
    let bar: NightBar
}

// MARK: - From outside the screens

extension WatchModel: DrinkLogging {
    func logDrinkFromOutside(_ key: DrinkKey?) -> DrinkLogOutcome {
        forgetIfDue()
        let isNew = controller.currentSession() == nil
        let drink = key ?? wheel.selected
        guard add(drink) else {
            return .openApp
        }
        return .logged(
            key: drink,
            drinkCount: drinks.reduce(0) { $0 + $1.count },
            units: units,
            startedSession: isNew
        )
    }

    func drainQueue(upTo seconds: Double) async {
        await service.flush(upTo: seconds)
    }
}

extension Date {
    /// Epoch milliseconds, the unit of every time in a session.
    var millis: Int { Int((timeIntervalSince1970 * 1000).rounded()) }
}

extension DrinkingSession {
    var startDate: Date { Date(timeIntervalSince1970: Double(startTime) / 1000) }
}
