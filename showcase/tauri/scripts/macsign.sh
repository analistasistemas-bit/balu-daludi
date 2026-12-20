#!/bin/bash
# macOS code signing for build.sh (bash 3.2 friendly: it's what macOS ships).
#
# Tauri signs everything inside `cargo tauri build`, in the right order: each externalBin helper (jarvis-hands,
# jarvis-voice, jarvis-node) with the hardened runtime and Jarvis.entitlements, then the .app, then the DMG, then it
# packs the signed .app into .app.tar.gz and signs that for the updater (.sig). Re-signing after that would leave the
# DMG and the update bundle holding the old signatures. But Tauri gives codesign no identifier and no designated
# requirement, so build.sh puts this script first on PATH as `codesign` for the build: it adds a stable identifier
# (br.daludi.balu, br.daludi.balu.hands, .voice, .node) and, with a real certificate, the fixed requirement
#   designated => identifier "<id>" and certificate leaf = H"<certificate SHA-1>"
# then runs the real /usr/bin/codesign. macOS ties Microphone, Accessibility and Screen Recording grants to that
# requirement, so they survive rebuilds.
#
#   macsign.sh identity            the identity to sign with (see macsign_identity)
#   macsign.sh sha1 <identity>     its certificate's SHA-1 (empty for ad-hoc "-")
#   macsign.sh codesign <args…>    the codesign stand-in (DALUDI_APP_ID, DALUDI_SIGN_SHA1, DALUDI_REAL_CODESIGN)
#   macsign.sh check [--strict] <App.app>
#                                  warns about the app or any helper whose requirement doesn't name the certificate;
#                                  with --strict it also exits 1
#   macsign.sh check-bundle <bundle>/macos <productName> [--strict]
#                                  check on this build's "<productName>.app" only: any other .app there (left by an
#                                  older build, e.g. under an old name) is listed and ignored, never deleted; no
#                                  "<productName>.app" at all fails
set -euo pipefail

MACSIGN_LOCAL_NAME="Daludi Balu Local"

# DALUDI_SIGN_IDENTITY, else APPLE_SIGNING_IDENTITY, else the first valid Developer ID Application certificate, else
# the "Daludi Balu Local" certificate (by SHA-1, without -v: it's self-signed, so not "valid" to find-identity, and a
# duplicate import isn't ambiguous), else "-" (ad-hoc, with a warning on stderr).
macsign_identity() {
  local id="${DALUDI_SIGN_IDENTITY:-${APPLE_SIGNING_IDENTITY:-}}"
  [ -n "$id" ] || id="$(security find-identity -v -p codesigning 2>/dev/null | sed -n 's/.*"\(Developer ID Application: [^"]*\)".*/\1/p' | head -1 || true)"
  [ -n "$id" ] || id="$(macsign_sha1 "$MACSIGN_LOCAL_NAME")"
  if [ -z "$id" ]; then
    id="-"
    {
      echo "WARNING: no signing certificate found (no DALUDI_SIGN_IDENTITY, APPLE_SIGNING_IDENTITY, Developer ID or \"$MACSIGN_LOCAL_NAME\")."
      echo "WARNING: signing ad-hoc: macOS will ask for Microphone/Accessibility/Screen Recording again after each build."
      echo "WARNING: set it up once with showcase/tauri/scripts/mac-signing-setup.sh (see README, \"Signing on the Mac\")."
    } >&2
  fi
  printf '%s\n' "$id"
}

# The SHA-1 of the code-signing certificate named <identity> (or <identity> itself when it's already a SHA-1).
macsign_sha1() {
  local id="$1"
  [ "$id" != "-" ] && [ -n "$id" ] || return 0
  if printf '%s' "$id" | grep -Eq '^[0-9A-Fa-f]{40}$'; then printf '%s\n' "$id" | tr 'a-f' 'A-F'; return 0; fi
  security find-identity -p codesigning 2>/dev/null | grep -F "\"$id\"" | sed -n 's/^ *[0-9]*) \([0-9A-F]\{40\}\) .*/\1/p' | head -1 || true
}

# The identifier for what's being signed: the .app is the app's id, a helper jarvis-<x> is <app id>.<x>.
macsign_id_for() {
  local app_id="${DALUDI_APP_ID:-br.daludi.balu}" p="${1%/}" b
  case "$p" in *.app) printf '%s\n' "$app_id"; return ;; esac
  b="$(basename "$p")"; b="${b#jarvis-}"; b="${b%.exe}"
  printf '%s.%s\n' "$app_id" "$(printf '%s' "$b" | tr -c 'A-Za-z0-9.-' '-')"
}

# Stands in for codesign: signing a .app or a binary gets --identifier and (certificate only) the fixed requirement.
macsign_codesign() {
  local real="${DALUDI_REAL_CODESIGN:-/usr/bin/codesign}" signing=0 a target id
  for a in "$@"; do case "$a" in -s|--sign) signing=1 ;; esac; done
  [ $# -gt 0 ] && target="${!#}" || target=""
  case "$target" in *.dmg|*.pkg|"") signing=0 ;; esac
  if [ "$signing" = 0 ]; then exec "$real" "$@"; fi
  id="$(macsign_id_for "$target")"
  set -- "${@:1:$(($# - 1))}"
  if [ -n "${DALUDI_SIGN_SHA1:-}" ]; then
    exec "$real" "$@" --identifier "$id" --requirements "=designated => identifier \"$id\" and certificate leaf = H\"$DALUDI_SIGN_SHA1\"" "$target"
  fi
  exec "$real" "$@" --identifier "$id" "$target"
}

