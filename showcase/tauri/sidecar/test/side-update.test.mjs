// Check for updates at the foot of the panel's menu, beside the version, whole at the panel's own size (560 x 560) on
// every page, in Portuguese and English, whatever its state; and nothing else in the header or the menu moves with it.
// Then the real sidecar and the real panel (chromewindow.mjs): it answers in place, "You are up to date" is Check for
// updates again after 5 s, a check in the background leaves it there, and only a click downloads. No network.
// No Chrome: skipped, or fails with BALU_REQUIRE_CHROME=1. Pictures: BALU_SHOTS=<folder>.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chrome, panelWindow } from './chromewindow.mjs';
import { killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';

process.on('exit', killAll);
const browser = await chrome();
if (!browser) process.exit(0);
const PANEL = new URL('../../../panel/index.html', import.meta.url).href, PAGES = 11;
const wrong = [];

// ---------- the look: 11 pages, both languages, every state ----------
const STATES = {
  idle: ['', { en: 'Check for updates', pt: 'Buscar atualização' }],
  checking: ['&checking', { en: 'Checking…', pt: 'Buscando…' }],
  fresh: ['&uptodate', { en: 'You are up to date', pt: 'Você está em dia' }],
  failed: ['&update=failed', { en: 'Try again', pt: 'Tentar de novo' }, { en: 'I could not update.', pt: 'Não consegui atualizar.' }],
  available: ['&update', { en: 'Update', pt: 'Atualizar' }, { en: 'Version 1.0.1 is out', pt: 'Versão 1.0.1 disponível' }],
  installing: ['&installing', { en: 'Updating…', pt: 'Atualizando…' }, { en: 'Version 1.0.1 is out', pt: 'Versão 1.0.1 disponível' }],
};
/** What's drawn: a whole box, on top at its corners, its text inside it. */
const measure = () => {
  const box = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10); };
  const whole = (e) => {
    if (!e) return 'not there';
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height) return 'not shown';
    if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) return `out of the window: ${box(e)}`;
    for (const [x, y] of [[r.left + 5, r.top + 5], [r.right - 5, r.top + 5], [r.left + 5, r.bottom - 5], [r.right - 5, r.bottom - 5], [(r.left + r.right) / 2, (r.top + r.bottom) / 2]]) {
      const at = document.elementFromPoint(x, y);
      if (at !== e && !e.contains(at)) return `covered at ${Math.round(x)},${Math.round(y)} by ${at?.id || at?.className || at?.tagName}`;
    }
    const t = document.createRange(); t.selectNodeContents(e);
    const s = t.getBoundingClientRect();
    if (s.left < r.left || s.right > r.right || s.top < r.top - 3 || s.bottom > r.bottom + 3) return `its words are cut: ${s.left},${s.right} in ${r.left},${r.right}`;
    return e.scrollWidth > e.clientWidth ? 'its words are cut' : 'whole';
  };
  const $ = (id) => document.getElementById(id), b = $('side-update');
  const lines = (e) => { const t = document.createRange(); t.selectNodeContents(e); return new Set([...t.getClientRects()].map((r) => Math.round(r.top))).size; };
  return {
    button: whole(b), label: b?.textContent, inMenu: !!b?.closest('.side'), lines: b && lines(b),
    says: $('side-says')?.textContent ?? '', saysWhole: whole($('side-says')), saysLines: $('side-says') && lines($('side-says')),
    beside: b && $('side-says') ? b.getBoundingClientRect().top - $('side-says').getBoundingClientRect().bottom : null,
    head: [...document.querySelectorAll('.head button:not([hidden]), .head h1')].map((e) => [e.id, box(e), whole(e)]),
    expand: $('head-expand').innerText.trim(),
    menu: [...document.querySelectorAll('.navi')].map((e) => [e.id, box(e), whole(e)]),
  };
};
for (const lang of ['en', 'pt']) {
  let still = null;
  for (const [state, [query, label, says]] of Object.entries(STATES)) {
    const page = await browser.newPage({ viewport: { width: 560, height: 560 }, reducedMotion: 'reduce' });
    await page.goto(`${PANEL}?updates=on&lang=${lang}${query}`);
    await page.waitForSelector('.navi');
    const ids = await page.$$eval('.navi', (b) => b.map((x) => x.id));
    assert.equal(ids.length, PAGES, 'the menu has its 11 pages');
    for (const id of ids) {
      await page.click(`#${id}`);
      await page.mouse.move(300, 300);
      const m = await page.evaluate(measure), at = `${lang} ${state} ${id}`;
      const is = (ok, what) => { if (!ok) wrong.push(`${at}: ${what}`); };
      is(m.button === 'whole', `the update button is ${m.button}`);
      is(m.label === label[lang], `it says "${m.label}"`);
      is(m.inMenu, 'it is in the menu');
      is(m.lines === 1, `on ${m.lines} lines`);
      is(says ? m.says === says[lang] : /^v\d/.test(m.says), `beside it: "${m.says}"`);
      is(m.saysWhole === 'whole' && m.saysLines === 1, `the words over it: ${m.saysWhole}, ${m.saysLines} lines`);
      is(m.beside != null && m.beside >= 0 && m.beside < 12, `${m.beside} px from the version`);
      for (const [what, , how] of [...m.head, ...m.menu]) is(how === 'whole', `${what} is ${how}`);
      is(m.expand === (lang === 'pt' ? 'Expandir' : 'Expand').toUpperCase() || m.expand === (lang === 'pt' ? 'Expandir' : 'Expand'), `Expand says "${m.expand}"`);
      still ??= JSON.stringify([m.head, m.menu]);
      is(JSON.stringify([m.head, m.menu]) === still, 'the header and the menu moved');
      if (process.env.BALU_SHOTS && ['nav-home', 'nav-general'].includes(id)) await page.screenshot({ path: path.join(process.env.BALU_SHOTS, `side-${state}-${id.slice(4)}-${lang}.png`) });
    }
    // A window as low as a small screen leaves it: the pages scroll behind, the button stays whole and Tab reaches it.
    await page.setViewportSize({ width: 560, height: 420 }); await page.waitForTimeout(200);
    const low = await page.evaluate(measure);
    if (low.button !== 'whole') wrong.push(`${lang} ${state} at 420 px: the update button is ${low.button}`);
    await page.close();
  }
}
assert.deepEqual(wrong.slice(0, 20), [], `whole on every page, in every state, moving nothing (${wrong.length} wrong)`);
console.log('ok   whole at 560 x 560 on the 11 pages, in both languages and every state');

