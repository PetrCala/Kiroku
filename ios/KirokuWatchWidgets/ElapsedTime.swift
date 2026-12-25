//
//  ElapsedTime.swift
//  KirokuWatchWidgets
//

import SwiftUI

/// The time since the session started. The system ticks it, so it stays right
/// without the widget being drawn again.
struct ElapsedTime: View {
    let startedAt: Date

    /// `timerInterval` wants an end. Far enough out for any session.
    private static let ceiling: TimeInterval = 7 * 24 * 60 * 60

    static func text(since startedAt: Date) -> Text {
        Text(timerInterval: startedAt ... startedAt.addingTimeInterval(ceiling), countsDown: false)
    }

    var body: some View {
        Self.text(since: startedAt)
            .monospacedDigit()
            .privacySensitive()
    }
}
