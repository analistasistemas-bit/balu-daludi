// The review card carries the whole text and target, character for character what runs after Approve (B04): a long
// request, with a mark on its last line, is never cut in silence. First every place that builds or passes a card on
// (makeReview, an agent's cleanReview, a connection's callReview, install_skill). Then the real sidecar and the real big
// window in a real Chrome (chromewindow.mjs): the card's text against what was really written or run after a real click
// on Approve; "See all" and the scroll bar; characters that don't show; something too big to show, which nothing can
// approve; and nothing of it in the logs. Last the card beside the mascot (desktop.html), as the shell shows it.
// No Chrome: that part is skipped, or fails with BALU_REQUIRE_CHROME=1. BALU_SHOTS=folder keeps pictures. No network.
// Run: npm test (or node test/review-whole.test.mjs)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanReview } from '../agents.mjs';
import { createMcpTools } from '../mcp.mjs';
import * as composio from '../composio.mjs';
import { makeReview } from '../safety.mjs';
import { logWith, rows } from './applog.mjs';
import { bigWindow, chrome } from './chromewindow.mjs';
import { isAsk, isDone, killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';
import { I18N } from '../i18n.mjs';

I18N.set('en'); // the words checked are the English ones, whatever the computer's language

const END = 'LAST-LINE-MARK-7f3a';
const long = (n) => `${Array.from({ length: n }, (_, i) => `line ${i + 1}: some  words, "quotes" and <b>marks</b>`).join('\n')}\n${END}`;
// Every check runs; what didn't hold is told together at the end.
const wrong = [];
const check = async (what, f) => { try { await f(); } catch (e) { wrong.push(`${what}: ${String(e.message).split('\n')[0].slice(0, 200)}`); } };

// ---------- every place that builds or passes a card on ----------
const text = long(400), target = `/tmp/${'folder/'.repeat(60)}${END}`;
await check('makeReview', () => {
  const r = makeReview({ kind: 'other', action: `Click "${'x'.repeat(300)}"`, app: 'Mac', target, targetKind: 'file', text, textKind: 'content' });
  assert.ok(r.text === text && r.target === target && r.action.endsWith('x"'), 'the text, the target and the action are whole');
  assert.ok(!r.textMore && !r.targetMore);
});
await check("an agent's card", () => {
  const r = cleanReview({ kind: 'other', action: 'Run a command', app: 'Mac', target, text, textKind: 'command' });
  assert.ok(r.text === text && r.target === target, 'the text and the target are whole');
});
await check('too big', () => {
  const huge = 'x'.repeat(1_500_000);
  for (const r of [makeReview({ kind: 'send', action: 'Send', text: huge, target: huge }), cleanReview({ kind: 'send', action: 'Send', text: huge, target: huge }), cleanReview(makeReview({ kind: 'send', action: 'Send', text: huge, target: huge }))]) {
    assert.ok(r.text.length + r.textMore === huge.length && r.target.length + r.targetMore === huge.length, 'what is left out is counted, all of it');
  }
});
const cards = [], sent = [];
const tools = (gate) => createMcpTools({
  mcp: { tool: async () => ({ annotations: {}, execute: async (a) => { sent.push(a); return 'ok'; } }) },
  ask: async (o) => { cards.push(o.review); return 'yes'; }, isYes: (v) => v === 'yes', checkCall: () => ({ level: 'ask', reason: 'It can change things.' }), ...(gate ? { gate } : {}),
});
const call = async (server, tool, args, gate) => { await tools(gate).find((t) => t.name === 'use_connection').execute({ server, tool, args: JSON.stringify(args) }, {}); return { card: cards.at(-1), ran: sent.at(-1) }; };
await check('a connection', async () => {
  const { card, ran } = await call('notes', 'send_message', { to: 'ana@example.com', body: text });
  assert.ok(card.text === ran.body && card.target === ran.to, 'the card has the exact message and who it goes to');
});
await check('a connection with more in its call', async () => {
  const { card } = await call('notes', 'send_message', { to: 'ana@example.com', cc: ['boss@example.com', 'other@example.com'], subject: `Hi ${END}`, body: text, attachments: [{ path: '/etc/hosts' }] });
  for (const s of [text, `Hi ${END}`, 'boss@example.com', 'other@example.com', '/etc/hosts']) assert.ok(card.text.includes(s), `${s.slice(0, 40)} is on the card`);
});
await check('a Composio step', async () => {
  const gate = { hidden: () => false, blocked: () => null, alwaysAsk: () => true, reads: () => false, describe: (_, tool, args) => composio.describeCall(tool, args) };
  const { card } = await call('composio', 'COMPOSIO_MULTI_EXECUTE_TOOL', { tools: [{ tool_slug: 'GMAIL_SEND_EMAIL', arguments: { recipient_email: 'ana@example.com', subject: 'Hi', body: text } }] }, gate);
  assert.ok(card.target === 'ana@example.com' && card.text.includes(text) && card.text.includes('Subject: Hi'), 'the subject and the whole body are on the card');
});

// ---------- the real card, on the real sidecar ----------
const browser = await chrome();
if (browser) {
  const model = await scriptedModel(), s = await sidecar({ settings: { allowActions: true } });
  try {
    await ready(s, model.baseUrl);
    const w = await bigWindow(browser, s), p = w.page;
    const shot = async (name) => { if (process.env.BALU_SHOTS) await p.screenshot({ path: path.join(process.env.BALU_SHOTS, `${name}.png`) }); };
    let n = 0;
    // Asks for a tool; with its card on screen runs look(); then the click (approve or not). → the tool's result
    const turn = async (tool, args, look, click = 'yes') => {
      const marker = `w${++n}`, from = s.out.length;
      model.queue(marker, tool, args);
      s.send({ type: 'voice', text: `please do it [[${marker}]]` });
      const ask = (await s.next(isAsk, `the card for ${tool}`, from, 30000)).msg;
      await p.waitForSelector('.wait-first .balu-review-buttons');
      await settle(600); // a click right as the card shows doesn't count
      try { await look(ask.review); } finally { await p.click(`.wait-first [data-answer="${click}"]`, { force: true, timeout: 30000 }); }
      await s.next(isDone, `the reply after ${tool}`, from, 30000);
      await p.waitForFunction(() => !document.querySelector('.wait-first'));
      return model.resultFor(marker) ?? '';
    };
    const cardText = () => p.$eval('.wait-first .balu-review-text', (e) => e.textContent);

    const file = path.join(s.home, 'notes.txt');
    await check('a file', async () => {
      fs.writeFileSync(file, 'old');
      let shown;
      await turn('write_file', { path: file, content: text }, async () => {
        shown = await cardText();
        await shot('whole-file');
        await check('the scroll bar', async () => {
          const bar = await p.$eval('.wait-first .balu-review-rows', (e) => { const c = getComputedStyle(e, '::-webkit-scrollbar'); return { more: e.scrollHeight > e.clientHeight, y: getComputedStyle(e).overflowY, own: getComputedStyle(e).scrollbarColor, w: c.width }; });
          assert.deepEqual(bar, { more: true, y: 'auto', own: 'auto', w: '10px' }, 'a styled bar, which no system hides');
        });
        await check('See all', async () => {
          const size = () => p.$eval('.wait-first', (e) => { const r = e.getBoundingClientRect(); return { w: r.width, h: r.height }; });
          const small = await size();
          // The page's clock stands still for the two clicks: on a slow computer the second would come too late.
          await p.evaluate(() => { const t = performance.now(); performance.now = () => t; });
          await p.click('.wait-first .balu-review-all', { timeout: 30000 });
          const big = await size();
          assert.ok(big.w > small.w * 2 && big.h > 600, `the card takes the window: ${JSON.stringify(big)}`);
          // A double click's second one lands where the card grew: it approves nothing.
          await p.click('.wait-first [data-answer="yes"]');
          assert.ok(await p.$('.wait-first'), 'a click right after it changed size approves nothing');
          await p.evaluate(() => { delete performance.now; });
          await p.$eval('.wait-first .balu-review-rows', (e) => { e.scrollTop = 1e7; });
          const seen = await p.evaluate((end) => { // the mark's own place, against the box it scrolls in
            const t = document.querySelector('.wait-first .balu-review-text').firstChild, r = document.createRange(), i = t.data.indexOf(end);
            r.setStart(t, i); r.setEnd(t, i + end.length);
            const a = r.getBoundingClientRect(), b = document.querySelector('.wait-first .balu-review-rows').getBoundingClientRect();
            return a.height > 0 && a.top >= b.top && a.bottom <= b.bottom + 1;
          }, END);
          assert.ok(seen, 'the last line can be read');
          await shot('whole-file-open');
          assert.equal(await p.textContent('.wait-first .balu-review-all'), 'See less');
          await p.focus('.wait-first .balu-review-all'); await p.keyboard.press('Enter');
          assert.deepEqual(await size(), small, 'See less, with the keyboard too: as it was');
          assert.equal(w.sent.filter((m) => m.type === 'answer').length, 0, 'none of it answers the card');
          await settle(600);
        });
      });
      assert.ok(fs.readFileSync(file, 'utf8') === shown, 'the text on the card is the text written, letter for letter');
    });
    await check('a command', async () => {
      const out = path.join(s.home, `${'long-name-'.repeat(20)}${END}`), command = `${long(60).split('\n').map((l) => `# ${l}`).join('\n')}\nprintf %s "$0 ran" > /dev/null; rm -f '${file}' '${path.join(s.home, 'x'.repeat(200))}' '${out}'`;
      fs.writeFileSync(out, 'x');
      const r = {};
      await turn('run_command', { command }, async (review) => {
        r.text = await cardText(); r.target = await p.$eval('.wait-first .balu-review-rows', (e) => e.textContent); r.sent = review.text;
      });
      assert.ok(r.text === command && r.sent === command, 'the whole command is on the card');
      assert.ok(r.target.includes(out), 'and every file it deletes');
      assert.ok(!fs.existsSync(out), 'approved: its last line ran');
    });
    await check("characters that don't show", async () => {
      const odd = `rm ~/photo\u202Egpj.sh\u200B\u200B # caf\u00E9 \u{1F468}\u200D\u{1F469}\u200D\u{1F467} \u2764\uFE0F\u00A0a\u0007`;
      const r = {};
      await turn('run_command', { command: odd }, async () => {
        r.text = await cardText(); r.codes = await p.$$eval('.wait-first .balu-review-code', (e) => e.map((x) => x.textContent));
        r.note = await p.textContent('.wait-first');
        await shot('hidden-characters');
      }, 'no');
      assert.deepEqual(r.codes.filter((c, i, a) => a.indexOf(c) === i).sort(), ['U+0007', 'U+00A0', 'U+200B ×2', 'U+202E'], 'each shows as its code, an emoji as it is');
      assert.ok(r.text.includes('photoU+202Egpj.shU+200B ×2 # caf\u00E9 \u{1F468}\u200D\u{1F469}\u200D\u{1F467} \u2764\uFE0FU+00A0aU+0007'), r.text);
      assert.match(r.note, /The marked codes are characters that normally don't show\./);
    });
    // No single tool call gets this big (gg-agent stops at a million characters), so the page is given the card itself.
    await check('too big to show', async () => {
      const said = w.sent.length, item = { id: 'big', nonce: 'n', ...makeReview({ kind: 'send', action: 'Send', app: 'Mail', target: 'ana@example.com', text: `${'y'.repeat(99)}\n`.repeat(10_500) + END }) };
      await p.evaluate((i) => window.__dashboard({ kind: 'reviews', items: [i] }), item);
      await p.waitForSelector('.wait-first .balu-review-buttons');
      const r = await p.$eval('.wait-first', (e) => ({ off: e.querySelector('[data-answer="yes"]').disabled, text: e.textContent.replace(/y{50,}\s*/g, '') }));
      await shot('too-big');
      assert.ok(r.off, 'Approve is off');
      assert.match(r.text, /\+50019 more characters not shown/); assert.match(r.text, /too big to show in full/);
      await settle(600);
      await p.click('.wait-first [data-answer="yes"]', { force: true });
      assert.equal(w.sent.length, said, 'a click on it says nothing');
      await p.evaluate(() => window.__dashboard({ kind: 'reviews', items: [] }));
      // And the sidecar takes no yes for one, whatever a window says (both places that take an answer).
      const src = fs.readFileSync(new URL('../sidekick.mjs', import.meta.url), 'utf8');
      assert.equal(src.match(/const yes = .*=== 'click' && .*=== 'yes' && reviewWhole\(review\);/g)?.length, 2);
    });
    await check('the logs', async () => {
      await logWith(s.data, (l) => rows(l, 'review').length >= 3); // one for each card answered above
      const dir = fs.readdirSync(path.join(s.home, 'data'), { recursive: true }).map(String).filter((f) => f.endsWith('.log'));
      assert.ok(dir.length, 'there is a log');
      const lines = dir.flatMap((f) => fs.readFileSync(path.join(s.home, 'data', f), 'utf8').split('\n'));
      assert.ok(lines.some((l) => / review \{/.test(l)), 'the answers are logged');
      assert.equal(lines.filter((l) => / review/.test(l) && /line 1:|LAST-LINE|notes\.txt|photo/.test(l)).length, 0, 'never with what the card showed');
      assert.equal(lines.filter((l) => /[^#] line 1:|"line 1:/.test(l)).length, 0, "nor the file's text anywhere (a command is in its own tool line, as before)");
    });
    await check('the page', () => assert.deepEqual(w.errors, []));
    await w.close();

    // ---------- beside the mascot ----------
    const o = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
    await o.addInitScript(() => { window.JARVIS_LANG = 'en'; window.said = []; window.__TAURI__ = { core: { invoke: async (c, a) => { if (c === 'sidecar_send') window.said.push(a.msg); return null; } } }; });
    await o.goto(new URL('../../../desktop.html', import.meta.url).href);
    await o.waitForFunction(() => window.__jarvisHost && window.BaluLive?.renderReview);
    await check('beside the mascot', async () => {
      const review = { id: 'a1', nonce: 'n1', ...makeReview({ kind: 'send', action: 'Send an email', app: 'Gmail', target, targetKind: 'recipient', text }) };
      await o.evaluate((r) => { window.__jarvisPtr(1000, 600); window.__jarvisHost({ kind: 'ask', id: r.id, placeholder: 'x', choices: ['Allow', "Don't allow"], review: r }); }, review);
      await o.waitForSelector('#balu-review-card:not([hidden])');
      assert.ok(await o.$eval('#balu-review-card .balu-review-text', (e) => e.textContent) === text, 'the whole text');
      await o.click('#balu-review-card .balu-review-all', { timeout: 30000 });
      await o.waitForTimeout(600);
      const r = await o.$eval('#balu-review-card', (e) => { const b = e.getBoundingClientRect(); return { in: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, h: b.height }; });
      assert.ok(r.in && r.h > 600, `large, and inside the screen: ${JSON.stringify(r)}`);
      if (process.env.BALU_SHOTS) await o.screenshot({ path: path.join(process.env.BALU_SHOTS, 'whole-mascot.png') });
      await o.click('#balu-review-card [data-answer="yes"]');
      const said = (await o.evaluate(() => window.said)).filter((m) => m.type === 'answer');
      assert.deepEqual(said.map((m) => [m.id, m.text, m.via, m.nonce]), [['a1', 'yes', 'click', 'n1']], 'one yes, by click');
      assert.ok(await o.$eval('#balu-review-card', (e) => e.hidden && !e.getClientRects().length), 'then the card is gone');
    });
  } finally { killAll(); model.close(); await browser.close(); }
}
assert.deepEqual(wrong, [], 'the card shows all that runs');
console.log('review-whole.test.mjs passed');
process.exit(0);
