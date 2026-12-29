import AppKit
import ServiceManagement

/// Whether the app opens when the user logs in. Off until they turn it on.
enum LoginItem {
    static var isOn: Bool {
        get { SMAppService.mainApp.status == .enabled }
        set {
            do {
                if newValue {
                    try SMAppService.mainApp.register()
                } else {
                    try SMAppService.mainApp.unregister()
                }
            } catch {
                NSAlert(error: error).runModal()
            }
        }
    }

    /// Whether logging in is what opened the app, now.
    static var openedTheApp: Bool {
        let event = NSAppleEventManager.shared().currentAppleEvent
        return event?.eventID == kAEOpenApplication
            && event?.paramDescriptor(forKeyword: keyAEPropData)?.enumCodeValue
                == keyAELaunchedAsLogInItem
    }
}
