// The big window's base (showcase/dashboard, v2.0 part 3): the menu (Home, Conversation, History, Flows, Files, Connections, Assistant,
// Collapse), the "Live" column (status chip, Now, Waiting for you, What just happened, Stop everything), Daludi's dark theme
// with no pink, Sora and Inter bundled with the app, no "Jarvis" on screen, and every text in the dictionary.
// Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript'; // installed with ggcoder: reads the code's texts

const show = new URL('../../../', import.meta.url);
const at = (p) => new URL(p, show);
const read = (p) => fs.readFileSync(at(p), 'utf8');
const html = read('dashboard/index.html'), css = read('dashboard/dashboard.css'), js = read('dashboard/dashboard.js');

// ---------- the page loads the shared pieces ----------
for (const src of ['../i18n/pt-BR.js', '../i18n/i18n.js', '../jarvis/10-dither.js', '../jarvis/live-status.js', '../jarvis/review-card.js', 'dashboard.js']) {
  assert.ok(html.includes(`<script src="${src}"></script>`), `index.html loads ${src}`);
}
assert.ok(html.indexOf('"../i18n/i18n.js"') < html.indexOf('"dashboard.js"'), 'the dictionary before the page');
assert.ok(html.indexOf('"../jarvis/review-card.js"') < html.indexOf('"dashboard.js"'), 'the review card before the page');
assert.match(html, /<link rel="stylesheet" href="dashboard\.css">/);
assert.match(html, /<img class="logo" src="\.\.\/brand\/daludi-logo-horizontal\.png" alt=""/, "Daludi's logo at the top of the menu");
assert.match(html, /<canvas class="mascot" id="mascot" aria-hidden="true"><\/canvas>/, 'the mascot at the top of the menu');
assert.ok(fs.existsSync(at('brand/daludi-logo-horizontal.png')));

