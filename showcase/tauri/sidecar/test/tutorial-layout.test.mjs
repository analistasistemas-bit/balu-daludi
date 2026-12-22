// The guided tour's card in a real browser: the real panel page (its preview), at the panel's real size and on a low
// screen, in Portuguese and English, every step of the General menu, with the options that come and go off and on (14,
// 15, 16 and 17 steps). The options are found on the page here, without asking the tour: the steps must be exactly those,
// in that order, so a step whose place vanished (the tour would pass over it) or an option without a step fails.
// On each step:
//   - the card is whole, at the bottom of the page's column, never over the sidebar or the top, with no text cut;
//   - the option (its name, its description and its control) is in view, ringed, lit and clear of the card, everything
//     else is dark (read from the pixels), and the card's title is the option's name on the screen, letter by letter;
//   - the page open is the menu's, and the thin ring in the sidebar is on it; the counter says x of the options there are;
//   - the ring touches no other words, and an option's controls are on one line;
//   - Skip, Back and Next stay where they were; Next has the focus; real presses on the lit option, with the mouse or
//     with Enter, Space and the arrows, change nothing: the card says so, whole, with nothing moved, each time, to a
//     screen reader too, and no longer on the next step. The first card, and no other, says it before.
// Then: the index, the total changing under a step, closing (nothing left behind on the page), opened again at once under
// the hint a closed tour leaves (no press may land on it), and the big window's column.
// It needs Google Chrome and playwright-core (not a dependency of the app): without either it prints SKIP and passes,
// or fails with BALU_REQUIRE_CHROME=1 (a release check, where a skip would hide that nothing was checked).
// Nothing here waits a fixed time: each step waits for its own card, with every movement off (prefers-reduced-motion).
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const showcase = path.resolve(here, '../../..');
const skip = (why) => {
  if (process.env.BALU_REQUIRE_CHROME === '1') { console.error(`FAIL tutorial-layout: ${why}, and BALU_REQUIRE_CHROME=1 needs this test to run`); process.exit(1); }
  console.log(`SKIP tutorial-layout: ${why}`); process.exit(0);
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

// ---------- in the page ----------
// The options of General as drawn now, in order: one per row, per group of choices, per link. Each with the name on it,
// and the boxes of its words and its controls. `look` reads them with the card and everything lit.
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
  const pane = document.querySelector('#pane-general');
  // What the card's live region said, each time; the region is the one of the first card.
  window.__said = [];
  let live = null;
  const listen = () => {
    if (live) return;
    live = document.querySelector('.bt-card [aria-live="polite"]');
    if (live) new MutationObserver(() => { if (live.textContent) window.__said.push(live.textContent); }).observe(live, { childList: true, characterData: true, subtree: true });
  };
  const options = () => {
    const at = [...pane.querySelectorAll(PRESS)].filter(shown).map((b) => b.closest('[role="radiogroup"]')?.closest('.group') ?? b.closest('.setting') ?? b);
    return [...new Set(at)];
  };
  const controls = (n) => (n.matches(PRESS) ? [n] : [...n.querySelectorAll(PRESS)].filter(shown));
  window.__names = () => options().map(firstText);
  // i: which option the step should be on.
  window.__look = (i) => {
    const card = document.querySelector('.bt-root:not([hidden]) .bt-card'), all = options(), o = all[i];
    const view = plain(pane.closest('.body')), rings = [...document.querySelectorAll('.bt-hole:not([hidden])')];
    const scroller = [...document.querySelectorAll('.pane')].find((x) => shown(x));
    const nav = [...document.querySelectorAll('.navi')].filter(shown);
    listen();
    const b = (k) => { const n = card.querySelector(`[data-tour="${k}"]`); return n && { ...plain(n), text: n.textContent, off: n.disabled }; };
    return {
      card: plain(card), view, win: { width: innerWidth, height: innerHeight },
      cut: [card, ...card.querySelectorAll('p, button, b, span')].filter((n) => n.scrollHeight > n.clientHeight + 1 && n.clientHeight || n.scrollWidth > n.clientWidth + 1 && n.clientWidth).map((n) => n.className || n.tagName),
      menu: card.querySelector('.bt-count b')?.textContent, count: card.querySelector('.bt-count span')?.textContent, title: card.querySelector('.bt-title').textContent, words: card.innerText,
      buttons: { skip: b('skippart'), back: b('back'), next: b('next') }, focus: document.activeElement?.dataset?.tour ?? null,
      note: ((n) => n && { ...plain(n), text: n.textContent, on: n.checkVisibility({ visibilityProperty: true, opacityProperty: true }) })(card.querySelector('.bt-note')),
      under: ((n) => n && n.checkVisibility({ opacityProperty: true }))(card.querySelector('.bt-line > :not(.bt-note)')), intro: card.querySelector('.bt-intro')?.textContent ?? null,
      live: live?.isConnected && live === document.querySelector('.bt-card [aria-live]') ? live.textContent : 'no live region', others: words(pane).filter((q) => !words(o ?? card).some((x) => x.left === q.left && x.top === q.top)),
      name: o && firstText(o), text: o ? words(o) : [], controls: o ? controls(o).map(plain) : [],
      dark: [...all.filter((x) => x !== o), ...nav.filter((x) => x.getAttribute('aria-current') !== 'page'), ...document.querySelectorAll('#title')].filter(shown).flatMap((n) => words(n).slice(0, 1)),
      rings: rings.filter((r) => !r.classList.contains('thin')).map(plain), thin: rings.filter((r) => r.classList.contains('thin')).map(plain),
      nav: nav.filter((x) => x.getAttribute('aria-current') === 'page').map((n) => ({ ...plain(n), page: n.dataset.page, text: n.textContent.trim() })),
      scroll: scroller && { top: scroller.scrollTop, room: scroller.classList.contains('bt-room') || !!scroller.style.getPropertyValue('--bt-room') },
    };
  };
  window.__focusOn = (i) => controls(options()[i])[0].focus();
  window.__cursorAt = ({ x, y }) => getComputedStyle(document.elementFromPoint(x, y) ?? document.body).cursor;
}

