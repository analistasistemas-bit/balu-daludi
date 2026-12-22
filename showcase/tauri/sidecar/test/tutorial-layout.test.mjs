// The guided tour's card in a real browser: the real panel and big-window pages (their ?tour= previews), at the
// windows' real sizes, in Portuguese and English, every step. On each one the card is whole inside the window, no
// text in it is cut (nothing scrolls inside), and Next/Done and Skip are on screen and not covered by anything. What
// the step cites is lit, read from the pixels: the target's whole option (its name, its description and its control) and
// every place in `also`, none under the card, and the options and sidebar buttons it doesn't cite dark. The step's page
// is the open one, Next has the focus and Enter works. Real mouse presses: nothing lit or dark can be pressed, but the
// lit Expand button, which does what Next does, once.
// It needs Google Chrome and playwright-core (not a dependency of the app): without either it prints SKIP and passes,
// or fails with BALU_REQUIRE_CHROME=1 (a release check, where a skip would hide that nothing was checked).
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

// The window sizes, read from the app's Rust: the panel (PANEL_W x PANEL_H) and the big window (default and smallest).
const rs = (file, name) => Number(readFileSync(path.join(showcase, 'tauri/src-tauri/src', file), 'utf8').match(new RegExp(`const ${name}: f64 = ([\\d.]+);`))[1]);
const PANEL = { width: rs('main.rs', 'PANEL_W'), height: rs('main.rs', 'PANEL_H') };
const BIG = [{ width: rs('dashboard.rs', 'DEFAULT_W'), height: rs('dashboard.rs', 'DEFAULT_H') }, { width: rs('dashboard.rs', 'MIN_W'), height: rs('dashboard.rs', 'MIN_H') }];
const T = (() => { const g = {}; new Function('globalThis', readFileSync(path.join(showcase, 'i18n/tutorial.js'), 'utf8'))(g); return g.BALU_TUTORIAL; })();
const lastN = Math.max(...T.steps.map((s) => s.n));

// Everything wrong with the card as it is now ([] when it's fine). target: the step's selector.
function problems(sel) {
  const card = document.querySelector('.bt-root:not([hidden]) .bt-card.bt-step');
  if (!card) return ['no step card'];
  const out = [], vw = innerWidth, vh = innerHeight, r = card.getBoundingClientRect();
  const meets = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  if (r.left < 0 || r.top < 0 || r.right > vw + 0.5 || r.bottom > vh + 0.5) out.push(`card outside the window (${Math.round(r.left)},${Math.round(r.top)} to ${Math.round(r.right)},${Math.round(r.bottom)} in ${vw}x${vh})`);
  for (const el of [card, ...card.querySelectorAll('p')]) {
    if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) out.push(`cut: ${el === card ? 'the card' : `.${el.className}`} (${el.scrollHeight} > ${el.clientHeight})`);
  }
  const tw = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) if (/\b(null|undefined)\b|nullnull/.test(n.data)) { out.push(`"${n.data}" in the card`); break; }
  for (const k of ['next', 'skip']) {
    const b = card.querySelector(`[data-tour="${k}"]`);
    if (!b) { out.push(`no ${k} button`); continue; }
    const br = b.getBoundingClientRect(), x = br.left + br.width / 2, y = br.top + br.height / 2;
    if (br.width === 0 || x < 0 || y < 0 || x > vw || y > vh) { out.push(`${k} out of view`); continue; }
    const hit = document.elementFromPoint(x, y);
    if (!hit || !(hit === b || b.contains(hit))) out.push(`${k} covered by ${hit ? hit.tagName.toLowerCase() + (hit.className ? `.${String(hit.className).split(' ')[0]}` : '') : 'nothing'}`);
  }
  const t = sel && document.querySelector(sel);
  if (sel && !t) out.push(`no ${sel}`);
  if (t) {
    const tr = t.getBoundingClientRect();
    // In view: inside the window and not scrolled away inside a scrolling box around it.
    let seen = tr.top >= -0.5 && tr.left >= -0.5 && tr.bottom <= vh + 0.5 && tr.right <= vw + 0.5;
    for (let a = t.parentElement; seen && a && a !== document.body; a = a.parentElement) {
      if (/(auto|scroll|hidden)/.test(getComputedStyle(a).overflowY)) { const q = a.getBoundingClientRect(); seen = tr.top >= q.top - 0.5 && tr.bottom <= q.bottom + 0.5 || tr.height > q.height; }
    }
    if (!seen) out.push(`${sel} not in view`);
    // A big lit area (a whole page, over half the window each way): its first part with a size of its own stays clear.
    const big = tr.width > vw / 2 && tr.height > vh / 2;
    const part = big ? [...t.children].find((c) => { const q = c.getBoundingClientRect(); return q.width > 0 && q.height > 0 && q.height < tr.height - 8; }) : t;
    if (part && meets(r, part.getBoundingClientRect())) out.push(`card over ${big ? `the first part of ${sel}` : sel}`);
    // A small control (a switch): the words on its line say what it is, so they stay clear too.
    else if (!big && tr.height <= 60) {
      for (let a = t.parentElement; a && a !== document.body; a = a.parentElement) {
        const q = a.getBoundingClientRect();
        if (q.height > Math.max(tr.height * 2, tr.height + 24) || q.width > vw - 16) break;
        if (meets(r, q)) { out.push(`card over the line of ${sel}`); break; }
      }
    }
  }
  return out;
}

