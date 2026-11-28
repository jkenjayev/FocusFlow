#!/usr/bin/env bash
# FocusFlow one-line installer for macOS (universal: Apple Silicon and Intel).
#
#   curl -fsSL https://raw.githubusercontent.com/jkenjayev/FocusFlow/main/scripts/install.sh | bash
#
# What it does: downloads the latest release zip, checks its SHA-256 against the published
# SHA256SUMS, unpacks it, and replaces /Applications/FocusFlow.app (only if that is FocusFlow).
# It never uses sudo and never touches anything outside the destination folder.
#
# Test/advanced overrides (environment variables):
#   FOCUSFLOW_BASE_URL  where FocusFlow-macOS-universal.zip and SHA256SUMS live
#   FOCUSFLOW_DEST      install folder (default /Applications)
#   FOCUSFLOW_NO_OPEN   set to 1 to skip launching the app
set -euo pipefail

BASE_URL="${FOCUSFLOW_BASE_URL:-https://github.com/jkenjayev/FocusFlow/releases/latest/download}"
DEST_DIR="${FOCUSFLOW_DEST:-/Applications}"
ASSET="FocusFlow-macOS-universal.zip"
BUNDLE_ID="com.focusflow.desktop"
APP="$DEST_DIR/FocusFlow.app"

fail() { echo "FocusFlow installer: $*" >&2; exit 1; }

[ "$(uname -s)" = "Darwin" ] || fail "this installer is for macOS only."
for tool in curl shasum ditto defaults; do
  command -v "$tool" >/dev/null 2>&1 || fail "missing required tool: $tool"
done
[ -d "$DEST_DIR" ] && [ -w "$DEST_DIR" ] || fail "$DEST_DIR is not a writable folder."

WORK="$(mktemp -d "${TMPDIR:-/tmp}/focusflow-install.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT

echo "Downloading FocusFlow..."
curl -fsSL --retry 3 --connect-timeout 15 --max-time 300 -o "$WORK/$ASSET" "$BASE_URL/$ASSET" \
  || fail "could not download $ASSET from $BASE_URL"
curl -fsSL --retry 3 --connect-timeout 15 --max-time 60 -o "$WORK/SHA256SUMS" "$BASE_URL/SHA256SUMS" \
  || fail "could not download SHA256SUMS from $BASE_URL"

expected="$(awk -v f="$ASSET" '$2 == f || $2 == "*" f { print $1 }' "$WORK/SHA256SUMS" | head -n1)"
[ -n "$expected" ] || fail "SHA256SUMS has no entry for $ASSET."
actual="$(shasum -a 256 "$WORK/$ASSET" | awk '{ print $1 }')"
[ "$expected" = "$actual" ] || fail "checksum mismatch, refusing to install (expected $expected, got $actual)."
echo "Checksum OK."

mkdir "$WORK/unpacked"
ditto -x -k "$WORK/$ASSET" "$WORK/unpacked" || fail "could not unpack the download."
NEW="$WORK/unpacked/FocusFlow.app"
[ -d "$NEW" ] || fail "the download does not contain FocusFlow.app."
got_id="$(defaults read "$NEW/Contents/Info" CFBundleIdentifier 2>/dev/null || true)"
[ "$got_id" = "$BUNDLE_ID" ] || fail "unexpected app identifier '$got_id'."

# Never overwrite something that is not ours.
if [ -d "$APP" ]; then
  existing="$(defaults read "$APP/Contents/Info" CFBundleIdentifier 2>/dev/null || true)"
  [ "$existing" = "$BUNDLE_ID" ] || fail "$APP exists and is not FocusFlow ($existing). Not replacing it."
  osascript -e 'tell application "FocusFlow" to quit' >/dev/null 2>&1 || true
  sleep 1
  rm -rf "$APP"
fi

ditto "$NEW" "$APP"
xattr -dr com.apple.quarantine "$APP" 2>/dev/null || true

echo "Installed: $APP"
if [ "${FOCUSFLOW_NO_OPEN:-0}" != "1" ]; then
  open "$APP"
  echo "FocusFlow is a menu-bar app: look for the ring icon next to the clock."
fi
