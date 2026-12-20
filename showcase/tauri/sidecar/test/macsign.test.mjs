// macOS signing, tested on any OS with stand-ins for codesign, security and uname on PATH: scripts/macsign.sh (which
// identity build.sh signs with, the codesign stand-in that adds each identifier and the fixed designated requirement,
// and the check that warns about any requirement without "certificate leaf"), build.sh's use of it and its build
// without updater files when there's no TAURI_SIGNING_PRIVATE_KEY, and scripts/mac-signing-setup.sh (made once,
// idempotent, password never shown). Run: npm test
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
  const home = path.join(tmp, 'home'), state = path.join(tmp, 'state');
  fs.mkdirSync(home); fs.mkdirSync(state);
  stub('uname', 'echo Darwin');
  stub('security', `
S="$STUB_STATE"; printf '%s ' "$@" >> "$S/calls"; echo >> "$S/calls"
cmd="$1"; shift
case "$cmd" in
  create-keychain) mkdir -p "$(dirname "$3")"; : > "$3" ;;
  unlock-keychain|set-keychain-settings|set-key-partition-list) ;;
  list-keychains)
    if [ "$3" = -s ]; then shift 3; printf '%s\\n' "$@" > "$S/list"; else while IFS= read -r k; do echo "    \\"$k\\""; done < "$S/list"; fi ;;
  find-identity)
    [ -f "$S/sha" ] || { echo "     0 identities found"; exit 0; }
    if [ "$1" = -v ] && [ ! -f "$S/trusted" ]; then echo "     0 valid identities found"; exit 0; fi
    echo "  1) $(cat "$S/sha") \\"Daludi Balu Local\\""; echo "     1 identities found" ;;
  import)
    p12="$1"; pw="$(sed -n 's/.*-P \\([^ ]*\\) .*/\\1/p' <<< "$*")"
    openssl pkcs12 -legacy -in "$p12" -passin "pass:$pw" -nokeys 2>/dev/null | openssl x509 > "$S/cert.pem"
    openssl pkcs12 -legacy -in "$p12" -passin "pass:$pw" -nocerts -nodes 2>/dev/null | grep -q 'PRIVATE KEY' && : > "$S/haskey"
    openssl x509 -in "$S/cert.pem" -noout -fingerprint -sha1 | sed 's/.*=//; s/://g' > "$S/sha" ;;
  find-certificate) cat "$S/cert.pem" ;;
  add-trusted-cert) : > "$S/trusted" ;;
  *) exit 1 ;;
esac`);
  fs.writeFileSync(path.join(state, 'list'), `${home}/Library/Keychains/login.keychain-db\n/Library/Keychains/System.keychain\n`);
  const setup = (...args) => spawnSync('bash', [SETUP, ...args], { encoding: 'utf8', env: { ...env({ STUB_STATE: state }), HOME: home, OPENSSL: 'openssl' } });
  const KC = `${home}/Library/Keychains/daludi-balu.keychain-db`, PWF = `${home}/.config/daludi-balu/keychain-password`;
  r = setup();
  assert.equal(r.status, 0, r.stderr);
  const pw = fs.readFileSync(PWF, 'utf8');
  assert.ok(pw.length >= 40, 'a long random password');
  assert.equal(fs.statSync(PWF).mode & 0o777, 0o600);
  assert.equal(fs.statSync(path.dirname(PWF)).mode & 0o777, 0o700);
  assert.ok(!r.stdout.includes(pw) && !r.stderr.includes(pw), 'the password is never shown');
  const sha = fs.readFileSync(path.join(state, 'sha'), 'utf8').trim();
  assert.match(sha, /^[0-9A-F]{40}$/);
  assert.match(r.stdout, new RegExp(`Identity: "Daludi Balu Local" \\(SHA-1 ${sha}\\)`));
  assert.match(r.stdout, /export DALUDI_SIGN_IDENTITY="Daludi Balu Local"/);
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
  // Its own keychain, added to the search list after the ones already there, unlocked, no auto-lock, codesign allowed.
  let calls = fs.readFileSync(path.join(state, 'calls'), 'utf8');
  assert.deepEqual(fs.readFileSync(path.join(state, 'list'), 'utf8').trim().split('\n'), [`${home}/Library/Keychains/login.keychain-db`, '/Library/Keychains/System.keychain', KC]);
  const q = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  assert.match(calls, new RegExp(`^create-keychain -p \\S+ ${q(KC)} $`, 'm'));
  assert.match(calls, new RegExp(`^unlock-keychain -p \\S+ ${q(KC)} $`, 'm'));
  assert.match(calls, new RegExp(`^set-keychain-settings ${q(KC)} $`, 'm'));
  assert.match(calls, new RegExp(`^import \\S+/id\\.p12 -k ${q(KC)} -f pkcs12 -P \\S+ -T /usr/bin/codesign -T /usr/bin/security $`, 'm'));
  assert.match(calls, new RegExp(`^set-key-partition-list -S apple-tool:,apple:,codesign: -s -k ${q(pw)} ${q(KC)} $`, 'm'));
  const tmpOf = calls.match(/^import (\S+)\/id\.p12/m)[1];
  assert.ok(!fs.existsSync(tmpOf), 'the temporary key and certificate are gone');

  // Again: nothing new, the same identity, the list not doubled.
  fs.writeFileSync(path.join(state, 'calls'), '');
  r = setup('setup');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /already in .*: nothing new made/);
  assert.match(r.stdout, new RegExp(`SHA-1 ${sha}`));
  calls = fs.readFileSync(path.join(state, 'calls'), 'utf8');
  assert.ok(!/^(create-keychain|import) /m.test(calls), 'no new keychain or certificate');
  assert.match(calls, /^set-key-partition-list /m, 'the partition list is repaired');
  assert.equal(fs.readFileSync(PWF, 'utf8'), pw, 'same password');
  assert.equal(fs.readFileSync(path.join(state, 'list'), 'utf8').trim().split('\n').length, 3);

  r = setup('status');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Trusted for code signing: no/);
  assert.match(r.stdout, /In the search list: yes/);
  assert.ok(!r.stdout.includes(pw));
  r = setup('trust');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /dialog asking for the Mac user's password: the Mac's owner types it there/);
  assert.match(fs.readFileSync(path.join(state, 'calls'), 'utf8'), new RegExp(`^add-trusted-cert -p codeSign -k ${q(KC)} \\S+/cert\\.pem $`, 'm'));
  assert.match(setup('status').stdout, /Trusted for code signing: yes/);
  r = setup('unlock');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!r.stdout.includes(pw) && !r.stderr.includes(pw));
  assert.equal(setup('bogus').status, 2);
  // A keychain whose password file is gone: refuses instead of making a second one.
  fs.rmSync(PWF);
  r = setup();
  assert.equal(r.status, 1);
  assert.match(r.stderr, /password file .* is gone/);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log('mac signing tests: passed');
