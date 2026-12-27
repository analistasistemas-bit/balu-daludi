// macOS signing, tested on macOS and Linux with stand-ins for codesign, security and uname on PATH: scripts/macsign.sh (which
// identity build.sh signs with, the codesign stand-in that adds each identifier and the fixed designated requirement,
// and the check that warns about any requirement without "certificate leaf"), build.sh's use of it and its build
// without updater files when there's no TAURI_SIGNING_PRIVATE_KEY, and scripts/mac-signing-setup.sh (made once,
// idempotent, the keychain password typed at security's prompt, never in a file, an argument or a log, auto-lock,
// rekey off an older stored password) and build.sh's unlock and lock around the build, including its reading of
// security's whole output (no SIGPIPE). The saved password (dialog, login keychain) is in macsign-saved.test.mjs. Run: npm test
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// macOS-only scripts: they run here on macOS and Linux (CI runs both). Not on Windows, where Git Bash rewrites HOME
// and every path it passes on (C:\… becomes /c/…) and Node can't start a #!/bin/bash stand-in such as the codesign shim.
if (process.platform === 'win32') {
  console.log('macsign: skipped on Windows (macOS signing scripts; tested on macOS and Linux)');
  process.exit(0);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const TAURI = path.resolve(here, '../..');
const MACSIGN = path.join(TAURI, 'scripts/macsign.sh'), SETUP = path.join(TAURI, 'scripts/mac-signing-setup.sh');
const BUILD = fs.readFileSync(path.join(TAURI, 'build.sh'), 'utf8');
const SHA = 'AB12CD34EF56AB12CD34EF56AB12CD34EF56AB12', DEVID = '1111111111111111111111111111111111111111';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'macsign-'));
const bin = path.join(tmp, 'bin');
fs.mkdirSync(bin);
const stub = (name, body) => fs.writeFileSync(path.join(bin, name), `#!/bin/bash\n${body}\n`, { mode: 0o755 });
const env = (extra = {}) => {
  const e = { ...process.env, PATH: `${bin}:${process.env.PATH}`, ...extra };
  for (const k of ['DALUDI_SIGN_IDENTITY', 'APPLE_SIGNING_IDENTITY', 'DALUDI_SIGN_SHA1', 'DALUDI_APP_ID']) if (!(k in extra)) delete e[k];
  return e;
};
const sh = (file, args, extra) => spawnSync('bash', [file, ...args], { encoding: 'utf8', env: env(extra) });

