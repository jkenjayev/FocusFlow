#!/usr/bin/env bash
# Assembles the files for a GitHub release into share/release/ (gitignored). Publishes nothing.
#   Mac:     FocusFlow-macOS-universal.zip   (from the universal build)
#   Android: FocusFlow-android.apk           (optional, from share/FocusFlow-<version>-android.apk)
#   Both:    SHA256SUMS
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERSION="$(node -p "require('$ROOT/package.json').version")"
APP="$ROOT/src-tauri/target/universal-apple-darwin/release/bundle/macos/FocusFlow.app"
APK="$ROOT/share/FocusFlow-$VERSION-android.apk"
OUT="$ROOT/share/release"

[ -d "$APP" ] || { echo "Build first:  npm run build:mac" >&2; exit 1; }
archs="$(lipo -archs "$APP/Contents/MacOS/focusflow")"
case "$archs" in *arm64*x86_64* | *x86_64*arm64*) ;; *) echo "Not a universal binary ($archs)." >&2; exit 1 ;; esac
codesign --verify --deep --strict "$APP" 2>/dev/null || { echo "App signature is invalid." >&2; exit 1; }

rm -rf "$OUT"; mkdir -p "$OUT"
ditto -c -k --keepParent "$APP" "$OUT/FocusFlow-macOS-universal.zip"
if [ -f "$APK" ]; then cp "$APK" "$OUT/FocusFlow-android.apk"; fi
(cd "$OUT" && shasum -a 256 FocusFlow-* > SHA256SUMS)

echo "Release $VERSION ($archs) assembled in $OUT:"
ls -lh "$OUT"
