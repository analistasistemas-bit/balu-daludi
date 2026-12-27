// Security reviews B (F6) and C (3, 4, 5): the signing keychain locks itself and its password is never in a file, a
// command line or a log (saved only in the login keychain, through security -i's stdin, for /usr/bin/security alone), the installers fetch this app's releases and check a SHA-256 before installing (without touching Gatekeeper's
// quarantine), the workflows pin every action to a commit and the Tauri CLI to a version, CI scans for secrets, and
// SECURITY.md points to this repo's private reporting. Static checks, plus the scripts run against stand-ins (a pretend
// `security`/`uname` for the keychain script, file:// URLs for get.sh). Run: node test/secrev-scripts.test.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const TAURI = path.resolve(here, '../..'), ROOT = path.resolve(TAURI, '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n'); // LF lines, also from a Windows checkout
const SETUP_PATH = path.join(TAURI, 'scripts/mac-signing-setup.sh');
const SETUP = fs.readFileSync(SETUP_PATH, 'utf8'), BUILD = fs.readFileSync(path.join(TAURI, 'build.sh'), 'utf8');
const GET_SH = read('get.sh'), GET_PS1 = read('get.ps1'), SECURITY = read('SECURITY.md');
const WORKFLOWS = fs.readdirSync(path.join(ROOT, '.github/workflows')).filter((f) => /\.ya?ml$/.test(f))
  .map((f) => [f, read(`.github/workflows/${f}`)]);

