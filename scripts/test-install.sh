#!/usr/bin/env bash
# Offline tests for scripts/install.sh. Uses a local fixture "release" through file:// and a temp
# install folder, so nothing is downloaded and /Applications is never touched.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
INSTALL="$ROOT/scripts/install.sh"
T="$(mktemp -d "${TMPDIR:-/tmp}/ff-install-test.XXXXXX")"
trap 'rm -rf "$T"' EXIT
pass=0; failed=0

check() { # name, expected exit (0 or nonzero), actual exit
  if { [ "$2" = 0 ] && [ "$3" = 0 ]; } || { [ "$2" != 0 ] && [ "$3" != 0 ]; }; then
    pass=$((pass + 1)); echo "ok   - $1"
  else
    failed=$((failed + 1)); echo "FAIL - $1 (exit $3)"
  fi
}

make_app() { # dir, bundle id
  mkdir -p "$1/FocusFlow.app/Contents/MacOS"
  cat > "$1/FocusFlow.app/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>CFBundleIdentifier</key><string>$2</string></dict></plist>
EOF
  echo "binary" > "$1/FocusFlow.app/Contents/MacOS/focusflow"
}

make_release() { # dir, bundle id
  mkdir -p "$1/src"; make_app "$1/src" "$2"
  ditto -c -k --keepParent "$1/src/FocusFlow.app" "$1/FocusFlow-macOS-universal.zip"
  (cd "$1" && shasum -a 256 FocusFlow-macOS-universal.zip > SHA256SUMS)
}

run() { # release dir, install dir
  FOCUSFLOW_BASE_URL="file://$1" FOCUSFLOW_DEST="$2" FOCUSFLOW_NO_OPEN=1 bash "$INSTALL" >"$T/out.txt" 2>&1
}

# 1. Happy path
make_release "$T/good" com.focusflow.desktop; mkdir "$T/d1"
run "$T/good" "$T/d1"; check "installs a valid release" 0 $?
[ -d "$T/d1/FocusFlow.app" ]; check "app exists after install" 0 $?

# 2. Upgrade replaces an existing FocusFlow
echo old > "$T/d1/FocusFlow.app/Contents/MacOS/focusflow"
run "$T/good" "$T/d1"; check "upgrades in place" 0 $?
[ "$(cat "$T/d1/FocusFlow.app/Contents/MacOS/focusflow")" = binary ]; check "upgrade replaced the old files" 0 $?

# 3. Tampered zip is rejected and nothing is installed
make_release "$T/bad" com.focusflow.desktop; echo tamper >> "$T/bad/FocusFlow-macOS-universal.zip"; mkdir "$T/d2"
run "$T/bad" "$T/d2"; check "rejects checksum mismatch" 1 $?
[ ! -e "$T/d2/FocusFlow.app" ]; check "nothing installed after mismatch" 0 $?

# 4. Missing checksum entry
make_release "$T/nosum" com.focusflow.desktop; : > "$T/nosum/SHA256SUMS"; mkdir "$T/d3"
run "$T/nosum" "$T/d3"; check "rejects missing checksum entry" 1 $?

# 5. Wrong bundle id in the download
make_release "$T/wrongid" com.example.other; mkdir "$T/d4"
run "$T/wrongid" "$T/d4"; check "rejects wrong bundle id" 1 $?

# 6. Never overwrites a foreign app of the same name
mkdir "$T/d5"; make_app "$T/d5" com.example.other
run "$T/good" "$T/d5"; check "refuses to replace a different app" 1 $?
grep -q com.example.other "$T/d5/FocusFlow.app/Contents/Info.plist"; check "foreign app left untouched" 0 $?

# 7. Unreachable download
mkdir "$T/d6"; run "$T/does-not-exist" "$T/d6"; check "fails cleanly when download fails" 1 $?

# 8. Missing install folder
run "$T/good" "$T/no-such-dir"; check "fails when destination is missing" 1 $?

echo "$pass passed, $failed failed"
[ "$failed" = 0 ]
