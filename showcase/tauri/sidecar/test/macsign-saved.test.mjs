// scripts/mac-signing-setup.sh's saved keychain password, tested on macOS and Linux with stand-ins for security,
// osascript, xcrun (which "compiles" scripts/kcunlock.swift into a stand-in helper) and uname on PATH: the first unlock
// asks with a macOS dialog and saves the password (hex) in the login keychain through `security -i`'s stdin, trusting
// /usr/bin/security only; later unlocks and build.sh use it silently through the helper's stdin; a saved password that
// no longer opens the keychain is deleted and the dialog asks again; 3 wrong tries or Cancel stop; without a dialog (or
// a helper) security asks on the terminal and nothing is saved; `forget` and `status`. The password (or its hex) is
// never in any command line, on the screen or in a file of the script's. Run: node test/macsign-saved.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.platform === 'win32') {
  console.log('macsign-saved: skipped on Windows (macOS signing scripts; tested on macOS and Linux)');
  process.exit(0);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const TAURI = path.resolve(here, '../..');
const SETUP = path.join(TAURI, 'scripts/mac-signing-setup.sh'), SRC = path.join(TAURI, 'scripts/kcunlock.swift');
const BUILD = fs.readFileSync(path.join(TAURI, 'build.sh'), 'utf8');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'macsign-saved-'));
const bin = path.join(tmp, 'bin'), state = path.join(tmp, 'state'), home = path.join(tmp, 'home');
for (const d of [bin, state, home]) fs.mkdirSync(d);
const stub = (name, body) => fs.writeFileSync(path.join(bin, name), `#!/bin/bash\n${body}\n`, { mode: 0o755 });
const S = (f) => path.join(state, f);
const readS = (f) => (fs.existsSync(S(f)) ? fs.readFileSync(S(f), 'utf8') : '');
const hexOf = (s) => Buffer.from(s, 'utf8').toString('hex');

// Passwords with what breaks quoting, echo and printf: spaces, quotes, $( ), backslash, %, *, accents, a leading -n.
const PW = `-n p@ss wörd "$(id)" \`;'\\ ñ%s*`, PW2 = 'Nov0 senha: ção & <tag> 100%', WRONG = ['nope', 'still wrong', 'wrong again'];
const secrets = [PW, PW2, ...WRONG].flatMap((p) => [p, hexOf(p)]);

