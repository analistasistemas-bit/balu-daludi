// Every page of the panel in its own window (560 x 560) and in a narrow one (420 px), in one language (panel-screens-pt
// and panel-screens-en), in a real Chrome on the page's sample data: nothing to click under 24px, no letter under 12px,
// no text under 4.5 of contrast, nothing cut short but a list row that opens to its whole text, nothing over its
// neighbour or off the window, one green button at most. Then what the 1.3.0 plan asks of the words that were cut: a
// long row opens and closes, and a page with more under its edge says so until the end. Pictures: BALU_SHOTS=<folder>.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chrome } from './chromewindow.mjs';

const LANG = process.argv[1].match(/-(pt|en)\.test/)[1];
const PAGE = new URL('../../../panel/index.html', import.meta.url).href;
const browser = await chrome();
if (!browser) process.exit(0);
const failed = [], todo = [];
const one = async (name, f) => { try { await f(); console.log(`ok   ${name}`); } catch (e) { failed.push(name); console.error(`FAIL ${name}\n     ${String(e.message).split('\n').slice(0, 14).join('\n     ')}`); } };
const check = (name, f) => todo.push(() => one(name, f));
/** The panel on that sample, its fonts in and its rows drawn. */
async function open(query, width = 560) {
  const page = await browser.newPage({ viewport: { width, height: 560 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(30000);
  page.errors = []; page.on('pageerror', (e) => page.errors.push(e.message));
  await page.addInitScript(() => { // the preview's state, kept to send it again with something changed
    let f; Object.defineProperty(window, '__panel', { configurable: true, get: () => f && ((m) => { if (m?.kind === 'state') window.__last = m.state; return f(m); }), set: (v) => { f = v; } });
  });
  await page.goto(`${PAGE}?lang=${LANG === 'pt' ? 'pt-BR' : 'en'}&${query}`);
  await page.waitForFunction(() => document.querySelector('.pane:not([hidden])')?.childElementCount && !document.querySelector('.frame.shut'));
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => dispatchEvent(new Event('resize'))); // drawn again in its own fonts
  await page.waitForTimeout(500);
  return page;
}

// What's too small, too faint, cut or on top of something else, all the way down the page. Colours come from the
// picture itself: the page without its letters, looked at where each line of text is, against the text's own colour.
const blank = await browser.newPage();
async function measure(page) {
  const now = await page.evaluate(() => {
    const css = document.createElement('style'); css.id = 'bare';
    css.textContent = '* { -webkit-text-fill-color: transparent !important; text-shadow: none !important; caret-color: transparent !important; transition: none !important; animation: none !important; } .pane, .pagebox { -webkit-mask: none !important; mask: none !important; } canvas, #saying { visibility: hidden !important; }';
    const shown = (e) => e.getClientRects().length > 0 && !e.closest('.sr-only, [hidden]') && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.arm:not([aria-pressed="true"]) > .yes, .ibtn:not([aria-pressed="true"]) > .yes');
    const what = (e) => `${e.id ? `#${e.id}` : `${e.tagName.toLowerCase()}.${e.className}`} "${(e.textContent || e.placeholder || e.getAttribute('aria-label') || '').trim().slice(0, 40)}"`;
    const bad = [], lines = [];
    const nav = document.querySelector('.nav'), foot = nav.getBoundingClientRect().bottom; // the sidebar's names scroll in a low window
    const pane = [...document.querySelectorAll('.pane')].find((p) => !p.hidden), box = pane.classList.contains('paged') ? pane.querySelector('.pagebox') : pane;
    const clicks = [...document.querySelectorAll('button, a, input, select, [role="radio"], [role="switch"], [role="button"]')].filter(shown);
    for (const e of clicks) {
      const r = (e.matches('input:not([type="range"]), select') ? e.closest('.field') ?? e : e).getBoundingClientRect();
      if (r.width < 23.9 || (r.height < 23.9 && !e.closest('.item'))) bad.push(`target ${Math.round(r.width)} x ${Math.round(r.height)}: ${what(e)}`);
      if (r.left < -1 || r.right > innerWidth + 1) bad.push(`off the window: ${what(e)}`);
    }
    for (const n of [pane, box]) if (n.scrollWidth > n.clientWidth + 1) bad.push(`scrolls sideways: ${n.scrollWidth} in ${n.clientWidth}`);
    if (pane !== box && pane.scrollHeight > pane.clientHeight + 1) bad.push(`the page is taller than its room: ${pane.scrollHeight} in ${pane.clientHeight}`);
    const green = [...document.querySelectorAll('.btn.primary')].filter((b) => shown(b) && !b.disabled);
    if (green.length > 1) bad.push(`${green.length} green buttons: ${green.map(what).join(', ')}`);
    const top = box.scrollTop, room = box.getBoundingClientRect(), boxes = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const e = n.parentElement;
      if (!n.data.trim() || e.closest('script, style, svg, option, canvas, #saying') || !shown(e)) continue;
      const s = getComputedStyle(e), size = parseFloat(s.fontSize), inside = box.contains(e);
      if (size < 12) bad.push(`letters of ${size}px: ${what(e)}`);
      const opens = e.closest('.item [aria-expanded]');
      for (let p = e; p && p !== box && p !== nav && p !== document.body; p = p.parentElement) {
        const ps = getComputedStyle(p);
        if ((ps.overflowX === 'visible' && ps.overflowY === 'visible') || (opens && opens.contains(p))) continue;
        if (p.scrollWidth > p.clientWidth + 1 || p.scrollHeight > p.clientHeight + 1) { bad.push(`cut: ${what(p)}`); break; }
      }
      let clip = null; for (let p = e; p && p !== box; p = p.parentElement) if (opens?.contains(p)) clip = opens.getBoundingClientRect();
      const range = document.createRange(); range.selectNodeContents(n);
      let dim = 1; for (let p = e; p; p = p.parentElement) dim *= +getComputedStyle(p).opacity;
      for (const r of range.getClientRects()) {
        if (r.width < 1 || (nav.contains(e) && r.bottom > foot) || (clip && r.top > clip.bottom - 4)) continue;
        if (r.left < -1 || r.right > innerWidth + 1) bad.push(`off the window: ${what(e)}`);
        boxes.push({ e, r });
        lines.push({ in: inside, x: r.left, y: r.top + (inside ? top : 0), w: r.width, h: r.height, color: s.color, dim, what: what(e) });
      }
    }
    // Two different words in the same place.
    for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) {
      if (a.e.contains(b.e) || b.e.contains(a.e) || box.contains(a.e) !== box.contains(b.e)) continue;
      if (Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 2 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 5) bad.push(`on top of each other: ${what(a.e)} and ${what(b.e)}`);
    }
    for (const e of document.querySelectorAll('input:not([type="range"])')) if (shown(e)) {
      const r = e.getBoundingClientRect(), s = getComputedStyle(e, e.value ? null : '::placeholder'), inside = box.contains(e);
      if (parseFloat(getComputedStyle(e).fontSize) < 12) bad.push(`letters of ${getComputedStyle(e).fontSize}: ${what(e)}`);
      lines.push({ in: inside, x: r.left, y: r.top + (inside ? top : 0), w: Math.min(r.width, 60), h: r.height, color: s.color, dim: +s.opacity, what: what(e) });
    }
    document.head.append(css); document.activeElement?.blur?.();
    window.scroller = box;
    return { bad, lines, top: room.top, bottom: Math.min(room.bottom, innerHeight), room: box.clientHeight };
  });
  const left = new Set(now.lines);
  for (let y = 0; left.size; y += Math.max(40, now.room - 60)) {
    const scrolled = await page.evaluate((t) => { window.scroller.scrollTop = t; return window.scroller.scrollTop; }, y);
    await page.waitForTimeout(60);
    const here = [...left].map((l) => ({ l, y: l.y - (l.in ? scrolled : 0) })).filter(({ l, y: t }) => !l.in || (t >= now.top - 1 && t + l.h <= now.bottom + 1));
    const png = (await page.screenshot()).toString('base64');
    const ratios = await blank.evaluate(async ([src, items]) => {
      const img = new Image(); img.src = `data:image/png;base64,${src}`; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
      const px = g.getImageData(0, 0, c.width, c.height).data;
      const lum = (rgb) => { const [r, gr, b] = rgb.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * gr + 0.0722 * b; };
      return items.map((it) => {
        const [r, gr, b, a = 1] = it.color.match(/[\d.]+/g).map(Number), alpha = a * it.dim, all = [];
        for (let i = 1; i < 12; i++) for (let j = 1; j < 5; j++) {
          const x = Math.round(it.x + (it.w * i) / 12), y = Math.round(it.y + (it.h * j) / 5), o = (y * c.width + x) * 4;
          if (x < 0 || y < 0 || x >= c.width || y >= c.height) continue;
          const bg = [px[o], px[o + 1], px[o + 2]], fg = [r, gr, b].map((v, k) => v * alpha + bg[k] * (1 - alpha)), [hi, lo] = [lum(fg), lum(bg)].sort((m, n) => n - m);
          all.push((hi + 0.05) / (lo + 0.05));
        }
        return all.sort((m, n) => m - n)[Math.floor(all.length / 10)] ?? 99;
      });
    }, [png, here.map(({ l, y: t }) => ({ ...l, y: t }))]);
    here.forEach(({ l }, i) => { left.delete(l); if (ratios[i] < 4.5) now.bad.push(`contrast ${ratios[i].toFixed(2)}: ${l.what}`); });
    if (scrolled < y) { for (const l of left) now.bad.push(`never seen whole: ${l.what}`); break; }
  }
  await page.evaluate(() => { document.getElementById('bare').remove(); window.scroller.scrollTop = 0; });
  return [...new Set(now.bad)];
}

