#!/usr/bin/env bash
# Balu - Daludi installer for macOS and Linux, from the releases of analistasistemas-bit/balu-daludi.
#
#   curl -fsSL https://raw.githubusercontent.com/analistasistemas-bit/balu-daludi/main/get.sh -o get.sh
#   less get.sh        # read it first
#   bash get.sh
#
# It finds the release (the latest, or --version), downloads the file for this computer and SHA256SUMS.txt from that
# same release, and stops before installing anything if the checksum file is missing, has no line for the file, or
# the SHA-256 doesn't match. (A checksum from the same release catches a broken or swapped download; it can't help
# if the release itself was replaced, so only use releases you trust.)
# macOS: puts "Balu - Daludi.app" in /Applications (or ~/Applications when /Applications isn't writable). An app that
# is already there is moved to the Trash (not deleted) once the new one is in place. macOS's quarantine flag is never
# removed: if macOS refuses to open the app, it is because the build isn't notarized; decide for yourself.
# Linux (beta, x86_64): puts the AppImage in ~/Applications (the one before is kept as .previous) and adds a menu entry.
#
# Options:
#   --version <tag>   install that release (for example v1.0.0) instead of the latest
#   --no-open         install only, don't start Balu
#   -h, --help        show this help
#
# Environment:
#   BALU_VERSION      same as --version
#   BALU_REPO         GitHub owner/repo to download from (default analistasistemas-bit/balu-daludi)
#   BALU_URL          exact file URL to install instead (file:// works; used for testing); needs BALU_SUMS_URL
#   BALU_SUMS_URL     the SHA256SUMS.txt to check BALU_URL against
#   BALU_APP_DIR      folder to install into (default /Applications on macOS, ~/Applications on Linux)
#
# Written for bash 3.2 (stock macOS). The whole script lives in main(), called on the last line, so a
# download cut off halfway through runs nothing.

set -euo pipefail

APP_NAME="Balu - Daludi"
APP_ID="br.daludi.balu"
SUMS_NAME="SHA256SUMS.txt"

say()  { printf '%s\n' "$*"; }
warn() { printf 'warning: %s\n' "$*" >&2; }
die()  { printf 'error: %s\n' "$1" >&2; exit "${2:-1}"; }
have() { command -v "$1" >/dev/null 2>&1; }

usage() { sed -n '2,27p' "${BASH_SOURCE[0]:-$0}" 2>/dev/null | sed 's/^# \{0,1\}//' || true; }

# Release asset names: the ones the README's "Release" steps upload (names without spaces), listed in SHA256SUMS.txt.
asset_for() {
  case "$1" in
    Darwin-arm64) echo "Balu-Daludi-macos-arm64.dmg" ;;
    Darwin-x86_64) echo "Balu-Daludi-macos-x64.dmg" ;;
    Linux-x86_64) echo "Balu-Daludi-linux-x64.AppImage" ;;
    *) return 1 ;;
  esac
}

sha256_of() {
  if have sha256sum; then sha256sum "$1" | awk '{print $1}'
  elif have shasum; then shasum -a 256 "$1" | awk '{print $1}'
  else die "no sha256sum or shasum here, so the download can't be checked." 69
  fi
}

# Stops unless <file>'s SHA-256 is the one <sums> lists for <name> ("<hash>  <name>" or "<hash> *<name>").
verify_sha256() {
  local file="$1" sums="$2" name="$3" want got
  [ -s "$sums" ] || die "the release has no $SUMS_NAME, so $name can't be checked. Nothing was installed."
  want="$(awk -v n="$name" '$2 == n || $2 == "*" n { print tolower($1); exit }' "$sums")"
  printf '%s' "$want" | grep -Eq '^[0-9a-f]{64}$' \
    || die "$SUMS_NAME has no SHA-256 for $name. Nothing was installed."
  got="$(sha256_of "$file" | tr 'A-F' 'a-f')"
  if [ "$got" != "$want" ]; then
    die "SHA-256 mismatch for $name (expected $want, got $got). The download is broken or not the released file. Nothing was installed."
  fi
  say "-> SHA-256 ok ($got)"
}