try {
  for (const f of [MACSIGN, SETUP, path.join(TAURI, 'build.sh')]) assert.equal(spawnSync('bash', ['-n', f]).status, 0, `${f} parses`);

  // ---------- which identity ----------
  // find-identity: with -v only the valid (Developer ID) one; without -v the self-signed one too.
  stub('security', `
[ "$1" = find-identity ] || exit 1
if [ "$2" = -v ]; then [ -n "$STUB_DEVID" ] && echo "  1) ${DEVID} \\"Developer ID Application: Daludi (TEAM1)\\""; echo "     1 valid identities found"; exit 0; fi
echo "Policy: Code Signing"; echo "  Matching identities"
[ -n "$STUB_DEVID" ] && echo "  1) ${DEVID} \\"Developer ID Application: Daludi (TEAM1)\\""
[ -n "$STUB_LOCAL" ] && echo "  2) ${SHA} \\"Daludi Balu Local\\" (CSSMERR_TP_NOT_TRUSTED)"
echo "  2 identities found"`);
  const identity = (extra) => sh(MACSIGN, ['identity'], extra);
  let r = identity({ DALUDI_SIGN_IDENTITY: 'Mine', APPLE_SIGNING_IDENTITY: 'Apple', STUB_DEVID: '1', STUB_LOCAL: '1' });
  assert.equal(r.stdout.trim(), 'Mine', 'DALUDI_SIGN_IDENTITY first');
  assert.equal(identity({ APPLE_SIGNING_IDENTITY: 'Apple', STUB_DEVID: '1' }).stdout.trim(), 'Apple', 'then APPLE_SIGNING_IDENTITY');
  assert.equal(identity({ STUB_DEVID: '1', STUB_LOCAL: '1' }).stdout.trim(), 'Developer ID Application: Daludi (TEAM1)', 'then a Developer ID');
  r = identity({ STUB_LOCAL: '1' });
  assert.equal(r.stdout.trim(), SHA, 'then "Daludi Balu Local", by SHA-1');
  assert.equal(r.stderr, '');
  r = identity({});
  assert.equal(r.stdout.trim(), '-', 'else ad-hoc');
  assert.match(r.stderr, /WARNING: no signing certificate found[^]*ad-hoc/);
  assert.equal(sh(MACSIGN, ['sha1', 'Daludi Balu Local'], { STUB_LOCAL: '1' }).stdout.trim(), SHA);
  assert.equal(sh(MACSIGN, ['sha1', 'Developer ID Application: Daludi (TEAM1)'], { STUB_DEVID: '1' }).stdout.trim(), DEVID);
  assert.equal(sh(MACSIGN, ['sha1', SHA.toLowerCase()]).stdout.trim(), SHA, 'a SHA-1 is its own');
  assert.equal(sh(MACSIGN, ['sha1', '-']).stdout, '', 'ad-hoc has none');
  assert.equal(sh(MACSIGN, ['sha1', 'Daludi Balu']).stdout, '', 'names match exactly, not a prefix');

  // ---------- the codesign stand-in ----------
  const log = path.join(tmp, 'codesign.log'), real = path.join(tmp, 'real-codesign');
  fs.writeFileSync(real, `#!/bin/bash\nfor a in "$@"; do printf '%s\\n' "$a"; done > "${log}"\n`, { mode: 0o755 });
  const sign = (target, extra) => {
    const tauriArgs = ['--force', '-s', extra.DALUDI_SIGN_SHA1 || '-', '--options', 'runtime', '--entitlements', 'Jarvis.entitlements', target];
    const x = sh(MACSIGN, ['codesign', ...tauriArgs], { DALUDI_REAL_CODESIGN: real, DALUDI_APP_ID: 'br.daludi.balu', ...extra });
    assert.equal(x.status, 0, x.stderr);
    return fs.readFileSync(log, 'utf8').trimEnd().split('\n');
  };
  const req = (id) => `=designated => identifier "${id}" and certificate leaf = H"${SHA}"`;
  const base = ['--force', '-s', SHA, '--options', 'runtime', '--entitlements', 'Jarvis.entitlements'];
  const app = '/x/bundle/macos/Balu - Daludi.app';
  assert.deepEqual(sign(app, { DALUDI_SIGN_SHA1: SHA }), [...base, '--identifier', 'br.daludi.balu', '--requirements', req('br.daludi.balu'), app]);
  for (const [h, id] of [['jarvis-hands', 'hands'], ['jarvis-voice', 'voice'], ['jarvis-node', 'node']]) {
    const p = `${app}/Contents/MacOS/${h}`;
    assert.deepEqual(sign(p, { DALUDI_SIGN_SHA1: SHA }), [...base, '--identifier', `br.daludi.balu.${id}`, '--requirements', req(`br.daludi.balu.${id}`), p], h);
  }
  // Ad-hoc: stable identifiers, no certificate to name.
  assert.deepEqual(sign(`${app}/Contents/MacOS/jarvis-voice`, {}), ['--force', '-s', '-', '--options', 'runtime', '--entitlements', 'Jarvis.entitlements', '--identifier', 'br.daludi.balu.voice', `${app}/Contents/MacOS/jarvis-voice`]);
  // The DMG and anything that isn't signing pass straight through.
  assert.deepEqual(sign('/x/bundle/dmg/Balu - Daludi_1.0.0_aarch64.dmg', { DALUDI_SIGN_SHA1: SHA }), [...base, '/x/bundle/dmg/Balu - Daludi_1.0.0_aarch64.dmg']);
  r = sh(MACSIGN, ['codesign', '--verify', '--deep', app], { DALUDI_REAL_CODESIGN: real });
  assert.deepEqual(fs.readFileSync(log, 'utf8').trimEnd().split('\n'), ['--verify', '--deep', app]);

  // build.sh's shim: the same line it writes, run as `codesign` from PATH.
  const shimLine = BUILD.match(/^\s*printf '(#!\/bin\/bash\\nexec "%s" codesign "\$@"\\n)' "\$MACSIGN" > "\$SHIM\/codesign"/m);
  assert.ok(shimLine, 'build.sh writes the codesign shim');
  const shimDir = path.join(tmp, 'shim');
  fs.mkdirSync(shimDir);
  assert.equal(spawnSync('bash', ['-c', `printf '${shimLine[1]}' "$MACSIGN" > "$SHIM/codesign" && chmod +x "$SHIM/codesign"`], { env: { ...process.env, MACSIGN, SHIM: shimDir } }).status, 0);
  r = spawnSync('codesign', ['--force', '-s', SHA, `${app}/Contents/MacOS/jarvis-node`], { encoding: 'utf8', env: { ...env({ DALUDI_REAL_CODESIGN: real, DALUDI_SIGN_SHA1: SHA, DALUDI_APP_ID: 'br.daludi.balu' }), PATH: `${shimDir}:${process.env.PATH}` } });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(fs.readFileSync(log, 'utf8').trimEnd().split('\n'), ['--force', '-s', SHA, '--identifier', 'br.daludi.balu.node', '--requirements', req('br.daludi.balu.node'), `${app}/Contents/MacOS/jarvis-node`]);

  // ---------- the check after signing ----------
  const appDir = path.join(tmp, 'Balu - Daludi.app'), macos = path.join(appDir, 'Contents/MacOS');
  fs.mkdirSync(macos, { recursive: true });
  for (const f of ['balu-daludi', 'jarvis-hands', 'jarvis-voice', 'jarvis-node']) fs.writeFileSync(path.join(macos, f), '', { mode: 0o755 });
  // codesign -dr - <path>: "Executable=" on stderr, the requirement on stdout; STUB_BAD lists files signed ad-hoc.
  stub('codesign', `
[ "$1" = -dr ] && [ "$2" = - ] || exit 9
echo "Executable=$3" >&2
b="$(basename "$3")"
case ":$STUB_BAD:" in *":$b:"*) echo "designated => cdhash H\\"0123456789abcdef0123456789abcdef01234567\\""; exit 0 ;; esac
[ "$b" = "$STUB_UNSIGNED" ] && { echo "$3: code object is not signed at all" >&2; exit 1; }
echo "designated => identifier \\"br.daludi.balu.$b\\" and certificate leaf = H\\"${SHA}\\""`);
  const check = (args, extra) => sh(MACSIGN, ['check', ...args], extra);
  r = check([appDir], {});
  assert.equal(r.status, 0);
  assert.equal(r.stderr, '', 'all named by the certificate: no warning');
  assert.equal(r.stdout.match(/^signature ok: /gm).length, 5, 'the app and its 4 binaries');
  r = check(['--strict', appDir], {});
  assert.equal(r.status, 0);
  r = check([appDir], { STUB_BAD: 'jarvis-voice:jarvis-node' });
  assert.equal(r.status, 0, 'warns without failing (ad-hoc fallback)');
  assert.match(r.stderr, new RegExp(`WARNING: ${macos.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/jarvis-voice\\n`));
  assert.match(r.stderr, /jarvis-node\nWARNING: its designated requirement doesn't name the certificate: cdhash H"/);
  assert.ok(!/jarvis-hands/.test(r.stderr));
  assert.equal(r.stderr.match(/^WARNING: \//gm).length, 2);
  r = check(['--strict', appDir], { STUB_BAD: 'Balu - Daludi.app' });
  assert.equal(r.status, 1, 'strict (a real certificate): a bad requirement fails');
  assert.match(r.stderr, /WARNING: .*Balu - Daludi\.app\n/);
  r = check([appDir], { STUB_UNSIGNED: 'jarvis-hands' });
  assert.match(r.stderr, /jarvis-hands\nWARNING: its designated requirement doesn't name the certificate: \(not signed\)/);
  assert.equal(check([path.join(tmp, 'nope.app')], {}).status, 1);

  // check-bundle: only this build's "<productName>.app". A stale ad-hoc "Jarvis - Daludi.app" from an older build sits
  // beside it in bundle/macos/: listed, not checked, not deleted.
  const bundleMac = path.join(tmp, 'target/release/bundle/macos');
  const mkApp = (name, bins) => {
    const d = path.join(bundleMac, name, 'Contents/MacOS');
    fs.mkdirSync(d, { recursive: true });
    for (const f of bins) fs.writeFileSync(path.join(d, f), '', { mode: 0o755 });
    return path.dirname(path.dirname(d));
  };
  const cur = mkApp('Balu - Daludi.app', ['balu-daludi', 'jarvis-hands', 'jarvis-voice', 'jarvis-node']);
  const stale = mkApp('Jarvis - Daludi.app', ['jarvis-old']);
  const staleBad = { STUB_BAD: 'Jarvis - Daludi.app:jarvis-old' };
  const checkBundle = (args, extra) => sh(MACSIGN, ['check-bundle', ...args], extra);
  assert.equal(check(['--strict', stale], staleBad).status, 1, 'the stale app alone would fail strict');
  r = checkBundle([bundleMac, 'Balu - Daludi', '--strict'], staleBad);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, '', 'the stale app is not checked');
  assert.equal(r.stdout.match(/^signature ok: /gm).length, 5, 'the current app and its 4 binaries');
  assert.ok(!/signature ok: jarvis-old/.test(r.stdout));
  assert.match(r.stdout, /^macsign: not checking "Jarvis - Daludi\.app" in .*\(not this build's app, left as is\)$/m);
  assert.ok(fs.existsSync(path.join(stale, 'Contents/MacOS/jarvis-old')), 'the stale app is left untouched');
  assert.equal(checkBundle([`${bundleMac}/`, 'Balu - Daludi'], staleBad).status, 0, 'ad-hoc build (--warn): same');
  // The current app with a cdhash requirement while a certificate is in use: fails (only --warn passes).
  r = checkBundle([bundleMac, 'Balu - Daludi', '--strict'], { STUB_BAD: 'Balu - Daludi.app' });
  assert.equal(r.status, 1, 'strict: the current app ad-hoc fails');
  assert.match(r.stderr, /WARNING: .*Balu - Daludi\.app\nWARNING: its designated requirement doesn't name the certificate: cdhash H"/);
  assert.ok(!/Jarvis/.test(r.stderr));
  r = checkBundle([bundleMac, 'Balu - Daludi'], { STUB_BAD: 'jarvis-voice' });
  assert.equal(r.status, 0, 'ad-hoc build: warns only');
  assert.match(r.stderr, /jarvis-voice\nWARNING: /);
  // A successful build that left no "<productName>.app": a clear failure, even with other apps there.
  r = checkBundle([bundleMac, 'Other Name', '--strict'], {});
  assert.equal(r.status, 1);
  assert.match(r.stderr, /made no "Other Name\.app" in .*bundle\/macos \(productName in tauri\.conf\.json\)/);
  assert.equal(checkBundle([bundleMac, 'Other Name'], {}).status, 1, 'missing fails without --strict too');
  assert.equal(checkBundle([bundleMac], {}).status, 2, 'usage');
  assert.ok(fs.existsSync(cur) && fs.existsSync(stale), 'no bundle deleted');

  // ---------- build.sh ----------
  assert.ok(!/Jarvis Self-Signed/.test(BUILD), 'the old certificate name is gone');
  assert.match(BUILD, /"\$MACSIGN" identity/);
  assert.match(BUILD, /export PATH="\$SHIM:\$PATH"/);
  // The check after the build: this build's "<productName>.app" (from tauri.conf.json) only, not every .app there.
  assert.match(BUILD, /PRODUCT_NAME="\$\(node -p "require\('\.\/tauri\.conf\.json'\)\.productName"\)"/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(TAURI, 'src-tauri/tauri.conf.json'), 'utf8')).productName, 'Balu - Daludi');
  assert.match(BUILD, /BUNDLE="target\/\$\{TARGET:\+\$TARGET\/\}release\/bundle"/);
  assert.match(BUILD, /"\$MACSIGN" check-bundle "\$BUNDLE\/macos" "\$PRODUCT_NAME" --strict\n/);
  assert.match(BUILD, /else "\$MACSIGN" check-bundle "\$BUNDLE\/macos" "\$PRODUCT_NAME"; fi/);
  assert.ok(!/\/macos\/\*\.app/.test(BUILD), 'no loop over every .app in bundle/macos');
  const off = BUILD.match(/if \[ -z "\$\{TAURI_SIGNING_PRIVATE_KEY:-\}" \]; then\n\s*UPDATER_OFF=\(--config '([^']+)'\)/);
  assert.ok(off, 'no key: the build turns the updater files off');
  assert.deepEqual(JSON.parse(off[1]), { bundle: { createUpdaterArtifacts: false } });
  assert.match(BUILD, /cargo tauri build \$\{TAURI_BUNDLES:\+--bundles \$TAURI_BUNDLES\} \$\{UPDATER_OFF\[@\]\+"\$\{UPDATER_OFF\[@\]\}"\} "\$@"/);
  // The signing and the check run before nothing else touches the bundle: the check comes after `cargo tauri build`.
  assert.ok(BUILD.indexOf('export PATH="$SHIM:$PATH"') < BUILD.indexOf('cargo tauri build') && BUILD.indexOf('cargo tauri build') < BUILD.indexOf('check-bundle'));

  // ---------- mac-signing-setup.sh, against a pretend macOS ----------
  // The security stand-in records every call's arguments (in "calls", and all of them in "allcalls"), never reads the
  // terminal (the real one asks for the keychain's password there) and keeps the keychain's state: "unlocked" exists
  // while it's unlocked, "settings" holds the last set-keychain-settings arguments.
  const home = path.join(tmp, 'home'), state = path.join(tmp, 'state');
  fs.mkdirSync(home); fs.mkdirSync(state);
  stub('uname', 'echo Darwin');
  // No dialog and no unlock helper here, on a Mac either: the real osascript would wait for somebody to answer it, for ever,
  // and the real xcrun would leave a compiled helper in ~/.config/daludi-balu. (Both are used in macsign-saved.test.mjs.)
  stub('osascript', 'echo "execution error: No user interaction allowed. (-1713)" >&2; exit 1');
  stub('xcrun', 'echo "xcrun: error: invalid active developer path" >&2; exit 1');
  // STUB_NOISE: find-identity -v and find-certificate -Z print many other lines around the match (as a keychain full of
  // certificates does): a reader that stops at the match (grep -q) makes the rest of the writes die of SIGPIPE.
  stub('security', `
S="$STUB_STATE"; printf '%s ' "$@" | tee -a "$S/allcalls" >> "$S/calls"; echo | tee -a "$S/allcalls" >> "$S/calls"
noise() { [ -n "$STUB_NOISE" ] || return 0; for ((i = 0; i < $1; i++)); do echo "  0) 0000000000000000000000000000000000000000 \\"Other $i\\""; done; }
cmd="$1"; shift
case "$cmd" in
  create-keychain) kc="\${@: -1}"; mkdir -p "$(dirname "$kc")"; : > "$kc" ;;
  unlock-keychain) [ -z "$STUB_UNLOCK_FAIL" ] || exit 51; : > "$S/unlocked" ;;
  lock-keychain) [ -z "$STUB_LOCK_FAIL" ] || exit 51; rm -f "$S/unlocked" ;;
  set-keychain-settings) printf '%s\\n' "$*" > "$S/settings" ;;
  set-key-partition-list) ;;
  set-keychain-password) [ -z "$STUB_REKEY_FAIL" ] || exit 51 ;;
  list-keychains)
    if [ "$3" = -s ]; then shift 3; printf '%s\\n' "$@" > "$S/list"; else while IFS= read -r k; do echo "    \\"$k\\""; done < "$S/list"; fi ;;
  find-identity)
    if [ "$1" = -v ] && [ -n "$STUB_DEVID" ]; then noise 2000; printf '  1) ${DEVID} "Developer ID Application: Daludi (TEAM1)"\\n'; noise 30000; echo "     1 valid identities found"; exit 0; fi
    [ -f "$S/sha" ] || { echo "     0 identities found"; exit 0; }
    if [ "$1" = -v ] && [ ! -f "$S/trusted" ]; then echo "     0 valid identities found"; exit 0; fi
    noise 2000; echo "  1) $(cat "$S/sha") \\"Daludi Balu Local\\""; noise 30000; echo "     1 identities found" ;;
  import)
    p12="$1"; pw="$(sed -n 's/.*-P \\([^ ]*\\) .*/\\1/p' <<< "$*")"
    openssl pkcs12 -legacy -in "$p12" -passin "pass:$pw" -nokeys 2>/dev/null | openssl x509 > "$S/cert.pem"
    openssl pkcs12 -legacy -in "$p12" -passin "pass:$pw" -nocerts -nodes 2>/dev/null | grep -q 'PRIVATE KEY' && : > "$S/haskey"
    openssl x509 -in "$S/cert.pem" -noout -fingerprint -sha1 | sed 's/.*=//; s/://g' > "$S/sha" ;;
  find-certificate) case " $* " in *" -Z "*) noise 2000; printf 'SHA-1 hash: %s\\n%s\\n' "$(cat "$S/sha")" "$(cat "$S/cert.pem")"; noise 30000 ;; *) cat "$S/cert.pem" ;; esac ;;
  add-trusted-cert) : > "$S/trusted" ;;
  *) exit 1 ;;
esac`);
  // pbcopy: what's on the clipboard now ("clipboard") and everything ever put there ("clipboard.log", one per line).
  stub('pbcopy', 'c="$(cat)"; printf "%s" "$c" > "$STUB_STATE/clipboard"; printf "%s\\n" "$c" >> "$STUB_STATE/clipboard.log"');
  fs.writeFileSync(path.join(state, 'list'), `${home}/Library/Keychains/login.keychain-db\n/Library/Keychains/System.keychain\n`);
  const runEnv = (extra = {}) => {
    const e = { ...env({ STUB_STATE: state, ...extra }), HOME: home, OPENSSL: 'openssl' };
    for (const k of ['APPLE_CERTIFICATE', 'STUB_DEVID', 'STUB_REKEY_FAIL', 'STUB_UNLOCK_FAIL', 'STUB_LOCK_FAIL', 'STUB_NOISE']) if (!(k in extra)) delete e[k];
    return e;
  };
  // stdin closed: nothing may wait for a password.
  const setup = (args = [], extra) => spawnSync('bash', [SETUP, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: runEnv(extra), timeout: 60e3 });
  const KC = `${home}/Library/Keychains/daludi-balu.keychain-db`, CONF = `${home}/.config/daludi-balu`, PWF = `${CONF}/keychain-password`;
  const q = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const readCalls = () => fs.readFileSync(path.join(state, 'calls'), 'utf8');
  const resetCalls = () => fs.writeFileSync(path.join(state, 'calls'), '');
  const locked = () => !fs.existsSync(path.join(state, 'unlocked'));
  const settings = () => fs.readFileSync(path.join(state, 'settings'), 'utf8').trim();
  r = setup();
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Choose a password for the signing keychain/, 'the person chooses the password');
  assert.ok(!fs.existsSync(PWF) && !fs.existsSync(CONF), 'no password file (nor its folder) is made');
  const sha = fs.readFileSync(path.join(state, 'sha'), 'utf8').trim();
  assert.match(sha, /^[0-9A-F]{40}$/);
  assert.match(r.stdout, new RegExp(`Identity: "Daludi Balu Local" \\(SHA-1 ${sha}\\)`));
  assert.match(r.stdout, /export DALUDI_SIGN_IDENTITY="Daludi Balu Local"/);
  assert.match(r.stdout, /build\.sh asks for the keychain's password \(a macOS dialog\) the first time it signs and saves it in your login\nkeychain, so later builds don't ask \(undo: .* forget\); it locks the keychain again when it ends/);
  assert.ok(fs.existsSync(path.join(state, 'haskey')), 'the key went into the keychain');
  // The certificate: self-signed, code signing only, ~10 years.
  const cert = spawnSync('openssl', ['x509', '-in', path.join(state, 'cert.pem'), '-noout', '-text'], { encoding: 'utf8' }).stdout;
  assert.match(cert, /Subject: CN ?= ?Daludi Balu Local/);
  assert.match(cert, /X509v3 Extended Key Usage: critical\n\s*Code Signing\n/);
  assert.match(cert, /X509v3 Key Usage: critical\n\s*Digital Signature\n/);
  assert.match(cert, /Public-Key: \(2048 bit\)/);
  const end = spawnSync('openssl', ['x509', '-in', path.join(state, 'cert.pem'), '-noout', '-enddate'], { encoding: 'utf8' }).stdout;
  const years = (Date.parse(end.split('=')[1]) - Date.now()) / (365.25 * 864e5);
  assert.ok(years > 9.9 && years < 10.1, `valid about 10 years (${years})`);
  // Its own keychain, added to the search list after the ones already there; security asks for the password (no -p,
  // no -k); auto-lock after 5 minutes and on sleep; only codesign may use the key; locked again at the end.
  let calls = readCalls();
  assert.deepEqual(fs.readFileSync(path.join(state, 'list'), 'utf8').trim().split('\n'), [`${home}/Library/Keychains/login.keychain-db`, '/Library/Keychains/System.keychain', KC]);
  assert.match(calls, new RegExp(`^create-keychain ${q(KC)} $`, 'm'));
  assert.match(calls, new RegExp(`^unlock-keychain ${q(KC)} $`, 'm'));
  assert.match(calls, new RegExp(`^set-keychain-settings -l -u -t 300 ${q(KC)} $`, 'm'));
  assert.match(calls, new RegExp(`^import \\S+/id\\.p12 -k ${q(KC)} -f pkcs12 -P [0-9a-f]{32} -T /usr/bin/codesign $`, 'm'));
  assert.match(calls, new RegExp(`^set-key-partition-list -S apple-tool:,apple:,codesign: -s ${q(KC)} $`, 'm'));
  assert.match(calls, new RegExp(`^lock-keychain ${q(KC)} $`, 'm'));
  assert.ok(calls.indexOf('set-key-partition-list') < calls.lastIndexOf('lock-keychain'), 'locked after the last use');
  assert.ok(locked(), 'setup leaves the keychain locked');
  assert.equal(settings(), `-l -u -t 300 ${KC}`, 'and locking itself after 5 minutes');
  const tmpOf = calls.match(/^import (\S+)\/id\.p12/m)[1];
  assert.ok(!fs.existsSync(tmpOf), 'the temporary key and certificate are gone');

  // Again: nothing new, the same identity, the list not doubled.
  resetCalls();
  r = setup(['setup']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /already in .*: nothing new made/);
  assert.match(r.stdout, new RegExp(`SHA-1 ${sha}`));
  calls = readCalls();
  assert.ok(!/^(create-keychain|import) /m.test(calls), 'no new keychain or certificate');
  assert.match(calls, /^set-key-partition-list /m, 'the partition list is repaired');
  assert.ok(locked(), 'locked again');
  assert.ok(!fs.existsSync(PWF), 'still no password file');
  assert.equal(fs.readFileSync(path.join(state, 'list'), 'utf8').trim().split('\n').length, 3);

  r = setup(['status']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Trusted for code signing: no/);
  assert.match(r.stdout, /In the search list: yes/);
  assert.ok(!/Old stored password file/.test(r.stdout));
  resetCalls();
  r = setup(['trust']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /dialog asking for the Mac user's password: the Mac's owner types it there/);
  calls = readCalls();
  assert.match(calls, new RegExp(`^add-trusted-cert -p codeSign -k ${q(KC)} \\S+/cert\\.pem $`, 'm'));
  assert.ok(calls.indexOf('add-trusted-cert') < calls.lastIndexOf('lock-keychain'), 'trust locks the keychain after');
  assert.ok(locked());
  assert.match(setup(['status']).stdout, /Trusted for code signing: yes/);
  // unlock by hand: security asks, 5-minute auto-lock; lock: locked now.
  resetCalls();
  r = setup(['unlock']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /type its password/);
  assert.match(r.stdout, /locks itself after 5 minutes without use, or on sleep/);
  assert.match(readCalls(), new RegExp(`^unlock-keychain ${q(KC)} $`, 'm'));
  assert.ok(!locked());
  assert.equal(settings(), `-l -u -t 300 ${KC}`);
  r = setup(['lock']);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(locked());
  assert.equal(settings(), `-l -u -t 300 ${KC}`);
  // unlock-for-build: unlocked with a 1-hour idle timeout (build.sh puts 5 minutes back and locks on exit).
  r = setup(['unlock-for-build']);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!locked());
  assert.equal(settings(), `-l -u -t 3600 ${KC}`);
  setup(['lock']);
  assert.equal(setup(['bogus']).status, 2);

  // ---------- an older setup: random password kept in ~/.config/daludi-balu/keychain-password ----------
  const oldPw = 'OldRandomKeychainPassword+/0123456789abcdefXYZ=';
  const oldSetup = () => {
    fs.mkdirSync(CONF, { recursive: true, mode: 0o700 });
    fs.writeFileSync(PWF, oldPw, { mode: 0o600 });
  };
  oldSetup();
  resetCalls();
  for (const cmd of [['unlock'], ['setup'], ['unlock-for-build']]) {
    r = setup(cmd);
    assert.equal(r.status, 1, `${cmd}: refuses while the old password file is there`);
    assert.match(r.stderr, /still uses the stored password in .*keychain-password \(older setup\)\. Run once: .* rekey/);
  }
  assert.ok(!/^(unlock-keychain|create-keychain) /m.test(readCalls()), 'the stored password is never used');
  assert.match(setup(['status']).stdout, /Old stored password file: .*keychain-password \(run once: .* rekey\)/);
  // rekey without pbcopy (not in Terminal on the Mac): refuses, file kept.
  if (!fs.existsSync('/usr/bin/pbcopy') && !fs.existsSync('/bin/pbcopy')) {
    fs.renameSync(path.join(bin, 'pbcopy'), path.join(tmp, 'pbcopy'));
    r = spawnSync('bash', [SETUP, 'rekey'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...runEnv(), PATH: `${bin}:/usr/bin:/bin` }, timeout: 60e3 });
    fs.renameSync(path.join(tmp, 'pbcopy'), path.join(bin, 'pbcopy'));
    assert.equal(r.status, 1);
    assert.match(r.stderr, /pbcopy is missing/);
    assert.ok(fs.existsSync(PWF));
  }
  // rekey where security doesn't change the password (wrong old one pasted): the file stays, the clipboard is emptied.
  resetCalls();
  r = setup(['rekey'], { STUB_REKEY_FAIL: '1' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /the password wasn't changed \(the old one is still in .*keychain-password\)/);
  assert.equal(fs.readFileSync(PWF, 'utf8'), oldPw, 'the old password file is kept');
  assert.equal(fs.readFileSync(path.join(state, 'clipboard'), 'utf8'), '', 'the clipboard is emptied');
  assert.match(readCalls(), new RegExp(`^set-keychain-password ${q(KC)} $`, 'm'));
  // rekey: the old password goes to the clipboard (not the command line, not the screen), security asks for the new
  // one, then the file and its folder are deleted, the clipboard emptied and the keychain locked.
  fs.writeFileSync(path.join(state, 'clipboard.log'), '');
  fs.writeFileSync(path.join(state, 'unlocked'), '');
  resetCalls();
  r = setup(['rekey']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /paste it \(Cmd\+V\) at "Old Password"/);
  assert.match(r.stdout, /Done: the keychain uses your password now, .*keychain-password is deleted and the keychain is locked/);
  assert.ok(!r.stdout.includes(oldPw) && !r.stderr.includes(oldPw), 'the old password is never shown');
  assert.deepEqual(fs.readFileSync(path.join(state, 'clipboard.log'), 'utf8').split('\n'), [oldPw, '', ''], 'old password on the clipboard, then emptied');
  assert.equal(fs.readFileSync(path.join(state, 'clipboard'), 'utf8'), '');
  calls = readCalls();
  assert.match(calls, new RegExp(`^set-keychain-password ${q(KC)} $`, 'm'));
  assert.ok(!fs.existsSync(PWF), 'the old password file is deleted');
  assert.ok(!fs.existsSync(CONF), 'and its folder');
  assert.ok(locked(), 'the keychain is locked after rekey');
  assert.equal(settings(), `-l -u -t 300 ${KC}`);
  // After rekey the script works again, asking for the password.
  r = setup(['unlock']);
  assert.equal(r.status, 0, r.stderr);
  setup(['lock']);
  r = setup(['rekey']);
  assert.equal(r.status, 1, 'rekey twice: nothing to do');
  assert.match(r.stderr, /no stored password file at .*: nothing to do/);

  // ---------- build.sh: unlocks only to sign with the local certificate, locks again on exit ----------
  // Its own lines run against the same pretend macOS: the exit trap (cleanup) and the choice to unlock, which calls
  // the real mac-signing-setup.sh unlock-for-build. The build itself (cargo, Tauri) is left out.
  const cleanupFn = BUILD.match(/^cleanup\(\) \{\n[^]*?\n\}\n/m);
  assert.ok(cleanupFn, 'build.sh has a cleanup function');
  assert.match(BUILD, /^trap cleanup EXIT$/m);
  assert.ok(!/trap 'rm -rf "\$SHIM"' EXIT/.test(BUILD), 'one trap, not one that only removes the shim');
  const choose = BUILD.match(/^ {2}LOCAL_KC="\$HOME\/Library\/Keychains\/daludi-balu\.keychain-db"\n[^]*?\n {2}if \[ "\$USE_LOCAL" = 1 \]; then\n {4}LOCK_KC="\$LOCAL_KC"\n {4}"\$\(cd \.\.\/scripts && pwd\)\/mac-signing-setup\.sh" unlock-for-build\n {2}fi\n/m);
  assert.ok(choose, 'build.sh unlocks the local keychain (unlock-for-build) after marking it for locking');
  assert.ok(BUILD.indexOf('trap cleanup EXIT') < BUILD.indexOf('unlock-for-build'), 'the trap is set before the unlock');
  const buildPart = (extra, tail = 'exit 0') => spawnSync('bash', ['-c',
    `set -euo pipefail\nSHIM=""\nLOCK_KC=""\n${cleanupFn[0]}trap cleanup EXIT\n${choose[0]}echo "USE_LOCAL=$USE_LOCAL"\n${tail}\n`],
  { encoding: 'utf8', cwd: path.join(TAURI, 'src-tauri'), stdio: ['ignore', 'pipe', 'pipe'], env: runEnv(extra), timeout: 60e3 });
  for (const [what, extra, use] of [
    ['"Daludi Balu Local" asked for', { DALUDI_SIGN_IDENTITY: 'Daludi Balu Local' }, 1],
    ['its SHA-1 asked for', { DALUDI_SIGN_IDENTITY: sha.toLowerCase() }, 1],
    ['no identity asked for and no Developer ID', {}, 1],
    ['no identity asked for, a Developer ID there', { STUB_DEVID: '1' }, 0],
    ['ad-hoc asked for', { DALUDI_SIGN_IDENTITY: '-' }, 0],
    ['another certificate asked for', { APPLE_SIGNING_IDENTITY: 'Developer ID Application: Daludi (TEAM1)' }, 0],
    ['another SHA-1 asked for', { DALUDI_SIGN_IDENTITY: DEVID }, 0],
    ['APPLE_CERTIFICATE given (CI)', { DALUDI_SIGN_IDENTITY: 'Daludi Balu Local', APPLE_CERTIFICATE: 'x' }, 0],
  ]) {
    resetCalls();
    r = buildPart(extra);
    assert.equal(r.status, 0, `${what}: ${r.stderr}`);
    assert.match(r.stdout, new RegExp(`^USE_LOCAL=${use}$`, 'm'), what);
    calls = readCalls();
    if (use) {
      const lines = calls.split('\n').filter((l) => /^(unlock|lock|set-keychain-settings)/.test(l)).map((l) => l.trimEnd());
      assert.deepEqual(lines, [`unlock-keychain ${KC}`, `set-keychain-settings -l -u -t 300 ${KC}`, `set-keychain-settings -l -u -t 3600 ${KC}`,
        `set-keychain-settings -l -u -t 300 ${KC}`, `lock-keychain ${KC}`], `${what}: unlocked for 1 h, then 5 minutes back and locked on exit`);
      assert.ok(locked(), `${what}: locked after the build`);
    } else {
      assert.ok(!/^(unlock-keychain|lock-keychain|set-keychain-settings) /m.test(calls), `${what}: the local keychain is left alone`);
    }
  }
  // SIGPIPE: with many lines after the match, `security … | grep -q` under pipefail fails although grep matched (the
  // stand-in shows it); build.sh reads security's whole output first, so the match still counts.
  const piped = spawnSync('bash', ['-c', 'set -o pipefail; security find-identity -v -p codesigning 2>/dev/null | grep -q \'"Developer ID Application: \''],
    { encoding: 'utf8', env: runEnv({ STUB_DEVID: '1', STUB_NOISE: '1' }), timeout: 60e3 });
  assert.notEqual(piped.status, 0, 'the stand-in makes a piped grep -q fail (SIGPIPE)');
  for (const [what, extra, use] of [
    ['a Developer ID among many identities', { STUB_DEVID: '1', STUB_NOISE: '1' }, 0],
    ['its SHA-1 among many certificates', { DALUDI_SIGN_IDENTITY: sha.toLowerCase(), STUB_NOISE: '1' }, 1],
  ]) {
    resetCalls();
    r = buildPart(extra);
    assert.equal(r.status, 0, `${what}: ${r.stderr}`);
    assert.match(r.stdout, new RegExp(`^USE_LOCAL=${use}$`, 'm'), `${what}: still a match`);
    if (!use) assert.ok(!/^unlock-keychain /m.test(readCalls()), `${what}: the local keychain is left alone`);
  }
  assert.ok(locked());
  // identity_sha1 in mac-signing-setup.sh: the same with many identities.
  assert.match(setup(['status'], { STUB_NOISE: '1' }).stdout, new RegExp(`Identity: "Daludi Balu Local" \\(SHA-1 ${sha}\\)`));
  // However the build ends (a failed step, here exit 7): the shim goes, the keychain is locked, the status is kept.
  const shimGone = path.join(tmp, 'shim-gone');
  fs.mkdirSync(shimGone);
  r = buildPart({ DALUDI_SIGN_IDENTITY: 'Daludi Balu Local' }, `SHIM=${shimGone}\nfalse\necho not-reached`);
  assert.equal(r.status, 1, 'a failed build still fails');
  assert.ok(!r.stdout.includes('not-reached'));
  assert.ok(locked(), 'locked after a failed build');
  assert.equal(settings(), `-l -u -t 300 ${KC}`);
  assert.ok(!fs.existsSync(shimGone), 'the codesign stand-in is removed');
  r = buildPart({ DALUDI_SIGN_IDENTITY: 'Daludi Balu Local' }, 'exit 7');
  assert.equal(r.status, 7);
  assert.ok(locked());
  // A wrong password at unlock (security fails): the build stops there, and the trap still locks.
  resetCalls();
  r = buildPart({ DALUDI_SIGN_IDENTITY: 'Daludi Balu Local', STUB_UNLOCK_FAIL: '1' });
  assert.notEqual(r.status, 0);
  assert.ok(!/USE_LOCAL=/.test(r.stdout), 'the build stops');
  assert.ok(locked());
  assert.match(readCalls(), new RegExp(`^lock-keychain ${q(KC)} $`, 'm'));
  // Without a local keychain: nothing to unlock.
  fs.renameSync(KC, `${KC}.away`);
  resetCalls();
  r = buildPart({ DALUDI_SIGN_IDENTITY: 'Daludi Balu Local' });
  assert.match(r.stdout, /^USE_LOCAL=0$/m);
  assert.ok(!/^(unlock-keychain|lock-keychain) /m.test(readCalls()));
  fs.renameSync(`${KC}.away`, KC);
  // The trap can't lock: it says how to, and the build's own status is kept.
  r = buildPart({ DALUDI_SIGN_IDENTITY: 'Daludi Balu Local', STUB_LOCK_FAIL: '1' }, 'exit 0');
  assert.equal(r.status, 0);
  assert.match(r.stderr, new RegExp(`Couldn't lock ${q(KC)}: lock it with scripts/mac-signing-setup\\.sh lock`));
  assert.equal(settings(), `-l -u -t 300 ${KC}`, 'the 5-minute auto-lock is back even so');
  setup(['lock']);

  // ---------- no keychain password in an argument ----------
  // Across every security call above: no -p but codesigning's policy, codeSign's trust and find-certificate's PEM flag, -k only names the keychain,
  // -P only on import (the throwaway .p12's password), and the old stored password never on a command line.
  const all = fs.readFileSync(path.join(state, 'allcalls'), 'utf8').trim().split('\n');
  assert.ok(all.length > 30);
  for (const line of all) {
    const a = line.trim().split(' ');
    a.forEach((t, i) => {
      if (t === '-p') assert.ok(['codesigning', 'codeSign'].includes(a[i + 1]) || (a[0] === 'find-certificate' && a[i + 1] === KC), `no password with -p: ${line}`);
      if (t === '-k') assert.equal(a[i + 1], KC, `-k names the keychain, no password: ${line}`);
      if (t === '-P') assert.equal(a[0], 'import', `-P only for the .p12: ${line}`);
    });
    assert.ok(!line.includes(oldPw), `the old password is never an argument: ${line}`);
    assert.ok(!/-T \/usr\/bin\/security/.test(line), `security may not use the key: ${line}`);
    if (a[0] === 'set-keychain-settings') assert.match(line, /^set-keychain-settings -l -u -t (300|3600) /, `auto-lock always on: ${line}`);
  }
  // A keychain that's gone with the old password file left: refuses instead of making a second one.
  oldSetup();
  fs.rmSync(KC);
  r = setup();
  assert.equal(r.status, 1);
  assert.match(r.stderr, /keychain-password is left from an older setup but .* is gone: delete that file and run setup again/);
  assert.equal(setup(['rekey']).status, 1, 'rekey without a keychain');
  assert.match(setup(['unlock']).stderr, /no keychain at .*daludi-balu\.keychain-db \(run: .* setup\)/);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log('mac signing tests: passed');
