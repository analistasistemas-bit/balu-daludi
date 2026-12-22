// The names on screen are for who doesn't program: a key is written in full (Control + Option, never its symbol), a
// second brain's file names and the tokens are only in a tooltip, each sign beside a recent line says what it means, and
// Connections, Live and the Live voice each have their sentence. In a real Chrome, on the previews' sample data, in
// Portuguese and English and down to the smallest windows. Pictures: BALU_SHOTS=<folder>.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chrome } from './chromewindow.mjs';

const UI = new URL('../../../', import.meta.url);
const SYMBOL = /[\u2303\u2325\u2318\u21e7]/; // Control, Option, Command, Shift
const dict = JSON.parse(fs.readFileSync(new URL('i18n/pt-BR.js', UI), 'utf8').replace(/^[^{]*/, '').replace(/[^}]*$/, ''));
for (const [en, pt] of Object.entries(dict)) assert.doesNotMatch(`${en} ${JSON.stringify(pt)}`, SYMBOL, 'no key is a symbol alone');

const browser = await chrome();
if (!browser) process.exit(0);
const shot = (page, name) => (process.env.BALU_SHOTS ? page.screenshot({ path: path.join(process.env.BALU_SHOTS, `${name}.png`) }) : null);
/** What a page shows (no tooltip in it), and whether an element's text is whole: in its own box and in the window. */
const seen = (page) => page.evaluate(() => document.body.innerText);
const whole = (page, sel) => page.evaluate((s) => {
  const n = document.querySelector(s), r = document.createRange();
  r.selectNodeContents(n);
  n.scrollIntoView({ block: 'nearest' });
  for (let e = n; e; e = e.parentElement) {
    const b = r.getBoundingClientRect(), c = e.getBoundingClientRect();
    if (e !== n && getComputedStyle(e).overflow === 'visible') continue;
    if (!b.width || b.left < c.left - 1 || b.right > c.right + 1 || b.top < c.top - 1 || b.bottom > c.bottom + 1) return `cut by ${e.id || e.className || e.tagName}`;
  }
  return true;
}, sel);
const W = {
  en: { main: 'Main folder', docs: 'Original documents', sums: 'Summaries', holds: 'Holds the other folders and the rules', change: 'Change', cancel: 'Cancel', area: 'Ask about an area',
    areaTip: 'Select a piece of the screen and ask about it.', signs: { ask: 'You asked', did: 'I did it', bad: 'It did not work', no: 'Declined' },
    now: 'What just happened', today: /^Today: [\d,]+ requests?$/, tokens: /^[\d.]+k tokens\. These are pieces of words the AI read and wrote\.$/, live: 'What I am doing now.', voice: 'Voice chat in real time.',
    apps: 'Apps linked straight to me, like Linear and Notion. Gmail, Calendar and other Google apps are in the big window, under Connections.',
    bridge: "Your apps come through Composio, a service that bridges them. You sign in on each one's page, and I never see your passwords. Linear and Notion can also be linked in the panel, under Abilities." },
  pt: { main: 'Pasta principal', docs: 'Documentos originais', sums: 'Resumos', holds: 'Onde ficam as outras pastas e as regras', change: 'Trocar', cancel: 'Cancelar', area: 'Marcar uma área',
    areaTip: 'Selecione um pedaço da tela e pergunte sobre ele.', signs: { ask: 'Você pediu', did: 'Eu fiz', bad: 'Não deu certo', no: 'Recusado' },
    now: 'O que aconteceu agora', today: /^Hoje: [\d.]+ pedidos?$/, tokens: /^[\d,]+ mil tokens\. São pedaços de palavras que a IA leu e escreveu\.$/, live: 'O que eu estou fazendo agora.', voice: 'Conversa por voz em tempo real.',
    apps: 'Apps ligados direto a mim, como Linear e Notion. Gmail, Agenda e outros do Google ficam na janela grande, em Conexões.',
    bridge: 'Seus apps chegam pelo Composio, um serviço que faz a ponte. Você entra na página de cada um, e eu nunca vejo suas senhas. Linear e Notion também podem ser ligados no painel, em Recursos.' },
};
const TECH = /\b(root|raiz|wiki|provas|log|tokens?)\b/i;

