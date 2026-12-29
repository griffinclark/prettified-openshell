import Foundation

/// Where the app's server listens.
public struct Address {
    private let opening: URL

    /// `opening` is the address that opens the window.
    public init(_ opening: URL) {
        self.opening = opening
    }

    /// Whether the window may go there. Anything else is not the app.
    public func owns(_ url: URL) -> Bool {
        if url.scheme == "blob" {
            // A file the page made, for the user to save.
            return URL(string: String(url.absoluteString.dropFirst("blob:".count))).map(owns) ?? false
        }
        return url.scheme == opening.scheme && url.host == opening.host && url.port == opening.port
    }

    /// Whether a link that leads out of the app goes to the browser. Links of
    /// other kinds could start other programs, so they go nowhere.
    public static func isForBrowser(_ url: URL) -> Bool {
        url.scheme == "https" || url.scheme == "http"
    }

    /// The address that opens the window on a page of the app.
    public func start(at path: String?) -> URL {
        guard let path, var parts = URLComponents(url: opening, resolvingAgainstBaseURL: false)
        else { return opening }
        parts.queryItems?.append(URLQueryItem(name: "next", value: path))
        return parts.url ?? opening
    }

    static func escaped(_ name: String) -> String {
        var allowed = CharacterSet.alphanumerics
        allowed.insert(charactersIn: "-._~")
        return name.addingPercentEncoding(withAllowedCharacters: allowed) ?? ""
    }
}
