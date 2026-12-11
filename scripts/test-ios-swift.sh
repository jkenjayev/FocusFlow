#!/usr/bin/env bash
# Runs the iOS Live Activity model's unit tests on this Mac (plain Foundation, no simulator needed).
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="$(mktemp -d "${TMPDIR:-/tmp}/ff-ios-tests.XXXXXX")"
trap 'rm -rf "$OUT"' EXIT
xcrun swiftc -O "$ROOT/src-tauri/ios-timer/Sources/FFTimer/Shared/FocusLiveModel.swift" \
  "$ROOT/src-tauri/ios-timer/Tests/FocusLiveModelTests/main.swift" -o "$OUT/tests"
"$OUT/tests"
