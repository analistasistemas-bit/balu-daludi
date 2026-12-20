#!/bin/bash
# Sets up the "Daludi Balu Local" code-signing certificate on this Mac, so build.sh signs Balu - Daludi with the same
# identity every time and macOS keeps its Microphone, Accessibility and Screen Recording permissions across builds.
# Run as the Mac user who builds (works over SSH). Self-signed: it only helps on this Mac; apps for other people need
# an Apple Developer ID and notarization.
#
#   mac-signing-setup.sh [setup]   make the certificate (once) in its own keychain, unlock it, let codesign use it
#   mac-signing-setup.sh unlock    unlock the keychain (a fresh SSH session, before ./build.sh)
#   mac-signing-setup.sh status    identity, SHA-1, trusted or not, keychain path (no secrets)
#   mac-signing-setup.sh trust     ask macOS to trust the certificate for code signing (you type your password)
#
# The private key never leaves this Mac: it is made in a temporary folder (deleted on exit) and lives only in
# ~/Library/Keychains/daludi-balu.keychain-db. That keychain's password is random and kept, never shown, in
# ~/.config/daludi-balu/keychain-password (folder 700, file 600).
set -euo pipefail
umask 077

NAME="Daludi Balu Local"
KC="$HOME/Library/Keychains/daludi-balu.keychain-db"
CONF_DIR="$HOME/.config/daludi-balu"
PW_FILE="$CONF_DIR/keychain-password"
# macOS's own LibreSSL: its .p12 files are ones `security import` reads (OpenSSL 3 needs -legacy for that).
OPENSSL="${OPENSSL:-/usr/bin/openssl}"

die() { echo "mac-signing-setup: $*" >&2; exit 1; }
# Temporary key and certificate files: one folder, removed however the script ends.
TMPD=""
trap '[ -z "$TMPD" ] || rm -rf "$TMPD"' EXIT
[ "$(uname)" = "Darwin" ] || die "this is for macOS"

# The keychain's password, read from its file (never printed).
password() {
  [ -s "$PW_FILE" ] || die "no keychain password in $PW_FILE (run: $0 setup)"
  cat "$PW_FILE"
}

# SHA-1 of the "Daludi Balu Local" identity in our keychain, if it's there.
identity_sha1() {
  [ -f "$KC" ] || return 0
  security find-identity -p codesigning "$KC" 2>/dev/null | grep -F "\"$NAME\"" | sed -n 's/^ *[0-9]*) \([0-9A-F]\{40\}\) .*/\1/p' | head -1 || true
}

# Add our keychain to the user's search list, keeping every keychain already there.
add_to_search_list() {
  local line kcs=() found=0
  while IFS= read -r line; do
    line="${line#"${line%%[![:space:]]*}"}"; line="${line%\"}"; line="${line#\"}"
    [ -n "$line" ] || continue
    [ "$line" = "$KC" ] && found=1
    kcs+=("$line")
  done < <(security list-keychains -d user)
  [ "$found" = 1 ] && return 0
  security list-keychains -d user -s ${kcs[@]+"${kcs[@]}"} "$KC"
}

# Unlocked, no auto-lock timeout and no lock on sleep, and in the search list (codesign and find-identity look there).
unlock() {
  [ -f "$KC" ] || die "no keychain at $KC (run: $0 setup)"
  local pw
  pw="$(password)"
  security unlock-keychain -p "$pw" "$KC"
  security set-keychain-settings "$KC"
  add_to_search_list
}

