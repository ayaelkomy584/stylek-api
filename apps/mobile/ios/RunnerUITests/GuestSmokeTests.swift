import XCTest

/// The guest walk on a simulator, against production.
///
/// This is a runtime test, not a screenshot script. Every screen is asserted
/// before it is photographed, so a screen that fails to load fails the test
/// rather than producing a pretty picture of the wrong thing. The pictures are
/// the by-product: written as attachments and as files under the runner's
/// Documents folder, where the workflow collects them.
///
/// It only walks what a guest can do. Signing in needs a code sent to a phone,
/// which is not something a test can do honestly, and that walk happens on a
/// real phone once the app is on TestFlight.
final class GuestSmokeTests: XCTestCase {
    private let bundleId = "com.stylek.app"
    private var shots: URL!

    override func setUpWithError() throws {
        // One failure is enough: the screen that broke is the finding, and a
        // later failure in the same run only muddies which one it was.
        continueAfterFailure = false
        let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        shots = docs.appendingPathComponent("uitest-shots", isDirectory: true)
        try? FileManager.default.createDirectory(at: shots, withIntermediateDirectories: true)
    }

    /// A failed walk leaves a picture of where it stopped. The assertions come
    /// first everywhere else; this is only the evidence for the one that failed.
    override func tearDownWithError() throws {
        if testRun?.hasSucceeded == false {
            shot("99-stopped-here")
        }
    }

    // MARK: - helpers

    /// One element by its accessibility label, whatever kind it is. Flutter
    /// exposes the Arabic copy as the label, so the label is the test.
    ///
    /// Exact first, then a substring: a tab's label comes back with more than
    /// the word on it, and an exact match finds nothing on a screen that is
    /// plainly there. The substring match is a superset, so waiting on it is
    /// still a real wait.
    private func el(_ app: XCUIApplication, _ label: String) -> XCUIElement {
        let exact = app.descendants(matching: .any)
            .matching(NSPredicate(format: "label == %@", label))
            .firstMatch
        if exact.exists { return exact }
        return app.descendants(matching: .any)
            .matching(NSPredicate(format: "label CONTAINS %@", label))
            .firstMatch
    }

    /// The first of several labels to appear. A guest screen has more than one
    /// honest state: bookings is an empty list when there is a session and a
    /// sign-in prompt when there is not, and both mean the screen loaded.
    @discardableResult
    private func waitAny(_ app: XCUIApplication, _ labels: [String],
                         timeout: TimeInterval) -> String? {
        let deadline = Date().addingTimeInterval(timeout)
        repeat {
            for label in labels where el(app, label).exists {
                return label
            }
            usleep(400_000)
        } while Date() < deadline
        return nil
    }

    private func shot(_ name: String) {
        let image = XCUIScreen.main.screenshot()
        let attachment = XCTAttachment(screenshot: image)
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
        if let data = image.pngRepresentation as Data? {
            try? data.write(to: shots.appendingPathComponent("shot-\(name).png"))
        }
    }

    /// A permission alert belongs to SpringBoard, not to the app, and it would
    /// sit on top of every later tap.
    private func dismissSystemAlert(_ app: XCUIApplication) {
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        guard springboard.alerts.count > 0 else { return }
        for label in ["Allow While Using App", "Allow Once", "Allow", "OK",
                      "السماح", "اسمح", "Don't Allow"] {
            let button = springboard.alerts.buttons[label]
            if button.exists {
                button.tap()
                return
            }
        }
        app.tap()
    }

