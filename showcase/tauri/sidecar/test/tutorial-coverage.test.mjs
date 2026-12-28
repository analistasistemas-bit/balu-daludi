// The permanent rule for the guided tour and "What Balu does" (showcase/i18n/tutorial.js): every panel page, dashboard
// page, icon-menu item and assistant tool has a catalog item or a listed exception; nothing in the catalog points at
// something gone; every option of a menu the guided tour goes through has its step; every text exists in English and
// Portuguese, in plain words, with no em dash.
// The real ids are read from the source files here, never kept as a second list. A self-check at the end breaks a copy
// on purpose and makes sure each problem is caught.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SIDECAR = path.resolve(here, '..');
const SHOWCASE = path.resolve(SIDECAR, '../..');
const read = (rel) => fs.readFileSync(path.join(SHOWCASE, rel), 'utf8').replace(/\r\n/g, '\n'); // LF lines, also from a Windows checkout

await import('../../../i18n/pt-BR.js');
await import('../../../i18n/i18n.js');
await import('../../../i18n/app-map.js'); // the places tutorial.js names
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
// About a whole page, so that is their place: the messages have a name only for a screen reader, and "In use" only shows
// once a folder is picked.
const WHOLE_PAGE = ['dash-chat', 'second-brain'];
const KINDS = ['pages', 'dash', 'tray', 'tools'];
const WINDOWS = ['panel', 'dashboard'];
const PLATFORMS = ['mac', 'windows', 'linux'];
const FORBIDDEN = /\b(mcp|sidecar|tokens?|apis?|prompts?)\b/i;
// A name on the screen, said as it is there.
const SCREEN_NAMES = /\bSkip Allow prompts\b|\bAPI Keys\b/g; // API Keys: the page of Composio's site where the key is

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
  const mods = fs.readdirSync(SIDECAR).filter((f) => f.endsWith('.mjs')).map((f) => fs.readFileSync(path.join(SIDECAR, f), 'utf8').replace(/\r\n/g, '\n'));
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

  // The options of the panel pages the tour goes through, by menu: the data-k of every control its function in panel.js
  // draws. ALSO: a second control on an option's row, which its step lights with it.
  // A name made as it's drawn counts as its fixed part: `addkey:${tts}` is addkey, `${tts}key-remove` is key-remove.
  const ALSO = { geral: { syncallow: 'syncrow', syncstop: 'syncrow', syncsetup: 'syncrow' }, fala: { 'key-remove': 'addkey' } };
  const PAGE_FN = { fala: ['speakingPage', 'elevenVoices', 'studioRows'], escuta: ['listeningPage', 'micPicker', 'speakPicker'], atalhos: ['shortcutsPage'], geral: ['generalPage'] };
  // Buttons drawn from a list (`rec-${id}`): the start of the name, and what the list has.
  const list = (re, one) => [...(panelJs.match(re)?.[1] ?? '').matchAll(one)].map((m) => m[1]);
  const made = { 'rec-': list(/const SHORTCUT_LABELS = \{([^}]+)\}/, /(\w+): \$t\(/g), 'bind-': list(/const BIND_ROWS = \[(.+)\];/, /\['(\w+)', \$t\(/g) };
  const options = {};
  for (const [menu, fns] of Object.entries(PAGE_FN)) {
    const body = fns.map((fn) => {
      const b = panelJs.match(new RegExp(`\\n  function ${fn}\\(\\w*\\) \\{([\\s\\S]*?)\\n  \\}`))?.[1];
      assert.ok(b, `panel.js has function ${fn}()`);
      return b;
    }).join('\n');
    const ks = [...body.matchAll(/\bk: '([\w-]+)'|\b(?:toggle|picks)\([^\n]*,\s*'([\w-]+)'[,)]|'data-k': '([\w-]+)'|\n\s*\}, '([\w-]+)', \{|, \(\) => act\('\w+'\), '([\w-]+)'\)|\bk: `([\w-]+):\$\{|\barmed\([^\n]*?`\$\{\w+\}([\w-]+)`/g)].map((m) => m.slice(1).find(Boolean));
    const lists = [...body.matchAll(/\bk: `([\w-]+-)\$\{/g)].flatMap((m) => (made[m[1]] ?? ['?']).map((x) => m[1] + x)), marked = [...body.matchAll(/\{ id: '([\w-]+)' \}/g)].map((m) => m[1]); // marked: an option with nothing to press, found by its id
    options[menu] = new Set([...ks, ...lists, ...marked].map((k) => ALSO[menu]?.[k] ?? k));
  }

  // The buttons of the other pages, by menu, where one step may tell about two of them (Stop and New chat) and two about one
  // (Ask). WITH: those told in the step of the option they belong to.
  const WITH = { 'teach-fix': 'teach', sbparent: 'sbmode', secondbrainclear: 'second-brain' };
  const BUTTONS = { inicio: ['teachMe', 'home'], memoria: ['memory', 'factList', 'commitList'], recursos: ['skillList', 'connectionsTab', 'routinesTab', 'jobGroup'], 'segundo-cerebro': ['secondBrainPage'] };
  const buttons = Object.fromEntries(Object.entries(BUTTONS).map(([menu, fns]) => [menu, new Set(fns.flatMap((fn) => {
    const b = panelJs.match(new RegExp(`\\n  function ${fn}\\(\\w*\\) \\{([\\s\\S]*?)\\n  \\}`))?.[1];
    assert.ok(b, `panel.js has function ${fn}()`);
    return [...b.matchAll(/\bk: '([\w-]+)'|\btoggle\([^\n]*, '([\w-]+)'\) :|\barmed\([^\n]*?, '([\w-]+)', '\w+:yes'|\bpicks\([^\n]*, '(\w+)',$/gm)].map((m) => m.slice(1).find(Boolean));
  }).filter((k) => !WITH[k]))]));
  for (const m of (panelJs.match(/const SB_LOCS = \[([\s\S]*?)\n  \];/)?.[1] ?? '').matchAll(/^\s*\['(\w+)', /gm)) buttons['segundo-cerebro'].add(m[1] === 'root' ? 'lbl-sb-root' : `sbpick:${m[1]}`);
  // The big window's own: every button, field and switch dashboard.js draws, by its id or, drawn once per row, its last class.
  const GENERIC = /^(btn|primary|ghost|danger|warn|key-input|as-text|send|mic|sr-only)$/;
  const controls = new Set([...dashJs.matchAll(/\bel\('(?:button|input|textarea|select)', \{ ([^\n]*)|\btoggle\(\{ (id: '[^\n]*)/g)].map((m) => {
    const props = m[1] ?? m[2];
    return props.match(/^(?:className: '[^']*', )?id: '([\w-]+)'/)?.[1] ?? props.match(/^className: '([^']*)'/)?.[1].split(' ').filter((c) => !GENERIC.test(c)).pop();
  }).filter(Boolean));

  // The tabs of the panel's pages: { page: their ids }, from each page's tabRow. Only those written out on the page itself.
  const tabs = Object.fromEntries([...panelJs.matchAll(/const tabs = (\[\[.*?\]\]), t = pageTab\('([\w-]+)', tabs\)/g)].map((m) => [m[2], new Set([...m[1].matchAll(/\['([\w-]+)', \$t\(/g)].map((x) => x[1]))]));

  // The names on the screens, [English, Portuguese]: the app's own words that its windows, the icon menu and the cards use.
  const shown = [panelHtml, panelJs, dashHtml, dashJs, sk, read('tauri/sidecar/subagents.mjs'), read('jarvis/review-card.js'), read('jarvis/live-status.js')].join('\n');
  const names = Object.entries(globalThis.JARVIS_PT_BR).filter(([en, pt]) => /^\p{Lu}[^{]*[^.!{]$/u.test(en) && typeof pt === 'string' && shown.includes(en)).map(([en, pt]) => [en.replace(/§.*$/, ''), pt]);
  // The word a line shows before what goes with it (`Overdue · ${when}`).
  names.push(...Object.entries(globalThis.JARVIS_PT_BR).filter(([en, pt]) => / · \{0\}$/.test(en) && / · \{0\}$/.test(pt) && shown.includes(`$t\`${en.replace('{0}', '${')}`)).map((n) => n.map((x) => x.replace(/ · \{0\}$/, ''))).filter((n) => /^\p{Lu}[^{}]*$/u.test(n[0])));
  // The mascots, called the same in both languages.
  const looks = [...(read('jarvis/host.js').match(/\n\s*(jarvis: 'Balu', .*),/)?.[1] ?? '').matchAll(/: '([^']+)'/g)].map((m) => m[1]);
  assert.equal(looks.length, 8, `the mascots' names are found (${looks})`);
  // The languages' buttons, called the same in both; a text may name another one in each ("in English", "em Português (Brasil)").
  const langs = Object.values(globalThis.JARVIS_I18N?.LANGS ?? {});
  assert.ok(langs.length > 1, 'the names of the languages are found (JARVIS_I18N.LANGS)');
  const half = (n) => langs.some((l) => l.startsWith(`${n} (`)); // "Português", another list's: here it would be half a button's name
  // The names a window writes with something in them (`Voice for ${state.name}`, `${T} key`), and the voice providers those
  // take, called the same in both languages.
  const services = [...(panelJs.match(/const TTS_NAMES = \{([^}]+)\}/)?.[1] ?? '').matchAll(/: '([^']+)'/g)].map((m) => m[1]);
  assert.equal(services.length, 4, `the voice providers are found (${services})`);
  const written = new Set([...shown.matchAll(/\$t`([^`$]*)\$\{[^{}`]+\}([^`$]*)`/g)].map((m) => `${m[1]}{0}${m[2]}`));
  const filled = Object.entries(globalThis.JARVIS_PT_BR).filter(([en, pt]) => typeof pt === 'string' && written.has(en) && /\p{L}/u.test(en.replace('{0}', '')));
  names.splice(0, names.length, ...names.filter((n) => !n.some(half)), ...langs.flatMap((a) => langs.map((b) => [a, b])));

  // The tabs inside a page, which a step may open as page:tab: Abilities' and Model's (with what Adjust opens), and the ones above.
  const tabsOf = (re, id) => { const m = panelJs.match(re); assert.ok(m, `panel.js has ${re}`); return [...m[1].matchAll(id)].map((x) => x[1]); };
  const subs = new Set([...tabsOf(/const ABILITY_TABS = \[(.*)\];/, /\['(\w+)'/g).map((x) => `abilities:${x}`), ...tabsOf(/const MODEL_PARTS = \{([^}]+)\}/, /(\w+):/g).map((x) => `model:${x}`), ...Object.entries(tabs).flatMap(([page, l]) => [...l].map((x) => `${page}:${x}`))]);

  // Where a step's target must be found. ids: what the sidecar calls the rows a page draws from the state.
  const ids = [read('tauri/sidecar/subagents.mjs'), read('tauri/sidecar/route.mjs'), read('tauri/sidecar/local.mjs'), sk].join('\n');
  const memTabs = tabsOf(/tabRow\(\$t\('Memory'\), 'mem-panel', \[(\[.*?\])\], on,/, /\['(\w+)', \$t\(/g); // Memory's two, which have no pageTab
  for (const x of memTabs) subs.add(`memory:${x}`);
  const win = {
    panel: { html: panelHtml, js: panelJs, pages, subs, ids, made: new Set(Object.entries(made).flatMap(([a, l]) => l.map((x) => a + x))) },
    dashboard: { html: dashHtml, js: dashJs, pages: dashPages, subs: new Set(), ids },
  };
  return { pages, dash, dashPages, tray, tools, keys, flags, options, buttons, controls, tabs, names, filled, services, looks, win };
}

// ---------- the checker: returns a list of problems ----------
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Texts approved word for word with more than two sentences: History, that removing the Composio key asks first, Undo after
// forgetting, and the ones 1.3.0 said again (Gemini's limit, flows, conversation, pausing, the Live voice).
const LONGER = { 'item history text': 4, 'item composio text': 3, 'item forget-undo text': 3, 'item gemini-quota text': 4, 'item flows text': 3,
  'item dash-chat text': 3, 'item pause-listening variant 0': 3, 'item paused-notice text': 3, 'item assistant-voice text': 3 };
const sentences = (s) => s.replace(/"[^"]*"|“[^”]*”/g, 'Q').trim().split(/[.!?]+(?:\s+|$)/).filter((x) => x.trim()).length;

// Capitals in the middle of a sentence that aren't a name on the app's screens: brands, keys, names made up in an example, file sizes and the places
// that hold a page. Anything else there is taken for an option, a page or a button, and must be written as it is shown.
const PLAIN = new Set(('I|X|AI|IA|MB|Mac|Windows|Linux|Balu|Daludi|OpenBot|Claude|Gemini|Google Gemini|Google AI Studio|Google Calendar|Google Agenda|Gmail|Drive|iCloud Drive|Docs|Sheets|YouTube|GitHub|Composio|'
  + 'Google|Anthropic|AIs|IAs|Fish Audio|ElevenLabs|VoiceStudio|Flash Lite|Flash|Drama 3|S2.1 Pro|Todoist|Ollama|LM Studio|Bluetooth|AirPods|Accessibility|Acessibilidade|Apple|Spanish|Hey Balu|Ei Balu|Sunny|Nina|Esc|Shift+Enter|PDF|API Keys|Portuguese|Linear|Notion|Obsidian|Calendar|Agenda|Documents|Documentos|Big window|Janela grande|Panel header|Topo do painel|Below the panel menu|Embaixo do menu do painel|Menu bar icon|Ícone na barra de menus').split('|'));
const LOCAL = ['Ollama', 'LM Studio'];
const plainNames = [...PLAIN].sort((a, b) => b.length - a.length);
// A title that says what of the option it is about, "Ask: explain with a drawing", names the part before the colon.
const option = (t) => t?.split(': ')[0];
// An option's title: a name on the screen, a voice provider, or a name written with something in it: mine ({name}), a
// provider ("Gemini key" / "Chave Gemini") or the size of a download ({size}), the same one in both languages.
function titleShown(o, names, src) {
  if (!o?.en || !o.pt) return false;
  if (o.en === o.pt && LOCAL.includes(o.en)) return true; // the two local servers, called the same in both
  if (o.en === '{name}' && o.pt === '{name}') return true; // me, by the name of the mascot in use
  if (o.en.includes(': ') && o.pt.includes(': ')) { // an option, then which of its choices (the mascots) or what for (a plain word)
    const [en, pt] = [o.en, o.pt].map((t) => t.slice(option(t).length + 2)), list = (t, and) => t.split(new RegExp(`, | ${and} `));
    const mascots = list(en, 'and').join() === list(pt, 'e').join() && list(en, 'and').every((x) => src.looks.includes(x));
    return (mascots || (/^\p{Ll}/u.test(en) && /^\p{Ll}/u.test(pt))) && names.some((n) => n[0] === option(o.en) && n[1] === option(o.pt));
  }
  if (names.some(([en, pt]) => en === o.en && pt === o.pt) || (o.en === o.pt && src.services.includes(o.en))) return true;
  const inside = (tpl, s) => { const [a, b] = tpl.split('{0}'); return s.length > a.length + b.length && s.startsWith(a) && s.endsWith(b) ? s.slice(a.length, s.length - b.length) : null; };
  return src.filled.some(([en, pt]) => { const x = inside(en, o.en); return x && x === inside(pt, o.pt) && (x === '{name}' || x === '{size}' || src.services.includes(x)); });
}
// Problems with the names a text gives: { en, pt }; what to say to me (“…”) names nothing. path: its first word is a name too ("General > Help").
// A capital in the middle of a sentence always starts a name. At the start of one it may be any word, so there: a
// Portuguese sentence (verbs) starts with an infinitive only to name a button ("Parar encerra a troca") and, in a step
// (starts), a name of the screen must be in the other language too and a short "Label:" is a choice, called as it is shown.
const NOT_LABEL = /^(Example|Exemplo|Say|Diga|Write|Escreva|In this menu|Neste menu|On this page|Nesta página)$|^(It|The|Vem|Está|O|A) /, NOT_NAME = /^(What|Save|Depois)$/;
// The keyboard's own names, alone or together (Control + Option), stand for no option.
const KEYCAPS = /\b(?:Ctrl|Control|Alt|Option|Command|Shift|F\d{1,2})\b(?: \+ (?:Ctrl|Control|Alt|Option|Command|Shift)\b)*/g;
const INFINITIVE = /^(?!Qualquer |Enter )\p{L}+[aei]r /u;
function badNames(o, names, { path = false, starts = false, verbs = starts } = {}) {
  const out = [];
  if (names.some(([en, pt]) => en === o.en && pt === o.pt)) return out;
  for (const [lang, me, other] of [['en', 0, 1], ['pt', 1, 0]]) {
    const text = o[lang].replace(/\{key:\w+\}/g, '⌘').replace(KEYCAPS, '⌘').replace(/“[^”]*”/g, '“”'), there = o[lang === 'en' ? 'pt' : 'en'].toLowerCase();
    const middle = /(?<=[\p{L}\p{N}⌘,;)] ["“(]?|> |["“(])(?=\p{Lu})/gu, start = /(?<=^|[.!?:] )(?=\p{Lu})/gu;
    let end = 0;
    for (const { index, first } of [...[...text.matchAll(middle)].map((m) => ({ index: m.index, first: path && !m.index })), ...[...text.matchAll(start)].map((m) => ({ index: m.index, first: !path }))].sort((a, b) => a.index - b.index)) {
      if (index < end) continue;
      const rest = text.slice(index), at = (n) => rest.startsWith(n) && !/^[\p{L}\p{N}]/u.test(rest.slice(n.length));
      const plain = plainNames.find(at) ?? '', name = names.map((n) => n[me]).filter(at).sort((a, b) => b.length - a.length)[0] ?? '';
      const label = starts && rest.match(/^([^\s.!?:,]+(?: [^\s.!?:,]+){0,3}):/)?.[1];
      end = index + Math.max(plain.length, name.length, 1);
      const must = !first || (label && !NOT_LABEL.test(label)) || (verbs && lang === 'pt' && INFINITIVE.test(rest));
      if (!plain && !name) { if (must) out.push(`${lang}: "${rest.slice(0, 30)}" is not a name on the screen`); }
      else if (first && (!starts || NOT_NAME.test(name))) continue;
      else if (name.length > plain.length && !names.some((n) => n[me] === name && there.includes(n[other].toLowerCase()))) out.push(`${lang}: "${name}" is called something else in the other language`);
    }
  }
  return out;
}

// page, page:tab, or page:tab:row (one of the rows of a tab's list, by its own name).
const pageFound = (p, w, src) => src.win[w].pages.has(p) || src.win[w].subs.has(p)
  || (src.win[w].subs.has(p.replace(/:[\w-]+$/, '')) && new RegExp(`'${esc(p.split(':')[2])}'`).test(src.win[w].js + src.win[w].ids));
function targetFound(sel, w, src) {
  const where = src.win[w];
  if (sel.includes(', ')) return sel.split(', ').every((x) => targetFound(x, w, src)); // the first of these that shows
  let m = sel.match(/^(#[\w-]+)(?: > | |:not\(:has\()((?:\.[\w-]+)+)(?::last-child|\)\))?$/); // a part of a place, by its class
  if (m) return (targetFound(m[1], w, src) || new RegExp(`\\blist\\([^\\n]*, '${esc(m[1].slice(1))}'\\)`).test(where.js)) && m[2].slice(1).split('.').every((c) => new RegExp(`className: ['\`][^'\`]*\\b${esc(c)}\\b`).test(where.js));
  m = sel.match(/^#tab-([\w-]+)$/); // a tab of a page
  if (m && w === 'panel' && [...where.subs].some((x) => x.endsWith(`:${m[1]}`))) return true;
  m = sel.match(/^\[data-k="((?:[a-z]+:)+|[a-z]+_)([\w-]+)"\]$/); // one of the rows drawn from the state, by its own name
  if (m && new RegExp(`(?:\\bk: |'data-k': |, )\`${esc(m[1])}\\$\\{`).test(where.js) && (/^\d$/.test(m[2]) || new RegExp(`'${esc(m[2])}'|\\b${esc(m[2])}: '`).test(where.js + where.ids))) return true;
  m = sel.match(/^\[data-k="(\w+)"\]$/); // a list of models, or a switch of Model > Advanced
  if (m && w === 'panel' && new RegExp(`\\n      row\\('\\w+', '${esc(m[1])}', |\\bmodelSelect\\([^\\n]*, '${esc(m[1])}', `).test(where.js)) return true;
  m = sel.match(/^#pane-([\w-]+) (\[.*\])$/); // on that page only
  if (m) return w === 'panel' && where.pages.has(m[1]) && targetFound(m[2], w, src);
  m = sel.match(/^(#[\w-]+):not\(:has\((\[data-k\^="[^"]+"\])\)\)$/); // a place, while it has none of those
  if (m) return targetFound(m[1], w, src) && targetFound(m[2], w, src);
  m = sel.match(/^\[data-k\^="([\w-]+(?::[\w-]+)*):"\]$/); // the first of a group, or a button named after what it is for
  if (m) return new RegExp(`\\bpicks\\([^\\n]*,\\s*'${esc(m[1])}'[,)]|(?:\\bk|'data-k'): \`${esc(m[1])}:\\$\\{`).test(where.js);
  m = sel.match(/^#lbl-(sb)-([\w-]+)$/); // the label of a row drawn from a list of places
  if (m) return where.js.includes(`id: \`lbl-${m[1]}-\${`) && new RegExp(`\\['${esc(m[2])}', `).test(where.js);
  m = sel.match(/^#([\w-]+)$/);
  if (m) {
    const id = m[1], nav = id.match(/^(nav|pane)-([\w-]+)$/);
    if (nav && where.pages.has(nav[2]) && (nav[1] === 'nav' || w === 'panel')) return true;
    return new RegExp(`\\bid="${esc(id)}"`).test(where.html) || new RegExp(`(?:\\bid: |\\bconst id = |\\btabPanel\\()['\`]${esc(id)}['\`]`).test(where.js);
  }
  m = sel.match(/^\[data-k="([\w-]+):[\w-]+"\]$/); // one choice of a group (picks): the group's name
  if (m) return new RegExp(`\\bpicks\\([^\\n]*,\\s*'${esc(m[1])}'[,)]|\\n\\s*\\}, '${esc(m[1])}', \\{`).test(where.js);
  m = sel.match(/^\[data-k="([\w-]+)"\]$/);
  if (m) {
    const k = esc(m[1]);
    return !!where.made?.has(m[1]) || new RegExp(`\\bk: '${k}'`).test(where.js) || new RegExp(`'data-k': '${k}'`).test(where.js)
      || new RegExp(`(?:^|\\n)[^\\n]*\\btoggle\\([^\\n]*,\\s*'${k}'\\)`).test(where.js) || new RegExp(`, \\(\\) => act\\('\\w+'\\), '${k}'\\)`).test(where.js) // a toggle written in several lines
      || new RegExp(`\\barmed\\([^\\n]*, '${k}', '\\w+:yes'`).test(where.js); // a button that asks again
  }
  return false;
}

// A step about something with no name of its own on the screen: the line at the top of Home says a different thing each
// time, the number of the version, and in the big window a group of numbers, a card, a line of a list, a count or a notice.
const FREE_TITLES = ['inicio-conectar', 'novidades-versao', 'grande-numeros', 'grande-acao', 'grande-abrir', 'grande-arquivo-aviso', 'grande-arquivo-espaco', 'grande-conexoes-aviso'];
// The big window's controls that go with an option: the step about it speaks for them too.
const WITH = {
  'grande-mensagens': ['notice-go', 'start-ask', 'chat-more', 'chat-jump'],
  'grande-guardar': ['keep-cancel', 'keep-yes'],
  'grande-abrir': ['hist-open', 'hist-del', 'hist-cancel', 'hist-confirm'],
  'grande-zerar': ['home-cancel', 'home-yes'],
  'grande-chave': ['key-remove', 'key-input', 'key-save'],
  'grande-perguntar-antes': ['ask-switch'],
  'grande-equipe': ['bridge-url', 'bridge-key', 'bridge-save', 'bridge-forget', 'bridge-clear-btn'],
  'grande-fluxo-resultado': ['flow-see', 'flow-copy', 'flow-chat'],
  'grande-fluxo-rodar': ['flow-cancel', 'flow-run-yes'],
  'grande-fluxo-apagar': ['flow-del-yes'],
  'grande-fluxo-editar': ['fe-title', 'fe-when', 'fe-remove', 'fe-add', 'fe-cancel', 'fe-save'],
  'grande-arquivo-escolher': ['file-cancel'],
  'grande-arquivo-perguntar': ['file-q', 'file-q-cancel', 'file-q-send'],
  'grande-arquivo-apagar': ['file-del-yes'],
};
const NO_STEP = ['navi']; // the menu on the left: each page has its own menu in the tour
function check(T, src) {
  const out = [];
  const bad = (msg) => out.push(msg);
  const bi = (o, where, { short = false, need = true } = {}) => {
    if (o == null) { if (need) bad(`missing text: ${where}`); return; }
    for (const lang of ['en', 'pt']) {
      const s = o[lang];
      if (typeof s !== 'string' || !s.trim()) { bad(`missing ${lang}: ${where}`); continue; }
      const word = s.replace(SCREEN_NAMES, '').match(FORBIDDEN);
      if (word) bad(`forbidden word in ${lang}: ${where}: ${word[0]}`);
      if (s.includes('—')) bad(`em dash in ${lang}: ${where}`);
      if (/jarvis/i.test(s)) bad(`"Jarvis" in ${lang}: ${where}`);
      if (short && sentences(s) > (LONGER[where] ?? 2)) bad(`more than ${LONGER[where] ?? 2} sentences in ${lang}: ${where}`);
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
    for (const [i, v] of (it.variants ?? []).entries()) {
      if (Object.keys(v).join() !== 'when,text' || !v.when?.length) bad(`${w}: variant ${i} must have a condition and a text, and nothing else`);
      for (const c of v.when ?? []) if (!conds.has(c.replace(/^!/, ''))) bad(`${w} variant ${i}: unknown condition ${c}`);
      bi(v.text, `${w} variant ${i}`, { short: true });
    }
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
      if (it.off?.where !== null) bi(it.off?.where, `${w} off.where`); // null: only told that it's off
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

  // menus and steps: each menu's steps together, in the menus' order; the opening line on the first one only
  const known = (when, w) => { for (const c of when ?? ['?']) if (!conds.has(c.replace(/^!/, ''))) bad(`${w}: unknown condition ${c}`); };
  const menuById = new Map();
  for (const m of T.menus ?? []) {
    const w = `menu ${m.id}`;
    if (!m.id || menuById.has(m.id)) bad(`duplicate or empty menu id ${m.id}`);
    menuById.set(m.id, m);
    bi(m.title, `${w} title`);
    if (!WINDOWS.includes(m.window)) bad(`${w}: window must be ${WINDOWS.join(', ')}`);
    else if (!src.win[m.window].pages.has(m.page)) bad(`${w}: page ${m.page} not found in the ${m.window}`);
    if (!T.steps?.some((s) => s.menu === m.id)) bad(`${w} has no steps`);
  }
  const stepById = new Map();
  let menu = null;
  const begun = [];
  for (const st of T.steps ?? []) {
    const w = `step ${st.id}`, opens = st.menu !== menu;
    if (!/^[a-z][a-z0-9-]*$/.test(st.id ?? '') || stepById.has(st.id)) bad(`duplicate or empty step id ${st.id}`);
    stepById.set(st.id, st);
    if ('n' in st) bad(`${w}: a step has a name, not a number`);
    if (!menuById.has(st.menu)) bad(`${w}: unknown menu ${st.menu}`);
    if (opens) { if (begun.includes(st.menu)) bad(`${w}: the steps of menu ${st.menu} aren't together`); begun.push(st.menu); menu = st.menu; }
    if (!Number.isInteger(st.rev) || st.rev < 1 || st.rev > T.REV) bad(`${w}: rev ${st.rev} must be from 1 to REV ${T.REV}`);
    bi(st.title, `${w} title`, { short: true });
    bi(st.text, `${w} text`); // how much fits is measured in Chrome (tutorial-layout.test.mjs)
    bi(st.example, `${w} example`, { need: false });
    if (opens) bi(st.open, `${w} open`, { short: true }); else if (st.open != null) bad(`${w}: only the first step of a menu has open`);
    for (const [i, v] of (st.variants ?? []).entries()) {
      if (!v.when?.length) bad(`${w}: variant ${i} has no condition`);
      known(v.when, `${w} variant ${i}`);
      bi(v.text, `${w} variant ${i}`);
      bi(v.title, `${w} variant ${i} title`, { short: true, need: false });
      bi(v.example, `${w} variant ${i} example`, { need: false });
    }
    known(st.when, w);
    if (!WINDOWS.includes(st.window)) bad(`${w}: window must be ${WINDOWS.join(', ')}`);
    else {
      if (typeof st.target !== 'string') bad(`${w}: target missing`);
      for (const sel of [st.target, ...(st.also ?? [])]) if (typeof sel === 'string' && !targetFound(sel, st.window, src)) bad(`${w}: target ${sel} not found in the ${st.window}`);
      if (st.page !== null && !pageFound(st.page, st.window, src) && !PENDING[st.window === 'panel' ? 'pages' : 'dash'].includes(st.page)) {
        bad(`${w}: page ${st.page} not found in the ${st.window}`);
        const [page, ...tab] = String(st.page).split(':'); // 'listening:handsfree' is a tab of that page
        if (tab.length && src.win[st.window].pages.has(page)) bad(`${w}: page ${page} has no tab ${tab.join(':')}`);
      }
    }
    if (!Array.isArray(st.items)) bad(`${w}: items must be a list`);
    for (const id of st.items ?? []) {
      const it = itemById.get(id);
      if (!it) bad(`${w}: item ${id} doesn't exist`);
      // An item several steps show (Help's links) points back at one of them.
      else if (it.step !== st.id && !T.steps.find((x) => x.id === it.step && x.menu === st.menu)?.items?.includes(id)) bad(`${w}: item ${id} doesn't point back (its step is ${it.step})`);
    }
  }
  if (begun.join() !== [...menuById.keys()].join()) bad(`the steps' menus are ${begun.join()}, not in the order of menus`);
  for (const it of itemById.values()) {
    if (it.step === null) continue;
    const st = stepById.get(it.step);
    if (!st) bad(`item ${it.id}: step ${it.step} doesn't exist`);
    else if (!st.items?.includes(it.id)) bad(`item ${it.id}: step ${it.step} doesn't list it in items`);
  }
  // Every option of a menu in the tour has one step, and only one.
  for (const [id, ks] of Object.entries(src.options)) {
    const lit = (T.steps ?? []).filter((s) => s.menu === id).map((s) => s.target?.match(/^(?:#[\w-]+ )?\[data-k\^?="([\w-]+)|^#([\w-]+)$/)?.slice(1).find(Boolean));
    for (const k of ks) if (lit.filter((x) => x === k).length !== 1) bad(`menu ${id}: option ${k} has ${lit.filter((x) => x === k).length} steps`);
    for (const k of lit) if (!ks.has(k)) bad(`menu ${id}: ${k} has a step and isn't on the page`);
  }

  for (const [id, ks] of Object.entries(src.buttons)) {
    const lit = (T.steps ?? []).filter((s) => s.menu === id).flatMap((s) => [s.target, ...(s.also ?? [])]).join(' ');
    for (const k of ks) if (!new RegExp(`(?:"|#)${esc(k)}(?:[":]|$|[ ,])`).test(lit)) bad(`menu ${id}: button ${k} has no step`);
  }
  // The big window too: every control is lit by a step, or goes with the option of one.
  const big = (T.steps ?? []).filter((s) => s.window === 'dashboard' && typeof s.target === 'string');
  const litBig = big.flatMap((s) => [...`${[s.target, ...(s.also ?? [])]}`.matchAll(/[#.]([\w-]+)/g)].map((m) => m[1]));
  const withThem = Object.entries(WITH).flatMap(([id, l]) => (big.some((s) => s.id === id) ? l : []));
  for (const k of src.controls) if (!litBig.includes(k) && !withThem.includes(k) && !NO_STEP.includes(k)) bad(`the big window's ${k} has no step`);
  for (const k of withThem) if (!src.controls.has(k)) bad(`the big window has no ${k}`);

  // Options, pages and buttons are called by their exact names on the screen, in both languages; an item about an option
  // of the tour has its name in the title or in where it is.
  const menuNames = globalThis.BALU_APP_MAP.places.filter((p) => p.key.startsWith('menu|')).map((p) => [p.en, p.pt].map((x) => x.split(' > ').at(-1)));
  const names = [...src.names, ...menuNames, ...src.looks.map((x) => [x, x]), ...['tourTitle', 'catalogTitle', 'next'].map((k) => [T.ui?.[k]?.en, T.ui?.[k]?.pt])].filter((n) => n[0] && n[1]);
  const named = (o, w, how) => { if (o?.en && o.pt) for (const p of badNames(o, names, how)) bad(`${w}, ${p}`); };
  for (const it of itemById.values()) {
    const w = `item ${it.id}`, opts = (T.steps ?? []).filter((s) => s.items?.includes(it.id));
    named(it.title, `${w} title`); for (const [how, o] of [['text', it.text], ...(it.variants ?? []).map((v, i) => [`variant ${i}`, v.text])]) named(o, `${w} ${how}`, { verbs: true }); named(it.where, `${w} where`, { path: it.where?.en?.includes(' > ') }); named(it.off?.where, `${w} off.where`, { path: true });
    for (const lang of ['en', 'pt']) if (opts.length && !WHOLE_PAGE.includes(it.id) && !opts.some((s) => [s, ...(s.variants ?? [])].some((v) => v.title?.[lang] && (v.title[lang] === '{name}' || `${it.title?.[lang]} ${it.where?.[lang]} ${it.text?.[lang]}`.includes(option(v.title[lang])))))) bad(`${w}: doesn't name its option in ${lang} (${opts.map((s) => s.title?.[lang]).join(', ')})`);
  }
  for (const st of stepById.values()) {
    const w = `step ${st.id}`;
    if (!FREE_TITLES.includes(st.id)) for (const [how, o] of [['title', st.title], ...(st.variants ?? []).flatMap((v, i) => (v.title ? [[`variant ${i} title`, v.title]] : []))]) if (!titleShown(o, names, src)) bad(`${w}: ${how} "${o?.en}" / "${o?.pt}" is not a name on the screen`);
    for (const [k, o] of [['text', st.text], ['example', st.example], ['open', st.open], ...(st.variants ?? []).flatMap((v, i) => [[`variant ${i}`, v.text], [`variant ${i} example`, v.example]])]) named(o, `${w} ${k}`, { starts: true });
  }

  // ui strings
  for (const k of TOUR_UI) if (!T.ui?.[k]) bad(`missing ui string ${k}`);
  for (const k of Object.keys(T.ui ?? {})) if (!TOUR_UI.includes(k)) bad(`ui ${k} is never read`);
  for (const [k, o] of Object.entries(T.ui ?? {})) { bi(o, `ui ${k}`, { short: true }); named(o, `ui ${k}`); }
  return out;
}

// ---------- run it ----------
const src = sources();
assert.ok(src.options.geral.size >= 17, `General's options are found (${[...src.options.geral]})`);
assert.deepEqual([...src.options.fala].sort(), ['addkey', 'elevenvoice', 'fishmodel', 'geminimodel', 'geminivoice', 'replies', 'studiospeak', 'studiovoice', 'tts', 'voicemode', 'voicestudio_check'], "Speaking's options are found");
assert.deepEqual([...src.options.escuta].sort(), ['autolisten', 'autopause', 'listenevery', 'listensecs', 'mic', 'micpause', 'mutetalk', 'snoozelisten', 'speechlang', 'voice', 'voicedl', 'wakename', 'wakeword'], "Listening's options are found, on both tabs");
assert.deepEqual([...src.options.atalhos].sort(), ['bind-ask', 'bind-list', 'bind-panel', 'bind-summon', 'bind-talk', 'highlight-keys', 'rec-list', 'rec-pause', 'rec-snap', 'rec-summon', 'talk', 'write'], "Shortcuts' options are found, and the commands' where no app may hold a key");
assert.deepEqual([...src.buttons.inicio].sort(), ['ask', 'list', 'new', 'show', 'snap', 'stop', 'teach'], "Home's buttons are found");
assert.deepEqual([...src.buttons.memoria].sort(), ['forget-all', 'intro'], "Memory's too");
assert.deepEqual([...src.buttons.recursos].sort(), ['askconnect', 'brieftodoist', 'distractions', 'focusstop', 'morningbrief'], "and Abilities'");
assert.deepEqual([...src.buttons['segundo-cerebro']].sort(), ['lbl-sb-root', 'sbmode', 'sbpick:agents', 'sbpick:context', 'sbpick:projects', 'sbpick:raw', 'sbpick:research', 'sbsave'], "and Second brain's");
assert.ok(src.controls.size > 45 && ['chat-send', 'hist-del', 'flow-approve', 'file-ask', 'as-greet'].every((k) => src.controls.has(k)), `the big window's controls are found (${[...src.controls]})`);
assert.deepEqual([...src.tabs.listening], ['talking', 'handsfree'], "and its tabs");
for (const k of KINDS) {
  assert.ok(src[k].size > 0, `found some ${k} in the source`);
  for (const id of PENDING[k]) if (!src[k].has(id)) console.log(`note: ${k} ${id} is not in the code yet (PENDING in this test)`);
}
assert.ok(src.tools.has('web_search') && src.tools.has('take_screenshot'), 'the tool scan finds the web and screen tools');
assert.ok(src.tray.has('quit') && src.dash.has('live') && src.pages.has('home'), 'the menu, live column and Home are found');

const problems = check(T, src);
assert.deepEqual(problems, [], `tutorial.js problems:\n${problems.join('\n')}`);

// Undo after forgetting: its item says the minutes it really lasts and the button's own name, and a memory's row on the
// panel's Memory page is forgotten with the bin.
const undo = T.items.find((i) => i.id === 'forget-undo');
assert.ok(undo?.theme === 'memory' && undo.covers.tools.includes('forget_fact'), 'the catalog tells about Undo');
const minutes = +read('tauri/sidecar/forget.mjs').match(/export const UNDO_MINUTES = (\d+);/)[1], card = read('jarvis/review-card.js');
assert.ok(undo.text.en.includes(`Undo shows up for ${minutes} minutes`) && undo.text.pt.includes(`O botão Desfazer aparece por ${minutes} minutos`), 'with the minutes it lasts');
assert.ok(card.includes("$k('Undo')") && globalThis.JARVIS_PT_BR.Undo === 'Desfazer', "and the button's name");
assert.match(read('panel/panel.js'), /iconArmed\('bin', \$t\('Forget'\)/, "a memory's row has the bin, called Forget");

// ---------- self-check: break a copy on purpose and make sure each problem is reported ----------
const broken = (mutate, expect, label) => {
  const t = structuredClone(T);
  const s = { ...src, options: structuredClone(src.options), buttons: structuredClone(src.buttons), ...Object.fromEntries(KINDS.map((k) => [k, new Set(src[k])])) };
  mutate(t, s);
  const got = check(t, s);
  assert.ok(got.some((p) => expect.test(p)), `self-check "${label}" not caught; got:\n${got.join('\n')}`);
};
broken((t, s) => { s.controls = new Set([...s.controls, 'brandnew']); }, /^the big window's brandnew has no step$/, 'a new button of the big window without a step');
broken((t) => { t.steps.splice(t.steps.findIndex((s) => s.id === 'grande-saudacao'), 1); }, /^the big window's as-greet has no step$/, 'an option of the big window without its step');
broken((t) => { t.steps.splice(t.steps.findIndex((s) => s.id === 'grande-equipe'), 1); }, /^the big window's bridge-save has no step$/, 'and one with several controls');
broken((t) => { t.steps.find((s) => s.id === 'grande-app-lista').target = '#app-list .nothing-here'; }, /target #app-list \.nothing-here not found in the dashboard/, 'a line of a list that is gone');
broken((t) => { t.steps.find((s) => s.id === 'grande-estado').variants[0].title.pt = 'Explicando'; }, /^step grande-estado: variant 0 title .* is not a name/, 'a status called another way');
const item = (t, id) => t.items.find((i) => i.id === id);
const stepOf = (t, id) => t.steps.find((s) => s.id === id);
const geral = (t) => t.menus.find((m) => m.id === 'geral'), at = (t, id) => t.steps.findIndex((s) => s.id === id);
broken((t) => { delete t.items.find((i) => i.id === 'wake-word').variants[0].text.pt; }, /^missing pt: item wake-word variant 0$/, "an item's text for one computer without its Portuguese");
broken((t) => { t.items.find((i) => i.id === 'wake-word').variants[0].when = ['tuesday']; }, /^item wake-word variant 0: unknown condition tuesday$/, 'and with an unknown condition');
broken((t) => { delete t.items[0].title.pt; }, /^missing pt: item tray-icon title$/, 'a missing pt string');
broken((t) => { t.ui.next.en = ''; }, /^missing en: ui next$/, 'an empty ui string');
broken((t) => { delete t.ui.closeTour; }, /^missing ui string closeTour$/, 'a ui key the tour reads is gone');
broken((t) => { t.themes[0].title.pt = ' '; }, /^missing pt: theme talk title$/, 'an empty theme title');
broken((t) => { delete geral(t).title.en; }, /^missing en: menu geral title$/, 'a missing menu title');
broken((t) => { geral(t).page = 'gone'; }, /^menu geral: page gone not found in the panel$/, 'a menu whose page is gone');
broken((t) => { t.menus.push({ ...geral(t), id: 'empty' }); }, /^menu empty has no steps$/, 'a menu without steps');
broken((t, s) => { s.options.geral.add('brandnew'); }, /^menu geral: option brandnew has 0 steps$/, 'a new option without a step');
broken((t, s) => { s.options.geral.delete('sound'); }, /^menu geral: sound has a step and isn't on the page$/, 'a step for an option that is gone');
broken((t, s) => { s.options.fala.add('brandnew'); }, /^menu fala: option brandnew has 0 steps$/, 'a new option of Speaking without a step');
broken((t) => { t.menus.reverse(); }, /^the steps' menus are topo,inicio,memoria,recursos,modelo,aparencia,fala,escuta,atalhos,geral,segundo-cerebro,novidades,g-inicio,g-conversa,g-historico,g-fluxos,g-arquivos,g-conexoes,g-assistente,live,g-fim, not in the order of menus$/, 'menus in another order');
broken((t) => { stepOf(t, 'fala-fish-modelo').target = '[data-k^="nomodel:"]'; }, /target \[data-k\^="nomodel:"\] not found/, 'a group named by the app that is gone');
broken((t) => { stepOf(t, 'fala-chave').target = '#pane-gone [data-k^="addkey:"]'; }, /target #pane-gone \[data-k\^="addkey:"\] not found/, 'a page around a target that is gone');
broken((t) => { stepOf(t, 'fala-chave').variants[0].title.pt = 'Chave do Gemini'; }, /^step fala-chave: variant 0 title "Gemini key" \/ "Chave do Gemini" is not a name/, 'a wording with another title');
broken((t) => { delete stepOf(t, 'fala-chave').variants[0].title.pt; }, /^missing pt: step fala-chave variant 0 title$/, "a wording's title without its Portuguese");
broken((t) => { stepOf(t, 'fala-gemini-voz').title.pt = 'Voz de {name}'; }, /^step fala-gemini-voz: title .* is not a name/, 'a title with my name written another way');
broken((t) => { stepOf(t, 'fala-studio-quanto').text.pt = stepOf(t, 'fala-studio-quanto').text.pt.replace('Médio:', 'Meio:'); }, /^step fala-studio-quanto text, pt: "Meio: .*" is not a name/, 'a choice of Speaking called another way');
broken((t, s) => { s.options.escuta.add('brandnew'); }, /^menu escuta: option brandnew has 0 steps$/, 'a new option of Listening without a step');
broken((t, s) => { s.options.escuta.delete('voicedl'); }, /^menu escuta: voicedl has a step and isn't on the page$/, 'a step for an option of Listening that is gone');
broken((t) => { t.steps.splice(at(t, 'escuta-espera'), 1); }, /^menu escuta: option listensecs has 0 steps$/, 'an option of the second tab without its step');
broken((t) => { t.steps.splice(at(t, 'atalhos-destacar'), 1); }, /^menu atalhos: option highlight-keys has 0 steps$/, 'an option with nothing to press without its step');
broken((t) => { t.steps.splice(at(t, 'atalhos-comando-painel'), 1); }, /^menu atalhos: option bind-panel has 0 steps$/, 'a command without its step');
broken((t) => { stepOf(t, 'atalhos-lista').target = '[data-k="rec-gone"]'; }, /^step atalhos-lista: target \[data-k="rec-gone"\] not found/, 'a key of the list that is gone');
broken((t, s) => { s.buttons.inicio.add('brandnew'); }, /^menu inicio: button brandnew has no step$/, 'a new button of Home without a step');
broken((t) => { t.steps.splice(at(t, 'cerebro-pesquisa'), 1); }, /^menu segundo-cerebro: button sbpick:research has no step$/, 'a place of Second brain without its step');
broken((t) => { stepOf(t, 'cerebro-raiz').target = '#lbl-sb-gone'; }, /^step cerebro-raiz: target #lbl-sb-gone not found/, 'a place of Second brain that is gone');
broken((t) => { stepOf(t, 'memoria-compromissos').page = 'memory:gone'; }, /^step memoria-compromissos: page memory has no tab gone$/, 'a tab of Memory that is gone');
broken((t) => { stepOf(t, 'aparencia-visual-3').target = '[data-k="look:nobody"]'; }, /^step aparencia-visual-3: target \[data-k="look:nobody"\] not found/, 'a mascot that is gone');
broken((t) => { stepOf(t, 'aparencia-visual-3').title = { en: 'Look: Órbita and Nobody', pt: 'Visual: Órbita e Nobody' }; }, /^step aparencia-visual-3: title .* is not a name/, 'a mascot called something else');
broken((t) => { stepOf(t, 'inicio-explicar').title.pt = 'Pedir: explicar com desenho'; }, /^step inicio-explicar: title .* is not a name/, 'a title that names no option before the colon');
broken((t) => { stepOf(t, 'escuta-palavra').page = 'listening:gone'; }, /^step escuta-palavra: page listening has no tab gone$/, 'a tab that is gone');
broken((t) => { stepOf(t, 'escuta-palavra').page = 'gone:handsfree'; }, /^step escuta-palavra: page gone:handsfree not found in the panel$/, 'a tab of a page that is gone');
broken((t) => { stepOf(t, 'escuta-palavra').page = 'general:handsfree'; }, /^step escuta-palavra: page general has no tab handsfree$/, 'a tab of a page without tabs');
broken((t) => { stepOf(t, 'escuta-baixar').title.pt = 'Baixar {size}'; }, /^step escuta-baixar: title .* is not a name/, 'a button with the size written another way');
broken((t) => { stepOf(t, 'escuta-baixar').variants[0].title.pt = 'Baixar de novo'; }, /^step escuta-baixar: variant 0 title .* is not a name/, 'the button of a download that failed called another way');
broken((t) => { const v = stepOf(t, 'escuta-controle').variants.find((x) => x.when.join() === 'paused').text; v.pt = v.pt.replace('Pausar a escuta', 'Pausar o microfone'); }, /^step escuta-controle variant 8, en: "Pause listening" is called something else/, 'another option called something else');
broken((t) => { Object.assign(item(t, 'talk-hold'), { where: { en: 'Anywhere', pt: 'Em qualquer lugar' }, text: { en: 'Talk to me.', pt: 'Fale comigo.' } }); }, /^item talk-hold: doesn't name its option in en \(Voice control/, 'an item that does not say which option it is about');
broken((t, s) => { s.tools.add('brand_new_tool'); }, /^tools brand_new_tool has no catalog item/, 'a new tool');
broken((t, s) => { s.pages.add('newpage'); }, /^pages newpage has no catalog item/, 'a new panel page');
broken((t, s) => { s.dash.add('reports'); }, /^dash reports has no catalog item/, 'a new dashboard page');
broken((t, s) => { s.tray.add('export'); }, /^tray export has no catalog item/, 'a new menu item');
broken((t) => { item(t, 'forget-undo').text.pt = 'Desfazer isso no Botão Voltar.'; }, /^item forget-undo text, pt: "Botão/, 'a button called something else');
broken((t, s) => { s.tools.delete('draw'); }, /covers\.tools draw no longer exists/, 'a removed tool');
broken((t, s) => { s.tray.delete('stop'); }, /covers\.tray stop no longer exists/, 'a removed menu item');
broken((t, s) => { s.tray.delete('status'); }, /exception tray status no longer exists/, 'an exception for something removed');
broken((t) => { item(t, 'composio').covers.dash = ['gone']; }, /covers\.dash gone no longer exists/, 'a dashboard page that is gone');
broken((t) => { stepOf(t, 'geral-sons').target = '#no-such-button'; }, /target #no-such-button not found/, 'a step target that is gone');
broken((t) => { stepOf(t, 'geral-permitir').target = '[data-k="nothing-here"]'; }, /target \[data-k="nothing-here"\] not found/, 'a data-k target that is gone');
broken((t) => { stepOf(t, 'geral-idioma').target = '[data-k="nogroup:pt-BR"]'; }, /target \[data-k="nogroup:pt-BR"\] not found/, 'a group of choices that is gone');
broken((t) => { stepOf(t, 'modelo-explorador').target = '[data-k="crew_nobody"]'; }, /target \[data-k="crew_nobody"\] not found/, 'a helper that is gone');
broken((t) => { stepOf(t, 'modelo-hibrido').target = '[data-k="mixer"]'; }, /target \[data-k="mixer"\] not found/, 'a switch of Advanced that is gone');
broken((t) => { stepOf(t, 'modelo-hibrido').page = 'model:gone'; }, /page model:gone not found/, 'a tab that is gone');
broken((t) => { stepOf(t, 'modelo-contas-locais').page = 'model:accounts:nowhere'; }, /page model:accounts:nowhere not found/, 'a row that is gone');
broken((t) => { stepOf(t, 'modelo-padrao').target = '[data-k="model"], #model-panel .nothinghere'; }, /target \[data-k="model"\], #model-panel \.nothinghere not found/, 'a second place to light that is gone');
broken((t) => { stepOf(t, 'geral-sons').also = ['#nav-reports']; }, /target #nav-reports not found/, 'an extra lit element that is gone');
broken((t) => { item(t, 'flows').text.en = 'Plans are made through the API.'; }, /^forbidden word in en: item flows text: API$/, 'a forbidden word');
broken((t) => { item(t, 'flows').text.pt = 'Use o prompt certo.'; }, /^forbidden word in pt/, 'a forbidden word in pt');
broken((t) => { stepOf(t, 'geral-pular-pedidos').text.en = 'The next prompts.'; }, /^forbidden word in en: step geral-pular-pedidos text: prompts$/, 'a forbidden word that is not the name on the screen');
broken((t) => { stepOf(t, 'geral-sons').text.pt = 'Pronto — acabou.'; }, /^em dash in pt: step geral-sons text$/, 'an em dash');
broken((t) => { item(t, 'history').text.en = 'One. Two. Three. Four. Five.'; }, /^more than 4 sentences in en: item history text$/, 'five sentences in History');
broken((t) => { item(t, 'quit').text.en = 'One. Two. Three.'; }, /^more than 2 sentences in en: item quit text$/, 'three sentences');
broken((t) => { delete stepOf(t, 'geral-permitir').variants[0].text.pt; }, /^missing pt: step geral-permitir variant 0$/, 'a variant without its Portuguese');
broken((t) => { stepOf(t, 'geral-permitir').variants[0].when = ['tuesday']; }, /^step geral-permitir variant 0: unknown condition tuesday$/, 'a variant with an unknown condition');
broken((t) => { stepOf(t, 'geral-sons').open = { en: 'Hi.', pt: 'Oi.' }; }, /^step geral-sons: only the first step of a menu has open$/, 'an opening line in the middle');
broken((t) => { item(t, 'mascot').text.en = 'I am Jarvis.'; }, /"Jarvis" in en/, 'the old name');
broken((t) => { item(t, 'composio').tryIt = true; }, /item composio: tryIt is only allowed/, 'Try it on a risky item');
broken((t) => { item(t, 'reminders').step = 'nowhere'; }, /item reminders: step nowhere doesn't exist/, 'an item pointing at a missing step');
broken((t) => { stepOf(t, 'geral-permitir').items = ['files-commands']; }, /item act-in-apps: step geral-permitir doesn't list it/, 'a step that drops its item');
broken((t) => { stepOf(t, 'geral-permitir').items.push('quit'); }, /step geral-permitir: item quit doesn't point back/, 'a step listing a foreign item');
broken((t) => { t.steps[3].n = 4; }, /a step has a name, not a number/, 'a numbered step');
broken((t) => { t.steps[at(t, 'geral-modo-jogo')].id = 'geral-onde-apareco'; }, /^duplicate or empty step id geral-onde-apareco$/, 'two steps with one name');
broken((t) => { t.menus.push({ ...geral(t), id: 'other' }); stepOf(t, 'geral-modo-jogo').menu = 'other'; }, /the steps of menu geral aren't together/, "a menu's steps apart");
broken((t) => { t.steps.splice(at(t, 'geral-ajuda-copiar-erro'), 1); }, /^menu geral: option copy-problem has 0 steps$/, 'a missing step');
broken((t) => { item(t, 'hybrid').rev = t.REV + 1; }, /item hybrid: rev 5 > REV 4/, 'rev above REV');
broken((t) => { t.items = t.items.filter((i) => i.id !== 'mic-silent'); }, /^pending item mic-silent is missing$/, 'a missing pending item');
broken((t) => { item(t, 'reminders').text.en = 'Press {key:nope}.'; }, /unknown key placeholder \{key:nope\}/, 'an unknown key');
broken((t) => { item(t, 'focus').when = ['tuesday']; }, /item focus: unknown condition tuesday/, 'an unknown condition');
broken((t) => { item(t, 'hybrid').off.flag = 'noSuchSwitch'; }, /item hybrid: off\.flag noSuchSwitch/, 'an unknown switch');
broken((t) => { const i = item(t, 'skip-allow'); i.title.en = 'Skip permission asks'; i.where.en = 'General'; }, /^item skip-allow: doesn't name its option in en \(Skip Allow prompts\)$/, 'an option called something else');
broken((t) => { item(t, 'mascot').text.en = 'Size can be Standard, Small or Cursor.'; }, /^item mascot text, en: "Standard, Small or Cursor\." is not a name/, 'a choice that is not on the screen');
broken((t) => { item(t, 'pause-listening').text.pt = 'Clique em Pausar para eu parar de ouvir.'; }, /^item pause-listening text, en: "Pause listening" is called something else/, 'another button in Portuguese');
broken((t) => { item(t, 'game-mode').where.pt = 'Ajustes > Modo jogo'; }, /^item game-mode where, pt: "Ajustes" is called something else/, 'the wrong page');
broken((t) => { stepOf(t, 'geral-sons').title.pt = 'Sons'; }, /^step geral-sons: title "Sound effects" \/ "Sons" is not a name/, 'a step with another title');
// A name told inside a text, in the middle of a sentence or at its start, in any wording of a step.
broken((t) => { const v = stepOf(t, 'geral-sincronizar').variants[0].text; v.pt = v.pt.replace('Sincronizar mesmo assim', 'Sincronizar assim mesmo'); }, /^step geral-sincronizar variant 0, pt: "Sincronizar assim mesmo diz.*" is not a name/, 'a button called another way in Portuguese only');
broken((t) => { const v = stepOf(t, 'geral-sincronizar').variants[0].text; v.en = v.en.replace('Sync anyway', 'Sync regardless'); }, /^step geral-sincronizar variant 0, pt: "Sincronizar mesmo assim" is called something else/, 'a button called another way in English only');
broken((t) => { const v = stepOf(t, 'geral-sincronizar').variants[0].text; v.en = v.en.replace('Sync anyway', 'Sync regardless'); v.pt = v.pt.replace('Sincronizar mesmo assim', 'Sincronizar assim mesmo'); }, /variant 0, pt: "Sincronizar assim mesmo/, 'a button made up in both');
for (const lang of ['en', 'pt']) broken((t) => { const x = stepOf(t, 'geral-idioma').text; x[lang] = x[lang].replace('Português (Brasil)', 'Português'); }, new RegExp(`^step geral-idioma text, ${lang}: "Português o.*" is not a name`), `half a name in ${lang}`);
broken((t) => { stepOf(t, 'geral-idioma').example.en = 'Example: in Português, this tour switches too.'; }, /^step geral-idioma example, en: "Português, .*" is not a name/, 'half a name in an example');
broken((t) => { const v = stepOf(t, 'geral-onde-apareco').variants[0].text; v.pt = v.pt.replace('Cápsula:', 'Bolha:'); v.en = v.en.replace('Capsule:', 'Bubble:'); }, /variant 0, pt: "Bolha: .*" is not a name/, 'a choice made up in both');
broken((t) => { const x = stepOf(t, 'geral-sons'); x.example = { en: 'Click Mute all.', pt: 'Clique em Silenciar tudo.' }; }, /^step geral-sons example, en: "Mute all\." is not a name/, 'a button that is nowhere');
broken((t) => { t.ui.tryNoClaude.pt = 'Conecte o Claude em Modelos de IA.'; }, /^ui tryNoClaude, pt: "Modelos de IA\." is not a name/, 'a page called another way in the words of the card');
broken((t) => { item(t, 'quit').platforms = ['amiga']; }, /item quit: platforms must be/, 'an unknown platform');

console.log(`tutorial coverage tests: passed (${T.items.length} items, ${T.steps.length} steps in ${T.menus.length} menu${T.menus.length > 1 ? 's' : ''}; ${src.pages.size} panel pages, ${src.dash.size} dashboard areas, ${src.tray.size} menu items, ${src.tools.size} tools)`);
