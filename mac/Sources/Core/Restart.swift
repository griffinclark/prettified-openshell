import Foundation

/// How long to wait before a server that ended is started again.
public struct Restart {
    private var next: TimeInterval = 1

    public init() {}

    public mutating func delay(afterRunning seconds: TimeInterval) -> TimeInterval {
        if seconds > 60 {
            next = 1
        }
        defer { next = min(next * 2, 30) }
        return next
    }
}
