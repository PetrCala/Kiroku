import UIKit
import XCTest

// Captures App Store screenshots for the device + locale matrix declared in
// fastlane/Snapfile. fastlane invokes this once per (device, language) pair.
//
// The `KirokuUITests` target does not live in the committed project file; it is
// generated at run time by scripts/setup-screenshots-test-target.rb, which also
// copies fastlane's own SnapshotHelper.swift in next to this file. Run the lane
// (`bundle exec fastlane ios screenshots`) rather than building the target by
// hand, and export APPLE_DEMO_EMAIL / APPLE_DEMO_PASSWORD (for the lane's
// preflight check) plus TEST_RUNNER_-prefixed copies of every variable this
// file reads via ProcessInfo: xcodebuild forwards only TEST_RUNNER_<VAR> into
// the test runner process, with the prefix stripped.
//
// ─── Failure policy ──────────────────────────────────────────────────────────
// Every navigation step is guarded and records a `[capture-miss]` instead of
// asserting. Two reasons:
//
//   1. A missed step must never publish the WRONG screen. The 2026-07 set had
//      three shots that were really Statistics screens under other filenames,
//      because the old helpers tapped optimistically and `snapshot()` captured
//      whatever happened to still be on screen. Here a step that cannot reach
//      its screen takes no screenshot at all, so a miss loses a file rather
//      than shipping a lie.
//   2. One broken selector must not hide the other shots. A CI capture round
//      trip is two to three hours, so a run that stops at the first problem
//      costs days to walk seven screens.
//
// The run therefore ends green even with misses; scripts/verify-captured-
// screenshots.mjs is what fails the job, by checking the PNGs that actually
// landed on disk. Three misses don't cost a file and have steps of their own in
// screenshots.yml: `switchLocale`, `lightTheme` and `liveSession`. Grep the log
// for `[capture-miss]`: the line says why.
final class ScreenshotTests: XCTestCase {
    private let app = XCUIApplication()
    private var misses: [String] = []
    /// Why the step that is running can't go on. It ends up in the step's
    /// `[capture-miss]` line.
    private var problem = ""
    /// Whether the live session on the account is the one 03_LiveSession opened.
    private var didStartSession = false
    /// How much of a drag the feed's list doesn't follow, in points. A drag only
    /// starts to scroll after about 10; what it really is gets measured.
    private var dragLoss: CGFloat = 10
    private var isDumpingAccessibility: Bool {
        ProcessInfo.processInfo.environment["KIROKU_DUMP_A11Y"] == "1"
    }

    // `setupSnapshot` and `snapshot` are `@MainActor` in fastlane's bundled
    // SnapshotHelper.swift (2.234.0), so every caller has to be main-actor
    // isolated or the target does not compile:
    //   "call to main actor-isolated global function ... in a synchronous
    //    nonisolated context".
    // The isolation lives on the test method rather than on the class so that
    // nothing here overrides an XCTestCase method: an override cannot add
    // actor isolation its superclass declaration lacks. That is also why there
    // is no `setUpWithError` override; its two lines run at the top of the test
    // instead. There is only one test method, so this is equivalent.
    @MainActor
    func testCaptureAppStoreScreenshots() throws {
        continueAfterFailure = true
        // With the `[capture-summary]` at the end this tells screenshots.yml
        // whether the test got through, or died and left the account as it was.
        NSLog("[capture-start]")
        setupSnapshot(app)
        app.launch()

        if isDumpingAccessibility {
            dumpTree("launch")
        }

        note("time zone \(TimeZone.current.identifier), now \(Date().description(with: Locale(identifier: "en_GB")))")

        guard logIn() else {
            recordMiss("logIn", problem)
            reportMisses()
            return
        }
        _ = switchLocaleIfNeeded()

        if isDumpingAccessibility {
            dumpAccessibilityTrees()
        }

        putTheAccountBackToNormal()
        // Does nothing when the language is right. Asked again because the
        // account's language could arrive after the first look, and because a
        // capture in the wrong language is of no use: the workflow fails on
        // this miss.
        if !switchLocaleIfNeeded() {
            recordMiss("switchLocale", problem)
        }

        // The numbers are the store order. The order here is another one, for
        // two reasons:
        //
        //   • The feed goes before anything that shows the top of Home. Until
        //     the feed has been scrolled to, a "3 new from friends" button can
        //     float over the calendar.
        //   • What leaves a mark on the account goes last: first the dark
        //     theme, then the live session, whose card would otherwise sit on
        //     top of Home in the two calendar shots.
        capture("01_Feed") { openFeed() }
        capture("05_Calendar") { openCalendar() }
        capture("02_Friends") { openFriends() }
        capture("04_AddFriends") { openInviteCode() }
        capture("06_Trends") { openTrends() }
        capture("07_Colors", in: .dark) { openDarkCalendar() }
        if !inTwoTries(putOnTheLightTheme) {
            recordMiss("lightTheme", problem)
        }
        capture("03_LiveSession") { openLiveSession() }
        if !inTwoTries(endLiveSession) {
            recordMiss("liveSession", problem)
        }
        reportMisses()
    }

    /// Undoes what an earlier run, or the watch capture, may have left on the
    /// demo account: a live session, whose card sits on top of Home, and the
    /// dark theme of 07_Colors.
    ///
    /// The workflow fails on both misses. The shots don't depend on them: Home
    /// with a live session's card is refused, and so is a screen in the wrong
    /// theme.
    private func putTheAccountBackToNormal() {
        if !inTwoTries(endLiveSession) {
            recordMiss("liveSession", problem)
        }
        if !inTwoTries(putOnTheLightTheme) {
            recordMiss("lightTheme", problem)
        }
    }

    private func inTwoTries(_ step: () -> Bool) -> Bool {
        step() || step()
    }

