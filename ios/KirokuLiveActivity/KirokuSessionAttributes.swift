//
//  KirokuSessionAttributes.swift
//  KirokuLiveActivity
//
//  The wire contract between the app and the Live Activity widget (Sessions v2
//  RFC §8). Compiled into BOTH targets: the app (which starts, updates and ends
//  the activity) and the KirokuLiveActivity extension (which renders it).
//
//  Split by what can change. `ActivityAttributes` are fixed for the lifetime of
//  an activity, so only the session id, its start and its deep link live there.
//  Everything the session can change while it runs, including the name (a
//  rename has to show up), sits in `ContentState`.
//
//  Text travels already localized rather than being translated in the
//  extension: the app owns the translations (src/languages), the extension has
//  no access to them, and duplicating them into a second bundle would let the
//  two drift. The elapsed time is the exception, because the system renders it.
//

import Foundation

#if canImport(ActivityKit)
    import ActivityKit

    @available(iOS 16.2, *)
    struct KirokuSessionAttributes: ActivityAttributes {
        struct ContentState: Codable, Hashable {
            /// The session name, localized by the app (W1 `SessionMeta.name`).
            var name: String

            /// The unit total, localized and formatted by the app, e.g.
            /// "4.5 units" (`homeScreen.liveSessionCard.units`).
            var unitsText: String

            /// The drink total, counted and pluralized by the app, e.g.
            /// "1 drink" or "5 drinků" (`homeScreen.liveSessionCard.drinks`).
            /// Optional, so a state without it still decodes: an activity
            /// started by an older build carries `drinkCount` and
            /// `drinksLabel` instead. Read it through `drinksLine`.
            var drinksText: String?

            /// The old pair, kept so that activity can still be drawn. The app
            /// no longer sends either: a count next to a generic label cannot
            /// be pluralized here, which is how "1 Drinks" got on the screen.
            var drinkCount: Int?
            var drinksLabel: String?

            /// The text of the card shown while iOS redacts the activity
            /// (`homeScreen.liveSessionCard.lockScreen`). Optional, so a state
            /// without them still decodes: an activity started by an older
            /// build, or a push that leaves them out. The card then reads just
            /// "Kiroku".
            var publicStatus: String?
            var publicHint: String?
            var publicSettingsHint: String?

            /// The drink total as the card and the Dynamic Island print it:
            /// the app's own wording, or the old pair joined for an activity an
            /// earlier build started. Nothing when the state carries neither.
            var drinksLine: String? {
                if let text = drinksText {
                    return text
                }
                guard let count = drinkCount, let label = drinksLabel else {
                    return nil
                }
                return "\(count) \(label)"
            }
        }

        /// The drinking session this activity belongs to.
        var sessionId: String

        /// When the session started; the timer counts up from here natively.
        var startedAt: Date

        /// Where a tap goes (`kiroku://drinking-session/<id>/live`).
        var deepLink: String
    }
#endif
