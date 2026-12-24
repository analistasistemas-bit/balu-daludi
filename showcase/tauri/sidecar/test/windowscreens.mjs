// The big window's pages in one language (window-screens-pt and window-screens-en), in a real Chrome on the page's sample
// data, at its usual size and at its smallest: nothing to click under 24px, no letter under 12px, no text under 4.5 of
// contrast, nothing past the window's edge. Then what the 1.3.0 plan asks of it: one thing to sort out at a time, with
// its button, and the AI before a permission; the voice turned on from here; Stop everything coral only with something to
// stop; examples that fill the field and send nothing; why Save is off; a request in line read whole with a click or a
// key; a fade while there's more below, over nothing that can be clicked; and very long numbers. Pictures: BALU_SHOTS=<folder>.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chrome } from './chromewindow.mjs';

const LANG = process.argv[1].match(/-(pt|en)\.test/)[1];
const PAGE = new URL('../../../dashboard/index.html', import.meta.url).href;
const browser = await chrome();
if (!browser) process.exit(0);
const T = {
  en: {
    none: ['Connect an AI so I can answer.', 'Connect'], out: ['Your Claude account signed out. Sign in again.', 'Sign in'], limit: ["I hit this AI's usage limit. It is back at 3:40 PM.", 'Change AI'],
    perms: { mic: ['The Microphone permission is missing.', 'Fix'], screen: ['The Screen recording permission is missing.', 'Fix'], files: ['The Your files permission is missing.', 'Fix'] },
    voice: 'Turn voice on', why: 'See why', idle: 'Nothing to save yet.', chart: 'Nothing in these 14 days yet.',
    home: ['What you ask shows up here.', 'Remind me in 10 minutes to stretch.', 'What is on my screen?'], chat: ['Type or speak. I answer here.', 'Sum up what is open on my screen.', 'Write an email asking for more time.'],
    big: ['12,345', '98.8M', '1.23M'],
  },
  pt: {
    none: ['Falta conectar uma IA para eu responder.', 'Conectar'], out: ['Sua conta do Claude saiu. Entre de novo.', 'Entrar'], limit: ['Cheguei ao limite de uso desta IA. Volta às 15:40.', 'Trocar IA'],
    perms: { mic: ['Falta a permissão de Microfone.', 'Resolver'], screen: ['Falta a permissão de Gravação da tela.', 'Resolver'], files: ['Falta a permissão de Seus arquivos.', 'Resolver'] },
    voice: 'Ligar a voz', why: 'Ver por quê', idle: 'Nada para salvar ainda.', chart: 'Nada nestes 14 dias ainda.',
    home: ['O que você pedir aparece aqui.', 'Me lembra em 10 minutos de alongar.', 'O que tem na minha tela?'], chat: ['Escreva ou fale. Eu respondo aqui.', 'Resume o que está aberto na minha tela.', 'Escreve um e-mail pedindo prazo maior.'],
    big: ['12.345', '98,8 mi', '1,23 mi'],
  },
}[LANG];

const checks = [], check = (name, f) => checks.push([name, f]);
const until = (page, f, arg) => page.waitForFunction(f, arg, { timeout: 15000 });
async function open(query, width = 1200, height = 760) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
  page.errors = []; page.on('pageerror', (e) => page.errors.push(e.message));
  await page.goto(`${PAGE}?lang=${LANG === 'pt' ? 'pt-BR' : 'en'}&${query}`);
  await page.waitForSelector('#nav-history');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  return page;
}
/** A message of the sidecar's, on top of the sample's state. */
const tell = (page, m) => page.evaluate((x) => (window.__told ?? window.__dashboard)(x), m);
/** The sample no longer answers a click on its own (limit-button.test.mjs has the real sidecar do it). */
const quiet = (page) => page.evaluate(() => { const told = window.__dashboard; window.__told = told; window.__dashboard = () => {}; });
const state = (page, more) => page.evaluate(([lang, x]) => (window.__told ?? window.__dashboard)({ kind: 'state', state: { name: 'Balu', look: 'jarvis', appLang: lang, status: { state: 'listening' }, voice: { on: true },
  providers: [{ id: 'anthropic', label: 'Anthropic', on: true, method: 'oauth' }], model: { provider: 'anthropic', id: 'x', name: 'X' }, permsMissing: [], ...x } }), [LANG === 'pt' ? 'pt-BR' : 'en', more]);