// ---------- every page, measured ----------
const click = (sel) => async (page) => { await page.click(sel); await page.waitForTimeout(400); };
const say = (text, copy) => (page) => page.evaluate(([t, c]) => window.__panel({ kind: 'note', text: t, bad: true, copy: c }), [text, copy]);
const LONG = LANG === 'pt' ? 'Não consegui falar com o serviço agora. Tente de novo daqui a pouco, ou escolha outra IA em Modelo.' : "I couldn't reach the service just now. Try again in a moment, or pick another AI in Model.";
const SCREENS = [
  ['home', 'tab=home&updates=on'], ['home, many', 'tab=home&many=1'], ['home, empty', 'tab=home&empty=1'], ['home, a note', 'tab=home', say(LONG, true)],
  ['home, no AI', 'tab=home&noai&empty=1'], ['home, signed out', 'tab=home&signedout'], ['home, at its limit', 'tab=home&limit'], ['home, a permission missing', 'tab=home&perms=accessibility,files'], ['home, teaching needs it', 'tab=home&perms=screen&teach=screen'],
  ['paused', 'tab=home&paused'], ['voice off', 'tab=home&voiceoff'], ['the microphone stopped', 'tab=home&gone'],
  ['memory', 'tab=memory&many=1'], ['memory, empty', 'tab=memory&empty=1'], ['commitments', 'tab=memory&mtab=commits&many=1'],
  ['skills', 'tab=skills&many=1'], ['skills, empty and no AI', 'tab=skills&noai&empty=1'], ['routines', 'tab=routines&many=1'], ['routines, empty', 'tab=routines&empty=1'], ['connections', 'tab=connections'],
  ['model', 'tab=model'], ['model, no AI', 'tab=default&noai'], ['accounts', 'tab=accounts'], ['advanced', 'tab=advanced'], ['advanced, no AI', 'tab=advanced&noai'], ['AI per task', 'tab=hybrid'], ['helpers', 'tab=subagents'], ['backup AI', 'tab=backups'],
  ['looks', 'tab=appearance'], ['size', 'tab=appearance', click('.tab:nth-child(2)')],
  ['speaking', 'tab=speaking&live'], ['speaking, no credit', 'tab=speaking&fishfree'], ['speaking, Gemini', 'tab=speaking&tts=gemini'], ['speaking, VoiceStudio empty', 'tab=speaking&studio=empty'], ['speaking, ElevenLabs with no key', 'tab=speaking&eleven=nokey'], ['speaking, ElevenLabs refused', 'tab=speaking&eleven=permission'], ['speaking, VoiceStudio off', 'tab=speaking&studio=off'],
  ['listening', 'tab=listening&perms=mic&voiceoff'], ['hands free', 'tab=listening&gone', click('.tab:nth-child(2)')], ['shortcuts', 'tab=shortcuts'], ['general', 'tab=general'], ['second brain', 'tab=secondbrain'], ["what's new", 'tab=whatsnew'],
];
for (const [i, [name, query, act]] of SCREENS.entries()) {
  check(`${LANG}: ${name}`, async () => {
    const page = await open(query), bad = [];
    try {
      await act?.(page);
      for (const width of [560, 420]) {
        if (width === 420) { await page.setViewportSize({ width, height: 560 }); await page.waitForTimeout(500); }
        if (process.env.BALU_SHOTS) await page.screenshot({ path: path.join(process.env.BALU_SHOTS, `panel-${LANG}-${String(i).padStart(2, '0')}-${width}.png`) });
        bad.push(...(await measure(page)).map((x) => `${width}px: ${x}`));
      }
      assert.deepEqual(bad, []);
      assert.deepEqual(page.errors, []);
    } finally { await page.close(); }
  });
}

