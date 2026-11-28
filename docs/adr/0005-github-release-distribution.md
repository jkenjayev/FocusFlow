# ADR 0005: Distribute through GitHub Releases with a checksum-verified installer

Status: accepted (2026-11-28). Decided by the product owner.

## Context
FocusFlow is free and account-less. Apple notarisation needs a paid developer account, which the project does not have. Users still need a simple install on other Macs and a place to get the Android APK.

## Decision
- Each version is a GitHub Release (tag `v<version>`) with three assets using fixed names: `FocusFlow-macOS-universal.zip`, `FocusFlow-android.apk`, `SHA256SUMS`.
- Fixed names let `releases/latest/download/<name>` always point at the newest version.
- `scripts/install.sh` is the one-line Mac installer. It downloads the zip and `SHA256SUMS` over HTTPS, refuses to install on a checksum mismatch, checks the bundle identifier, never uses sudo, and never replaces an app that is not FocusFlow.
- `scripts/make-release.sh` assembles the assets locally. Publishing is a separate, deliberate step.

## Consequences
- The app is ad-hoc signed, not notarised. The installer removes the quarantine flag; manual installs still need the `xattr` step from `INSTALL.txt`.
- `curl | bash` trusts the repository and GitHub. The checksum protects against a corrupted or swapped zip, not against a compromised repository. The script is short and readable on purpose.
- The repository must be public for the one-line install to work.
- Later option: notarise with a paid account and drop the `xattr` step. The release layout does not change.