// What the step cites, found here without asking the tour: for each selector on screen, the boxes of its words and of
// its control. A control's words are the ones that name and describe it (aria-labelledby, aria-describedby) or, with
// only an aria-label, the text around it in the nearest block that holds no other control. others: the sidebar buttons
// and option rows that aren't cited (nor around or inside something cited), which must be dark.
function cited(sels) {
  const PRESS = 'button, a[href], select, input, textarea', vw = innerWidth, vh = innerHeight;
  const plain = (q) => ({ left: q.left, top: q.top, right: q.right, bottom: q.bottom });
  const cut = (q, n) => { // what shows of a box in n: inside the window and the scrolling boxes around it
    const o = { left: Math.max(0, q.left), top: Math.max(0, q.top), right: Math.min(vw, q.right), bottom: Math.min(vh, q.bottom) };
    for (let a = n; a && a !== document.body; a = a.parentElement) {
      if (!/auto|scroll|hidden/.test(getComputedStyle(a).overflowY + getComputedStyle(a).overflowX)) continue;
      const b = a.getBoundingClientRect();
      o.left = Math.max(o.left, b.left); o.top = Math.max(o.top, b.top); o.right = Math.min(o.right, b.right); o.bottom = Math.min(o.bottom, b.bottom);
    }
    return o.right - o.left > 2 && o.bottom - o.top > 2 ? o : null;
  };
  const words = (n) => {
    const out = [], w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode(); t; t = w.nextNode()) {
      if (!t.data.trim() || t.parentElement.closest('.sr-only, option') || getComputedStyle(t.parentElement).visibility === 'hidden') continue;
      const r = document.createRange(); r.selectNodeContents(t);
      for (const q of r.getClientRects()) { const o = q.width > 2 && q.height > 2 && cut(plain(q), t.parentElement); if (o) out.push({ ...o, text: t.data.trim().slice(0, 30) }); }
    }
    return out;
  };
  const places = [], roots = [];
  for (const sel of sels) {
    const n = document.querySelector(sel), q = n?.getBoundingClientRect();
    if (!q || (q.width === 0 && q.height === 0)) continue;
    const big = q.width > vw / 2 && q.height > vh / 2;
    const ctl = n.closest('[role="radiogroup"]') ?? n;
    const isOption = ctl.matches('select, input, textarea, [role="radiogroup"], [role="switch"]');
    const by = ['aria-labelledby', 'aria-describedby'].flatMap((k) => (ctl.getAttribute(k) ?? '').split(/\s+/)).map((id) => id && document.getElementById(id)).filter(Boolean);
    let around = big ? [] : by;
    if (isOption && !around.length) {
      for (let a = ctl.parentElement; a && !a.matches('.pane, main, body') && ![...a.querySelectorAll(PRESS)].some((x) => !ctl.contains(x)); a = a.parentElement) {
        if (a.innerText.trim() !== ctl.innerText?.trim()) { around = [a]; break; }
      }
      const named = [...document.querySelectorAll('.sub, h2, h3')].find((x) => x.textContent === ctl.getAttribute('aria-label') && ctl.closest('.group, section')?.contains(x));
      if (!around.length && named) around = [named];
    }
    const part = big ? [...n.children].find((c) => { const o = c.getBoundingClientRect(); return o.width > 0 && o.height > 0 && o.height < q.height - 8; }) : null;
    // Selects and fields draw their words themselves: their box counts.
    const text = [...words(part ?? ctl), ...around.flatMap(words)];
    places.push({ sel, big, isOption, named: around.length > 0, text, ctl: cut(plain(q), n), press: { x: Math.min(vw - 2, q.left + q.width / 2), y: Math.min(vh - 2, q.top + Math.min(q.height / 2, 200)) } });
    roots.push(ctl, ...around);
  }
  const free = (n) => !roots.some((r) => n.contains(r) || r.contains(n));
  // One control row can hold cited words in a sibling span: its .setting is around them, so it's out by `free` too.
  const others = [...document.querySelectorAll('.navi, .setting')].filter((n) => n.getBoundingClientRect().width > 0 && free(n)).flatMap((n) => words(n).slice(0, 1));
  const card = plain(document.querySelector('.bt-card').getBoundingClientRect());
  const hits = (b) => card.left < b.right && b.left < card.right && card.top < b.bottom && b.top < card.bottom;
  return {
    places, others: others.filter((o) => !hits(o)), rings: [...document.querySelectorAll('.bt-hole:not([hidden])')].map((x) => plain(x.getBoundingClientRect())),
    covered: places.flatMap((p) => [...p.text, ...(p.big || !p.ctl ? [] : [{ ...p.ctl, text: 'its control' }])].filter(hits).map((t) => `${p.sel}: "${t.text}"`)),
    page: document.querySelector('[aria-current="page"]')?.dataset.page ?? null,
    focus: document.activeElement?.dataset?.tour ?? document.activeElement?.tagName,
  };
}

