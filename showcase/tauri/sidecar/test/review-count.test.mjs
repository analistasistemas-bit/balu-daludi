// "Waiting for you" says how many requests wait, at once, while the open card stays as it is: the same element, "See all"
// open, scrolled and focused where it was, its buttons still under the mouse. The number goes down with an answer and with
// a request that goes away on its own (its time ran out, Stop everything). Screen readers hear the number, not the card.
// In a real Chrome, on the real big window, in its standard size and its smallest. Pictures: BALU_SHOTS=<folder>.
import assert from 'node:assert/strict';
import path from 'node:path';
import { makeReview } from '../safety.mjs';
import { chrome } from './chromewindow.mjs';

const browser = await chrome();
if (!browser) process.exit(0);
const long = Array.from({ length: 60 }, (_, i) => `line ${i + 1}: check the sales sheet of this store`).join('\n');
const CARDS = {
  short: { kind: 'other', action: 'Create an event', app: 'Calendar', target: 'Lunch', text: 'Friday' },
  mail: { kind: 'send', action: 'Send an email in Gmail', app: 'Gmail', target: 'ana@example.com', targetKind: 'recipient', text: long, risk: 'It can change, send or delete things in this app.' },
};
const SAY = {
  pt: { count: (k) => `${k} esperando`, said: (k) => `Aguardando você: ${k}`, none: 'Nada aguardando sua aprovação.', more: (k) => new RegExp(`\\b${k}\\b.* depois deste`) },
  en: { count: (k) => `${k} waiting`, said: (k) => `Waiting for you: ${k}`, none: 'Nothing waiting for your approval.', more: (k) => new RegExp(`^${k} more after this one$`) },
};
let n = 0;
const item = (k) => ({ id: `r${++n}`, nonce: `n${n}`, ...makeReview(CARDS[k]) });
const wrong = [];

