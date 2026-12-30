import XCTest

/// Starts the app in a state with fixed data (`Fixtures/Fixture.swift`) and
/// finds things by identifier, so that a test holds in every language.
@MainActor
class WatchUITestCase: XCTestCase {
    let app = XCUIApplication()

    override func setUp() async throws {
        continueAfterFailure = false
    }

    enum Variant {
        case czech
        case largestText
        case oceanPalette
        case alwaysOn

        var arguments: [String] {
            switch self {
            case .czech: return ["-KirokuLanguage", "cs"]
            case .largestText: return ["-KirokuTextSize", "accessibility3"]
            case .oceanPalette: return ["-KirokuPalette", "ocean"]
            case .alwaysOn: return ["-KirokuAlwaysOn", "1"]
            }
        }
    }

    func launch(_ fixture: String, _ variants: Variant...) {
        app.launchArguments = ["-KirokuFixture", fixture] + variants.flatMap(\.arguments)
        app.launch()
    }

    func element(_ identifier: String) -> XCUIElement {
        app.descendants(matching: .any)[identifier].firstMatch
    }

    @discardableResult
    func expect(_ identifier: String, file: StaticString = #filePath, line: UInt = #line) -> XCUIElement {
        let element = element(identifier)
        XCTAssertTrue(element.waitForExistence(timeout: 15), "no \(identifier)", file: file, line: line)
        return element
    }

    func expectGone(_ identifier: String, file: StaticString = #filePath, line: UInt = #line) {
        waitUntil("\(identifier) is still there", file: file, line: line) { !self.element(identifier).exists }
    }

    func tap(_ identifier: String, file: StaticString = #filePath, line: UInt = #line) {
        expect(identifier, file: file, line: line).tap()
    }

    func waitUntil(
        _ failure: String,
        timeout: TimeInterval = 10,
        file: StaticString = #filePath,
        line: UInt = #line,
        _ condition: () -> Bool
    ) {
        let deadline = Date().addingTimeInterval(timeout)
        while !condition(), Date() < deadline {
            RunLoop.current.run(until: Date().addingTimeInterval(0.1))
        }
        XCTAssertTrue(condition(), failure, file: file, line: line)
    }

    /// A picture of the watch as it is now, once it stands still.
    func shoot(_ name: String) {
        RunLoop.current.run(until: Date().addingTimeInterval(0.6))
        let picture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        picture.name = name
        picture.lifetime = .keepAlways
        add(picture)
    }

    /// The units as the screen has them. They change with every drink.
    var units: String { expect("units").label }

    /// The drink in the middle and its serving.
    var drink: String { expect("wheel").value as? String ?? "" }

    /// Scroll down in small steps until it's about in the middle. A list has no
    /// rows for what is far from the screen.
    func scrollTo(_ identifier: String, file: StaticString = #filePath, line: UInt = #line) {
        let element = element(identifier)
        func isInTheMiddle() -> Bool {
            element.exists && abs(element.frame.midY - app.frame.midY) < app.frame.height / 4
        }
        for _ in 0..<12 where !isInTheMiddle() {
            let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7))
            let to = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
            from.press(forDuration: 0.05, thenDragTo: to, withVelocity: .slow, thenHoldForDuration: 0.1)
        }
        XCTAssertTrue(isInTheMiddle(), "\(identifier) isn't on the screen", file: file, line: line)
    }

    func openDetails() {
        expect("wheel").swipeLeft()
        expect("session")
    }
}