// ---------- the menu: its pages in order, then Collapse ----------
const PAGES = [...js.matchAll(/^ {4}(\w+): \{ label: \$k\('([^']+)'\)/gm)].map((m) => [m[1], m[2]]);
assert.deepEqual(PAGES, [['home', 'Home'], ['chat', 'Conversation'], ['history', 'History'], ['flows', 'Flows'], ['files', 'Files'], ['connections', 'Connections'], ['assistant', 'Assistant']], 'the menu items');
assert.match(html, /<nav class="menu" id="menu">[\s\S]*<ul class="nav" id="nav"><\/ul>[\s\S]*<button class="collapse" type="button" id="collapse"><\/button>[\s\S]*<\/nav>/, 'Collapse at the bottom of the menu');
assert.match(js, /const COLLAPSE = \{ type: 'dashboard', action: 'collapse' \};/);
assert.match(js, /\$\('collapse'\)\.addEventListener\('click', \(\) => send\(COLLAPSE\)\);/, 'Collapse sends its message');
assert.match(js, /const send = \(msg\) => invoke\('sidecar_send', \{ msg \}\)/, "through the panel's bridge to the sidecar");
assert.match(js, /el\('button', \{ className: 'navi', type: 'button'/, 'menu items are buttons (Tab, Enter)');

// ---------- the "Live" column, on every page (outside the page in the middle) ----------
const live = html.slice(html.indexOf('<aside class="live"'), html.indexOf('</aside>'));
assert.ok(html.indexOf('<main class="center"') < html.indexOf('<aside class="live"'), 'the column sits beside the page');
for (const id of ['live-status', 'box-now', 'box-wait', 'box-log', 'stop']) assert.ok(live.includes(`id="${id}"`), `Live has #${id}`);
assert.match(js, /window\.BaluLive\?\.renderStatus\(\$\('live-status'\), state\?\.status, \$t\)/, 'the status chip from live-status.js');
assert.match(js, /const STOP_ALL = \{ type: 'stop_all', via: 'dashboard' \};/, 'Stop everything is the stop of Esc twice');
assert.match(js, /\$\('stop'\)\.addEventListener\('click', \(\) => send\(STOP_ALL\)\);/);
// Esc never collapses or stops anything here.
const esc = js.match(/document\.addEventListener\('keydown', \(e\) => \{ if \(e\.key === 'Escape'\)([^\n]*)/)?.[1];
assert.ok(esc && !/send|collapse|STOP/i.test(esc), 'Esc does nothing harmful');
// The state comes like the panel's, and a language change redraws in place.
assert.match(js, /window\.__dashboard = \(m\) => \{/);
assert.match(js, /JARVIS_I18N\.set\(lang\); drawAll\(\);/, 'the new language without a reload');
assert.ok(!/JARVIS_I18N\.reload|location\.(reload|replace)/.test(js), 'never reloads');

// ---------- theme: the brand's colours, no pink ----------
const root = Object.fromEntries([...css.match(/:root \{([^}]*)\}/)[1].matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/gi)].map(([, k, v]) => [k, v.toLowerCase()]));
assert.deepEqual([root.bg, root.card, root.accent, root['accent-mid'], root['accent-dark'], root.ink], ['#050505', '#11151a', '#00f5c4', '#00c2a8', '#00a38c', '#e6f1f0'], 'the palette from marca.md');
const hsl = (r, g, b) => {
  [r, g, b] = [r, g, b].map((v) => v / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
};
// Pink: magenta to rose (hue 285-345°), or a light, saturated red tint (a rose); salmon and coral aren't used either.
const pink = ([h, s, l]) => s > 0.2 && ((h >= 285 && h <= 345) || ((h > 345 || h <= 12) && l > 0.68));
assert.ok(pink(hsl(0xff, 0x69, 0xb4)) && pink(hsl(0xff, 0xc0, 0xcb)) && pink(hsl(0xe9, 0x1e, 0x63)) && !pink(hsl(0x00, 0xf5, 0xc4)), 'the pink test');
const colours = (t) => [
  ...[...t.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)].map((m) => { const x = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]; return [m[0], [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16))]; }),
  ...[...t.matchAll(/rgba?\((\d+),\s*(\d+),\s*(\d+)/gi)].map((m) => [m[0], [m[1], m[2], m[3]].map(Number)]),
];
for (const [f, t] of [['dashboard.css', css], ['index.html', html], ['dashboard.js', js], ['../jarvis/live-status.js', read('jarvis/live-status.js')]]) {
  for (const [s, c] of colours(t)) assert.ok(!pink(hsl(...c)), `${f}: ${s} is pink`);
  assert.ok(!/\b(pink|hotpink|deeppink|magenta|fuchsia|violet|orchid|plum)\b/i.test(t.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '')), `${f}: no pink colour names`);
}

// ---------- fonts: Sora for headings, Inter for text, bundled (nothing from the internet) ----------
const faces = [...css.matchAll(/@font-face \{\s*font-family: "(\w+)";\s*src: url\("([^"]+)"\) format\("woff2"\);/g)].map((m) => [m[1], m[2]]);
assert.deepEqual(faces, [['Sora', '../onboarding/fonts/sora.woff2'], ['Inter', '../onboarding/fonts/inter.woff2']], 'Sora and Inter, from the app');
for (const [, f] of faces) assert.equal(fs.readFileSync(new URL(f, at('dashboard/'))).subarray(0, 4).toString('latin1'), 'wOF2', `${f} is there`);
assert.match(css, /--display: "Sora"/); assert.match(css, /--sans: "Inter"/);
assert.match(css, /h1, h2, h3 \{ font-family: var\(--display\);/, 'headings in Sora');
assert.match(css, /body \{[^}]*font: 400 14px\/1\.5 var\(--sans\);/, 'text in Inter');
for (const [f, t] of [['dashboard.css', css], ['index.html', html], ['dashboard.js', js]]) {
  assert.ok(!/https?:\/\/|fonts\.googleapis|fonts\.gstatic|@import/i.test(t), `${f}: nothing from the internet`);
}

// ---------- visible focus ----------
assert.match(css, /:focus-visible \{ outline: 2px solid var\(--accent\);/, 'a visible focus ring');

// ---------- no "Jarvis" on screen ----------
const visible = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<script\b[\s\S]*?<\/script>/gi, '');
assert.ok(!/jarvis/i.test(visible), 'index.html shows no "Jarvis"');
assert.ok(!/jarvis/i.test(css), 'dashboard.css names no "Jarvis"');
const src = ts.createSourceFile('dashboard.js', js, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
const strings = [];
(function go(n) {
  if (ts.isStringLiteralLike(n)) strings.push(n.text);
  else if (ts.isTemplateExpression(n)) strings.push(n.head.text, ...n.templateSpans.map((s) => s.literal.text));
  ts.forEachChild(n, go);
})(src);
for (const s of strings) assert.ok(!/jarvis/i.test(s) || s === 'jarvis', `dashboard.js: "${s}" says Jarvis (only the default look's id may)`);

// ---------- every text in the dictionary (pt-BR.js) ----------
const ctx = {}; vm.runInNewContext(read('i18n/pt-BR.js'), ctx);
const DICT = { ...ctx.JARVIS_PT_BR };
const keys = new Set();
(function go(n) {
  if (ts.isCallExpression(n) && /^\$[tk]$/.test(n.expression.getText()) && n.arguments[0] && ts.isStringLiteralLike(n.arguments[0])) keys.add(n.arguments[0].text);
  if (ts.isTaggedTemplateExpression(n) && n.tag.getText() === '$t') keys.add(ts.isNoSubstitutionTemplateLiteral(n.template) ? n.template.text : n.template.head.text + n.template.templateSpans.map((s, i) => `{${i}}${s.literal.text}`).join(''));
  ts.forEachChild(n, go);
})(src);
assert.ok(keys.size >= 20, `the texts were found (${keys.size})`);
for (const k of keys) {
  assert.ok(Object.hasOwn(DICT, k), `"${k}" has its Portuguese`);
  assert.ok(!/jarvis/i.test(k) && !/jarvis/i.test(DICT[k]), `"${k}" says no Jarvis`);
}
const pt = (k) => DICT[k];
assert.deepEqual(PAGES.map(([, l]) => pt(l)), ['Início', 'Conversa', 'Histórico', 'Fluxos', 'Arquivos', 'Conexões', 'Assistente'], 'the menu in Portuguese');
assert.equal(pt('Collapse'), 'Recolher'); assert.equal(pt('Stop everything'), 'Parar tudo'); assert.equal(pt('Live§dashboard'), 'Ao vivo');
assert.equal(pt('Now§live'), 'Agora'); assert.equal(pt('Waiting for you'), 'Aguardando você'); assert.equal(pt('What just happened'), 'O que aconteceu agora');
// The status chip's own texts.
for (const k of ['Listening§status', 'Paused§status', 'Controlling the Mac', 'Voice off']) assert.ok(Object.hasOwn(DICT, k), `chip: ${k}`);

// ---------- Files (v2.1): the page's fixed lines, as the contract words them in Portuguese ----------
assert.equal(pt('Questions about files go to Claude through your subscription. Never to Gemini.'), 'As perguntas sobre arquivos vão ao Claude pela sua assinatura. Nunca ao Gemini.', 'the privacy note');
assert.equal(pt('Up to {0} per file. It stays only on this computer.'), 'Até {0} por arquivo. Fica só neste computador.', 'the limit, in sight');
assert.equal(pt('Balu may not be able to read this type.'), 'O Balu pode não conseguir ler este tipo.');
assert.match(js, /files: \{ label: \$k\('Files'\), lead: \$k\('[^']+'\) \}/, 'Files has its line under the title');
// The file picker lives outside the page (a redraw never drops it) and the page reads the file itself: no path, no
// Tauri plugin, no new package.
assert.match(html, /<input type="file" id="file-pick" multiple hidden tabindex="-1" aria-hidden="true">/);
assert.ok(!/plugin-(fs|dialog)|__TAURI__\.(fs|dialog)/.test(js), 'no fs or dialog plugin');
assert.match(js, /const CHUNK = 256 \* 1024;/, 'pieces of 256 KB');
assert.match(js, /size: 50 \* 1024 \* 1024, count: 50, total: 500 \* 1024 \* 1024/, '50 MB, 50 files, 500 MB until the sidecar says');

console.log('dashboard base tests: passed');
