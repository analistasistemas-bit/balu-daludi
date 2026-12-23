// Signed automatic updates are on: tauri.conf.json has our own feed and public key (key ID 7298CCB62EAF9D7B) and makes
// the signed update artifacts, main.rs turns updates on and registers the updater plugin, and the panel says so.
// Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (p) => fs.readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');
const confText = read('../../src-tauri/tauri.conf.json');
const conf = JSON.parse(confText);
const FEED = 'https://github.com/analistasistemas-bit/balu-daludi/releases/latest/download/latest.json';

// The feed: exactly one endpoint, ours.
const up = conf.plugins?.updater;
assert.ok(up, 'plugins.updater is set');
assert.deepEqual(up.endpoints, [FEED], 'one endpoint, our own latest.json');
assert.ok(!/EricTechPro/i.test(confText), 'no upstream (EricTechPro) feed or key anywhere in the conf');

// The public key: base64 of minisign's two-line public key file, as `tauri signer generate` writes it.
assert.equal(typeof up.pubkey, 'string');
assert.match(up.pubkey, /^[A-Za-z0-9+/]+=*$/, 'pubkey is one base64 string');
const pub = Buffer.from(up.pubkey, 'base64').toString('utf8');
assert.equal(Buffer.from(pub, 'utf8').toString('base64'), up.pubkey, 'the base64 decodes cleanly');
const [comment, key] = pub.trim().split('\n');
assert.equal(comment, 'untrusted comment: minisign public key: 7298CCB62EAF9D7B');
// The key line: "Ed" + the 8-byte key ID (little-endian) + the 32-byte Ed25519 key.
const raw = Buffer.from(key, 'base64');
assert.equal(raw.length, 42, 'a minisign Ed25519 public key');
assert.equal(raw.subarray(0, 2).toString('latin1'), 'Ed');
assert.equal(Buffer.from(raw.subarray(2, 10)).reverse().toString('hex').toUpperCase(), '7298CCB62EAF9D7B', 'the key line carries the same key ID');

// Only the settings tauri-plugin-updater 2.14.1 reads; no dangerous ones.
for (const k of Object.keys(up)) assert.ok(['pubkey', 'endpoints', 'windows'].includes(k), `unexpected updater setting ${k}`);
// The build makes the signed update artifacts (.sig files and the updater bundles latest.json points at).
assert.equal(conf.bundle.createUpdaterArtifacts, true);
// No platform file turns them back off or points somewhere else.
for (const f of ['tauri.macos.conf.json', 'tauri.windows.conf.json', 'tauri.linux.conf.json']) {
  let t = ''; try { t = read(`../../src-tauri/${f}`); } catch { continue; }
  const c = JSON.parse(t);
  assert.ok(c.plugins?.updater === undefined && c.bundle?.createUpdaterArtifacts === undefined, `${f} leaves the updater alone`);
}

// main.rs: updates on, and the plugin registered in main().
const main = read('../../src-tauri/src/main.rs');
assert.match(main, /^const UPDATES_ENABLED: bool = true;$/m);
assert.ok(!/^const UPDATES_ENABLED: bool = false;$/m.test(main));
const mainFn = main.slice(main.indexOf('\nfn main()'));
assert.match(mainFn, /^\s*\.plugin\(tauri_plugin_updater::Builder::new\(\)\.default_version_comparator\(\|current, release\| guard::is_newer\(&current\.to_string\(\), &release\.version\.to_string\(\)\)\)\.build\(\)\)$/m, 'the updater plugin is registered in main(), only ever to a newer version');
assert.match(read('../../src-tauri/Cargo.toml'), /^tauri-plugin-updater = "=2\.14\.1"$/m);
// The sidecar hears it (JARVIS_UPDATES=1) and points people at our releases, not upstream's.
assert.match(read('../../src-tauri/src/sidecar.rs'), /\.env\("JARVIS_UPDATES", if crate::UPDATES_ENABLED \{ "1" \} else \{ "0" \}\)/);
const side = read('../sidekick.mjs');
assert.match(side, /const UPDATES_ON = process\.env\.JARVIS_UPDATES === '1';/);
assert.match(side, /const UPDATE_REPO = 'analistasistemas-bit\/balu-daludi';/);
assert.match(read('../../src-tauri/src/linux.rs'), /github\.com\/analistasistemas-bit\/balu-daludi\/releases\/latest/);

// The panel: "Version x is out" and Update at the foot of its menu when a newer one is out, in English and Portuguese, and
// the button's label is never cut short with an ellipsis (side-update.test.mjs measures it).
const panel = read('../../../panel/panel.js');
assert.match(panel, /\$t`Version \$\{v\} is out`/);
assert.match(panel, /\$\('side-update'\)\.addEventListener\('click', \(\) => act\(state\?\.update\?\.available \? 'install_update' : 'update'\)\);/, 'it installs only with a click');
const pt = read('../../../i18n/pt-BR.js');
assert.match(pt, /^\s*"Version \{0\} is out": "Versão \{0\} disponível",$/m);
assert.match(pt, /^\s*"Update": "Atualizar",$/m);
const css = read('../../../panel/panel.css');
const rule = css.match(/\.side-foot \.btn \{([^}]*)\}/)[1];
assert.ok(!/ellipsis|overflow:\s*hidden/.test(rule), 'the update button shows its whole label');
console.log('updater config tests: passed');
