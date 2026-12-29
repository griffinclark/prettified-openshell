// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "PrettifiedOpenshell",
    platforms: [.macOS(.v13)],
    targets: [
        // What the app decides, apart from the system it shows it with.
        .target(name: "Core"),
        .executableTarget(name: "App", dependencies: ["Core"]),
        .testTarget(name: "CoreTests", dependencies: ["Core"]),
    ]
)