for (const lang of ['pt', 'en']) for (const [width, height] of [[960, 620], [1200, 760]]) for (const kind of ['short', 'mail']) for (const all of kind === 'mail' ? [false, true] : [false]) {
  const at = `${lang} ${width}x${height} ${kind}${all ? ' see-all' : ''}`, say = SAY[lang];
  const is = (got, want, what) => { try { assert.deepEqual(got, want); } catch { wrong.push(`${at}: ${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`); } };
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
  page.on('pageerror', (e) => wrong.push(`${at}: ${e.message}`));
  await page.addInitScript((l) => {
    window.JARVIS_LANG = l; window.said = [];
    window.__TAURI__ = { core: { invoke: async (c, a) => { if (a?.msg) window.said.push(a.msg); return null; } } };
  }, lang);
  await page.goto(`${new URL('../../../dashboard/index.html', import.meta.url).href}?page=home`);
  await page.waitForFunction(() => window.__dashboard && document.querySelector('#box-wait h3'));
  // Measured only once a frame at this size was drawn whole: "See all" is there until the frame's ResizeObserver hides it
  // (review-card.js fit), before anything is painted, and a browser just opened can take a while to draw its first one.
  const drawn = (w = width, h = height) => page.waitForFunction(([x, y]) => innerWidth === x && innerHeight === y && new Promise((ok) => { requestAnimationFrame(() => requestAnimationFrame(() => ok(true))); }), [w, h]);
  const feed = async (items) => { await page.evaluate((i) => window.__dashboard({ kind: 'reviews', items: i }), items); await drawn(); };
  const look = () => page.evaluate(() => {
    const place = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join(); };
    const c = document.querySelector('.wait-first'), more = document.querySelector('.wait-more'), rest = document.querySelector('.wait-rest');
    const whole = (e) => { const r = e.getBoundingClientRect(), q = document.querySelector('#box-wait').getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === e && (c.classList.contains('is-open') || (r.top >= q.top && r.bottom <= q.bottom)); };
    return {
      count: document.querySelector('#h-wait .count')?.textContent ?? null, label: document.querySelector('#h-wait .count')?.getAttribute('aria-label') ?? null,
      said: [...document.querySelectorAll('#live [role="status"]')].filter((e) => e.id !== 'live-status' && !e.closest('.wait-first')).map((e) => e.textContent).join('|'),
      card: c && {
        same: c === window.kept, open: c.classList.contains('is-open'), scroll: c.querySelector('.balu-review-rows').scrollTop, focus: c === document.activeElement,
        no: place(c.querySelector('[data-answer="no"]')), yes: place(c.querySelector('[data-answer="yes"]')), whole: ['no', 'yes'].every((k) => whole(c.querySelector(`[data-answer="${k}"]`))),
      },
      more: more?.textContent ?? '', moreShows: !!more && more.offsetHeight > 0 && more.getBoundingClientRect().bottom <= rest.getBoundingClientRect().bottom + 1,
    };
  });
  const shot = async (name) => { if (process.env.BALU_SHOTS) await page.screenshot({ path: path.join(process.env.BALU_SHOTS, `${at} ${name}.png`.replaceAll(' ', '-')) }); };
  await page.evaluate(() => { window.__dashboard({ kind: 'status', status: { state: 'listening' } }); window.__dashboard({ kind: 'now', text: 'Reading the notes list' }); });

  // One request, being read: scrolled, focused, "See all" open or not.
  const [a, b, c, d] = [item(kind), item('mail'), item('short'), item('mail')];
  await feed([a]);
  if (all) await page.click('.balu-review-all');
  await page.evaluate(() => { const c = window.kept = document.querySelector('.wait-first'); c.querySelector('.balu-review-rows').scrollTop = 90; c.focus(); });
  await drawn();
  const one = await look();
  is([one.count, one.label, one.said], ['1', say.count(1), say.said(1)], 'the number with one request');
  // Its state is really what the rest compares with.
  is([one.card.open, one.card.focus, one.card.scroll > 0, one.card.whole], [all, true, kind === 'mail', true], 'the open card');
  await shot('1');

  // Three more: 4, and the card untouched. Then one and all of them go away on their own, and one comes back.
  const same = async (items, k, name) => {
    await feed(items);
    const now = await look();
    is([now.count, now.label, now.said], [String(k), say.count(k), say.said(k)], `the number, ${name}`);
    is(now.card, one.card, `the card, ${name}`);
    if (k > 1) { if (!say.more(k - 1).test(now.more)) wrong.push(`${at}: "${now.more}", ${name}`); } else is(now.more, '', `no others, ${name}`);
    if (k > 1 && !all && !now.moreShows) wrong.push(`${at}: the line with the others is cut, ${name}`);
  };
  await same([a, b, c, d], 4, 'three more came'); await shot('4');
  await same([a, c, d], 3, 'one ran out');
  await same([a], 1, 'the others ran out');
  await same([a, b], 2, 'one more came');
  await same([a, b, c, d], 4, 'four again');

  // Another window size, with the card open: laid out again, whole.
  if (!all) {
    await page.setViewportSize({ width: 960, height: 600 }); await drawn(960, 600);
    is((await look()).card.whole, true, 'the buttons, whole in a smaller window');
    await page.setViewportSize({ width, height }); await drawn();
    is((await look()).card.whole, true, 'the buttons, whole back in this size');
  }

  // Answered: the next one opens and the number goes down, before and after the sidecar says so.
  await page.waitForTimeout(500); await page.click('.wait-first [data-answer="no"]');
  let now = await look();
  is([now.count, now.label, now.said, now.card.same], ['3', say.count(3), say.said(3), false], 'the number after an answer');
  await feed([b, c, d]);
  now = await look();
  is([now.count, now.card.whole], ['3', true], 'and once the sidecar sends the list');
  // Drawn with others, which then go away: the card stays put too.
  await page.evaluate(() => { window.kept = document.querySelector('.wait-first'); });
  const three = (await look()).card;
  await feed([b]);
  now = await look();
  is([now.count, now.said, now.card], ['1', say.said(1), three], 'left alone');
  // The open one runs out: the next takes its place, with its number. Stop everything: none.
  await feed([b, c, d]); await feed([c, d]);
  now = await look();
  is([now.count, now.said, now.card.same, now.card.whole], ['2', say.said(2), false, true], 'the open one ran out');
  await feed([]);
  now = await look();
  is([now.count, now.said, now.card], [null, say.none, null], 'Stop everything');
  await page.close();
}
await browser.close();
assert.deepEqual(wrong, [], 'the number of requests waiting is right and the open card stays as it is');
console.log('review-count.test.mjs passed');
process.exit(0);