    /// The guest sign-in prompt is a sheet over the page; the tab bar behind it
    /// cannot be tapped until it is gone. Tapping the dimmed area above it is
    /// what a person does.
    private func dismissSheet(_ app: XCUIApplication, _ label: String) {
        guard el(app, label).exists else { return }
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.12)).tap()
        let gone = XCTNSPredicateExpectation(
            predicate: NSPredicate(format: "exists == false"), object: el(app, label))
        _ = XCTWaiter().wait(for: [gone], timeout: 10)
    }

    // MARK: - the walk

    func testGuestWalk() throws {
        let app = XCUIApplication(bundleIdentifier: bundleId)
        // Attach to the copy the workflow already launched rather than starting
        // a fresh one: launched from here the app stayed on its boot spinner
        // for three minutes while the same build reached the sheet in eight
        // seconds when simctl started it. If it is not running, launch it.
        app.activate()

        // 1. First open: the announcement sheet, which is what a fresh install
        //    shows because there is no session yet.
        // Generous on purpose: the sheet's own copy is drawn from the plans
        // request, and the free host can be cold on the first call of the day.
        let sheetTitle = el(app, "اشترك في ستايلك")
        if !sheetTitle.waitForExistence(timeout: 45) {
            // Still nothing: stop it and start it again from here, once, and
            // photograph the second attempt's first seconds so the difference
            // between the two launches is on record.
            shot("00-second-launch")
            app.terminate()
            app.launch()
            _ = sheetTitle.waitForExistence(timeout: 120)
        }
        XCTAssertTrue(sheetTitle.exists, "the first-open sheet never appeared")
        shot("01-first-open-plans")

        let browse = el(app, "اتفرج الأول")
        XCTAssertTrue(browse.waitForExistence(timeout: 20),
                      "the sheet has no browse-first button")
        browse.tap()
        dismissSystemAlert(app)

        // 2. Home, behind the sheet. The tab bar is the proof the shell loaded.
        let homeTab = el(app, "الرئيسية")
        XCTAssertTrue(homeTab.waitForExistence(timeout: 60),
                      "the home did not load after the sheet was dismissed")
        XCTAssertFalse(sheetTitle.waitForExistence(timeout: 2),
                       "the sheet is still up after tapping browse-first")
        shot("02-home")

        // 3. Bookings. A guest meets the sign-in prompt here rather than an
        //    empty list, and either one means the screen loaded.
        let prompt = "اعمل حساب عشان تحجز وتحفظ مراكزك المفضلة"
        let bookingsTab = el(app, "حجوزاتي")
        XCTAssertTrue(bookingsTab.waitForExistence(timeout: 10),
                      "the bookings tab is missing from the bar")
        bookingsTab.tap()
        XCTAssertNotNil(waitAny(app, [prompt, "لسه مفيش حجوزات"], timeout: 45),
                        "the bookings screen showed neither the sign-in prompt nor its empty state")
        shot("03-bookings")
        dismissSheet(app, prompt)

        // 4. Favourites, the same shape.
        let favoritesTab = el(app, "المفضلة")
        XCTAssertTrue(favoritesTab.waitForExistence(timeout: 10),
                      "the favourites tab is missing from the bar")
        favoritesTab.tap()
        XCTAssertNotNil(waitAny(app, [prompt, "لسه مضفتش أي مركز للمفضلة"], timeout: 45),
                        "the favourites screen showed neither the sign-in prompt nor its empty state")
        shot("04-favorites")
        dismissSheet(app, prompt)

        // 5. Account, as a guest: the profile block says it appears after
        //    signing in, which is the honest guest state.
        let accountTab = el(app, "حسابي")
        XCTAssertTrue(accountTab.waitForExistence(timeout: 10),
                      "the account tab is missing from the bar")
        accountTab.tap()
        XCTAssertNotNil(waitAny(app, ["بيانات الحساب", prompt], timeout: 45),
                        "the account screen did not load")
        shot("05-account")
        dismissSheet(app, prompt)

        // 6. Discover, reached the way a person reaches it: the search row on
        //    the home.
        homeTab.tap()
        XCTAssertTrue(homeTab.waitForExistence(timeout: 20), "the home did not come back")
        let searchRow = el(app, "ابحث عن مركز أو خدمة")
        XCTAssertTrue(searchRow.waitForExistence(timeout: 40),
                      "the search row is missing on the home")
        searchRow.tap()
        let sortLabel = el(app, "ترتيب:")
        XCTAssertTrue(sortLabel.waitForExistence(timeout: 60),
                      "the discover screen did not load")
        shot("06-discover")

        // 7. A centre page, if production has one to open. There is no public
        //    centre today, so the empty result is the screen, and the test says
        //    so instead of failing on something the product does not have yet.
        let count = app.staticTexts
            .matching(NSPredicate(format: "label ENDSWITH %@", "نتيجة"))
            .firstMatch
        var opened = false
        if count.waitForExistence(timeout: 20), !count.label.hasPrefix("0") {
            let card = app.cells.firstMatch
            if card.waitForExistence(timeout: 10) {
                card.tap()
                opened = true
            }
        }
        if opened {
            XCTAssertFalse(sortLabel.waitForExistence(timeout: 5),
                           "tapping a centre left the discover screen up")
            shot("07-centre")
        } else {
            shot("07-discover-no-centres")
        }
    }
}
