// Approve and Don't, whole and clickable on every review card, whatever its size: on the big window's Live column (its
// standard size, a low one and its smallest, one request and more, with at least 6 lines of the message in view) and on the card beside the mascot. Only the details scroll.
// In a real Chrome, on the real pages, with test cards. Pictures: BALU_SHOTS=<folder>.
import assert from 'node:assert/strict';
import path from 'node:path';
import { makeReview } from '../safety.mjs';
import { chrome } from './chromewindow.mjs';

const browser = await chrome();
if (!browser) process.exit(0);
const wrong = [];
const long = Array.from({ length: 60 }, (_, i) => `line ${i + 1}: check the sales sheet of this store`).join('\n');
const CARDS = {
  short: { kind: 'other', action: 'Create an event', app: 'Calendar', target: 'Lunch', text: 'Friday' },
  send: { kind: 'send', action: 'Send an email in Gmail', app: 'Gmail', target: 'ana@example.com', targetKind: 'recipient', text: long },
  mail: { kind: 'send', action: 'Send an email in gmail', app: 'gmail', target: 'ana@example.com', targetKind: 'recipient', text: `subject: The week\n\nbody: ${long}`, risk: 'It can change, send or delete things in this app.' },
  delete: { kind: 'delete', action: 'Run a command', app: 'Terminal', target: '~/Documents/old-report.pdf', targetKind: 'file', text: `${long}\nrm ~/Documents/old-report.pdf`, textKind: 'command', risk: 'This command deletes files.' },
  huge: { kind: 'delete', action: 'Delete the items of a very long list. '.repeat(20), app: 'Google Drive', target: 'a-long-file-name-'.repeat(30), targetKind: 'file', text: long, risk: 'This deletes many files at once. '.repeat(20) },
};
let n = 0;
const item = (k) => ({ id: `r${++n}`, nonce: `n${n}`, ...makeReview(CARDS[k] ?? CARDS.huge), ...(k === 'tooBig' ? { textMore: 7 } : {}) });

/** What is wrong with the card's buttons: cut by the window or by a box around them, or covered. */
const buttons = (page, card) => page.$eval(card, (el) => {
  const bad = [];
  for (const k of ['no', 'yes']) {
    const b = el.querySelector(`[data-answer="${k}"]`), r = b.getBoundingClientRect();
    if (r.width < 30 || r.height < 24) bad.push(`${k}: too small`);
    if (r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth) bad.push(`${k}: outside the window`);
    for (let p = b.parentElement; p && p !== document.body; p = p.parentElement) {
      const q = p.getBoundingClientRect();
      if (r.top < q.top || r.bottom > q.bottom || r.left < q.left || r.right > q.right) bad.push(`${k}: cut by ${p.id || p.className}`);
    }
    for (const [x, y] of [[r.left + 5, r.top + 5], [r.right - 5, r.top + 5], [r.left + 5, r.bottom - 5], [r.right - 5, r.bottom - 5], [r.left + r.width / 2, r.top + r.height / 2]]) {
      const at = document.elementFromPoint(x, y);
      if (at !== b) { bad.push(`${k}: covered by ${at?.id || at?.className || 'nothing'}`); break; }
    }
  }
  const rows = el.querySelector('.balu-review-rows'), h = rows.getBoundingClientRect().height;
  if (h < 50 && rows.scrollHeight > h + 1) bad.push(`only ${Math.round(h)}px of the details show`);
  for (let p = el; p && p !== document.body; p = p.parentElement) {
    if (p.scrollHeight > p.clientHeight + 1 && ['auto', 'scroll'].includes(getComputedStyle(p).overflowY)) bad.push(`${p.id || p.className} scrolls too`);
  }
  // The whole details can be reached, and the buttons stay where they are.
  const top = el.querySelector('[data-answer="yes"]').getBoundingClientRect().top;
  rows.scrollTop = 1e7;
  const last = rows.lastElementChild.getBoundingClientRect();
  if (last.bottom > rows.getBoundingClientRect().bottom + 2) bad.push('the end of the details is out of reach');
  if (el.querySelector('[data-answer="yes"]').getBoundingClientRect().top !== top) bad.push('the buttons scroll');
  rows.scrollTop = 0;
  return bad;
});
/** Lines of the message in view, whole, before a scroll or See all. */
const lines = (page, card) => page.$eval(card, (el) => {
  const pre = el.querySelector('.balu-review-text'), rows = el.querySelector('.balu-review-rows'), css = getComputedStyle(pre);
  const r = document.createRange(); r.selectNodeContents(pre);
  return Math.floor((rows.getBoundingClientRect().bottom - r.getBoundingClientRect().top + 1) / parseFloat(css.lineHeight));
});
const click = async (page, card, k) => { // a person's click: at the place, whatever is there
  const r = await page.$eval(`${card} [data-answer="${k}"]`, (b) => { const q = b.getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; });
  await page.mouse.click(...r);
};
const answers = async (page) => (await page.evaluate(() => window.said)).filter((m) => m.type === 'answer').map((m) => `${m.id} ${m.text}`);
const note = async (page, name, bad) => {
  if (process.env.BALU_SHOTS) await page.screenshot({ path: path.join(process.env.BALU_SHOTS, `${name.replaceAll(' ', '-')}.png`) });
  for (const b of bad) { wrong.push(`${name}: ${b}`); console.error(`FAIL ${name}: ${b}`); }
};
const open = async (url, size, lang) => {
  const page = await browser.newPage({ viewport: size, reducedMotion: 'reduce' });
  page.on('pageerror', (e) => wrong.push(`page: ${e.message}`));
  await page.addInitScript((l) => {
    window.JARVIS_LANG = l; window.said = [];
    window.__TAURI__ = { core: { invoke: async (c, a) => { if (a?.msg) window.said.push(a.msg); return null; } } };
  }, lang);
  await page.goto(url);
  return page;
};

