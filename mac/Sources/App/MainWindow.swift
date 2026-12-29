import AppKit
import Core
import WebKit

/// The window: the app's pages over a backdrop that lets the desktop through.
final class MainWindow: NSObject {
    /// The agent on screen, or nil.
    private(set) var showing: Agent?
    var onAllowShell: () -> Void = {}
    var onAlertSettings: () -> Void = {}
    /// The page tells the user, who may never have seen the system's question.
    var alertsAreOff = false {
        didSet { if alertsAreOff != oldValue { sayWhetherAlertsAreOn() } }
    }

    private let window: NSWindow
    private let web: WKWebView
    private let message = NSTextField(wrappingLabelWithString: "")
    private var address: Address?
    private var pageIsLoaded = false
    /// Where to go once there is a page to go there in.
    private var nextPath: String?

    override init() {
        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 1240, height: 800),
            styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
            backing: .buffered, defer: false)
        let configuration = WKWebViewConfiguration()
        // Kept between starts, for what the page remembers. The way in is not:
        // its cookie ends with the app, and is good for one start of the server.
        configuration.websiteDataStore = .default()
        web = WKWebView(frame: .zero, configuration: configuration)
        super.init()

        // Held by the content controller for as long as the app runs, as this
        // window is.
        configuration.userContentController.add(self, name: "native")
        web.navigationDelegate = self
        web.uiDelegate = self
        web.setValue(false, forKey: "drawsBackground")
        web.isHidden = true

        window.title = "Prettified Openshell"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.appearance = NSAppearance(named: .darkAqua)
        window.isReleasedWhenClosed = false
        window.minSize = NSSize(width: 480, height: 420)
        window.collectionBehavior.insert(.fullScreenPrimary)

        let backdrop = NSVisualEffectView()
        backdrop.material = .underWindowBackground
        backdrop.blendingMode = .behindWindow
        window.contentView = backdrop

        message.alignment = .center
        message.textColor = .secondaryLabelColor
        for view in [web, message] {
            view.translatesAutoresizingMaskIntoConstraints = false
            backdrop.addSubview(view)
        }
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: backdrop.topAnchor),
            web.bottomAnchor.constraint(equalTo: backdrop.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: backdrop.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: backdrop.trailingAnchor),
            message.centerXAnchor.constraint(equalTo: backdrop.centerXAnchor),
            message.centerYAnchor.constraint(equalTo: backdrop.centerYAnchor),
            message.widthAnchor.constraint(lessThanOrEqualToConstant: 420),
        ])
        say("Starting…")
        window.center()
        window.setFrameAutosaveName("main")
    }

    var isInFront: Bool { NSApp.isActive && window.isKeyWindow }

    /// Shows the window, on a page when one is named.
    func open(_ path: String? = nil) {
        NSApp.activate(ignoringOtherApps: true)
        window.makeKeyAndOrderFront(nil)
        guard let path else { return }
        guard pageIsLoaded else {
            nextPath = path
            return
        }
        // Within the page: loading it anew would end every open shell.
        tellPage("native-open", path)
    }

    private func sayWhetherAlertsAreOn() {
        tellPage("native-alerts", alertsAreOff ? "off" : "on")
    }

    private func tellPage(_ event: String, _ detail: String) {
        web.callAsyncJavaScript(
            "window.dispatchEvent(new CustomEvent(event, { detail }))",
            arguments: ["event": event, "detail": detail], in: nil, in: .page)
    }

    /// A server is up, a first one or one after another that ended.
    func load(_ opening: URL) {
        let address = Address(opening)
        self.address = address
        let here = web.url.map { url in
            url.path(percentEncoded: true) + (url.query(percentEncoded: true).map { "?\($0)" } ?? "")
        }
        web.load(URLRequest(url: address.start(at: nextPath ?? here)))
        nextPath = nil
    }

    /// Shows a message in place of the page.
    func say(_ text: String) {
        pageIsLoaded = false
        showing = nil
        message.stringValue = text
        message.isHidden = false
        web.isHidden = true
    }

    /// Whether a question is on the window already.
    var isAsking: Bool { window.attachedSheet != nil }

    func ask(_ alert: NSAlert, then answer: @escaping (Bool) -> Void) {
        alert.beginSheetModal(for: window) { answer($0 == .alertFirstButtonReturn) }
    }
}

