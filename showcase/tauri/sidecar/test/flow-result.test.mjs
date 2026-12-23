// The last result on a flow's own card (Flows page): with its day and time, its first 3 lines until See all, Copy, and the way
// to it in Conversation (earlier messages and other conversations included); and how a run is going or ended. The real page in a real Chrome with made-up messages. What's kept and for how
// long: flows.test.mjs. Run: node test/flow-result.test.mjs
import assert from 'node:assert/strict';
import { chrome } from './chromewindow.mjs';

const CONV = '20261221-090000-abcdef', OTHER = '20260101-090000-zzzzzz', AT = new Date(2026, 11, 20, 16, 44).getTime();
const flow = (id, o = {}) => ({ id, title: `Flow ${id}`, text: 'x', state: 'active', schedule: null, approvedAt: 1, steps: [{ id: 's1', text: 'Read my notes', change: false }], lastRun: { at: AT, result: 'ok', note: '', text: true }, runs: [], lastResult: null, ...o });
const LONG = Array.from({ length: 40 }, (_, i) => `Line ${i + 1} of the summary`).join('\n');
const FLOWS = { type: 'flows', max: 20, flows: [flow('f1', { lastResult: { at: AT, text: 'Two things today.', item: `${CONV}:218` } }), flow('f2', { lastResult: { at: AT, text: LONG, item: `${CONV}:20` } }), flow('f3', { lastRun: null }), flow('f4', { lastResult: { at: AT, text: 'From another conversation.', item: `${OTHER}:3` } }),
  flow('f5', { lastRun: { at: AT, result: 'ok', note: '' } }), flow('f6', { lastResult: { at: AT, text: 'Its message was deleted.' } })] };
const run = (result, o = {}) => ({ lastRun: { at: AT, result, note: '', text: false, ...o } });
const msg = (i) => ({ id: `${CONV}:${i}`, role: i % 2 ? 'assistant' : 'user', via: 'text', text: i === 20 ? LONG : i === 218 ? 'Two things today.' : `Message ${i}`, at: AT + i });
const some = (a, b) => Array.from({ length: b - a }, (_, k) => msg(a + k));

