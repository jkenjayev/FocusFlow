#!/usr/bin/env bash
# Installs the freshly built universal FocusFlow.app into /Applications.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC="$ROOT/src-tauri/target/universal-apple-darwin/release/bundle/macos/FocusFlow.app"
DEST="/Applications/FocusFlow.app"
BUNDLE_ID="com.focusflow.desktop"

if [ ! -d "$SRC" ]; then
  echo "Build first:  npm run build:mac" >&2
  exit 1
fi

# Never overwrite something that is not ours.
if [ -d "$DEST" ]; then
  existing="$(defaults read "$DEST/Contents/Info" CFBundleIdentifier 2>/dev/null || true)"
  if [ "$existing" != "$BUNDLE_ID" ]; then
    echo "$DEST exists and is not FocusFlow ($existing). Refusing to replace it." >&2
    exit 1
  fi
  osascript -e 'tell application "FocusFlow" to quit' >/dev/null 2>&1 || true
  sleep 1
  rm -rf "$DEST"
fi

cp -R "$SRC" "$DEST"
xattr -dr com.apple.quarantine "$DEST" 2>/dev/null || true

echo "Installed: $DEST"
echo "Architectures: $(lipo -archs "$DEST/Contents/MacOS/focusflow")"
open "$DEST"
