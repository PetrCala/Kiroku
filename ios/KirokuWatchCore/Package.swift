// swift-tools-version:6.0
import PackageDescription

// KirokuWatchCore: the model, the rules and the networking of the Apple Watch
// app (docs/apple-watch.md), without the Firebase SDK, SwiftUI or WatchKit.
//
// The watch target compiles `Sources/KirokuWatchCore/*.swift` as its own files.
// The package is there so `swift test` can run the same code on a Mac, which is
// why only Foundation and Security may be used here.
let package = Package(
    name: "KirokuWatchCore",
    platforms: [
        .macOS(.v12),
        .iOS(.v15),
        .watchOS(.v10),
    ],
    products: [
        .library(name: "KirokuWatchCore", targets: ["KirokuWatchCore"]),
    ],
    targets: [
        .target(name: "KirokuWatchCore"),
        .testTarget(
            name: "KirokuWatchCoreTests",
            dependencies: ["KirokuWatchCore"]
        ),
    ]
)
