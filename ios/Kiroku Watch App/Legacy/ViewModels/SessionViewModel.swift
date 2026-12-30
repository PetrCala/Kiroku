//
//  SessionViewModel.swift
//  Kiroku Watch App
//
//  Created by PetrCala on 07.07.2024.
//
//  Phase 4 (docs/apple-watch-mvp.md): the SwiftUI views are backed by a real
//  DrinkingSession, not the old in-memory counter. This view model is a thin
//  @MainActor wrapper around the pure `LiveSessionController` (state) plus the
//  phone-bridged credential (`SessionConnectivity` / `CredentialStore`) and the
//  `KirokuAPI` client (network). It:
//    - reflects the phone's ongoing session so opening the watch mid-session
//      shows it (driven by the view's `.onReceive`, see InitialView),
//    - wires start / +1 / -1 / save / discard,
//    - exposes loading / disconnected / error state for the UI.
//
//  Phase 5 added debounced live-update posting for a LEGACY session: +/- stay
//  instant locally and, via the pure `LiveUpdateCoalescer`, coalesce into a
//  single `/v1/sessions/update` PUT once tapping pauses (~500ms), single-flight
//  so writes never race.
//
//  Sessions v2 W2 replaces that for a `schema_version: 2` session. Each +/- is
//  one op naming only the entry it changes, sent through `SessionOpOutbox`
//  (in order, retried, persisted). That is what closes the watch/phone
//  overwrite race: the whole-session PUT is last-writer-wins on the entire
//  session, so a watch write and a phone write during the same night threw away
//  each other's drinks. Ops touch disjoint keys, so neither device can lose one.
//  The debounce is gone with it: there is nothing to coalesce, because every tap
//  is a different entry.
//

import Combine
import Foundation
import WatchKit

@MainActor
final class SessionViewModel: ObservableObject {
    /// Units to display (adopted phone drinks plus watch-added units).
    @Published private(set) var unitCount = 0

    /// Whether a live session is in progress (session UI vs. start screen).
    @Published private(set) var isActive = false

    /// The session's name, when it has one. A schema 2 session started on the
    /// phone carries the localized default (RFC §9); one started here does not,
    /// and the header then shows only the timer rather than inventing a name
    /// the watch has no translations for.
    @Published private(set) var sessionName: String?

    /// When the live session started, for the natively rendered elapsed timer.
    @Published private(set) var sessionStartedAt: Date?

    /// A blocking write (save/discard) is in flight; drives the loading spinner.
    @Published private(set) var isBusy = false

    /// No usable phone credential; drives the "Open Kiroku on your phone" state.
    @Published private(set) var needsReconnect = true

    /// WCSession has not finished activating yet; drives the initial loading
    /// state (resolves to the start screen or an adopted session once ready).
    @Published private(set) var isConnecting = true

    /// Inline error for the last failed write; nil after a success.
    @Published var lastError: String?

    /// How many ops are still waiting to reach the server. Drives the "not
    /// synced yet" hint, so a user who logged drinks offline can see that the
    /// watch is still holding them.
    @Published private(set) var pendingOpCount = 0

    private let connectivity: SessionConnectivity
    /// Also makes the next one when the account changes, so that what is ended
    /// after that is remembered too.
    private let makeController: () -> LiveSessionController
    private var controller: LiveSessionController
    private let coalescer: LiveUpdateCoalescer
    private let outbox: SessionOpOutbox
    private let opStore: SessionOpStoring
    private let haptics: WatchHaptics
    private let makeWriter: (KirokuEnvironment, @escaping @Sendable () -> String?) -> SessionWriting
    private let missingSessionGrace: TimeInterval
    private let isInUse: CurrentValueSubject<Bool, Never>

    /// The account the queue and the session on screen belong to. Use
    /// ``knownAccount()`` to log for it.
    private var accountUid: String?
    /// Goes up when the queue and the session are dropped, so an answer to
    /// something from before changes nothing.
    private var accountEpoch = 0
    private var subscriptions: Set<AnyCancellable> = []

