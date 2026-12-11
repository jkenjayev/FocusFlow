// swift-tools-version:5.9
// The iOS side of FocusFlow's `timer` plugin: the Live Activity (lock screen and Dynamic Island),
// the home-screen widgets' data file, and the safe-area insets. Linked into the Rust app by build.rs.

import PackageDescription

let package = Package(
  name: "ff-timer",
  platforms: [
    .macOS(.v10_15),
    .iOS(.v15),
  ],
  products: [
    .library(name: "ff-timer", type: .static, targets: ["FFTimer"])
  ],
  dependencies: [
    // build.rs copies Tauri's Swift API here before building.
    .package(name: "Tauri", path: ".tauri/tauri-api")
  ],
  targets: [
    .target(
      name: "FFTimer",
      dependencies: [.byName(name: "Tauri")],
      path: "Sources/FFTimer")
  ]
)
