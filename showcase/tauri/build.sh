#!/bin/bash
# Syncs the shared web files into dist/, then bundles with the Tauri CLI.
# ./build.sh        release bundle (Balu - Daludi.app on macOS, the installer on Windows, .AppImage/.deb/.rpm on Linux)
# ./build.sh dev    debug binary only, faster
set -euo pipefail
cd "$(dirname "$0")"
rm -rf dist && mkdir -p dist
cp ../desktop.html dist/
cp -R ../jarvis ../i18n ../onboarding ../panel ../brand ../dashboard dist/
../tauri/sidecar/bundle.sh
# Ship a Node.js runtime with the app, for the target being built (--target <triple>, else this machine).
TARGET=""; prev=""; for a in "$@"; do [ "$prev" = "--target" ] && TARGET="$a"; prev="$a"; done
../tauri/sidecar/fetch-node.sh ${TARGET:+"$TARGET"}
# Windows helpers: voice (Parakeet speech on the PC) and hands (windows, capture, UI Automation, OCR); macOS
# builds its Swift twins in build.rs. Linux has the voice helper only (the same Rust one as Windows).
# Always optimised: a debug voice build is far too slow at reading speech.
TRIPLE="${TARGET:-$(rustc -vV | sed -n 's/^host: //p')}"
case "$TRIPLE" in
  *-windows-*)
    mkdir -p src-tauri/binaries
    # ONNX Runtime in the voice helper needs the Visual C++ runtime, which a fresh Windows can lack (#121): it's
    # installed beside the helpers (app-local, as Microsoft allows), copied from this build machine.
    mkdir -p src-tauri/vcruntime
    sys32="$(cygpath -u "${SYSTEMROOT:-C:\\Windows}")/System32"
    for dll in msvcp140.dll msvcp140_1.dll vcruntime140.dll vcruntime140_1.dll; do cp "$sys32/$dll" src-tauri/vcruntime/; done
    for h in voice hands; do
      cargo build --release --locked --manifest-path "src-tauri/$h-win/Cargo.toml" --target "$TRIPLE"
      cp "src-tauri/$h-win/target/$TRIPLE/release/jarvis-$h.exe" "src-tauri/binaries/jarvis-$h-$TRIPLE.exe"
    done ;;
  *-linux-*)
    mkdir -p src-tauri/binaries
    cargo build --release --locked --manifest-path src-tauri/voice-win/Cargo.toml --target "$TRIPLE"
    cp "src-tauri/voice-win/target/$TRIPLE/release/jarvis-voice" "src-tauri/binaries/jarvis-voice-$TRIPLE" ;;
