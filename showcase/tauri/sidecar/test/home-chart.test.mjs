// The Home chart's days: a visible space between every two neighbours, whatever the window's width, in Portuguese and
// English. The real page in a real Chrome (its preview data). A narrow chart shows one letter per day.
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chrome } from './chromewindow.mjs';

const PAGE = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'dashboard', 'index.html')).href;
const SIZES = [[900, 620], [960, 620], [1000, 700], [1081, 700], [1200, 760], [1440, 900]];
const GAP = 5; // px: two words closer than that read as one
const browser = await chrome();
if (!browser) process.exit(0);
const bad = [], seen = {};
for (const lang of ['pt', 'en']) for (const [width, height] of SIZES) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
  await page.goto(`${PAGE}?lang=${lang}&page=home`);
  await page.waitForSelector('.col-day', { timeout: 60000 });
  const rows = await page.evaluate(async () => {
    await document.fonts.ready;
    const box = (n) => { const r = document.createRange(); r.selectNodeContents(n); const b = [...r.getClientRects()].filter((q) => q.width); return { text: n.innerText, left: Math.min(...b.map((q) => q.left)), right: Math.max(...b.map((q) => q.right)) }; };
    return ['.col-day', '.col-date'].map((q) => [...document.querySelectorAll(`.chart-cols ${q}`)].filter((n) => getComputedStyle(n).visibility === 'visible').map(box));
  });
  assert.equal(rows[0].length, 14, `${lang} ${width}: the 14 days`);
  assert.ok(rows[1].length === 14 || (width < 960 && rows[1].length === 7), `${lang} ${width}: their dates`);
  assert.equal(rows[1].at(-1).text, String(new Date().getDate()), `${lang} ${width}: today has its date`);
  for (const row of rows) {
    row.slice(1).forEach((b, i) => { const gap = b.left - row[i].right; if (!(gap >= GAP)) bad.push(`${lang} ${width}x${height} ${row[i].text}/${b.text}: ${gap.toFixed(1)}`); });
  }
  seen[`${lang} ${width}`] = rows[0].slice(-7).map((b) => b.text.length);
  await page.close();
}
await browser.close();
assert.deepEqual(bad, [], 'space between every two neighbours');
for (const lang of ['pt', 'en']) { // with room, the short names stay
  assert.ok(seen[`${lang} 1200`].every((n) => n === 3), `${lang} 1200: ${seen[`${lang} 1200`]}`);
  assert.ok(seen[`${lang} 960`].every((n) => n >= 1));
}
console.log('home-chart.test.mjs passed');
process.exit(0);