    /// Throws away the account's live session, if it has one. An open one would
    /// put its card on top of Home for the next run and in front of App Review,
    /// who use the same account.
    ///
    /// Discarding is deliberate rather than saving: a saved session would add
    /// an unplanned drinking day to the demo account's current month, and it
    /// would be newer than the friends' photo cards, which `seedDemoLive`
    /// refuses.
    private func endLiveSession() -> Bool {
        let live = app.otherElements["Live Session Screen"]
        let card = identified("live-session-card")
        if !live.waitForExistence(timeout: 1) {
            guard openTab(Self.homeTab, showing: "Home Screen") else { return false }
            guard card.waitForExistence(timeout: 3) else { return true }
            tap(card)
            guard live.waitForExistence(timeout: 15) else {
                return giveUp("the live session on Home did not open, so it can't be discarded")
            }
        }
        answerLocationPrompt(timeout: 3)

        // In Czech the row and the button that confirms it read the same, so
        // the button is found by its testID (ConfirmContent). It can be up
        // already when this is the second try.
        let confirm = identified("confirm-modal-confirm")
        if !confirm.exists {
            // The row is the last one on the Details tab (SessionDetailsTab).
            tap(identified("session-tab-details"))
            // liveSessionScreen.discardSession
            guard let row = element(labeled: ["Discard Session", "Zahodit relaci"]) else {
                return giveUp("the row that discards the live session wasn't found; the session is still open")
            }
            if !row.isHittable {
                app.swipeUp()
                Thread.sleep(forTimeInterval: 1)
            }
            tap(row)
            guard confirm.waitForExistence(timeout: 10) else {
                return giveUp("the question before discarding the live session never came up; the session is still open")
            }
        }
        waitUntilHittable(confirm, timeout: 3)
        tap(confirm)
        guard live.waitForNonExistence(timeout: 15) else {
            return giveUp("the live session stayed on screen after it was discarded")
        }
        guard openTab(Self.homeTab, showing: "Home Screen") else { return false }
        guard card.waitForNonExistence(timeout: 10) else {
            return giveUp("Home still shows a live session after it was discarded")
        }
        didStartSession = false
        // The app shows it as gone before the server knows. This is the last
        // step of the run, and closing the app must not cut the request off.
        Thread.sleep(forTimeInterval: 5)
        note("discarded a live session")
        return true
    }

    // MARK: - Step plumbing

    /// Runs a navigation step and screenshots only if it actually arrived, with
    /// nothing over the screen and in the right theme. Otherwise it walks there
    /// again, which costs a minute where another run costs hours. After the
    /// third time the miss says what was wrong each time, and what was on screen
    /// is dumped.
    ///
    /// So `navigate` has to work from wherever an earlier try left the app.
    @MainActor
    private func capture(_ name: String, in theme: Theme = .light, _ navigate: () -> Bool) {
        var problems: [String] = []
        for attempt in 1...3 {
            problem = "navigation did not reach the screen"
            if navigate(), isReadyForTheShutter(in: theme) {
                snapshot(name)
                if isDumpingAccessibility {
                    dumpTree("shot-\(name)")
                }
                return
            }
            NSLog("%@", "[capture-retry] \(name): attempt \(attempt): \(problem)")
            if !problems.contains(problem) {
                problems.append(problem)
            }
        }
        recordMiss(name, problems.joined(separator: "; then: "))
    }

    /// Whether the screen can be photographed as it is. The one-time questions
    /// are answered on the account beforehand (`seedDemoSession`). If one comes
    /// up anyway, whenever that is, it's answered here and the step starts over.
    private func isReadyForTheShutter(in theme: Theme) -> Bool {
        if dismissSystemPrompt(timeout: 1) {
            Thread.sleep(forTimeInterval: 1)
        }
        if answerFeedIntro() {
            return giveUp("the feed's one-time screen came up over the screen")
        }
        if answerLocationPrompt() {
            return giveUp("the question about locations came up over the screen")
        }
        let dialog = identified("confirm-modal-confirm")
        if dialog.exists {
            let button = (try? dialog.snapshot())?.label ?? ""
            return giveUp("a dialog is open over the screen, with the button \"\(button)\"")
        }
        guard let brightness = brightnessOfTheMargin() else {
            return giveUp("the theme of the screen could not be read")
        }
        guard theme.matches(brightness) else {
            // The dark shot picks its theme itself.
            if theme == .light {
                _ = putOnTheLightTheme()
            }
            return giveUp("the screen isn't in the \(theme) theme (brightness \(inShort(brightness)) of 1)")
        }
        return true
    }

    private func note(_ message: String) {
        NSLog("[capture-note] %@", message)
    }

    /// Notes why the running step can't go on. The step returns the result.
    private func giveUp(_ reason: String) -> Bool {
        problem = reason
        note(reason)
        return false
    }

    /// The reason can hold a percent sign ("Add Beer, 500 ml, 5%"), so it must
    /// not be the format of `NSLog`.
    private func recordMiss(_ name: String, _ reason: String) {
        misses.append("\(name): \(reason)")
        let line = "[capture-miss] \(name): \(reason)"
        NSLog("%@", line)
        print(line)
        dumpTree("miss-\(name)")
    }

    private func reportMisses() {
        guard !misses.isEmpty else {
            NSLog("[capture-summary] all steps reached their screen")
            print("[capture-summary] all steps reached their screen")
            return
        }
        let summary = "[capture-summary] \(misses.count) missed: \(misses.joined(separator: " | "))"
        NSLog("%@", summary)
        print(summary)
    }

    // MARK: - Element lookup

    /// Matches by accessibility label across every element type.
    ///
    /// React Native maps `accessibilityRole` onto different XCUI element types
    /// (a `role="link"` is not in `app.buttons`, a `react-native-tab-view` tab
    /// is neither), so querying a single collection silently misses elements
    /// that are plainly on screen.
    private func element(labeled labels: [String], timeout: TimeInterval = 10) -> XCUIElement? {
        let exact = NSPredicate(format: "label IN %@", labels)
        let match = app.descendants(matching: .any).matching(exact).firstMatch
        if match.waitForExistence(timeout: timeout) {
            return match
        }

        // When a React Native container is marked accessible, its children are
        // merged into one element whose label is everything concatenated, so a
        // menu row can surface as "Preferences, Gear" rather than "Preferences".
        // Fall back to a substring match. A loose match cannot publish the wrong
        // screen, because every capture step still verifies its destination
        // screen appeared before the shutter.
        let loose = NSCompoundPredicate(
            orPredicateWithSubpredicates: labels.map {
                NSPredicate(format: "label CONTAINS[c] %@", $0)
            }
        )
        let fallback = app.descendants(matching: .any).matching(loose).firstMatch
        return fallback.waitForExistence(timeout: 3) ? fallback : nil
    }

    /// The element with this React Native `testID`.
    private func identified(_ identifier: String) -> XCUIElement {
        app.descendants(matching: .any)
            .matching(NSPredicate(format: "identifier == %@", identifier))
            .firstMatch
    }

    private func screen(_ identifier: String, timeout: TimeInterval = 15) -> Bool {
        app.otherElements[identifier].waitForExistence(timeout: timeout)
    }

    /// The first of these identifiers that is on screen, once one is.
    private func waitForAny(_ identifiers: [String], timeout: TimeInterval) -> String? {
        let deadline = Date().addingTimeInterval(timeout)
        repeat {
            if let found = identifiers.first(where: { identified($0).exists }) {
                return found
            }
            Thread.sleep(forTimeInterval: 0.5)
        } while Date() < deadline
        return nil
    }

