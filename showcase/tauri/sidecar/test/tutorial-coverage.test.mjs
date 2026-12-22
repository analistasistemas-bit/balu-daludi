// The permanent rule for the guided tour and "What Balu does" (showcase/i18n/tutorial.js): every panel page, dashboard
// page, icon-menu item and assistant tool has a catalog item or a listed exception; nothing in the catalog points at
// something gone; every text exists in English and Portuguese, in plain words, short, with no em dash.
// The real ids are read from the source files here, never kept as a second list. A self-check at the end breaks a copy
// on purpose and makes sure each problem is caught.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SIDECAR = path.resolve(here, '..');
const SHOWCASE = path.resolve(SIDECAR, '../..');
const read = (rel) => fs.readFileSync(path.join(SHOWCASE, rel), 'utf8');

await import('../../../i18n/tutorial.js');
const T = globalThis.BALU_TUTORIAL;
// The tour's own word list (panel/tour.js reads only these ui keys): each must be in ui, in both languages.
await import('../../../panel/tour.js');
const TOUR_UI = globalThis.BaluTour?.UI_KEYS ?? [];
assert.ok(TOUR_UI.length > 0, 'panel/tour.js lists its ui keys (BaluTour.UI_KEYS)');
assert.ok(T && typeof T === 'object', 'tutorial.js sets globalThis.BALU_TUTORIAL');

// Ids another change adds at the same time as this content (the "What Balu does" pane and the icon menu's Guided tour).
// Allowed to be missing from the source for now, with a note. Remove an entry once its id is in the code.
const PENDING = { pages: [], dash: [], tray: [], tools: [] };
// The only items that may have Try it: a question, a reminder, an explanation with a drawing, and Teach me.
const TRY_OK = ['talk-hold', 'reminders', 'explain-draw', 'teach-me'];
// The five features shipped before the tutorial existed (Shared/balu-tools/tutorial-pendente.md); each needs an item.
const PENDING_ITEMS = ['update-click', 'mic-auto', 'mic-silent', 'gemini-quota', 'paused-notice'];
const STEP_COUNT = 23;
const KINDS = ['pages', 'dash', 'tray', 'tools'];
const WINDOWS = ['panel', 'dashboard', 'none'];
const VARIANTS = ['live', 'wake', 'noHotkeys'];
const PLATFORMS = ['mac', 'windows', 'linux'];
const FORBIDDEN = /\b(mcp|sidecar|tokens?|apis?|prompts?)\b/i;

