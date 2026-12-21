#!/bin/bash
# Sets up the "Daludi Balu Local" code-signing certificate on this Mac, so build.sh signs Balu - Daludi with the same
# identity every time and macOS keeps its Microphone, Accessibility and Screen Recording permissions across builds.
# Run it in Terminal as the Mac user who builds (over SSH, use `ssh -t` so it can ask for the password). Self-signed: it
# only helps on this Mac; apps for other people need an Apple Developer ID and notarization.
#
#   mac-signing-setup.sh [setup]   make the certificate (once) in its own keychain, let codesign use it
#   mac-signing-setup.sh unlock    unlock the keychain by hand (build.sh does it for you when it signs)
#   mac-signing-setup.sh lock      lock it now
#   mac-signing-setup.sh forget    delete the keychain's password saved in the login keychain (asked again next time)
#   mac-signing-setup.sh status    identity, SHA-1, trusted or not, keychain path, password saved or not (no secrets)
#   mac-signing-setup.sh trust     ask macOS to trust the certificate for code signing (you type your password)
#   mac-signing-setup.sh rekey     once, for a keychain made by an older version of this script (password in a file)
#
# The private key never leaves this Mac: it is made in a temporary folder (deleted on exit) and lives only in
# ~/Library/Keychains/daludi-balu.keychain-db. You choose that keychain's password at setup (`security` asks for it on
# the terminal). The keychain locks itself after 5 minutes without use and when the Mac sleeps, and build.sh locks it
# again when it ends.
#
# Unlocking (unlock, and build.sh through unlock-for-build): the first time, a macOS dialog asks for the password (up to
# 3 tries); once it opens the keychain, it's saved in your login keychain (a password item "daludi-balu-signing-keychain",
# that only /usr/bin/security may read without asking, stored as hex so any character survives), and later builds
# unlock with it silently. scripts/kcunlock.swift (compiled on demand into ~/.config/daludi-balu) does the unlocking:
# the password goes to it, and into the login keychain, through pipes, never on a command line (other users can read
# command lines with ps), in a file, a log or on the screen. A saved password that no longer opens the keychain is
# deleted and the dialog asks again. Without the dialog (no GUI session, e.g. over SSH) `security` asks on the terminal
# and nothing is saved.
#
# Limits: while the keychain is unlocked, any program running as this Mac user can ask codesign to sign with this
# certificate, and so pass as Balu for the permissions macOS gave it. Keep the unlocked time short (build.sh does).
# While the password is saved, any program running as this Mac user can also read it through /usr/bin/security
# without a dialog, and so unlock the keychain whenever it likes: the same kind of risk. `forget` deletes it.
set -euo pipefail
umask 077

