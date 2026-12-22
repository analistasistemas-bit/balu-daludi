// Home and Connections (and the Live column beside them) down to the smallest window: no word is broken in two and no
// text leaves its card or is cut by it, in Portuguese and English, with and without a scroll bar taking room, with an
// approval waiting or not. In a real Chrome, on the preview's sample data. Pictures: BALU_SHOTS=<folder>.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chrome } from './chromewindow.mjs';

const browser = await chrome();
if (!browser) process.exit(0);
const wrong = new Set();
await Promise.all(['pt', 'en'].map(async (lang) => {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  for (const name of ['home', 'connections']) for (const reviews of [0, 3]) {
    await page.setViewportSize({ width: 960, height: 620 });
    await page.goto(`${new URL('../../../dashboard/index.html', import.meta.url).href}?lang=${lang}&page=${name}&reviews=${reviews}`);
    await page.waitForSelector(name === 'home' ? '.stat' : '.app-row');
    await page.waitForFunction(() => document.querySelector('#box-now .now'));
    await page.evaluate(() => document.fonts.ready);
    if (name === 'connections') {
      await page.locator('#more-sum').click();
      if (process.env.BALU_SHOTS) await page.evaluate(() => { const c = document.getElementById('center'); c.scrollTop += document.getElementById('conn-apps').getBoundingClientRect().top - 20; });
    }
    if (process.env.BALU_SHOTS && !reviews) await page.screenshot({ path: path.join(process.env.BALU_SHOTS, `${name}-${lang}-960.png`) });
    for (const bar of [0, 15]) for (const [w, h] of [[960, 620], [1000, 700], [1080, 700], [1081, 700], [1120, 760], [1160, 760], [1161, 760], [1200, 760]]) {
      await page.setViewportSize({ width: w, height: h });
      const bad = await page.evaluate((bar) => {
        const center = document.getElementById('center'), out = [];
        center.style.paddingInlineEnd = bar ? `${36 + bar}px` : '';
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let t = walk.nextNode(); t; t = walk.nextNode()) {
          const p = t.parentElement;
          if (!t.data.trim() || !p.closest('#center, .live') || p.closest('.sr-only, pre, code, .chart') || !p.getClientRects().length) continue;
          const card = p.closest('.card, .live-box'), r = document.createRange();
          for (const m of t.data.matchAll(/[\p{L}\p{N}]+/gu)) {
            r.setStart(t, m.index); r.setEnd(t, m.index + m[0].length);
            const lines = new Set([...r.getClientRects()].filter((x) => x.width > 0.5).map((x) => Math.round(x.top))), b = r.getBoundingClientRect();
            if (lines.size > 1) out.push(`"${m[0]}" is broken`);
            if (!card) continue;
            const c = card.getBoundingClientRect(), s = getComputedStyle(card);
            if (b.right > c.right - parseFloat(s.paddingRight) + 1 || b.left < c.left) out.push(`"${m[0]}" is over its card's edge`);
            // What doesn't scroll must hold its text whole.
            if (!/auto|scroll/.test(s.overflowY) && !p.closest('.wait-first, .wait-rest') && b.bottom > c.bottom) out.push(`"${m[0]}" is cut below`);
          }
        }
        if (center.scrollWidth > center.clientWidth) out.push('the page scrolls sideways');
        return out;
      }, bar);
      for (const b of bad) wrong.add(`${name} ${lang} ${w}x${h}${bar ? ' with a scroll bar' : ''}: ${b}`);
    }
  }
  await page.close();
}));
await browser.close();
assert.deepEqual([...wrong], [], 'every word whole and inside its card');
console.log('narrow-text.test.mjs passed');
process.exit(0);