// ---------- the Live column ----------
for (const lang of ['pt', 'en']) for (const [width, height] of [[1200, 760], [1200, 921], [1200, 701], [960, 620]]) {
  const page = await open(`${new URL('../../../dashboard/index.html', import.meta.url).href}?lang=${lang}&page=home`, { width, height }, lang);
  await page.waitForFunction(() => window.__dashboard && document.querySelector('#box-wait h3'));
  const at = `${lang} ${width}x${height}`, feed = (items) => page.evaluate((i) => window.__dashboard({ kind: 'reviews', items: i }), items);
  // The column as it is in use: listening, something going on now and a log.
  await page.evaluate(() => {
    window.__dashboard({ kind: 'status', status: { state: 'listening' } });
    window.__dashboard({ kind: 'now', text: 'Reading the notes list, then the long one about the summer trip' });
    window.__dashboard({ kind: 'log', items: Array.from({ length: 9 }, (_, i) => ({ id: i, t: Date.now(), action: `Open file ${i}`, app: 'Finder', result: 'ok' })) });
  });
  for (const k of [...Object.keys(CARDS), 'tooBig']) for (const many of [1, 2, 4, 6]) {
    await feed([]);
    await feed(Array.from({ length: many }, (_, i) => item(i ? 'send' : k)));
    await page.waitForSelector('.wait-first .balu-review-buttons');
    await page.waitForTimeout(60);
    const bad = await buttons(page, '.wait-first');
    if (!(await page.$eval('#stop', (e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }))) bad.push('Stop everything is cut');
    if ((k === 'send' || k === 'mail') && many < 6) { const seen = await lines(page, '.wait-first'); if (process.env.BALU_LINES) console.log(at, k, many, seen); if (!(seen >= 6)) bad.push(`only ${seen} lines of the message in view`); }
    if (many === 2 && !(await page.$eval('.wait-mini', (e) => { const r = e.getBoundingClientRect(), q = document.querySelector('.wait-rest').getBoundingClientRect(); return r.bottom <= q.bottom + 1; }))) bad.push('the second request is cut');
    await note(page, `live ${at} ${k} ${many}`, bad);
  }
  // Real clicks: Approve the first of two, then Don't on the other.
  const two = [item('delete'), item('send')];
  await page.evaluate(() => { window.said = []; });
  await feed([]); await feed(two);
  await page.waitForTimeout(600); await click(page, '.wait-first', 'yes');
  await page.waitForTimeout(600);
  if (await page.$('.wait-first')) await click(page, '.wait-first', 'no');
  const got = await answers(page);
  if (got.join() !== `${two[0].id} yes,${two[1].id} null`) await note(page, `live ${at} clicks`, [`the clicks answered ${JSON.stringify(got)}`]);
  await page.close();
}

// ---------- beside the mascot ----------
for (const lang of ['pt', 'en']) for (const [width, height] of [[1280, 720], [1024, 420]]) {
  const page = await open(new URL('../../../desktop.html', import.meta.url).href, { width, height }, lang);
  await page.waitForFunction(() => window.__jarvisHost && window.BaluLive?.renderReview);
  for (const k of Object.keys(CARDS)) for (const [x, y] of [[20, 20], [width - 10, height - 10]]) {
    const r = item(k), card = '#balu-review-card';
    await page.evaluate(([r, x, y]) => { window.said = []; window.__jarvisPtr(x, y); window.__jarvisHost({ kind: 'ask', id: r.id, placeholder: 'x', choices: ['a', 'b'], review: r }); }, [r, x, y]);
    await page.waitForSelector(`${card}:not([hidden]) .balu-review-buttons`);
    await page.waitForTimeout(500);
    const name = `mascot ${lang} ${width}x${height} ${k} ${x === 20 ? 'corner' : 'far-corner'}`;
    await note(page, name, await buttons(page, card));
    const say = x === 20 ? 'yes' : 'no';
    await click(page, card, say);
    const got = await answers(page);
    if (got.join() !== `${r.id} ${say === 'yes' ? 'yes' : null}`) await note(page, name, [`the click on ${say} answered ${JSON.stringify(got)}`]);
    await page.evaluate((id) => window.__jarvisHost({ kind: 'cancel_ask', id }), r.id);
  }
  await page.close();
}
await browser.close();
assert.deepEqual(wrong, [], "Approve and Don't are whole and clickable");
console.log('review-buttons.test.mjs passed');
process.exit(0);
