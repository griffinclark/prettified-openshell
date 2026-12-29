import AppKit
import Core

/// The icon in the menu bar: how many requests wait, and which.
final class MenuBar: NSObject, NSMenuDelegate {
    struct Actions {
        /// Opens the window, on a page when one is named.
        let open: (String?) -> Void
        let stopShell: () -> Void
        let openNotificationSettings: () -> Void
    }

    var status: Status? {
        didSet { showIcon() }
    }
    var shellIsOn = false {
        didSet { showIcon() }
    }
    var alertsAreOff = false
    /// What keeps the server from starting.
    var failure: String? {
        didSet { showIcon() }
    }

    private let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    private let actions: Actions

    init(_ actions: Actions) {
        self.actions = actions
        super.init()
        let menu = NSMenu()
        menu.delegate = self
        menu.autoenablesItems = false
        item.menu = menu
        item.button?.imagePosition = .imageLeading
        showIcon()
    }

    private var state: MenuState { MenuState(status) }

    private func showIcon() {
        let isProblem = failure != nil || state.isProblem
        let text = failure == nil ? state.headline : "OpenShell Did Not Start"
        let image = NSImage(
            systemSymbolName: isProblem ? "exclamationmark.triangle" : "shippingbox",
            accessibilityDescription: text)
        image?.isTemplate = true
        item.button?.image = image
        item.button?.title = failure == nil ? state.badge : ""
        item.button?.toolTip = "Prettified Openshell: \(text)"
        item.button?.setAccessibilityLabel("Prettified Openshell, \(text)")
    }

    func menuNeedsUpdate(_ menu: NSMenu) {
        menu.removeAllItems()
        let state = state
        note(failure == nil ? state.headline : "OpenShell Did Not Start", in: menu)
        if let reason = failure ?? status?.error {
            note(reason, in: menu, isSmall: true)
        }
        for item in failure == nil ? state.items : [] {
            let entry = add(item.title, to: menu) { [actions] in actions.open(item.agent.path) }
            describe(entry, item.detail)
        }
        if failure == nil, let more = state.more {
            add(more, to: menu) { [actions] in actions.open("/proposals") }
        }
        menu.addItem(.separator())
        add("Open Prettified Openshell", to: menu) { [actions] in actions.open(nil) }
        if shellIsOn {
            add("Turn Off the Shell for This Mac", to: menu, do: actions.stopShell)
        }
        if alertsAreOff {
            add("Turn On Alerts in System Settings…", to: menu, do: actions.openNotificationSettings)
        }
        let login = add("Open at Login", to: menu) { LoginItem.isOn.toggle() }
        login.state = LoginItem.isOn ? .on : .off
        menu.addItem(.separator())
        let quit = NSMenuItem(
            title: "Quit Prettified Openshell", action: #selector(NSApplication.terminate),
            keyEquivalent: "q")
        menu.addItem(quit)
    }

    private func note(_ text: String, in menu: NSMenu, isSmall: Bool = false) {
        let entry = NSMenuItem(title: text, action: nil, keyEquivalent: "")
        entry.isEnabled = false
        if isSmall {
            // An error can be long, and a menu is as wide as its longest line.
            let short = text.count > 70 ? text.prefix(69) + "…" : Substring(text)
            entry.attributedTitle = NSAttributedString(
                string: String(short), attributes: [.font: NSFont.menuFont(ofSize: 11)])
            entry.toolTip = text
        }
        menu.addItem(entry)
    }

    private func describe(_ entry: NSMenuItem, _ detail: String) {
        if #available(macOS 14.4, *) {
            entry.subtitle = detail
        } else {
            entry.title += " (\(detail))"
        }
    }

    @discardableResult
    private func add(_ title: String, to menu: NSMenu, do action: @escaping () -> Void) -> NSMenuItem {
        let entry = NSMenuItem(title: title, action: #selector(run), keyEquivalent: "")
        entry.target = self
        entry.representedObject = action
        menu.addItem(entry)
        return entry
    }

    @objc private func run(_ entry: NSMenuItem) {
        (entry.representedObject as? () -> Void)?()
    }
}
