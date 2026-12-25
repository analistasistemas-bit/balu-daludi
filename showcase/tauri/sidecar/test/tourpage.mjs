// The panel's page (its preview) in a real Chrome with the guided tour over it, for the tests that measure the tour's card:
// tutorial-layout.test.mjs (Speaking), …-general, …-big (the big window, and one more for each of its menus: tourbig.mjs) and
// one or more tests for each other menu of the panel: with a step for each option of its page (tourmenu.mjs), or on the places
// its steps name (tourhome.mjs). A menu more: its states in one or the other, and its own test; here, its tabs.
// What is checked on every step is written at the top of the first one.
// Without Google Chrome or playwright-core the test that loads this prints SKIP and passes, or fails with BALU_REQUIRE_CHROME=1.
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const showcase = path.resolve(here, '../../..');
const NAME = path.basename(process.argv[1] ?? '').replace('.test.mjs', '');
const skip = (why) => {
  if (process.env.BALU_REQUIRE_CHROME === '1') { console.error(`FAIL ${NAME}: ${why}, and BALU_REQUIRE_CHROME=1 needs this test to run`); process.exit(1); }
  console.log(`SKIP ${NAME}: ${why}`); process.exit(0);
};

const chrome = [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => p && existsSync(p));
if (!chrome) skip('no Google Chrome or Chromium found (set CHROME_PATH to use one)');
let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright-core')); } catch { skip('playwright-core is not installed'); }

// The window sizes, read from the app's Rust: the panel (PANEL_W x PANEL_H; LOW: a screen too low for it
// makes it shorter) and the big window (default and smallest).
const rs = (file, name) => Number(readFileSync(path.join(showcase, 'tauri/src-tauri/src', file), 'utf8').match(new RegExp(`const ${name}: f64 = ([\\d.]+);`))[1]);
const PANEL = { width: rs('main.rs', 'PANEL_W'), height: rs('main.rs', 'PANEL_H') };
const LOW = { ...PANEL, height: 440 }, WIDE = { width: rs('dashboard.rs', 'MIN_W'), height: rs('dashboard.rs', 'MIN_H') };
const BIG = [{ width: rs('dashboard.rs', 'DEFAULT_W'), height: rs('dashboard.rs', 'DEFAULT_H') }, { width: rs('dashboard.rs', 'MIN_W'), height: rs('dashboard.rs', 'MIN_H') }];
const T = (() => { const g = {}; new Function('globalThis', readFileSync(path.join(showcase, 'i18n/tutorial.js'), 'utf8'))(g); return g.BALU_TUTORIAL; })();

// Words the sidecar writes, which reach the page in its language already: both here, and the page's one goes in it (push).
const PT = JSON.parse(readFileSync(path.join(showcase, 'i18n/pt-BR.js'), 'utf8').replace(/^[^{]*/, '').replace(/[^}]*$/, ''));
const both = (text, ...a) => { assert.ok(PT[text], `no Portuguese for "${text}"`); return { en: fill(text, ...a.map((x) => x.en ?? x)), pt: fill(PT[text], ...a.map((x) => x.pt ?? x)) }; };
const inLang = (x, lang) => (Array.isArray(x) ? x.map((y) => inLang(y, lang)) : !x || typeof x !== 'object' ? x : typeof x.en === 'string' && typeof x.pt === 'string' ? x[lang] : Object.fromEntries(Object.entries(x).map(([k, y]) => [k, inLang(y, lang)])));

