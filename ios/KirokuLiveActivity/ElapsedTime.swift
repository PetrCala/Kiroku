//
//  ElapsedTime.swift
//  KirokuLiveActivity
//

import SwiftUI

/// The natively ticking elapsed timer. `timerInterval` needs a closed range,
/// so the end is pushed far enough out that a session can never reach it.
struct ElapsedTime: View {
    let startedAt: Date

    private static let runningSessionCeiling: TimeInterval = 60 * 60 * 24 * 7

    var body: some View {
        Text(
            timerInterval: startedAt ... startedAt.addingTimeInterval(Self.runningSessionCeiling),
            countsDown: false
        )
    }
}
