#!/bin/bash
# Sets up the "Daludi Balu Local" code-signing certificate on this Mac, so build.sh signs Balu - Daludi with the same
# identity every time and macOS keeps its Microphone, Accessibility and Screen Recording permissions across builds.
# Run it in Terminal as the Mac user who builds (over SSH, use `ssh -t` so it can ask for the password). Self-signed: it
# only helps on this Mac; apps for other people need an Apple Developer ID and notarization.
#
#   mac-signing-setup.sh [setup]   make the certificate (once) in its own keychain, let codesign use it
#   mac-signing-setup.sh unlock    unlock the keychain by hand (build.sh does it for you when it signs)
#   mac-signing-setup.sh lock      lock it now
#   mac-signing-setup.sh status    identity, SHA-1, trusted or not, keychain path (no secrets)
#   mac-signing-setup.sh trust     ask macOS to trust the certificate for code signing (you type your password)
#   mac-signing-setup.sh rekey     once, for a keychain made by an older version of this script (password in a file)
#
# The private key never leaves this Mac: it is made in a temporary folder (deleted on exit) and lives only in
# ~/Library/Keychains/daludi-balu.keychain-db. You choose that keychain's password at setup and `security` asks for it
# on the terminal whenever it's needed: it is never stored in a file and never passed on a command line (other users
# can read command lines with ps). The keychain locks itself after 5 minutes without use and when the Mac sleeps, and
# build.sh locks it again when it ends.
#
# Limit: while the keychain is unlocked, any program running as this Mac user can ask codesign to sign with this
# certificate, and so pass as Balu for the permissions macOS gave it. Keep the unlocked time short (build.sh does).
set -euo pipefail
umask 077

NAME="Daludi Balu Local"
KC="$HOME/Library/Keychains/daludi-balu.keychain-db"
# Older versions of this script kept a random keychain password here; `rekey` replaces it with one you choose.
CONF_DIR="$HOME/.config/daludi-balu"
OLD_PW_FILE="$CONF_DIR/keychain-password"
# macOS's own LibreSSL: its .p12 files are ones `security import` reads (OpenSSL 3 needs -legacy for that).
OPENSSL="${OPENSSL:-/usr/bin/openssl}"

die() { echo "mac-signing-setup: $*" >&2; exit 1; }
# Temporary key and certificate files: one folder, removed however the script ends.
TMPD=""
trap '[ -z "$TMPD" ] || rm -rf "$TMPD"' EXIT
[ "$(uname)" = "Darwin" ] || die "this is for macOS"

# A keychain from an older version of this script still has its random password in a file: move it to one the person
# chooses first (rekey), since this script no longer reads passwords from files or passes them as arguments.
no_old_password_file() {
  [ ! -e "$OLD_PW_FILE" ] || die "$KC still uses the stored password in $OLD_PW_FILE (older setup). Run once: $0 rekey"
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

# Unlocked (security asks for the password on the terminal), locking itself again after 5 minutes without use and on
# sleep, and in the search list (codesign and find-identity look there).
unlock() {
  [ -f "$KC" ] || die "no keychain at $KC (run: $0 setup)"
  no_old_password_file
  echo "Unlocking the signing keychain: type its password (the one you chose at setup, not shown)."
  security unlock-keychain "$KC"
  security set-keychain-settings -l -u -t 300 "$KC"
  add_to_search_list
}

# For build.sh: as unlock, but the idle timeout covers a long compile before Tauri signs (up to 1 hour without use).
# build.sh sets it back to 5 minutes and locks the keychain when it ends, however it ends.
unlock_for_build() {
  unlock
  security set-keychain-settings -l -u -t 3600 "$KC"
}

lock() {
  [ -f "$KC" ] || return 0
  security set-keychain-settings -l -u -t 300 "$KC" 2>/dev/null || true
  security lock-keychain "$KC"
}

setup() {
  if [ ! -f "$KC" ]; then
    [ ! -e "$OLD_PW_FILE" ] || die "$OLD_PW_FILE is left from an older setup but $KC is gone: delete that file and run setup again"
    echo "Choose a password for the signing keychain (not your Mac password; a long one, kept in your own password"
    echo "manager). You type it when build.sh signs. security asks twice; nothing is shown."
    security create-keychain "$KC"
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
    # Only codesign may use the key without asking (not /usr/bin/security: that would let any script export it).
    # The .p12's own throwaway password is the only one on this command line: it protects a file deleted right after.
    security import "$tmp/id.p12" -k "$KC" -f pkcs12 -P "$P12_PW" -T /usr/bin/codesign >/dev/null
    unset P12_PW
    rm -rf "$TMPD"; TMPD=""
    echo "Made the \"$NAME\" code-signing certificate (10 years) in $KC."
  fi

  # Lets codesign (an Apple tool) use the key without a dialog; no other partition (no team IDs, no other apps).
  # Without -k, security asks for the keychain's password on the terminal.
  echo "Once more, the signing keychain's password (lets codesign use the key without a dialog):"
  security set-key-partition-list -S apple-tool:,apple:,codesign: -s "$KC" >/dev/null
  local sha
  sha="$(identity_sha1)"
  [ -n "$sha" ] || die "the \"$NAME\" identity isn't in $KC after setup"
  echo "Identity: \"$NAME\" (SHA-1 $sha)"
  echo "Keychain: $KC"
  echo
  echo "Build with:"
  echo "  export DALUDI_SIGN_IDENTITY=\"$NAME\""
  echo "build.sh asks for the keychain's password when it signs, and locks the keychain again when it ends."
  lock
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
  [ ! -e "$OLD_PW_FILE" ] || echo "Old stored password file: $OLD_PW_FILE (run once: $0 rekey)"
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
  lock
  echo "Trusted. Check with: $0 status"
}

# Once, for a keychain an older version of this script made with a random password kept in $OLD_PW_FILE: you choose a
# new password, then the file is deleted. The old password goes through the clipboard (never on a command line or the
# screen) for you to paste at security's "Old Password" prompt, and the clipboard is emptied afterwards.
rekey() {
  [ -f "$KC" ] || die "no keychain at $KC (run: $0 setup)"
  [ -s "$OLD_PW_FILE" ] || die "no stored password file at $OLD_PW_FILE: nothing to do"
  command -v pbcopy >/dev/null 2>&1 || die "pbcopy is missing: run this in Terminal on the Mac"
  echo "The old (random) keychain password is now on the clipboard: paste it (Cmd+V) at \"Old Password\"."
  echo "Then type a new password twice (not your Mac password; keep it in your password manager)."
  pbcopy < "$OLD_PW_FILE"
  if security set-keychain-password "$KC"; then
    pbcopy < /dev/null
    rm -f "$OLD_PW_FILE"
    rmdir "$CONF_DIR" 2>/dev/null || true
    lock
    echo "Done: the keychain uses your password now, $OLD_PW_FILE is deleted and the keychain is locked."
  else
    pbcopy < /dev/null
    die "the password wasn't changed (the old one is still in $OLD_PW_FILE); try again"
  fi
}

case "${1:-setup}" in
  setup) setup ;;
  unlock) unlock; echo "Unlocked $KC (it locks itself after 5 minutes without use, or on sleep)." ;;
  unlock-for-build) unlock_for_build ;;
  lock) lock; echo "Locked $KC." ;;
  rekey) rekey ;;
  status) status ;;
  trust) trust ;;
  *) echo "usage: $0 [setup|unlock|lock|status|trust|rekey]" >&2; exit 2 ;;
esac