const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ['--allow-file-access-from-files'] });
// How bright each box is painted, against the same box without the tour over it: 1 is untouched, under a half is dark.
const eye = await browser.newPage();
async function brightness(page, boxes) {
  if (!boxes.length) return [];
  const take = async () => (await page.screenshot()).toString('base64');
  const cover = (v) => page.evaluate((x) => { document.querySelector('.bt-root').style.opacity = x; }, v);
  const on = await take(); await cover('0'); const off = await take(); await cover('');
  return eye.evaluate(async ([a, b, list]) => {
    const px = async (d) => { const i = new Image(); i.src = `data:image/png;base64,${d}`; await i.decode(); const c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0); return g; };
    const [A, B] = [await px(a), await px(b)];
    const sum = (g, q) => { const x = Math.ceil(q.left), y = Math.ceil(q.top), d = g.getImageData(x, y, Math.max(1, Math.floor(q.right) - x), Math.max(1, Math.floor(q.bottom) - y)).data; let t = 0; for (let i = 0; i < d.length; i += 4) t += d[i] + d[i + 1] + d[i + 2]; return t; };
    return list.map((q) => sum(A, q) / Math.max(1, sum(B, q)));
  }, [on, off, boxes]);
}
// Everything wrong with what's lit on a step. at: { page: the page open before it, sent: the page's messages so far }.
async function wrong(page, step, at) {
  const out = [], sels = [step.target, ...(step.also ?? [])].filter(Boolean);
  const c = await page.evaluate(cited, sels);
  for (const p of c.places) {
    if (!p.ctl) out.push(`${p.sel} not in view`);
    if (p.isOption && !p.named) out.push(`${p.sel}: no words found that name it`);
    const box = p.big ? null : p.ctl && [p.ctl, ...p.text].reduce((a, b) => ({ left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) }));
    if (box && !c.rings.some((r) => r.left <= box.left + 1 && r.top <= box.top + 1 && r.right >= box.right - 1 && r.bottom >= box.bottom - 1)) out.push(`no ring around the whole of ${p.sel}`);
  }
  if (c.rings.length > c.places.length) out.push(`${c.rings.length} rings for ${c.places.length} places`);
  if (c.covered.length) out.push(`card over ${c.covered.join(', ')}`);
  const lit = c.places.flatMap((p) => p.text.map((t) => ({ ...t, sel: p.sel })));
  const b = await brightness(page, [...lit, ...c.others]);
  lit.forEach((t, i) => { if (b[i] < 0.95) out.push(`${t.sel}: "${t.text}" is dark (${b[i].toFixed(2)})`); });
  c.others.forEach((t, i) => { if (b[lit.length + i] > 0.6) out.push(`"${t.text}" is lit and not cited (${b[lit.length + i].toFixed(2)})`); });
  const want = step.page?.split(':')[0] ?? /^#nav-([\w-]+)$/.exec(step.target ?? '')?.[1] ?? at.page;
  if (want && c.page !== want) out.push(`page ${c.page} open, not ${want}`);
  if (c.focus !== 'next') out.push(`the focus is on ${c.focus}, not on Next`);
  // A real press on each cited place (its control, its words): nothing sent, no page changed, still on this step.
  const hands = T.steps.find((s) => s.n === step.n + 1)?.window === 'dashboard' && step.window !== 'dashboard';
  const before = at.sent.length;
  for (const p of c.places) {
    for (const q of [p.press, ...p.text.slice(0, 1).map((t) => ({ x: (t.left + t.right) / 2, y: (t.top + t.bottom) / 2 }))]) {
      const onCard = await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('.bt-card'), q);
      if (onCard) continue;
      const cursor = await page.evaluate(({ x, y }) => getComputedStyle(document.elementFromPoint(x, y)).cursor, q);
      const press = hands && step.target === '#head-expand' && p.sel === step.target;
      if ((cursor === 'pointer') !== press) out.push(`${p.sel}: cursor ${cursor}`);
      if (!press) await page.mouse.click(q.x, q.y);
    }
  }
  await page.waitForTimeout(30);
  const after = await page.evaluate(() => ({ n: Number(/\d+/.exec(document.querySelector('.bt-count')?.textContent)?.[0]), page: document.querySelector('[aria-current="page"]')?.dataset.page, focus: document.activeElement?.dataset?.tour }));
  if (at.sent.length > before) out.push(`a press on a lit place sent ${JSON.stringify(at.sent.slice(before))}`);
  if (after.n !== step.n || after.page !== c.page) out.push(`a press on a lit place went to step ${after.n}, page ${after.page}`);
  if (after.focus !== 'next') out.push('a press on the dimmed window took the focus off Next');
  at.page = c.page;
  return out;
}
// What a page sends, as its preview writes it to the console.
function sentBy(page) {
  const sent = [];
  page.on('console', (m) => { const x = /^\[preview\] would send (\{.*)$/.exec(m.text()); if (x) sent.push(JSON.parse(x[1])); });
  return sent;
}
const bad = [];
// BALU_TOUR_SHOTS=dir: one picture of each step per window and language (panel-pt-05.png, big-en-17.png).
const shots = process.env.BALU_TOUR_SHOTS;
let shot = 0;
if (shots) { process.umask(0o002); mkdirSync(shots, { recursive: true, mode: 0o2775 }); chmodSync(shots, 0o2775); }
const cardUp = (page) => page.waitForSelector('.bt-root:not([hidden]) .bt-card.bt-step [data-tour="next"]', { timeout: 5000 });
// The number the card says (every step is on in the previews, so it's the step's own).
const stepOn = (page) => page.evaluate(() => Number(/\d+/.exec(document.querySelector('.bt-count').textContent)?.[0]));
// Walks the steps on one page from the current card up to `until`, checking each. On with the mouse, or with Enter.
async function walk(page, label, until, name, { sent, enter = false }) {
  const at = { page: null, sent };
  for (let last = null; ;) {
    await cardUp(page);
    await page.waitForTimeout(400); // the card's 160 ms entrance and the rings' move
    const n = await stepOn(page);
    if (n === last) { bad.push(`${label} step ${n}: ${enter ? 'Enter' : 'Next'} didn't go on`); return; }
    last = n;
    const step = T.steps.find((s) => s.n === n);
    const p = await page.evaluate(problems, step?.target ?? null);
    if (shots && name) { const f = path.join(shots, `${name}-${String(n).padStart(2, '0')}.png`); await page.screenshot({ path: f }); chmodSync(f, 0o664); shot++; }
    p.push(...await wrong(page, step, at));
    if (p.length) bad.push(`${label} step ${n}: ${p.join('; ')}`);
    if (n >= until) return;
    if (enter) await page.keyboard.press('Enter'); else await page.click('.bt-step [data-tour="next"]');
    await page.waitForTimeout(150);
  }
}
const firstBig = Math.min(...T.steps.filter((s) => s.window === 'dashboard').map((s) => s.n));
const open = async (file, viewport) => { const page = await browser.newPage({ viewport }); const sent = sentBy(page); await page.goto(`${pathToFileURL(path.join(showcase, file.split('?')[0]))}?${file.split('?')[1]}`); return { page, sent }; };
const startPanel = async (lang) => { const o = await open(`panel/index.html?tour=welcome&lang=${lang}`, PANEL); await o.page.waitForSelector('[data-tour="start"]', { timeout: 10000 }); await o.page.click('[data-tour="start"]'); return o; };
try {
  for (const lang of ['pt', 'en']) {
    const { page: panel, sent } = await startPanel(lang);
    await walk(panel, `panel ${PANEL.width}x${PANEL.height} ${lang}`, firstBig - 1, `panel-${lang}`, { sent, enter: lang === 'en' });
    // The hand-over: a double click on the lit Expand button, or on Next, sends the same, once, and the panel steps aside.
    const how = lang === 'pt' ? 'the lit Expand button' : 'Next';
    sent.length = 0;
    const q = await panel.locator(lang === 'pt' ? '#head-expand' : '.bt-step [data-tour="next"]').boundingBox();
    await panel.mouse.dblclick(q.x + q.width / 2, q.y + q.height / 2, { delay: 40 });
    await panel.waitForTimeout(300);
    const got = JSON.stringify(sent);
    if (got !== JSON.stringify([{ type: 'tour', action: 'step', step: firstBig }, { type: 'dashboard', action: 'expand' }])) bad.push(`panel ${lang}: a double click on ${how} at step ${firstBig - 1} sent ${got}`);
    if (await panel.evaluate(() => !document.querySelector('.bt-root').hidden)) bad.push(`panel ${lang}: the tour is still up after the press on ${how}`);
    await panel.close();
    for (const [i, size] of BIG.entries()) {
      const { page: big, sent: bs } = await open(`dashboard/index.html?tour=${firstBig}&lang=${lang}`, size);
      await walk(big, `big ${size.width}x${size.height} ${lang}`, lastN, i === 0 ? `big-${lang}` : null, { sent: bs, enter: lang === 'en' });
      await big.close();
    }
  }
} finally { await browser.close(); }
if (shots) console.log(`tutorial-layout: ${shot} pictures in ${shots}`);
if (bad.length) console.log(bad.join('\n'));
assert.deepEqual(bad, [], 'the tour has steps with cut text, buttons out of reach, a cited place dark or covered, the wrong page open, or a press that got through');
console.log('tutorial-layout: ok');
