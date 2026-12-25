//
//  GlancePublisher.swift
//  Kiroku Watch App
//
//  Carries what the app's model publishes to the widgets: writes it where they
//  can read it, then has the system draw them again if they would look
//  different. The system counts redraws against a daily allowance, except those
//  an app asks for while it is on screen.
//

import Foundation
import WatchKit
import WidgetKit

@MainActor
final class GlancePublisher {
    static let shared = GlancePublisher(
        read: { GlanceStore.shared.read() },
        save: { GlanceStore.shared.save($0.state, at: $0.writtenAt) },
        redraw: redrawWidgets
    )

    /// How old a record may get before an unchanged state is written again. The
    /// widgets drop a session's numbers six hours after the last write, and the
    /// model doesn't publish a state that hasn't changed.
    static let freshFor: TimeInterval = 10 * 60

    private let read: () -> GlanceStore.Reading
    private let save: (GlanceRecord) -> Bool
    private let redraw: @MainActor () -> Void
    private let now: () -> Date
    private let isActive: @MainActor () -> Bool
    private let settle: Duration

    /// What the widgets can read right now. Only this process writes it, so one
    /// look into the store is enough.
    private lazy var held = read()
    private var latest: GlanceState?
    private var waiting: Task<Void, Never>?
    private var observers: [NSObjectProtocol] = []

    init(
        read: @escaping () -> GlanceStore.Reading,
        save: @escaping (GlanceRecord) -> Bool,
        redraw: @escaping @MainActor () -> Void,
        now: @escaping () -> Date = Date.init,
        isActive: @escaping @MainActor () -> Bool = { WKApplication.shared().applicationState == .active },
        settle: Duration = .seconds(1)
    ) {
        self.read = read
        self.save = save
        self.redraw = redraw
        self.now = now
        self.isActive = isActive
        self.settle = settle
    }

    /// Hooked up once, in `KirokuApp.init`.
    static func start() {
        shared.start()
    }

    func start() {
        GlanceCenter.onChange = { [weak self] in self?.receive($0) }
        // The system ignores a redraw while the widget isn't on the watch, so one
        // added since then may show an old state. Here another one is free.
        observe(WKApplication.didBecomeActiveNotification) {
            $0.refresh()
            $0.redraw()
        }
        observe(WKApplication.willResignActiveNotification) { $0.settleNow() }
        // The model may have published before anyone listened, and it won't say
        // the same thing twice.
        if let state = GlanceCenter.state {
            receive(state)
        }
    }

    /// A state the model just published.
    func receive(_ state: GlanceState) {
        let turnedTheWheel = latest.map { Self.differOnlyInNext($0, state) } ?? false
        latest = state
        waiting?.cancel()
        waiting = nil
        guard turnedTheWheel, isActive() else {
            write(state)
            return
        }
        // The wheel publishes on every notch. The button only needs the drink
        // it stops at. In the background nobody turns it: there the drink comes
        // from the phone, and the app may be suspended before a second is over.
        waiting = Task { [weak self, settle] in
            try? await Task.sleep(for: settle)
            guard !Task.isCancelled else {
                return
            }
            self?.settleNow()
        }
    }

    /// Writes an unchanged state again when the last write is old or failed.
    func refresh() {
        if waiting == nil, let latest {
            write(latest)
        }
    }

    /// Writes what the wheel stopped at without waiting any longer. The system
    /// may suspend the app as soon as the wrist goes down.
    func settleNow() {
        guard let waiting, let latest else {
            return
        }
        waiting.cancel()
        self.waiting = nil
        write(latest)
    }

    private func write(_ state: GlanceState) {
        let record = GlanceRecord(state: state, writtenAt: now())
        if case let .found(old) = held, old.state == state {
            let age = record.writtenAt.timeIntervalSince(old.writtenAt)
            guard age < 0 || age >= Self.freshFor else {
                return
            }
        }
        // A failed write leaves `held` as it is, so the next one tries again.
        guard save(record) else {
            return
        }
        let before = held
        held = .found(record)
        if !Self.drawTheSame(before, record) {
            redraw()
        }
    }

    /// Whether widgets drawn from `before` already show all of `record`, now and
    /// later. When it isn't known what they were drawn from, they don't.
    private static func drawTheSame(_ before: GlanceStore.Reading, _ record: GlanceRecord) -> Bool {
        let now = record.writtenAt
        let after = GlanceTimeline(record: record, now: now)
        switch before {
        case let .found(old) where old.writtenAt <= now:
            return GlanceTimeline(record: old, now: now) == after
        case .empty:
            return GlanceTimeline(record: nil, now: now) == after
        case .found, .unreadable:
            return false
        }
    }

    private static func differOnlyInNext(_ one: GlanceState, _ other: GlanceState) -> Bool {
        one.canLog == other.canLog && one.live == other.live && one.next != other.next
    }

    private func observe(_ name: Notification.Name, _ action: @escaping @MainActor (GlancePublisher) -> Void) {
        observers.append(NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated {
                if let self {
                    action(self)
                }
            }
        })
    }

    private static func redrawWidgets() {
        WidgetCenter.shared.reloadTimelines(ofKind: GlanceKind.widget)
        if #available(watchOS 11.0, *) {
            WidgetCenter.shared.invalidateRelevance(ofKind: GlanceKind.widget)
        }
        if #available(watchOS 26.0, *) {
            ControlCenter.shared.reloadControls(ofKind: GlanceKind.control)
        }
    }
}