try {
  await Promise.all(['pt', 'en'].map(async (lang) => {
    const w = W[lang], ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 560, height: 560 } });
    ctx.setDefaultTimeout(60000);

    // ---------- the panel ----------
    const p = await ctx.newPage();
    // The preview's sample state, kept to change what its sidecar would.
    await p.addInitScript(() => { let f; Object.defineProperty(window, '__panel', { get: () => f, set: (g) => { f = (m) => { if (m.kind === 'state') window.sample = m.state; return g(m); }; } }); });
    await p.goto(`${new URL('panel/index.html', UI).href}?lang=${lang}`);
    await p.waitForSelector('.item .mark');
    await p.evaluate(() => document.fonts.ready);
    for (const name of await p.$$eval('.navi', (l) => l.map((n) => n.dataset.page))) {
      await p.click(`#nav-${name}`);
      assert.doesNotMatch(await seen(p), SYMBOL, `${lang}: ${name}`);
      if (['home', 'secondbrain', 'general'].includes(name)) assert.doesNotMatch(await seen(p), TECH, `${lang}: ${name}`);
      await shot(p, `panel-${name}-${lang}-560x560`);
    }
    await p.click('#nav-home');
    // The signs: their name as a tooltip and for a screen reader.
    const signs = await p.$$eval('.item .mark', (l) => l.map((n) => [n.closest('.item').className.replace('item ', ''), n.getAttribute('aria-label'), n.dataset.tip]));
    assert.ok(new Set(signs.map((x) => x[0])).size >= 3, 'the sample has the three signs');
    for (const [kind, name, tip] of signs) assert.deepEqual([name, tip], [w.signs[kind], w.signs[kind]], `${lang}: ${kind}`);
    await p.hover('.item.did .mark');
    await p.waitForFunction((t) => [...document.querySelectorAll('[role="tooltip"], .tip, #tip')].some((n) => n.textContent === t && n.getClientRects().length), w.signs.did);
    const area = p.locator('[data-k="snap"]');
    assert.equal((await area.innerText()).toLowerCase(), w.area.toLowerCase());
    assert.equal(await area.evaluate((n) => n.title || n.dataset.tip), w.areaTip);
    assert.equal(await area.evaluate((n) => n.scrollWidth <= n.clientWidth), true, `${lang}: "${w.area}" fits its button`);
    // Today's use: requests on the line, the tokens in its tooltip.
    assert.match(await p.innerText('.usage'), w.today);
    assert.match(await p.getAttribute('.usage', 'data-tip'), w.tokens);
    // Second brain: plain names, each folder's line, and the file name only in the tooltip.
    await p.click('#nav-secondbrain');
    const locs = await p.$$eval('#pane-secondbrain [id^="lbl-sb-"]', (l) => Object.fromEntries(l.map((n) => [n.id.slice(7), [n.firstElementChild.textContent, n.firstElementChild.dataset.tip]])));
    assert.deepEqual([locs.root[0], locs.raw[0], locs.context[0]], [w.main, w.docs, w.sums]);
    assert.ok(locs.root[1].startsWith(w.holds) && /_context.*wiki/.test(locs.context[1]), `${lang}: the technical names are in the tooltips`);

    // ---------- the four sentences, whole at 560x560 and 960x620 (and shorter) ----------
    const said = async (page, sel, text, where) => {
      assert.equal(await page.locator(sel).first().innerText(), text, where);
      assert.equal(await whole(page, sel), true, where);
    };
    await p.click('#nav-abilities');
    await p.locator('#pane-abilities [role="tab"]', { hasText: lang === 'en' ? 'Connections' : 'Conexões' }).click();
    for (const height of [560, 440]) {
      await p.setViewportSize({ width: 560, height });
      await p.evaluate((t) => { [...document.querySelectorAll('#pane-abilities *')].find((n) => !n.children.length && n.textContent === t).id = 'said'; }, w.apps);
      await said(p, '#said', w.apps, `${lang}: Connections in the panel, ${height}`);
      await shot(p, `panel-connections-${lang}-560x${height}`);
    }
    await p.click('#nav-speaking');
    await p.evaluate(() => window.__panel({ kind: 'state', state: { ...window.sample, voiceMode: 'live' } }));
    await p.waitForFunction((t) => [...document.querySelectorAll('#pane-speaking .why')].some((n) => n.textContent === t && (n.id = 'voice-said')), w.voice);
    await said(p, '#voice-said', w.voice, `${lang}: the Live voice`);
    await shot(p, `panel-live-${lang}-560x440`);

    // ---------- the big window ----------
    const d = await ctx.newPage();
    for (const height of [620, 760]) {
      await d.setViewportSize({ width: 960, height });
      await d.goto(`${new URL('dashboard/index.html', UI).href}?lang=${lang}&page=connections&reviews=0`);
      await d.waitForSelector('.app-row');
      await d.evaluate(() => document.fonts.ready);
      await said(d, '#live-sub', w.live, `${lang}: Live, ${height}`);
      await d.evaluate((t) => { [...document.querySelectorAll('#center *')].find((n) => !n.children.length && n.textContent === t).id = 'said'; }, w.bridge);
      await said(d, '#said', w.bridge, `${lang}: Connections, ${height}`);
      const text = (await seen(d)).toLowerCase();
      assert.ok(text.includes(w.now.toLowerCase()), `${lang}: ${w.now}`);
      assert.doesNotMatch(text, SYMBOL);
    }
    for (const name of ['home', 'chat', 'flows', 'files', 'assistant']) {
      await d.click(`#nav-${name}`);
      assert.doesNotMatch(await seen(d), new RegExp(`${SYMBOL.source}|\\b(raiz|wiki|provas|log|tokens?)\\b`, 'i'), `${lang}: ${name} in the big window`);
    }

    // ---------- the setup guide: only the keys in use, and Change ----------
    const g = await ctx.newPage(), told = [];
    g.on('console', (m) => told.push(m.text()));
    await g.setViewportSize({ width: 780, height: 540 });
    for (const step of [6, 9]) {
      await g.goto(`${new URL('onboarding/index.html', UI).href}?lang=${lang}&step=${step}&granted=1`);
      await g.waitForSelector(step === 6 ? '#step-keys:not([hidden])' : '#step-find:not([hidden]) #recap *');
      await g.waitForTimeout(500);
      const text = await seen(g);
      assert.doesNotMatch(text, SYMBOL, `${lang}: step ${step + 1}`);
      assert.match(text, /Control\s*\+\s*Option/i, `${lang}: step ${step + 1} has the keys in full`);
      await shot(g, `guide-${step + 1}-${lang}-780x540`);
      if (step !== 6) continue;
      // The drawing beside the keys: their names are whole in the window's left side, away from the speech bubble.
      await g.waitForFunction(() => document.querySelector('#pen-keys .cap')?.getClientRects().length && document.querySelector('.quip.on'));
      const [caps, bubble] = await g.evaluate(() => ['#pen-keys', '.quip'].map((q) => { const b = document.querySelector(q).getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; }));
      assert.ok(caps.left >= 0 && caps.right <= 300 && caps.bottom <= 540 && (caps.top >= bubble.bottom || caps.bottom <= bubble.top), `${lang}: the drawing's keys: ${JSON.stringify([caps, bubble])}`);
      for (const [btn, list] of [['#talk-change', '#chords'], ['#write-change', '#write-chords']]) {
        assert.equal((await g.innerText(btn)).toLowerCase(), w.change.toLowerCase());
        assert.equal(await g.isVisible(list), false, 'the other keys wait for a click');
        await g.click(btn);
        assert.equal((await g.innerText(btn)).toLowerCase(), w.cancel.toLowerCase());
        assert.ok(await g.locator(`${list} [role="radio"]`).count() > 1 && await g.isVisible(list));
        assert.doesNotMatch(await seen(g), SYMBOL);
        await shot(g, `guide-7-${btn.slice(1)}-${lang}-780x540`);
        const other = g.locator(`${list} [role="radio"][aria-checked="false"]`).first(), name = (await other.innerText()).replace(/\s+/g, ' ').trim();
        await other.click();
        await g.waitForSelector(list, { state: 'hidden' });
        await g.waitForFunction(([s, n]) => document.querySelector(s).innerText.replace(/\s+/g, ' ').trim() === n, [btn.replace('change', 'caps'), name]);
      }
    }
    await ctx.close();
  }));
} finally { await browser.close(); }
console.log('names-texts.test.mjs passed');
process.exit(0);
