// The app's own line at the bottom of the screen (host.js onStrip, sidekick.mjs showStrip), in the real overlay
// (desktop.html) in a real Chrome tied to the real sidecar, by the cursor and in the capsule: read, clicked, closed and
// timed out; no key and no made-up click answers it; it never covers a question or a reply, and stays above the notice there.
// No Chrome: skipped, or fails with BALU_REQUIRE_CHROME=1. No network. Run: node test/app-line.test.mjs [words]
import assert from 'node:assert/strict';
import { chrome } from './chromewindow.mjs';
import { check, finish, liveApp, until } from './liveapp.mjs';
import { settle } from './scriptedmodel.mjs';

const browser = await chrome();
if (!browser) process.exit(0);
async function overlay(s, capsule, lang = 'en') {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }), sent = [], errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.exposeFunction('__shell', (m) => { sent.push(m); s.send({ ...m, from: 'overlay' }); });
  await page.addInitScript((l) => { window.JARVIS_LANG = l; window.__TAURI__ = { core: { invoke: async (c, a) => { if (c === 'set_hot') window.__hot = a.hot; if (a?.msg) window.__shell(a.msg); return null; } } }; }, lang);
  await page.goto(new URL('../../../desktop.html', import.meta.url).href);
  await page.waitForFunction(() => window.__jarvisHost && window.BaluLive?.renderReview);
  await page.evaluate(() => window.__jarvisPtr(640, 300)); await settle(400);
  const host = (m) => page.evaluate((x) => window.__jarvisHost(x), m);
  if (capsule) await host({ kind: 'notch', on: true });
  let at = s.out.length, line = Promise.resolve();
  const pump = setInterval(() => { for (; at < s.out.length; at++) { const m = s.out[at]; if (m.type === 'ui' && m.msg.kind !== 'notch') line = line.then(() => host(m.msg)).catch(() => {}); } }, 10);
  const strip = page.locator('#balu-strip');
  return { page, host, sent, errors, strip, shown: () => strip.isVisible(), text: () => strip.locator('p').innerText(), buttons: () => strip.locator('div button').allInnerTexts(),
    /** What the bubble or the capsule says now. */
    said: () => page.evaluate((c) => { if (c) return document.querySelector('.nc-text')?.textContent ?? ''; const b = Jarvis.tiles.find((x) => x.creature?.agent).creature.agent.bubble; return b ? `${b.text ?? ''} ${b.input?.placeholder ?? ''} ${JSON.stringify(b.lines ?? '')}`.replace(/\s+/g, ' ') : ''; }, capsule),
    answered: () => sent.filter((m) => m.type === 'answer').map((m) => [m.text, m.via]), close: async () => { clearInterval(pump); await page.close(); } };
}
const toggle = (a) => a.s.send({ type: 'mic_pause_toggle', via: 'hotkey' });
for (const capsule of [false, true]) {
  const where = capsule ? 'capsule' : 'bubble';
  await check(`${where}: resuming with no call shows the line, its button opens the call, and the line goes`, async () => {
    const a = await liveApp({ settings: { replies: 'text' } }), o = await overlay(a.s, capsule);
    toggle(a); await settle(300); toggle(a); await until(o.shown, 'the line');
    assert.match(await o.text(), /^I am listening again\. To talk, tap /); assert.deepEqual(await o.buttons(), ['Talk now']);
    // No key answers it, nor a click a script makes; the keyboard isn't taken.
    for (const k of ['Tab', 'Enter', 'Space', 'y', 's', 'Escape']) await o.page.keyboard.press(k);
    await o.page.evaluate(() => document.querySelector('#balu-strip div button').click()); await settle(400);
    assert.deepEqual(o.answered(), []); assert.equal(await o.shown(), true); assert.equal(await o.page.evaluate(() => document.activeElement?.closest?.('#balu-strip') ?? null), null);
    // Clicks reach it: the window takes them as the cursor comes over it.
    const r = await o.strip.locator('div button').boundingBox(); await o.page.evaluate(([x, y]) => window.__jarvisPtr(x, y), [r.x + 5, r.y + 5]);
    await until(() => o.page.evaluate(() => window.__hot === true), 'clicks taken'); 
    await o.strip.locator('div button').click(); await until(() => a.opened() === 1, 'the call'); assert.deepEqual(o.answered(), [[0, 'click']]); assert.equal(await o.shown(), false);
    assert.deepEqual(o.errors, []); await o.close();
  });
  await check(`${where}: a call that comes back with listening says so where they are heard, with no line`, async () => {
    const a = await liveApp({ settings: { replies: 'text' } }), o = await overlay(a.s, capsule); await a.tap();
    toggle(a); await settle(300); toggle(a); await until(() => a.opened() === 2, 'the call');
    await until(async () => (await o.said()).includes('I am listening again. Go ahead.'), 'the words on screen', 4000);
    assert.equal(await o.shown(), false); a.hear('que horas são'); await settle(500); assert.match(await o.said(), /que horas são/, 'their words take its place');
    assert.deepEqual(o.errors, []); await o.close();
  });
  await check(`${where}: at the limit, the reply stays on screen in full and the line is apart from it`, async () => {
    const a = await liveApp(), o = await overlay(a.s, capsule); a.mute({ status: 429, body: '{}' });
    a.say('oi'); await until(o.shown, 'the line', 20000);
    assert.match(await o.text(), /^Gemini reached its usage limit or ran out of credit and my voice stopped/); assert.deepEqual(await o.buttons(), ['Try again', 'Change the voice']);
    await until(async () => (await o.said()).includes('Okay.'), 'the reply in writing');
    assert.deepEqual(o.errors, []); await o.close();
  });
}
await check('a question in the way of nothing: the line waits below it, answered apart', async () => {
  const a = await liveApp({ settings: { replies: 'text' } }), o = await overlay(a.s, false);
  await o.host({ kind: 'ask', id: 'q1', placeholder: 'Allow this?', choices: ['Allow', "Don't allow"] }); await settle(300);
  await o.host({ kind: 'strip', id: 't90', text: 'A line.', choices: ['Try again'] }); await until(o.shown, 'the line');
  assert.deepEqual(o.answered(), [], 'the question is still open'); await o.strip.locator('div button').click();
  assert.deepEqual(o.sent.filter((m) => m.type === 'answer'), [{ type: 'answer', id: 't90', text: 0, via: 'click' }]); await o.close();
});
await check('× closes it with no answer; a new line takes the old one\'s place; and one with no buttons goes by itself', async () => {
  const a = await liveApp({ settings: { replies: 'text' } }), o = await overlay(a.s, false);
  await o.host({ kind: 'strip', id: 't91', text: 'One.', choices: ['Try again'] }); await o.host({ kind: 'strip', id: 't92', text: 'Two.', choices: ['A', 'B'] });
  assert.equal(await o.text(), 'Two.'); await o.host({ kind: 'strip', id: 't91', gone: true }); assert.equal(await o.shown(), true, 'an old one going leaves it');
  await o.strip.getByLabel('Close').click(); assert.equal(await o.shown(), false); assert.deepEqual(o.answered(), [[null, 'click']]);
  await o.page.evaluate(() => window.__jarvisPtr(640, 300)); await o.host({ kind: 'strip', id: 't93', text: 'Three.', choices: [] }); await settle(3000); assert.equal(await o.shown(), true, 'time to read it');
  await until(async () => !(await o.shown()), 'gone by itself', 12000);
  await o.host({ kind: 'strip', id: 't94', text: 'Four.', choices: ['A'] }); await o.host({ kind: 'strip', id: 't94', gone: true }); assert.equal(await o.shown(), false); await o.close();
});
await check('it fits a small screen, at the bottom, both buttons whole', async () => {
  const a = await liveApp({ settings: { replies: 'text' } }), o = await overlay(a.s, false); await o.page.setViewportSize({ width: 360, height: 640 });
  await o.host({ kind: 'strip', id: 't95', text: 'O Gemini chegou ao limite de uso ou ficou sem crédito e a conversa Ao vivo parou. Dá para continuar escrevendo ou no modo Clássico. Tente de novo em 33 segundos.', choices: ['Usar o Clássico', 'Tentar de novo'] });
  for (const l of [o.strip, ...await o.strip.locator('button').all()]) { const r = await l.boundingBox(); assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.width <= 360 && r.y + r.height <= 640, JSON.stringify(r)); }
  await o.close();
});
await browser.close();
await finish('app-line');