    /// The armed debounce timer for the pending live update, if any.
    private var debounceTask: Task<Void, Never>?
    /// The in-flight live-update PUT, if any. Save/discard awaits it so a
    /// finalizing write is ordered after any update already on the wire.
    private var flushTask: Task<Void, Never>?
    /// The armed op retry timer, if any.
    private var opRetryTask: Task<Void, Never>?
    /// The op currently on the wire, if any.
    private var opSendTask: Task<Void, Never>?
    /// The session the server said it doesn't have, and since when.
    private var missingSession: (id: String, since: Date)?

    init(
        connectivity: SessionConnectivity = .shared,
        makeController: @escaping () -> LiveSessionController = { LiveSessionController() },
        coalescer: LiveUpdateCoalescer = LiveUpdateCoalescer(),
        outbox: SessionOpOutbox = SessionOpOutbox(),
        opStore: SessionOpStoring = SessionOpStore(),
        haptics: WatchHaptics = SystemWatchHaptics(),
        missingSessionGrace: TimeInterval = 60,
        isInUse: CurrentValueSubject<Bool, Never> = .init(true),
        makeWriter: @escaping (KirokuEnvironment, @escaping @Sendable () -> String?) -> SessionWriting = {
            KirokuAPI(environment: $0, tokenProvider: $1)
        }
    ) {
        self.connectivity = connectivity
        self.makeController = makeController
        controller = makeController()
        self.coalescer = coalescer
        self.outbox = outbox
        self.opStore = opStore
        self.haptics = haptics
        self.missingSessionGrace = missingSessionGrace
        self.isInUse = isInUse
        self.makeWriter = makeWriter

        // Seed from whatever the phone has already delivered so a cold start with
        // a live session on the phone shows it right away.
        controller.reflectOngoing(connectivity.ongoingSession)
        needsReconnect = connectivity.needsPhoneReconnect
        isConnecting = !connectivity.isActivated
        // Ops queued before the app was killed are still owed to the server;
        // pick them up and keep draining. The queue is kept per account.
        accountUid = connectivity.accountUid ?? opStore.owner()
        opStore.adoptUnowned(for: accountUid, with: CredentialStore.loadPhone())
        let owner = opStore.owner()
        if owner == nil || owner == accountUid {
            outbox.restore(opStore.load())
        } else {
            opStore.save([])
        }
        syncPublished()
        follow(connectivity)
        driveOutbox(outbox.resume())
    }

    /// Follow what doesn't come in through the views: the account, and the
    /// moments when the queue is worth another try.
    private func follow(_ connectivity: SessionConnectivity) {
        // All of these are published on the main queue.
        connectivity.$accountUid.dropFirst().sink { [weak self] uid in
            MainActor.assumeIsolated { self?.accountChanged(to: uid) }
        }
        .store(in: &subscriptions)
        // Only a new one: the watch's own credential is published again after
        // each refusal it survives, and that has to wait for the retry timer.
        connectivity.$credential.removeDuplicates().dropFirst().receive(on: DispatchQueue.main).sink { [weak self] _ in
            MainActor.assumeIsolated { self?.resumeOutbox() }
        }
        .store(in: &subscriptions)
        isInUse.removeDuplicates().dropFirst().sink { [weak self] isInUse in
            MainActor.assumeIsolated {
                guard let self else { return }
                if isInUse {
                    // A new one, which knows what was finished in between.
                    self.controller = self.makeController()
                    self.controller.reflectOngoing(self.connectivity.ongoingSession)
                    self.syncPublished()
                } else {
                    self.letGo()
                }
            }
        }
        .store(in: &subscriptions)
        NotificationCenter.default.publisher(for: WKApplication.didBecomeActiveNotification).sink { [weak self] _ in
            MainActor.assumeIsolated { self?.resumeOutbox() }
        }
        .store(in: &subscriptions)
    }

