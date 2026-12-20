// The release helper scripts/make-latest-json.mjs: latest.json in tauri-plugin-updater 2.14.1's Static Format, with
// the signature read from <artifact>.sig and our release download links, and its refusals (missing or empty .sig,
// a version that isn't semver or isn't newer). Uses the throwaway updater-check fixtures. Run: npm test
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.resolve(here, '../../scripts/make-latest-json.mjs');
const FIX = path.resolve(here, '../../updater-check/fixtures');
const SIG = fs.readFileSync(path.join(FIX, 'artifact.txt.sig'), 'utf8').trim();
const BASE = 'https://github.com/analistasistemas-bit/balu-daludi/releases/download';
const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'latest-json-'));
const put = (name, sig = SIG) => {
  const f = path.join(tmp, name);
  fs.copyFileSync(path.join(FIX, 'artifact.txt'), f);
  if (sig != null) fs.writeFileSync(`${f}.sig`, sig);
  return f;
};

try {
  // One platform, straight from the fixtures: exactly the fields the plugin reads.
  let r = run('--version', '1.0.1', '--notes', 'Correções', '--current', '1.0.0', 'darwin-aarch64', path.join(FIX, 'artifact.txt'));
  assert.equal(r.status, 0, r.stderr);
  let j = JSON.parse(r.stdout);
  assert.deepEqual(Object.keys(j), ['version', 'notes', 'pub_date', 'platforms']);
  assert.equal(j.version, '1.0.1');
  assert.equal(j.notes, 'Correções');
  assert.match(j.pub_date, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/, 'RFC 3339');
  assert.ok(Math.abs(Date.parse(j.pub_date) - Date.now()) < 60_000);
  assert.deepEqual(j.platforms, { 'darwin-aarch64': { signature: SIG, url: `${BASE}/v1.0.1/artifact.txt` } });
  assert.ok(Buffer.from(j.platforms['darwin-aarch64'].signature, 'base64').toString('utf8').startsWith('untrusted comment:'));

  // Several platforms, a leading "v" dropped, a file name that needs encoding, an --out file.
  const mac = put('Balu-Daludi_1.2.0_aarch64.app.tar.gz'), win = put('Balu-Daludi 1.2.0 x64-setup.exe'), lin = put('balu+daludi.AppImage');
  const out = path.join(tmp, 'latest.json');
  r = run('--version', 'v1.2.0', '--out', out, 'darwin-aarch64', mac, 'windows-x86_64', win, 'linux-x86_64-appimage', lin);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /WARNING: GitHub renames uploaded files with spaces/);
  j = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.equal(j.version, '1.2.0');
  assert.equal(j.notes, '');
  assert.deepEqual(Object.keys(j.platforms), ['darwin-aarch64', 'windows-x86_64', 'linux-x86_64-appimage']);
  assert.equal(j.platforms['darwin-aarch64'].url, `${BASE}/v1.2.0/Balu-Daludi_1.2.0_aarch64.app.tar.gz`);
  assert.equal(j.platforms['windows-x86_64'].url, `${BASE}/v1.2.0/Balu-Daludi%201.2.0%20x64-setup.exe`);
  assert.equal(j.platforms['linux-x86_64-appimage'].url, `${BASE}/v1.2.0/balu%2Bdaludi.AppImage`);
  for (const p of Object.values(j.platforms)) { assert.deepEqual(Object.keys(p), ['signature', 'url']); assert.equal(p.signature, SIG); }
  // Prereleases order as semver says.
  assert.equal(run('--version', '1.0.0', '--current', '1.0.0-rc.1', 'darwin-aarch64', mac).status, 0);
  assert.equal(run('--version', '1.0.0-rc.10', '--current', '1.0.0-rc.9', 'darwin-aarch64', mac).status, 0);

  // Refusals: nothing on stdout, a reason on stderr, exit 1.
  const refuses = (why, re, ...args) => {
    const x = run(...args);
    assert.equal(x.status, 1, `${why}: should refuse`);
    assert.equal(x.stdout, '', `${why}: no JSON`);
    assert.match(x.stderr, re, why);
  };
  refuses('missing .sig', /\.sig is missing/, '--version', '1.0.1', 'darwin-aarch64', put('nosig.app.tar.gz', null));
  refuses('empty .sig', /\.sig is empty/, '--version', '1.0.1', 'darwin-aarch64', put('empty.app.tar.gz', ' \n'));
  refuses('not a signature', /not a Tauri \(minisign\) signature/, '--version', '1.0.1', 'darwin-aarch64', put('junk.app.tar.gz', 'hello'));
  refuses('missing artifact', /no such file/, '--version', '1.0.1', 'darwin-aarch64', path.join(tmp, 'nope.tar.gz'));
  refuses('bad version', /not a valid semver/, '--version', '1.0', 'darwin-aarch64', mac);
  refuses('bad version', /not a valid semver/, '--version', '01.0.0', 'darwin-aarch64', mac);
  refuses('same as current', /not newer than the current 1\.0\.1/, '--version', '1.0.1', '--current', '1.0.1', 'darwin-aarch64', mac);
  refuses('older than current', /not newer/, '--version', '1.0.9', '--current', '1.1.0', 'darwin-aarch64', mac);
  refuses('prerelease of current', /not newer/, '--version', '1.0.0-beta', '--current', '1.0.0', 'darwin-aarch64', mac);
  refuses('bad current', /--current "x" is not a valid semver/, '--version', '1.0.1', '--current', 'x', 'darwin-aarch64', mac);
  refuses('unknown platform', /not an updater platform/, '--version', '1.0.1', 'macos-arm64', mac);
  refuses('unpaired', /come in pairs/, '--version', '1.0.1', 'darwin-aarch64');
  refuses('no pairs', /at least one/, '--version', '1.0.1');
  refuses('twice', /given twice/, '--version', '1.0.1', 'darwin-aarch64', mac, 'darwin-aarch64', mac);
  assert.ok(!fs.existsSync(path.join(tmp, 'never.json')));
  refuses('no partial output', /\.sig is missing/, '--version', '1.0.1', '--out', path.join(tmp, 'never.json'), 'darwin-aarch64', mac, 'linux-x86_64', put('nosig2', null));
  assert.ok(!fs.existsSync(path.join(tmp, 'never.json')), 'nothing written on a refusal');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log('latest.json helper tests: passed');