// ---------- in the page ----------
// The options of the open page as drawn now, in order: one per row, per group of choices, per list, per link, each a list
// of the elements that make it, the name first. With the boxes of its words and its controls. `look` reads them with the
// card and everything lit.
function inPage() {
  const PRESS = 'button, a[href], select, input, textarea';
  const plain = (n) => { const { left, top, right, bottom } = n.getBoundingClientRect(); return { left, top, right, bottom }; };
  const shown = (n) => n.getClientRects().length > 0;
  const words = (n) => {
    const out = [], w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode(); t; t = w.nextNode()) {
      if (!t.data.trim() || t.parentElement.closest('.sr-only')) continue;
      const r = document.createRange(); r.selectNodeContents(t);
      for (const { left, top, right, bottom } of r.getClientRects()) if (right - left > 2 && bottom - top > 2) out.push({ left, top, right, bottom, text: t.data.trim().slice(0, 30) });
    }
    return out;
  };
  const firstText = (n) => { const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); for (let t = w.nextNode(); t; t = w.nextNode()) if (t.data.trim()) return t.data.trim(); return ''; };
  const open = () => [...document.querySelectorAll('.pane')].find(shown);
  // What the card's live region said, each time; the region is the one of the first card.
  window.__said = [];
  let live = null;
  const listen = () => {
    if (live) return;
    live = document.querySelector('.bt-card [aria-live="polite"]');
    if (live) new MutationObserver(() => { if (live.textContent) window.__said.push(live.textContent); }).observe(live, { childList: true, characterData: true, subtree: true });
  };
  const PRESSES = (n) => [...n.querySelectorAll(PRESS)].filter((b) => shown(b) && b.getAttribute('role') !== 'tab'); // a tab is no option
  // A group or a revealed part with one choice in it is the option; in a group of several, the choice and its name over it.
  const choices = (n) => new Set(PRESSES(n).map((b) => b.closest('[role="radiogroup"], .setting') ?? b)).size;
  const options = () => {
    const at = new Map();
    for (const b of PRESSES(open())) {
      const how = b.closest('[data-anim="eleven-steps"]'); // how to get ElevenLabs's key, right under its row: one option
      if (how) { at.get(how.previousElementSibling).push(how); continue; }
      const row = b.closest('.setting') ?? b.closest('.effort'), choice = b.closest('[role="radiogroup"]') ?? b.closest('.px.field.select');
      const part = !row && choice && [choice.closest('.reveal'), choice.closest('.group')].find((x) => x && choices(x) === 1 && ![...x.querySelectorAll('.setting')].some((s) => shown(s) && !s.contains(b))), over = choice?.previousElementSibling;
      const o = row ? [row] : part ? [part] : choice ? [over, choice].filter((x) => x && !x.matches('.setting')) : [b];
      at.set(o[0], o);
    }
    // And a group that only says something, with nothing to press (Highlight, or ElevenLabs's voices when there are none): one option, in its place.
    for (const g of open().querySelectorAll('.group:has(.setting), [data-anim="eleven-voice"]')) if (shown(g) && !PRESSES(g).length) at.set(g, [g]);
    return [...at.values()].sort((a, b) => (a[0].compareDocumentPosition(b[0]) & 4 ? -1 : 1));
  };
  const controls = (o) => o.flatMap((n) => (n.matches(PRESS) ? [n] : PRESSES(n)));
  const wordsOf = (o) => o.flatMap(words);
  window.__names = () => options().map((o) => firstText(o[0]));
  // i: which option of the open page (of its open tab) the step should be on; sels: or the places it lights, by their selectors
  // (a control, or its name: its whole option; each: just them, as a few pictures of a list).
  const lit = (i, sels, each) => { const at = sels?.map((x) => document.querySelector(x)); return at ? at.every((n) => n && shown(n)) ? at.flatMap((n) => (!each && n.closest('.acct') && !n.closest('.setting') && [n.closest('.acct')]) || (!each && n.matches(PRESS) && options().find((o) => o.some((x) => x.contains(n)))) || [(!each && n.closest('.setting')) || n]) : undefined : options()[i]; };
  window.__shown = (sel) => { const n = document.querySelector(sel); return !!n && shown(n); };
  window.__look = (i, sels = null, each = false) => {
    const card = document.querySelector('.bt-root:not([hidden]) .bt-card'), all = options(), o = lit(i, sels, each);
    const pane = open(), view = plain(pane.closest('.body')), rings = [...document.querySelectorAll('.bt-hole:not([hidden])')];
    const scroller = pane;
    const nav = [...document.querySelectorAll('.navi')].filter(shown), tabs = [...pane.querySelectorAll('[role="tab"]')].filter(shown);
    // A page scrolled out of the sidebar's list (a low window) has a box, but isn't drawn.
    const inList = (n) => { const l = plain(n.closest('.nav')), t = words(n)[0]; return t && t.top >= l.top && t.bottom <= l.bottom; };
    listen();
    const b = (k) => { const n = card.querySelector(`[data-tour="${k}"]`); return n && { ...plain(n), text: n.textContent, off: n.disabled }; };
    return {
      card: plain(card), view, win: { width: innerWidth, height: innerHeight },
      cut: [card, ...card.querySelectorAll('p, button, b, span')].filter((n) => n.scrollHeight > n.clientHeight + 1 && n.clientHeight || n.scrollWidth > n.clientWidth + 1 && n.clientWidth).map((n) => n.className || n.tagName),
      menu: card.querySelector('.bt-count b')?.textContent, count: card.querySelector('.bt-count span')?.textContent, title: card.querySelector('.bt-title').textContent, words: card.innerText,
      buttons: { skip: b('skippart'), back: b('back'), next: b('next') }, tryIt: b('try'), focus: document.activeElement?.dataset?.tour ?? null,
      note: ((n) => n && { ...plain(n), text: n.textContent, on: n.checkVisibility({ visibilityProperty: true, opacityProperty: true }) })(card.querySelector('.bt-note')),
      under: ((n) => n && n.checkVisibility({ opacityProperty: true }))(card.querySelector('.bt-line > :not(.bt-note)')), intro: card.querySelector('.bt-intro')?.textContent ?? null,
      live: live?.isConnected && live === document.querySelector('.bt-card [aria-live]') ? live.textContent : 'no live region', others: words(pane).filter((q) => q.top >= view.top - 1 && !wordsOf(o ?? [card]).some((x) => x.left === q.left && x.top === q.top)),
      name: o && firstText(o[0]), names: o && [firstText(o[0]), ...o.flatMap((n) => [...(n.matches('[aria-label]') ? [n] : []), ...n.querySelectorAll('[aria-label]')]).map((n) => n.getAttribute('aria-label')), ...[...pane.querySelectorAll('[role="tab"][aria-selected="true"]')].map((n) => n.textContent.trim())], text: o ? wordsOf(o) : [], controls: o ? controls(o).map(plain) : [], box: o && o.map(plain), off: !!o && !!controls(o)[0]?.disabled, inPane: !o || o.every((n) => pane.contains(n)), wraps: !!o && (controls(o).every((n) => n.matches('.chord')) || o.some((n) => n.matches('[data-anim="eleven-steps"]'))), // a list of keys goes on to the next line, and so do the steps to a key
      dark: [...all.filter((x) => x !== o && !(sels && o?.some((n) => n.contains(x[0]) || x[0].contains(n)))).map((x) => x[0]), ...nav.filter((x) => x.getAttribute('aria-current') !== 'page' && inList(x)), ...tabs.filter((x) => x.getAttribute('aria-selected') !== 'true'), ...document.querySelectorAll('#title')].filter(shown).flatMap((n) => words(n).slice(0, 1)),
      rings: rings.filter((r) => !r.classList.contains('thin')).map(plain), thin: rings.filter((r) => r.classList.contains('thin')).map(plain),
      nav: nav.filter((x) => x.getAttribute('aria-current') === 'page').map((n) => ({ ...plain(n), page: n.dataset.page, text: n.textContent.trim() })),
      tab: tabs.filter((x) => x.getAttribute('aria-selected') === 'true').map((n) => ({ ...plain(n), id: n.id, text: n.textContent.trim() }))[0] ?? null,
      scroll: scroller && { top: scroller.scrollTop, room: scroller.classList.contains('bt-room') || !!scroller.style.getPropertyValue('--bt-room') },
    };
  };
  window.__focusOn = (i, sels = null, each = false) => controls(lit(i, sels, each))[0].focus();
  window.__cursorAt = ({ x, y }) => getComputedStyle(document.elementFromPoint(x, y) ?? document.body).cursor;
}