    /// The phone signed in as `uid`, or signed out.
    private func accountChanged(to uid: String?) {
        if uid == nil || (accountUid != nil && accountUid != uid) {
            letGo()
            persistOutbox()
        }
        accountUid = uid
    }

    /// Drop the queue and the session held here, and whatever answer is still on
    /// its way. The stored queue stays as it is.
    ///
    /// Also when the rebuilt screens go on: they take the stored queue over, and
    /// a view can hold on to this one for a while longer. Sent from here as well,
    /// a drink they moved to another session would count twice.
    private func letGo() {
        accountEpoch += 1
        cancelLivePersist()
        opRetryTask?.cancel()
        opRetryTask = nil
        opSendTask = nil
        outbox.restore([])
        pendingOpCount = 0
        controller = makeController()
        isBusy = false
        lastError = nil
        syncPublished()
    }

    // MARK: - Connectivity glue (driven by the view's `.onReceive`)

    /// Adopt a newly delivered phone ongoing session when idle.
    func reflect(_ session: DrinkingSession?) {
        if controller.reflectOngoing(session) {
            syncPublished()
        }
    }

    /// Recompute credential-derived state after a credential or activation change.
    func refreshConnectivity() {
        needsReconnect = connectivity.needsPhoneReconnect
        isConnecting = !connectivity.isActivated
    }

    // MARK: - Actions

    func startSession() {
        // Ops are queued, so a Sessions v2 session needs an account and no more.
        // A legacy one is written there and then, which takes a credential.
        let ongoing = connectivity.ongoingSession.flatMap { $0.ongoing ? $0 : nil }
        let usesOps = ongoing?.isSchemaV2 ?? connectivity.sessionsV2Schema
        guard usesOps ? knownAccount() != nil : currentWriter() != nil else {
            haptics.play(.failure)
            return
        }
        // Drop any stale debounced update left over from a previous session so it
        // can't land against the id we are about to begin.
        cancelLivePersist()
        let session = controller.begin(
            adopting: connectivity.ongoingSession,
            newId: PushID.generate(),
            schemaV2: connectivity.sessionsV2Schema
        )
        syncPublished()
        haptics.play(.start)
        lastError = nil
        // A Sessions v2 session starts with a `start` op, which the outbox
        // delivers and retries; there is nothing to surface inline, because a
        // failure is not the user's to fix. A legacy session keeps the
        // optimistic whole-session POST: it is live locally now, a hard failure
        // surfaces inline but keeps the session, and the save re-posts it.
        // One adopted from the phone is on the server already.
        if drainControllerOps() || session.isSchemaV2 {
            return
        }
        guard let writer = currentWriter() else { return }
        perform(with: writer) { try await $0.start(session) }
    }

    func addUnit() {
        // A Sessions v2 entry is attributed to the signed-in user, whether or
        // not there is a credential to send it with right now.
        guard controller.addUnit(authorUid: knownAccount()) else { return }
        haptics.play(.click)
        syncPublished()
        persistChange()
    }

    func subtractUnit() {
        guard controller.subtractUnit() else { return }
        haptics.play(.click)
        syncPublished()
        persistChange()
    }

    func saveSession() {
        guard let session = controller.currentSession() else { return }
        guard session.isSchemaV2 || currentWriter() != nil else {
            haptics.play(.failure)
            return
        }
        cancelLivePersist()
        loadQueueIfUnread()

        // A Sessions v2 session ends with one `end` op. The drinks are already
        // queued or delivered as their own ops, so ending is instant and
        // offline-safe: the session closes locally and the outbox owes the
        // server the close. Nothing here can fail in a way the user must fix,
        // which is why there is no spinner and no inline error.
        if let endOp = controller.makeEndOp() {
            let command = outbox.enqueue(endOp)
            _ = controller.takePendingOps()
            controller.markFinished()
            syncPublished()
            haptics.play(.success)
            lastError = nil
            persistOutbox()
            driveOutbox(command)
            return
        }

        // Legacy: the whole session is the write, so it blocks and reports.
        // The in-flight debounced update (if any) is awaited in `runBlocking`
        // so this save is ordered last (last-writer-wins).
        guard let finalized = controller.makeFinalized(), let writer = currentWriter() else {
            return
        }
        runBlocking(
            with: writer,
            work: { try await $0.save(finalized) },
            onSuccess: { self.controller.markFinished() }
        )
    }

