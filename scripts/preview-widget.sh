#!/usr/bin/env bash
# Renders the macOS widget faces to PNGs (light and dark) for a design check.  usage: scripts/preview-widget.sh <folder>
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="${1:?usage: preview-widget.sh <output folder>}"
mkdir -p "$OUT"
xcrun swiftc -O -target "$(uname -m)-apple-macos14.0" -module-name WidgetPreview \
  "$ROOT/macos-widget/Data.swift" "$ROOT/macos-widget/Content.swift" "$ROOT/macos-widget/Preview/main.swift" -o "$OUT/widget-preview"
"$OUT/widget-preview" "$OUT"