    private func isThere(_ element: XCUIElement, within timeout: TimeInterval) -> Bool {
        timeout > 0 ? element.waitForExistence(timeout: timeout) : element.exists
    }

    /// Reads a secret from the runner's environment, trimmed. CI secrets can
    /// pick up surrounding whitespace on the way in, and a trailing newline
    /// typed into the password field submits a wrong credential.
    private func credential(_ name: String) -> String {
        let raw = ProcessInfo.processInfo.environment[name] ?? ""
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if raw.count != trimmed.count {
            NSLog("[capture-note] %@ had %d characters of surrounding whitespace, trimmed", name, raw.count - trimmed.count)
        }
        if trimmed.isEmpty {
            NSLog("[capture-note] %@ is empty; the secret is missing from this run", name)
        }
        return trimmed
    }

    /// Types one character at a time. `typeText` delivers the whole string as
    /// fast as the keyboard accepts it, which outruns this app's controlled
    /// `TextInput`: React re-renders the field from a state value that is
    /// still several keystrokes behind, and every keystroke that lands
    /// mid-render is discarded. Pacing lets each `onChangeText` round trip
    /// finish. Mirrors WatchCaptureSignInTests.
    private func typeSlowly(_ text: String, into element: XCUIElement) {
        for character in text {
            element.typeText(String(character))
            usleep(80_000)
        }
    }

