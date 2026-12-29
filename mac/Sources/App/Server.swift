import Core
import Foundation
import os

/// The app's own server: started with it, started again when it ends, and
/// ended with it. It listens on this Mac only and lets in only this window.
final class Server {
    private let log = Logger(subsystem: Bundle.main.bundleIdentifier ?? "app", category: "server")
    private let onMessage: (ServerMessage) -> Void
    private let onEnd: () -> Void
    private var process: Process?
    private var input: FileHandle?
    private var restart = Restart()
    private var isQuitting = false

    /// Both are called on the main queue.
    init(onMessage: @escaping (ServerMessage) -> Void, onEnd: @escaping () -> Void) {
        self.onMessage = onMessage
        self.onEnd = onEnd
    }

    func start() {
        guard process == nil, !isQuitting,
            let program = Bundle.main.url(forAuxiliaryExecutable: "openshell-server"),
            let pages = Bundle.main.url(forResource: "web", withExtension: nil)
        else { return }

        let process = Process()
        process.executableURL = program
        process.arguments = ["-desktop", "-static-dir", pages.path]
        // The app may have been started from a shell, whose settings are for
        // other servers. What this one needs it is told above.
        process.environment = ProcessInfo.processInfo.environment.filter {
            ["HOME", "USER", "LOGNAME", "SHELL", "PATH", "TMPDIR", "LANG", "XDG_CONFIG_HOME",
                "SSH_AUTH_SOCK", "OPENSHELL_GATEWAY"].contains($0.key)
        }
        let input = Pipe()
        let output = Pipe()
        let errors = Pipe()
        process.standardInput = input
        process.standardOutput = output
        process.standardError = errors

        var lines = Lines()
        output.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let piece = handle.availableData
            if piece.isEmpty {
                handle.readabilityHandler = nil
                return
            }
            let messages = lines.add(piece).compactMap(ServerMessage.init(line:))
            DispatchQueue.main.async { messages.forEach { self?.onMessage($0) } }
        }
        var logLines = Lines()
        errors.fileHandleForReading.readabilityHandler = { [log] handle in
            let piece = handle.availableData
            if piece.isEmpty {
                handle.readabilityHandler = nil
                return
            }
            for line in logLines.add(piece) {
                log.info("\(String(decoding: line, as: UTF8.self), privacy: .private)")
            }
        }
        let started = Date()
        process.terminationHandler = { [weak self] _ in
            DispatchQueue.main.async { self?.ended(after: Date().timeIntervalSince(started)) }
        }
        do {
            try process.run()
        } catch {
            onMessage(.failed(error.localizedDescription))
            ended(after: 0)
            return
        }
        self.process = process
        self.input = input.fileHandleForWriting
        // Writing to a server that has just ended is an error, not the end of
        // the app too.
        _ = fcntl(input.fileHandleForWriting.fileDescriptor, F_SETNOSIGPIPE, 1)
    }

    /// Whether it was said. Without a server there is nobody to say it to.
    @discardableResult
    func send(_ message: AppMessage) -> Bool {
        guard let input else { return false }
        do {
            try input.write(contentsOf: message.line)
            return true
        } catch {
            log.error("the server does not listen: \(error.localizedDescription)")
            return false
        }
    }

    /// The server ends when its input does, and takes the shells along.
    func stop() {
        isQuitting = true
        try? input?.close()
        input = nil
        let deadline = Date().addingTimeInterval(3)
        while let process, process.isRunning, Date() < deadline {
            usleep(20_000)
        }
        process?.terminate()
    }

    private func ended(after seconds: TimeInterval) {
        process = nil
        input = nil
        guard !isQuitting else { return }
        onEnd()
        DispatchQueue.main.asyncAfter(deadline: .now() + restart.delay(afterRunning: seconds)) {
            [weak self] in self?.start()
        }
    }
}
