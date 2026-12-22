// The big window's questions, on its real page in a real Chrome, in Portuguese and English, with test cards and news fed
// as the shell feeds them (no sidecar, no network):
//   - Esc says no to the request on top wherever the focus is, with See all open too: one press, one request, and a key
//     held down doesn't go on to the next. Typing in a field, a list of choices, a question of the page, a search and the
//     guided tour keep Esc for themselves. No key ever approves.
//   - With a search on, the History's question (it counts every conversation) says so; without one it adds nothing.
//   - Removing the Composio key says what stops working.
// No Chrome: skipped, or fails with BALU_REQUIRE_CHROME=1. BALU_SHOTS=folder keeps pictures of the two questions.
// Run: npm test (or node test/dashboard-asks.test.mjs)
import assert from 'node:assert/strict';
import path from 'node:path';
import { makeReview } from '../safety.mjs';
import { chrome } from './chromewindow.mjs';

const browser = await chrome();
if (!browser) process.exit(0);
const URL_ = new URL('../../../dashboard/index.html', import.meta.url).href;
const long = Array.from({ length: 60 }, (_, i) => `line ${i + 1}: check the sales sheet of this store`).join('\n');
let n = 0;
const item = () => ({ id: `r${++n}`, nonce: `n${n}`, ...makeReview({ kind: 'send', action: 'Send an email in Gmail', app: 'Gmail', target: 'ana@example.com', targetKind: 'recipient', text: long }) });

/** The page, with a "shell" that takes an answered request off the list, as the sidecar does. */
async function open(lang) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 760 }, reducedMotion: 'reduce' }), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((l) => {
    window.JARVIS_LANG = l; window.said = []; window.items = [];
    window.feed = (items) => { window.items = items; window.__dashboard({ kind: 'reviews', items }); };
    window.__TAURI__ = { core: { invoke: async (c, a) => { if (a?.msg) { window.said.push(a.msg); if (a.msg.type === 'answer') setTimeout(() => window.feed(window.items.filter((x) => x.id !== a.msg.id))); } return null; } } };
  }, lang);
  await page.goto(URL_);
  await page.waitForFunction(() => window.__dashboard && document.querySelector('#box-wait h3'));
  await page.evaluate(() => window.__dashboard({ kind: 'state', state: { name: 'Balu', page: 'home', status: { state: 'listening' } } }));
  const tell = (m) => page.evaluate((x) => window.__dashboard(x), m);
  return {
    page, errors, tell,
    go: (id) => page.click(`#nav-${id}`),
    /** That many new requests; the ids, the one on top first. */
    asks: async (many) => {
      const items = Array.from({ length: many }, item);
      await page.evaluate((x) => { window.said = []; window.feed(x); }, items);
      await page.waitForSelector('.wait-first .balu-review-buttons');
      return items.map((x) => x.id);
    },
    /** What was answered so far, as "id yes" or "id no". An answer goes out in the key press itself; two drawn frames more
     *  give the list time to come back. */
    answers: () => page.evaluate(() => new Promise((r) => { requestAnimationFrame(() => setTimeout(() => requestAnimationFrame(() => r(window.said.filter((m) => m.type === 'answer').map((m) => `${m.id} ${m.text == null ? 'no' : m.text}`))))); })),
    blur: () => page.evaluate(() => document.activeElement?.blur()),
    close: () => page.close(),
  };
}

const failed = [];
async function scenario(name, lang, f) {
  const w = await open(lang);
  try { await f(w); assert.deepEqual(w.errors, [], 'no error on the page'); console.log(`ok   ${lang}: ${name}`); } catch (e) { failed.push(`${lang}: ${name}`); console.error(`FAIL ${lang}: ${name}\n     ${String(e.message).split('\n').slice(0, 6).join('\n     ')}`); } finally { await w.close(); }
}