// ---------- what was cut can be read ----------
const on = (name, query, f, width) => check(`${LANG}: ${name}`, async () => { const page = await open(query, width); try { await f(page); assert.deepEqual(page.errors, []); } finally { await page.close(); } });
on('a long row opens to its whole text, with the mouse and the keyboard', 'tab=skills', async (page) => {
  const row = page.locator('.pane:not([hidden]) .item [aria-expanded]').first();
  const cut = () => row.evaluate((n) => n.scrollHeight > n.clientHeight + 1);
  assert.equal(await row.getAttribute('aria-expanded'), 'false');
  assert.ok(await cut(), 'only one with more to read opens');
  await row.click();
  assert.equal(await row.getAttribute('aria-expanded'), 'true');
  assert.ok(!(await cut()), 'all of it');
  await page.keyboard.press('Enter');
  assert.equal(await row.getAttribute('aria-expanded'), 'false', 'the keyboard is still on it, and closes it');
  await page.keyboard.press(' ');
  assert.equal(await row.getAttribute('aria-expanded'), 'true');
});
// When it's due and how it last went show whatever the length of the name, a job's as much as a commitment's.
for (const width of [560, 420]) for (const [name, query, long] of [['a scheduled job', 'tab=routines', ['jobs', 'title', 'Resumo '.repeat(8)]], ['a commitment', 'tab=memory&mtab=commits', ['commitments', 'text', 'Ligar para o dentista '.repeat(12)]]])
  on(`${width}px: ${name} says when it's due and how it went`, query, async (page) => {
    const out = () => page.evaluate(() => [...document.querySelectorAll('.pane:not([hidden]) .item .text')].flatMap((t) => [...t.querySelectorAll('small')].filter((n) => n.getBoundingClientRect().top > t.getBoundingClientRect().bottom - 8).map((n) => n.textContent)));
    assert.deepEqual(await out(), []);
    await page.evaluate(([list, field, value]) => { window.__last[list][0][field] = value; window.__panel({ kind: 'state', state: window.__last }); }, long);
    assert.ok((await page.locator('.pane:not([hidden]) .item .text').first().innerText()).includes(long[2].slice(0, 20)));
    assert.deepEqual(await out(), [], 'with a long name');
  }, width);
