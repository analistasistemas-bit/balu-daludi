// The guided tour's hint ("General > Help has the Guided tour…", 12 s at the foot of the panel) never covers the arrows of
// a page with several pages: What's new, where it comes up right after an update. The real panel (its preview) in a real
// Chrome, pressed with a real mouse. Run: npm test. Pictures: BALU_SHOTS=<folder>.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chrome } from './chromewindow.mjs';

const PANEL = new URL('../../../panel/index.html', import.meta.url).href, SHOTS = process.env.BALU_SHOTS;
const browser = await chrome();
for (const lang of browser ? ['pt', 'en'] : []) {
  const page = await browser.newPage({ viewport: { width: 420, height: 640 }, reducedMotion: 'reduce' }), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${PANEL}?updates=on&lang=${lang}&tab=whatsnew&tour=update`);
  await page.click('.bt-card [data-tour="later"]');
  await page.locator('.bt-hint:not([hidden])').waitFor(); await page.waitForTimeout(300);
  const box = (s) => page.evaluate((x) => { const r = [...document.querySelectorAll(x)].find((n) => n.offsetHeight)?.getBoundingClientRect(); return r && { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; }, s);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `novidades-dica-${lang}.png`) });
  const hint = await box('.bt-hint'), arrows = await box('#pane-whatsnew .pager');
  assert.ok(arrows, `${lang}: What's new has more than one page`);
  assert.ok(hint.bottom <= arrows.top || hint.top >= arrows.bottom, `${lang}: the hint is over the arrows: ${JSON.stringify({ hint, arrows })}`);
  assert.ok(hint.top >= 0 && hint.bottom <= 640, `${lang}: whole, on the panel`);
  const n = () => page.textContent('#pane-whatsnew .pnum');
  assert.match(await n(), /^1 \//);
  await page.mouse.click(arrows.right - 8, (arrows.top + arrows.bottom) / 2);
  assert.match(await n(), /^2 \//, `${lang}: the next page, with the hint still up`);
  assert.ok(await box('.bt-hint'), `${lang}: the hint is still up`);
  // A page with no arrows: at the very foot, as always.
  await page.click('#nav-general');
  assert.equal(await page.locator('#pane-general .pfoot').count(), 0);
  assert.equal((await box('.bt-hint')).bottom, 632, `${lang}: at the foot of a page without arrows`);
  assert.deepEqual(errors, [], `${lang}: no errors on the page`);
  await page.close();
}
await browser?.close();
console.log('tour-hint.test.mjs passed');