setup() {
  mkdir -p "$CONF_DIR"; chmod 700 "$CONF_DIR"
  if [ ! -f "$KC" ]; then
    if [ ! -s "$PW_FILE" ]; then
      ( umask 077; "$OPENSSL" rand -base64 32 | tr -d '\n' > "$PW_FILE" )
    fi
    chmod 600 "$PW_FILE"
    local pw
    pw="$(password)"
    security create-keychain -p "$pw" "$KC"
  else
    [ -s "$PW_FILE" ] || die "$KC exists but its password file $PW_FILE is gone; delete that keychain (security delete-keychain \"$KC\") and run setup again"
    chmod 600 "$PW_FILE"
  fi
  unlock

  if [ -n "$(identity_sha1)" ]; then
    echo "The \"$NAME\" identity is already in $KC: nothing new made."
  else
    TMPD="$(mktemp -d)"; local tmp="$TMPD"
    cat > "$tmp/req.cnf" <<EOF
[req]
distinguished_name = dn
x509_extensions = ext
prompt = no
[dn]
CN = $NAME
[ext]
basicConstraints = critical, CA:false
keyUsage = critical, digitalSignature
extendedKeyUsage = critical, codeSigning
subjectKeyIdentifier = hash
EOF
    "$OPENSSL" req -x509 -newkey rsa:2048 -nodes -sha256 -days 3650 -config "$tmp/req.cnf" \
      -keyout "$tmp/key.pem" -out "$tmp/cert.pem" 2>/dev/null
    # The .p12 only carries the key into the keychain: a random password of its own, deleted with the folder.
    local legacy=()
    case "$("$OPENSSL" version)" in "OpenSSL 3"*) legacy=(-legacy) ;; esac
    P12_PW="$("$OPENSSL" rand -hex 16)"; export P12_PW
    "$OPENSSL" pkcs12 -export ${legacy[@]+"${legacy[@]}"} -name "$NAME" -inkey "$tmp/key.pem" -in "$tmp/cert.pem" \
      -out "$tmp/id.p12" -passout env:P12_PW
    security import "$tmp/id.p12" -k "$KC" -f pkcs12 -P "$P12_PW" -T /usr/bin/codesign -T /usr/bin/security >/dev/null
    unset P12_PW
    rm -rf "$TMPD"; TMPD=""
    echo "Made the \"$NAME\" code-signing certificate (10 years) in $KC."
  fi

  # Lets codesign use the key without a dialog (over SSH there's no one to click Allow).
  local kpw
  kpw="$(password)"
  security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$kpw" "$KC" >/dev/null
  local sha
  sha="$(identity_sha1)"
  [ -n "$sha" ] || die "the \"$NAME\" identity isn't in $KC after setup"
  echo "Identity: \"$NAME\" (SHA-1 $sha)"
  echo "Keychain: $KC"
  echo
  echo "Build with:"
  echo "  export DALUDI_SIGN_IDENTITY=\"$NAME\""
  echo "In a new SSH session, unlock first: $0 unlock"
}

status() {
  local sha trusted="no"
  echo "Keychain: $KC$([ -f "$KC" ] || echo ' (missing: run setup)')"
  sha="$(identity_sha1)"
  if [ -z "$sha" ]; then echo "Identity: \"$NAME\" not found"; return 0; fi
  # find-identity -v lists only identities macOS trusts.
  case "$(security find-identity -v -p codesigning "$KC" 2>/dev/null || true)" in *"$sha"*) trusted="yes" ;; esac
  echo "Identity: \"$NAME\" (SHA-1 $sha)"
  echo "Trusted for code signing: $trusted"
  case "$(security list-keychains -d user)" in *"\"$KC\""*) echo "In the search list: yes" ;; *) echo "In the search list: no (run: $0 unlock)" ;; esac
  echo "Use: DALUDI_SIGN_IDENTITY=\"$NAME\""
}

trust() {
  [ -n "$(identity_sha1)" ] || die "no \"$NAME\" identity yet (run: $0 setup)"
  unlock
  TMPD="$(mktemp -d)"
  security find-certificate -c "$NAME" -p "$KC" > "$TMPD/cert.pem"
  echo "Asking macOS to trust \"$NAME\" for code signing only."
  echo "macOS now shows a dialog asking for the Mac user's password: the Mac's owner types it there. This script never sees it."
  echo "(Over SSH with no one at the Mac, macOS refuses; then run \"$0 trust\" in Terminal on the Mac.)"
  security add-trusted-cert -p codeSign -k "$KC" "$TMPD/cert.pem"
  echo "Trusted. Check with: $0 status"
}

case "${1:-setup}" in
  setup) setup ;;
  unlock) unlock; echo "Unlocked $KC." ;;
  status) status ;;
  trust) trust ;;
  *) echo "usage: $0 [setup|unlock|status|trust]" >&2; exit 2 ;;
esac