install_macos() {
  local file="$1" tmp="$2" open="$3" mnt app dest target old=""
  mnt="$tmp/mnt"
  mkdir -p "$mnt"
  hdiutil attach -nobrowse -readonly -noautoopen -mountpoint "$mnt" "$file" >/dev/null 2>&1 \
    || die "couldn't open the downloaded disk image."
  app=""
  for app in "$mnt"/*.app; do break; done
  if [ -z "$app" ] || [ ! -d "$app" ]; then
    hdiutil detach -quiet "$mnt" || true
    die "the disk image has no app inside."
  fi

  dest="${BALU_APP_DIR:-/Applications}"
  if [ -z "${BALU_APP_DIR:-}" ] && [ ! -w "$dest" ]; then
    dest="$HOME/Applications"
    mkdir -p "$dest"
    warn "/Applications isn't writable for this user, so Balu goes in $dest."
  fi
  target="$dest/$APP_NAME.app"

  # Quit a running copy first so the new one replaces it cleanly, waiting up to 5 s for it and its helpers.
  osascript -e "tell application id \"$APP_ID\" to quit" >/dev/null 2>&1 || true
  pkill -f "/$APP_NAME\\.app/Contents/MacOS/" >/dev/null 2>&1 || true
  for _ in 1 2 3 4 5; do pgrep -f "/$APP_NAME\\.app/Contents/MacOS/" >/dev/null 2>&1 || break; sleep 1; done

  # The copy already there is set aside (not deleted): put back if the new one can't be copied, else moved to the Trash.
  if [ -e "$target" ]; then
    old="$dest/.$APP_NAME.app.previous-$$"
    mv "$target" "$old" || { hdiutil detach -quiet "$mnt" || true; die "couldn't move the installed $APP_NAME.app aside; nothing was changed."; }
  fi
  say "-> installing to $target"
  if ! ditto "$app" "$target"; then
    rm -rf "$target"
    [ -z "$old" ] || mv "$old" "$target"
    hdiutil detach -quiet "$mnt" || true
    die "couldn't copy $APP_NAME.app to $dest; the version you had is still there."
  fi
  hdiutil detach -quiet "$mnt" || true
  if [ -n "$old" ]; then
    local trash="$HOME/.Trash/$APP_NAME $(date +%Y%m%d-%H%M%S).app"
    if mv "$old" "$trash" 2>/dev/null; then say "-> the version you had is in the Trash"
    else warn "the version you had is still in $old; delete it yourself when you're sure."
    fi
  fi

  if [ "$open" -eq 1 ]; then open "$target"; fi
  say "$APP_NAME is installed in $target"
}

install_linux() {
  local file="$1" open="$2" dir bin apps
  dir="${BALU_APP_DIR:-$HOME/Applications}"
  mkdir -p "$dir"
  bin="$dir/Balu-Daludi.AppImage"
  apps="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
  mkdir -p "$apps"

  pkill -f "$bin" >/dev/null 2>&1 || true
  say "-> installing to $bin"
  cp "$file" "$bin.new"
  chmod +x "$bin.new"
  if [ -e "$bin" ]; then mv -f "$bin" "$bin.previous"; say "-> the version you had is kept as $bin.previous"; fi
  mv -f "$bin.new" "$bin"

  cat > "$apps/balu-daludi.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=$APP_NAME
Comment=AI desktop companion
Exec="$bin" %U
Terminal=false
Categories=Utility;
EOF

  if ! ldconfig -p 2>/dev/null | grep -q 'libfuse\.so\.2'; then
    warn "AppImages need FUSE 2 (libfuse2 / fuse-libs). If Balu doesn't start, install it with your package manager."
  fi

  if [ "$open" -eq 1 ]; then
    if [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
      nohup "$bin" >/dev/null 2>&1 &
    else
      say "No desktop session found, so Balu wasn't started. Start it from your app menu."
    fi
  fi
  say "$APP_NAME is installed in $bin"
}

main() {
  local version="${BALU_VERSION:-}" open=1
  local repo="${BALU_REPO:-analistasistemas-bit/balu-daludi}"

  while [ $# -gt 0 ]; do
    case "$1" in
      --version) [ $# -ge 2 ] || die "--version needs a release tag, for example v1.0.0" 64; version="$2"; shift 2 ;;
      --version=*) version="${1#--version=}"; shift ;;
      --no-open) open=0; shift ;;
      -h|--help) usage; exit 0 ;;
      *) die "unknown option: $1 (try --help)" 64 ;;
    esac
  done

  if [ "$(id -u)" -eq 0 ]; then
    die "please don't run this as root (or with sudo). Run it as your normal user."
  fi
  have curl || die "curl is missing. Install it and run this again." 69

  local os arch
  os="$(uname -s)"
  arch="$(uname -m)"
  case "$arch" in aarch64) arch="arm64" ;; amd64) arch="x86_64" ;; esac
  # A shell running under Rosetta reports x86_64 on Apple silicon; install the native build anyway.
  if [ "$os" = Darwin ] && [ "$(sysctl -n sysctl.proc_translated 2>/dev/null || echo 0)" = 1 ]; then arch="arm64"; fi

  local name
  name="$(asset_for "$os-$arch")" || die "there's no Balu build for $os $arch. Builds exist for macOS (Apple silicon and Intel) and Linux x86_64; Windows uses get.ps1." 1
  if [ "$os" = Darwin ] && ! { have hdiutil && have ditto; }; then die "hdiutil and ditto are missing; is this really macOS?" 69; fi

  local url="${BALU_URL:-}" sums_url="${BALU_SUMS_URL:-}"
  if [ -n "$url" ]; then
    [ -n "$sums_url" ] || die "BALU_URL needs BALU_SUMS_URL (the $SUMS_NAME to check it against)." 64
  else
    # One tag for both files, so the checksum file and the app come from the same release.
    if [ -z "$version" ]; then
      version="$(curl -fsSLI -o /dev/null -w '%{url_effective}' "https://github.com/$repo/releases/latest" | sed -n 's#.*/releases/tag/##p')" || true
      [ -n "$version" ] || die "couldn't find the latest release of $repo. Check your internet connection, or pass --version." 1
    fi
    url="https://github.com/$repo/releases/download/$version/$name"
    sums_url="https://github.com/$repo/releases/download/$version/$SUMS_NAME"
  fi

  local tmp
  tmp="$(mktemp -d 2>/dev/null || mktemp -d -t balu)"
  # shellcheck disable=SC2064
  trap "hdiutil detach -quiet '$tmp/mnt' >/dev/null 2>&1 || true; rm -rf '$tmp'" EXIT INT TERM

  say "$APP_NAME installer${version:+ ($version)}"
  say "-> downloading $sums_url"
  curl -fsSL "$sums_url" -o "$tmp/$SUMS_NAME" \
    || die "the release has no $SUMS_NAME ($sums_url), so the download can't be checked. Nothing was installed." 1
  say "-> downloading $url"
  curl -fL --progress-bar "$url" -o "$tmp/$name" \
    || die "download failed: $url. Check your internet connection, or that the release exists." 1
  verify_sha256 "$tmp/$name" "$tmp/$SUMS_NAME" "$name"

  if [ "$os" = Darwin ]; then install_macos "$tmp/$name" "$tmp" "$open"
  else install_linux "$tmp/$name" "$open"
  fi
}

main "$@"