# After signing: `codesign -dr -` on the app and each binary in Contents/MacOS; any whose designated requirement lacks
# "certificate leaf" (ad-hoc shows a cdhash) gets a loud warning naming it.
macsign_check() {
  local strict=0 app f dr bad=0
  [ "${1:-}" = "--strict" ] && { strict=1; shift; }
  app="${1:?usage: macsign.sh check [--strict] <App.app>}"
  [ -d "$app" ] || { echo "macsign: no app at $app" >&2; return 1; }
  for f in "$app" "$app"/Contents/MacOS/*; do
    [ -e "$f" ] || continue
    dr="$(codesign -dr - "$f" 2>&1 || true)"
    dr="$(printf '%s\n' "$dr" | sed -n 's/^designated => //p' | head -1)"
    if printf '%s' "$dr" | grep -q 'certificate leaf'; then
      echo "signature ok: $(basename "$f"): $dr"
    else
      bad=$((bad + 1))
      {
        echo "################################################################################"
        echo "WARNING: $f"
        echo "WARNING: its designated requirement doesn't name the certificate: ${dr:-(not signed)}"
        echo "WARNING: macOS will forget its permissions (Microphone, Accessibility, Screen Recording) on the next build."
        echo "################################################################################"
      } >&2
    fi
  done
  [ "$bad" = 0 ] || [ "$strict" = 0 ] || return 1
  return 0
}

# After `cargo tauri build`: the check on this build's app only. Older bundles under other names stay where they are.
macsign_check_bundle() {
  local strict="" a dir="" name="" app other ignored=""
  for a in "$@"; do
    if [ "$a" = "--strict" ]; then strict="--strict"; elif [ -z "$dir" ]; then dir="$a"; else name="$a"; fi
  done
  [ -n "$dir" ] && [ -n "$name" ] || { echo "usage: macsign.sh check-bundle <bundle>/macos <productName> [--strict]" >&2; return 2; }
  dir="${dir%/}"; app="$dir/$name.app"
  for other in "$dir"/*.app; do
    [ -d "$other" ] && [ "$other" != "$app" ] || continue
    ignored="${ignored:+$ignored, }\"$(basename "$other")\""
  done
  [ -z "$ignored" ] || echo "macsign: not checking $ignored in $dir (not this build's app, left as is)"
  if [ ! -d "$app" ]; then
    echo "macsign: the build finished but made no \"$name.app\" in $dir (productName in tauri.conf.json)" >&2
    return 1
  fi
  macsign_check ${strict:+"$strict"} "$app"
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  cmd="${1:-}"; [ $# -gt 0 ] && shift
  case "$cmd" in
    identity) macsign_identity ;;
    sha1) macsign_sha1 "${1:-}" ;;
    codesign) macsign_codesign "$@" ;;
    check) macsign_check "$@" ;;
    check-bundle) macsign_check_bundle "$@" ;;
    *) echo "usage: macsign.sh identity | sha1 <identity> | codesign <args…> | check [--strict] <App.app> | check-bundle <bundle>/macos <productName> [--strict]" >&2; exit 2 ;;
  esac
fi
