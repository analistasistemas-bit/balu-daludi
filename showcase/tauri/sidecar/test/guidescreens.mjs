// Every screen of the setup guide in its own window (780 x 540), in one language (guide-screens-pt and
// guide-screens-en), in a real Chrome on the page's
// sample data: nothing to click under 24px, no letter under 12px, no text under 4.5 of contrast, no reason, privacy line
// or option name cut short, nothing to scroll to sideways, one green button at most. Then what the 1.3.0 plan asks of
// each: permissions that never hold anyone (which are missing, "Do it later", denied not like never asked), what's being
// downloaded and a failure with a button, the first talk's field right under its question and no such step without an
// AI, the eight looks drawn, and Live's keys said as a tap. Pictures: BALU_SHOTS=<folder>.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chrome } from './chromewindow.mjs';

const LANG = process.argv[1].match(/-(pt|en)\.test/)[1];
const PAGE = new URL('../../../onboarding/index.html', import.meta.url).href;
const browser = await chrome();
if (!browser) process.exit(0);
const LOOKS = ['Balu', 'Hexa', 'Anel', 'Bit', 'Tuba', 'Mangue', 'Órbita', 'Holo'];
const T = {
  en: {
    open: 'I live on your screen, help with your work and keep you on track. It takes a few steps, and what is not essential can wait.',
    lead: 'Each permission is for one thing. You can change it later.', mic: 'To hear you. With the wake word on, it stays open waiting for my name.',
    names: ['Microphone', 'Screen recording', 'Control apps', 'Your files'], missing: (l) => `Missing: ${l}. You can go on and do it later.`, later: 'Do it later',
    allow: 'Allow', done: 'Done', denied: 'Denied', settings: 'Open Mac Settings', waiting: 'Waiting for the Mac…', reopen: 'Reopen',
    kinds: 'Classic: you speak, I answer. Live: voice chat in real time.', text: 'I answer in writing. You can turn the voice on whenever you like.', textOnly: 'Text only',
    loading: /^Downloading Claude Code, the program that links me to your Claude account: \d+% \(\d+ of 140 MB\)$/, short: 'Downloading Claude Code…', failed: 'I could not download it. Check the internet.', again: 'Try again',
    brain: 'No AI connected yet', ask: 'Personalize now or later?', now: 'Now', after: 'Later', talk: 'Hold to talk to me', call: 'Tap to start a call, again to hang up',
  },
  pt: {
    open: 'Eu vivo na sua tela, ajudo no seu trabalho e mantenho você no rumo. São poucos passos, e o que não for essencial pode ficar para depois.',
    lead: 'Cada permissão serve para uma coisa. Você pode mudar depois.', mic: 'Para ouvir você. Com a palavra de ativação ligada, ele fica aberto esperando o meu nome.',
    names: ['Microfone', 'Gravação da tela', 'Controlar apps', 'Seus arquivos'], missing: (l) => `Falta: ${l}. Dá para continuar e fazer depois.`, later: 'Fazer depois',
    allow: 'Permitir', done: 'Pronto', denied: 'Negada', settings: 'Abrir Ajustes do Mac', waiting: 'Esperando o Mac…', reopen: 'Reabrir',
    kinds: 'Clássico: você fala, eu respondo. Ao vivo: conversa por voz em tempo real.', text: 'Eu respondo por escrito. Você pode ligar a voz quando quiser.', textOnly: 'Só texto',
    loading: /^Baixando o Claude Code, o programa que me liga à sua conta do Claude: \d+% \(\d+ de 140 MB\)$/, short: 'Baixando o Claude Code…', failed: 'Não consegui baixar. Confira a internet.', again: 'Tentar de novo',
    brain: 'Ainda falta conectar uma IA', ask: 'Personalizar agora ou depois?', now: 'Agora', after: 'Depois', talk: 'Segure para falar comigo', call: 'Toque para abrir a chamada, de novo para encerrar',
  },
};
const failed = [], todo = [];
const check = (name, f) => todo.push(() => one(name, f));
const one = async (name, f) => { try { await f(); console.log(`ok   ${name}`); } catch (e) { failed.push(name); console.error(`FAIL ${name}\n     ${String(e.message).split('\n').slice(0, 14).join('\n     ')}`); } };
/** The guide on that step, its fonts in and its first beat over. */
async function open(lang, step, query = '') {
  const page = await browser.newPage({ viewport: { width: 780, height: 540 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(30000);
  page.errors = []; page.on('pageerror', (e) => page.errors.push(e.message));
  await page.goto(`${PAGE}?lang=${lang}&step=${step}${query ? `&${query}` : ''}`);
  await page.waitForFunction(() => [...document.querySelectorAll('.step')].filter((s) => !s.hidden).length === 1 && document.querySelector('#progress li'));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1100);
  return page;
}
const words = (page, sel) => page.evaluate((s) => document.querySelector(s)?.textContent.replace(/\s+/g, ' ').trim() ?? null, sel);
const seen = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return !!e && e.getClientRects().length > 0; }, sel);
const at = (page) => page.evaluate(() => [...document.querySelectorAll('.step')].filter((s) => !s.hidden).map((s) => s.id.slice(5)).join());

