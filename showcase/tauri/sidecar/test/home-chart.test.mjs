// The Home chart's days: a visible space between every two neighbours, whatever the window's width, in Portuguese and
// English. A narrow chart shows one letter per day. Each bar reaches its value on the scale, and one typed message is
// counted in the singular. Numbers of up to five digits, 14 days in a row, never touch. The real page in a real Chrome (its preview data, then days of known sizes).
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
// Days of known sizes: each bar reaches its value on the scale (its number is above it, on nothing else), and the text of
// each day counts right.
const day = (i, voice, text) => { const d = new Date(); d.setDate(d.getDate() - i); return { date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, voice, text }; };
for (const [lang, one, two, none] of [['pt', '1 por voz, 1 digitada', '6 por voz, 2 digitadas', '4 por voz, 0 digitadas'], ['en', '1 by voice, 1 typed', '6 by voice, 2 typed', '4 by voice, 0 typed']]) {
  const page = await browser.newPage({ viewport: { width: 960, height: 620 }, reducedMotion: 'reduce' });
  await page.goto(`${PAGE}?lang=${lang}&page=home`);
  await page.waitForSelector('.col-day', { timeout: 60000 });
  const days = [day(3, 6, 2), day(2, 4, 0), day(1, 1, 1), day(0, 0, 1)];
  const got = await page.evaluate((list) => {
    window.__dashboard({ type: 'home', name: 'Ana', totals: { conversations: 1, messages: 1, approved: 1 }, days: list, since: 1 });
    const y = (n) => { const b = n.getBoundingClientRect(); return b.top + b.height / 2; }, axis = [...document.querySelectorAll('.chart-axis span')];
    const hint = document.querySelector('#home-chart .card-hint').getBoundingClientRect().bottom;
    return { scale: axis.map((n) => [Number(n.textContent), y(n)]), hint, cols: [...document.querySelectorAll('.chart-cols .col')].map((c) => ({ title: c.title, n: Number(c.querySelector('.col-n').textContent), top: c.querySelector('.bar').getBoundingClientRect().top, num: c.querySelector('.col-n').getBoundingClientRect().toJSON() })) };
  }, days);
  const [[max, top], , [, zero]] = got.scale;
  assert.equal(max, 8, `${lang}: the scale's top`);
  for (const c of got.cols) {
    const at = zero - (c.n / max) * (zero - top);
    if (!(Math.abs(c.top - at) <= 1.5)) bad.push(`${lang}: the bar of ${c.n} is ${(c.top - at).toFixed(1)}px below its value`);
    if (!(c.num.bottom <= c.top && c.num.top >= got.hint)) bad.push(`${lang}: the number of ${c.n} touches something`);
  }
  assert.deepEqual(got.cols.slice(0, 3).map((c) => c.title.replace(/^.*?: /, '')), [two, none, one], lang);
  assert.match(got.cols[3].title, lang === 'pt' ? /, 1 digitada$/ : /, 1 typed$/);
  if (process.env.BALU_SHOTS) await page.locator('#home-chart').screenshot({ path: path.join(process.env.BALU_SHOTS, `chart-${lang}.png`) });
  await page.close();
}
// 14 days in a row of 1 to 5 digits: no two numbers touch, each is whole over its own bar, and its tooltip and the table
// for a screen reader have it in full.
for (const lang of ['pt', 'en']) for (const [width, height] of SIZES) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
  await page.goto(`${PAGE}?lang=${lang}&page=home`);
  await page.waitForSelector('.col-day', { timeout: 60000 });
  for (const digits of [1, 2, 3, 4, 5]) {
    const most = 10 ** digits - 1, days = Array.from({ length: 14 }, (_, i) => day(13 - i, most - (i % 3), 0));
    const got = await page.evaluate(async (list) => {
      window.__dashboard({ type: 'home', name: 'Ana', totals: {}, days: list, since: 1 });
      await document.fonts.ready;
      const box = (n) => { const r = document.createRange(); r.selectNodeContents(n); const b = r.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; };
      const card = document.querySelector('#home-chart'), dates = [...card.querySelectorAll('.col-date')].filter((n) => getComputedStyle(n).visibility === 'visible').map(box);
      return { card: card.getBoundingClientRect().right, hint: card.querySelector('.card-hint').getBoundingClientRect().bottom, dates, table: [...card.querySelectorAll('#chart-table tbody tr')].map((r) => Number(r.cells[1].textContent)),
        cols: [...card.querySelectorAll('.col')].map((c) => ({ n: Number(c.querySelector('.col-n').textContent), title: c.title, bar: c.querySelector('.bar').getBoundingClientRect().top, up: getComputedStyle(c.querySelector('.col-n')).writingMode !== 'horizontal-tb', ...box(c.querySelector('.col-n')) })) };
    }, days);
    const where = `${lang} ${width}x${height}, ${digits} digits`, near = (l) => Math.min(...l.slice(1).map((b, i) => b.left - l[i].right));
    // Standing up, a number's box is wider than its figures, 8px tall.
    if (!(near(got.cols) + (got.cols[0].up ? got.cols[0].right - got.cols[0].left - 8 : 0) >= GAP)) bad.push(`${where}: ${near(got.cols).toFixed(1)}px between two numbers`);
    if (!(near(got.dates) >= 4)) bad.push(`${where}: ${near(got.dates).toFixed(1)}px between two dates`);
    if (!got.cols.every((c) => c.bottom <= c.bar && c.top >= got.hint && c.right <= got.card)) bad.push(`${where}: a number touches something`);
    assert.deepEqual(got.cols.map((c) => c.n), days.map((d) => d.voice), where); assert.deepEqual(got.table, days.map((d) => d.voice), where);
    assert.ok(got.cols.every((c) => c.title.includes(String(c.n))), `${where}: the tooltip`);
  }
  await page.close();
}
await browser.close();
assert.deepEqual(bad, [], 'space between every two neighbours, and bars as tall as their values');
for (const lang of ['pt', 'en']) { // with room, the short names stay
  assert.ok(seen[`${lang} 1200`].every((n) => n === 3), `${lang} 1200: ${seen[`${lang} 1200`]}`);
  assert.ok(seen[`${lang} 960`].every((n) => n >= 1));
}
console.log('home-chart.test.mjs passed');
process.exit(0);
