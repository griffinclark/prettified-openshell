import AppKit
import Core

final class AppDelegate: NSObject, NSApplicationDelegate {
    private var window: MainWindow!
    private var menuBar: MenuBar!
    private var notifier: Notifier!
    private var server: Server!
    /// Answers given before there was a server to give them to.
    private var unsent: [AppMessage] = []
    private var serverIsUp = false
    /// After a no, a page has to wait before it can ask again.
    private var nextShellQuestion = Date.distantPast

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.mainMenu = mainMenu()

        window = MainWindow()
        window.onAllowShell = { [weak self] in self?.askForShell() }
        window.onAlertSettings = Self.openAlertSettings

        menuBar = MenuBar(
            MenuBar.Actions(
                open: { [weak self] in self?.window.open($0) },
                stopShell: { [weak self] in self?.setShell(false) },
                openNotificationSettings: Self.openAlertSettings))

        notifier = Notifier()
        notifier.isOnScreen = { [weak self] alert in
            guard let window = self?.window else { return false }
            return !alert.needsBanner(windowInFront: window.isInFront, showing: window.showing)
        }
        notifier.onOpen = { [weak self] in self?.window.open($0.path) }
        notifier.onDeny = { [weak self] in self?.deny($0, reason: $1) }
        notifier.onPermission = { [weak self] isOff in
            self?.menuBar.alertsAreOff = isOff
            self?.window.alertsAreOff = isOff
        }

        server = Server(
            onMessage: { [weak self] in self?.heard($0) },
            onEnd: { [weak self] in self?.serverEnded() })
        server.start()

        if !LoginItem.openedTheApp {
            window.open()
        }
        notifier.askPermission()
    }

    func applicationShouldHandleReopen(_ app: NSApplication, hasVisibleWindows: Bool) -> Bool {
        if !hasVisibleWindows {
            window.open()
        }
        return true
    }

    /// The menu bar stays, and so do the alerts.
    func applicationShouldTerminateAfterLastWindowClosed(_ app: NSApplication) -> Bool { false }

    func applicationDidBecomeActive(_ notification: Notification) {
        notifier?.checkPermission()
    }

    func applicationWillTerminate(_ notification: Notification) {
        // Nobody would withdraw them once they are answered.
        notifier.withdrawAll()
        server.stop()
    }

    private static func openAlertSettings() {
        let id = Bundle.main.bundleIdentifier ?? ""
        let settings = "x-apple.systempreferences:com.apple.Notifications-Settings.extension?id=\(id)"
        if let url = URL(string: settings) { NSWorkspace.shared.open(url) }
    }

    private func heard(_ message: ServerMessage) {
        switch message {
        case .ready(let url):
            serverIsUp = true
            menuBar.failure = nil
            window.load(url)
            unsent.forEach { server.send($0) }
            unsent = []
        case .failed(let reason):
            menuBar.failure = reason
            window.say(reason)
        case .status(let status):
            menuBar.status = status
        case .alert(let alert):
            notifier.show(alert)
        case .withdraw(let id):
            notifier.withdraw(id)
        case .result(let result):
            if !result.ok {
                notifier.tell("Your Answer Did Not Count", result.message ?? "")
            }
        }
    }

    private func serverEnded() {
        serverIsUp = false
        // The next one alerts about what still waits.
        notifier.withdrawAll()
        menuBar.status = nil
        menuBar.shellIsOn = false
        if menuBar.failure == nil {
            window.say("Starting again…")
        }
    }

    private func deny(_ alert: Alert, reason: String) {
        guard let agent = alert.agent, let requestId = alert.requestId else { return }
        let message = AppMessage.deny(
            id: alert.id, workspace: agent.workspace, sandbox: agent.sandbox,
            requestId: requestId, reason: reason)
        if !serverIsUp || !server.send(message) {
            unsent.append(message)
        }
    }

    /// A page asks for this, so it must not be what a key meant for the page
    /// or a click in a row of them answers.
    private func askForShell() {
        guard !menuBar.shellIsOn, !window.isAsking, Date() > nextShellQuestion else { return }
        let alert = NSAlert()
        alert.messageText = "Turn On the Shell for This Mac?"
        alert.informativeText =
            "It runs as you, outside every sandbox. It stays on until you quit, or turn it off in the menu bar."
        // Only a click turns it on. Escape cancels.
        alert.addButton(withTitle: "Turn On").keyEquivalent = ""
        alert.addButton(withTitle: "Cancel")
        window.ask(alert) { [weak self] isYes in
            if isYes {
                self?.setShell(true)
            } else {
                self?.nextShellQuestion = Date().addingTimeInterval(1)
            }
        }
    }

    private func setShell(_ isOn: Bool) {
        if server.send(.shell(allowed: isOn)) {
            menuBar.shellIsOn = isOn
        }
    }

    /// The menus the window needs: without Edit there is no copy and paste.
    private func mainMenu() -> NSMenu {
        let bar = NSMenu()
        func add(_ title: String, _ items: [NSMenuItem]) {
            let menu = NSMenu(title: title)
            items.forEach(menu.addItem)
            let entry = NSMenuItem()
            entry.submenu = menu
            bar.addItem(entry)
        }
        func item(
            _ title: String, _ action: String, _ key: String = "",
            _ modifiers: NSEvent.ModifierFlags = .command
        ) -> NSMenuItem {
            let entry = NSMenuItem(title: title, action: Selector(action), keyEquivalent: key)
            entry.keyEquivalentModifierMask = modifiers
            return entry
        }
        add(
            "Prettified Openshell",
            [
                item("About Prettified Openshell", "orderFrontStandardAboutPanel:"),
                .separator(),
                item("Hide Prettified Openshell", "hide:", "h"),
                item("Hide Others", "hideOtherApplications:", "h", [.command, .option]),
                item("Show All", "unhideAllApplications:"),
                .separator(),
                item("Quit Prettified Openshell", "terminate:", "q"),
            ])
        add(
            "Edit",
            [
                item("Undo", "undo:", "z"),
                item("Redo", "redo:", "z", [.command, .shift]),
                .separator(),
                item("Cut", "cut:", "x"),
                item("Copy", "copy:", "c"),
                item("Paste", "paste:", "v"),
                item("Select All", "selectAll:", "a"),
            ])
        add(
            "Window",
            [
                item("Close", "performClose:", "w"),
                item("Minimize", "performMiniaturize:", "m"),
                item("Zoom", "performZoom:"),
                .separator(),
                item("Enter Full Screen", "toggleFullScreen:", "f", [.command, .control]),
                .separator(),
                {
                    let entry = NSMenuItem(
                        title: "Prettified Openshell", action: #selector(showWindow), keyEquivalent: "0")
                    entry.target = self
                    return entry
                }(),
            ])
        return bar
    }

    @objc private func showWindow() { window.open() }
}
