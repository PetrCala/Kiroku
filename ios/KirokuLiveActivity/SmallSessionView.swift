//
//  SmallSessionView.swift
//  KirokuLiveActivity
//
//  The Live Activity in the watch's Smart Stack (docs/apple-watch-glance.md).
//  iOS sends the same `.small` layout to the CarPlay Dashboard, so it has no
//  button, and it is checked at both sets of sizes: from 152 x 69.5 pt on a
//  40 mm watch to 240 x 100 pt in a car.
//
//  SwiftUI only, with plain values in: that way the layout can also be compiled
//  for a watch and looked at with the watch's own font and text sizes, which
//  are what it is drawn with there.
//

import SwiftUI

struct SmallSessionView: View {
    @Environment(\.redactionReasons) private var redactionReasons

    let state: KirokuSessionAttributes.ContentState
    let startedAt: Date

    var body: some View {
        content
            .padding(.horizontal, 10)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            // One size of card for every text size, so past this the text would
            // only push itself out.
            .dynamicTypeSize(...DynamicTypeSize.xLarge)
    }

    @ViewBuilder
    private var content: some View {
        if redactionReasons.hideSession {
            SmallPublicSummary(state: state)
                .unredacted()
        } else {
            SmallSessionDetails(state: state, startedAt: startedAt)
        }
    }
}

/// The units are the one thing read at arm's length, so they get the size and
/// everything else is a label around them.
private struct SmallSessionDetails: View {
    @Environment(\.isLuminanceReduced) private var isLuminanceReduced

    let state: KirokuSessionAttributes.ContentState
    let startedAt: Date

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                // Small enough that "Friday evening" is whole at 40 mm. Longer
                // names are cut: the figure below is what the card is for.
                Text(state.name)
                    .fontWeight(.semibold)
                    .minimumScaleFactor(0.8)
                    .frame(maxWidth: .infinity, alignment: .leading)
                elapsed
            }
            .font(.footnote)
            .foregroundStyle(quiet)

            Spacer(minLength: 0)

            HStack(alignment: .center, spacing: 7) {
                Text(units.figure)
                    .font(.largeTitle.weight(.bold))
                    .minimumScaleFactor(0.6)
                VStack(alignment: .leading, spacing: 0) {
                    if let word = units.word {
                        Text(word)
                            .fontWeight(.semibold)
                    }
                    if let drinks = state.drinksLine {
                        Text(drinks)
                            .foregroundStyle(quiet)
                    }
                }
                .font(.footnote)
                .minimumScaleFactor(0.8)
                .layoutPriority(1)
            }
            .accessibilityElement(children: .combine)
        }
        .lineLimit(1)
    }

    /// A running timer takes all the width it is offered, and would push the
    /// name out. So the widest time of an ordinary night holds the place, and
    /// the timer is drawn over it. From ten hours on it shrinks a little.
    private var elapsed: some View {
        Text(verbatim: "0:00:00")
            .hidden()
            .overlay(alignment: .trailing) {
                ElapsedTime(startedAt: startedAt)
                    .minimumScaleFactor(0.8)
                    .multilineTextAlignment(.trailing)
            }
            .monospacedDigit()
            .accessibilityElement(children: .contain)
    }

    /// With the wrist down the labels step back and the units stay.
    private var quiet: some ShapeStyle {
        Color.primary.opacity(isLuminanceReduced ? 0.45 : 0.65)
    }

    /// The app sends "4.5 units" as one text. The figure is what gets the size;
    /// a text that doesn't start with one is shown whole.
    private var units: (figure: String, word: String?) {
        let parts = state.unitsText.split(separator: " ", maxSplits: 1)
        guard parts.count == 2, parts[0].first?.isNumber == true else {
            return (state.unitsText, nil)
        }
        return (String(parts[0]), String(parts[1]))
    }
}

/// `PublicSummary` for the small card, by the same rule: nothing about the
/// session itself. The hints stay on the phone. They say how to unlock it and
/// where its settings are, and neither helps on a wrist or in a car.
private struct SmallPublicSummary: View {
    let state: KirokuSessionAttributes.ContentState

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(verbatim: "Kiroku")
                .font(.headline)
            if let status = state.publicStatus {
                Text(status)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .lineLimit(2)
                    .minimumScaleFactor(0.8)
            }
        }
    }
}

extension RedactionReasons {
    /// iOS reports either reason when the activity may not be read.
    var hideSession: Bool {
        contains(.privacy) || contains(.placeholder)
    }
}