NAME="Daludi Balu Local"
KC="$HOME/Library/Keychains/daludi-balu.keychain-db"
# Older versions of this script kept a random keychain password here; `rekey` replaces it with one you choose.
CONF_DIR="$HOME/.config/daludi-balu"
OLD_PW_FILE="$CONF_DIR/keychain-password"
# The saved password: a generic password in the login keychain (by name, so the path has no spaces for `security -i`).
LOGIN_KC="login.keychain"
SAVED_SERVICE="daludi-balu-signing-keychain"
SAVED_ACCOUNT="${USER:-$(id -un)}"
# The unlock helper: its source beside this script, built on demand into $CONF_DIR.
KCUNLOCK_SRC="$(cd "$(dirname "$0")" && pwd)/kcunlock.swift"
KCUNLOCK="$CONF_DIR/kcunlock"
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
# security's output is read whole first: under pipefail, a reader that stops early (head, grep -q) can make security
# die of SIGPIPE and the pipeline fail although it found what it looked for.
identity_sha1() {
  [ -f "$KC" ] || return 0
  local out
  out="$(security find-identity -p codesigning "$KC" 2>/dev/null || true)"
  printf '%s\n' "$out" | grep -F "\"$NAME\"" | sed -n 's/^ *[0-9]*) \([0-9A-F]\{40\}\) .*/\1/p' | sed -n 1p || true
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

# Is the keychain's password saved in the login keychain? Attributes only: the password itself isn't read.
saved_exists() {
  security find-generic-password -a "$SAVED_ACCOUNT" -s "$SAVED_SERVICE" "$LOGIN_KC" >/dev/null 2>&1
}

# Deletes the saved password, if there is one.
forget_saved() {
  saved_exists || return 0
  security delete-generic-password -a "$SAVED_ACCOUNT" -s "$SAVED_SERVICE" "$LOGIN_KC" >/dev/null 2>&1
}

# Saves the password (hex, in $PW_HEX) in the login keychain. The command goes to `security -i` on stdin, so the
# password is never on a command line; only /usr/bin/security may read the item (-T), and it made it, so no dialog.
save_password() {
  printf 'add-generic-password -U -a %s -s %s -T /usr/bin/security -w %s %s\n' \
    "$SAVED_ACCOUNT" "$SAVED_SERVICE" "$PW_HEX" "$LOGIN_KC" | security -i >/dev/null 2>&1 || true
  if saved_exists; then
    echo "Saved the password in your login keychain: later builds unlock without asking (undo: $0 forget)."
  else
    echo "Couldn't save the password in your login keychain: it will be asked again next time." >&2
  fi
}

# The unlock helper (scripts/kcunlock.swift), compiled when it's missing or older than its source.
kcunlock_helper() {
  [ -x "$KCUNLOCK" ] && [ ! "$KCUNLOCK_SRC" -nt "$KCUNLOCK" ] && return 0
  [ -f "$KCUNLOCK_SRC" ] || { echo "No $KCUNLOCK_SRC." >&2; return 1; }
  local swiftc=()
  if command -v xcrun >/dev/null 2>&1; then swiftc=(xcrun swiftc)
  elif command -v swiftc >/dev/null 2>&1; then swiftc=(swiftc)
  else echo "No Swift compiler (install the Xcode Command Line Tools) for the unlock helper." >&2; return 1; fi
  mkdir -p "$CONF_DIR"; chmod 700 "$CONF_DIR"
  rm -f "$KCUNLOCK.tmp"
  if ! "${swiftc[@]}" -O -suppress-warnings -o "$KCUNLOCK.tmp" "$KCUNLOCK_SRC" >&2; then
    rm -f "$KCUNLOCK.tmp"; echo "Couldn't compile $KCUNLOCK_SRC." >&2; return 1
  fi
  chmod 700 "$KCUNLOCK.tmp"
  mv -f "$KCUNLOCK.tmp" "$KCUNLOCK"
}

# With the saved password, silently: 0 unlocked, 1 not (no saved password, or it failed; a wrong one is deleted).
unlock_saved() {
  saved_exists || return 1
  kcunlock_helper || return 1
  local st
  set +e
  security find-generic-password -a "$SAVED_ACCOUNT" -s "$SAVED_SERVICE" -w "$LOGIN_KC" 2>/dev/null | "$KCUNLOCK" "$KC"
  st=("${PIPESTATUS[@]}")
  set -e
  if [ "${st[0]}" != 0 ]; then echo "Couldn't read the saved password from your login keychain." >&2; return 1; fi
  case "${st[1]}" in
    0) echo "Unlocked the signing keychain with the password saved in your login keychain."; return 0 ;;
    1) echo "The saved password no longer opens the signing keychain: deleting it."
       forget_saved; return 1 ;;
    *) return 1 ;;
  esac
}

