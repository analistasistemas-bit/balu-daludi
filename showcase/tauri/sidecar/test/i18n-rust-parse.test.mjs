// The native app (menus, dialogs, tray, the Swift helpers' texts) reads the Portuguese dictionary in Rust
// (src-tauri/src/i18n.rs): include_str! of i18n/pt-BR.js, the text from the first "{" to the last "}", then serde_json.
// If that isn't strict JSON, the app shows English. This reads the file the same way, strictly, so a trailing comma or
// anything else JSON doesn't allow fails here too, not only in `cargo test`. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const file = new URL('../../../i18n/pt-BR.js', import.meta.url);
const src = fs.readFileSync(file, 'utf8');
const rs = fs.readFileSync(new URL('../../src-tauri/src/i18n.rs', import.meta.url), 'utf8');

// i18n.rs still embeds this very file.
assert.match(rs, /include_str!\("\.\.\/\.\.\/\.\.\/i18n\/pt-BR\.js"\)/, 'i18n.rs embeds i18n/pt-BR.js');

// The same slice as i18n.rs: first "{" up to and including the last "}".
const a = src.indexOf('{'), b = src.lastIndexOf('}');
assert.ok(a >= 0 && b > a, 'pt-BR.js has an object between braces');
const json = src.slice(a, b + 1);

// No comma right before the closing brace: serde_json (and older builds of the app) refuse it.
const tail = json.slice(0, -1).trimEnd();
if (tail.endsWith(',')) {
  const line = src.slice(0, a + tail.length).split('\n').length;
  assert.fail(`pt-BR.js has a trailing comma on line ${line}, before the closing "}"; Rust can't read it and the app falls back to English`);
}

let dict;
try {
  dict = JSON.parse(json);
} catch (e) {
  assert.fail(`pt-BR.js is not strict JSON between its braces (as i18n.rs reads it): ${e.message}`);
}
assert.equal(typeof dict, 'object');
for (const [k, v] of Object.entries(dict)) assert.equal(typeof v, 'string', `"${k}" is translated to a string`);

// The keys the Rust test (portuguese_by_default_english_when_picked) checks.
assert.equal(dict['Choose a folder'], 'Escolha uma pasta');
assert.equal(dict['Quit {0}'], 'Encerrar {0}');
assert.equal(dict['not in the dictionary'], undefined);

// What Rust reads is what the pages and the sidecar get when they run the file as JavaScript.
const ctx = {};
vm.runInNewContext(src, ctx);
assert.deepEqual(dict, { ...ctx.JARVIS_PT_BR }, 'the JSON reading matches the JavaScript one');
assert.ok(Object.keys(dict).length > 1000, 'the whole dictionary is read');

console.log(`i18n-rust-parse: pt-BR.js reads as strict JSON, ${Object.keys(dict).length} texts`);