on('a row that fits has nothing to open', 'tab=memory', async (page) => assert.equal(await page.locator('.pane:not([hidden]) .item [aria-expanded]').count(), 0));
const fades = (page) => page.evaluate(() => { const p = [...document.querySelectorAll('.pane')].find((x) => !x.hidden); return [p, ...p.querySelectorAll('.pagebox')].some((n) => !['', 'none'].includes(getComputedStyle(n).maskImage)); });
for (const tab of ['general', 'shortcuts', 'secondbrain']) on(`${tab}: the foot fades while there's more, never at the end, and never takes a click`, `tab=${tab}`, async (page) => {
  assert.ok(await fades(page), 'more below');
  const hit = await page.evaluate(() => { const p = [...document.querySelectorAll('.pane')].find((x) => !x.hidden), r = p.getBoundingClientRect(); return p.contains(document.elementFromPoint(r.left + r.width / 2, Math.min(r.bottom, innerHeight) - 6)); });
  assert.ok(hit, 'what is under the fade takes the click');
  await page.evaluate(() => { const p = [...document.querySelectorAll('.pane')].find((x) => !x.hidden); p.scrollTop = p.scrollHeight; });
  await page.waitForTimeout(150);
  assert.ok(!(await fades(page)), 'the end is in view');
});
for (const q of ['tab=home&empty=1', 'tab=advanced', 'tab=model']) on(`${q}: a short page never fades`, q, async (page) => assert.ok(!(await fades(page))));

// A few at a time: each mostly waits for its own page.
await Promise.all([1, 2, 3, 4].map(async () => { for (let f = todo.shift(); f; f = todo.shift()) await f(); }));
await browser.close();
assert.deepEqual(failed, []);
console.log(`panel-screens-${LANG} passed`);