try {
  stub('uname', 'echo Darwin');
  // security: every call's arguments in "allcalls", the lines `security -i` reads in "istdin". The saved item's data in
  // "saved"; the signing keychain's state in "unlocked" and "settings".
  stub('security', `
S="$STUB_STATE"; printf '%s ' "$@" >> "$S/allcalls"; echo >> "$S/allcalls"
cmd="$1"; shift
case "$cmd" in
  -i)
    while IFS= read -r line; do
      printf '%s\\n' "$line" >> "$S/istdin"
      set -- $line; c="$1"; shift
      [ "$c" = add-generic-password ] || exit 1
      hex=""; while [ $# -gt 0 ]; do case "$1" in -w) hex="$2"; shift 2 ;; -a|-s|-T|-l) shift 2 ;; *) shift ;; esac; done
      printf '%s' "$hex" > "$S/saved"
    done ;;
  find-generic-password)
    [ -f "$S/saved" ] || { echo "security: SecKeychainSearchCopyNext: The specified item could not be found in the keychain." >&2; exit 44; }
    case " $* " in *" -w "*) cat "$S/saved"; echo ;; *) echo 'keychain: "login.keychain-db"'; echo 'class: "genp"' ;; esac ;;
  delete-generic-password) [ -f "$S/saved" ] || exit 44; rm -f "$S/saved"; echo 'class: "genp"' ;;
  unlock-keychain) [ -z "$STUB_UNLOCK_FAIL" ] || exit 51; : > "$S/unlocked" ;;
  lock-keychain) rm -f "$S/unlocked" ;;
  set-keychain-settings) printf '%s\\n' "$*" > "$S/settings" ;;
  list-keychains)
    if [ "$3" = -s ]; then shift 3; printf '%s\\n' "$@" > "$S/list"; else while IFS= read -r k; do echo "    \\"$k\\""; done < "$S/list"; fi ;;
  find-identity) echo "     0 identities found" ;;
  *) exit 1 ;;
esac`);
  // osascript: its arguments in "osa-argv" (one call a line, fields split by \\x1f); answers line by line from
  // "osa-responses" ("ok:<password>" or "cancel", as the script's AppleScript returns them); FAIL or none: no GUI.
  stub('osascript', `
S="$STUB_STATE"; { printf '%s\\x1f' "$@"; echo; } >> "$S/osa-argv"
n=$(( $(cat "$S/osa-count" 2>/dev/null || echo 0) + 1 )); echo "$n" > "$S/osa-count"
resp="$(sed -n "\${n}p" "$S/osa-responses" 2>/dev/null)"
case "$resp" in ""|FAIL) echo "execution error: No user interaction allowed. (-1713)" >&2; exit 1 ;; esac
printf '%s\\n' "$resp"`);
  // xcrun swiftc -O ... -o <out> <src>: copies the stand-in helper to <out>. The helper records its arguments and its
  // stdin, and unlocks when the hex it reads is the keychain's password ("kchex").
  stub('xcrun', `
S="$STUB_STATE"; printf '%s ' "$@" >> "$S/xcrun-argv"; echo >> "$S/xcrun-argv"
[ -z "$STUB_XCRUN_FAIL" ] || { echo "xcrun: error: invalid active developer path" >&2; exit 1; }
[ "$1" = swiftc ] || exit 1; shift
out=""; src=""; while [ $# -gt 0 ]; do case "$1" in -o) out="$2"; shift 2 ;; -*) shift ;; *) src="$1"; shift ;; esac; done
[ -f "$src" ] && [ -n "$out" ] || exit 1
cp "$S/helper-template" "$out"`);
  fs.writeFileSync(S('helper-template'), `#!/bin/bash
S="$STUB_STATE"; printf '%s ' "$@" >> "$S/helper-argv"; echo >> "$S/helper-argv"
hex="$(cat)"; printf '%s\\n' "$hex" >> "$S/helper-stdin"
[ -n "$hex" ] || exit 2
[ "$hex" = "$(cat "$S/kchex")" ] || exit 1
: > "$S/unlocked"
`);
  const KC = `${home}/Library/Keychains/daludi-balu.keychain-db`, CONF = `${home}/.config/daludi-balu`, HELPER = `${CONF}/kcunlock`;
  fs.mkdirSync(path.dirname(KC), { recursive: true });
  fs.writeFileSync(KC, '');
  fs.writeFileSync(S('list'), `${home}/Library/Keychains/login.keychain-db\n`);
  const setKcPw = (pw) => fs.writeFileSync(S('kchex'), hexOf(pw));
  setKcPw(PW);
  const env = (extra = {}) => {
    const e = { ...process.env, PATH: `${bin}:${process.env.PATH}`, HOME: home, STUB_STATE: state, ...extra };
    for (const k of ['STUB_UNLOCK_FAIL', 'STUB_XCRUN_FAIL', 'APPLE_CERTIFICATE', 'APPLE_SIGNING_IDENTITY']) if (!(k in extra)) delete e[k];
    return e;
  };
  // stdin closed: nothing may wait on the terminal.
  const outputs = [];
  const keep = (r) => { outputs.push(r.stdout, r.stderr); return r; };
  const run = (args, extra) => keep(spawnSync('bash', [SETUP, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: env(extra), timeout: 60e3 }));
  const dialog = (...answers) => { fs.writeFileSync(S('osa-responses'), answers.map((a) => `${a}\n`).join('')); fs.writeFileSync(S('osa-count'), '0'); };
  const osaCalls = () => Number(readS('osa-count') || 0);
  const reset = () => { for (const f of ['allcalls', 'istdin', 'helper-stdin', 'xcrun-argv']) fs.writeFileSync(S(f), ''); };
  const calls = () => readS('allcalls');
  const locked = () => !fs.existsSync(S('unlocked'));
  const lock = () => fs.rmSync(S('unlocked'), { force: true });
  const settings = () => readS('settings').trim();
  const saved = () => (fs.existsSync(S('saved')) ? readS('saved') : null);
  const mode = (p) => fs.statSync(p).mode & 0o777;
  const ISTDIN = (hex) => new RegExp(`^add-generic-password -U -a \\S+ -s daludi-balu-signing-keychain -T /usr/bin/security -w ${hex} login\\.keychain$`);

  // ---------- the first time: no saved password, the dialog asks, it's saved ----------
  reset(); dialog(`ok:${PW}`);
  let r = run(['unlock-for-build']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(osaCalls(), 1, 'the dialog asked once');
  const osa = readS('osa-argv').split('\n')[0].split('\x1f');
  assert.ok(osa.includes('-e'), 'osascript runs the script given with -e');
  assert.ok(osa.some((a) => /display dialog \(item 1 of argv\) default answer "" with hidden answer with title "Balu"/.test(a)), 'a hidden-answer dialog');
  assert.ok(osa.some((a) => a === 'on error number -128'), 'Cancel is caught by the AppleScript');
  assert.ok(!locked(), 'unlocked');
  assert.equal(readS('helper-argv').trim(), KC, 'the helper gets only the keychain path as argument');
  assert.equal(readS('helper-stdin'), `${hexOf(PW)}\n`, 'the helper gets the password as hex on stdin');
  assert.ok(!/^unlock-keychain /m.test(calls()), 'no terminal prompt');
  assert.match(calls(), /^-i $/m, 'saved through security -i');
  assert.match(readS('istdin').trim(), ISTDIN(hexOf(PW)), 'security -i reads the add command, -T /usr/bin/security only, hex data, login keychain');
  assert.equal(saved(), hexOf(PW), 'the login keychain holds the hex');
  assert.match(r.stdout, /Saved the password in your login keychain: later builds unlock without asking \(undo: .* forget\)/);
  assert.equal(settings(), `-l -u -t 3600 ${KC}`, 'unlock-for-build: 1 hour idle');
  assert.match(readS('xcrun-argv'), new RegExp(`^swiftc -O -suppress-warnings -o ${CONF}/kcunlock\\.tmp ${SRC.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} $`, 'm'), 'compiled with xcrun swiftc -O');
  assert.equal(mode(CONF), 0o700, 'its folder is private');
  assert.equal(mode(HELPER), 0o700, 'the helper is private');
  assert.ok(!fs.existsSync(`${HELPER}.tmp`));
  assert.match(run(['status']).stdout, /^Password saved in the login keychain: yes$/m, 'status: saved');
  assert.ok(!/^find-generic-password .*-w/m.test(calls()), 'the first time, the saved password is only looked up, not read');

  // ---------- later: the saved password, silently ----------
  lock(); reset(); dialog();
  r = run(['unlock-for-build']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(osaCalls(), 0, 'no dialog');
  assert.ok(!locked(), 'unlocked');
  assert.match(r.stdout, /Unlocked the signing keychain with the password saved in your login keychain/);
  assert.equal(readS('helper-stdin'), `${hexOf(PW)}\n`, 'the saved hex goes to the helper on stdin');
  assert.match(calls(), /^find-generic-password -a \S+ -s daludi-balu-signing-keychain -w login\.keychain $/m);
  assert.ok(!/^(unlock-keychain|-i) /m.test(calls()), 'no terminal prompt, nothing saved again');
  assert.equal(readS('xcrun-argv'), '', 'the helper is not rebuilt');
  // unlock by hand: the same; the source newer than the helper: rebuilt.
  lock(); reset();
  fs.utimesSync(HELPER, new Date('2001-01-01'), new Date('2001-01-01'));
  r = run(['unlock']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /locks itself after 5 minutes without use, or on sleep/);
  assert.equal(settings(), `-l -u -t 300 ${KC}`);
  assert.equal(osaCalls(), 0);
  assert.match(readS('xcrun-argv'), /^swiftc /, 'an older helper is rebuilt');

  // build.sh: its own unlock and lock lines (see macsign.test.mjs), with the saved password: no dialog, locked on exit.
  const cleanupFn = BUILD.match(/^cleanup\(\) \{\n[^]*?\n\}\n/m);
  const choose = BUILD.match(/^ {2}LOCAL_KC="\$HOME\/Library\/Keychains\/daludi-balu\.keychain-db"\n[^]*?\n {2}if \[ "\$USE_LOCAL" = 1 \]; then\n[^]*?\n {2}fi\n/m);
  assert.ok(cleanupFn && choose);
  lock(); reset();
  r = keep(spawnSync('bash', ['-c', `set -euo pipefail\nSHIM=""\nLOCK_KC=""\n${cleanupFn[0]}trap cleanup EXIT\n${choose[0]}echo "USE_LOCAL=$USE_LOCAL"\n[ -f "$STUB_STATE/unlocked" ] && echo during=unlocked\n`],
    { encoding: 'utf8', cwd: path.join(TAURI, 'src-tauri'), stdio: ['ignore', 'pipe', 'pipe'], env: env({ DALUDI_SIGN_IDENTITY: 'Daludi Balu Local' }), timeout: 60e3 }));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^USE_LOCAL=1$/m);
  assert.match(r.stdout, /^during=unlocked$/m, 'unlocked for the build');
  assert.equal(osaCalls(), 0, 'build.sh: no dialog with the password saved');
  assert.ok(locked(), 'locked after the build');
  assert.equal(settings(), `-l -u -t 300 ${KC}`);

  // ---------- the saved password no longer opens the keychain: deleted, then the dialog ----------
  setKcPw(PW2); lock(); reset(); dialog(`ok:${PW2}`);
  r = run(['unlock-for-build']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /The saved password no longer opens the signing keychain: deleting it/);
  const c = calls();
  assert.match(c, /^delete-generic-password -a \S+ -s daludi-balu-signing-keychain login\.keychain $/m);
  assert.equal(osaCalls(), 1, 'then the dialog asks');
  assert.equal(readS('helper-stdin'), `${hexOf(PW)}\n${hexOf(PW2)}\n`, 'the stale one, then the typed one');
  assert.ok(c.indexOf('delete-generic-password') < c.lastIndexOf('-i '), 'deleted before the new one is saved');
  assert.equal(saved(), hexOf(PW2), 'the new password is saved');
  assert.ok(!locked());

  // ---------- forget and status ----------
  r = run(['forget']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Deleted the password for .* saved in the login keychain: the next unlock asks for it/);
  assert.equal(saved(), null);
  r = run(['forget']);
  assert.equal(r.status, 0, 'forget with nothing saved is fine');
  assert.match(r.stdout, /No password for .* saved in the login keychain: nothing to forget/);
  r = run(['status']);
  assert.match(r.stdout, /^Password saved in the login keychain: no$/m);

  // ---------- wrong passwords in the dialog ----------
  // Two wrong, then right: unlocked and saved; the dialog says which try it is.
  lock(); reset(); dialog(`ok:${WRONG[0]}`, `ok:${WRONG[1]}`, `ok:${PW2}`); fs.writeFileSync(S('osa-argv'), '');
  r = run(['unlock']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(osaCalls(), 3);
  assert.match(readS('osa-argv').split('\n')[1], /Wrong password \(1 of 3\)/);
  assert.equal(saved(), hexOf(PW2), 'only the right one is saved');
  assert.equal(readS('istdin').trim().split('\n').length, 1, 'saved once');
  // Nothing typed counts as a try (not a reason to fall back to the terminal).
  run(['forget']); lock(); reset(); dialog('ok:', `ok:${PW2}`); fs.writeFileSync(S('osa-argv'), '');
  r = run(['unlock']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(osaCalls(), 2);
  assert.match(readS('osa-argv').split('\n')[1], /No password typed \(1 of 3\)/);
  assert.equal(readS('helper-stdin'), `${hexOf(PW2)}\n`, 'the helper only gets a typed password');
  assert.ok(!/^unlock-keychain /m.test(calls()));
  assert.equal(saved(), hexOf(PW2));
  // Three wrong: fails, nothing saved, still locked.
  run(['forget']); lock(); reset(); dialog(...WRONG.map((w) => `ok:${w}`));
  r = run(['unlock-for-build']);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /wrong password 3 times: the signing keychain stays locked and nothing was saved/);
  assert.equal(osaCalls(), 3, 'asked 3 times, no more');
  assert.equal(saved(), null);
  assert.equal(readS('istdin'), '');
  assert.ok(locked());
  assert.ok(!/^unlock-keychain /m.test(calls()), 'no terminal prompt after 3 wrong tries');
  // Cancel: a clear error, nothing saved.
  lock(); reset(); dialog('cancel');
  r = run(['unlock-for-build']);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /cancelled in the dialog: the signing keychain stays locked/);
  assert.equal(saved(), null);
  assert.ok(locked());

  // ---------- no dialog (osascript fails: no GUI session) or no helper: the terminal, nothing saved ----------
  lock(); reset(); dialog('FAIL');
  r = run(['unlock-for-build']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /No macOS dialog here \(no GUI session, or no unlock helper\): the password is asked on the terminal, not saved/);
  assert.match(r.stdout, /type its password/);
  assert.match(calls(), new RegExp(`^unlock-keychain ${KC.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} $`, 'm'), 'security asks on the terminal');
  assert.equal(saved(), null, 'nothing saved');
  assert.equal(readS('istdin'), '');
  assert.equal(settings(), `-l -u -t 3600 ${KC}`);
  fs.rmSync(CONF, { recursive: true });
  lock(); reset(); dialog(`ok:${PW2}`);
  r = run(['unlock'], { STUB_XCRUN_FAIL: '1' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /Couldn't compile .*kcunlock\.swift/);
  assert.equal(osaCalls(), 0, 'no helper: the dialog is not shown (the password would have nowhere to go)');
  assert.match(calls(), /^unlock-keychain /m);
  assert.equal(saved(), null);
  assert.ok(!fs.existsSync(HELPER) && !fs.existsSync(`${HELPER}.tmp`));
  // The terminal fails too (wrong password there): the unlock fails.
  lock(); dialog('FAIL');
  assert.notEqual(run(['unlock-for-build'], { STUB_UNLOCK_FAIL: '1' }).status, 0);
  assert.ok(locked());

  // ---------- never in a command line, on the screen or in a file ----------
  const argvLogs = ['allcalls', 'osa-argv', 'xcrun-argv', 'helper-argv'].map(readS).join('\n');
  assert.ok(argvLogs.length > 100);
  for (const s of secrets) {
    assert.ok(!argvLogs.includes(s), `never an argument: ${s}`);
    for (const o of outputs) assert.ok(!o.includes(s), `never shown: ${s}`);
  }
  const files = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of files(home)) {
    const t = fs.readFileSync(f, 'utf8');
    for (const s of secrets) assert.ok(!t.includes(s), `never in a file: ${f}`);
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log('mac signing saved password tests: passed');
