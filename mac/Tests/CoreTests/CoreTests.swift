import XCTest

@testable import Core

final class MessageTests: XCTestCase {
    private func read(_ json: String) -> ServerMessage? {
        ServerMessage(line: Data(json.utf8))
    }

    func testReadsWhatTheServerSays() {
        XCTAssertEqual(
            read(#"{"type":"ready","url":"http://127.0.0.1:5/desktop/open?code=A"}"#),
            .ready(URL(string: "http://127.0.0.1:5/desktop/open?code=A")!))
        XCTAssertEqual(read(#"{"type":"failed","message":"no gateway"}"#), .failed("no gateway"))
        XCTAssertEqual(read(#"{"type":"withdraw","id":"a"}"#), .withdraw("a"))
        XCTAssertEqual(
            read(#"{"type":"result","id":"a","ok":false,"message":"gone"}"#),
            .result(Result(id: "a", ok: false, message: "gone")))
        XCTAssertEqual(
            read(
                #"{"type":"alert","id":"i","title":"T","body":"B","workspace":"w","sandbox":"s","requestId":"r","canReply":true,"count":1,"sound":true}"#
            ),
            .alert(
                Alert(
                    id: "i", title: "T", body: "B", workspace: "w", sandbox: "s", requestId: "r",
                    canReply: true, count: 1, sound: true)))
    }

    func testReadsAStatusWithItsRequests() {
        let status = read(
            #"{"type":"status","place":"This Mac","connected":true,"waiting":1,"items":[{"workspace":"w","sandbox":"s","requestId":"r","title":"T","detail":"D"}]}"#
        )
        XCTAssertEqual(
            status,
            .status(
                Status(
                    place: "This Mac", connected: true, error: nil, waiting: 1,
                    items: [
                        Item(workspace: "w", sandbox: "s", requestId: "r", title: "T", detail: "D")
                    ])))
    }

    func testSkipsWhatItDoesNotKnow() {
        XCTAssertNil(read(#"{"type":"news"}"#))
        XCTAssertNil(read("not json"))
        XCTAssertNil(read(#"{"type":"ready","url":"http://evil.example/"}"#))
    }

    func testWritesOneLineForEachMessage() throws {
        let line = AppMessage.deny(
            id: "1", workspace: "w", sandbox: "s", requestId: "r", reason: "a\nb"
        ).line
        XCTAssertEqual(line.last, 10)
        XCTAssertEqual(line.filter { $0 == 10 }.count, 1)
        let sent = try XCTUnwrap(
            JSONSerialization.jsonObject(with: line) as? [String: String])
        XCTAssertEqual(
            sent,
            [
                "type": "deny", "id": "1", "workspace": "w", "sandbox": "s", "requestId": "r",
                "reason": "a\nb",
            ])
        XCTAssertEqual(
            String(decoding: AppMessage.shell(allowed: true).line, as: UTF8.self),
            "{\"allowed\":true,\"type\":\"shell\"}\n")
    }
}

final class LinesTests: XCTestCase {
    func testPutsLinesTogetherFromPieces() {
        var lines = Lines()
        XCTAssertEqual(lines.add(Data("ab".utf8)), [])
        XCTAssertEqual(
            lines.add(Data("c\nde\nf".utf8)), [Data("abc".utf8), Data("de".utf8)])
        XCTAssertEqual(lines.add(Data("\n".utf8)), [Data("f".utf8)])
    }
}

final class PageMessageTests: XCTestCase {
    func testReadsWhatThePageSays() {
        XCTAssertEqual(PageMessage(body: ["type": "allow-shell"]), .allowShell)
        XCTAssertEqual(PageMessage(body: ["type": "drag"]), .drag)
        XCTAssertEqual(
            PageMessage(body: ["type": "showing", "workspace": "w", "sandbox": "s"]),
            .showing(Agent(workspace: "w", sandbox: "s")))
        XCTAssertEqual(PageMessage(body: ["type": "showing"]), .showing(nil))
        XCTAssertEqual(PageMessage(body: ["type": "alerts"]), .alerts)
        XCTAssertEqual(PageMessage(body: ["type": "alert-settings"]), .alertSettings)
        XCTAssertNil(PageMessage(body: ["type": "shell", "allowed": true] as [String: Any]))
        XCTAssertNil(PageMessage(body: "drag"))
    }
}

final class AlertTests: XCTestCase {
    private func alert(
        requestId: String? = "r", count: Int = 1, sandbox: String? = "s", canReply: Bool = false
    ) -> Alert {
        Alert(
            id: "i", title: "T", body: "B", workspace: "w", sandbox: sandbox,
            requestId: requestId, canReply: canReply, count: count, sound: true)
    }

    func testOffersAReplyOnlyToAnAgentThatWaits() {
        XCTAssertEqual(alert(canReply: true).buttons, .denyOrReply)
        XCTAssertEqual(alert(canReply: false).buttons, .deny)
        XCTAssertEqual(alert(requestId: nil, count: 3, canReply: true).buttons, .none)
        XCTAssertEqual(alert(sandbox: nil, canReply: true).buttons, .none)
    }

    func testOpensItsAgent() {
        XCTAssertEqual(alert().path, "/workspaces/w/sandboxes/s")
        XCTAssertEqual(
            Alert(
                id: "i", title: "", body: "", workspace: "a b/c", sandbox: "s?x", requestId: nil,
                canReply: false, count: 1, sound: false
            ).path, "/workspaces/a%20b%2Fc/sandboxes/s%3Fx")
    }

    func testOpensEveryRequestWhenItIsAboutSeveralAgents() {
        XCTAssertEqual(alert(requestId: nil, count: 4, sandbox: nil).path, "/proposals")
    }

    func testSurvivesTheTripThroughANotification() {
        XCTAssertEqual(Alert(userInfo: alert().userInfo), alert())
        XCTAssertNil(Alert(userInfo: ["id": "x"]))
    }

    func testStaysQuietOnlyWhileItsAgentIsOnScreen() {
        let shown = Agent(workspace: "w", sandbox: "s")
        XCTAssertFalse(alert().needsBanner(windowInFront: true, showing: shown))
        XCTAssertTrue(alert().needsBanner(windowInFront: false, showing: shown))
        XCTAssertTrue(alert().needsBanner(windowInFront: true, showing: nil))
        XCTAssertTrue(
            alert().needsBanner(
                windowInFront: true, showing: Agent(workspace: "w", sandbox: "other")))
    }
}

final class MenuTests: XCTestCase {
    private func status(
        connected: Bool = true, waiting: Int = 0, error: String? = nil, items: [Item] = []
    ) -> Status {
        Status(
            place: "This Mac", connected: connected, error: error, waiting: waiting, items: items)
    }

    func testSaysHowManyWait() {
        XCTAssertEqual(MenuState(status(waiting: 2)).headline, "2 Requests Waiting")
        XCTAssertEqual(MenuState(status(waiting: 2)).badge, "2")
        XCTAssertEqual(MenuState(status(waiting: 1)).headline, "1 Request Waiting")
        XCTAssertEqual(MenuState(status()).headline, "No Requests Waiting")
        XCTAssertEqual(MenuState(status()).badge, "")
    }

    func testNeverSaysNoneWaitWhenItCannotTell() {
        let lost = MenuState(status(connected: false, waiting: 2, error: "refused"))
        XCTAssertEqual(lost.headline, "Can’t Reach OpenShell")
        XCTAssertEqual(lost.badge, "")
        XCTAssertTrue(lost.isProblem)
        XCTAssertEqual(MenuState(nil).headline, "Starting…")
        XCTAssertFalse(MenuState(nil).isProblem)
    }

    func testListsAFewAndCountsTheRest() {
        let items = (0..<12).map {
            Item(workspace: "w", sandbox: "s\($0)", requestId: "r", title: "T", detail: "D")
        }
        let menu = MenuState(status(waiting: 12, items: items))
        XCTAssertEqual(menu.items.count, 8)
        XCTAssertEqual(menu.more, "4 More…")
        XCTAssertNil(MenuState(status(waiting: 1, items: Array(items.prefix(1)))).more)
    }
}

final class AddressTests: XCTestCase {
    private let base = URL(string: "http://127.0.0.1:5100/desktop/open?code=A")!

    func testKeepsTheWindowOnItsOwnServer() {
        func own(_ url: String) -> Bool { Address(base).owns(URL(string: url)!) }
        XCTAssertTrue(own("http://127.0.0.1:5100/settings"))
        XCTAssertTrue(own("blob:http://127.0.0.1:5100/abc"))
        XCTAssertFalse(own("http://127.0.0.1:5101/settings"))
        XCTAssertFalse(own("http://localhost:5100/"))
        XCTAssertFalse(own("https://127.0.0.1:5100/"))
        XCTAssertFalse(own("blob:http://evil.example/abc"))
        XCTAssertFalse(own("file:///etc/passwd"))
    }

    func testHandsOnlyWebPagesToTheBrowser() {
        XCTAssertTrue(Address.isForBrowser(URL(string: "https://docs.example/")!))
        XCTAssertTrue(Address.isForBrowser(URL(string: "http://docs.example/")!))
        XCTAssertFalse(Address.isForBrowser(URL(string: "file:///Applications/X.app")!))
        XCTAssertFalse(Address.isForBrowser(URL(string: "ssh://host")!))
    }

    func testStartsOnAPage() {
        XCTAssertEqual(
            Address(base).start(at: "/workspaces/a%20b/sandboxes/s?view=files").absoluteString,
            "http://127.0.0.1:5100/desktop/open?code=A&next=/workspaces/a%2520b/sandboxes/s?view%3Dfiles"
        )
        XCTAssertEqual(Address(base).start(at: nil), base)
    }
}

final class RestartTests: XCTestCase {
    func testWaitsLongerAfterEachQuickEnd() {
        var restart = Restart()
        XCTAssertEqual([0, 0, 0, 0, 0, 0].map { restart.delay(afterRunning: $0) }, [1, 2, 4, 8, 16, 30])
        XCTAssertEqual(restart.delay(afterRunning: 120), 1)
    }
}