    func discardSession() {
        guard let session = controller.currentSession() else { return }
        guard let writer = currentWriter() else {
            haptics.play(.failure)
            return
        }
        cancelLivePersist()
        loadQueueIfUnread()
        // Nothing goes out until the server has answered: a `start` that lands
        // after the delete would make the session anew. The session's own ops
        // stay in the queue, in their place, until it's gone. If it can't be
        // deleted it goes on, and so do they.
        outbox.hold()
        runBlocking(
            with: writer,
            work: {
                await self.opSendTask?.value
                try await $0.discard(sessionId: session.id)
            },
            onSuccess: {
                self.outbox.dropOps(forSessionId: session.id)
                self.persistOutbox()
                self.controller.markFinished()
            },
            finally: { self.driveOutbox(self.outbox.release()) }
        )
    }

    /// Resume delivering queued ops. Called when the watch app becomes active
    /// and when a new credential arrives, because an op left over from a
    /// previous run (or from an offline stretch) is a drink the server does not
    /// have yet.
    func resumeOutbox() {
        loadQueueIfUnread()
        driveOutbox(outbox.resume())
    }

    // MARK: - Op outbox (Sessions v2 W2)

    /// Persist a local change: ops for a Sessions v2 session, the debounced
    /// whole-session update for a legacy one.
    private func persistChange() {
        if drainControllerOps() {
            return
        }
        scheduleLivePersist()
    }

    /// Move whatever ops the controller recorded into the outbox and start
    /// delivering. Returns whether there were any, which is also the answer to
    /// "is this session on the op path?" for the caller.
    @discardableResult
    private func drainControllerOps() -> Bool {
        let ops = controller.takePendingOps()
        guard !ops.isEmpty else {
            return false
        }
        loadQueueIfUnread()
        var command = SessionOpOutbox.Command.none
        for op in ops {
            let next = outbox.enqueue(op)
            // Only one of the enqueues can start a send (the outbox is
            // single-flight); keep whichever command is not `.none`.
            if next != .none {
                command = next
            }
        }
        persistOutbox()
        driveOutbox(command)
        return true
    }

    /// The stored queue mirrors the one here. If only that one has ops, it
    /// couldn't be read at launch: they go first, before the next save.
    private func loadQueueIfUnread() {
        // Not while something is on its way, because these go first.
        if opSendTask == nil, !isBusy,
           opStore.adoptUnowned(for: knownAccount(), with: CredentialStore.loadPhone()) {
            let stored = opStore.load()
            let others = outbox.snapshot().filter { op in !stored.contains { $0.opId == op.opId } }
            outbox.restore(stored + others)
            return
        }
        guard outbox.pendingCount == 0 else { return }
        let ops = opStore.load()
        let owner = opStore.owner()
        guard !ops.isEmpty, owner == nil || owner == knownAccount() else { return }
        outbox.restore(ops)
    }

    /// Act on an outbox command, and keep `pendingOpCount` in step.
    private func driveOutbox(_ command: SessionOpOutbox.Command) {
        pendingOpCount = outbox.pendingCount
        switch command {
        case .none:
            break
        case let .send(op):
            sendOp(op)
        case let .scheduleRetry(generation, delayMillis):
            armOpRetry(generation: generation, delayMillis: delayMillis)
        }
    }