// ---------- its face in the header says so in a bubble (a bolt; a heart as the panel opens): whole, never cut at the top ----------
{
  const page = await browser.newPage({ viewport: { width: 560, height: 560 } });
  await page.addInitScript(() => { let f; Object.defineProperty(window, '__panel', { get: () => f && ((m) => { if (m.kind === 'state') window.__state = m.state; return f(m); }), set: (v) => { f = v; } }); });
  await page.goto(`${PANEL}?updates=on&lang=pt`);
  await page.waitForFunction(() => window.__state);
  /** From when the bubble comes until it's gone (none for 5 frames; 30 s at most): how near the top it gets (px), and how many
   *  frames had it. Not over a fixed time: it moves frame by frame (panel.js loop: never more than 1/30 s in each), so in a slow
   *  browser it comes later and stays longer. */
  const watch = () => page.evaluate(async () => {
    const c = document.getElementById('avatar'), k = c.width / c.getBoundingClientRect().width, g = c.getContext('2d');
    let near = 99, seen = 0, none = 0;
    for (const end = performance.now() + 30000; performance.now() < end && !(seen && none >= 5); await new Promise(requestAnimationFrame)) {
      const d = g.getImageData(0, 0, c.width, Math.round(25 * k)).data; const rows = new Map();
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && d[i] > 200) { const y = Math.floor(i / 4 / c.width / k); rows.set(y, (rows.get(y) ?? 0) + 1 / k); }
      const top = [...rows].find(([, n]) => n > 6)?.[0]; // the bubble's edge, not a stray spark
      if (top != null) { seen++; none = 0; near = Math.min(near, top); } else none++;
    }
    return { near, inWindow: c.getBoundingClientRect().top >= 0, seen, gone: none >= 5 };
  });
  // It comes in as dots first, all over: under 0.75 s, in 26 frames at the most.
  await Promise.all([settle(700), page.evaluate(async () => { for (let i = 0; i < 26; i++) await new Promise(requestAnimationFrame); })]);
  const heart = await watch();
  const bolt = watch();
  await page.evaluate(() => window.__panel({ kind: 'state', state: { ...window.__state, update: { ...window.__state.update, available: '9.9.9' } } }));
  for (const [what, r] of [['heart', heart], ['bolt', await bolt]]) {
    assert.ok(r.seen > 5, `the ${what} shows: ${JSON.stringify(r)}`);
    assert.ok(r.inWindow && r.near >= 1, `the ${what}'s bubble is whole, not cut at the top: ${JSON.stringify(r)}`);
    assert.ok(r.gone, `the ${what} goes, within 30 s: ${JSON.stringify(r)}`);
  }
  await page.close();
  console.log('ok   the bubble over its head is whole');
}