esac
cd src-tauri
# ./build.sh release --target <triple> builds for one target (used by the release workflow).
MODE="${1:-}"; [ $# -gt 0 ] && shift
if [ "$MODE" = "dev" ]; then cargo build; exit 0; fi
# macOS signing (scripts/macsign.sh): DALUDI_SIGN_IDENTITY, else APPLE_SIGNING_IDENTITY, else the first Developer ID
# Application certificate, else the "Daludi Balu Local" certificate (scripts/mac-signing-setup.sh), else ad-hoc with a
# warning. A stable identity keeps macOS permissions across rebuilds: the designated requirement names the certificate,
# not the build's cdhash. Tauri signs every externalBin helper, then the app (hardened runtime, Jarvis.entitlements),
# then makes the DMG and the update bundle from the signed app; for that build, macsign.sh stands in for codesign on
# PATH and adds each one's identifier (br.daludi.balu, .hands, .voice, .node) and the fixed requirement
# 'identifier "<id>" and certificate leaf = H"<SHA-1>"'. Nothing is re-signed afterwards, so the DMG, .app.tar.gz and
# .sig all hold the final signatures.
SIGN_CHECK=""
SHIM=""
LOCK_KC=""
# However the build ends: the codesign stand-in goes, and the "Daludi Balu Local" keychain (if this build unlocked it)
# is set back to locking after 5 minutes idle and on sleep, then locked now.
cleanup() {
  [ -z "$SHIM" ] || rm -rf "$SHIM"
  if [ -n "$LOCK_KC" ]; then
    security set-keychain-settings -l -u -t 300 "$LOCK_KC" 2>/dev/null || true
    security lock-keychain "$LOCK_KC" 2>/dev/null || echo "Couldn't lock $LOCK_KC: lock it with scripts/mac-signing-setup.sh lock" >&2
  fi
}
trap cleanup EXIT
if [ "$(uname)" = "Darwin" ]; then
  MACSIGN="$(cd ../scripts && pwd)/macsign.sh"
  # The "Daludi Balu Local" keychain stays locked between builds: when this build signs with that certificate, unlock
  # it now (with the password saved in the login keychain, else a macOS dialog asks for it once and saves it; see
  # scripts/mac-signing-setup.sh) and lock it again on exit (cleanup above).
  LOCAL_KC="$HOME/Library/Keychains/daludi-balu.keychain-db"
  WANT_ID="${DALUDI_SIGN_IDENTITY:-${APPLE_SIGNING_IDENTITY:-}}"
  USE_LOCAL=0
  # security's output is read whole before matching: piped into grep -q, which stops at the first match, security can
  # die of SIGPIPE and, under pipefail, the pipeline fails although it matched.
  SHA1_RE='^[0-9A-Fa-f]{40}$'
  if [ -f "$LOCAL_KC" ] && [ -z "${APPLE_CERTIFICATE:-}" ]; then
    case "$WANT_ID" in
      "Daludi Balu Local") USE_LOCAL=1 ;;
      "") IDS="$(security find-identity -v -p codesigning 2>/dev/null || true)"
          case "$IDS" in *'"Developer ID Application: '*) ;; *) USE_LOCAL=1 ;; esac ;;
      -) ;;
      *) if [[ $WANT_ID =~ $SHA1_RE ]]; then
           CERTS="$(security find-certificate -a -Z "$LOCAL_KC" 2>/dev/null || true)"
           if grep -qi "SHA-1 hash: $WANT_ID" <<< "$CERTS"; then USE_LOCAL=1; fi
         fi ;;
    esac
  fi
  if [ "$USE_LOCAL" = 1 ]; then
    LOCK_KC="$LOCAL_KC"
    "$(cd ../scripts && pwd)/mac-signing-setup.sh" unlock-for-build
  fi
  SIGN_ID="$("$MACSIGN" identity)"
  DALUDI_SIGN_SHA1="$("$MACSIGN" sha1 "$SIGN_ID")"
  if [ "$SIGN_ID" != "-" ] && [ -z "$DALUDI_SIGN_SHA1" ]; then
    echo "No code-signing certificate \"$SIGN_ID\" in the keychains (check: scripts/mac-signing-setup.sh status)." >&2; exit 1
  fi
  # By SHA-1, so a duplicate certificate isn't ambiguous; by name when Tauri imports APPLE_CERTIFICATE itself (it checks it).
  if [ -n "${APPLE_CERTIFICATE:-}" ]; then export APPLE_SIGNING_IDENTITY="$SIGN_ID"; else export APPLE_SIGNING_IDENTITY="${DALUDI_SIGN_SHA1:-$SIGN_ID}"; fi
  DALUDI_APP_ID="$(node -p "require('./tauri.conf.json').identifier")"
  # The check after the build looks at "<productName>.app" only: bundle/macos/ can still hold apps from older builds.
  PRODUCT_NAME="$(node -p "require('./tauri.conf.json').productName")"
  export DALUDI_SIGN_SHA1 DALUDI_APP_ID DALUDI_REAL_CODESIGN="${DALUDI_REAL_CODESIGN:-/usr/bin/codesign}"
  SHIM="$(mktemp -d)"
  printf '#!/bin/bash\nexec "%s" codesign "$@"\n' "$MACSIGN" > "$SHIM/codesign"; chmod +x "$SHIM/codesign"
  export PATH="$SHIM:$PATH"
  echo "Signing with ${SIGN_ID}${DALUDI_SIGN_SHA1:+ (SHA-1 $DALUDI_SIGN_SHA1)}"
  # Strict with a certificate: a helper left with a cdhash requirement fails the build. Ad-hoc only warns.
  if [ -n "$DALUDI_SIGN_SHA1" ]; then SIGN_CHECK="--strict"; else SIGN_CHECK="--warn"; fi
fi
# Updater artifacts (.app.tar.gz/.AppImage/… + .sig) need the minisign private key; without it, build without them.
# Releases leave it unset: the updater key stays on the project's server, which signs the packed .app.tar.gz.
UPDATER_OFF=()
if [ -z "${TAURI_SIGNING_PRIVATE_KEY:-}" ]; then
  UPDATER_OFF=(--config '{"bundle":{"createUpdaterArtifacts":false}}')
  echo "TAURI_SIGNING_PRIVATE_KEY is not set: building without the updater files (no .app.tar.gz, no .sig, no latest.json)." >&2
fi
cargo tauri build ${TAURI_BUNDLES:+--bundles $TAURI_BUNDLES} ${UPDATER_OFF[@]+"${UPDATER_OFF[@]}"} "$@"
if [ -n "$SIGN_CHECK" ]; then
  BUNDLE="target/${TARGET:+$TARGET/}release/bundle"
  # This build's app only; another .app there (an older build, e.g. "Jarvis - Daludi.app") is listed, not checked, not deleted.
  if [ "$SIGN_CHECK" = "--strict" ]; then "$MACSIGN" check-bundle "$BUNDLE/macos" "$PRODUCT_NAME" --strict
  else "$MACSIGN" check-bundle "$BUNDLE/macos" "$PRODUCT_NAME"; fi
  echo "Built in showcase/tauri/src-tauri/$BUNDLE: macos/ (.app${TAURI_SIGNING_PRIVATE_KEY:+, .app.tar.gz, .app.tar.gz.sig}) and dmg/"
fi