    /// Send one op and report its outcome back to the outbox.
    ///
    /// Without a usable credential the op stays queued and waits for the next
    /// one, which ``resumeOutbox()`` hears about: the drink is real, and trying
    /// again before then can't work.
    ///
    /// These screens send a `start` again whatever happens. The rebuilt ones may
    /// take the queue over in between, and have to know whether the server may
    /// have it already.
    private func sendOp(_ op: SessionOp) {
        guard isInUse.value else {
            letGo()
            return
        }
        guard let writer = currentWriter() else {
            outbox.sendPostponed()
            return
        }
        let isStart = op.type == SessionOp.OpType.start.rawValue
        let earlierTries = isStart ? opStore.startTries()[op.opId] : nil
        if isStart {
            // Saved first: the app may end before there is an answer.
            opStore.noteStart(op.opId, tries: StartTries(after: earlierTries, at: DrinkingSession.nowMillis()))
        }
        let epoch = accountEpoch
        opSendTask = Task { [weak self] in
            var outcome = SessionOpOutbox.Outcome.success
            var failure: KirokuAPIError?
            do {
                try await writer.api.apply(op)
            } catch {
                failure = error as? KirokuAPIError
                outcome = failure?.isDeterministicRefusal == true ? .refused : .transient
            }
            // Not held during the request: when these screens or the account are
            // gone, so is the queue this op was in, and it must not be saved over
            // the one there is now.
            guard let self, epoch == self.accountEpoch else { return }
            if isStart, failure?.mayHaveArrived != true {
                // Answered or never sent, so nothing is left open by this try.
                self.opStore.noteStart(op.opId, tries: earlierTries)
            }
            if let failure {
                self.handleBackgroundSyncError(failure, token: writer.token)
            }
            if self.isWaitingForSession(of: op, after: failure) {
                outcome = .transient
            }
            self.opSendTask = nil
            let command = self.outbox.sendCompleted(outcome)
            self.persistOutbox()
            self.driveOutbox(command)
        }
    }

    /// Whether `op` was refused only because the server doesn't have its session
    /// yet. The phone's `start` may still be on its way, so the op gets the
    /// usual retries for a while before the refusal counts.
    private func isWaitingForSession(of op: SessionOp, after failure: KirokuAPIError?) -> Bool {
        guard let failure else {
            missingSession = nil
            return false
        }
        guard failure.isMissingSession else {
            return false
        }
        let since = missingSession.flatMap { $0.id == op.sessionId ? $0.since : nil } ?? Date()
        missingSession = (op.sessionId, since)
        return Date().timeIntervalSince(since) < missingSessionGrace
    }