extension MainWindow: WKScriptMessageHandler {
    func userContentController(
        _ controller: WKUserContentController, didReceive received: WKScriptMessage
    ) {
        guard received.frameInfo.isMainFrame, let url = received.frameInfo.request.url,
            address?.owns(url) == true, let message = PageMessage(body: received.body)
        else { return }
        switch message {
        case .allowShell:
            onAllowShell()
        case .drag:
            guard let event = NSApp.currentEvent else { return }
            if event.clickCount == 2 {
                window.performZoom(nil)
            } else {
                window.performDrag(with: event)
            }
        case .alerts:
            sayWhetherAlertsAreOn()
        case .alertSettings:
            onAlertSettings()
        case .showing(let agent):
            showing = agent
        }
    }
}

extension MainWindow: WKNavigationDelegate {
    func webView(
        _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = action.request.url, address?.owns(url) == true else {
            if let url = action.request.url, action.navigationType == .linkActivated,
                Address.isForBrowser(url)
            {
                NSWorkspace.shared.open(url)
            }
            decisionHandler(.cancel)
            return
        }
        decisionHandler(action.shouldPerformDownload ? .download : .allow)
    }

    func webView(
        _ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
        decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void
    ) {
        decisionHandler(response.canShowMIMEType ? .allow : .download)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        pageIsLoaded = true
        message.isHidden = true
        web.isHidden = false
        if let nextPath {
            self.nextPath = nil
            open(nextPath)
        }
    }

    func webView(
        _ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
        withError error: Error
    ) {
        // A navigation that a newer one replaced, or that became a download.
        let code = (error as NSError).code
        guard !pageIsLoaded, code != NSURLErrorCancelled, code != 102 else { return }
        say("The page did not load. \(error.localizedDescription)")
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }

    func webView(
        _ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload
    ) {
        download.delegate = self
    }

    func webView(
        _ webView: WKWebView, navigationResponse: WKNavigationResponse,
        didBecome download: WKDownload
    ) {
        download.delegate = self
    }
}

extension MainWindow: WKDownloadDelegate {
    func download(
        _ download: WKDownload, decideDestinationUsing response: URLResponse,
        suggestedFilename: String, completionHandler: @escaping (URL?) -> Void
    ) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedFilename
        panel.beginSheetModal(for: window) { answer in
            guard answer == .OK, let url = panel.url else {
                completionHandler(nil)
                return
            }
            // The panel asked already whether to replace it, and a download
            // does not write over a file.
            try? FileManager.default.removeItem(at: url)
            completionHandler(url)
        }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        guard (error as NSError).code != NSURLErrorCancelled else { return }
        let alert = NSAlert(error: error)
        alert.beginSheetModal(for: window)
    }
}

extension MainWindow: WKUIDelegate {
    // A link to a new window. There is one window, so its page stays, and a
    // page of someone else's goes to the browser.
    func webView(
        _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
        for action: WKNavigationAction, windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if let url = action.request.url {
            if address?.owns(url) == true {
                webView.load(action.request)
            } else if Address.isForBrowser(url) {
                NSWorkspace.shared.open(url)
            }
        }
        return nil
    }

    func webView(
        _ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
        initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void
    ) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.beginSheetModal(for: window) { completionHandler($0 == .OK ? panel.urls : nil) }
    }

    func webView(
        _ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void
    ) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: "OK")
        alert.addButton(withTitle: "Cancel")
        ask(alert, then: completionHandler)
    }
}