// ---------- the real ids, from the source ----------
function sources() {
  const panelHtml = read('panel/index.html'), panelJs = read('panel/panel.js');
  const dashHtml = read('dashboard/index.html'), dashJs = read('dashboard/dashboard.js');
  const sk = read('tauri/sidecar/sidekick.mjs');

  // Panel pages: the PANES map in panel.js, the pane-* sections and the nav buttons' data-page.
  const panes = panelJs.match(/const PANES = \{([^}]+)\}/);
  assert.ok(panes, 'panel.js has const PANES = { ... }');
  const pages = new Set(panes[1].split(',').map((x) => x.trim().split(':')[0].trim()).filter(Boolean));
  for (const m of panelHtml.matchAll(/\bid="pane-([\w-]+)"/g)) pages.add(m[1]);
  for (const m of panelHtml.matchAll(/\bdata-page="([\w-]+)"/g)) pages.add(m[1]);

  // Dashboard pages: PAGES in dashboard.js, plus the fixed side areas (<aside id="live">) of dashboard/index.html.
  const pg = dashJs.match(/const PAGES = \{([\s\S]*?)\n\s*\};/);
  assert.ok(pg, 'dashboard.js has const PAGES = { ... }');
  const dashPages = new Set([...pg[1].matchAll(/^\s*(\w+):\s*\{/gm)].map((m) => m[1]));
  const dash = new Set([...dashPages, ...[...dashHtml.matchAll(/<aside\b[^>]*\bid="([\w-]+)"/g)].map((m) => m[1])]);

  // Icon menu: the ids in sidekick.mjs's menu().
  const mn = sk.match(/\nfunction menu\(\) \{([\s\S]*?)\n\}/);
  assert.ok(mn, 'sidekick.mjs has function menu()');
  const tray = new Set([...mn[1].matchAll(/\{ id: '(\w+)'/g)].map((m) => m[1]));

  // Tools: every `name: 'x'` (or `name: CONST` with export const CONST = 'x') followed by description/parameters in the
  // sidecar's own modules, plus the web tools ggcoder makes for tools.mjs (createWebSearchTool -> dist/tools/web-search.js).
  const mods = fs.readdirSync(SIDECAR).filter((f) => f.endsWith('.mjs')).map((f) => fs.readFileSync(path.join(SIDECAR, f), 'utf8'));
  const consts = {};
  for (const src of mods) for (const m of src.matchAll(/export const ([A-Z][A-Z_]*) = '([a-z][a-z_]*)'/g)) consts[m[1]] = m[2];
  const tools = new Set();
  for (const src of mods) {
    for (const m of src.matchAll(/\bname:\s*(?:'([a-z][a-z_]*)'|([A-Z][A-Z_]*))\s*,\s*(?:\/\/[^\n]*\s*)?(?:description|parameters)\b/g)) {
      const name = m[1] ?? consts[m[2]];
      assert.ok(name, `tool name constant ${m[2]} resolves to a string`);
      tools.add(name);
    }
  }
  const toolsSrc = read('tauri/sidecar/tools.mjs');
  const ggImport = toolsSrc.match(/import \{([^}]*)\} from '@kenkaiiii\/ggcoder\/web'/);
  for (const fn of ggImport ? ggImport[1].split(',').map((s) => s.trim()).filter((s) => /^create\w+Tool$/.test(s)) : []) {
    if (!new RegExp(`\\b${fn}\\(`).test(toolsSrc)) continue;
    const file = fn.slice(6, -4).replace(/[A-Z]/g, (c, i) => (i ? '-' : '') + c.toLowerCase());
    const dist = path.join(SIDECAR, 'node_modules/@kenkaiiii/ggcoder/dist/tools', `${file}.js`);
    const name = fs.readFileSync(dist, 'utf8').match(/\bname:\s*"([a-z_]+)"/);
    assert.ok(name, `${dist} names its tool`);
    tools.add(name[1]);
  }

  // Key placeholders: DEFAULT_KEYS's names plus what keys() adds (write, highlight).
  const dk = sk.match(/const DEFAULT_KEYS = ([\s\S]*?);\n/);
  assert.ok(dk, 'sidekick.mjs has DEFAULT_KEYS');
  const keys = new Set([...dk[1].matchAll(/\b(\w+):\s*[[']/g)].map((m) => m[1]));
  const kf = sk.match(/const keys = \(\) => \{[\s\S]*?return \{([^}]*)\}/);
  assert.ok(kf, 'sidekick.mjs has keys()');
  for (const m of kf[1].matchAll(/(?:^|,)\s*(\w+)\s*(?=:|,|$)/g)) keys.add(m[1]);

  // Config switches an item's `off` can name.
  const flags = new Set([...sk.matchAll(/\bconfig\.(\w+)\b/g)].map((m) => m[1]));

  // Where a step's target must be found.
  const win = {
    panel: { html: panelHtml, js: panelJs, pages },
    dashboard: { html: dashHtml, js: dashJs, pages: dashPages },
  };
  return { pages, dash, dashPages, tray, tools, keys, flags, win };
}

// ---------- the checker: returns a list of problems ----------
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Texts approved word for word with three sentences: History also says it asks before a shorter time deletes anything.
const THREE = new Set(['item history text', 'step history text']);
const sentences = (s) => s.replace(/"[^"]*"|“[^”]*”/g, 'Q').trim().split(/[.!?]+(?:\s+|$)/).filter((x) => x.trim()).length;

function targetFound(sel, w, src) {
  const where = src.win[w];
  let m = sel.match(/^#([\w-]+)$/);
  if (m) {
    const id = m[1], nav = id.match(/^(nav|pane)-([\w-]+)$/);
    if (nav && where.pages.has(nav[2]) && (nav[1] === 'nav' || w === 'panel')) return true;
    return new RegExp(`\\bid="${esc(id)}"`).test(where.html) || new RegExp(`\\bid: ['\`]${esc(id)}['\`]`).test(where.js);
  }
  m = sel.match(/^\[data-k="([\w:-]+)"\]$/);
  if (m) {
    const k = esc(m[1]);
    return new RegExp(`\\bk: '${k}'`).test(where.js) || new RegExp(`'data-k': '${k}'`).test(where.js)
      || new RegExp(`(?:^|\\n)[^\\n]*\\btoggle\\([^\\n]*,\\s*'${k}'\\)`).test(where.js);
  }
  return false;
}

function check(T, src) {
  const out = [];
  const bad = (msg) => out.push(msg);
  const bi = (o, where, { short = false, need = true } = {}) => {
    if (o == null) { if (need) bad(`missing text: ${where}`); return; }
    for (const lang of ['en', 'pt']) {
      const s = o[lang];
      if (typeof s !== 'string' || !s.trim()) { bad(`missing ${lang}: ${where}`); continue; }
      if (FORBIDDEN.test(s)) bad(`forbidden word in ${lang}: ${where}: ${s.match(FORBIDDEN)[0]}`);
      if (s.includes('—')) bad(`em dash in ${lang}: ${where}`);
      if (/jarvis/i.test(s)) bad(`"Jarvis" in ${lang}: ${where}`);
      if (short && sentences(s) > (THREE.has(where) ? 3 : 2)) bad(`more than ${THREE.has(where) ? 3 : 2} sentences in ${lang}: ${where}`);
      for (const k of s.matchAll(/\{key:(\w*)\}/g)) if (!src.keys.has(k[1])) bad(`unknown key placeholder {key:${k[1]}} in ${lang}: ${where}`);
    }
  };

  if (!Number.isInteger(T.REV) || T.REV < 1) bad('REV must be a positive integer');
  const conds = new Set(T.conditions ?? []);
  if (!conds.size) bad('conditions list is missing');
  if (!T.keys?.length) bad('keys list is missing');
  for (const k of T.keys ?? []) if (!src.keys.has(k)) bad(`keys lists ${k}, which keys() doesn't have`);

  // themes
  const themeIds = new Set();
  if (T.themes?.length !== 13) bad(`themes: expected 13, got ${T.themes?.length}`);
  for (const th of T.themes ?? []) {
    if (themeIds.has(th.id)) bad(`duplicate theme ${th.id}`);
    themeIds.add(th.id);
    bi(th.title, `theme ${th.id} title`);
  }

  // items
  const itemById = new Map();
  const covered = Object.fromEntries(KINDS.map((k) => [k, new Set()]));
  for (const it of T.items ?? []) {
    const w = `item ${it.id}`;
    if (!it.id || itemById.has(it.id)) bad(`duplicate or empty item id ${it.id}`);
    itemById.set(it.id, it);
    if (!themeIds.has(it.theme)) bad(`${w}: unknown theme ${it.theme}`);
    if (!Number.isInteger(it.rev) || it.rev < 1) bad(`${w}: rev must be a positive integer`);
    else if (it.rev > T.REV) bad(`${w}: rev ${it.rev} > REV ${T.REV}`);
    bi(it.title, `${w} title`, { short: true });
    bi(it.text, `${w} text`, { short: true });
    bi(it.where, `${w} where`, { short: true });
    if (it.say !== null) bi(it.say, `${w} say`);
    for (const lang of ['en', 'pt']) {
      if (!Array.isArray(it.synonyms?.[lang])) bad(`missing ${lang}: ${w} synonyms`);
      else for (const s of it.synonyms[lang]) if (FORBIDDEN.test(s) || s.includes('—')) bad(`forbidden word in ${lang}: ${w} synonym ${s}`);
    }
    if (!Array.isArray(it.platforms) || !it.platforms.length || it.platforms.some((p) => !PLATFORMS.includes(p))) bad(`${w}: platforms must be a non-empty subset of ${PLATFORMS}`);
    for (const c of it.when ?? ['?']) if (!conds.has(c)) bad(`${w}: unknown condition ${c}`);
    if (it.off !== null) {
      if (!it.off?.flag || !src.flags.has(it.off.flag)) bad(`${w}: off.flag ${it.off?.flag} is not a config switch in sidekick.mjs`);
      bi(it.off?.where, `${w} off.where`);
    }
    if (typeof it.tryIt !== 'boolean') bad(`${w}: tryIt must be true or false`);
    if (it.tryIt && !TRY_OK.includes(it.id)) bad(`${w}: tryIt is only allowed on ${TRY_OK.join(', ')}`);
    for (const k of KINDS) {
      if (!Array.isArray(it.covers?.[k])) { bad(`${w}: covers.${k} must be a list`); continue; }
      for (const id of it.covers[k]) {
        covered[k].add(id);
        if (!src[k].has(id) && !PENDING[k].includes(id)) bad(`${w}: covers.${k} ${id} no longer exists`);
      }
    }
  }
  for (const th of themeIds) if (![...itemById.values()].some((i) => i.theme === th)) bad(`theme ${th} has no items`);
  for (const id of PENDING_ITEMS) {
    if (!itemById.has(id)) bad(`pending item ${id} is missing`);
    else if (itemById.get(id).rev < 2) bad(`pending item ${id} should have rev 2`);
  }

  // exceptions
  for (const ex of T.exceptions ?? []) {
    if (!KINDS.includes(ex.kind)) { bad(`exception ${ex.id}: unknown kind ${ex.kind}`); continue; }
    if (!src[ex.kind].has(ex.id)) bad(`exception ${ex.kind} ${ex.id} no longer exists`);
    if (covered[ex.kind].has(ex.id)) bad(`exception ${ex.kind} ${ex.id} also has an item; drop one`);
    if (typeof ex.why?.en !== 'string' || !ex.why.en.trim()) bad(`exception ${ex.kind} ${ex.id} needs why.en`);
    covered[ex.kind].add(ex.id);
  }

  // coverage: every real page, area, menu item and tool
  for (const k of KINDS) for (const id of src[k]) if (!covered[k].has(id)) bad(`${k} ${id} has no catalog item and no exception`);

  // steps
  const stepById = new Map();
  const steps = T.steps ?? [];
  if (steps.length !== STEP_COUNT) bad(`steps: expected ${STEP_COUNT}, got ${steps.length}`);
  steps.forEach((st, i) => {
    const w = `step ${st.id}`;
    if (st.n !== i + 1) bad(`${w}: n is ${st.n}, expected ${i + 1} (steps must be numbered 1..${STEP_COUNT} in order)`);
    if (!st.id || stepById.has(st.id)) bad(`duplicate or empty step id ${st.id}`);
    stepById.set(st.id, st);
    bi(st.title, `${w} title`, { short: true });
    bi(st.text, `${w} text`, { short: true });
    if (st.say !== null) bi(st.say, `${w} say`);
    for (const [v, o] of Object.entries(st.variants ?? {})) {
      if (!VARIANTS.includes(v)) bad(`${w}: unknown variant ${v}`);
      bi(o, `${w} variant ${v}`, { short: true });
    }
    for (const c of st.when ?? ['?']) if (!conds.has(c)) bad(`${w}: unknown condition ${c}`);
    if (!WINDOWS.includes(st.window)) bad(`${w}: window must be ${WINDOWS.join(', ')}`);
    else if (st.window === 'none') {
      if (st.target !== null || st.page !== null || st.also?.length) bad(`${w}: a step without a window has no target or page`);
    } else {
      if (typeof st.target !== 'string') bad(`${w}: target missing`);
      for (const sel of [st.target, ...(st.also ?? [])]) if (typeof sel === 'string' && !targetFound(sel, st.window, src)) bad(`${w}: target ${sel} not found in the ${st.window}`);
      if (st.page !== null && !src.win[st.window].pages.has(st.page) && !PENDING[st.window === 'panel' ? 'pages' : 'dash'].includes(st.page)) bad(`${w}: page ${st.page} not found in the ${st.window}`);
    }
    if (!Array.isArray(st.items)) bad(`${w}: items must be a list`);
    for (const id of st.items ?? []) {
      const it = itemById.get(id);
      if (!it) bad(`${w}: item ${id} doesn't exist`);
      else if (it.step !== st.id) bad(`${w}: item ${id} doesn't point back (its step is ${it.step})`);
    }
  });
  for (const it of itemById.values()) {
    if (it.step === null) continue;
    const st = stepById.get(it.step);
    if (!st) bad(`item ${it.id}: step ${it.step} doesn't exist`);
    else if (!st.items?.includes(it.id)) bad(`item ${it.id}: step ${it.step} doesn't list it in items`);
  }

  // parts
  if (T.parts?.length !== 3) bad(`parts: expected 3, got ${T.parts?.length}`);
  const inParts = (T.parts ?? []).flatMap((p) => {
    bi(p.title, `part ${p.id} title`);
    for (const s of p.steps ?? []) if (stepById.get(s)?.part !== p.id) bad(`part ${p.id}: step ${s} doesn't belong to it`);
    return p.steps ?? [];
  });
  if (inParts.join() !== steps.map((s) => s.id).join()) bad('parts must list every step once, in order');

  // ui strings
  const UI = ['start', 'notNow', 'skipTour', 'skipPart', 'next', 'back', 'stepOf', 'resume', 'restart', 'seeAll', 'onlyNew', 'skip', 'later',
    'hint', 'welcome', 'searchPlaceholder', 'noResults', 'seeInTour', 'tryIt', 'tryNoModel', 'tryOffline', 'off', 'lite', 'catalogTitle', 'tourTitle', 'newItems'];
  for (const k of new Set([...UI, ...TOUR_UI])) if (!T.ui?.[k]) bad(`missing ui string ${k}`);
  for (const [k, o] of Object.entries(T.ui ?? {})) bi(o, `ui ${k}`, { short: true });
  return out;
}

// ---------- run it ----------
const src = sources();
for (const k of KINDS) {
  assert.ok(src[k].size > 0, `found some ${k} in the source`);
  for (const id of PENDING[k]) if (!src[k].has(id)) console.log(`note: ${k} ${id} is not in the code yet (PENDING in this test)`);
}
assert.ok(src.tools.has('web_search') && src.tools.has('take_screenshot'), 'the tool scan finds the web and screen tools');
assert.ok(src.tray.has('quit') && src.dash.has('live') && src.pages.has('home'), 'the menu, live column and Home are found');

const problems = check(T, src);
assert.deepEqual(problems, [], `tutorial.js problems:\n${problems.join('\n')}`);

// ---------- self-check: break a copy on purpose and make sure each problem is reported ----------
const broken = (mutate, expect, label) => {
  const t = structuredClone(T);
  const s = { ...src, ...Object.fromEntries(KINDS.map((k) => [k, new Set(src[k])])) };
  mutate(t, s);
  const got = check(t, s);
  assert.ok(got.some((p) => expect.test(p)), `self-check "${label}" not caught; got:\n${got.join('\n')}`);
};
const item = (t, id) => t.items.find((i) => i.id === id);
const stepOf = (t, id) => t.steps.find((s) => s.id === id);
broken((t) => { delete t.items[0].title.pt; }, /^missing pt: item tray-icon title$/, 'a missing pt string');
broken((t) => { t.ui.next.en = ''; }, /^missing en: ui next$/, 'an empty ui string');
broken((t) => { delete t.ui.closeTour; }, /^missing ui string closeTour$/, 'a ui key the tour reads is gone');
broken((t) => { t.themes[0].title.pt = ' '; }, /^missing pt: theme talk title$/, 'an empty theme title');
broken((t) => { delete t.parts[1].title.en; }, /^missing en: part panel title$/, 'a missing part title');
broken((t, s) => { s.tools.add('brand_new_tool'); }, /^tools brand_new_tool has no catalog item/, 'a new tool');
broken((t, s) => { s.pages.add('newpage'); }, /^pages newpage has no catalog item/, 'a new panel page');
broken((t, s) => { s.dash.add('reports'); }, /^dash reports has no catalog item/, 'a new dashboard page');
broken((t, s) => { s.tray.add('export'); }, /^tray export has no catalog item/, 'a new menu item');
broken((t, s) => { s.tools.delete('draw'); }, /covers\.tools draw no longer exists/, 'a removed tool');
broken((t, s) => { s.tray.delete('stop'); }, /covers\.tray stop no longer exists/, 'a removed menu item');
broken((t, s) => { s.tray.delete('status'); }, /exception tray status no longer exists/, 'an exception for something removed');
broken((t) => { item(t, 'composio').covers.dash = ['gone']; }, /covers\.dash gone no longer exists/, 'a dashboard page that is gone');
broken((t) => { stepOf(t, 'stop').target = '#no-such-button'; }, /target #no-such-button not found/, 'a step target that is gone');
broken((t) => { stepOf(t, 'act').target = '[data-k="nothing-here"]'; }, /target \[data-k="nothing-here"\] not found/, 'a data-k target that is gone');
broken((t) => { stepOf(t, 'chat').also = ['#nav-reports']; }, /target #nav-reports not found/, 'an extra lit element that is gone');
broken((t) => { item(t, 'flows').text.en = 'Plans are made through the API.'; }, /^forbidden word in en: item flows text: API$/, 'a forbidden word');
broken((t) => { item(t, 'flows').text.pt = 'Use o prompt certo.'; }, /^forbidden word in pt/, 'a forbidden word in pt');
broken((t) => { stepOf(t, 'end').text.pt = 'Pronto — acabou.'; }, /^em dash in pt: step end text$/, 'an em dash');
broken((t) => { item(t, 'history').text.en = 'One. Two. Three. Four.'; }, /^more than 3 sentences in en: item history text$/, 'four sentences in History');
broken((t) => { item(t, 'quit').text.en = 'One. Two. Three.'; }, /^more than 2 sentences in en: item quit text$/, 'three sentences');
broken((t) => { stepOf(t, 'talk').variants.live.pt = 'Um. Dois! Três?'; }, /more than 2 sentences in pt: step talk variant live/, 'three sentences in a variant');
broken((t) => { item(t, 'mascot').text.en = 'I am Jarvis.'; }, /"Jarvis" in en/, 'the old name');
broken((t) => { item(t, 'composio').tryIt = true; }, /item composio: tryIt is only allowed/, 'Try it on a risky item');
broken((t) => { item(t, 'reminders').step = 'nowhere'; }, /item reminders: step nowhere doesn't exist/, 'an item pointing at a missing step');
broken((t) => { stepOf(t, 'memory').items = stepOf(t, 'memory').items.filter((x) => x !== 'know-me'); }, /item know-me: step memory doesn't list it/, 'a step that drops its item');
broken((t) => { stepOf(t, 'memory').items.push('quit'); }, /step memory: item quit doesn't point back/, 'a step listing a foreign item');
broken((t) => { [t.steps[3].n, t.steps[4].n] = [t.steps[4].n, t.steps[3].n]; }, /step type: n is 5, expected 4/, 'steps out of order');
broken((t) => { t.steps.pop(); }, /^steps: expected 23, got 22$/, 'a missing step');
broken((t) => { item(t, 'hybrid').rev = t.REV + 1; }, /item hybrid: rev 3 > REV 2/, 'rev above REV');
broken((t) => { t.items = t.items.filter((i) => i.id !== 'mic-silent'); }, /^pending item mic-silent is missing$/, 'a missing pending item');
broken((t) => { item(t, 'reminders').text.en = 'Press {key:nope}.'; }, /unknown key placeholder \{key:nope\}/, 'an unknown key');
broken((t) => { item(t, 'focus').when = ['tuesday']; }, /item focus: unknown condition tuesday/, 'an unknown condition');
broken((t) => { item(t, 'hybrid').off.flag = 'noSuchSwitch'; }, /item hybrid: off\.flag noSuchSwitch/, 'an unknown switch');
broken((t) => { item(t, 'quit').platforms = ['amiga']; }, /item quit: platforms must be/, 'an unknown platform');

console.log(`tutorial coverage tests: passed (${T.items.length} items, ${T.steps.length} steps; ${src.pages.size} panel pages, ${src.dash.size} dashboard areas, ${src.tray.size} menu items, ${src.tools.size} tools)`);
