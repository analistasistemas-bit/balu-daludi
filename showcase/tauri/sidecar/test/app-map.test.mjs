// The map of the app (i18n/app-map.js) is the only place that says where things are, and it is still the screens': any
// change to a file it is read from, without generating it again, fails here, with no Chrome needed. Nothing that tells
// people a place points outside it, and every control of the app is told by the guided tour or listed below with why not.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { COMMAND, ROOT, saved, sources } from '../../scripts/app-map.mjs';

const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
await import('../../../i18n/app-map.js');
await import('../../../i18n/tutorial.js');
const M = globalThis.BALU_APP_MAP, T = globalThis.BALU_TUTORIAL, places = new Map(M.places.map((p) => [p.key, p]));

// ---------- up to date ----------
const now = await sources(), old = saved().sources;
const changed = [...new Set([...Object.keys(now), ...Object.keys(old)])].filter((f) => now[f] !== old[f]);
assert.deepEqual(changed, [], `the screens changed since i18n/app-map.js was generated (${changed.join(', ')}). Run: ${COMMAND}`);
for (const f of ['panel/panel.js', 'panel/tour.js', 'dashboard/dashboard.js', 'panel/index.html', 'dashboard/index.html', 'i18n/pt-BR.js', 'i18n/tutorial.js (steps)', 'tauri/sidecar/sidekick.mjs (menu)']) assert.ok(old[f], `${f} has its fingerprint in the map`);
assert.ok(read('i18n/app-map.js').startsWith('// ') && read('i18n/app-map.js').slice(0, 600).includes(COMMAND) && /do not edit/i.test(read('i18n/app-map.js').slice(0, 600)), 'it says it is generated, and how');
assert.equal(places.size, M.places.length, 'one entry for each key');
for (const p of M.places) for (const l of ['en', 'pt']) assert.ok(p[l] && !/undefined|\$\{|\s$/.test(p[l]), `${p.key}: a whole path in ${l}`);

// ---------- one truth ----------
const refs = (a) => [a?.and ?? a ?? []].flat().map((r) => /^[^=^]+/.exec(r)[0]);
// What isn't a place on a screen, so it is written by hand: something they say, or something done anywhere.
const NOT_A_PLACE = ['circle-talk', 'screen-look', 'web-search', 'forget-undo', 'open-things', 'read-files', 'agents', 'install-skill', 'take-back', 'ask-about-app'];
for (const i of T.items) {
  if (NOT_A_PLACE.includes(i.id)) assert.ok(!i.at && i.where?.en && i.where?.pt, `${i.id} is on the list: its own words, no place`);
  else assert.ok(i.at, `${i.id}: its place comes from the map (at: '<key of i18n/app-map.js>')`);
  for (const k of [...refs(i.at), ...refs(i.off?.at)]) assert.ok(places.has(k), `${i.id}: ${k} is not in i18n/app-map.js`);
  if (i.at) for (const l of ['en', 'pt']) {
    const first = [i.at?.and ?? i.at].flat()[0], full = places.get(refs(i.at)[0])[l], all = full.split(' > '), name = all.at(/[\^=]/.test(first) ? -2 : -1) ?? all[0]; // key^: the line without its button; key=x: the button by its other name
    assert.ok(i.where[l].includes(name), `${i.id}: "${i.where[l]}" says the map's own name (${full})`);
  }
}
for (const k of Object.keys(T.said)) assert.ok(places.has(k), `said: ${k} is not in i18n/app-map.js`);
assert.ok(!/\bwhere: T\([^\n]*[^\n>]>[^\n]*\)/.test(read('i18n/tutorial.js')), 'no path is written by hand in tutorial.js');

// ---------- everything seen, everything told ----------
const seen = new Set(M.seen);
assert.deepEqual(T.steps.filter((s) => !seen.has(s.id)).map((s) => s.id), [], 'the target of every step of the tour was seen on a screen');
// Controls with no step and no item, and why.
const QUIET = [
  [/\|(forget:\*|done:\*|drop:\*|skill:\w+:\*|mcp:\w+:\*|job:\w+:\*|hist-(open|del)|fb-(see|copy)-\*|app:\w+)$/, 'a button of one row of a list: the step shows the list'],
  [/\|(addkey|login|signout):\w+$|\|(key|save)(-\*|:\*|-fish|:fish)$|\|elevenkeys$/, 'one provider\'s own row: the step shows the group'],
  [/[-|](yes|no|cancel|confirm)(-\*)?$|\|(skipyes|skipno|back)$/, 'the second click of something that has its step'],
  [/-fix$|\|notice-go$/, 'only there to fix something, with its reason written beside it'],
  [/\|(sb-name|find-facts|key-input|key-save|key-remove|file-q|file-q-send|fe-(title|when|save)|ask-switch)$/, 'part of filling in something that has its step'],
  [/\|bridge-/, 'the OpenBot team\'s connection, hidden until its address is opened'],
  [/^menu\|/, 'the icon\'s menu: told by the step of the icon'],
];
const told = new Set([...T.items.flatMap((i) => [...refs(i.at), ...refs(i.off?.at)])]);
const silent = M.places.filter((p) => !['page', 'tab', 'section'].includes(p.kind) && !p.steps?.length && !told.has(p.key)).map((p) => p.key);
assert.deepEqual(silent.filter((k) => !QUIET.some(([re]) => re.test(k))), [], 'a control nobody tells about: give it a step in i18n/tutorial.js, or a reason in QUIET');
for (const [re, why] of QUIET) assert.ok(silent.some((k) => re.test(k)), `QUIET has a rule nothing needs any more: ${why}`);

// ---------- in the package ----------
// The windows load it before the texts that read it; the whole i18n folder goes in dist/ (build.sh), the same for the three systems.
for (const w of ['panel', 'dashboard']) { const h = read(`${w}/index.html`), a = h.indexOf('../i18n/app-map.js'), b = h.indexOf('../i18n/tutorial.js'); assert.ok(a > 0 && a < b, `${w}/index.html loads app-map.js before tutorial.js`); }
assert.match(read('tauri/build.sh'), /cp -R[^\n]*\.\.\/i18n[^\n]*dist/, 'build.sh takes the whole i18n folder');
// The sidecar goes as one file (bundle.sh): bundled the same way, the search still has the whole map in it.
const { buildSync } = await import('esbuild'), { execFileSync } = await import('node:child_process'), os = await import('node:os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-bundle-')), out = path.join(tmp, 'one.mjs');
try {
  buildSync({ stdin: { contents: "import { createAppAsk } from './appask.mjs'; console.log(createAppAsk().check('onde fica a palavra de ativação').results.places[0].path);", resolveDir: path.join(ROOT, 'tauri/sidecar') }, bundle: true, platform: 'node', format: 'esm', target: 'node22', outfile: out, logLevel: 'warning' });
  assert.equal(execFileSync(process.execPath, [out], { cwd: tmp, encoding: 'utf8' }).trim(), 'Escuta > Mãos livres > Palavra de ativação', 'the bundle finds places on its own');
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
console.log(`app-map tests: passed (${places.size} places, ${silent.length} controls told by their list)`);