const browser = await chrome();
if (browser) {
  try {
    for (const [lang, w] of [
      ['en', { last: /^Last result(20 Dec|Dec 20)/, copy: 'Copied', chat: 'Open in Conversation', see: ['See all', 'Show less'], line: ['Running now. The result shows up here when it is done.', 'Stopped, waiting for your Approve in Live, on the right.', "It did not work: Claude isn't connected.", 'It finished with no text to show. The steps are just below.', 'You stopped it before the end.'] }],
      ['pt-BR', { last: /^Último resultado20 de dez/, copy: 'Copiado', chat: 'Abrir na Conversa', see: ['Ver tudo', 'Ver menos'], line: ['Rodando agora. O resultado aparece aqui quando terminar.', 'Parado, esperando o seu Aprovar em Ao vivo, à direita.', "Não deu certo: Claude isn't connected.", 'Terminou sem texto para mostrar. Os passos estão logo abaixo.', 'Você parou antes do fim.'] }]]) {
      const page = await browser.newPage({ viewport: { width: 1200, height: 760 }, reducedMotion: 'reduce' }), errors = [];
      page.setDefaultTimeout(30000);
      page.on('pageerror', (e) => errors.push(e.message));
      await page.clock.install({ time: new Date(2026, 11, 23, 10, 0) });
      await page.addInitScript(() => {
        window.__sent = []; window.__TAURI__ = { core: { invoke: async (_, a) => { window.__sent.push(a?.msg ?? a); } } };
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { if (window.__noClip) throw new Error('no'); window.__clip = t; } } });
      });
      await page.goto(`${new URL('../../../dashboard/index.html', import.meta.url).href}?lang=${lang}&page=flows&reviews=0`);
      await page.waitForFunction(() => window.__dashboard);
      const give = (m) => page.evaluate((x) => window.__dashboard(x), m);
      await give({ kind: 'chat', id: CONV, items: some(42, 242) });
      await give(FLOWS);
      const card = (id) => page.locator(`[data-id="${id}"]`);

      const head = await card('f1').locator('.flow-result-head').textContent();
      assert.match(head, w.last, 'the day'); assert.match(head, /4:44|16:44/, 'and the time');
      assert.equal(await card('f1').locator('.flow-result-text').innerText(), 'Two things today.');
      assert.equal(await card('f1').locator('.flow-see').isVisible(), false, 'nothing more to see');
      for (const id of ['f3', 'f5']) assert.equal(await card(id).locator('.flow-result').count(), 0, 'never ran, or ran before 1.3.0: nothing shown');
      assert.ok(await page.evaluate(() => { const r = document.querySelector('[data-id="f1"] .flow-result'); return !!(r.compareDocumentPosition(document.querySelector('[data-id="f1"] .flow-more')) & 4) && r.previousElementSibling.className === 'flow-last'; }), 'under the last run, before the steps');
      const text = card('f2').locator('.flow-result-text'), see = card('f2').locator('.flow-see'), tall = async () => (await text.boundingBox()).height;
      assert.ok(await tall() < 70, 'a long one: 3 lines'); assert.equal(await see.textContent(), w.see[0]);
      await see.click();
      assert.ok(await tall() > 800); assert.equal(await see.textContent(), w.see[1]);
      await give(FLOWS);
      assert.ok(await tall() > 800, 'it stays whole when the page is drawn again');

      await card('f2').locator('.flow-copy').click();
      assert.equal(await page.evaluate(() => window.__clip), LONG);
      assert.equal(await card('f2').locator('.flow-copied').textContent(), w.copy);
      assert.equal(await card('f1').locator('.flow-copied').textContent(), '');
      await page.clock.runFor(5000);
      assert.equal(await card('f2').locator('.flow-copied').textContent(), '');
      await page.evaluate(() => { window.__noClip = true; document.execCommand = (c) => { window.__old = [c, document.activeElement.value]; return true; }; });
      await card('f1').locator('.flow-copy').click();
      assert.deepEqual(await page.evaluate(() => window.__old), ['copy', 'Two things today.'], 'a webview with no clipboard access: the older way');

      // To its place in the conversation, on show or among the earlier ones, or in another conversation; none when it was deleted.
      assert.equal(await card('f6').locator('.flow-chat').count(), 0);
      const inView = () => page.evaluate(() => { const n = document.querySelector('.is-found'), s = document.querySelector('#chat-scroll'); if (!n || !s) return null; const a = n.getBoundingClientRect(), b = s.getBoundingClientRect(); return a.top >= b.top - 1 && a.top < b.bottom ? n.dataset.id : null; });
      assert.equal(await card('f1').locator('.flow-chat').textContent(), w.chat);
      await card('f1').locator('.flow-chat').click();
      assert.equal(await inView(), `${CONV}:218`);
      await give({ kind: 'chat_add', id: CONV, item: msg(242) });
      assert.equal(await inView(), `${CONV}:218`, 'a new message leaves it in view');
      await page.click('#nav-flows'); await give(FLOWS);
      await card('f2').locator('.flow-chat').click();
      assert.deepEqual((await page.evaluate(() => window.__sent)).findLast((m) => m.type === 'history_open'), { type: 'history_open', id: CONV, before: 43 });
      await give({ kind: 'chat_earlier', id: CONV, items: some(0, 43) });
      assert.equal(await inView(), `${CONV}:20`, 'one of the earlier messages: asked for, then shown');
      await page.click('#nav-flows'); await give(FLOWS);
      await card('f4').locator('.flow-chat').click();
      assert.deepEqual((await page.evaluate(() => window.__sent)).findLast((m) => m.type === 'history_open'), { type: 'history_open', id: OTHER });
      const other = Array.from({ length: 30 }, (_, i) => ({ id: `${OTHER}:${i}`, role: 'assistant', text: `Other ${i}\n\n\n\n`, at: AT + i }));
      await give({ kind: 'history_open', id: OTHER, items: other });
      assert.equal(await inView(), `${OTHER}:3`);
      await give({ kind: 'chat', id: OTHER, items: other }); // the session catches up: drawn again
      assert.equal(await inView(), `${OTHER}:3`);

      // How it's going, and how it ended; the last result, with its time, stays under it.
      await page.click('#nav-flows');
      const line = async (o, busy = null) => { await give({ ...FLOWS, flows: [flow('f1', { lastResult: FLOWS.flows[0].lastResult, ...o })], busy }); return card('f1').locator('.flow-result-line').textContent(); };
      const waiting = 'Stopped: it needed your approval.';
      assert.deepEqual([await line({}, 'f1'), await line({ asking: true }, 'f1'), await line(run('error', { note: "Claude isn't connected." })), await line({ ...run('ok'), lastResult: null }), await line(run('stopped', { note: 'x' }))], w.line);
      assert.equal(await line(run('waiting', { note: waiting })), waiting, 'over: no card is up, so it says why it stopped');
      assert.equal(await card('f1').locator('.flow-result-text').innerText(), 'Two things today.');
      assert.equal(await card('f1').textContent().then((t) => t.split(waiting).length), 2, 'the reason once');
      assert.deepEqual(errors, []);
      await page.close();
      console.log(`ok - ${lang}`);
    }
  } finally { await browser.close(); }
}
console.log('flow-result: ok');
process.exit(0);
