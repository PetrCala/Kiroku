//
//  GlanceStoreTests.swift
//  Kiroku Watch AppTests
//
//  The state shared with the widget extension, and the wall around everything
//  that isn't shared. These run inside the watch app, with the app's own
//  entitlements, so they need a build that is signed, if only ad hoc.
//

import Security
import XCTest
@testable import Kiroku_Watch_App

final class GlanceStoreTests: XCTestCase {
    private let store = GlanceStore.shared
    private let privateService = "cz.kiroku.watch.tests.private"

    private let state = GlanceState(
        canLog: true,
        live: GlanceState.Live(
            startedAt: Date(timeIntervalSince1970: 1_800_000_000),
            unitsFigure: "4.5",
            unitsWord: "units",
            scaleStep: 1,
            scaleColor: "#FFD21F"
        ),
        next: GlanceState.Drink(key: .smallBeer, name: "Small Beer")
    )

    override func setUpWithError() throws {
        clear()
    }

    override func tearDownWithError() throws {
        clear()
    }

    private func clear() {
        store.clear()
        CredentialStore.clear()
        SecItemDelete(privateItem as CFDictionary)
    }

    // MARK: - What is shared

    func testBuildNamesTheSharedGroup() throws {
        let group = try XCTUnwrap(store.group)
        let bundleId = try XCTUnwrap(Bundle.main.bundleIdentifier)

        XCTAssertTrue(group.hasSuffix("\(bundleId).glance"), group)
        XCTAssertFalse(group.contains("$("), group)
    }

    func testSavedStateComesBackWithTheTimeItWasWritten() {
        let writtenAt = Date(timeIntervalSince1970: 1_800_003_600)

        XCTAssertEqual(store.read(), .empty)
        XCTAssertTrue(store.save(state, at: writtenAt))
        XCTAssertEqual(store.read(), .found(GlanceRecord(state: state, writtenAt: writtenAt)))
    }

    func testLaterStateReplacesTheEarlierOne() {
        store.save(state)
        XCTAssertTrue(store.save(.launcher))

        XCTAssertEqual(store.load()?.state, .launcher)
    }

    // MARK: - What can go wrong

    /// Without a name the keychain would fall back to the app's own group, where
    /// the credential is.
    func testBuildWithoutAGroupStoresNothing() {
        for group in [nil, ""] {
            let store = GlanceStore(group: group)

            XCTAssertFalse(store.save(state))
            XCTAssertEqual(store.read(), .unreadable)
            XCTAssertNil(store.load())
        }
    }

    /// A group the app isn't entitled to is refused, which is also what makes
    /// the tests below mean something.
    func testGroupOutsideTheEntitlementsIsRefused() {
        let store = GlanceStore(group: "com.kiroku.somebody.else")

        XCTAssertFalse(store.save(state))
        XCTAssertNil(store.load())
    }

    func testRecordThisBuildCannotReadIsALauncher() throws {
        var item = try sharedGroupQuery()
        item[kSecAttrService as String] = "cz.kiroku.watch.glance"
        item[kSecAttrAccount as String] = "state"
        item[kSecValueData as String] = Data("{}".utf8)
        XCTAssertEqual(SecItemAdd(item as CFDictionary, nil), errSecSuccess)

        XCTAssertEqual(store.read(), .unreadable)
        XCTAssertNil(store.load())
    }

    // MARK: - What must stay out of the extension's reach

    /// Stands for anything the app keeps in the keychain without naming a group,
    /// whoever adds it. The extension is entitled to the shared group and to
    /// nothing else, so what can't be found through that group it can't read.
    func testItemSavedWithoutAGroupIsNotInTheSharedGroup() throws {
        var item = privateItem
        item[kSecValueData as String] = Data("secret".utf8)
        XCTAssertEqual(SecItemAdd(item as CFDictionary, nil), errSecSuccess)

        var throughSharedGroup = try sharedGroupQuery()
        throughSharedGroup[kSecAttrService as String] = privateService
        XCTAssertEqual(SecItemCopyMatching(throughSharedGroup as CFDictionary, nil), errSecItemNotFound)

        // It is there, in the app's own group: the first one in the app's
        // entitlements, where the keychain puts what names none.
        var found: CFTypeRef?
        var query = privateItem
        query[kSecReturnAttributes as String] = true
        XCTAssertEqual(SecItemCopyMatching(query as CFDictionary, &found), errSecSuccess)
        let group = try XCTUnwrap((found as? [String: Any])?[kSecAttrAccessGroup as String] as? String)
        let bundleId = try XCTUnwrap(Bundle.main.bundleIdentifier)
        XCTAssertNotEqual(group, store.group)
        XCTAssertTrue(group.hasSuffix(bundleId), group)
    }

    /// With a credential stored, everything the shared group holds is the state.
    func testSharedGroupHoldsTheStateAndNothingElse() throws {
        CredentialStore.save(StoredCredential(idToken: "token", uid: "uid", expiresAt: 0, apiEnv: "dev"))
        XCTAssertNotNil(CredentialStore.load())
        store.save(state)

        var query = try sharedGroupQuery()
        query[kSecMatchLimit as String] = kSecMatchLimitAll
        query[kSecReturnAttributes as String] = true
        var found: CFTypeRef?
        XCTAssertEqual(SecItemCopyMatching(query as CFDictionary, &found), errSecSuccess)
        let services = (found as? [[String: Any]])?.map { $0[kSecAttrService as String] as? String }
        XCTAssertEqual(services, ["cz.kiroku.watch.glance"])
    }

    private var privateItem: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: privateService,
            kSecAttrAccount as String: "item",
        ]
    }

    private func sharedGroupQuery() throws -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrAccessGroup as String: try XCTUnwrap(store.group),
        ]
    }
}