# Asks with a macOS dialog (hidden answer), up to 3 tries, and saves the password that opens the keychain. The password
# only lives in shell variables (osascript's stdout, then hex into the helper's and `security -i`'s stdin).
# 0 unlocked; 2 no dialog or no helper here (use the terminal). Cancel or 3 wrong passwords stop the script.
unlock_dialog() {
  command -v osascript >/dev/null 2>&1 || return 2
  kcunlock_helper || return 2
  local tries=0 out st PW_HEX msg="Password of the Balu signing keychain (daludi-balu.keychain-db), the one you chose at setup. Balu saves it in your login keychain so later builds don't ask."
  while [ "$tries" -lt 3 ]; do
    # "ok:<password>", or "cancel"; osascript fails without a GUI session.
    out="$(osascript -e 'on run argv' -e 'try' \
      -e 'return "ok:" & (text returned of (display dialog (item 1 of argv) default answer "" with hidden answer with title "Balu" with icon caution buttons {"Cancel", "Unlock"} default button "Unlock" cancel button "Cancel"))' \
      -e 'on error number -128' -e 'return "cancel"' -e 'end try' -e 'end run' "$msg" 2>/dev/null)" || { unset out; return 2; }
    case "$out" in
      cancel) die "cancelled in the dialog: the signing keychain stays locked" ;;
      ok:) tries=$((tries + 1)); msg="No password typed ($tries of 3). Password of the Balu signing keychain (daludi-balu.keychain-db)."
           continue ;;
      ok:*) ;;
      *) unset out; return 2 ;;
    esac
    PW_HEX="$(printf '%s' "${out#ok:}" | od -An -v -tx1 | tr -d ' \n')"
    unset out
    set +e
    printf '%s' "$PW_HEX" | "$KCUNLOCK" "$KC"
    st=$?
    set -e
    case "$st" in
      0) save_password; unset PW_HEX; return 0 ;;
      1) tries=$((tries + 1)); msg="Wrong password ($tries of 3). Password of the Balu signing keychain (daludi-balu.keychain-db)." ;;
      *) unset PW_HEX; return 2 ;;
    esac
    unset PW_HEX
  done
  die "wrong password 3 times: the signing keychain stays locked and nothing was saved"
}

# security asks for the password on the terminal; nothing is saved.
unlock_terminal() {
  echo "Unlocking the signing keychain: type its password (the one you chose at setup, not shown)."
  security unlock-keychain "$KC"
}

# Locking itself again after 5 minutes without use and on sleep, and in the search list (codesign and find-identity
# look there).
after_unlock() {
  security set-keychain-settings -l -u -t 300 "$KC"
  add_to_search_list
}

# For setup and trust, run in Terminal: security asks for the password there.
unlock() {
  [ -f "$KC" ] || die "no keychain at $KC (run: $0 setup)"
  no_old_password_file
  unlock_terminal
  after_unlock
}

# For unlock and build.sh: the saved password, else the dialog (which saves it), else the terminal.
unlock_auto() {
  [ -f "$KC" ] || die "no keychain at $KC (run: $0 setup)"
  no_old_password_file
  if ! unlock_saved; then
    local st=0
    unlock_dialog || st=$?
    if [ "$st" != 0 ]; then
      echo "No macOS dialog here (no GUI session, or no unlock helper): the password is asked on the terminal, not saved."
      unlock_terminal
    fi
  fi
  after_unlock
}

# For build.sh: as unlock, but the idle timeout covers a long compile before Tauri signs (up to 1 hour without use).
# build.sh sets it back to 5 minutes and locks the keychain when it ends, however it ends.
unlock_for_build() {
  unlock_auto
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
  echo "build.sh asks for the keychain's password (a macOS dialog) the first time it signs and saves it in your login"
  echo "keychain, so later builds don't ask (undo: $0 forget); it locks the keychain again when it ends."
  lock
}

status() {
  local sha trusted="no"
  echo "Keychain: $KC$([ -f "$KC" ] || echo ' (missing: run setup)')"
  if saved_exists; then echo "Password saved in the login keychain: yes"; else echo "Password saved in the login keychain: no"; fi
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
  unlock) unlock_auto; echo "Unlocked $KC (it locks itself after 5 minutes without use, or on sleep)." ;;
  unlock-for-build) unlock_for_build ;;
  lock) lock; echo "Locked $KC." ;;
  forget)
    if ! saved_exists; then echo "No password for $KC saved in the login keychain: nothing to forget."
    elif forget_saved; then echo "Deleted the password for $KC saved in the login keychain: the next unlock asks for it."
    else die "couldn't delete the saved password (look for \"$SAVED_SERVICE\" in Keychain Access)"; fi ;;
  rekey) rekey ;;
  status) status ;;
  trust) trust ;;
  *) echo "usage: $0 [setup|unlock|lock|forget|status|trust|rekey]" >&2; exit 2 ;;
esac