// What's too small, too faint or cut on the page as it is. Colours come from the picture itself: the page without its
// letters, looked at where each line of text is, against the text's own colour.
const blank = await browser.newPage();
async function measure(page) {
  const now = await page.evaluate(() => {
    const css = document.createElement('style'); css.id = 'bare';
    css.textContent = '* { -webkit-text-fill-color: transparent !important; text-shadow: none !important; caret-color: transparent !important; transition: none !important; animation: none !important; } .step { -webkit-mask-image: none !important; mask-image: none !important; } #more, .stage, #jarvis, #pen-demo, #quip, #quip-tail { visibility: hidden !important; }';
    const shown = (e) => e.getClientRects().length > 0 && !e.closest('.sr-only, [hidden]') && getComputedStyle(e).visibility !== 'hidden';
    const what = (e) => `${e.id ? `#${e.id}` : `${e.tagName.toLowerCase()}.${e.className}`} "${(e.textContent || e.placeholder || e.getAttribute('aria-label') || '').trim().slice(0, 40)}"`;
    const bad = [], lines = [];
    const step = [...document.querySelectorAll('.step')].find((s) => !s.hidden);
    for (const e of document.querySelectorAll('button, a, input, select, [role="radio"], [role="switch"], [role="button"]')) {
      if (!shown(e)) continue;
      const r = (e.matches('input, select') ? e.closest('.field') ?? e : e).getBoundingClientRect();
      if (r.width < 23.9 || r.height < 23.9) bad.push(`target ${Math.round(r.width)} x ${Math.round(r.height)}: ${what(e)}`);
    }
    if (step.scrollWidth > step.clientWidth + 1) bad.push(`scrolls sideways: ${step.scrollWidth} in ${step.clientWidth}`);
    const green = [...document.querySelectorAll('.btn.primary')].filter((b) => shown(b) && !b.disabled && getComputedStyle(b).getPropertyValue('--fill').trim() === getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
    if (green.length > 1) bad.push(`${green.length} green buttons: ${green.map(what).join(', ')}`);
    const top = step.scrollTop, box = step.getBoundingClientRect();
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const e = n.parentElement;
      if (!n.data.trim() || e.closest('script, style, svg, option, canvas, #quip, #pen-demo') || !shown(e)) continue;
      const s = getComputedStyle(e), size = parseFloat(s.fontSize);
      if (size < 12) bad.push(`letters of ${size}px: ${what(e)}`);
      for (let p = e; p && p !== step && p !== document.body; p = p.parentElement) {
        const ps = getComputedStyle(p);
        if (ps.overflowX === 'visible' && ps.overflowY === 'visible') continue;
        if (p.scrollWidth > p.clientWidth + 1 || p.scrollHeight > p.clientHeight + 1) { bad.push(`cut: ${what(p)}`); break; }
      }
      const range = document.createRange(); range.selectNodeContents(n);
      let dim = 1; for (let p = e; p; p = p.parentElement) dim *= +getComputedStyle(p).opacity;
      for (const r of range.getClientRects()) {
        if (r.width < 1) continue;
        if (r.left < -1 || r.right > innerWidth + 1) bad.push(`off the window: ${what(e)}`);
        lines.push({ in: step.contains(e), x: r.left, y: r.top + (step.contains(e) ? top : 0), w: r.width, h: r.height, color: s.color, dim, size, bold: +s.fontWeight >= 700, what: what(e) });
      }
    }
    for (const e of document.querySelectorAll('input')) if (shown(e)) {
      const r = e.getBoundingClientRect(), s = getComputedStyle(e, e.value ? null : '::placeholder');
      if (parseFloat(getComputedStyle(e).fontSize) < 12) bad.push(`letters of ${getComputedStyle(e).fontSize}: ${what(e)}`);
      lines.push({ in: step.contains(e), x: r.left, y: r.top + (step.contains(e) ? top : 0), w: Math.min(r.width, 60), h: r.height, color: s.color, dim: +s.opacity, size: 13, what: what(e) });
    }
    document.head.append(css); document.activeElement?.blur?.();
    return { bad, lines, top: box.top, bottom: box.bottom, room: step.clientHeight, all: step.scrollHeight };
  });
  // The step's own page of picture for each part of it that shows.
  const left = new Set(now.lines);
  for (let y = 0; left.size; y += Math.max(40, now.room - 60)) {
    const scrolled = await page.evaluate((t) => { const s = [...document.querySelectorAll('.step')].find((x) => !x.hidden); s.scrollTop = t; return s.scrollTop; }, y);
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
  await page.evaluate(() => { document.getElementById('bare').remove(); });
  return [...new Set(now.bad)];
}

// ---------- every screen, measured ----------
const click = (sel) => async (page) => { await page.click(sel); await page.waitForTimeout(500); };
const SCREENS = [
  ['welcome'], ['perms', 'granted=1&filesAsked=1'], ['perms', ''], ['perms', 'blocked=1'], ['perms', 'speech=1'], ['perms', 'platform=win32'], ['perms', 'platform=win32&model=error&blocked=1'], ['perms', 'platform=win32&model=downloading'],
  ['ai', 'granted=1'], ['ai', 'claude=1'], ['ai', 'voicemode=live'], ['ai', 'voicemode=live&gemini=1&claude=1'], ['ai', 'platform=win32'],
  ['ai', 'keys=1', click('#key-toggle')], ['ai', 'keys=1', async (p) => { await p.click('#key-toggle'); await p.locator('#key-providers button').nth(7).click(); await p.waitForTimeout(300); }],
  // Half way down, held there (it moves on in real time), and then waiting for the browser.
  ['ai', 'login=hang', async (p) => { await p.locator('#providers button').first().click(); await p.waitForFunction(() => /\d\d%/.test(document.getElementById('ai-progress').textContent)); await p.evaluate(() => { for (let i = setTimeout(() => {}); i > 0; i--) clearTimeout(i); }); await p.waitForTimeout(300); }],
  ['ai', 'login=hang', async (p) => { await p.locator('#providers button').first().click(); await p.locator('#ai-progress:not([hidden])').waitFor(); await p.locator('#ai-progress').waitFor({ state: 'hidden' }); await p.waitForTimeout(300); }],
  ['ai', 'login=download', async (p) => { await p.locator('#providers button').first().click(); await p.locator('#login-error:not([hidden])').waitFor(); await p.waitForTimeout(200); }],
  ['ai', 'login=long', async (p) => { await p.locator('#providers button').nth(1).click(); await p.locator('#login-error:not([hidden])').waitFor(); await p.waitForTimeout(200); }],
  ['ai', 'login=error', async (p) => { await p.locator('#providers button').nth(1).click(); await p.locator('#login-error:not([hidden])').waitFor(); await p.waitForTimeout(200); }],
  ['voice'], ['voice', 'replies=voice&fish=1'], ['voice', 'voicemode=live&gemini=1'], ['voice', 'tts=gemini&gemini=1&replies=voice'], ['voice', '', async (p) => { await p.locator('#replies button').nth(1).click(); await p.waitForTimeout(500); }],
  ['chat', 'claude=1', async (p) => { await p.waitForFunction(() => !document.getElementById('chat-input').disabled); await p.waitForTimeout(400); }],
  // The field shuts while it thinks, about two seconds: counted in the page, since a slow computer may look too late.
  ['chat', 'claude=1', async (p) => { await p.evaluate(() => { window.shut = 0; new MutationObserver((all) => { window.shut += all.filter((m) => m.oldValue === null).length; }).observe(document.getElementById('chat-input'), { attributeFilter: ['disabled'], attributeOldValue: true }); }); for (let i = 0; i < 4; i++) { await p.waitForFunction(() => !document.getElementById('chat-input').disabled); await p.fill('#chat-input', 'x'); await p.keyboard.press('Enter'); await p.waitForFunction((n) => window.shut > n, i); } await p.locator('#chat-facts-list li').first().waitFor(); await p.waitForTimeout(1200); }],
  ['find'], ['find', 'voicemode=live'], ['find', 'platform=win32&model=ready'], ['find', 'platform=linux&session=wayland&model=ready'],
  ['personalize'], ['looks'], ['looks', 'look=holo&size=cursor'], ['keys'], ['keys', '', click('#talk-change')], ['keys', '', click('#write-change')], ['keys', 'voicemode=live'], ['keys', 'platform=win32&model=ready'], ['keys', 'platform=linux&session=wayland&model=ready'],
  ['secondbrain'], ['secondbrain', '', async (p) => { await p.locator('#brain-choices button').nth(1).click(); await p.waitForTimeout(300); }], ['demo'],
];
for (const lang of [LANG]) for (const [i, [step, query, act]] of SCREENS.entries()) {
  check(`${lang}: ${step}${query ? ` (${query})` : ''}${act ? ' after a click' : ''}`, async () => {
    const page = await open(lang, step, query);
    try {
      assert.equal(await at(page), step, 'the step asked for');
      await act?.(page);
      if (process.env.BALU_SHOTS) await page.screenshot({ path: path.join(process.env.BALU_SHOTS, `screen-${lang}-${String(i).padStart(2, '0')}-${step}.png`) });
      assert.deepEqual(await measure(page), []);
      assert.deepEqual(page.errors, []);
    } finally { await page.close(); }
  });
}

// ---------- what each says and does ----------
for (const lang of [LANG]) {
  const t = T[lang];
  const on = (name, step, query, f) => check(`${lang}: ${name}`, async () => { const page = await open(lang, step, query); try { await f(page); assert.deepEqual(page.errors, []); } finally { await page.close(); } });
  const rowOf = (x) => { const r = document.getElementById(`perm-${x}`); return { says: [...r.querySelectorAll('.status, .waiting')].map((e) => e.textContent.trim()), buttons: [...r.querySelectorAll('button')].map((b) => b.textContent), primary: !!r.querySelector('.btn.primary') }; };
  const row = (page, id) => page.evaluate(rowOf, id);

  on('the opening promises no time', 'welcome', '', async (page) => {
    assert.equal(await words(page, '#step-welcome .lead'), t.open);
    assert.doesNotMatch(await words(page, '#step-welcome'), /minut|segundo|second\b/i);
  });
  on('none allowed: each is named, and later is one click', 'perms', '', async (page) => {
    assert.equal(await words(page, '#perm-lead'), t.lead);
    assert.equal(await words(page, '#perm-mic p'), t.mic);
    assert.equal(await words(page, '#perm-missing'), t.missing(t.names.join(', ')));
    for (const id of ['mic', 'screen', 'accessibility', 'files']) assert.deepEqual(await row(page, id), { says: [], buttons: [t.allow], primary: id === 'mic' }, id);
    const line = await page.locator('#perm-missing').boundingBox(), next = await page.locator('#next').boundingBox(), skip = await page.locator('#skip').boundingBox();
    assert.ok(line.y + line.height <= next.y && Math.abs(skip.y - next.y) < 2 && skip.x + skip.width <= next.x, 'the line over the buttons, later beside Continue');
    assert.equal(await words(page, '#skip'), t.later);
    await page.click('#skip');
    assert.equal(await at(page), 'ai', 'at once');
    assert.ok(!(await seen(page, '#perm-missing')), 'the line stays on its step');
  });
  on('three of four allowed: only the fourth is named', 'perms', 'granted=1', async (page) => {
    assert.equal(await words(page, '#perm-missing'), t.missing(t.names[3]));
    for (const id of ['mic', 'screen', 'accessibility']) assert.deepEqual((await row(page, id)).says, [t.done], id);
  });
  on('denied has a face of its own', 'perms', 'blocked=1', async (page) => {
    assert.deepEqual(await row(page, 'mic'), { says: [t.denied], buttons: [t.settings], primary: false });
    assert.deepEqual((await row(page, 'screen')).buttons, [t.allow]);
    assert.ok((await words(page, '#perm-missing')).includes(t.names[0]));
    assert.ok(await seen(page, '#skip'), 'and never holds anyone');
  });
  on('the Mac is waited for by name, and the screen keeps Reopen', 'perms', '', async (page) => {
    // Read as the click ends, in the page: the sample Mac answers in 600 ms, maybe before a slow computer asks.
    await page.evaluate(`document.addEventListener('click', () => { window.clicked = (${rowOf})('mic'); }, { once: true })`);
    await page.click('#perm-mic button');
    assert.deepEqual(await page.evaluate(() => window.clicked), { says: [t.waiting], buttons: [], primary: false });
    await page.waitForFunction((d) => document.querySelector('#perm-mic .status')?.textContent.trim() === d, t.done);
    await page.click('#perm-screen button');
    assert.ok((await row(page, 'screen')).buttons.includes(t.reopen));
  });
  on('all allowed: nothing is missing', 'perms', 'granted=1&filesAsked=1', async (page) => {
    await page.waitForFunction(() => !document.getElementById('next').disabled);
    assert.ok(!(await seen(page, '#perm-missing')) && !(await seen(page, '#skip')));
  });

  on('Classic or Live, said in one line', 'ai', '', async (page) => { assert.equal(await words(page, '#ai-kinds'), t.kinds); assert.ok(await seen(page, '#brain-why'), 'what the brain is for, on the same step'); });
  on('Text only stays picked, and says why it can', 'voice', '', async (page) => {
    const b = await page.evaluate(() => { const x = document.querySelector('#replies [aria-checked="true"]'); return [x.querySelector('span').textContent, x.querySelector('small').textContent]; });
    assert.deepEqual(b, [t.textOnly, t.text]);
  });
  on('the download names its program from start to end', 'ai', 'login=hang', async (page) => {
    await page.evaluate(() => { window.said = []; const n = document.getElementById('ai-progress'); new MutationObserver(() => { if (!n.hidden) window.said.push(n.textContent.trim()); }).observe(document.getElementById('step-ai'), { subtree: true, childList: true, attributes: true, characterData: true }); });
    await page.locator('#providers button').first().click();
    await page.waitForFunction(() => window.said.some((s) => /100%/.test(s)));
    const said = await page.evaluate(() => [...new Set(window.said)]);
    assert.ok(said.length >= 3 && said.every((s) => t.loading.test(s) || s === t.short), JSON.stringify(said));
  });
  on('a download that stops has a button to try again', 'ai', 'login=download', async (page) => {
    await page.locator('#providers button').first().click();
    await page.locator('#login-error:not([hidden])').waitFor();
    assert.equal(await words(page, '#login-error span'), t.failed);
    const b = page.locator('#login-error button', { hasText: t.again });
    assert.equal(await b.count(), 1);
    await b.click();
    await page.waitForFunction(() => /Claude Code/.test(document.getElementById('ai-progress').textContent) && document.getElementById('login-error').hidden);
  });

  on('with an AI the first talk is one block, the field right under the question', 'chat', 'claude=1', async (page) => {
    await page.waitForFunction(() => !document.getElementById('chat-input').disabled);
    const g = await page.evaluate(() => { const r = (id) => document.getElementById(id).getBoundingClientRect(), q = r('chat-q'), f = r('chat-input'), c = document.querySelector('.chat-card')?.getBoundingClientRect(); return { gap: f.top - q.bottom, inside: !!c && q.top >= c.top && f.bottom <= c.bottom }; });
    assert.ok(g.inside && g.gap >= 0 && g.gap < 30, JSON.stringify(g));
    assert.ok(await seen(page, '#back') && await page.isEnabled('#back'), 'Back shows');
  });
  on('without an AI there is no such step, nor a gap where it was', 'voice', '', async (page) => {
    const n = () => page.locator('#progress li').count(), bar = await n();
    await page.click('#next');
    assert.equal(await at(page), 'find');
    assert.equal(await n(), bar);
    assert.match(await words(page, '#step-name'), new RegExp(`5 (of|de) ${bar}\\b`));
    assert.ok(!(await words(page, 'main')).includes(t.brain));
  });
  on('an AI that turns out not to answer: on to the next step', 'chat', 'claude=1&chat=nomodel', async (page) => {
    await page.waitForFunction(() => !document.getElementById('step-find').hidden);
    assert.ok(!(await words(page, 'main')).includes(t.brain));
  });
  for (const [mode, want] of [['classic', t.talk], ['live', t.call]]) on(`the last step says ${mode}'s keys as they work`, 'find', `voicemode=${mode}`, async (page) => assert.equal(await words(page, '#recap dd'), want));

  on('now or later, in one card', 'personalize', '', async (page) => {
    assert.equal(await words(page, '#h-personalize'), t.ask);
    assert.deepEqual([await words(page, '#next'), await words(page, '#skip')], [t.now, t.after]);
  });
  on('the eight looks stand still over their names', 'looks', '', async (page) => {
    const looks = () => page.evaluate(() => [...document.querySelectorAll('#looks [role="radio"]')].map((b) => {
      const c = b.querySelector('canvas'), r = b.getBoundingClientRect(), p = c.getBoundingClientRect(), n = b.querySelector('.cap').getBoundingClientRect();
      const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let on = 0, sum = 0; for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 40) { on++; sum = (sum * 31 + px[i] + px[i + 1] + i) % 1000003; }
      return { name: b.textContent.trim(), under: n.top >= p.bottom - 1, whole: r.left >= 0 && r.right <= innerWidth && r.bottom <= document.getElementById('step-looks').getBoundingClientRect().bottom, drawn: on > 1000, sum };
    }));
    const a = await looks();
    assert.deepEqual(a.map((x) => x.name), LOOKS);
    assert.ok(a.every((x) => x.under && x.whole && x.drawn), JSON.stringify(a));
    assert.equal(new Set(a.map((x) => x.sum)).size, 8, 'eight different ones');
    await page.waitForTimeout(700);
    assert.deepEqual((await looks()).map((x) => x.sum), a.map((x) => x.sum), 'none moves');
  });
}
// A few at a time: each mostly waits for its own page.
await Promise.all([1, 2, 3, 4].map(async () => { for (let f = todo.shift(); f; f = todo.shift()) await f(); }));
await browser.close();
assert.deepEqual(failed, []);
console.log('guide-screens.test.mjs passed');