const sent = (page, type) => page.evaluate((t) => window.__sent.filter((m) => m.type === t), type);
const bar = (page, id) => page.evaluate((x) => { const b = document.getElementById(x); return b && b.getClientRects().length ? [b.querySelector('.notice-text').textContent, b.querySelector('button').textContent] : null; }, id);

// ---------- every page, measured ----------
const blank = await browser.newPage();
async function measure(page) {
  const bad = new Set();
  await page.evaluate(() => {
    const css = document.createElement('style'); css.id = 'bare';
    css.textContent = '* { -webkit-text-fill-color: transparent !important; text-shadow: none !important; caret-color: transparent !important; transition: none !important; animation: none !important; -webkit-mask-image: none !important; mask-image: none !important; } canvas { visibility: hidden !important; }';
    document.activeElement?.blur?.(); document.head.append(css);
  });
  for (let n = 0; n < 12; n++) {
    const now = await page.evaluate((k) => {
      let more = false;
      const rolls = [...document.querySelectorAll('#center, #center *, .live-col *, #nav, aside, aside *')].filter((e) => e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY));
      for (const e of rolls) { e.scrollTop = k * Math.max(60, e.clientHeight - 60); if (e.scrollTop + e.clientHeight < e.scrollHeight - 2) more = true; }
      const shown = (e) => e.getClientRects().length > 0 && e.checkVisibility() && !e.closest('.sr-only, [hidden]') && getComputedStyle(e).visibility !== 'hidden';
      const what = (e) => `${e.id ? `#${e.id}` : `${e.tagName.toLowerCase()}.${e.className}`} "${(e.textContent || e.placeholder || e.getAttribute('aria-label') || '').trim().slice(0, 40)}"`;
      const bad = [], lines = [];
      for (const e of document.querySelectorAll('button, a, input:not([type="file"]), select, textarea, summary, .md-link, [role="radio"], [role="switch"], [role="button"]')) {
        if (!shown(e)) continue;
        const r = e.getBoundingClientRect();
        if (r.width < 23.9 || r.height < 23.9) bad.push(`target ${Math.round(r.width)} x ${Math.round(r.height)}: ${what(e)}`);
        if (r.right > innerWidth + 1 || r.left < -1) bad.push(`off the window: ${what(e)}`);
      }
      if (document.documentElement.scrollWidth > innerWidth + 1) bad.push('scrolls sideways');
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let t = walk.nextNode(); t; t = walk.nextNode()) {
        const e = t.parentElement;
        if (!t.data.trim() || e.closest('script, style, svg, option') || !shown(e)) continue;
        const s = getComputedStyle(e), size = parseFloat(s.fontSize);
        if (size < 12) bad.push(`letters of ${size}px: ${what(e)}`);
        let dim = 1, box = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
        for (let p = e; p; p = p.parentElement) {
          const ps = getComputedStyle(p); dim *= +ps.opacity;
          if (ps.overflowX !== 'visible' || ps.overflowY !== 'visible') { const b = p.getBoundingClientRect(); box = { left: Math.max(box.left, b.left), top: Math.max(box.top, b.top), right: Math.min(box.right, b.right), bottom: Math.min(box.bottom, b.bottom) }; }
        }
        const range = document.createRange(); range.selectNodeContents(t);
        for (const r of range.getClientRects()) if (r.width >= 1 && r.top >= box.top - 1 && r.bottom <= box.bottom + 1 && r.left >= box.left - 1) lines.push({ x: r.left, y: r.top, w: Math.min(r.right, box.right) - r.left, h: r.height, color: s.color, dim, what: what(e) });
      }
      return { bad, lines, more };
    }, n);
    now.bad.forEach((b) => bad.add(b));
    const png = (await page.screenshot()).toString('base64');
    (await blank.evaluate(async ([src, items]) => {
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
    }, [png, now.lines])).forEach((r, i) => { if (r < 4.5) bad.add(`contrast ${r.toFixed(2)}: ${now.lines[i].what}`); });
    if (!now.more) break;
  }
  return [...bad];
}
const PAGES = ['page=home', 'page=home&empty&nobrain', 'page=home&noperm', 'page=home&many=1', 'page=chat', 'page=chat&empty', 'page=chat&empty&nobrain', 'page=chat&limit&voiceoff', 'page=chat&reviews=0&paused', 'page=history', 'page=history&empty', 'page=flows', 'page=flows&empty', 'page=files', 'page=files&empty', 'page=connections', 'page=connections&nokey', 'page=assistant'];
const SMALL = ['page=home&noperm', 'page=chat&limit&voiceoff', 'page=chat&empty', 'page=flows', 'page=connections', 'page=assistant'];
for (const [i, [query, w, h]] of [...PAGES.map((q) => [q, 1200, 760]), ...SMALL.map((q) => [q, 900, 600])].entries()) check(`${query}, ${w} x ${h}`, async () => {
  const page = await open(query, w, h);
  try {
    if (process.env.BALU_SHOTS) await page.screenshot({ path: path.join(process.env.BALU_SHOTS, `window-${LANG}-${String(i).padStart(2, '0')}.png`) });
    assert.deepEqual(await measure(page), []);
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); }
});

