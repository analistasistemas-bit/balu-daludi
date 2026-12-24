// The setup guide's shortcuts step in its own window: every row is whole, or the step scrolls with an arrow and a faded
// edge saying there is more, with and without a question open under it and with Change open in both lists. The keyboard
// reaches every row, and what has the focus is in view, clear of the fade. In a real Chrome, Portuguese and English, on
// the page's sample data. Pictures: BALU_SHOTS=<folder>.
import assert from 'node:assert/strict';
import path from 'node:path';
import { LIVE_SCREEN_NOTICE } from '../livecall.mjs';
import { chrome } from './chromewindow.mjs';

const PAGE = new URL('../../../onboarding/index.html', import.meta.url).href;
const browser = await chrome();
if (!browser) process.exit(0);
const bad = [];
/** The step as it looks now: the rows cut at its lower and upper edge, its signs, and where the focused control is. */
const look = (page) => page.evaluate(() => {
  const s = document.getElementById('step-keys'), b = s.getBoundingClientRect(), more = document.getElementById('more-down'), m = more?.getBoundingClientRect();
  const f = document.activeElement, r = f.getBoundingClientRect(), style = getComputedStyle(s), mask = style.maskImage || style.webkitMaskImage || 'none';
  const parts = [...s.querySelectorAll('.kline > *, .kline :is(h2, p), .try, .chord')].map((n) => n.getBoundingClientRect()).filter((q) => q.height);
  return { below: parts.filter((q) => q.bottom > b.bottom + 1).length, above: parts.filter((q) => q.top < b.top - 1).length,
    sign: !!m?.height && document.elementFromPoint(m.left + m.width / 2, m.top + m.height / 2)?.closest('#more-down') === more && m.top < b.bottom && m.bottom <= innerHeight, fade: mask !== 'none',
    focus: s.contains(f) ? f.id || f.getAttribute('aria-label') : '', inside: r.top >= b.top + (s.scrollTop > 4 ? 28 : 0) && r.bottom <= b.bottom - (s.scrollHeight - s.clientHeight - s.scrollTop > 4 ? 34 : 0),
    end: s.scrollHeight - s.clientHeight - s.scrollTop <= 1 };
});
/** The next frame has the sign right: the page draws it when its room changes. */
const steady = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

try {
  for (const lang of ['pt', 'en']) for (const notice of [false, true]) for (const list of ['', 'talk', 'write']) {
    const page = await browser.newPage({ viewport: { width: 780, height: 540 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(60000);
    await page.goto(`${PAGE}?lang=${lang}&step=6&granted=1`);
    await page.waitForFunction(() => document.querySelector('#snap-caps .cap')?.getClientRects().length);
    await page.evaluate(() => document.fonts.ready);
    const where = `${lang}${notice ? ', a question open' : ''}${list ? `, Change open in ${list}` : ''}`;
    const check = async (what, focused) => {
      await steady(page);
      const l = await look(page);
      if ((l.below > 0) !== l.sign) bad.push(`${where}, ${what}: ${l.below} parts below the edge, ${l.sign ? 'a' : 'no'} sign`);
      if ((l.below || l.above) && !l.fade) bad.push(`${where}, ${what}: cut with no fade`);
      if (focused && !l.inside) bad.push(`${where}, ${what}: ${l.focus} has the focus out of view`);
      return l;
    };
    if (list) await page.click(`#${list}-change`);
    if (notice) await page.evaluate(([text, pt]) => window.__onboard({ kind: 'ask', id: 'q', nonce: 'x', notice: true, placeholder: pt ? globalThis.JARVIS_PT_BR[text] : text, choices: pt ? ['Continuar', 'Agora não'] : ['Continue', 'Not now'] }), [LIVE_SCREEN_NOTICE, lang === 'pt']);
    const first = await check('as it opens', !!list);
    if (process.env.BALU_SHOTS) await page.screenshot({ path: path.join(process.env.BALU_SHOTS, `guide-more-${lang}${notice ? '-notice' : ''}${list ? `-${list}` : ''}.png`) });
    // From the title on, Tab goes through every row; each is in view when it has the focus.
    await page.focus('#h-3');
    const met = [];
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      const l = await check(`Tab ${i + 1}`, i < (list ? 5 : 4)), at = l.focus;
      if (!at) break;
      met.push(at);
      if (/^(Hold|Tap|Segure|Toque)/.test(at)) for (let k = 0; k < 5; k++) { await page.keyboard.press('ArrowRight'); await check(`arrow ${k + 1}`, true); }
    }
    for (const id of ['talk-change', 'write-change', 'summon-change', 'snap-change']) assert.ok(met.includes(id), `${where}: Tab reaches ${id} (${met})`);
    // The arrow gets there too, with the focus where it was.
    await page.evaluate(() => { document.getElementById('step-keys').scrollTop = 0; });
    await steady(page);
    if (first.sign) {
      const had = await page.evaluate(() => document.activeElement.id);
      for (let i = 0; i < 5 && await page.isVisible('#more-down'); i++) { await page.click('#more-down'); await steady(page); }
      const l = await check('after the arrow');
      assert.ok(l.end && !l.below, `${where}: the arrow gets to the end`);
      assert.equal(await page.evaluate(() => document.activeElement.id), had, 'the focus stays');
    }
    if (notice) { // answered: the room is back, and so is the sign's word
      await page.keyboard.press('Escape');
      await page.waitForSelector('#notice', { state: 'hidden' });
      await check('after the question');
    }
    await page.close();
  }
} finally { await browser.close(); }
assert.deepEqual(bad, [], 'every row is whole or said to be there');
console.log('guide-more.test.mjs passed');
process.exit(0);