    /// Arm the retry timer the outbox asked for. A stale fire is a no-op inside
    /// the outbox (generation), same as the debounce timer.
    private func armOpRetry(generation: Int, delayMillis: Int) {
        opRetryTask?.cancel()
        opRetryTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: UInt64(delayMillis) * 1_000_000)
            guard let self, !Task.isCancelled else { return }
            self.opRetryTask = nil
            self.driveOutbox(self.outbox.retryTimerFired(generation: generation))
        }
    }

    /// Write the queue to disk. Called after every change, because the drinks
    /// in it exist nowhere else.
    private func persistOutbox() {
        opStore.save(outbox.snapshot(), owner: accountUid)
        pendingOpCount = outbox.pendingCount
    }

    // MARK: - Live-update coalescing (Phase 5, legacy sessions)

    /// Feed a +/- edit to the coalescer and act on its command. LEGACY ONLY: a
    /// Sessions v2 session sends ops instead (see ``persistChange()``). The
    /// whole session is read at flush time, so the newest drinks are always
    /// sent.
    private func scheduleLivePersist() {
        apply(coalescer.schedule())
    }

    /// Stop the debounce timer and drop the coalescer's pending state so no new
    /// debounced update starts. Any already in-flight flush is left running and
    /// awaited by the finalizing save/discard for correct ordering.
    private func cancelLivePersist() {
        coalescer.cancel()
        debounceTask?.cancel()
        debounceTask = nil
    }

    private func apply(_ command: LiveUpdateCoalescer.Command) {
        switch command {
        case .none:
            break
        case let .scheduleTimer(generation, delayMillis):
            armDebounce(generation: generation, delayMillis: delayMillis)
        case .flush:
            flushLiveUpdate()
        }
    }

    /// Arm (or re-arm) the quiet-window timer. The view model is `@MainActor`, so
    /// the unstructured `Task` inherits the main actor and touches state safely
    /// after the sleep. A stale fire is a no-op inside the coalescer (generation).
    private func armDebounce(generation: Int, delayMillis: Int) {
        debounceTask?.cancel()
        debounceTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: UInt64(delayMillis) * 1_000_000)
            guard let self, !Task.isCancelled else { return }
            self.debounceTask = nil
            self.apply(self.coalescer.timerFired(generation: generation))
        }
    }

    /// Send one whole-session update PUT for the current live session, quietly.
    /// Reads the latest session at call time. Auth failures route to reconnect
    /// (same as Phase 4); every other failure is swallowed so a transient network
    /// blip never disturbs an active session (the authoritative save re-sends).
    private func flushLiveUpdate() {
        guard let session = controller.currentSession(), session.ongoing else {
            // Nothing live to persist (finished between arm and flush); settle.
            apply(coalescer.flushCompleted(success: true))
            return
        }
        guard let writer = currentWriter() else {
            // No usable credential: `currentWriter` already routed to reconnect.
            apply(coalescer.flushCompleted(success: false))
            return
        }
        flushTask = Task { [weak self] in
            guard let self else { return }
            var success = false
            do {
                try await writer.api.update(session)
                success = true
            } catch let error as KirokuAPIError {
                self.handleBackgroundSyncError(error, token: writer.token)
            } catch {
                // Quiet: a background sync blip must not disturb the session UI.
            }
            self.flushTask = nil
            self.apply(self.coalescer.flushCompleted(success: success))
        }
    }

    /// Route a live-update (background sync) error: auth failures recover via the
    /// phone (same as Phase 4), everything else stays silent. No haptics or inline
    /// error, since the user did not initiate this write.
    private func handleBackgroundSyncError(_ error: KirokuAPIError, token: String) {
        switch error {
        case .missingToken, .tokenExpired, .tokenRevoked:
            credentialFailed(error, token: token)
        case .server, .network, .invalidResponse:
            break
        }
    }

    /// A request signed with `token` was refused for it, or not sent for want of
    /// one. Only the server's word drops a credential.
    private func credentialFailed(_ error: KirokuAPIError, token: String) {
        if error != .missingToken {
            connectivity.markCredentialRejected(token: token)
        }
        noteCredential()
    }

    /// Whether the phone is needed, by what is in the Keychain right now. The
    /// token that failed may have been replaced since.
    private func noteCredential() {
        needsReconnect = CredentialStore.load()?.isStale ?? true
    }

    // MARK: - Internals

    private func syncPublished() {
        unitCount = controller.unitCount
        isActive = controller.isActive
        let session = controller.currentSession()
        sessionName = session?.name
        sessionStartedAt = session.map {
            Date(timeIntervalSince1970: Double($0.startTime) / 1000)
        }
    }

    /// The account to log for. When it couldn't be read at launch, it's the one
    /// whose credential there is by now.
    private func knownAccount() -> String? {
        if accountUid == nil {
            accountUid = CredentialStore.load()?.uid
        }
        return accountUid
    }

    /// The API, signing with one token, and that token: a refusal is about this
    /// one, whatever the phone has sent since.
    private struct SignedWriter {
        let api: SessionWriting
        let token: String
    }

    /// A writer for the current credential, or nil when the token is stale,
    /// absent or not this account's. The reconnect state then appears
    /// immediately; the phone's next push ends it.
    private func currentWriter() -> SignedWriter? {
        guard let account = knownAccount(), let credential = CredentialStore.load(),
              credential.uid == account, !credential.isStale else {
            noteCredential()
            return nil
        }
        let token = credential.idToken
        return SignedWriter(api: makeWriter(credential.environment) { token }, token: token)
    }

    /// Run a non-blocking write (start): map errors, no spinner. Tracked in
    /// `flushTask` so a quick save/discard right after start awaits it and stays
    /// ordered last (the start POST and a finalizing PUT share the session id).
    private func perform(
        with writer: SignedWriter,
        _ operation: @escaping (SessionWriting) async throws -> Void
    ) {
        let epoch = accountEpoch
        flushTask = Task { [weak self] in
            guard let self else { return }
            do {
                try await operation(writer.api)
                self.lastError = nil
            } catch where epoch != self.accountEpoch {
                // Another account's session, which is off the screen.
            } catch let error as KirokuAPIError {
                self.handle(error, token: writer.token)
            } catch {
                self.reportGenericFailure()
            }
            self.flushTask = nil
        }
    }

    /// Run a blocking write (save/discard): show the spinner, finish on success,
    /// keep the session and surface an error on failure so it can be retried. Any
    /// live-update PUT already on the wire is awaited first so this finalizing
    /// write is the last one the server sees (last-writer-wins). `finally` runs
    /// after either. If the session was let go of in the meantime, all that's left
    /// to do is to remember that it's over.
    private func runBlocking(
        with writer: SignedWriter,
        work: @escaping (SessionWriting) async throws -> Void,
        onSuccess: @escaping () -> Void,
        finally: @escaping () -> Void = {}
    ) {
        lastError = nil
        isBusy = true
        let epoch = accountEpoch
        let controller = controller
        Task {
            await self.flushTask?.value
            let result: Result<Void, Error>
            do {
                result = .success(try await work(writer.api))
            } catch {
                result = .failure(error)
            }
            guard epoch == self.accountEpoch else {
                if case .success = result {
                    controller.markFinished()
                }
                return
            }
            switch result {
            case .success:
                onSuccess()
                self.syncPublished()
                self.haptics.play(.success)
            case let .failure(error as KirokuAPIError):
                self.handle(error, token: writer.token)
            case .failure:
                self.reportGenericFailure()
            }
            self.isBusy = false
            finally()
        }
    }

    /// Route a typed API error: auth failures go to the reconnect state, anything
    /// else is an inline, retryable error.
    private func handle(_ error: KirokuAPIError, token: String) {
        switch error {
        case .missingToken, .tokenExpired, .tokenRevoked:
            // The server disagreed with our local expiry check, or the token was
            // revoked. Either way it's unusable; recover via the phone.
            credentialFailed(error, token: token)
            haptics.play(.failure)
        case .server, .network, .invalidResponse:
            reportGenericFailure()
        }
    }

    private func reportGenericFailure() {
        lastError = Translate.getText(for: "errorMessage")
        haptics.play(.failure)
    }
}

