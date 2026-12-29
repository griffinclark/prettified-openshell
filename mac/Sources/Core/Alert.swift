import Foundation

/// An alert about one request for access, or about several of one agent. The
/// server words it and decides when it is due (backend/pkg/live/alerts.go).
public struct Alert: Codable, Equatable {
    /// An alert with the ID of one that is shown takes its place.
    public let id: String
    public let title, body: String
    public let workspace, sandbox: String?
    /// Only of a single request.
    public let requestId: String?
    /// Whether an agent waits for the answer, and would read a reason.
    public let canReply: Bool
    public let count: Int
    public let sound: Bool

    public init(
        id: String, title: String, body: String, workspace: String?, sandbox: String?,
        requestId: String?, canReply: Bool, count: Int, sound: Bool
    ) {
        self.id = id
        self.title = title
        self.body = body
        self.workspace = workspace
        self.sandbox = sandbox
        self.requestId = requestId
        self.canReply = canReply
        self.count = count
        self.sound = sound
    }

    /// The agent it is about, or nil when it is about several.
    public var agent: Agent? {
        guard let workspace, let sandbox else { return nil }
        return Agent(workspace: workspace, sandbox: sandbox)
    }

    /// What can be answered from the alert itself.
    public enum Buttons {
        case none, deny, denyOrReply
    }

    public var buttons: Buttons {
        guard requestId != nil, agent != nil else { return .none }
        return canReply ? .denyOrReply : .deny
    }

    /// The page to open for it.
    public var path: String { agent?.path ?? "/proposals" }

    /// Whether to interrupt. Not for the agent the user is looking at: its
    /// request is on screen already.
    public func needsBanner(windowInFront: Bool, showing: Agent?) -> Bool {
        !(windowInFront && agent != nil && agent == showing)
    }

    private static let key = "alert"

    /// For the notification to carry, so that an answer to it says what it
    /// answers even after the app was started anew.
    public var userInfo: [AnyHashable: Any] {
        // A struct of strings and numbers can always be written.
        [Self.key: try! JSONEncoder().encode(self)]
    }

    public init?(userInfo: [AnyHashable: Any]) {
        guard let data = userInfo[Self.key] as? Data,
            let alert = try? JSONDecoder().decode(Alert.self, from: data)
        else { return nil }
        self = alert
    }
}
