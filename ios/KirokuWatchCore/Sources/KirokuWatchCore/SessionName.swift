import Foundation

/// The name a session is shown under, by the rules of `src/libs/SessionName.ts`.
public enum SessionName {
    /// The name the user gave it, else one made from the weekday and the part of
    /// the day it started in: "Friday evening", "Páteční večer".
    ///
    /// The hours before 06:00 belong to the night before: a session started on
    /// Saturday at 01:00 is "Friday night". A session entered afterwards with a
    /// day and no time is named after the day alone, because the hour in its
    /// stamp means nothing.
    ///
    /// That is for a user whose day starts at midnight. With another
    /// `dayStartHour` the weekday is the session's day, the hours before it are
    /// the night, and the morning begins with it (docs/day-boundary.md, 6).
    public static func shown(
        for session: DrinkingSession,
        language: WatchLanguage,
        dayStartHour: Int = 0
    ) -> String {
        if let name = session.name?.trimmingCharacters(in: .whitespacesAndNewlines), !name.isEmpty {
            return name
        }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = session.localTimeZone
        let start = Date(timeIntervalSince1970: Double(session.startTime) / 1000)
        let hour = calendar.component(.hour, from: start)
        // 0 is Sunday, as in the phone's tables.
        let weekday = calendar.component(.weekday, from: start) - 1

        let words = Words.of(language)
        guard session.ongoing || session.type == .live || session.endTime > session.startTime else {
            return words.weekdays[weekday]
        }
        // Stepped back by index, not by reading an earlier instant, which names
        // the wrong day around a daylight saving change.
        let dayBefore = (weekday + 6) % 7
        guard dayStartHour > 0 else {
            let night = hour < 6 ? dayBefore : weekday
            return "\(words.weekdaysBeforePart[night]) \(words.part(hour: hour))"
        }
        guard hour < dayStartHour else {
            // The morning can begin before 06:00.
            return "\(words.weekdaysBeforePart[weekday]) \(words.part(hour: max(hour, 6)))"
        }
        // A session entered afterwards keeps its date, whatever its hour.
        let day = session.ongoing || session.type == .live ? dayBefore : weekday
        return "\(words.weekdaysBeforePart[day]) \(words.night)"
    }

    private struct Words {
        /// The weekday on its own, Sunday first.
        let weekdays: [String]
        /// The weekday in front of a part of the day. Czech makes an adjective
        /// of it.
        let weekdaysBeforePart: [String]
        let morning: String
        let lunchtime: String
        let afternoon: String
        let evening: String
        let night: String

        /// `PART_OF_DAY_START` in `src/CONST.ts`.
        func part(hour: Int) -> String {
            switch hour {
            case 6 ..< 11: return morning
            case 11 ..< 14: return lunchtime
            case 14 ..< 17: return afternoon
            case 17 ..< 22: return evening
            default: return night
            }
        }

        static func of(_ language: WatchLanguage) -> Words {
            switch language {
            case .en: return english
            case .cs: return czech
            }
        }

        private static let englishWeekdays = [
            "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
        ]

        static let english = Words(
            weekdays: englishWeekdays,
            weekdaysBeforePart: englishWeekdays,
            morning: "morning",
            lunchtime: "lunchtime",
            afternoon: "afternoon",
            evening: "evening",
            night: "night"
        )

        static let czech = Words(
            weekdays: ["Neděle", "Pondělí", "Úterý", "Středa", "Čtvrtek", "Pátek", "Sobota"],
            weekdaysBeforePart: [
                "Nedělní", "Pondělní", "Úterní", "Středeční", "Čtvrteční", "Páteční", "Sobotní",
            ],
            morning: "ráno",
            lunchtime: "poledne",
            afternoon: "odpoledne",
            evening: "večer",
            night: "noc"
        )
    }
}

public extension DrinkingSession {
    /// The timezone the session took place in, or the watch's own when it names
    /// one this system doesn't know.
    var localTimeZone: TimeZone {
        TimeZone(identifier: timezone) ?? .current
    }
}
