// The wake word: what name can be saved and why not, and the phrase "Ei Balu" / "Hey Balu" the voice helpers listen
// for. The matching itself is in voice/main.swift (macOS, run with --test-wake) and voice-win/src/wake.rs (cargo
// test); here their word lists are kept in step with wakename.mjs and both carry the cases in both languages. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DEFAULT_WAKE_NAME, WAKE_DEFAULT_NAMES, WAKE_GREETINGS, cleanWakeName, foldWord, wakeName } from '../wakename.mjs';

assert.deepEqual(cleanWakeName('Friday'), { ok: true, name: 'Friday' });
assert.deepEqual(cleanWakeName('  friday '), { ok: true, name: 'Friday' });
assert.deepEqual(cleanWakeName('Hey Friday'), { ok: true, name: 'Friday' }, 'the greeting is dropped');
assert.deepEqual(cleanWakeName('Ei Sexta'), { ok: true, name: 'Sexta' }, 'the Portuguese greeting too');
assert.deepEqual(cleanWakeName('hi, NOVA'), { ok: true, name: 'Nova' });
assert.equal(cleanWakeName('Zoë').ok, false, 'under 4 letters');
assert.deepEqual(cleanWakeName('Chloë'), { ok: true, name: 'Chloë' }, 'letters beyond English');
assert.deepEqual(cleanWakeName(''), { ok: true, name: '' }, 'empty: back to Balu');
for (const d of ['Balu', 'balu', 'BALU', 'Balú', 'Baloo', 'hey balu', 'Ei Balu', 'ei, Balú', 'Oi Valu']) assert.deepEqual(cleanWakeName(d), { ok: true, name: '' }, `${d}: the default name`);
assert.deepEqual(cleanWakeName('Jarvis'), { ok: true, name: 'Jarvis' }, 'no longer the default: a name like any other');
for (const bad of ['Bob', 'Mr Friday', 'R2D2', 'Fri-day', 'okay', 'Alexa', 'gente', 'Então', 'x'.repeat(21)]) {
  const r = cleanWakeName(bad);
  assert.equal(r.ok, false, `${bad} is refused`);
  assert.ok(r.why.length > 5, 'with a reason');
}
assert.equal(DEFAULT_WAKE_NAME, 'Balu');
assert.equal(wakeName({}), 'Balu');
assert.equal(wakeName({ wakeName: 'Friday' }), 'Friday');
assert.equal(foldWord('BALÚ'), 'balu');

// ---------- the helpers' matcher: the same words, and the cases in both languages ----------
const src = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const swift = src('../../src-tauri/voice/main.swift'), rust = src('../../src-tauri/voice-win/src/wake.rs');
const words = (s) => [...s.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
const list = (text, re, what) => { const m = text.match(re); assert.ok(m, what); return words(m[1]); };
assert.deepEqual(list(swift, /static let greetings: Set<String> = \[([^\]]*)\]/, 'Swift greetings'), WAKE_GREETINGS, 'Swift: the same greetings');
assert.deepEqual(list(swift, /static let defaultNames = \[([^\]]*)\]/, 'Swift names'), WAKE_DEFAULT_NAMES, 'Swift: the same spellings of Balu');
assert.deepEqual(list(rust, /const GREETINGS: \[&str; \d+\] = \[([^\]]*)\]/, 'Rust greetings'), WAKE_GREETINGS, 'Rust: the same greetings');
assert.deepEqual(list(rust, /const DEFAULT_NAMES: \[&str; \d+\] = \[([^\]]*)\]/, 'Rust names'), WAKE_DEFAULT_NAMES, 'Rust: the same spellings of Balu');
assert.ok(!WAKE_DEFAULT_NAMES.includes('jarvis') && !/defaultNames = \[[^\]]*jarvis/.test(swift), 'Jarvis no longer wakes it');
assert.ok(WAKE_GREETINGS.includes('ei') && WAKE_GREETINGS.includes('hey'), 'Ei in Portuguese, Hey in English');
assert.match(swift, /static var hints: \[String\] \{ \["Balu", "Ei Balu", "Hey Balu"\]/, 'the recogniser leans toward Balu');
assert.match(swift, /\.diacriticInsensitive/, 'Swift: accents never matter');
assert.match(rust, /pub fn fold\(text: &str\)/, 'Rust: accents never matter');
// Both helpers' tests carry the same phrases, in Portuguese and English (they run on macOS and in cargo test).
const swiftCases = new Set([...swift.slice(swift.indexOf('if args.contains("--test-wake")')).matchAll(/check\("((?:[^"\\]|\\.)*)", (nil|"(?:[^"\\]|\\.)*")\)/g)].map((m) => `${m[1]} => ${m[2]}`));
const rustCases = new Set([...rust.slice(rust.indexOf('fn the_phrase_in_both_languages')).matchAll(/\("((?:[^"\\]|\\.)*)", (None|Some\("(?:[^"\\]|\\.)*"\))\)/g)].map((m) => `${m[1]} => ${m[2].replace(/^Some\((.*)\)$/, '$1').replace('None', 'nil')}`));
for (const c of ['Ei Balu => ""', 'Ei Balu, abre o Safari. => "abre o Safari."', 'Ei, Balu. => ""', 'Oi Balu, toca uma música => "toca uma música"',
  'Ei Balú, abre as notas => "abre as notas"', 'Hei Valu, abre o Mail => "abre o Mail"', 'Hey Balu, open Safari. => "open Safari."',
  'hey baloo open safari => "open safari"', 'HEY BALU! What\'s on today? => "What\'s on today?"', 'Hey Jarvis => nil', 'Ei Jarvis, abre o Mail => nil',
  'O Balu é legal => nil', 'Eu disse pra ele ei Balu => nil']) {
  assert.ok(swiftCases.has(c), `voice/main.swift --test-wake checks ${c}`);
  assert.ok(rustCases.has(c), `voice-win wake.rs checks ${c}`);
}
console.log('wake name tests: passed');
