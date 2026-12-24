// The card that waits for a yes and the field to type a question open beside the mascot: 12 px clear of it, on its
// right, left, below or above (the first with room), whole on the screen and never over it, in the middle, the four
// corners and the edges, with the menu bar and the Dock in the way. The mascot holds still while one is open. With the
// capsule on, "Controlling the Mac" goes under the card, not on it. In a real Chrome, on the real overlay
// (showcase/desktop.html), with made-up cards. Run: npm test. Pictures: BALU_SHOTS=<folder>.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { makeReview } from '../safety.mjs';
import { chrome } from './chromewindow.mjs';

const wrong = [];
// ---------- the rule alone ----------
{
  const window = { Jarvis: {} };
  vm.runInNewContext(fs.readFileSync(new URL('../../../jarvis/ask-bar.js', import.meta.url), 'utf8'), { window, Math });
  const B = { l: 0, t: 0, r: 1000, b: 600 }, me = (x, y) => ({ x, y, r: 30 });
  const place = (...a) => { const p = window.Jarvis.besidePlace?.(...a); return p ? Array.from(p) : p; };
  const is = (what, got, want) => { try { assert.deepEqual(got, want); } catch { wrong.push(`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`); } };
  is('room everywhere: on its right', place(me(300, 300), [200, 100], B), [342, 270]);
  is('no room on the right: on its left', place(me(900, 300), [200, 100], B), [658, 270]);
  is('none on either side: below', place(me(500, 200), [600, 100], B), [200, 242]);
  is('nor below: above', place(me(500, 500), [600, 100], B), [200, 358]);
  is('what it says on the right stays in view', place(me(500, 300), [200, 100], B, [540, 260, 200, 60]), [258, 270]);
  is('no side has room', place(me(500, 300), [990, 590], B), null);
}

const browser = await chrome();
const W = 1200, H = 760, SAFE = { top: 38, bottom: 70, left: 0, right: 0 }, SHOTS = process.env.BALU_SHOTS;
const TEXT = {
  en: { code: 'en', action: 'Send an email', text: 'Hi Ana, the report is ready. Shall we go over it on Friday?', ask: 'Type a question' },
  pt: { code: 'pt-BR', action: 'Enviar um e-mail', text: 'Oi, Ana, o relatório está pronto. Vamos ver juntos na sexta?', ask: 'Escreva uma pergunta' },
};
const SPOTS = { middle: [500, 330], 'top left': [4, 42], 'top right': [1196, 42], 'bottom left': [4, 686], 'bottom right': [1196, 686], 'right edge': [1190, 380], foot: [600, 688] };
let n = 0;
const review = (t) => ({ id: `r${++n}`, nonce: `n${n}`, ...makeReview({ kind: 'send', action: t.action, app: 'Gmail', target: 'ana@example.com', targetKind: 'recipient', text: t.text }) });
const open = async (lang) => {
  const page = await browser.newPage({ viewport: { width: W, height: H }, reducedMotion: 'reduce' });
  page.on('pageerror', (e) => wrong.push(`${lang}: ${e.message}`));
  await page.addInitScript((l) => { window.JARVIS_LANG = l; window.__TAURI__ = { core: { invoke: async () => null } }; }, lang);
  await page.goto(new URL('../../../desktop.html', import.meta.url).href);
  await page.waitForFunction(() => window.__jarvisHost && window.__jarvisSafe);
  const host = (m) => page.evaluate((x) => window.__jarvisHost(x), m);
  await page.evaluate((s) => window.__jarvisSafe(s), SAFE);
  await host({ kind: 'lang', lang: TEXT[lang].code });
  await page.waitForTimeout(400); // the first frames: it doesn't know the cursor yet
  return { page, host, ptr: (x, y) => page.evaluate(([a, b]) => window.__jarvisPtr(a, b), [x, y]) };
};
/** What's open, the mascot and the chip, as [left, top, right, bottom]. */
const look = (page) => page.evaluate(() => {
  const box = (e) => { if (!e || e.hidden) return null; const r = e.getBoundingClientRect(); return r.width ? [r.left, r.top, r.right, r.bottom] : null; };
  const a = Jarvis.tiles.find((t) => t.creature?.agent).creature.agent, p = a.pos;
  return { card: box(document.getElementById('balu-review-card')), bar: box(document.querySelector('.ab.on')), chip: box(document.getElementById('balu-live-chip')), me: a.visible ? [p.x - p.r, p.y - p.r, p.x + p.r, p.y + p.r] : null };
});
const apart = (a, b) => Math.max(a[0] - b[2], b[0] - a[2], a[1] - b[3], b[1] - a[3]);
const judge = (where, box, me, edge) => {
  if (!box || !me) { wrong.push(`${where}: ${box ? 'the mascot' : 'it'} isn't on the screen`); return; }
  const gap = apart(box, me), r = (v) => v.map(Math.round).join(',');
  if (gap < 9) wrong.push(`${where}: ${gap < 0 ? 'covers the mascot' : `only ${gap.toFixed(1)} px from the mascot`} (${r(box)} and ${r(me)})`);
  if (gap > 16) wrong.push(`${where}: ${gap.toFixed(1)} px away from the mascot (${r(box)} and ${r(me)})`);
  edge -= 1; // half a pixel of the card's own height
  if (box[0] < edge || box[1] < SAFE.top + edge || box[2] > W - edge || box[3] > H - SAFE.bottom - edge) wrong.push(`${where}: off the visible screen (${r(box)})`);
};

