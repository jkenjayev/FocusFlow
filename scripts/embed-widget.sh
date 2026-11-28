#!/usr/bin/env bash
# Builds the macOS widget extension and embeds it in FocusFlow.app, then signs both.
#   usage: scripts/embed-widget.sh [path/to/FocusFlow.app]
# The widget needs macOS 14 and the Xcode command-line tools (swiftc). Without them the app is left as it is.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP="${1:-$ROOT/src-tauri/target/universal-apple-darwin/release/bundle/macos/FocusFlow.app}"
SRC="$ROOT/macos-widget"
OUT="$(mktemp -d "${TMPDIR:-/tmp}/ff-widget.XXXXXX")"
trap 'rm -rf "$OUT"' EXIT

[ -d "$APP" ] || { echo "No app at $APP (build it first)." >&2; exit 1; }
if ! xcrun --find swiftc >/dev/null 2>&1; then
  echo "swiftc not found: skipping the widget (install Xcode command-line tools to include it)." >&2
  exit 0
fi

for arch in arm64 x86_64; do
  xcrun swiftc -parse-as-library -O -application-extension -target "$arch-apple-macos14.0" \
    -module-name FocusFlowWidget -framework WidgetKit -framework SwiftUI \
    -Xlinker -e -Xlinker _NSExtensionMain "$SRC/FocusFlowWidget.swift" -o "$OUT/widget-$arch"
done

APPEX="$APP/Contents/PlugIns/FocusFlowWidget.appex"
rm -rf "$APPEX"
mkdir -p "$APPEX/Contents/MacOS"
lipo -create "$OUT/widget-arm64" "$OUT/widget-x86_64" -output "$APPEX/Contents/MacOS/FocusFlowWidget"
cp "$SRC/Info.plist" "$APPEX/Contents/Info.plist"

# Same ad-hoc identity as the app. The extension first (it is sandboxed), then the app around it.
codesign --force --sign - --entitlements "$SRC/Widget.entitlements" "$APPEX"
codesign --force --sign - --entitlements "$ROOT/src-tauri/Entitlements.plist" "$APP"
codesign --verify --deep --strict "$APP"
echo "Widget embedded: $APPEX ($(lipo -archs "$APPEX/Contents/MacOS/FocusFlowWidget"))"
