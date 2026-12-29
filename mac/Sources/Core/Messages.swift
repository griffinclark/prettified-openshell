import Foundation

// The line between the app and its server: one JSON object per line, in both
// directions, over the server's standard input and output. The other end is
// backend/pkg/desktop/bridge.go.

/// A request for access that waits, as the menu lists it.
public struct Item: Decodable, Equatable {
    public let workspace, sandbox, requestId, title, detail: String

    public init(workspace: String, sandbox: String, requestId: String, title: String, detail: String) {
        self.workspace = workspace
        self.sandbox = sandbox
        self.requestId = requestId
        self.title = title
        self.detail = detail
    }

    public var agent: Agent { Agent(workspace: workspace, sandbox: sandbox) }
}

/// How OpenShell is doing, and what waits for the user.
public struct Status: Decodable, Equatable {
    public let place: String
    public let connected: Bool
    public let error: String?
    public let waiting: Int
    public let items: [Item]

    public init(place: String, connected: Bool, error: String?, waiting: Int, items: [Item]) {
        self.place = place
        self.connected = connected
        self.error = error
        self.waiting = waiting
        self.items = items
    }
}

/// What became of something the app asked for.
public struct Result: Decodable, Equatable {
    public let id: String
    public let ok: Bool
    public let message: String?

    public init(id: String, ok: Bool, message: String?) {
        self.id = id
        self.ok = ok
        self.message = message
    }
}

public enum ServerMessage: Equatable {
    /// The server is up, and this address opens its window, once.
    case ready(URL)
    /// The server cannot start.
    case failed(String)
    case status(Status)
    case alert(Alert)
    /// The alert with this ID is over.
    case withdraw(String)
    case result(Result)

    /// Nil for a line that is no message, or one of a newer server.
    public init?(line: Data) {
        struct Kind: Decodable { let type: String }
        struct Ready: Decodable { let url: URL }
        struct Failed: Decodable { let message: String }
        struct Withdraw: Decodable { let id: String }

        func read<T: Decodable>(_ type: T.Type) -> T? {
            try? JSONDecoder().decode(type, from: line)
        }
        switch read(Kind.self)?.type {
        case "ready":
            guard let url = read(Ready.self)?.url, url.scheme == "http", url.host == "127.0.0.1"
            else { return nil }
            self = .ready(url)
        case "failed":
            guard let failed = read(Failed.self) else { return nil }
            self = .failed(failed.message)
        case "status":
            guard let status = read(Status.self) else { return nil }
            self = .status(status)
        case "alert":
            guard let alert = read(Alert.self) else { return nil }
            self = .alert(alert)
        case "withdraw":
            guard let withdraw = read(Withdraw.self) else { return nil }
            self = .withdraw(withdraw.id)
        case "result":
            guard let result = read(Result.self) else { return nil }
            self = .result(result)
        default:
            return nil
        }
    }
}

/// What the app says to the server. There is no way to allow a request: that
/// is done in the window, where what it opens is on screen.
public enum AppMessage {
    case deny(id: String, workspace: String, sandbox: String, requestId: String, reason: String)
    /// Whether the window may open shells on this Mac.
    case shell(allowed: Bool)

    public var line: Data {
        let fields: [String: Any]
        switch self {
        case .deny(let id, let workspace, let sandbox, let requestId, let reason):
            fields = [
                "type": "deny", "id": id, "workspace": workspace, "sandbox": sandbox,
                "requestId": requestId, "reason": reason,
            ]
        case .shell(let allowed):
            fields = ["type": "shell", "allowed": allowed]
        }
        // Strings and booleans can always be written.
        let json = try! JSONSerialization.data(withJSONObject: fields, options: .sortedKeys)
        return json + [10]
    }
}

/// Puts lines together from the pieces a pipe hands out.
public struct Lines {
    private var rest = Data()

    public init() {}

    public mutating func add(_ piece: Data) -> [Data] {
        rest += piece
        var lines: [Data] = []
        while let end = rest.firstIndex(of: 10) {
            lines.append(Data(rest[rest.startIndex..<end]))
            rest = Data(rest[rest.index(after: end)...])
        }
        return lines
    }
}

/// An agent, by the sandbox it works in.
public struct Agent: Equatable {
    public let workspace, sandbox: String

    public init(workspace: String, sandbox: String) {
        self.workspace = workspace
        self.sandbox = sandbox
    }

    /// Its page.
    public var path: String {
        "/workspaces/\(Address.escaped(workspace))/sandboxes/\(Address.escaped(sandbox))"
    }
}

/// What the page can say to the app, from frontend/src/frame/native.ts. It
/// can ask for the shell on this Mac; it cannot turn it on.
public enum PageMessage: Equatable {
    case allowShell
    /// The window's top was grabbed.
    case drag
    /// The page wants to know whether alerts are on.
    case alerts
    /// The user wants to turn them on.
    case alertSettings
    /// The agent on screen, or none.
    case showing(Agent?)

    public init?(body: Any) {
        guard let body = body as? [String: Any] else { return nil }
        switch body["type"] as? String {
        case "allow-shell":
            self = .allowShell
        case "drag":
            self = .drag
        case "alerts":
            self = .alerts
        case "alert-settings":
            self = .alertSettings
        case "showing":
            guard let workspace = body["workspace"] as? String,
                let sandbox = body["sandbox"] as? String
            else {
                self = .showing(nil)
                return
            }
            self = .showing(Agent(workspace: workspace, sandbox: sandbox))
        default:
            return nil
        }
    }
}
