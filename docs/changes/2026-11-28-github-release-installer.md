# 2026-11-28: GitHub release packaging and one-line Mac installer

## What
- `scripts/install.sh`: one-line installer (download, SHA-256 check, bundle-id check, safe replace).
- `scripts/test-install.sh`: 12 offline tests using a local fixture release and a temp folder.
- `scripts/make-release.sh`: builds `share/release/` (zip, APK, `SHA256SUMS`) from the universal build.
- ADR 0005, CHANGELOG, README install section.

## Why
Share the app with other people without an Apple Developer account. See ADR 0005.

## How to test
```bash
bash scripts/test-install.sh        # offline, never touches /Applications
npm run build:mac && bash scripts/make-release.sh
```
After a release is published, on a clean Mac:
```bash
curl -fsSL https://raw.githubusercontent.com/jkenjayev/FocusFlow/main/scripts/install.sh | bash
```

## Rollback
Delete the release and tag on GitHub; remove the three scripts. Nothing in the app itself changed.

## Risks
- Not notarised (see ADR 0005). Anyone with push access to the repository controls what the installer fetches.
- The installer is tested against a fake release, not yet against a real published one.