// MARK: - Seams

/// The subset of `KirokuAPI` the view model drives, as a protocol so tests can
/// substitute a spy. `KirokuAPI` satisfies it as-is.
protocol SessionWriting {
    @discardableResult func start(_ session: DrinkingSession) async throws -> KirokuAPIResponse
    @discardableResult func update(_ session: DrinkingSession) async throws -> KirokuAPIResponse
    @discardableResult func save(_ session: DrinkingSession) async throws -> KirokuAPIResponse
    @discardableResult func discard(sessionId: String) async throws -> KirokuAPIResponse
    @discardableResult func apply(_ op: SessionOp) async throws -> KirokuAPIResponse
}

extension KirokuAPI: SessionWriting {}

/// The haptic feedback the view model fires, behind a protocol so tests run
/// without touching real hardware.
enum WatchHapticType {
    case start
    case click
    case success
    case failure
}

protocol WatchHaptics {
    func play(_ type: WatchHapticType)
}

/// Plays haptics through the real watch Taptic engine.
struct SystemWatchHaptics: WatchHaptics {
    func play(_ type: WatchHapticType) {
        let device = WKInterfaceDevice.current()
        switch type {
        case .start:
            device.play(.start)
        case .click:
            device.play(.click)
        case .success:
            device.play(.success)
        case .failure:
            device.play(.failure)
        }
    }
}
