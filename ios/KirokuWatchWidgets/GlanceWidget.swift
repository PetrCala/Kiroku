//
//  GlanceWidget.swift
//  KirokuWatchWidgets
//
//  The widget in the Smart Stack and its complications
//  (docs/apple-watch-glance.md, section 2). What to show and until when is
//  decided by `GlanceTimeline` in core; this only draws it.
//

import RelevanceKit
import SwiftUI
import WidgetKit

struct GlanceEntry: TimelineEntry {
    let date: Date
    let content: GlanceContent

    /// What watchOS 10 goes by when it orders the Smart Stack. Later versions
    /// ask the provider.
    var relevance: TimelineEntryRelevance? {
        guard case .running = content else {
            return TimelineEntryRelevance(score: 0)
        }
        return TimelineEntryRelevance(score: 1)
    }
}

struct GlanceProvider: TimelineProvider {
    /// When to look again after the keychain didn't answer, which happens
    /// between a restart and the first unlock. Nothing else would redraw a
    /// launcher that was only drawn for that reason.
    private static let retryAfter: TimeInterval = 15 * 60

    /// When to look again otherwise. A widget added later starts from the last
    /// timeline, and a redraw the app asked for before that never reached it.
    private static let refreshAfter: TimeInterval = 60 * 60

    func placeholder(in _: Context) -> GlanceEntry {
        .sample
    }

    func getSnapshot(in context: Context, completion: @escaping @Sendable (GlanceEntry) -> Void) {
        if context.isPreview {
            completion(.sample)
        } else {
            completion(entries(GlanceStore.shared.load(), now: Date())[0])
        }
    }

    func getTimeline(in _: Context, completion: @escaping @Sendable (Timeline<GlanceEntry>) -> Void) {
        let now = Date()
        let (record, wait): (GlanceRecord?, TimeInterval) = switch GlanceStore.shared.read() {
        case let .found(record): (record, Self.refreshAfter)
        case .empty: (nil, Self.refreshAfter)
        case .unreadable: (nil, Self.retryAfter)
        }
        completion(Timeline(entries: entries(record, now: now), policy: .after(now.addingTimeInterval(wait))))
    }

    @available(watchOS 11.0, *)
    func relevance() async -> WidgetRelevance<Void> {
        let timeline = GlanceTimeline(record: GlanceStore.shared.load(), now: Date())
        guard let interval = timeline.relevantInterval else {
            return WidgetRelevance([])
        }
        let context: RelevantContext = if #available(watchOS 26.0, *) {
            .date(interval: interval, kind: .default)
        } else {
            .date(from: interval.start, to: interval.end)
        }
        return WidgetRelevance([WidgetRelevanceAttribute(context: context)])
    }

    private func entries(_ record: GlanceRecord?, now: Date) -> [GlanceEntry] {
        GlanceTimeline(record: record, now: now).steps.map { GlanceEntry(date: $0.date, content: $0.content) }
    }
}

extension GlanceEntry {
    /// An ordinary evening, for the gallery and while the widget loads.
    static var sample: GlanceEntry {
        GlanceEntry(
            date: Date(),
            content: .running(
                GlanceState.Live(
                    startedAt: Date().addingTimeInterval(-84 * 60),
                    unitsFigure: "2.5",
                    unitsWord: String(localized: "units"),
                    scaleStep: 1,
                    scaleColor: "#FFD21F"
                ),
                next: GlanceState.Drink(key: .beer, name: String(localized: "Beer"))
            )
        )
    }
}

struct GlanceWidget: Widget {
    /// Every family opens the screen that logs, whatever part is tapped. Only
    /// the button in the Smart Stack does something else.
    private static let addURL = URL(string: "kiroku-watch://add")

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: GlanceKind.widget, provider: GlanceProvider()) { entry in
            GlanceWidgetView(content: entry.content)
                .widgetURL(Self.addURL)
                .containerBackground(GlanceColor.background, for: .widget)
        }
        .configurationDisplayName(Text(verbatim: "Kiroku"))
        .description("Log a drink and see your units.")
        .supportedFamilies([.accessoryRectangular, .accessoryCircular, .accessoryCorner, .accessoryInline])
        // The rectangular one keeps its own distance from the card's edge, so
        // that the button gets the room.
        .contentMarginsDisabled()
    }
}

private struct GlanceWidgetView: View {
    let content: GlanceContent
    @Environment(\.widgetFamily) private var family
    @Environment(\.widgetRenderingMode) private var renderingMode
    @Environment(\.showsWidgetContainerBackground) private var isOnCard
    @Environment(\.isLuminanceReduced) private var isLuminanceReduced

    var body: some View {
        let ink = GlanceInk(mode: renderingMode, isLuminanceReduced: isLuminanceReduced)
        switch family {
        case .accessoryCircular:
            GlanceCircularView(content: content, ink: ink)
        case .accessoryCorner:
            GlanceCornerView(content: content, ink: ink)
        case .accessoryInline:
            GlanceInlineView(content: content)
        default:
            GlanceRectangularView(content: content, ink: ink, isOnCard: isOnCard)
        }
    }
}