// ---------- what it says and does ----------
const on = (name, query, f, ...size) => check(name, async () => { const page = await open(query, ...size); try { await f(page); assert.deepEqual(page.errors, []); } finally { await page.close(); } });

on('one thing to sort out at a time: the AI, its limit, then a permission', 'page=home&reviews=0', async (page) => {
  assert.equal(await bar(page, 'home-notice'), null, 'nothing to sort out');
  await quiet(page);
  const all = ['screen', 'mic', 'files'], off = [{ id: 'anthropic', label: 'Anthropic', on: false, method: 'oauth' }];
  await state(page, { providers: off, model: null, permsMissing: all }); await tell(page, { kind: 'limit', text: T.limit[0] });
  const says = [];
  for (const more of [{ providers: off, model: null, permsMissing: all }, { providers: off, permsMissing: all }, { permsMissing: all }]) {
    await state(page, more); says.push(await bar(page, 'home-notice'));
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('.notice-bar')].filter((b) => b.getClientRects().length).length), 1, 'one line');
    await page.click('#home-notice button');
  }
  await tell(page, { kind: 'limit', text: null });
  for (const permsMissing of [all, ['screen', 'files'], ['files']]) { await state(page, { permsMissing }); says.push(await bar(page, 'home-notice')); await page.click('#home-notice button'); }
  assert.deepEqual(says, [T.none, T.out, T.limit, T.perms.mic, T.perms.screen, T.perms.files]);
  assert.deepEqual(await sent(page, 'fix'), [{ what: 'account' }, { what: 'account' }, { what: 'ai' }, { what: 'permission', id: 'mic' }, { what: 'permission', id: 'screen' }, { what: 'permission', id: 'files' }].map((m) => ({ type: 'fix', ...m, via: 'click' })));
  // With the voice off by them, no microphone is missing. All sorted: it goes on its own.
  await state(page, { permsMissing: ['mic'], voice: { on: false }, status: { state: 'off' } }); assert.equal(await bar(page, 'home-notice'), null);
  await state(page, {}); assert.equal(await bar(page, 'home-notice'), null);
});
on('the same numbers again: the button under the mouse stays', 'page=home&noperm&reviews=0', async (page) => {
  await page.evaluate(() => { window.was = document.querySelector('#home-notice button'); });
  await page.evaluate(() => window.dispatchEvent(new Event('focus'))); await page.waitForTimeout(400);
  assert.ok((await sent(page, 'home_get')).length > 0, 'looked at again on coming back');
  assert.ok(await page.evaluate(() => window.was === document.querySelector('#home-notice button')));
});
on('in Conversation: the limit over the field, a missing AI while it is empty', 'page=chat&limit&noperm', async (page) => {
  assert.deepEqual(await bar(page, 'chat-notice'), T.limit);
  assert.ok(await page.evaluate(() => { const s = document.getElementById('chat-scroll'); return s.scrollHeight - s.scrollTop - s.clientHeight < 3; }), 'the last message stays in view');
  await tell(page, { kind: 'limit', text: null });
  assert.equal(await bar(page, 'chat-notice'), null, 'a permission is said on Home');
  await tell(page, { kind: 'chat', id: 'x', items: [] }); await state(page, { providers: [], model: null });
  assert.deepEqual(await bar(page, 'chat-none'), T.none);
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('.start-ask')].filter((b) => b.getClientRects().length).length), 0, 'no examples that nothing would answer');
});
on('voice off: a button for it; a missing microphone is not "listening"', 'page=home&voiceoff&reviews=0', async (page) => {
  const see = () => page.evaluate(() => { const v = document.getElementById('voice-fix'), m = document.getElementById('mic-pause'); return [v && v.getClientRects().length ? v.textContent : null, m.getClientRects().length > 0]; });
  assert.deepEqual(await see(), [T.voice, false]);
  await quiet(page);
  await page.click('#voice-fix');
  await state(page, { permsMissing: ['mic'] }); assert.deepEqual(await see(), [T.why, false], 'on, and nothing heard');
  await page.click('#voice-fix');
  await state(page, {}); assert.deepEqual(await see(), [null, true]);
  assert.deepEqual((await sent(page, 'fix')).map((m) => [m.what, m.via]), [['voice', 'click'], ['listening', 'click']]);
});
on('Stop everything: an outline at rest, coral with something to stop, the same place', 'page=home&empty&reviews=0', async (page) => {
  const see = () => page.evaluate(() => { const b = document.getElementById('stop'), s = getComputedStyle(b), r = b.getBoundingClientRect(); return { fill: s.backgroundColor, off: b.disabled, at: [r.x, r.y, r.width, r.height] }; });
  await tell(page, { kind: 'now', text: null }); await page.mouse.move(5, 5);
  const rest = await see();
  assert.equal(rest.fill, 'rgba(0, 0, 0, 0)'); assert.equal(rest.off, false, 'it still pauses listening');
  await tell(page, { kind: 'now', text: 'x' }); await until(page, () => getComputedStyle(document.getElementById('stop')).backgroundColor === 'rgb(242, 120, 90)');
  assert.deepEqual((await see()).at, rest.at);
  await tell(page, { kind: 'now', text: null }); await page.waitForTimeout(900);
  assert.equal((await see()).fill, rest.fill, 'back within a second');
  await state(page, { status: { state: 'controlling' } }); await page.waitForTimeout(300); assert.equal((await see()).fill, 'rgb(242, 120, 90)');
});
on('nothing yet: two examples that fill the field and send nothing', 'page=home&empty&reviews=0', async (page) => {
  const see = () => page.evaluate(() => [...document.querySelectorAll('.start-line, .start-ask')].filter((e) => e.getClientRects().length).map((e) => e.textContent));
  const field = () => page.evaluate(() => { const i = document.getElementById('chat-input'); return [i.value, document.activeElement === i]; });
  assert.deepEqual(await see(), T.home);
  assert.equal(await page.evaluate(() => document.getElementById('chart-empty').textContent), T.chart);
  await page.click('.start-ask >> nth=1');
  assert.deepEqual(await field(), [T.home[2], true]);
  assert.deepEqual(await see(), T.chat);
  await page.click('.start-ask >> nth=0'); assert.deepEqual(await field(), [T.chat[1], true], 'an example gives way to another');
  await page.fill('#chat-input', 'ab'); await page.click('.start-ask >> nth=1');
  assert.deepEqual(await field(), [`ab\n${T.chat[2]}`, true], 'what you wrote stays');
  assert.deepEqual(await sent(page, 'chat_send'), [], 'nothing sent');
});
on('Save and Discard say why they are off', 'page=assistant&reviews=0', async (page) => {
  const see = () => page.evaluate(() => ['as-save', 'as-discard'].map((id) => { const b = document.getElementById(id); return [b.disabled, b.title]; }));
  assert.deepEqual(await see(), [[true, T.idle], [true, T.idle]]);
  await page.click('#as-greet'); assert.deepEqual(await see(), [[false, ''], [false, '']]);
});
on('a request in line is read whole with a click, Enter or Space, and answers nothing', 'page=home&many=1', async (page) => {
  const see = () => page.evaluate(() => { const r = document.querySelector('.mini-row'), w = r.querySelector('.mini-what'); return [r.getAttribute('role'), r.getAttribute('aria-expanded'), w.scrollHeight <= w.clientHeight + 1]; });
  assert.deepEqual(await see(), ['button', 'false', false]);
  await page.click('.mini-row'); assert.deepEqual(await see(), ['button', 'true', true]);
  await page.click('.mini-row'); assert.deepEqual(await see(), ['button', 'false', false]);
  await page.focus('.mini-row');
  await page.keyboard.press('Enter'); assert.deepEqual(await see(), ['button', 'true', true]);
  await page.keyboard.press('Space'); assert.deepEqual(await see(), ['button', 'false', false]);
  assert.deepEqual(await sent(page, 'answer'), []);
});
on('more below: a fade that goes at the end, over nothing to click', 'page=assistant', async (page) => {
  const see = () => page.evaluate(() => { const c = document.getElementById('center'); return [c.scrollHeight > c.clientHeight + 4, c.classList.contains('has-more'), getComputedStyle(c).maskImage !== 'none']; });
  assert.deepEqual(await see(), [true, true, true]);
  const hit = await page.evaluate(() => { const r = document.getElementById('center').getBoundingClientRect(); return !!document.elementFromPoint(r.left + r.width / 2, r.bottom - 6)?.closest('#center'); });
  assert.ok(hit, 'the page itself is under the fade');
  await page.evaluate(() => { const c = document.getElementById('center'); c.scrollTop = c.scrollHeight; });
  await until(page, () => !document.getElementById('center').classList.contains('has-more'));
  assert.deepEqual(await see(), [true, false, false]);
}, 900, 600);
on('very long numbers: short on the page, whole on hover and to a screen reader', 'page=home&reviews=0', async (page) => {
  const days = Array.from({ length: 14 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - 13 + i); return { date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, voice: 98765432 - i, text: 1234567 }; });
  for (const [width, height] of [[1200, 760], [900, 600]]) {
    await page.setViewportSize({ width, height });
    await tell(page, { type: 'home', name: 'Ana', totals: { conversations: 12345, messages: 98765432, approved: 1234567 }, days, since: 1 });
    await page.waitForTimeout(100);
    const got = await page.evaluate(() => {
      const box = (n) => { const r = document.createRange(); r.selectNodeContents(n); const b = r.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; };
      const card = document.getElementById('home-chart'), c = card.getBoundingClientRect();
      return { stats: [...document.querySelectorAll('.stat-n')].map((n) => n.textContent.replace(/\s/g, ' ')), titles: [...document.querySelectorAll('.stat-n')].map((n) => n.title.replace(/\D/g, '')),
        whole: [...document.querySelectorAll('.stat')].every((s) => { const n = box(s.querySelector('.stat-n')), b = s.getBoundingClientRect(); return n.r <= b.right - 8 && n.l >= b.left; }),
        hint: card.querySelector('.card-hint').getBoundingClientRect().bottom, axis: [...card.querySelectorAll('.chart-axis span')].map(box), left: c.left, right: c.right,
        cols: [...card.querySelectorAll('.col')].map((x) => ({ ...box(x.querySelector('.col-n')), bar: x.querySelector('.bar').getBoundingClientRect().top, title: x.title.replace(/[.,]/g, '') })), cell: card.querySelector('#chart-table tbody td').textContent.replace(/\D/g, '') };
    });
    assert.deepEqual([got.stats, got.titles, got.whole], [T.big, ['', '98765432', '1234567'], true], `${width}`);
    got.cols.forEach((c, i) => { assert.ok(c.b <= c.bar && c.t >= got.hint && c.r <= got.right && (!i || c.l >= got.cols[i - 1].r - 6), `${width}: the number of day ${i} touches something`); assert.ok(c.title.includes(String(98765432 - i)), c.title); });
    assert.ok(got.axis.every((a) => a.l >= got.left + 4 && a.r <= got.cols[0].l), `${width}: the scale in the card`);
    assert.equal(got.cell, '98765432');
  }
});

const failed = [], only = process.argv.slice(2).join(' '), run = checks.filter(([name]) => name.includes(only));
for (let i = 0; i < run.length; i += 3) await Promise.all(run.slice(i, i + 3).map(async ([name, f]) => {
  try { await f(); console.log(`ok   ${name}`); } catch (e) { failed.push(name); console.error(`FAIL ${name}\n     ${String(e.stack).split('\n').slice(0, 40).join('\n     ')}`); }
}));
await browser.close();
if (failed.length) { console.error(`window-screens-${LANG}: ${failed.length} failed`); process.exit(1); }
console.log(`window-screens-${LANG}.test.mjs passed`);
process.exit(0);