const browser = await chromium.launch({ executablePath: chrome, headless: true, timeout: 120000, args: ['--allow-file-access-from-files'] });
// How bright each box is painted, against the same box without the tour over it: 1 is untouched, under a half is dark. The
// moving pictures (the mascots) are out of both, as they change from one to the other.
const eye = await browser.newPage();
async function brightness(page, boxes) {
  page.cdp ??= await page.context().newCDPSession(page);
  const take = async () => (await page.cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true })).data;
  const cover = (v, still) => page.evaluate(([x, s]) => { document.querySelector('.bt-root').style.opacity = x; for (const c of document.querySelectorAll('canvas')) c.style.opacity = s; }, [v, still]);
  await cover('', '0'); const on = await take(); await cover('0', '0'); const off = await take(); await cover('', '');
  return eye.evaluate(async ([a, b, list]) => {
    const px = async (d) => { const i = new Image(); i.src = `data:image/png;base64,${d}`; await i.decode(); const c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0); return g; };
    const [A, B] = [await px(a), await px(b)];
    const sum = (g, q) => { const x = Math.ceil(q.left), y = Math.ceil(q.top), d = g.getImageData(x, y, Math.max(1, Math.floor(q.right) - x), Math.max(1, Math.floor(q.bottom) - y)).data; let t = 0; for (let i = 0; i < d.length; i += 4) t += d[i] + d[i + 1] + d[i + 2]; return t; };
    return list.map((q) => sum(A, q) / Math.max(1, sum(B, q)));
  }, [on, off, boxes]);
}
// What a page sends, as its preview writes it to the console, goes in page.sent; but not the panel's word that the Speaking
// page opened, which changes nothing (speaking_open in sidekick.mjs, tested in fish-credit.test.mjs).
const OPENED = JSON.stringify({ type: 'menu', id: 'speaking_open' });
function listenTo(page) {
  page.on('console', (m) => { const x = /^\[preview\] would send (\{.*)$/.exec(m.text()); if (x && x[1] !== OPENED) page.sent.push(JSON.parse(x[1])); });
  page.on('pageerror', (e) => bad.push(`error in the page: ${e.message}`));
}
const bad = [];
// The last thing the tour said it did: Second brain, drawn with a folder, looks at it by itself, and that changes nothing.
const told = (sent) => sent.filter((m) => m.type !== 'secondbrain' || m.op !== 'check').at(-1);
// BALU_TOUR_SHOTS=dir: one picture of each step per language and state, with the step: General with all 17 (pt-all-05-….png), Speaking by voice (pt-gemini-05-….png), the others by state (pt-mac-05-escuta-silenciar.png).
const shots = process.env.BALU_TOUR_SHOTS;
let shot = 0;
if (shots) { process.umask(0o002); mkdirSync(shots, { recursive: true, mode: 0o2775 }); chmodSync(shots, 0o2775); }

const within = (a, b, by = 0.5) => a.left >= b.left - by && a.top >= b.top - by && a.right <= b.right + by && a.bottom <= b.bottom + by;
const meets = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const near = (a, b, by = 1) => Math.abs(a - b) <= by;
const say = (q) => `${Math.round(q.left)},${Math.round(q.top)} to ${Math.round(q.right)},${Math.round(q.bottom)}`;
const grown = (q, by) => ({ left: q.left - by, top: q.top - by, right: q.right + by, bottom: q.bottom + by });
const mid = (q) => ({ x: (q.left + q.right) / 2, y: (q.top + q.bottom) / 2 });

// The card: whole, at the bottom of its column (side: the space on each side; most: its widest; up: at its top, over what is
// always at the bottom, the big window's message field and its buttons), nothing in it cut.
function docked(c, { side, most, up = false }) {
  const out = [], width = Math.min(c.view.right - c.view.left - side * 2, most);
  if (!within(c.card, { left: 0, top: 0, right: c.win.width, bottom: c.win.height })) out.push(`card outside the window (${say(c.card)})`);
  if (!near(c.card.left, c.view.left + side) || !near(c.card.right - c.card.left, width) || !(up ? near(c.card.top, Math.max(0, c.view.top) + 8) : near(c.card.bottom, c.win.height - 8))) out.push(`card not at the ${up ? 'top' : 'bottom'} of the column (${say(c.card)}, column ${say(c.view)})`);
  if (c.card.top < c.view.top) out.push('card over the top of the window');
  if (c.cut.length) out.push(`cut in the card: ${c.cut.join(', ')}`);
  if (/\b(null|undefined)\b|nullnull|\{(key:|\d)/.test(c.words)) out.push(`a word missing in the card: ${c.words}`);
  return out;
}
const PANEL_COLUMN = { side: 8, most: Infinity };

// A menu of the tour, with the one before it and the one after.
const menuOf = (id) => { const i = T.menus.findIndex((m) => m.id === id); return { ...T.menus[i], before: T.menus[i - 1] ?? null, after: T.menus[i + 1] ?? null }; };

// The pictures read and the options pressed already. The same step with every box in the same place is the same picture:
// its pixels are read once, and its controls pressed once (its name, each time).
const known = new Set();
const fresh = (k) => !known.has(k) && !!known.add(k);
// The tabs of a page that has them, as the step's page names them (listening:handsfree) and as they are on the screen.
const TABS = { talking: { en: 'Talking', pt: 'Falar' }, handsfree: { en: 'Hands-free', pt: 'Mãos livres' }, skills: { en: 'Skills', pt: 'Habilidades' }, routines: { en: 'Routines', pt: 'Rotinas' },
  connections: { en: 'Connections', pt: 'Conexões' }, facts: { en: 'What I remember', pt: 'O que lembro' }, commits: { en: 'Commitments', pt: 'Compromissos' }, look: { en: 'Look', pt: 'Visual' }, size: { en: 'Size', pt: 'Tamanho' },
  default: { en: 'Main AI', pt: 'IA principal' }, accounts: { en: 'Accounts', pt: 'Contas' }, advanced: { en: 'Advanced', pt: 'Avançado' } };
// Null too on a page inside one of them (model:crew), which has no tabs of its own.
const tabOf = (step) => { const id = step?.page?.split(':')[1]; return id in TABS ? id : null; };
// The menu as the card names it on that step: with the tab, when its page has them.
const named = (menu, step, lang) => [menu.title[lang], TABS[tabOf(step)]?.[lang]].filter(Boolean).join(' › ');
// A place that can be longer than the room over the card is lit from its first line down to the card: what is checked is
// what the ring holds, and that it is enough to know it by.
const LONG = new Set(['inicio-recentes', 'memoria-lembro', 'memoria-compromissos', 'recursos-habilidades', 'recursos-conexoes', 'recursos-agendadas', 'novidades-lista', 'modelo-contas']);
// On a screen too low for the panel, the five pairs of Talk take three lines in Portuguese and the last one stays under the card:
// that pair only, there only. The name, the description and the other pairs are lit as everywhere.
const under = (step, c) => {
  if (step !== 'atalhos-falar' || c.win.height >= PANEL.height || c.controls.length < 5) return;
  const inRing = (q) => c.rings[0] && within(q, c.rings[0], 1), last = c.controls.at(-1);
  if (!inRing(last)) { c.controls.pop(); c.text = c.text.filter((q) => inRing(q) || !within(q, last, 1)); }
};
// Everything wrong with step i of the menu, on option `at` of the open page. held: where the buttons were, by name. sels: the
// places it lights, on a page with more options than steps. titled: its title is the name of what is lit, letter by letter (those that
// name a few things at once, or what a sign says, are checked against the app's words in tutorial-coverage.test.mjs).
async function wrong(page, lang, menu, i, total, held, sent, step, { keys, quick, at = i, intro = !i && !menu.before, sels = null, titled = true, silent = false }) {
  const each = !!step?.each, look = () => page.evaluate(([x, q, e]) => window.__look(x, q, e), [at, sels, each]);
  const c = await look(), out = docked(c, PANEL_COLUMN), top = sels && step.page == null; // at the top or in the sidebar, by every page
  const spots = sels?.length ?? 1, inOne = (q) => c.rings.some((r) => within(q, r, 1));
  if (c.name == null) return [...out, 'no option there'];
  under(step.id, c);
  if (sels && LONG.has(step.id)) {
    const inRing = (q) => c.rings[0] && within(q, c.rings[0], 1);
    if (c.text[0] && !inRing(c.text[0])) out.push(`its first line, "${c.text[0].text}", is out of the ring`);
    c.text = c.text.filter(inRing); c.controls = c.controls.filter(inRing);
    if (!c.text.length) return [...out, 'nothing of it to see'];
  }
  if (titled && (sels ? !c.names.some((x) => x === c.title || ((top || step.id === 'inicio-conectar') && x.startsWith(`${c.title} `))) : c.title !== c.name)) out.push(`the title is "${c.title}", the option on the screen is "${c.name}"`);
  // In view, ringed, clear of the card.
  const read = [...c.text, ...c.controls.map((q) => ({ ...q, text: 'its control' }))], places = read.length ? read : c.box.map((q) => ({ ...q, text: 'its picture', picture: true }));
  for (const q of places) {
    if (!within(q, top || !c.inPane ? { left: 0, top: 0, right: c.win.width, bottom: c.win.height } : { ...c.view, bottom: c.win.height })) out.push(`"${q.text}" isn't in view (${say(q)})`);
    if (c.rings.length !== spots || !inOne(q)) out.push(`"${q.text}" is out of the ring`);
    if (meets(q, c.card)) out.push(`the card is over "${q.text}"`);
  }
  if (c.rings.some((r) => meets(r, c.card))) out.push('the card is over the ring');
  // The ring is 2.5 px wide, outside its box: with a little air around it, no other option's words.
  for (const q of c.others) if (c.rings.some((r) => meets(grown(r, 4), q))) out.push(`the ring touches "${q.text}"`);
  if (!c.wraps && !(sels && (spots > 1 || LONG.has(step.id))) && c.controls.some((q) => !near(mid(q).y, mid(c.controls[0]).y))) out.push('its controls are on more than one line');
  if (c.intro !== (intro ? T.ui.onlyShowing[lang] : null)) out.push(`the card says "${c.intro}" about changing nothing`);
  if (c.note?.on || c.live) out.push('says the option was pressed, and it was not');
  // Lit and dark, from the pixels. A dark word under the card or scrolled away can't be seen.
  const dark = c.dark.filter((q) => !meets(q, c.card) && !c.rings.some((r) => meets(grown(r, 4), q)) && within(q, { left: 0, top: q.left > c.view.left ? c.view.top : 0, right: c.win.width, bottom: c.win.height }));
  if (dark.length < 5) out.push(`only ${dark.length} dark places to compare with`);
  const once = fresh(JSON.stringify([lang, menu.id, step?.id, c.win, c.words, c.card, c.rings, c.thin, places, dark])), b = once ? await brightness(page, [...places, ...dark]) : [];
  places.forEach((q, k) => { if (!q.picture && b[k] < 0.95) out.push(`"${q.text}" is dark (${b[k].toFixed(2)})`); });
  dark.forEach((q, k) => { const v = b[places.length + k]; if (v > 0.6) out.push(`"${q.text}" is lit and isn't this step's (${v.toFixed(2)})`); });
  // The page and its name in the sidebar.
  const [nav] = c.nav;
  if (!top && nav?.page !== menu.page) out.push(`page ${nav?.page} open, not ${menu.page}`);
  const tab = tabOf(step);
  if (top ? c.menu !== menu.title[lang] : nav?.text !== menu.title[lang] || c.menu !== [nav?.text, tab && c.tab?.text].filter(Boolean).join(' › ') || c.menu !== named(menu, step, lang)) out.push(`the card says "${c.menu}", the sidebar "${nav?.text}", the tab "${c.tab?.text}"`);
  if (top ? c.thin.length : !c.thin.length || !within(nav, c.thin[0])) out.push('no thin ring on the open page in the sidebar');
  // The open tab: the step's own, with a thin ring too while it is in view over the card.
  if (tab && c.tab?.id !== `tab-${tab}`) out.push(`tab ${c.tab?.id} open, not ${tab}`);
  const seen = tab && c.tab && c.tab.top >= c.view.top && c.tab.bottom <= c.card.top;
  if (!top && (c.thin.length !== (seen ? 2 : 1) || (seen && !within(c.tab, c.thin[1])))) out.push(`${c.thin.length} thin rings, the open tab ${seen ? '' : 'not '}in view`);
  if (c.thin.some((r) => meets(r, c.card))) out.push('the card is over a thin ring');
  // The counter and the buttons.
  if (c.count !== fill(T.ui.stepOf[lang], i + 1, total)) out.push(`the counter says "${c.count}", not ${i + 1} of ${total}`);
  if (c.focus !== 'next') out.push(`the focus is on ${c.focus}, not on Next`);
  const end = i === total - 1, last = end && !menu.after, turn = end && !!menu.after, { buttons } = c;
  const words = { skip: last ? null : T.ui.skipPart[lang], back: T.ui.back[lang], next: last ? T.ui.finish[lang] : turn ? fill(T.ui.nextMenu[lang], menu.after.title[lang]) : T.ui.next[lang] };
  for (const [k, q] of Object.entries(buttons)) {
    if ((q?.text ?? null) !== words[k]) out.push(`${k} says ${q?.text}, not ${words[k]}`);
    if (!q) continue;
    const was = held[k] ??= q;
    if (!within(q, was, 1) || !within(was, q, 1)) out.push(`${k} moved: ${say(q)}, it was at ${say(was)}`);
    if (!within(q, c.card)) out.push(`${k} is out of the card`);
    if (Object.entries(buttons).some(([o, x]) => x && o !== k && meets(q, x))) out.push(`${k} is over another button`);
  }
  if (c.tryIt && (!within(c.tryIt, c.card) || Object.values(buttons).some((q) => q && meets(q, c.tryIt)))) out.push('"Try it" is out of the card or over another button');
  if (c.tryIt && !c.tryIt.off && /Ainda não dá para usar|You cannot use it yet/.test(c.words)) out.push('"Try it" is on, and the card says it can\'t be used yet');
  if (buttons.back.off !== (i === 0 && !menu.before)) out.push(`Back is ${buttons.back.off ? 'off' : 'on'}`);
  // Real presses on the lit option: its name and each control, then the keys with the focus on it. Nothing goes out,
  // nothing moves; the card says why, in the room it had, and says it again each time.
  if (step && told(sent)?.stepId !== step.id && told(sent)?.menu !== step.menu) out.push(`told ${JSON.stringify(told(sent))}, not ${step.id}`);
  const before = sent.length, said = () => page.evaluate(() => window.__said.length);
  // silent: no press here: the lit Expand is the one place that takes it.
  const presses = silent ? [] : [places[0], ...(quick || !once ? [] : c.controls)].map((q) => [`a press on "${q.text ?? 'its control'}"`, async () => {
    if (await page.evaluate((x) => window.__cursorAt(x), mid(q)) === 'pointer') out.push('the lit option looks pressable');
    await page.mouse.click(mid(q).x, mid(q).y);
  }]);
  if (keys && !silent && c.controls.length && !c.off) for (const k of ['Enter', 'Space', 'ArrowRight']) presses.push([k, async () => { await page.evaluate(([x, q, e]) => window.__focusOn(x, q, e), [at, sels, each]); await page.keyboard.press(k); }]);
  for (const [what, press] of presses) {
    const n = await said();
    await press();
    try { await page.waitForFunction((x) => window.__said.length > x, n, { timeout: 5000 }); } catch { out.push(`${what}: nothing said to a screen reader`); }
    const a = await look();
    if (a.live !== T.ui.litPress[lang] || !a.note.on || a.note.text !== T.ui.litPress[lang] || a.under) out.push(`${what}: the card doesn't say why nothing changed`);
    if (!within(a.note, a.card) || Object.values(a.buttons).some((q) => q && meets(q, a.note)) || a.cut.length) out.push(`${what}: its words are cut or under a button`);
    if ([[a.card, c.card], [a.rings[0], c.rings[0]], ...['skip', 'back', 'next'].map((k) => [a.buttons[k], buttons[k]])].some(([p, q]) => q && !['left', 'top', 'right', 'bottom'].every((k) => near(p[k], q[k], 0.1)))) out.push(`${what} moved something`);
    if (sent.length > before) { out.push(`${what} sent ${JSON.stringify(sent.slice(before))}`); break; }
    if (a.count !== c.count || a.title !== c.title || a.nav[0]?.page !== nav?.page || (a.focus !== 'next') !== /^\w+$/.test(what)) out.push(`${what} changed something`);
  }
  if (keys) await page.focus('.bt-card [data-tour="next"]');
  return out;
}

// ---------- the states ----------
// What the preview's state says in each, over the one before it: what makes an option show, and other wordings on the way.
const CASES = [
  [14, { notch: 'off', notchReal: false, gameMode: true, learnSkills: true, login: { on: true }, actions: false, skipAllow: false, problem: null, update: { on: false, available: null }, sync: { dir: '', at: null, error: null, paused: false } }],
  [15, { notch: 'spread', notchReal: true, update: { on: true, available: null }, sync: { dir: '/Users/you/iCloud/Balu', at: null, error: null, paused: false } }],
  [16, { actions: true, skipAllow: true, sync: { dir: '/Users/you/iCloud/Balu', at: null, error: null, paused: true } }],
  [17, { notch: 'off', notchReal: false, skipAllow: false, sync: { dir: '', at: null, error: null, paused: false }, problem: { code: 'E30', at: 0 } }],
];
const upTo = (n) => Object.assign({}, ...CASES.filter(([k]) => k <= n).map(([, s]) => s));
// Speaking, by what speaks: the state, and the steps there after the first three (the same in all).
const STUDIO = { ok: true, engine: 'OmniVoice', voices: [{ id: 'a1', name: 'Ben' }], voice: null };
const ELEVEN = { voices: [{ id: 'a', name: 'Clara' }, { id: 'b', name: 'Theo' }], voice: 'a', why: null, note: '' };
const VOICES = {
  fresh: [{ tts: 'fish', replies: 'text', voiceMode: 'classic', fishKey: false, fishFree: false, geminiKey: false, geminiShared: false, elevenlabsKey: false, eleven: null, studio: null }, ['fala-chave']],
  fish: [{ replies: 'voice', fishKey: true }, ['fala-fish-modelo', 'fala-chave']],
  fishfree: [{ replies: 'voice', fishKey: true, fishFree: true, voiceMode: 'live' }, ['fala-fish-modelo', 'fala-chave']],
  gemininokey: [{ tts: 'gemini' }, ['fala-chave']],
  gemini: [{ tts: 'gemini', replies: 'voice', geminiKey: true, voiceMode: 'live' }, ['fala-gemini-voz', 'fala-gemini-modelo', 'fala-chave']],
  shared: [{ tts: 'gemini', replies: 'voice', geminiKey: true, geminiShared: true }, ['fala-gemini-voz', 'fala-gemini-modelo', 'fala-chave']],
  elevennokey: [{ tts: 'elevenlabs' }, ['fala-chave']],
  eleven: [{ tts: 'elevenlabs', replies: 'voice', elevenlabsKey: true, eleven: ELEVEN }, ['fala-eleven-voz', 'fala-chave']],
  elevenempty: [{ tts: 'elevenlabs', replies: 'voice', elevenlabsKey: true, eleven: { voices: [], voice: null, why: 'empty', note: 'No voice in this account.' } }, ['fala-eleven-voz', 'fala-chave']],
  studio: [{ tts: 'voicestudio', replies: 'voice', studio: STUDIO }, ['fala-studio', 'fala-studio-voz', 'fala-studio-quanto']],
  studioempty: [{ tts: 'voicestudio', replies: 'voice', studio: { ...STUDIO, voices: [] } }, ['fala-studio', 'fala-studio-voz', 'fala-studio-quanto']],
  studiooff: [{ tts: 'voicestudio', replies: 'voice', studio: { ok: false, reason: 'offline', message: 'VoiceStudio?' } }, ['fala-studio', 'fala-studio-quanto']],
};
const speaking = (name) => ({ ...VOICES.fresh[0], ...VOICES[name][0] });
const speakingSteps = (name) => ['fala-modo', 'fala-respostas', 'fala-servico', ...VOICES[name][1]];

const fill = (s, ...a) => s.replace(/\{(\d)\}/g, (x, k) => a[k]);
const url = (file, query) => `${pathToFileURL(path.join(showcase, file))}?${query}`;
// Loading a page is what costs the most here, so one that is done with is used again: loaded anew, with nothing kept.
const idle = [];
async function blank() {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  page.setDefaultTimeout(120000); // only ends a test that hangs: a busy computer takes its time
  listenTo(page);
  await page.addInitScript(() => {
    for (const name of ['__panel', '__dashboard']) {
      let f = null;
      Object.defineProperty(window, name, { configurable: true, get: () => f && ((m) => { if (m?.kind === 'state') window.__last = m.state; return f(m); }), set: (v) => { f = v; } });
    }
  });
  return page;
}
async function done(page) { await page.mouse.move(0, 0); await page.goto('about:blank'); idle.push(page); }
// A page of the app with its preview's state kept in window.__last, to send it again with something changed.
async function open(file, query, viewport, late = false) { // late: the letters come after the first card
  const page = idle.pop() ?? await blank(), sent = page.sent = [];
  await page.setViewportSize(viewport);
  await page.unroute('**/*.woff2');
  if (late) await page.route('**/*.woff2', async (r) => { await new Promise((ok) => setTimeout(ok, 250)); await r.continue(); });
  await page.goto(url(file, query));
  await page.waitForFunction(() => !!window.__last);
  return { page, sent };
}
// What is said of the tour and of the voice goes over what they say already.
const push = (page, bridge, change) => page.evaluate(([name, { tour, voice, ...x }]) => { const s = window.__last; Object.assign(s, x); Object.assign(s.voice ?? {}, voice); Object.assign(s.tour, tour); window[name]({ kind: 'state', state: window.__last }); }, [bridge, inLang(change, page.lang)]);
const settled = (page) => page.evaluate(async () => { await document.fonts.ready; return new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(() => r())); }); });
// The card of a step whose counter isn't `than`'s: up, placed, and drawn. Its counter, or null when none comes.
async function cardAfter(page, than) {
  try { await page.waitForFunction((t) => { const n = document.querySelector('.bt-root:not([hidden]) .bt-step .bt-count span'); return n && n.textContent !== t; }, than); } catch { return null; }
  await settled(page);
  return page.textContent('.bt-count span');
}
const click = (page, k) => page.click(`.bt-card [data-tour="${k}"]`);
const closed = async (page) => { await page.waitForFunction(() => document.querySelector('.bt-root').hidden); await settled(page); };
// What a closed tour leaves on the page: no room at its end, and the page at its top, or where the link that opened the
// tour (it has the focus again) is in view.
async function clean(page, label) {
  const left = await page.evaluate(() => [...document.querySelectorAll('.pane, .body')].filter((n) => n.classList.contains('bt-room') || n.style.getPropertyValue('--bt-room') || (n.scrollTop && !n.contains(document.activeElement))).map((n) => `${n.id || n.className} (${n.scrollTop})`));
  if (left.length) bad.push(`${label}: left on the page: ${left.join(', ')}`);
}
// The tour opened by its link in General, with n options there and that voice in Speaking: at the first menu's first step.
// more: what else the state says (conds go over the preview's); query: the preview's own switches.
async function general(lang, size, n, voice = 'fish', { conds = {}, more = {}, query = '' } = {}) {
  const o = await open('panel/index.html', `lang=${lang}&tab=general${query}`, size); o.page.lang = lang;
  await o.page.evaluate(inPage);
  await o.page.evaluate((c) => Object.assign(window.__last.tour.conds, c), conds);
  await push(o.page, '__panel', { ...upTo(n), ...speaking(voice), ...more });
  await o.page.click('#pane-general [data-k="tour"]');
  return o;
}
// A card of that menu is up.
const inMenu = async (page, menu, lang) => { await page.waitForFunction((t) => document.querySelector('.bt-root:not([hidden]) .bt-step .bt-count b')?.textContent.split(' › ')[0] === t, menu.title[lang]); await settled(page); };
// On from the first card to a menu of the panel, by Skip this menu: its first card's counter.
async function skipTo(page, id) {
  let count = await cardAfter(page, null);
  for (const m of T.menus.slice(0, T.menus.findIndex((x) => x.id === id))) {
    await click(page, 'skippart');
    await page.waitForFunction((t) => { const n = document.querySelector('.bt-root:not([hidden]) .bt-step .bt-count b'); return n && n.textContent.split(' › ')[0] !== t; }, m.title[page.lang]);
    count = await cardAfter(page, null);
  }
  return count;
}
const EXPAND = { type: 'dashboard', action: 'expand' }; // the big window opened, for the tour to go on there
// Closed with its ×, the tour leaves a hint for 12 s where the card's buttons go. Opened again at once, a real press on a
// button's place does what the button says (page.click would wait for the hint to go, and hide it).
function pressing(page, label) {
  const hint = () => page.evaluate(() => { const n = document.querySelector('.bt-hint'); return !!n && !n.hidden; });
  const press = async (k) => {
    const q = await page.evaluate((x) => { const n = document.querySelector(`.bt-root:not([hidden]) .bt-card [data-tour="${x}"]`), b = n?.getBoundingClientRect(); return b && { left: b.left, top: b.top, right: b.right, bottom: b.bottom }; }, k);
    if (!q) { bad.push(`${label}: no button ${k}`); return; }
    await page.mouse.click(mid(q).x, mid(q).y);
  };
  const shut = async () => { await press('x'); await closed(page); if (!await hint()) bad.push(`${label}: closed, no hint about where to find it again`); };
  const up = async (sel, what) => { try { await page.waitForSelector(`.bt-root:not([hidden]) ${sel}`, { timeout: 4000 }); await settled(page); } catch { bad.push(`${label}: ${what}: it didn't open`); } if (await hint()) bad.push(`${label}: ${what}: the hint is over the card`); };
  // On step x of its menu (of the menu of that name, when it is given).
  const on = async (lang, x, what, menu = null) => {
    const s = T.ui.stepOf[lang].replace('{0}', x).split('{1}')[0];
    try {
      await page.waitForFunction(([t, m]) => { const c = document.querySelector('.bt-root:not([hidden]) .bt-count'); return c?.querySelector('span').textContent.startsWith(t) && (!m || c.querySelector('b').textContent.split(' › ')[0] === m); }, [s, menu], { timeout: 4000 });
      await settled(page);
    } catch { bad.push(`${label}: ${what}: not on step ${x}${menu ? ` of ${menu}` : ''}`); }
  };
  return { press, shut, up, on };
}
// Closed and taken up again in the middle and at the longest step of each menu: the offer names the menu and the step, and
// Continue shows that very step, whole, with its option lit over it.
// menus: [id, its steps there]; more: what else the panel says. LISTED: the menus with a step for each option on their page.
const LISTED = new Set(['fala', 'escuta', 'atalhos', 'geral']);
async function resumed(lang, size, menus, more = {}) {
  const label = `${size.width}x${size.height} ${lang}, taken up again`, { page, sent } = await general(lang, size, 14, 'gemini', { more }), { press, shut, up, on } = pressing(page, label);
  await on(lang, 1, 'opened');
  for (const [id, of] of menus) {
    const menu = menuOf(id), texts = [];
    await click(page, 'menus'); await page.click(`.bt-card [data-tour="menu:${id}"]`); await on(lang, 1, 'by the index', menu.title[lang]);
    for (let x = 1; x <= of; x++) { texts.push((await page.textContent('.bt-card .bt-text')).length); if (x < of) { await click(page, 'next'); await on(lang, x + 1, 'Next', menu.title[lang]); } }
    for (const x of new Set([Math.ceil(of / 2), texts.indexOf(Math.max(...texts)) + 1])) {
      await click(page, 'menus'); await page.click(`.bt-card [data-tour="menu:${id}"]`); await on(lang, 1, 'by the index', menu.title[lang]);
      for (let k = 1; k < x; k++) { await click(page, 'next'); await on(lang, k + 1, 'Next', menu.title[lang]); }
      const step = sent.findLast((m) => m.action === 'step').stepId, title = await page.textContent('.bt-card .bt-title');
      await shut(); await page.click('#nav-general'); await page.click('#pane-general [data-k="tour"]'); await up('.bt-offer', `${id} ${x}`);
      const says = await page.textContent('.bt-card [data-tour="resume"]');
      if (says !== fill(T.ui.resume[lang], x, of, menu.title[lang])) bad.push(`${label}: "${says}" at ${step}`);
      await press('resume'); await on(lang, x, 'Continue', menu.title[lang]);
      // The other menus' titles are checked against the app's words in tutorial-coverage.test.mjs.
      const { target, also = [], each } = T.steps.find((q) => q.id === step), sels = LISTED.has(id) ? null : [target, ...await page.evaluate((list) => list.filter((q) => window.__shown(q)), also)];
      const c = await page.evaluate(([t, q, e]) => window.__look(window.__names().indexOf(t), q, e), [title, sels, !!each]), p = docked(c, PANEL_COLUMN);
      if (c.title !== title || (!sels && c.name !== c.title)) p.push(`"${c.title}", not "${title}" (on the screen: "${c.name}")`);
      under(step, c);
      if (!c.text.slice(0, LONG.has(step) ? 1 : Infinity).every((q) => c.rings.length === (sels?.length ?? 1) && c.rings.some((r) => within(q, r, 1)) && !meets(q, c.card))) p.push('its option is not in the ring, clear of the card');
      if (c.intro !== T.ui.onlyShowing[lang]) p.push('the first card of a run says nothing changes');
      if (told(sent)?.stepId !== step && told(sent)?.menu !== id) p.push(`told ${JSON.stringify(told(sent))}`);
      if (p.length) bad.push(`${label}, ${step}: ${p.join('; ')}`);
    }
  }
  await done(page);
}
// The jobs, three pages at a time, then what went wrong in them.
async function runAll(jobs) {
  try { await Promise.all([1, 2, 3].map(async () => { while (jobs.length) await jobs.shift()(); })); }
  finally { if (bad.length) console.log(bad.join('\n')); await browser.close(); }
  if (shots) console.log(`${NAME}: ${shot} pictures in ${shots}`);
  assert.deepEqual(bad, [], 'the tour has an option without its step, a card out of place or cut, something not lit, or a press that got through');
  console.log(`${NAME}: ok`);
}
const picture = async (page, name) => { const f = path.join(shots, `${name}.png`); await page.screenshot({ path: f }); chmodSync(f, 0o664); shot++; };

// The languages this test does: its own when it is split in two (<name>.test.mjs in Portuguese and <name>-en.test.mjs, which
// only loads it, in English), or else both.
const LANGS = NAME.endsWith('-en') ? ['en'] : existsSync(path.join(here, `${NAME}-en.test.mjs`)) ? ['pt'] : ['pt', 'en'];

export { BIG, CASES, EXPAND, LANGS, LONG, LOW, PANEL, PANEL_COLUMN, T, VOICES, WIDE, bad, both, brightness, cardAfter, clean, click, closed, docked, done, fill, general, inMenu, inPage, meets, menuOf, mid, named, open, picture, pressing, push, resumed, runAll, say, settled, shots, skipTo, speakingSteps, tabOf, under, within, wrong };