const browser = await chromium.launch({ executablePath: chrome, headless: true, timeout: 120000, args: ['--allow-file-access-from-files'] });
// How bright each box is painted, against the same box without the tour over it: 1 is untouched, under a half is dark.
const eye = await browser.newPage();
async function brightness(page, boxes) {
  page.cdp ??= await page.context().newCDPSession(page);
  const take = async () => (await page.cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true })).data;
  const cover = (v) => page.evaluate((x) => { document.querySelector('.bt-root').style.opacity = x; }, v);
  const on = await take(); await cover('0'); const off = await take(); await cover('');
  return eye.evaluate(async ([a, b, list]) => {
    const px = async (d) => { const i = new Image(); i.src = `data:image/png;base64,${d}`; await i.decode(); const c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0); return g; };
    const [A, B] = [await px(a), await px(b)];
    const sum = (g, q) => { const x = Math.ceil(q.left), y = Math.ceil(q.top), d = g.getImageData(x, y, Math.max(1, Math.floor(q.right) - x), Math.max(1, Math.floor(q.bottom) - y)).data; let t = 0; for (let i = 0; i < d.length; i += 4) t += d[i] + d[i + 1] + d[i + 2]; return t; };
    return list.map((q) => sum(A, q) / Math.max(1, sum(B, q)));
  }, [on, off, boxes]);
}
// What a page sends, as its preview writes it to the console.
function sentBy(page) {
  const sent = [];
  page.on('console', (m) => { const x = /^\[preview\] would send (\{.*)$/.exec(m.text()); if (x) sent.push(JSON.parse(x[1])); });
  page.on('pageerror', (e) => bad.push(`error in the page: ${e.message}`));
  return sent;
}
const bad = [];
// BALU_TOUR_SHOTS=dir: one picture of each step per language, with all 17 (pt-05.png).
const shots = process.env.BALU_TOUR_SHOTS;
let shot = 0;
if (shots) { process.umask(0o002); mkdirSync(shots, { recursive: true, mode: 0o2775 }); chmodSync(shots, 0o2775); }

const within = (a, b, by = 0.5) => a.left >= b.left - by && a.top >= b.top - by && a.right <= b.right + by && a.bottom <= b.bottom + by;
const meets = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const near = (a, b, by = 1) => Math.abs(a - b) <= by;
const say = (q) => `${Math.round(q.left)},${Math.round(q.top)} to ${Math.round(q.right)},${Math.round(q.bottom)}`;
const grown = (q, by) => ({ left: q.left - by, top: q.top - by, right: q.right + by, bottom: q.bottom + by });
const mid = (q) => ({ x: (q.left + q.right) / 2, y: (q.top + q.bottom) / 2 });

// The card: whole, at the bottom of its column (side: the space on each side; most: its widest), nothing in it cut.
function docked(c, { side, most }) {
  const out = [], width = Math.min(c.view.right - c.view.left - side * 2, most);
  if (!within(c.card, { left: 0, top: 0, right: c.win.width, bottom: c.win.height })) out.push(`card outside the window (${say(c.card)})`);
  if (!near(c.card.left, c.view.left + side) || !near(c.card.right - c.card.left, width) || !near(c.card.bottom, c.win.height - 8)) out.push(`card not at the bottom of the column (${say(c.card)}, column ${say(c.view)})`);
  if (c.card.top < c.view.top) out.push('card over the top of the window');
  if (c.cut.length) out.push(`cut in the card: ${c.cut.join(', ')}`);
  if (/\b(null|undefined)\b|nullnull|\{(key:|\d)/.test(c.words)) out.push(`a word missing in the card: ${c.words}`);
  return out;
}
const PANEL_COLUMN = { side: 8, most: Infinity };

// Everything wrong with step i of the options on the page. held: where the buttons were, by name.
async function wrong(page, lang, i, total, held, sent, step, { keys, quick }) {
  const c = await page.evaluate((x) => window.__look(x), i), out = docked(c, PANEL_COLUMN);
  if (!c.name) return [...out, 'no option there'];
  if (c.title !== c.name) out.push(`the title is "${c.title}", the option on the screen is "${c.name}"`);
  // In view, ringed, clear of the card.
  const places = [...c.text, ...c.controls.map((q) => ({ ...q, text: 'its control' }))];
  for (const q of places) {
    if (!within(q, { ...c.view, bottom: c.win.height })) out.push(`"${q.text}" isn't in view (${say(q)})`);
    if (c.rings.length !== 1 || !within(q, c.rings[0], 1)) out.push(`"${q.text}" is out of the ring`);
    if (meets(q, c.card)) out.push(`the card is over "${q.text}"`);
  }
  if (c.rings.some((r) => meets(r, c.card))) out.push('the card is over the ring');
  // The ring is 2.5 px wide, outside its box: with a little air around it, no other option's words.
  for (const q of c.others) if (c.rings.some((r) => meets(grown(r, 4), q))) out.push(`the ring touches "${q.text}"`);
  if (c.controls.some((q) => !near(mid(q).y, mid(c.controls[0]).y))) out.push('its controls are on more than one line');
  if (c.intro !== (i ? null : T.ui.onlyShowing[lang])) out.push(`the card says "${c.intro}" about changing nothing`);
  if (c.note?.on || c.live) out.push('says the option was pressed, and it was not');
  // Lit and dark, from the pixels. A dark word under the card or scrolled away can't be seen.
  const dark = c.dark.filter((q) => !meets(q, c.card) && !c.rings.some((r) => meets(r, q)) && within(q, { left: 0, top: q.left > c.view.left ? c.view.top : 0, right: c.win.width, bottom: c.win.height }));
  if (dark.length < 5) out.push(`only ${dark.length} dark places to compare with`);
  const b = await brightness(page, [...places, ...dark]);
  places.forEach((q, k) => { if (b[k] < 0.95) out.push(`"${q.text}" is dark (${b[k].toFixed(2)})`); });
  dark.forEach((q, k) => { const v = b[places.length + k]; if (v > 0.6) out.push(`"${q.text}" is lit and isn't this step's (${v.toFixed(2)})`); });
  // The page and its name in the sidebar.
  const [nav] = c.nav;
  if (nav?.page !== 'general') out.push(`page ${nav?.page} open, not general`);
  if (c.menu !== nav?.text) out.push(`the card says "${c.menu}", the sidebar "${nav?.text}"`);
  if (c.thin.length !== 1 || !within(nav, c.thin[0])) out.push('no thin ring on the open page in the sidebar');
  // The counter and the buttons.
  if (c.count !== fill(T.ui.stepOf[lang], i + 1, total)) out.push(`the counter says "${c.count}", not ${i + 1} of ${total}`);
  if (c.focus !== 'next') out.push(`the focus is on ${c.focus}, not on Next`);
  const last = i === total - 1, { buttons } = c;
  const words = { skip: last ? null : T.ui.skipPart[lang], back: T.ui.back[lang], next: (last ? T.ui.finish : T.ui.next)[lang] };
  for (const [k, q] of Object.entries(buttons)) {
    if ((q?.text ?? null) !== words[k]) out.push(`${k} says ${q?.text}, not ${words[k]}`);
    if (!q) continue;
    held[k] ??= q;
    if (!within(q, held[k], 1) || !within(held[k], q, 1)) out.push(`${k} moved: ${say(q)}, it was at ${say(held[k])}`);
    if (!within(q, c.card)) out.push(`${k} is out of the card`);
  }
  if (buttons.back.off !== (i === 0)) out.push(`Back is ${buttons.back.off ? 'off' : 'on'}`);
  // Real presses on the lit option: its name and each control, then the keys with the focus on it. Nothing goes out,
  // nothing moves; the card says why, in the room it had, and says it again each time.
  if (step && sent.at(-1)?.stepId !== step.id && sent.at(-1)?.menu !== step.menu) out.push(`told ${JSON.stringify(sent.at(-1))}, not ${step.id}`);
  const before = sent.length, said = () => page.evaluate(() => window.__said.length);
  const presses = [c.text[0], ...(quick ? [] : c.controls)].map((q) => [`a press on "${q.text ?? 'its control'}"`, async () => {
    if (await page.evaluate((x) => window.__cursorAt(x), mid(q)) === 'pointer') out.push('the lit option looks pressable');
    await page.mouse.click(mid(q).x, mid(q).y);
  }]);
  if (keys) for (const k of ['Enter', 'Space', 'ArrowRight']) presses.push([k, async () => { await page.evaluate((x) => window.__focusOn(x), i); await page.keyboard.press(k); }]);
  for (const [what, press] of presses) {
    const n = await said();
    await press();
    try { await page.waitForFunction((x) => window.__said.length > x, n, { timeout: 5000 }); } catch { out.push(`${what}: nothing said to a screen reader`); }
    const a = await page.evaluate((x) => window.__look(x), i);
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

const fill = (s, ...a) => s.replace(/\{(\d)\}/g, (x, k) => a[k]);
const url = (file, query) => `${pathToFileURL(path.join(showcase, file))}?${query}`;
// A page of the app with its preview's state kept in window.__last, to send it again with something changed.
async function open(file, query, viewport, bridge) {
  const page = await browser.newPage({ viewport, reducedMotion: 'reduce' }), sent = sentBy(page);
  page.setDefaultTimeout(120000); // only ends a test that hangs: a busy computer takes its time
  await page.addInitScript((name) => {
    let f = null;
    Object.defineProperty(window, name, { configurable: true, get: () => f && ((m) => { if (m?.kind === 'state') window.__last = m.state; return f(m); }), set: (v) => { f = v; } });
  }, bridge);
  await page.goto(url(file, query));
  await page.waitForFunction(() => !!window.__last);
  return { page, sent };
}
const push = (page, bridge, change) => page.evaluate(([name, x]) => { Object.assign(window.__last, x); window[name]({ kind: 'state', state: window.__last }); }, [bridge, change]);
const settled = (page) => page.evaluate(() => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(() => r())); }));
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
async function general(lang, size, n) {
  const o = await open('panel/index.html', `lang=${lang}&tab=general`, size, '__panel');
  await o.page.evaluate(inPage);
  await push(o.page, '__panel', upTo(n));
  await o.page.click('#pane-general [data-k="tour"]');
  return o;
}
// Every step of General in one state, checked, on with the mouse or with Enter; then Finish.
async function walk(lang, size, n, { enter = false, name = null, keys = false, quick = false } = {}) {
  const label = `${size.width}x${size.height} ${lang}, ${n} options`, { page, sent } = await general(lang, size, n);
  const names = await page.evaluate(() => window.__names()), held = {};
  if (names.length !== n) bad.push(`${label}: ${names.length} options on the page: ${names.join(', ')}`);
  const steps = T.steps.filter((s) => s.menu === 'geral'), at = [];
  for (let i = 0, count = null; i < names.length; i++) {
    count = await cardAfter(page, count);
    if (count == null) { bad.push(`${label}: no card for ${names[i]} (${i + 1})`); break; }
    const title = await page.textContent('.bt-step .bt-title'), step = steps.find((s) => s.title[lang] === title);
    if (name) { const f = path.join(shots, `${name}-${String(i + 1).padStart(2, '0')}.png`); await page.screenshot({ path: f }); chmodSync(f, 0o664); shot++; }
    at.push(step?.id);
    const p = await wrong(page, lang, i, names.length, held, sent, step, { keys, quick });
    if (p.length) bad.push(`${label}, step ${i + 1} (${step?.id}): ${p.join('; ')}`);
    if (enter) await page.keyboard.press('Enter'); else await click(page, 'next');
  }
  await closed(page); await clean(page, label);
  const told = sent.filter((m) => m.type === 'tour');
  try {
    assert.deepEqual(told.map(({ type, ...m }) => m), [{ action: 'start', mode: 'all', stepId: at[0] }, ...at.slice(1).map((stepId) => ({ action: 'step', stepId })), { action: 'seen', menu: 'geral' }, { action: 'close', reason: 'done' }]);
  } catch { bad.push(`${label}: told ${JSON.stringify(told)}`); }
  await page.close();
}
// The index, the total changing under a step, and Esc: from the middle of the tour.
async function around(lang) {
  const label = `${lang}, around`, { page, sent } = await general(lang, PANEL, 16), last = () => page.evaluate(() => ({ count: document.querySelector('.bt-count span')?.textContent, title: document.querySelector('.bt-title')?.textContent, focus: document.activeElement?.dataset?.tour }));
  let count = null;
  for (let i = 0; i < 9; i++) { count = await cardAfter(page, count); if (i < 8) await click(page, 'next'); }
  const step = T.steps.find((s) => s.id === 'geral-sincronizar'), here = async (of, why) => {
    const x = await last();
    if (x.count !== fill(T.ui.stepOf[lang], 9, of) || x.title !== step.title[lang] || x.focus !== 'next') bad.push(`${label}: ${why}: ${JSON.stringify(x)}`);
    const p = docked(await page.evaluate(() => window.__look(8)), PANEL_COLUMN);
    if (p.length) bad.push(`${label}: ${why}: ${p.join('; ')}`);
  };
  await here(16, 'at the ninth');
  // An error comes, and goes: a step more, a step less, the same step on.
  await push(page, '__panel', { problem: { code: 'E30', at: 0 } }); await settled(page);
  await here(17, 'an error came');
  await push(page, '__panel', { problem: null }); await settled(page);
  await here(16, 'the error went');
  // The index, by its button and by Skip this menu (the last menu's): the page let go, the step kept, nothing seen.
  for (const k of ['menus', 'skippart']) {
    await click(page, k); await page.waitForSelector('.bt-menus'); await settled(page); await clean(page, `${label}, index`);
    const x = await page.evaluate(() => ({ ...window.__look(0), rows: [...document.querySelectorAll('.bt-menu')].map((n) => [...n.children].map((c) => c.textContent)), on: document.querySelector('.bt-menus [data-tour="resume"]')?.textContent }));
    const p = docked(x, PANEL_COLUMN);
    if (JSON.stringify(x.rows) !== JSON.stringify([[T.menus[0].title[lang], fill(T.ui.menuSteps[lang], 16)]])) p.push(`menus ${JSON.stringify(x.rows)}`);
    if (x.on !== fill(T.ui.resume[lang], 9, 16, T.menus[0].title[lang])) p.push(`"${x.on}"`);
    if (p.length) bad.push(`${label}, index by ${k}: ${p.join('; ')}`);
    await click(page, 'resume'); await cardAfter(page, null);
    await here(16, 'back from the index');
  }
  if (sent.some((m) => m.action === 'seen')) bad.push(`${label}: a menu told as seen half way`);
  await page.keyboard.press('Escape'); await closed(page); await clean(page, `${label}, Esc`);
  if (JSON.stringify(sent.at(-1)) !== JSON.stringify({ type: 'tour', action: 'close', reason: 'esc' })) bad.push(`${label}: Esc told ${JSON.stringify(sent.at(-1))}`);
  await page.close();
}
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
  // On step x of its menu.
  const on = async (lang, x, what) => { const s = T.ui.stepOf[lang].replace('{0}', x).split('{1}')[0]; try { await page.waitForFunction((t) => document.querySelector('.bt-root:not([hidden]) .bt-count span')?.textContent.startsWith(t), s, { timeout: 4000 }); await settled(page); } catch { bad.push(`${label}: ${what}: not on step ${x}`); } };
  return { press, shut, up, on };
}
async function reopened(lang, size) {
  const label = `${size.width}x${size.height} ${lang}, opened again`, { page } = await general(lang, size, 14), { press, shut, up, on } = pressing(page, label);
  const again = async () => { try { await page.click('#pane-general [data-k="tour"]', { timeout: 4000 }); } catch { bad.push(`${label}: the hint is over the link it names`); } };
  await on(lang, 1, 'opened');
  await shut(); await again(); await up('.bt-step', 'at the first step');
  await press('next'); await on(lang, 2, 'Next');
  await shut(); await again(); await up('.bt-offer', 'in the middle');
  await press('resume'); await on(lang, 2, 'Continue');
  await shut(); await again(); await up('.bt-offer', 'in the middle');
  await press('restart'); await on(lang, 1, 'From the beginning');
  await shut(); await again(); await up('.bt-step', 'at the first step');
  await press('skippart'); await up('.bt-menus', 'Skip this menu');
  await page.close();
}
// The big window has no menu in the tour yet: one made up here (two options of Assistant) shows the card in its column.
async function assistant(lang, size) {
  const o = await open('dashboard/index.html', `lang=${lang}&page=assistant`, size, '__dashboard');
  await o.page.evaluate(() => {
    const words = { en: 'Words. '.repeat(20), pt: 'Palavras. '.repeat(20) }, like = BALU_TUTORIAL.steps[0];
    BALU_TUTORIAL.menus.push({ id: 'made-up', title: { en: 'Assistant', pt: 'Assistente' }, window: 'dashboard', page: 'assistant' });
    for (const t of ['#as-lang', '#as-greet']) BALU_TUTORIAL.steps.push({ ...like, id: t, menu: 'made-up', window: 'dashboard', page: 'assistant', target: t, open: null, text: words });
  });
  return o;
}
// The tour goes on (stepId) or off there, in the preview's own tour state: it sends that again by itself.
const tourOn = (page, stepId) => page.evaluate((id) => { Object.assign(window.__last.tour, { active: !!id, stepId: id }); window.__dashboard({ kind: 'state', state: window.__last }); }, stepId);
// The same in the big window, which the sidecar sends to a step.
async function bigReopened(lang, size) {
  const label = `big window ${size.width}x${size.height} ${lang}, opened again`, { page } = await assistant(lang, size), { press, shut, up, on } = pressing(page, label);
  // The preview answers the X a moment later (its own push): opened again before that, it would close again.
  const again = async () => { await page.waitForFunction(() => !window.__last.tour.active, null, { timeout: 4000 }); await tourOn(page, '#as-lang'); await up('.bt-step', 'at the first step'); };
  await tourOn(page, '#as-lang'); await on(lang, 1, 'opened');
  await shut(); await again(); await press('next'); await on(lang, 2, 'Next');
  await shut(); await again(); await press('skippart'); await up('.bt-menus', 'Skip this menu');
  await press('resume'); await on(lang, 1, 'Continue');
  await page.close();
}
async function big(lang, size) {
  const label = `big window ${size.width}x${size.height} ${lang}`, { page } = await assistant(lang, size);
  await tourOn(page, '#as-lang');
  for (const [i, sel] of ['#as-lang', '#as-greet'].entries()) {
    const count = await cardAfter(page, i ? fill(T.ui.stepOf[lang], 1, 2) : null);
    const c = await page.evaluate((s) => {
      const q = (n) => { const { left, top, right, bottom } = n.getBoundingClientRect(); return { left, top, right, bottom }; }, card = document.querySelector('.bt-root:not([hidden]) .bt-card');
      return { card: q(card), view: q(document.querySelector('.center')), win: { width: innerWidth, height: innerHeight }, words: card.innerText, cut: [card, ...card.querySelectorAll('p')].filter((n) => n.scrollHeight > n.clientHeight + 1 || n.scrollWidth > n.clientWidth + 1).map((n) => n.className),
        option: q(document.querySelector(s)), ring: q(document.querySelector('.bt-hole')), thin: document.querySelector('.bt-hole.thin') && q(document.querySelector('.bt-hole.thin')), nav: q(document.querySelector('#nav-assistant')) };
    }, sel);
    const p = docked(c, { side: 36, most: 588 });
    if (count !== fill(T.ui.stepOf[lang], i + 1, 2)) p.push(`the counter says "${count}"`);
    if (!within(c.option, c.ring) || !within(c.option, c.view) || meets(c.option, c.card)) p.push(`${sel} (${say(c.option)}) isn't in the ring (${say(c.ring)}), clear of the card (${say(c.card)})`);
    if (!c.thin || !within(c.nav, c.thin)) p.push('no thin ring on the open page in the menu');
    if (p.length) bad.push(`${label}, ${sel}: ${p.join('; ')}`);
    // A press on it, as in the panel.
    await page.mouse.click(mid(c.option).x, mid(c.option).y);
    try { await page.waitForFunction((x) => document.querySelector('.bt-card [aria-live]').textContent === x && document.querySelector('.bt-line.noted .bt-note'), T.ui.litPress[lang], { timeout: 5000 }); } catch { bad.push(`${label}, ${sel}: a press on it says nothing`); }
    if (!i) await click(page, 'next');
  }
  await page.close();
}

try {
  // The two languages at the same time, each in its own pages.
  await Promise.all(['pt', 'en'].map(async (lang) => {
    // What each state adds is drawn at the panel's own size; the low screen, where there's the least room, has them all
    // and, with Allow off, the longest text; and the size of the big window at its smallest.
    for (const [n] of CASES) await walk(lang, PANEL, n, { enter: lang === 'en', name: shots && n === 17 ? lang : null, keys: n === 17 });
    for (const n of [14, 17]) await walk(lang, LOW, n, { quick: true });
    await walk(lang, WIDE, 17, { quick: true });
    await around(lang);
    for (const size of [PANEL, LOW]) await reopened(lang, size);
    await bigReopened(lang, WIDE);
    for (const size of BIG) await big(lang, size);
  }));
} finally { if (bad.length) console.log(bad.join('\n')); await browser.close(); }
if (shots) console.log(`tutorial-layout: ${shot} pictures in ${shots}`);
assert.deepEqual(bad, [], 'the tour has an option without its step, a card out of place or cut, something not lit, or a press that got through');
console.log('tutorial-layout: ok');