// ---------- what it does: the real sidecar ----------
const model = await scriptedModel();
const s = await sidecar({ prefix: 'balu-side-update-', env: { JARVIS_UPDATES: '1' } });
await ready(s, model.baseUrl);
const w = await panelWindow(browser, s);
await w.show();
const foot = () => w.page.evaluate(() => { const b = document.getElementById('side-update'), h = document.querySelector('[data-k="update"]'); return { hidden: b.hidden, label: b.textContent, off: b.disabled, says: document.getElementById('side-says').textContent, help: h && [h.textContent, h.disabled, h.parentElement.querySelector('.said')?.textContent ?? ''] }; });
const shows = async (label, what, ms = 8000) => { let f; for (const end = Date.now() + ms; Date.now() < end; await settle(25)) { f = await foot(); if (!f.hidden && f.label === label) return f; } assert.fail(`${what}: ${JSON.stringify(f)}`); };
const asked = (install, from) => s.next((m) => m.type === 'update' && m.install === install, `update install ${install}`, from);
const answer = (state, more = {}) => s.send({ type: 'update_status', state, ...more });
await shows('Check for updates', 'as it opens');

// A click looks, answers there, and 5 s later it can look again.
await w.page.click('#nav-general');
let from = s.out.length;
await w.page.click('#side-update');
await asked(false, from);
let f = await shows('Checking…', 'while it looks');
assert.ok(f.off);
assert.deepEqual(f.help, ['Check for updates', true, 'Checking…'], "General's Help keeps its own and answers there");
answer('none');
f = await shows('You are up to date', 'nothing new');
const at = Date.now();
assert.ok(f.off);
assert.deepEqual(f.help, ['Check for updates', false, 'You are up to date']);
f = await shows('Check for updates', 'after a while');
const took = Date.now() - at;
assert.ok(took > 3500 && took < 7000, `about 5 s: ${took}`);
assert.ok(!f.off);
assert.deepEqual(f.help, ['Check for updates', false, ''], 'and there too');

// A check of its own, in the background: found nothing, or didn't get through. The button stays.
answer('none'); await settle(300);
assert.equal((await foot()).hidden, false, 'after a background check');
answer('error', { error: 'offline' });
await shows('Check for updates', 'a background check that failed says nothing');

// Theirs fails: it says so, and tries again.
from = s.out.length; await w.page.click('#side-update'); await asked(false, from);
answer('error', { error: 'error sending request for url' });
f = await shows('Try again', 'their check failed');
assert.equal(f.says, 'I could not update.');
from = s.out.length; await w.page.click('#side-update'); await asked(false, from);

// One is out: said there, and nothing comes down before a click on it.
answer('available', { version: '9.9.9' });
f = await shows('Update', 'one is out');
assert.equal(f.says, 'Version 9.9.9 is out');
await settle(300);
assert.ok(!s.out.some((m) => m.type === 'update' && m.install), 'nothing downloads without a click');
from = s.out.length; await w.page.click('#side-update'); await asked(true, from);
f = await shows('Updating…', 'while it installs');
assert.ok(f.off);
answer('error', { error: 'error sending request for url' });
f = await shows('Try again', 'the install failed');
from = s.out.length; await w.page.click('#side-update'); await asked(true, from);
assert.deepEqual(w.errors, []);
await w.close(); await browser.close(); model.close(); killAll();
console.log('side-update.test.mjs passed');
process.exit(0);
