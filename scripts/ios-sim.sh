#!/usr/bin/env bash
# Builds FocusFlow for the iOS Simulator and installs it on a booted simulator.
#   usage: scripts/ios-sim.sh [simulator-udid]   (default: the booted one)
# Builds the web app, then the Rust library with cargo, then the Xcode project (app + widget
# extension) with Rust skipped in Xcode (FF_PREBUILT_RUST=1). This avoids `tauri ios build`, whose
# simulator check fails when the installed simulator runtime is older than Xcode's SDK.
# Signing: ad-hoc ("Sign to Run Locally"), which the simulator accepts with the app-group entitlement.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEVICE="${1:-booted}"
CONFIG=debug
DD="${FF_IOS_DERIVED_DATA:-$ROOT/src-tauri/target/ios-derived}"

cd "$ROOT"
npm run build
(cd src-tauri && IPHONEOS_DEPLOYMENT_TARGET=15.0 cargo build --lib --target aarch64-apple-ios-sim --features tauri/custom-protocol)
mkdir -p src-tauri/gen/apple/Externals/arm64/$CONFIG
cp src-tauri/target/aarch64-apple-ios-sim/debug/libfocusflow_lib.a src-tauri/gen/apple/Externals/arm64/$CONFIG/libapp.a

cd src-tauri/gen/apple
xcodegen generate -q
DEST="platform=iOS Simulator,id=$DEVICE"
[ "$DEVICE" = booted ] && DEST="generic/platform=iOS Simulator"
xcodebuild -project focusflow.xcodeproj -scheme focusflow_iOS -configuration $CONFIG -sdk iphonesimulator \
  -destination "$DEST" -derivedDataPath "$DD" \
  CODE_SIGN_IDENTITY=- CODE_SIGN_STYLE=Manual DEVELOPMENT_TEAM= PROVISIONING_PROFILE_SPECIFIER= \
  FF_PREBUILT_RUST=1 build -quiet

APP="$DD/Build/Products/$CONFIG-iphonesimulator/FocusFlow.app"
xcrun simctl install "$DEVICE" "$APP"
echo "Installed: $APP"
