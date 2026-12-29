import AppKit
import Core
import UserNotifications
import os

/// The system's notifications. They can deny a request, once the Mac is
/// unlocked, and never allow one.
final class Notifier: NSObject {
    var isOnScreen: (Alert) -> Bool = { _ in false }
    var onOpen: (Alert) -> Void = { _ in }
    var onDeny: (Alert, _ reason: String) -> Void = { _, _ in }
    /// Whether the system shows no alerts: they are turned off, or not allowed yet.
    var onPermission: (_ isOff: Bool) -> Void = { _ in }

    private static let drafted = "request"
    private static let asked = "request-with-reason"
    private static let deny = "deny"
    private static let sayWhy = "say-why"

    private let log = Logger(subsystem: Bundle.main.bundleIdentifier ?? "app", category: "alerts")
    private let center = UNUserNotificationCenter.current()

    override init() {
        super.init()
        center.delegate = self
        let deny = UNNotificationAction(
            identifier: Self.deny, title: "Deny",
            options: [.authenticationRequired, .destructive])
        let sayWhy = UNTextInputNotificationAction(
            identifier: Self.sayWhy, title: "Deny and Say Why…",
            options: [.authenticationRequired, .destructive],
            textInputButtonTitle: "Deny",
            textInputPlaceholder: "What the agent should do instead")
        center.setNotificationCategories([
            UNNotificationCategory(
                identifier: Self.drafted, actions: [deny], intentIdentifiers: []),
            UNNotificationCategory(
                identifier: Self.asked, actions: [deny, sayWhy], intentIdentifiers: []),
        ])
        // What an earlier run left may be answered by now. What still waits,
        // the server alerts about anew.
        center.removeAllDeliveredNotifications()
    }

    /// The system asks the user the first time, and only then.
    func askPermission() {
        center.requestAuthorization(options: [.alert, .sound]) { [weak self] _, error in
            if let error {
                self?.log.error("may not alert: \(error, privacy: .public)")
            }
            self?.checkPermission()
        }
    }

    func checkPermission() {
        center.getNotificationSettings { [weak self] settings in
            let isOff = ![.authorized, .provisional].contains(settings.authorizationStatus)
            self?.log.info("alerts: \(settings.authorizationStatus.rawValue)")
            DispatchQueue.main.async { self?.onPermission(isOff) }
        }
    }

    func show(_ alert: Alert) {
        let content = UNMutableNotificationContent()
        content.title = alert.title
        content.body = alert.body
        content.sound = alert.sound ? .default : nil
        // The rest goes to the list without a banner.
        content.interruptionLevel = alert.sound ? .active : .passive
        content.userInfo = alert.userInfo
        content.threadIdentifier = alert.agent?.path ?? ""
        switch alert.buttons {
        case .none: break
        case .deny: content.categoryIdentifier = Self.drafted
        case .denyOrReply: content.categoryIdentifier = Self.asked
        }
        center.add(UNNotificationRequest(identifier: alert.id, content: content, trigger: nil)) {
            [log] error in
            if let error { log.error("an alert was not shown: \(error, privacy: .public)") }
        }
    }

    func withdraw(_ id: String) {
        center.removePendingNotificationRequests(withIdentifiers: [id])
        center.removeDeliveredNotifications(withIdentifiers: [id])
    }

    func withdrawAll() {
        center.removeAllDeliveredNotifications()
    }

    /// Says that an answer given in an alert did not count.
    func tell(_ title: String, _ body: String) {
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        center.add(
            UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil))
    }
}

extension Notifier: UNUserNotificationCenterDelegate {
    /// Asked only while the app is active.
    func userNotificationCenter(
        _ center: UNUserNotificationCenter, willPresent notification: UNNotification,
        withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        let alert = Alert(userInfo: notification.request.content.userInfo)
        DispatchQueue.main.async { [self] in
            if let alert, isOnScreen(alert) {
                done([])
            } else {
                done(alert?.sound == false ? [.list] : [.banner, .list, .sound])
            }
        }
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
        withCompletionHandler done: @escaping () -> Void
    ) {
        let alert = Alert(userInfo: response.notification.request.content.userInfo)
        DispatchQueue.main.async { [self] in
            defer { done() }
            guard let alert else {
                NSApp.activate(ignoringOtherApps: true)
                return
            }
            switch response.actionIdentifier {
            case Self.deny:
                onDeny(alert, "")
            case Self.sayWhy:
                onDeny(alert, (response as? UNTextInputNotificationResponse)?.userText ?? "")
            case UNNotificationDefaultActionIdentifier:
                onOpen(alert)
            default:
                break
            }
        }
    }
}