for (const lang of ['pt', 'en']) {
  await scenario('Esc says no to the one on top, wherever the focus is', lang, async (w) => {
    const { keyboard } = w.page;
    const places = {
      nowhere: () => w.blur(),
      'the menu': () => w.page.focus('#nav-home'),
      'Stop everything': () => w.page.focus('#stop'),
      'the card': () => w.page.focus('.wait-first'),
      'the card, on Approve': () => w.page.focus('.wait-first [data-answer="yes"]'),
      'See all open, focus on it': () => w.page.click('.wait-first .balu-review-all'),
      'See all open, focus nowhere': async () => { await w.page.click('.wait-first .balu-review-all'); await w.blur(); },
    };
    for (const [where, put] of Object.entries(places)) {
      const [a, b] = await w.asks(2); await put();
      await keyboard.press('Escape'); assert.deepEqual(await w.answers(), [`${a} no`], `${where}: one press, one no`);
      await w.blur(); await keyboard.press('Escape'); assert.deepEqual(await w.answers(), [`${a} no`, `${b} no`], `${where}: another press, the next one`);
    }
    // Typing, then See all over the page: the field behind it doesn't keep the key.
    await w.go('chat'); const [c] = await w.asks(1);
    await w.page.click('#chat-input'); await w.page.click('.wait-first .balu-review-all');
    await keyboard.press('Escape'); assert.deepEqual(await w.answers(), [`${c} no`], 'See all after typing');
  });
  await scenario('a key held down is one no; no key approves', lang, async (w) => {
    const { keyboard } = w.page;
    for (const where of ['nowhere', 'the card']) {
      const [a] = await w.asks(4); if (where === 'nowhere') await w.blur(); else await w.page.focus('.wait-first');
      for (let i = 0; i < 6; i++) { await keyboard.down('Escape'); await w.answers(); if (where === 'the card') await w.page.focus('.wait-first'); }
      await keyboard.up('Escape'); assert.deepEqual(await w.answers(), [`${a} no`], `held, ${where}`);
    }
    await w.asks(2);
    await w.page.waitForTimeout(600); // past the card's own guard against a click too soon
    for (const on of ['.wait-first', '.wait-first [data-answer="yes"]', null]) {
      if (on) await w.page.focus(on); else await w.blur();
      for (const k of ['Enter', 'Space', 'y', 'Y', 's', 'Control+Enter', 'Meta+Enter', 'Shift+Enter', 'ArrowRight']) await keyboard.press(k);
      assert.deepEqual(await w.answers(), [], `keys, ${on ?? 'nowhere'}`);
    }
  });
  await scenario('Esc keeps its own job in a field, a list, a question, a search and the tour', lang, async (w) => {
    const { keyboard } = w.page;
    const left = async (what) => { await keyboard.press('Escape'); assert.deepEqual(await w.answers(), [], what); };
    await w.go('chat'); await w.asks(1);
    await w.page.click('#chat-input'); await keyboard.type('hello'); await left('typing');
    assert.equal(await w.page.inputValue('#chat-input'), 'hello', 'what was typed stays');
    await w.blur();
    await w.page.evaluate(() => { const s = document.createElement('select'); s.id = 'a-list'; s.append(new Option('a'), new Option('b')); document.querySelector('#center').append(s); s.focus(); });
    await left('a list'); await w.blur();
    // A question of the page: with the focus out of it nothing is answered; on it, it's cancelled, and only it.
    await w.go('connections'); await w.tell({ kind: 'connections', key: { set: true, masked: '••••7Qz9' }, apps: [] });
    await w.page.click('#key-remove'); await w.page.waitForSelector('#key-del-no');
    await w.blur(); await left('a question, focus out of it');
    await w.page.focus('#key-del-no'); await left('a question'); assert.equal(await w.page.locator('#key-del-no').count(), 0, 'and it closed');
    // The History search: the first Esc clears it.
    await w.go('history'); await w.tell({ kind: 'history', items: [], retention: 90 });
    await w.page.click('#hist-search'); await keyboard.type('sales'); await w.blur(); await left('a search, focus out of it');
    await w.page.focus('#hist-search'); await left('a search'); assert.equal(await w.page.inputValue('#hist-search'), '', 'and it was cleared');
    // The tour. Its card may have nowhere to stand on this page: it's on all the same.
    await w.tell({ kind: 'state', state: { name: 'Balu', status: { state: 'listening' }, tour: { active: true, stepId: 'none', seen: [] } } });
    await w.blur(); await left('the tour');
    await w.tell({ kind: 'state', state: { name: 'Balu', status: { state: 'listening' }, tour: { active: false, stepId: null, seen: [] } } });
    await w.blur(); await keyboard.press('Escape'); assert.equal((await w.answers()).length, 1, 'and with all of them gone it says no again');
  });
  await scenario("the History's question says what it counts while a search is on", lang, async (w) => {
    const row = (i) => ({ id: `h${i}`, title: `Sample ${i}`, startedAt: Date.now() - 9e9, updatedAt: Date.now() - 9e9, count: 1 });
    const words = await w.page.evaluate(() => ({ whole: window.$t('This counts your whole History, not just the search.'), ask: `${window.$t('{0} conversations will be deleted.', 3)} ${window.$t('No messages in more than {0} days. This cannot be undone.', 30)}` }));
    const ask = { days: 30, count: 3, key: 'a sample key long enough' }, said = () => w.page.locator('#keep-ask').innerText();
    await w.go('history'); await w.tell({ kind: 'history', items: [1, 2, 3].map(row), retention: 90 });
    await w.page.click('.keep-opt:has(input[value="30"])'); await w.tell({ kind: 'history', items: [1, 2, 3].map(row), retention: 90, ask });
    assert.equal(await said(), words.ask, 'no search: the list and the number agree');
    // A search with the question open.
    await w.page.click('#hist-search'); await w.page.keyboard.type('Sample 2');
    await w.tell({ kind: 'history', query: 'Sample 2', items: [row(2)], retention: 90, ask });
    await w.page.waitForFunction(() => document.querySelectorAll('.hist-row').length === 1);
    assert.equal(await said(), `${words.ask} ${words.whole}`, 'a search with the question open');
    if (process.env.BALU_SHOTS) await w.page.screenshot({ path: path.join(process.env.BALU_SHOTS, `history-search-${lang}.png`) });
    await w.page.keyboard.press('Escape'); assert.equal(await said(), words.ask, 'the search cleared');
    // The question asked with the search on already.
    await w.page.click('#keep-cancel'); await w.page.click('#hist-search'); await w.page.keyboard.type('Sample 2');
    await w.page.click('.keep-opt:has(input[value="30"])'); await w.tell({ kind: 'history', query: 'Sample 2', items: [row(2)], retention: 90, ask: { ...ask, key: `${ask.key} 2` } });
    assert.equal(await said(), `${words.ask} ${words.whole}`, 'asked with a search on');
  });
  await scenario('removing the Composio key says what stops working', lang, async (w) => {
    const want = await w.page.evaluate(() => window.$t('Connected apps stop working until you paste the key again.'));
    await w.go('connections'); await w.tell({ kind: 'connections', key: { set: true, masked: '••••7Qz9' }, apps: [] });
    await w.page.click('#key-remove'); await w.page.waitForSelector('#key-del-no');
    assert.equal(await w.page.locator('#key-del-note').innerText({ timeout: 2000 }), want);
    assert.equal(await w.page.evaluate(() => document.getElementById('key-del-no').closest('[role="group"]').getAttribute('aria-describedby')), 'key-del-note', 'read out with the question');
    assert.ok(await w.page.evaluate(() => { const [i, o] = ['#key-del-yes', '#conn-key'].map((q) => document.querySelector(q).getBoundingClientRect()); return i.right <= o.right && i.bottom <= o.bottom; }), 'inside its card');
    if (process.env.BALU_SHOTS) await w.page.screenshot({ path: path.join(process.env.BALU_SHOTS, `composio-key-${lang}.png`) });
  });
}
await browser.close();
if (failed.length) { console.error(`\n${failed.length} failed:\n${failed.map((f) => `  ${f}`).join('\n')}`); process.exit(1); }
console.log('dashboard-asks: all passed');
process.exit(0);