const failures = [];
let checks = 0;
const check = (ok, what) => { checks++; if (!ok) failures.push(what); };
// Lines that run something (comments and echo'd help text left out).
const code = (text) => text.split('\n').filter((l) => !/^\s*#/.test(l) && !/^\s*echo /.test(l));

// ---------- C-3 and B-F6: mac-signing-setup.sh and build.sh ----------
for (const f of ['scripts/mac-signing-setup.sh', 'build.sh']) {
  check(spawnSync('bash', ['-n', path.join(TAURI, f)]).status === 0, `${f} parses`);
}
for (const l of code(SETUP).concat(code(BUILD))) {
  if (/security\s+(create-keychain|unlock-keychain|set-keychain-password)\b/.test(l)) {
    check(!/\s-p\s/.test(l), `keychain password on the command line: ${l.trim()}`);
  }
  if (/security\s+set-key-partition-list\b/.test(l)) check(!/\s-k\s/.test(l), `partition-list password on the command line: ${l.trim()}`);
  if (/security\s+import\b/.test(l)) check(!/-T\s+\/usr\/bin\/security\b/.test(l), `/usr/bin/security may use the key: ${l.trim()}`);
  // Only the saved password item trusts /usr/bin/security, and it's added through security -i (stdin), not argv.
  if (/-T\s+\/usr\/bin\/security\b/.test(l)) check(/^\s*printf 'add-generic-password -U -a %s -s %s -T \/usr\/bin\/security -w %s %s\\n' \\$/.test(l), `/usr/bin/security trusted outside the saved password: ${l.trim()}`);
  check(!/security\s+add-generic-password/.test(l), `a password item added with the password on the command line: ${l.trim()}`);
  check(!/security\s+unlock-keychain\s[^\n]*-p\b/.test(l), `unlock-keychain with a password argument: ${l.trim()}`);
  // SIGPIPE: security piped into a reader that stops early (grep -q, head) fails under pipefail although it matched.
  check(!/security\s[^|]*\|\s*(grep\s+-\w*q\w*|head)\b/.test(l), `security piped into grep -q or head: ${l.trim()}`);
}
check(/\| security -i >\/dev\/null 2>&1/.test(SETUP), 'the saved password goes to security -i on stdin');
check(/find-generic-password -a "\$SAVED_ACCOUNT" -s "\$SAVED_SERVICE" -w "\$LOGIN_KC" 2>\/dev\/null \| "\$KCUNLOCK" "\$KC"/.test(SETUP), 'the saved password goes straight into the helper');
check(code(SETUP).filter((l) => /find-generic-password[^\n]* -w /.test(l)).length === 1, 'the saved password is read in one place only');
check(/printf '%s' "\$PW_HEX" \| "\$KCUNLOCK" "\$KC"/.test(SETUP), 'the typed password goes to the helper on stdin');
check(/with hidden answer/.test(SETUP) && /on error number -128/.test(SETUP), 'the dialog hides the answer and handles Cancel');
check(!/(echo|printf)[^\n]*\$\{?(PW_HEX|out)\b[^\n]*>\s*["$\w/]/.test(SETUP), 'the password is never written to a file');
check(/xcrun swiftc/.test(SETUP) && /chmod 700 "\$KCUNLOCK\.tmp"/.test(SETUP) && /chmod 700 "\$CONF_DIR"/.test(SETUP), 'the helper is built on demand, private');
check(/any program running as this Mac user can also read it through \/usr\/bin\/security\s*\n#\s*without a dialog/.test(SETUP), 'the header says what a saved password allows');
check(/usage: \$0 \[setup\|unlock\|lock\|forget\|status\|trust\|rekey\]/.test(SETUP), 'usage lists forget');
const KCUNLOCK = fs.readFileSync(path.join(TAURI, 'scripts/kcunlock.swift'), 'utf8');
check(/readDataToEndOfFile\(\)/.test(KCUNLOCK) && /SecKeychainUnlock\(keychain, UInt32\(buf\.count\), buf\.baseAddress, true\)/.test(KCUNLOCK), 'the helper reads the password from stdin');
check(!/print\(/.test(KCUNLOCK) && !/password\)/.test(KCUNLOCK.split('\n').filter((l) => /write\(/.test(l)).join('\n')), 'the helper never prints the password');
check(/security set-keychain-settings -l -u -t 300 "\$KC"/.test(SETUP), 'the keychain locks itself (-l -u -t 300)');
check(!/security set-keychain-settings "\$KC"/.test(SETUP), 'no keychain settings without auto-lock');
check(/security import [^\n]*-T \/usr\/bin\/codesign >/.test(SETUP), 'codesign (only) may use the key');
check(/set-key-partition-list -S apple-tool:,apple:,codesign: -s "\$KC"/.test(SETUP), 'partition list: Apple tools and codesign only');
check(!/keychain-password"\)?\s*$/m.test(code(SETUP).filter((l) => /cat|<|password\(\)/.test(l)).join('\n')), 'no password read from a file');
check(/^trap cleanup EXIT$/m.test(BUILD), 'build.sh has an exit trap');
const cleanup = BUILD.match(/^cleanup\(\) \{\n([\s\S]*?)\n\}/m)?.[1] ?? '';
check(/security lock-keychain "\$LOCK_KC"/.test(cleanup), 'the exit trap locks the keychain');
check(/security set-keychain-settings -l -u -t 300 "\$LOCK_KC"/.test(cleanup), 'the exit trap restores the 5-minute auto-lock');
check(BUILD.indexOf('LOCK_KC="$LOCAL_KC"') < BUILD.indexOf('unlock-for-build'), 'build.sh marks the keychain for locking before unlocking it');

// The script itself, against a pretend macOS: every `security` call's arguments are recorded.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'secrev-scripts-'));
try {
  const bin = path.join(tmp, 'bin'), state = path.join(tmp, 'state'), home = path.join(tmp, 'home');
  for (const d of [bin, state, home]) fs.mkdirSync(d);
  const stub = (name, body) => fs.writeFileSync(path.join(bin, name), `#!/bin/bash\n${body}\n`, { mode: 0o755 });
  stub('uname', 'echo Darwin');
  stub('pbcopy', 'cat > "$STUB_STATE/clipboard"');
  // No dialog and no unlock helper here, on a Mac either (as in macsign.test.mjs): the real osascript would wait for
  // somebody to answer it, for ever, and the real xcrun would compile the helper.
  stub('osascript', 'echo "execution error: No user interaction allowed. (-1713)" >&2; exit 1');
  stub('xcrun', 'echo "xcrun: error: invalid active developer path" >&2; exit 1');
  stub('security', `
S="$STUB_STATE"; printf '%s ' "$@" >> "$S/calls"; echo >> "$S/calls"
cmd="$1"; shift
case "$cmd" in
  create-keychain) mkdir -p "$(dirname "$1")"; : > "$1" ;;
  unlock-keychain|set-keychain-settings|set-key-partition-list|lock-keychain|set-keychain-password|add-trusted-cert) ;;
  list-keychains) [ "$2" = -s ] || echo "    \\"/Library/Keychains/System.keychain\\"" ;;
  find-identity) [ -f "$S/imported" ] && echo "  1) ${'A'.repeat(40)} \\"Daludi Balu Local\\"" ; true ;;
  import) : > "$S/imported" ;;
  find-certificate) echo cert ;;
  *) exit 1 ;;
esac`);
  const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, HOME: home, STUB_STATE: state, OPENSSL: 'openssl' };
  const run = (...args) => spawnSync('bash', [SETUP_PATH, ...args], { encoding: 'utf8', env });
  const calls = () => fs.existsSync(path.join(state, 'calls')) ? fs.readFileSync(path.join(state, 'calls'), 'utf8') : '';
  let r = run('setup');
  check(r.status === 0, `setup runs: ${r.stderr}`);
  // $HOME as the script sees it: Git Bash on Windows turns C:\Users\… into /c/Users/…; elsewhere it's `home`.
  const bashHome = spawnSync('bash', ['-c', 'printf %s "$HOME"'], { encoding: 'utf8', env }).stdout || home;
  const KC = `${bashHome}/Library/Keychains/daludi-balu.keychain-db`;
  let c = calls();
  check(c.includes(`create-keychain ${KC} \n`), 'create-keychain asks for the password (no -p)');
  check(c.includes(`unlock-keychain ${KC} \n`), 'unlock-keychain asks for the password (no -p)');
  check(c.includes(`set-keychain-settings -l -u -t 300 ${KC} \n`), 'setup turns auto-lock on');
  check(/^import \S+ -k \S+ -f pkcs12 -P \S+ -T \/usr\/bin\/codesign $/m.test(c), 'import trusts codesign only');
  check(c.includes(`set-key-partition-list -S apple-tool:,apple:,codesign: -s ${KC} \n`), 'partition list asks for the password (no -k)');
  check(c.trimEnd().endsWith(`lock-keychain ${KC}`), 'setup leaves the keychain locked');
  check(!fs.existsSync(path.join(home, '.config/daludi-balu/keychain-password')), 'no password file is made');
  r = run('status');
  check(r.status === 0 && /^Password saved in the login keychain: no$/m.test(r.stdout), 'status says whether the password is saved');
  check(/^find-generic-password -a \S+ -s daludi-balu-signing-keychain login\.keychain $/m.test(calls()), 'status looks the saved password up without reading it (no -w)');
  r = run('forget');
  check(r.status === 0 && /nothing to forget/.test(r.stdout), 'forget with nothing saved');
  fs.writeFileSync(path.join(state, 'calls'), '');
  r = run('unlock-for-build');
  check(r.status === 0 && calls().includes(`set-keychain-settings -l -u -t 3600 ${KC} \n`), 'unlock-for-build: auto-lock after an hour idle');
  // An older setup's password file: unlock refuses; rekey hands it over by the clipboard (never argv) and deletes it.
  fs.mkdirSync(path.join(home, '.config/daludi-balu'), { recursive: true });
  fs.writeFileSync(path.join(home, '.config/daludi-balu/keychain-password'), 'old-random-password');
  r = run('unlock');
  check(r.status === 1 && /rekey/.test(r.stderr), 'unlock with an old password file asks for rekey');
  fs.writeFileSync(path.join(state, 'calls'), '');
  r = run('rekey');
  check(r.status === 0, `rekey runs: ${r.stderr}`);
  check(!calls().includes('old-random-password') && !r.stdout.includes('old-random-password'), 'the old password is never on a command line or shown');
  check(calls().includes(`set-keychain-password ${KC} \n`), 'set-keychain-password asks for both passwords');
  check(fs.readFileSync(path.join(state, 'clipboard'), 'utf8') === '', 'the clipboard is emptied');
  check(!fs.existsSync(path.join(home, '.config/daludi-balu/keychain-password')), 'the old password file is deleted');

  // ---------- C-4: get.sh and get.ps1 ----------
  for (const [name, text] of [['get.sh', GET_SH], ['get.ps1', GET_PS1]]) {
    check(/analistasistemas-bit\/balu-daludi/.test(text), `${name} downloads from analistasistemas-bit/balu-daludi`);
    check(!/EricTechPro/i.test(text), `${name} doesn't name the upstream repo`);
    check(/SHA256SUMS\.txt/.test(text), `${name} reads SHA256SUMS.txt`);
    check(!/com\.apple\.quarantine/.test(text) && !/xattr\s+-[a-z]*d/.test(text), `${name} doesn't strip quarantine`);
  }
  check(/sha256sum|shasum -a 256/.test(GET_SH) && /verify_sha256 "\$tmp\/\$name"/.test(GET_SH), 'get.sh checks the SHA-256');
  check(GET_SH.indexOf('verify_sha256 "$tmp/$name"') < GET_SH.indexOf('install_macos "$tmp/$name"'), 'get.sh checks before installing');
  check(/Get-FileHash -LiteralPath \$setup -Algorithm SHA256/.test(GET_PS1), 'get.ps1 checks the SHA-256');
  check(GET_PS1.indexOf('Get-FileHash') < GET_PS1.indexOf('Start-Process -FilePath $setup'), 'get.ps1 checks before running the installer');
  check(/SHA-256 mismatch/.test(GET_SH) && /SHA-256 mismatch/.test(GET_PS1), 'a mismatch stops with a clear message');
  check(!/rm -rf "\$dest\/[^"]*\.app"/.test(GET_SH), 'get.sh never deletes the installed app outright');
  check(GET_SH.indexOf('mv "$target" "$old"') > 0 && GET_SH.indexOf('mv "$target" "$old"') < GET_SH.indexOf('ditto "$app" "$target"'), 'get.sh moves the installed app aside first');
  check(!/Remove-Item[^\n]*roamies/i.test(GET_PS1), 'get.ps1 deletes nothing of an installed app');
  check(spawnSync('bash', ['-n', path.join(ROOT, 'get.sh')]).status === 0, 'get.sh parses');

  // get.sh on Linux against file:// URLs: good file installs (the old one kept), a changed one or no sums file stops.
  const dl = path.join(tmp, 'dl'), apps = path.join(tmp, 'apps');
  fs.mkdirSync(dl); fs.mkdirSync(apps);
  const asset = path.join(dl, 'Balu-Daludi-linux-x64.AppImage');
  fs.writeFileSync(asset, 'pretend AppImage\n');
  fs.writeFileSync(path.join(dl, 'SHA256SUMS.txt'), `${createHash('sha256').update('pretend AppImage\n').digest('hex')}  Balu-Daludi-linux-x64.AppImage\n`);
  fs.writeFileSync(path.join(apps, 'Balu-Daludi.AppImage'), 'old');
  const linuxEnv = { ...process.env, PATH: process.env.PATH, HOME: home, XDG_DATA_HOME: path.join(tmp, 'xdg'), BALU_APP_DIR: apps,
    BALU_URL: `file://${asset}`, BALU_SUMS_URL: `file://${path.join(dl, 'SHA256SUMS.txt')}`, DISPLAY: '', WAYLAND_DISPLAY: '' };
  const get = (extra = {}) => spawnSync('bash', [path.join(ROOT, 'get.sh'), '--no-open'], { encoding: 'utf8', env: { ...linuxEnv, ...extra } });
  if (process.platform === 'linux' && os.arch() === 'x64') {
    r = get();
    check(r.status === 0 && fs.readFileSync(path.join(apps, 'Balu-Daludi.AppImage'), 'utf8') === 'pretend AppImage\n', `get.sh installs a matching file: ${r.stderr}`);
    check(fs.readFileSync(path.join(apps, 'Balu-Daludi.AppImage.previous'), 'utf8') === 'old', 'get.sh keeps the version before');
    fs.appendFileSync(asset, 'changed');
    r = get();
    check(r.status === 1 && /SHA-256 mismatch/.test(r.stderr) && /Nothing was installed/.test(r.stderr), 'get.sh stops on a mismatch');
    check(fs.readFileSync(path.join(apps, 'Balu-Daludi.AppImage'), 'utf8') === 'pretend AppImage\n', 'a mismatch installs nothing');
    r = get({ BALU_SUMS_URL: `file://${path.join(dl, 'missing.txt')}` });
    check(r.status === 1 && /has no SHA256SUMS\.txt/.test(r.stderr), 'get.sh stops when SHA256SUMS.txt is missing');
    r = get({ BALU_SUMS_URL: '' });
    check(r.status !== 0 && /needs BALU_SUMS_URL/.test(r.stderr), 'get.sh refuses an unchecked URL');
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

// ---------- C-5: workflows ----------
let uses = 0;
for (const [f, text] of WORKFLOWS) {
  for (const m of text.matchAll(/^\s*(?:-\s+)?uses:\s*(\S+)(.*)$/gm)) {
    uses++;
    check(/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/.test(m[1]), `${f}: ${m[1]} is not pinned to a 40-hex commit`);
    check(/^\s+#\s*\S/.test(m[2]), `${f}: ${m[1]} has no tag comment`);
  }
}
check(uses >= 10, `found the workflows' actions (${uses})`);
const release = WORKFLOWS.find(([f]) => f === 'release.yml')?.[1] ?? '';
check(/cargo install tauri-cli --version "=\d+\.\d+\.\d+" --locked/.test(release), 'tauri-cli pinned to an exact version');
check(!/tauri-cli --version "\^/.test(release), 'no floating tauri-cli version');
const ci = WORKFLOWS.find(([f]) => f === 'ci.yml')?.[1] ?? '';
check(/gitleaks_\$\{GITLEAKS_VERSION\}_linux_x64\.tar\.gz/.test(ci), 'CI downloads a gitleaks release');
check(/GITLEAKS_SHA256: [0-9a-f]{64}\n/.test(ci) && /sha256sum -c -/.test(ci), 'CI checks the gitleaks SHA-256');
check(/gitleaks git [^\n]*--redact/.test(ci), 'CI runs gitleaks git --redact');
check(!/gitleaks\/gitleaks-action/.test(ci), 'no gitleaks-action');
check(/fetch-depth: 0/.test(ci), 'the scan sees the whole history');

// ---------- SECURITY.md and the docs ----------
check(/github\.com\/analistasistemas-bit\/balu-daludi\/security\/advisories\/new/.test(SECURITY), 'SECURITY.md: private reporting on balu-daludi');
check(/Report a vulnerability/.test(SECURITY), 'SECURITY.md names the button');
check(!/EricTechPro\/jarvis\/(security|issues)/.test(SECURITY), 'SECURITY.md: no upstream contact');
check(/EricTechPro\/jarvis\)/.test(SECURITY), 'SECURITY.md keeps the upstream credit');
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z.]{2,}/;
for (const f of ['SECURITY.md', 'PRIVACY.md', 'get.sh', 'get.ps1']) check(!EMAIL.test(read(f)), `${f}: no e-mail address`);
const PRIVACY = read('PRIVACY.md'), README = read('README.md');
check(/~\/\.balu-daludi\/auth\.json/.test(PRIVACY) && /~\/\.balu-daludi\/auth\.json/.test(README), 'docs say where model keys live');
check(!/~\/\.gg\/auth\.json|~\/Jarvis(?![-\w])/.test(PRIVACY), 'PRIVACY.md: no upstream paths');
check(/~\/\.jarvis-daludi/.test(README) && /~\/Jarvis-Daludi/.test(README), 'README: the old folders stay on disk');

// ---------- The updater key stays on the project's server, never on the Mac ----------
// The Mac builds the .app; the server signs the packed .app.tar.gz and writes latest.json.
const AGENTS = read('AGENTS.md');
check(!/^\s*export\s+TAURI_SIGNING_PRIVATE_KEY/m.test(README), 'README: no export of the updater key on the Mac');
check(!/TAURI_SIGNING_PRIVATE_KEY_PASSWORD|balu-updater-key|\.tauri\/[\w.-]+\.key/.test(README), 'README: no updater key password, keychain item or key file');
check(!/\(with the updater key\)/.test(README), 'README: the release build is not run with the updater key');
check(/updater key stays off the Mac/.test(README) && /Don't set `TAURI_SIGNING_PRIVATE_KEY` on the Mac/.test(README),
  'README: says the updater key stays off the Mac');
check(/server: it signs it with the updater key/.test(README) && /key never leaves the server/.test(README),
  'README: the server signs the update and keeps the key');
check(!/key in the\s+`TAURI_SIGNING_PRIVATE_KEY` secret/.test(AGENTS), 'AGENTS.md: the updater key is not a build secret');

// ---------- One update feed: latest.json on the newest published release, no copy on a branch ----------
// The workflow that copied latest.json to an `updates` branch is gone (nothing read that branch), and so is every
// mention of it. The name is built here so this file doesn't match its own search.
const FEED_WF = ['update', 'feed'].join('-');
check(!fs.existsSync(path.join(ROOT, `.github/workflows/${FEED_WF}.yml`)), `.github/workflows/${FEED_WF}.yml is gone`);
const grep = spawnSync('git', ['grep', '-l', '-I', '-F', '-e', FEED_WF], { cwd: ROOT, encoding: 'utf8' });
check(grep.status === 1, `no tracked file mentions ${FEED_WF}: ${grep.status === 0 ? grep.stdout.trim().split('\n').join(', ') : grep.stderr}`);
check(!/`updates` branch/.test(AGENTS), 'AGENTS.md: no updater fallback to an `updates` branch');

assert.equal(failures.length, 0, `\n${failures.join('\n')}`);
console.log(`secrev scripts tests (C-3, C-4, C-5, B-F6): ${checks} checks passed`);