for (const lang of browser ? ['pt', 'en'] : []) {
  const t = TEXT[lang], { page, host, ptr } = await open(lang);
  for (const [name, at] of Object.entries(SPOTS)) {
    await ptr(...at);
    await page.waitForTimeout(200);
    await host({ kind: 'agent', e: { type: 'start' } }); // it comes up beside the cursor
    await page.waitForTimeout(900);
    for (const what of ['card', 'field']) {
      const id = ++n;
      await host({ kind: 'ask', id, ...(what === 'card' ? { review: review(t) } : { bar: true, prompt: t.ask }) });
      await page.waitForTimeout(500);
      let s = await look(page);
      const box = what === 'card' ? s.card : s.bar;
      judge(`${lang}, ${what}, ${name}`, box, s.me, what === 'card' ? 12 : 8);
      if (name === 'middle' && box && s.me && box[0] < s.me[2]) wrong.push(`${lang}, ${what}, ${name}: not on its right`);
      if (SHOTS && (name === 'middle' || name === 'bottom right')) await page.screenshot({ path: path.join(SHOTS, `${what}-${name.replace(' ', '-')}-${lang}.png`) });
      if (box && s.me && name === 'middle') { // the cursor goes to it: the mascot stays, clear of it
        for (let i = 1; i <= 6; i++) { await ptr(at[0] + ((box[0] + 40 - at[0]) * i) / 6, at[1] + ((box[1] + 15 - at[1]) * i) / 6); await page.waitForTimeout(60); }
        await page.waitForTimeout(300);
        s = await look(page);
        judge(`${lang}, ${what}, the cursor on it`, what === 'card' ? s.card : s.bar, s.me, 8);
        await ptr(...at);
      }
      await host({ kind: 'ask_done', id });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(250);
      if ((await look(page))[what === 'card' ? 'card' : 'bar']) wrong.push(`${lang}, ${what}, ${name}: still open`);
    }
  }
  // Dropped somewhere by hand, with the cursor resting close by: it doesn't walk off from what's open beside it.
  await page.evaluate(() => Jarvis.tiles.find((t) => t.creature?.agent).creature.agent.place(700, 300));
  await ptr(700, 420);
  await host({ kind: 'ask', id: ++n, review: review(t) });
  await page.waitForTimeout(1800);
  { const s = await look(page); judge(`${lang}, card, dropped by hand`, s.card, s.me, 12); }
  await page.close();

  // ---------- the capsule: "Controlling the Mac" under the card ----------
  for (const style of ['capsule', 'drop']) {
    const { page: p, host: h, ptr: q } = await open(lang);
    await q(500, 400);
    await h({ kind: 'notch', on: true, style });
    await p.waitForTimeout(400);
    await h({ kind: 'agent', e: { type: 'start' } });
    await h({ kind: 'status', status: { state: 'controlling', since: 1 } });
    await h({ kind: 'ask', id: ++n, review: review(t) });
    await p.waitForTimeout(700);
    const { card, chip } = await look(p), where = `${lang}, ${style}`;
    if (!card || !chip) wrong.push(`${where}: ${card ? 'no chip' : 'no card'}`);
    else if (chip[1] < card[3] + 4) wrong.push(`${where}: the chip isn't under the card (${Math.round(chip[1])}, and the card ends at ${Math.round(card[3])})`);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `${style}-${lang}.png`) });
    await p.close();
  }
}
await browser?.close();
assert.deepEqual(wrong, [], wrong.join('\n'));
console.log('beside-mascot tests: passed');