    /// Blurs the focused field so the keyboard stops covering the lower half
    /// of the form. Taps well above the inputs, where the screen holds only
    /// the logo, so nothing else is activated on the way.
    private func dismissKeyboard() {
        guard app.keyboards.element.exists else {
            return
        }
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.12)).tap()
        if !app.keyboards.element.waitForNonExistence(timeout: 5) {
            NSLog("[capture-note] keyboard still up after tapping away from the form")
        }
    }

    /// Waits for an element to become hittable, i.e. actually on top, not
    /// merely present in the accessibility tree. `waitForExistence` returns
    /// while the boot splash is still dissolving over the first screen, and a
    /// tap in that window hits the overlay instead of the element.
    private func waitUntilHittable(_ element: XCUIElement, timeout: TimeInterval) {
        let deadline = Date().addingTimeInterval(timeout)
        while !(element.exists && element.isHittable) && Date() < deadline {
            usleep(250_000)
        }
    }

    /// Taps an element, falling back to its centre coordinate when the element
    /// reports itself as not hittable (common for RN pressables whose child
    /// text owns the frame).
    ///
    /// An element that isn't there is left alone. Asking XCTest for its frame or
    /// tapping it would fail the test, and fastlane answers that by starting the
    /// whole capture over.
    private func tap(_ element: XCUIElement) {
        guard element.exists else {
            note("an element was gone before it could be tapped")
            return
        }
        if element.isHittable {
            element.tap()
            return
        }
        element.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
    }

    @discardableResult
    private func tapElement(labeled labels: [String], timeout: TimeInterval = 10) -> Bool {
        guard let match = element(labeled: labels, timeout: timeout) else {
            return false
        }
        tap(match)
        return true
    }

    // MARK: - Login

    /// A fresh install lands on `Initial Screen` (the marketing screen with
    /// "Create account" plus a "Log in" link), NOT on the login form.
    ///
    /// When a capture crashes, fastlane starts the test over without installing
    /// the app again, so the second try is signed in from the start: on Home, or
    /// on the live session the crash left, which the app opens by itself.
    ///
    /// 120s, not 45: a cold ReleaseProduction boot on a busy CI simulator can
    /// sit on the boot splash for well over a minute before the first screen
    /// mounts. Matches WatchCaptureSignInTests.swift's signIn(), which hit
    /// the same "neither Initial Screen nor Auth Screen appeared" miss at a
    /// shorter timeout.
    private func logIn() -> Bool {
        let signedIn = ["Home Screen", "Live Session Screen", "feed-intro-continue"]
        let first = waitForAny(["Auth Screen", "Initial Screen"] + signedIn, timeout: 120)
        guard let first else {
            return giveUp("none of the first screens (login, start, Home, live session) appeared within 120s of the launch")
        }
        if signedIn.contains(first) {
            return goOnSignedIn()
        }
        if first == "Initial Screen" {
            guard let next = openLogInForm() else { return false }
            if signedIn.contains(next) {
                return goOnSignedIn()
            }
        }

        // The form's inputs carry no testID; the first text field is the email
        // and the only secure field is the password.
        let emailField = app.textFields.firstMatch
        guard emailField.waitForExistence(timeout: 10) else {
            return giveUp("email field not found on Auth Screen")
        }
        emailField.tap()
        typeSlowly(credential("APPLE_DEMO_EMAIL"), into: emailField)

        let passwordField = app.secureTextFields.firstMatch
        guard passwordField.waitForExistence(timeout: 5) else {
            return giveUp("password field not found on Auth Screen")
        }
        passwordField.tap()
        typeSlowly(credential("APPLE_DEMO_PASSWORD"), into: passwordField)

        // The submit button sits directly below the password field, so the
        // keyboard covers it: the button stays findable but not hittable, and
        // the coordinate-tap fallback lands on a keyboard key instead, which
        // is why the form was never submitted. Blur the field first, exactly
        // as WatchCaptureSignInTests does.
        dismissKeyboard()

        // common.logIn. Note the capitalisation: en.ts says "Log in", not
        // "Log In", and NSPredicate string comparison is case sensitive.
        guard tapElement(labeled: ["Log in", "Přihlásit se"], timeout: 10) else {
            return giveUp("submit button not found on Auth Screen")
        }

        guard waitForAny(signedIn, timeout: 60) != nil else {
            return giveUp("Home never appeared within 60s of submitting the login; the tree below shows what did")
        }
        dismissSystemPrompt(timeout: 9)
        return true
    }

    /// The rest of the login when the app starts signed in. The live session is
    /// discarded first, because its screen has no tab bar and its content is
    /// whatever the crash left.
    private func goOnSignedIn() -> Bool {
        note("the app started signed in, so this is the second try of a capture that crashed")
        // It opens on top of Home, a moment after Home itself.
        if screen("Live Session Screen", timeout: 10), !endLiveSession() {
            note("putTheAccountBackToNormal tries that again")
        }
        guard waitForAny(["Home Screen", "feed-intro-continue"], timeout: 60) != nil else {
            return giveUp("the app started signed in, but Home never appeared")
        }
        return true
    }

    /// Goes from the start screen to the login form, and says which screen it
    /// ended on. The link is a `role="link"` pressable, so it is not in
    /// `app.buttons`.
    private func openLogInForm() -> String? {
        // common.logInHere
        guard let logInLink = element(labeled: ["Log in", "Přihlaste se zde"], timeout: 20) else {
            _ = giveUp("log-in link not found on Initial Screen")
            return nil
        }
        // The screen's testID enters the tree while the native splash is
        // still dissolving over it and the logo entrance animation is
        // starting (InitialScreen arms the animation on splash-hidden), so
        // a single immediate tap can land on the overlay or a still-moving
        // pressable and silently do nothing: link found, event
        // synthesized, no navigation. Wait for the link to be genuinely
        // hittable, then give each tap its own short window to navigate
        // before retrying.
        waitUntilHittable(logInLink, timeout: 10)
        for attempt in 1...3 {
            tap(logInLink)
            if let next = waitForAny(["Auth Screen", "Home Screen", "Live Session Screen"], timeout: 10) {
                return next
            }
            NSLog("[capture-retry] logIn: tap %d on the log-in link did not open the Auth Screen", attempt)
        }
        _ = giveUp("Auth Screen never appeared after tapping the log-in link")
        return nil
    }

    /// Turns down whatever iOS asks over the app. After the login it offers to
    /// store the credentials we just typed, and the live session leads to the
    /// question about location. Neither is part of the app, so no app-level wait
    /// notices it, and the first doesn't appear on every run: on 2026-09-08 it
    /// landed squarely over the calendar and made the hero screenshot unusable,
    /// having been absent from the run two hours earlier.
    ///
    /// These belong to SpringBoard, so they have to be dismissed there. The
    /// button has been "Not Now" and "Not now" across iOS versions, and the
    /// apostrophe in "Don't Allow" is a curly one.
    @discardableResult
    private func dismissSystemPrompt(timeout: TimeInterval) -> Bool {
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let refusals = ["Not Now", "Not now", "Nyní ne", "Don\u{2019}t Allow", "Don't Allow", "Nepovolit"]
        let button = springboard.buttons
            .matching(NSPredicate(format: "label IN %@", refusals))
            .firstMatch
        guard button.waitForExistence(timeout: timeout) else {
            return false
        }
        note("dismissed an iOS prompt with \"\(button.label)\"")
        button.tap()
        return true
    }

    /// The one-time screen before the feed first shows (FeedIntro). It covers
    /// Home and the tab bar until it's answered, and it can come up any time
    /// Home is in front. The answer is kept on the account.
    ///
    /// - Returns: Whether it was up.
    @discardableResult
    private func answerFeedIntro() -> Bool {
        let button = identified("feed-intro-continue")
        guard button.exists else { return false }
        waitUntilHittable(button, timeout: 3)
        tap(button)
        note(
            button.waitForNonExistence(timeout: 5)
                ? "answered the feed's one-time screen"
                : "the feed's one-time screen is still up after answering it"
        )
        return true
    }

    /// An account that was never asked about tagging drinks with a location is
    /// asked during a live session (LocationTaggingPrompt). Its only button leads
    /// to the question from iOS, which is turned down.
    ///
    /// - Returns: Whether it was up.
    @discardableResult
    private func answerLocationPrompt(timeout: TimeInterval = 0) -> Bool {
        // locationPrompt.title. The button alone isn't enough: every dialog has
        // the same one, the one that discards the session too.
        let titles = ["Tag your drinks with a location", "Označování drinků polohou"]
        let title = app.descendants(matching: .any)
            .matching(NSPredicate(format: "label CONTAINS %@ OR label CONTAINS %@", titles[0], titles[1]))
            .firstMatch
        guard isThere(title, within: timeout) else { return false }
        let button = identified("confirm-modal-confirm")
        waitUntilHittable(button, timeout: 3)
        tap(button)
        dismissSystemPrompt(timeout: 10)
        note(
            title.waitForNonExistence(timeout: 10)
                ? "answered the question about locations"
                : "the question about locations is still up after answering it"
        )
        return true
    }

    // MARK: - Locale handling

    /// The app's language is a preference of the account, not of the OS: the
    /// server sends it back at sign-in, and it wins over the device's. So a run
    /// starts in whatever language the last capture left the account in, and
    /// this goes both ways. Settings -> Preferences -> Language.
    ///
    /// Every row is looked for in both languages, because either can be the
    /// current one.
    private func switchLocaleIfNeeded() -> Bool {
        let target = currentSnapshotLanguageInAppCode()

        // `logIn()` returns as soon as the Home Screen testID enters the tree,
        // which is well before the account's data has hydrated into Onyx and
        // the calendar has rendered it. Tapping the Settings tab during that
        // hydration is what failed on 2026-09-08, twice, with "Settings tab did
        // not open", so both cs captures came out entirely in English.
        //
        // Wait for the hydration signal the test already knows how to read, a
        // day cell reporting sessions, then give each tap its own window, as
        // logIn() does for the log-in link. The account's language comes in the
        // same response, so before this the check below can't be trusted either.
        if !waitForSessions(timeout: 30) {
            note("switchLocale: no day reported sessions within 30s; going on anyway")
        }
        guard !isAppInLanguage(target, timeout: 3) else { return true }

        var openedSettings = false
        for attempt in 1...3 {
            if openSettings() {
                openedSettings = true
                break
            }
            NSLog("[capture-retry] switchLocale: attempt %d did not open Settings", attempt)
            _ = openTab(Self.homeTab, showing: "Home Screen")
        }
        guard openedSettings else {
            return giveUp("Settings tab did not open")
        }
        // common.preferences
        guard tapElement(labeled: ["Preferences", "Předvolby"]) else {
            return giveUp("Preferences row not found in Settings")
        }
        // languageScreen.language
        guard tapElement(labeled: ["Language", "Jazyk"]) else {
            return giveUp("Language row not found in Preferences")
        }
        // languageScreen.languages.cs_cz.label, as rendered in either UI language
        guard tapElement(labeled: localeRowTitles(for: target)) else {
            return giveUp("language row \(localeRowTitles(for: target)) not found")
        }
        // Picking one goes back to Preferences by itself.
        popToTabBar()
        guard isAppInLanguage(target, timeout: 10) else {
            return giveUp("the app is still not in \(target) after picking it")
        }
        return true
    }

    /// Whether the tab bar is in this language. It has to be on screen.
    private func isAppInLanguage(_ code: String, timeout: TimeInterval) -> Bool {
        tab([code == "cs_cz" ? "Domů" : "Home"], timeout: timeout) != nil
    }

    private func currentSnapshotLanguageInAppCode() -> String {
        // fastlane's SnapshotHelper sets `-AppleLanguages (lang)` in launchArguments.
        let args = app.launchArguments
        if args.contains(where: { $0.contains("cs") }) { return "cs_cz" }
        return "en"
    }

    private func localeRowTitles(for code: String) -> [String] {
        switch code {
        case "cs_cz": return ["Czech", "Čeština"]
        default:      return ["English", "Angličtina"]
        }
    }

    // MARK: - Selector discovery

    /// Logs the full element tree. Selector work against this app is otherwise
    /// a two to three hour CI round trip per guess, because nothing shows what a
    /// screen exposes without building and launching it.
    ///
    /// Slices the body: `NSLog` truncates a single message at roughly a
    /// kilobyte, which is a dozen lines of hierarchy, silently swallowing the
    /// rest and leaving only the BEGIN/END markers behind. Mirrors
    /// WatchCaptureSignInTests.swift's dumpHierarchy.
    private func dumpTree(_ label: String) {
        NSLog("[a11y-dump] ===== BEGIN \(label) =====")
        print("[a11y-dump] ===== BEGIN \(label) =====")

        let text = app.debugDescription
        let sliceLength = 800
        var start = text.startIndex
        var index = 0
        while start < text.endIndex {
            let end = text.index(start, offsetBy: sliceLength, limitedBy: text.endIndex) ?? text.endIndex
            let slice = String(text[start..<end])
            NSLog("[a11y-dump] %@ [%d]: %@", label, index, slice)
            print("[a11y-dump] \(label) [\(index)]: \(slice)")
            start = end
            index += 1
        }

        NSLog("[a11y-dump] ===== END \(label) =====")
        print("[a11y-dump] ===== END \(label) =====")
    }

    /// Walks every bottom tab and dumps each one. Never asserts, so a tab that
    /// fails to open logs the miss and the walk continues.
    private func dumpAccessibilityTrees() {
        for labels in [Self.homeTab, Self.friendsTab, Self.statisticsTab, Self.settingsTab] {
            guard let button = tab(labels, timeout: 8) else {
                NSLog("[a11y-dump] TAB NOT FOUND: \(labels)")
                print("[a11y-dump] TAB NOT FOUND: \(labels)")
                continue
            }
            tap(button)
            Thread.sleep(forTimeInterval: 3)
            dumpTree("tab-\(labels.first ?? "?")")
        }
    }

    // MARK: - Navigation
    // Bottom tab buttons carry `accessibilityLabel` = the translated
    // `bottomTabBar.*` string (see createCustomBottomTabNavigator/BottomTabBar).
    // There are exactly four.

    private static let homeTab = ["Home", "Domů"]
    private static let friendsTab = ["Friends", "Přátelé"]
    private static let statisticsTab = ["Statistics", "Statistiky"]
    private static let settingsTab = ["Settings", "Nastavení"]

    /// A button of the bottom tab bar.
    ///
    /// The label alone isn't enough: a tab's own screen has the same word as its
    /// title, so the button is the match in the lowest fifth of the screen.
    /// Friends says "Friends (2)" while requests are waiting.
    private func tab(_ labels: [String], timeout: TimeInterval = 5) -> XCUIElement? {
        let isNamed = NSCompoundPredicate(
            orPredicateWithSubpredicates: labels.map {
                NSPredicate(format: "label == %@ OR label BEGINSWITH %@", $0, "\($0) (")
            }
        )
        let matches = app.descendants(matching: .any).matching(isNamed)
        guard matches.firstMatch.waitForExistence(timeout: timeout) else { return nil }
        let window = app.frame
        return matches.allElementsBoundByIndex.first {
            $0.exists && $0.frame.minY > window.height * 0.8 && $0.frame.maxY <= window.maxY + 1
        }
    }

    /// Pops any pushed full-screen back off the stack until the bottom tab
    /// bar is reachable again. On phones a pushed screen (Live Session, Add
    /// friends) covers the tab bar entirely, so a step that starts from a tab
    /// must first drill out of whatever the previous step left open. The feed's
    /// one-time screen covers the tab bar as well.
    @discardableResult
    private func popToTabBar() -> Bool {
        for _ in 1...6 {
            if answerFeedIntro() { continue }
            if let home = tab(Self.homeTab, timeout: 3), home.isHittable {
                return true
            }
            // common.back. Only the exact word: "back" is part of others.
            let back = app.descendants(matching: .any)
                .matching(NSPredicate(format: "label IN %@", ["Back", "Zpět"]))
                .firstMatch
            guard back.waitForExistence(timeout: 3) else { break }
            tap(back)
            Thread.sleep(forTimeInterval: 1)
        }
        return tab(Self.homeTab) != nil
    }

    private func openTab(_ labels: [String], showing identifier: String) -> Bool {
        popToTabBar()
        guard let button = tab(labels) else {
            return giveUp("tab \(labels) not found")
        }
        tap(button)
        guard screen(identifier) else {
            return giveUp("tab \(labels) did not open \(identifier)")
        }
        return true
    }

    private func openSettings() -> Bool {
        openTab(Self.settingsTab, showing: "SettingsScreen")
    }

    // MARK: Home

    /// Home as it opens: the month card, then the calendar.
    ///
    /// Tapping the tab that is already in front scrolls its screen to the top
    /// (useScrollToTopOnTabPress), so the second tap is what gets back up from
    /// the feed. The month card says whether it did.
    private func openTopOfHome() -> Bool {
        guard openTab(Self.homeTab, showing: "Home Screen") else { return false }
        for _ in 1...3 {
            answerFeedIntro()
            if let home = tab(Self.homeTab) {
                tap(home)
            }
            Thread.sleep(forTimeInterval: 2)
            // homeScreen.stats.viewStatistics, which stands for the whole card
            guard let card = element(labeled: ["View statistics", "Zobrazit statistiky"], timeout: 15),
                  let top = (try? card.snapshot())?.frame.minY,
                  top > 0, top < app.frame.height * 0.4 else {
                continue
            }
            if identified("live-session-card").exists {
                return giveUp("a live session card is on top of Home")
            }
            return true
        }
        return giveUp("Home never showed its month card at the top")
    }

    /// The top of Home with this month's sessions in the calendar, which the
    /// captions of 05 and 07 are about. The feed and the live session don't need
    /// them.
    private func openCalendar() -> Bool {
        guard openTopOfHome() else { return false }
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM"
        let month = formatter.string(from: Date())
        let marked = daysWithSessions(in: month)
        guard marked.firstMatch.waitForExistence(timeout: 30) else {
            return giveUp("no day of \(month) has a session in the calendar; seedDemoSession fills the month")
        }
        note("\(marked.count) days of \(month) have sessions")
        return true
    }

    /// The calendar days on screen that report sessions, in one month
    /// ("2026-12") or in any. The grid renders a cell for every day of the month,
    /// sessions or not, so a cell existing says nothing. Days that do have
    /// sessions carry a second identifier on the cell's wrapper view,
    /// `calendar-day-<YYYY-MM-DD>-has-sessions` (DayComponent, WeekRow).
    private func daysWithSessions(in month: String = "") -> XCUIElementQuery {
        app.descendants(matching: .any)
            .matching(NSPredicate(
                format: "identifier BEGINSWITH %@ AND identifier ENDSWITH %@",
                "calendar-day-\(month)",
                "-has-sessions"
            ))
    }

    /// Whether the account's data has arrived, which any marked day says.
    private func waitForSessions(timeout: TimeInterval) -> Bool {
        let deadline = Date().addingTimeInterval(timeout)
        repeat {
            answerFeedIntro()
            if daysWithSessions().firstMatch.waitForExistence(timeout: 3) {
                return true
            }
        } while Date() < deadline
        return false
    }

    // MARK: The feed

    /// The room between two cards (sessionFeedCard.marginBottom).
    private static let cardGap: CGFloat = 12

    private struct PhotoCard {
        let identifier: String
        let label: String
        let frame: CGRect

        /// Whether it's the demo account's own. A label starts with whose session
        /// it is, and one's own says "You" (common.you).
        var isOwn: Bool {
            label.hasPrefix("You,") || label.hasPrefix("Vy,")
        }
    }

    /// Home scrolled until the newest photo card of a friend is right under the
    /// header.
    ///
    /// Friends who are out right now have cards above it, without photos, and
    /// friends' sessions arrive after the user's own. So the card is looked for
    /// from the top each time.
    private func openFeed() -> Bool {
        guard openTopOfHome(), let view = visibleFeed() else { return false }
        var stops = 0
        for _ in 1...20 {
            guard let card = photoCards().first(where: { !$0.isOwn }) else {
                _ = scrollFeed(by: view.height * 0.5)
                continue
            }
            let gap = card.frame.minY - view.minY
            if isUnderTheHeader(gap) {
                guard card.frame.maxY <= view.maxY else {
                    return giveUp("the first photo card doesn't fit between the header and the tab bar: \(card.frame) in \(view)")
                }
                guard waitForPhotos(in: view) else { return false }
                // A session that arrived meanwhile moves the cards.
                if let first = photoCards().first(where: { !$0.isOwn }),
                   first.identifier == card.identifier,
                   isUnderTheHeader(first.frame.minY - view.minY) {
                    return true
                }
                note("the feed moved while its photos loaded")
                continue
            }

            let wanted = gap - Self.cardGap / 2
            let travel = scrollFeed(by: min(max(wanted, -view.height * 0.5), view.height * 0.5))
            guard let after = photoCards().first(where: { $0.identifier == card.identifier }) else { continue }
            let moved = abs(card.frame.minY - after.frame.minY)
            if moved < 1 {
                stops += 1
                if stops == 3 {
                    return giveUp("the feed doesn't scroll any further, with the first photo card \(gap) points below the header")
                }
                continue
            }
            stops = 0
            dragLoss = min(max(travel - moved, 5), 30)
        }
        return giveUp("no photo card of a friend could be brought under the header; seedDemoSession gives two friends one")
    }

    /// Whether a card this far below the header makes a clean picture: all of it
    /// shows, and nothing of the card above, which ends one gap higher.
    private func isUnderTheHeader(_ gap: CGFloat) -> Bool {
        gap >= -0.5 && gap <= Self.cardGap
    }

    /// The part of the feed's list between Home's header and the tab bar, which
    /// lies over the list.
    private func visibleFeed() -> CGRect? {
        let window = app.frame
        guard let tabBar = tab(Self.homeTab)?.frame.minY else {
            _ = giveUp("the tab bar wasn't found under the feed")
            return nil
        }
        let list = (try? identified("session-feed").snapshot())?.frame
        // The header is 72 points high (contentHeaderHeight) with this button in
        // its middle, so it tells where the list starts as well.
        let button = (try? identified("home-profile-button").snapshot())?.frame
        let candidates = [list?.minY, button.map { $0.midY + 36 }].compactMap { $0 }
        guard let top = candidates.first(where: { $0 > 0 && $0 < window.height * 0.3 }) else {
            _ = giveUp("where the feed starts could not be told: list \(String(describing: list)), profile button \(String(describing: button))")
            return nil
        }
        note("the feed is from \(top) to \(tabBar); its list says \(String(describing: list?.minY))")
        return CGRect(x: 0, y: top, width: window.width, height: tabBar - top)
    }

    /// The feed's cards with a photo, from the top, as far as the list has
    /// rendered them. A card is one accessible element (SessionFeedCard), which
    /// hides the photo inside it from this test. Its height gives it away: a
    /// photo alone is at least three quarters as high as the card is wide, and a
    /// card without one is far lower than that.
    private func photoCards() -> [PhotoCard] {
        app.descendants(matching: .any)
            .matching(NSPredicate(format: "identifier BEGINSWITH %@", "session-feed-card-"))
            .allElementsBoundByIndex
            .compactMap { element in
                // Throws for a card that is gone by now, where asking for its
                // frame would fail the test.
                guard let card = try? element.snapshot() else { return nil }
                return PhotoCard(identifier: card.identifier, label: card.label, frame: card.frame)
            }
            .filter { $0.frame.width > 0 && $0.frame.height > $0.frame.width * 0.75 }
            .sorted { $0.frame.minY < $1.frame.minY }
    }

    /// Scrolls the list by this many points, further down the feed when it's
    /// positive. The part of the drag that doesn't scroll is added.
    ///
    /// The drag ends on a hold so the list carries no momentum past the target,
    /// and a short one is slower, because what is lost of it varies less.
    ///
    /// - Returns: How far the finger went.
    private func scrollFeed(by distance: CGFloat) -> CGFloat {
        let isDown = distance > 0
        let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: isDown ? 0.75 : 0.35))
        let travel = abs(distance) + dragLoss
        start.press(
            forDuration: 0.05,
            thenDragTo: start.withOffset(CGVector(dx: 0, dy: isDown ? -travel : travel)),
            withVelocity: abs(distance) > 100 ? .slow : XCUIGestureVelocity(100),
            thenHoldForDuration: 0.3
        )
        Thread.sleep(forTimeInterval: 0.7)
        return travel
    }

    /// Waits for the photo of every card that is mostly in view: the first one,
    /// and the one below it if its middle is above the tab bar.
    private func waitForPhotos(in view: CGRect) -> Bool {
        let cards = photoCards().filter { $0.frame.minY >= view.minY - 1 && $0.frame.midY < view.maxY }
        guard !cards.isEmpty else {
            return giveUp("the photo cards were gone before their photos could be checked")
        }
        for (index, card) in cards.enumerated() {
            guard waitForPhoto(of: card, above: view.maxY, timeout: 30) else {
                return giveUp("photo \(index + 1) of the \(cards.count) in view never loaded, on the card \"\(card.label)\"")
            }
        }
        note("\(cards.count) photos in view have loaded")
        // Fading in comes after the download.
        Thread.sleep(forTimeInterval: 2)
        return true
    }

    /// Waits until the middle of a card holds a picture and not the one colour
    /// of the placeholder. The part that is looked at stays clear of the tab bar
    /// and of the button at the bottom right that starts a session.
    private func waitForPhoto(of card: PhotoCard, above bottom: CGFloat, timeout: TimeInterval) -> Bool {
        let top = card.frame.minY + card.frame.height * 0.35
        let middle = CGRect(
            x: card.frame.minX + card.frame.width * 0.1,
            y: top,
            width: card.frame.width * 0.65,
            height: min(card.frame.minY + card.frame.height * 0.6, bottom - 8) - top
        )
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if let colours = ScreenSample(of: middle, in: app.frame)?.colourCount, colours > 12 {
                return true
            }
            Thread.sleep(forTimeInterval: 1)
        }
        return false
    }

    // MARK: Friends

    /// The Friends tab with "Drinking now" on top, which is only there while a
    /// friend has a live session. Without one the caption would be untrue, and
    /// the data contract asks for exactly two.
    private func openFriends() -> Bool {
        guard openTab(Self.friendsTab, showing: "SocialScreen") else { return false }
        // friendListScreen.drinkingNow
        let wanted = app.descendants(matching: .any)
            .matching(NSPredicate(format: "label IN %@", ["Drinking now · 2", "Právě pijí · 2"]))
            .firstMatch
        guard wanted.waitForExistence(timeout: 30) else {
            let heading = app.descendants(matching: .any)
                .matching(NSPredicate(format: "label BEGINSWITH %@ OR label BEGINSWITH %@", "Drinking now", "Právě pijí"))
                .firstMatch
            let found = (try? heading.snapshot()).map { "\"\($0.label)\"" } ?? "no such heading"
            return giveUp("two friends have to be under \"Drinking now\", but there is \(found); seedDemoLive starts their sessions")
        }
        // Profile pictures load after the rows.
        Thread.sleep(forTimeInterval: 4)
        return true
    }

    /// Add friends opens on "Your code". The QR code is there once the link has
    /// loaded; until then a spinner is in its place.
    private func openInviteCode() -> Bool {
        guard openTab(Self.friendsTab, showing: "SocialScreen") else { return false }
        // socialScreen.addFriends
        guard tapElement(labeled: ["Add friends", "Přidat přátele"]), screen("AddFriendsScreen") else {
            return giveUp("Add friends did not open")
        }
        // inviteCode.qrCodeLabel
        let labels = ["QR code with your invite link", "QR kód s vaším odkazem pro přidání do přátel"]
        guard element(labeled: labels, timeout: 30) != nil else {
            return giveUp("the QR code never showed")
        }
        Thread.sleep(forTimeInterval: 2)
        return true
    }

    // MARK: Statistics

    /// Statistics is a bottom tab whose body is a `react-native-tab-view` with
    /// Overview / Trends / Patterns / Breakdown. The content subtree is
    /// dynamically imported behind `runAfterInteractions`, so the inner tabs
    /// appear a beat after the screen.
    private func openTrends() -> Bool {
        guard openTab(Self.statisticsTab, showing: "Statistics Screen") else { return false }
        // statistics.tabs.trends.label
        guard tapElement(labeled: ["Trends", "Trendy"], timeout: 25) else {
            return giveUp("the Trends tab was not found")
        }
        // statistics.tabs.trends.weeklyTrend.title, which only Trends has
        guard element(labeled: ["Weekly units", "Týdenní jednotky"], timeout: 25) != nil else {
            return giveUp("Trends never showed its first chart")
        }
        // Give the charts a moment to draw before the shutter.
        Thread.sleep(forTimeInterval: 4)
        return true
    }

    // MARK: Theme

    private enum Theme {
        case light, dark

        /// themeScreen.themes, as the rows are called in either language
        var rowTitles: [String] {
            self == .light ? ["Light", "Světlý"] : ["Dark", "Tmavý"]
        }

        /// Whether the empty margin of a screen is this bright in the theme. The
        /// backgrounds are at 1.0 and 0.07. What lies between is neither, such
        /// as a screen that is dimmed behind something.
        func matches(_ brightness: Double) -> Bool {
            self == .light ? brightness > 0.7 : brightness < 0.3
        }
    }

    /// The calendar in the account's own palette, in the dark theme.
    ///
    /// Not the Session colors screen itself: the sample week on it has a 12-unit
    /// and a 20-unit day, and it stays pinned above the palettes however far
    /// they are scrolled (`stickyHeaderIndices` in ColorPaletteScreen).
    private func openDarkCalendar() -> Bool {
        pickTheme(.dark) && openCalendar()
    }

    /// Makes sure that the account is in the light theme, and ends on Home.
    private func putOnTheLightTheme() -> Bool {
        guard openTab(Self.homeTab, showing: "Home Screen") else { return false }
        Thread.sleep(forTimeInterval: 1)
        if let brightness = brightnessOfTheMargin(), Theme.light.matches(brightness) {
            return true
        }
        note("Home isn't in the light theme; picking it")
        guard pickTheme(.light), openTab(Self.homeTab, showing: "Home Screen") else { return false }
        Thread.sleep(forTimeInterval: 1)
        let brightness = brightnessOfTheMargin()
        guard let brightness, Theme.light.matches(brightness) else {
            return giveUp("Home isn't in the light theme after picking it (brightness \(brightness.map(inShort) ?? "unreadable") of 1)")
        }
        return true
    }

    /// Settings -> Preferences -> Theme. Picking one goes back to Preferences by
    /// itself. It's saved on the account, not on the device.
    private func pickTheme(_ theme: Theme) -> Bool {
        guard openSettings() else { return false }
        // common.preferences
        guard tapElement(labeled: ["Preferences", "Předvolby"]), screen("Preferences Screen") else {
            return giveUp("Preferences did not open, so the \(theme) theme could not be picked")
        }
        // themeScreen.theme
        guard tapElement(labeled: ["Theme", "Motiv"]), screen("ThemeScreen") else {
            return giveUp("the list of themes did not open, so the \(theme) theme could not be picked")
        }
        guard tapElement(labeled: theme.rowTitles), screen("Preferences Screen") else {
            return giveUp("the \(theme) theme could not be picked from the list")
        }
        return true
    }

    private func inShort(_ brightness: Double) -> String {
        String(format: "%.2f", brightness)
    }

    /// How bright the screen is in its left margin, which nothing is drawn on in
    /// any of the shots: from 0 (black) to 1 (white).
    private func brightnessOfTheMargin() -> Double? {
        let window = app.frame
        let margin = CGRect(x: 2, y: window.height * 0.4, width: 10, height: window.height * 0.2)
        return ScreenSample(of: margin, in: window)?.brightness
    }

    // MARK: Live session

    /// The live session with two beers in it. A second try goes on with the
    /// session that the first one started.
    private func openLiveSession() -> Bool {
        if !(didStartSession && screen("Live Session Screen", timeout: 1)) {
            let card = identified("live-session-card")
            if didStartSession, openTab(Self.homeTab, showing: "Home Screen"), card.waitForExistence(timeout: 3) {
                tap(card)
            } else {
                guard startSession() else { return false }
                didStartSession = true
            }
        }
        guard screen("Live Session Screen", timeout: 25) else {
            return giveUp("the live session never opened")
        }
        answerLocationPrompt(timeout: 5)
        return logBeersForTheShot()
    }

    /// A live session starts from the Home FAB, not from a tab: tap the FAB,
    /// then the "Live" entry in the popover it opens.
    private func startSession() -> Bool {
        guard openTopOfHome() else { return false }
        // startSession.newSessionExplained
        guard tapElement(labeled: [
            "Start a session (Floating action)",
            "Spustit relaci (plovoucí tlačítko)",
        ]) else {
            return giveUp("start-session FAB not found on Home")
        }
        // drinkingSession.live.title
        guard tapElement(labeled: ["Live", "Živá"]) else {
            return giveUp("Live entry not found in the start-session popover")
        }
        return true
    }

    /// The shot is captioned "Add a drink", so it has to show some: two beers,
    /// within the volumes the demo-account data contract calls for (see
    /// scripts/store-screenshots.config.mjs).
    ///
    /// Drinks are added with one button, which logs what the wheel is turned to
    /// (AddDrinkPanel). The wheel starts on the drink the account has most, so
    /// it's turned to beer first if that isn't it.
    private func logBeersForTheShot() -> Bool {
        let add = identified("session-add-drink")
        guard add.waitForExistence(timeout: 15) else {
            return giveUp("the button that adds a drink was not found")
        }
        waitUntilHittable(add, timeout: 5)
        // liveSessionScreen.addDrinkWithServing, "Add Beer, 500 ml, 5%"
        let says = { () -> String in (try? add.snapshot())?.label ?? "" }
        let addsBeer = { () -> Bool in
            let label = says().lowercased()
            return label.hasPrefix("add beer,") || label.hasPrefix("přidat pivo,")
        }
        for _ in 1...3 where !addsBeer() {
            tap(identified("drink-wheel-row-beer"))
            Thread.sleep(forTimeInterval: 1)
        }
        guard addsBeer() else {
            return giveUp("the wheel could not be turned to beer; the button says \"\(says())\"")
        }
        for _ in 1...2 where beersInTheSession() < 2 {
            let before = beersInTheSession()
            tap(add)
            // Wait until it counts, so that a slow one isn't logged twice.
            let deadline = Date().addingTimeInterval(8)
            while beersInTheSession() == before && Date() < deadline {
                usleep(250_000)
            }
        }
        let beers = beersInTheSession()
        guard beers == 2 else {
            return giveUp("the session holds \(beers) beers instead of 2")
        }
        // The row of the drink just added is lit up for a moment.
        Thread.sleep(forTimeInterval: 3)
        return true
    }

    /// The number at the end of "Beer x2" (SessionSummaryRow). Without a beer
    /// there is no such element.
    private func beersInTheSession() -> Int {
        let tally = identified("session-tally-beer")
        guard tally.exists, let label = (try? tally.snapshot())?.label else { return 0 }
        return Int(String(label.reversed().prefix { $0.isNumber }.reversed())) ?? 0
    }
}

