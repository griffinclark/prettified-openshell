/// What the menu bar shows.
public struct MenuState: Equatable {
    /// How many wait, next to the icon. Empty for none, and when nobody knows.
    public let badge: String
    public let headline: String
    public let items: [Item]
    /// The entry for the requests that do not fit.
    public let more: String?
    /// Requests may be waiting without anyone hearing of them.
    public let isProblem: Bool

    private static let mostItems = 8

    /// Nil is a server that has not said anything yet.
    public init(_ status: Status?) {
        guard let status else {
            self.init(headline: "Starting…")
            return
        }
        guard status.connected else {
            self.init(headline: "Can’t Reach OpenShell", isProblem: true)
            return
        }
        guard status.waiting > 0 else {
            self.init(headline: "No Requests Waiting")
            return
        }
        let shown = Array(status.items.prefix(Self.mostItems))
        let rest = status.waiting - shown.count
        self.init(
            badge: String(status.waiting),
            headline: status.waiting == 1 ? "1 Request Waiting" : "\(status.waiting) Requests Waiting",
            items: shown,
            more: rest > 0 ? "\(rest) More…" : nil)
    }

    private init(
        badge: String = "", headline: String, items: [Item] = [], more: String? = nil,
        isProblem: Bool = false
    ) {
        self.badge = badge
        self.headline = headline
        self.items = items
        self.more = more
        self.isProblem = isProblem
    }
}
