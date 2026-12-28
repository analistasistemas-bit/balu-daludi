// Two fits on the real overlay (showcase/desktop.html) in a real Chrome: the status chip and the task tag, both under
// the mascot, don't cover each other; and the capsule is as tall as what it asks, with no empty band under its buttons.
// Run: npm test. Pictures: BALU_SHOTS=<folder>.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chrome } from './chromewindow.mjs';

const PAGE = new URL('../../../desktop.html', import.meta.url).href, SHOTS = process.env.BALU_SHOTS, TAG_H = 30;
const T = {
  en: { code: 'en', verb: 'working in', ask: 'Listening is paused. Press Control + Alt + P or click Resume to resume.', choices: ['Resume', 'Not now'] },
  pt: { code: 'pt-BR', verb: 'trabalhando em', ask: 'A escuta está pausada. Aperte Control + Alt + P ou clique em Retomar.', choices: ['Retomar', 'Agora não'] },
};
const failed = [], browser = await chrome();
async function scenario(name, lang, f) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 520 }, reducedMotion: 'reduce' }), errors = [];
  try {
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript((l) => {
      window.JARVIS_LANG = l; window.__TAURI__ = { core: { invoke: async () => null } };
      // Where the tag's words land on the screen: the tag is drawn, not an element.
      const draw = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (t, x, y) { if (/WhatsApp/.test(t)) { const m = this.getTransform(), c = this.canvas, r = c.getBoundingClientRect(); window.__tagWas = window.__tagY; window.__tagY = r.top + (m.f + m.d * y) * (r.height / c.height); } return draw.apply(this, arguments); };
    }, lang);
    await page.goto(PAGE); await page.waitForFunction(() => window.__jarvisHost);
    const host = (m) => page.evaluate((x) => window.__jarvisHost(x), m);
    await host({ kind: 'lang', lang: T[lang].code });
    await f(page, host, T[lang]);
    assert.deepEqual(errors, [], 'no errors on the page');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name.replace(/\W+/g, '-')}-${lang}.png`) });
    console.log(`ok   ${lang}: ${name}`);
  } catch (e) { failed.push(name); console.error(`FAIL ${lang}: ${name}\n     ${e.message.split('\n').slice(0, 6).join('\n     ')}`); } finally { await page.close(); }
}

// The mascot and its tag come in frame by frame (core.js frame: never more than 1/30 s of movement in each), so a slow
// browser takes longer: the tag is read once it's drawn whole, twice in a row in the same place.
const tagUp = async (page) => {
  await page.evaluate(() => { window.__tagWas = window.__tagY = undefined; });
  await page.waitForFunction(() => Math.abs(window.__tagY - window.__tagWas) < 1, null, { timeout: 15000 }).catch(() => { throw new Error('the tag is not drawn, or never still, in 15 s'); });
};
const working = async (page, host, t, y, state) => {
  await page.evaluate((py) => window.__jarvisPtr(500, py), y); await page.waitForTimeout(400);
  await host({ kind: 'status', status: { state: 'paused', since: 1 } });
  await host({ kind: 'agent', e: { type: 'start' } });
  await host({ kind: 'agent', e: { type: 'tool', id: 't1', anim: { tool: 'write', variant: 'edit', label: t.verb, detail: 'WhatsApp' } } });
  await tagUp(page);
  const spots = () => page.evaluate(() => { const c = document.getElementById('balu-live-chip'), r = c.getBoundingClientRect(); return { chip: c.hidden ? null : [r.top, r.bottom], tag: window.__tagY }; });
  await host({ kind: 'status', status: { state, since: 2 } });
  await page.waitForTimeout(900); await tagUp(page);
  const { chip, tag } = await spots();
  assert.ok(chip, 'the chip shows'); assert.ok(Number.isFinite(tag), 'and so does the tag');
  const gap = Math.max(tag - TAG_H / 2 - chip[1], chip[0] - (tag + TAG_H / 2));
  assert.ok(gap >= 2, `the tag is clear of the chip (${gap.toFixed(1)} px apart)`);
  assert.ok(tag - TAG_H / 2 >= 0 && tag + TAG_H / 2 <= 520, 'and on the screen');
  return { tag, spots };
};

for (const lang of browser ? ['pt', 'en'] : []) {
  await scenario('listening while working in an app', lang, async (page, host, t) => {
    const { tag, spots } = await working(page, host, t, 250, 'listening');
    await page.waitForFunction(() => document.getElementById('balu-live-chip').hidden, null, { timeout: 15000 });
    await page.waitForTimeout(300);
    assert.ok(Math.abs((await spots()).tag - tag) < 6, 'the chip gone, the tag stays put until the task ends');
    await host({ kind: 'status', status: { state: 'listening', since: 3 } }); await page.waitForTimeout(400);
  });
  await scenario('controlling while working in an app', lang, (page, host, t) => working(page, host, t, 250, 'controlling'));
  await scenario('listening at the foot of the screen', lang, (page, host, t) => working(page, host, t, 505, 'listening'));
  for (const style of ['capsule', 'drop']) {
    await scenario(`the paused notice in the ${style}`, lang, async (page, host, t) => {
      await host({ kind: 'notch', on: true, style }); await page.waitForTimeout(400);
      await host({ kind: 'ask', id: 1, placeholder: t.ask, choices: t.choices, notice: true });
      await page.waitForTimeout(1500);
      const below = await page.evaluate(() => {
        const card = document.querySelector(document.querySelector('.nc').classList.contains('drop') ? '.nc-body' : '.nc').getBoundingClientRect();
        return card.bottom - Math.max(...[...document.querySelectorAll('.nc-choices button')].map((b) => b.getBoundingClientRect().bottom));
      });
      assert.ok(below >= 10 && below <= 24, `the card ends just under its buttons (${below.toFixed(1)} px)`);
    });
  }
}
await browser?.close();
if (failed.length) process.exit(1);
console.log('overlay-fit.test.mjs passed');