/// A part of what is on screen, scaled down to a few pixels. It answers what the
/// accessibility tree can't: whether a photo has loaded, and which theme is on.
private struct ScreenSample {
    private static let side = 32

    private let bytes: [UInt8]

    /// - Parameters:
    ///   - area: The part to read, in points
    ///   - window: The whole screen, in points
    init?(of area: CGRect, in window: CGRect) {
        guard let image = XCUIScreen.main.screenshot().image.cgImage else { return nil }
        self.init(of: area, in: window, from: image)
    }

    init?(of area: CGRect, in window: CGRect, from image: CGImage) {
        guard window.width > 0 else { return nil }
        let scale = CGFloat(image.width) / window.width
        let pixels = area.applying(CGAffineTransform(scaleX: scale, y: scale)).integral
        guard let part = image.cropping(to: pixels) else { return nil }

        let side = Self.side
        var bytes = [UInt8](repeating: 0, count: side * side * 4)
        let isDrawn = bytes.withUnsafeMutableBytes { buffer -> Bool in
            guard let context = CGContext(
                data: buffer.baseAddress,
                width: side,
                height: side,
                bitsPerComponent: 8,
                bytesPerRow: side * 4,
                space: CGColorSpaceCreateDeviceRGB(),
                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
            ) else {
                return false
            }
            context.interpolationQuality = .none
            context.draw(part, in: CGRect(x: 0, y: 0, width: side, height: side))
            return true
        }
        guard isDrawn else { return nil }
        self.bytes = bytes
    }

    /// From 0 (black) to 1 (white).
    var brightness: Double {
        var sum = 0
        for start in stride(from: 0, to: bytes.count, by: 4) {
            sum += Int(bytes[start]) + Int(bytes[start + 1]) + Int(bytes[start + 2])
        }
        return Double(sum) / Double(bytes.count / 4 * 3 * 255)
    }

    /// How many clearly different colours there are.
    var colourCount: Int {
        var colours = Set<Int>()
        for start in stride(from: 0, to: bytes.count, by: 4) {
            let (red, green, blue) = (Int(bytes[start]) / 32, Int(bytes[start + 1]) / 32, Int(bytes[start + 2]) / 32)
            colours.insert(red * 64 + green * 8 + blue)
        }
        return colours.count
    }
}
