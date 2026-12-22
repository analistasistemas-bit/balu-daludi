// The panel's menu with the keyboard: Tab reaches every item, and the one with the focus keeps its name readable (a
// contrast of 4.5 or more, measured on the pixels, with the mouse over it too) inside its white frame.
// In a real Chrome. Pictures: BALU_SHOTS=<folder>.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chrome } from './chromewindow.mjs';

const browser = await chrome();
if (!browser) process.exit(0);
const wrong = [];
for (const lang of ['pt', 'en']) {
  const page = await browser.newPage({ viewport: { width: 560, height: 560 }, reducedMotion: 'reduce' });
  await page.goto(`${new URL('../../../panel/index.html', import.meta.url).href}?lang=${lang}`);
  await page.waitForSelector('.navi');
  const ids = await page.$$eval('.navi', (b) => b.filter((x) => x.getClientRects().length).map((x) => x.id)), seen = new Set();
  assert.ok(ids.length >= 9, `the menu: ${ids}`);
  // The item's most common colour inside its frame against its text's, and its edge (the frame) against that.
  const look = async (id) => {
    const png = (await page.locator(`#${id}`).screenshot({ animations: 'disabled' })).toString('base64');
    return page.evaluate(async ([id, png]) => {
      const img = new Image(); img.src = `data:image/png;base64,${png}`; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const lum = (rgb) => { const [r, gr, b] = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * gr + 0.0722 * b; };
      const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
      const d = g.getImageData(8, 8, c.width - 16, c.height - 16).data, n = new Map();
      for (let i = 0; i < d.length; i += 4) { const k = `${d[i]},${d[i + 1]},${d[i + 2]}`; n.set(k, (n.get(k) ?? 0) + 1); }
      const bg = [...n].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number);
      const text = getComputedStyle(document.getElementById(id)).color.match(/\d+/g).slice(0, 3).map(Number);
      return { text: contrast(text, bg), frame: contrast([...g.getImageData(c.width >> 1, 1, 1, 1).data].slice(0, 3), bg) };
    }, [id, png]);
  };
  for (let i = 0; i < 60 && seen.size < ids.length; i++) {
    await page.keyboard.press('Tab');
    const id = await page.evaluate(() => document.activeElement?.id);
    if (!ids.includes(id) || seen.has(id)) continue;
    seen.add(id);
    for (const how of ['keyboard', 'keyboard and mouse']) {
      if (how === 'keyboard') await page.mouse.move(400, 5); else await page.hover(`#${id}`);
      await page.waitForTimeout(200); // the colours settle
      const r = await look(id);
      if (r.text < 4.5) wrong.push(`${lang} ${id}, ${how}: contrast ${r.text.toFixed(2)}`);
      if (r.frame < 3) wrong.push(`${lang} ${id}, ${how}: the focus doesn't show (${r.frame.toFixed(2)})`);
      if (process.env.BALU_SHOTS && id === 'nav-abilities' && how === 'keyboard') await page.screenshot({ path: path.join(process.env.BALU_SHOTS, `nav-focus-${lang}.png`) });
    }
  }
  assert.deepEqual([...seen], ids, 'Tab reaches every item, in order');
  await page.close();
}
await browser.close();
assert.deepEqual(wrong, [], 'every item stays readable with the keyboard');
console.log('nav-focus.test.mjs passed');
process.exit(0);
