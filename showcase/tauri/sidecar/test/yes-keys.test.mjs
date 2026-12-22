// The keys that say yes to a question (jarvis/host.js): Y, S, or Enter and Space on a picked button, only once it has
// been in view for a while and with no typing around them. A phrase meant for somewhere else never says yes, and one
// that comes too soon answers nothing. N and Esc say no at once. The real overlay (desktop.html) in a real Chrome,
// in the bubble and in the capsule, on a fake clock. No Chrome: skipped, or fails with BALU_REQUIRE_CHROME=1. No
// network. Run: npm test
import assert from 'node:assert/strict';
import { chrome } from './chromewindow.mjs';

const SEEN = 1700, AFTER = 800; // just past YES_SEEN_MS and YES_QUIET_MS
const failed = [], browser = await chrome();
if (browser) {
  const q = (id, more = {}) => ({ kind: 'ask', id, placeholder: 'In Live calls, screenshots go to Google Gemini.', choices: ['Continue', 'Not now'], notice: true, ...more });
  const CARD = { kind: 'ask', id: 'c', placeholder: 'x', choices: ['Allow', "Don't allow"], review: { id: 'c', nonce: 'k', kind: 'delete', action: 'Run', app: 'Terminal', target: 'a', text: 'rm a' } };
  const say = (o, e) => o.host({ kind: 'agent', e });
  /** ask(more): the question shows, in a page of its own; press(...), type(words), answers(): what it answered. */
  async function overlay(capsule) {
    const page = await browser.newPage({ viewport: { width: 800, height: 520 }, reducedMotion: 'reduce' }), sent = [];
    await page.exposeFunction('__shell', (m) => { sent.push(m); });
    await page.addInitScript(() => { window.JARVIS_LANG = 'en'; window.__TAURI__ = { core: { invoke: async (c, a) => { if (a?.msg) window.__shell(a.msg); return null; } } }; });
    await page.clock.install({ time: new Date('2026-01-05T10:00:00') });
    await page.goto(new URL('../../../desktop.html', import.meta.url).href);
    await page.waitForFunction(() => window.__jarvisHost && window.BaluLive?.renderReview);
    await page.evaluate(() => window.__jarvisPtr(400, 260));
    await page.clock.pauseAt(new Date('2026-01-05T10:05:00'));
    // A long wait skips most of its frames (nothing to see in them), so it stays quick.
    const settle = async (ms) => { if (ms <= 400) return page.clock.runFor(ms); await page.clock.runFor(100); await page.clock.fastForward(ms - 150); await page.clock.runFor(50); };
    const shown = () => page.evaluate(() => { if (Jarvis.notchTakes?.()) return true; const a = Jarvis.tiles.find((t) => t.creature?.agent).creature.agent; return a.visible && !!a.bubble?.input.choices?.rects.length; });
    await settle(400);
    const host = (m) => page.evaluate((x) => window.__jarvisHost(x), m);
    if (capsule) await host({ kind: 'notch', on: true });
    let n = 0;
    const o = {
      page, host, settle, capsule, id: null,
      /** It's on screen (the mascot may be on its way in) and has been for a while. */
      seen: async () => { for (let i = 0; i < 40 && !await shown(); i++) await settle(50); assert.ok(await shown(), 'on screen'); await settle(SEEN); },
      ask: async (more) => { o.id = `q${++n}`; await host(q(o.id, more)); await settle(100); },
      press: async (...keys) => { for (const k of keys) { await page.keyboard.press(k); await settle(30); } },
      type: async (words) => { for (const c of words) { await page.keyboard.type(c); await settle(90); } },
      answers: () => sent.filter((m) => m.type === 'answer').map((m) => [m.id, m.text]).splice(o.from),
      from: 0,
      next: async () => { await host({ kind: 'cancel_ask', id: o.id }); await settle(150); o.from = sent.filter((m) => m.type === 'answer').length; },
    };
    return o;
  }
  const open = (o, what) => assert.deepEqual(o.answers(), [], `${what}: still open, no answer`);
  const yes = async (o, what) => { await o.settle(AFTER); assert.deepEqual(o.answers(), [[o.id, 'yes']], what); };
  // No N in these (N is a no, at once); PT has S, EN has Y.
  const PHRASES = ['sabe', 'sim, pode', 'vamos', 'yes please', 'my day'];
  const CASES = {
    'a phrase as it shows': async (o) => { for (const p of PHRASES) { await o.ask(); await o.type(p); await o.seen(); open(o, p); await o.next(); } },
    'a phrase once it has been there a while': async (o) => { for (const p of PHRASES) { await o.ask(); await o.seen(); await o.type(p); await o.settle(AFTER); open(o, p); await o.next(); } },
    'a phrase with an N closes it as a no, never a yes': async (o) => { await o.ask(); await o.seen(); await o.type('sim, manda'); await o.settle(AFTER); assert.deepEqual(o.answers(), [[o.id, null]]); },
    'Y or S alone, after a while: yes': async (o) => { for (const k of ['y', 's']) { await o.ask(); await o.seen(); await o.press(k); open(o, 'not before the pause'); await yes(o, k); await o.next(); } },
    'Y too soon': async (o) => { await o.ask(); await o.press('y'); await o.seen(); open(o, 'y'); await o.press('y'); await yes(o, 'a second one, later'); },
    'Y with Shift or right after another key': async (o) => { await o.ask(); await o.seen(); await o.press('Shift+Y'); await o.settle(AFTER); open(o, 'Shift+Y'); await o.press('a', 'y'); await o.settle(AFTER); open(o, 'a, y'); },
    'Y held down': async (o) => {
      await o.ask(); await o.seen(); await o.page.keyboard.down('y'); await o.settle(300);
      for (let i = 0; i < 4; i++) { await o.page.keyboard.down('y'); await o.settle(60); } // repeats, as the system sends them
      await o.settle(AFTER); await o.page.keyboard.up('y'); await o.settle(AFTER); open(o, 'with repeats');
      await o.page.keyboard.down('y'); await o.settle(AFTER); await o.page.keyboard.up('y'); await o.settle(200); open(o, 'with none');
    },
    'Enter or Space with nothing picked': async (o) => { await o.ask(); await o.seen(); await o.press('Enter'); await o.settle(AFTER); await o.press('Space'); await o.settle(AFTER); open(o, 'Enter, Space'); },
    'Tab, then Enter or Space': async (o) => { for (const k of ['Enter', 'Space']) { await o.ask(); await o.seen(); await o.press('Tab', k); await yes(o, `Tab, ${k}`); await o.next(); } },
    'Tab twice, then Enter: no': async (o) => { await o.ask(); await o.seen(); await o.press('Tab', 'Tab', 'Enter'); await o.settle(200); assert.deepEqual(o.answers(), [[o.id, null]]); },
    'Tab too soon, or typing around it': async (o) => {
      await o.ask(); await o.press('Tab', 'ArrowRight', 'Enter'); await o.seen(); await o.press('Enter'); await o.settle(AFTER); open(o, 'picked too soon');
      await o.type('ab'); await o.press('Tab', 'Enter'); await o.settle(AFTER); open(o, 'typing before');
      await o.press('Tab'); await o.type('ab'); await o.settle(AFTER); await o.press('Enter'); await o.settle(AFTER); open(o, 'typing after');
      await o.press('Tab', 'Enter'); await o.type('a'); await o.settle(AFTER); open(o, 'typing after Enter');
    },
    'a waiting yes never answers the next question': async (o) => {
      for (const more of [{}, { notice: undefined }]) {
        await o.ask(more); await o.seen(); await o.press('y'); await o.settle(100); const old = o.id;
        await o.ask(more); await o.seen(); assert.deepEqual(o.answers(), [[old, null]]); await o.next();
      }
      await o.ask(); await o.seen(); await o.press('y'); await o.host({ kind: 'cancel_ask', id: o.id }); await o.host(CARD); await o.settle(SEEN); open(o, 'nor a card');
    },
    'covered: a notice closes as a no, and its waiting yes goes with it': async (o) => {
      const WAYS = [(x) => say(x, { type: 'text', text: 'Here is the answer.' }), (x) => say(x, { type: 'error', message: 'Something broke.' })];
      for (const go of WAYS) {
        await o.ask(); await o.seen(); await o.press('y'); await go(o); await o.settle(AFTER); await o.press('s'); await o.settle(AFTER);
        assert.deepEqual(o.answers(), [[o.id, null]]); await o.next(); await say(o, { type: 'start' }); await say(o, { type: 'done' }); await o.settle(200); await o.next();
      }
    },
    'covered, any other question: no key says yes while it cannot be seen': async (o) => {
      await o.ask({ notice: undefined }); await o.seen(); await o.press('y');
      await say(o, { type: 'text', text: 'Here is the answer.' }); await o.settle(SEEN); await o.press('s'); await o.settle(AFTER); await o.press('Tab', 'Enter'); await o.settle(AFTER);
      open(o, 'covered'); await o.press('n'); await o.settle(100); assert.deepEqual(o.answers(), [[o.id, null]]);
    },
    'a press on Continue let go elsewhere, then Enter or Space (the capsule)': async (o) => {
      if (!o.capsule) return;
      await o.ask(); await o.seen(); const b = await o.page.getByRole('button', { name: 'Continue' }).boundingBox();
      await o.page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await o.page.mouse.down(); await o.page.mouse.move(400, 400); await o.page.mouse.up();
      await o.press('Enter', 'Space'); await o.settle(AFTER); open(o, 'Enter, Space');
      await o.page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await o.settle(50); assert.deepEqual(o.answers(), [[o.id, 'yes']], 'a click is one, at once');
    },
    'N and Esc: no at once': async (o) => { for (const k of ['n', 'Escape']) { await o.ask(); await o.press(k); await o.settle(80); assert.deepEqual(o.answers(), [[o.id, null]], k); await o.next(); } },
    'words typed elsewhere: a waiting yes goes when the keyboard does': async (o) => { await o.ask(); await o.seen(); await o.press('y'); await o.page.evaluate(() => document.activeElement.blur()); await o.settle(AFTER); open(o, 'blurred'); },
  };
  // Every question, once left open, still takes a quiet Y (so a case that expects no answer can't pass by accident).
  const LEFT = /^(a phrase (as|once)|Y (with|held)|Enter or Space with|Tab too|words)/;
  // Three pages at a time: each has its own keyboard and its own clock.
  const jobs = [false, true].flatMap((capsule) => Object.entries(CASES).map(([what, f]) => ({ capsule, what, f })));
  await Promise.all(Array.from({ length: 3 }, async () => {
    for (let j; (j = jobs.shift());) {
      const { capsule, what, f } = j, name = `${capsule ? 'capsule' : 'bubble'}: ${what}`; let o = null;
      try {
        o = await overlay(capsule); await f(o);
        if (LEFT.test(what)) {
          if (/^a phrase/.test(what)) await o.ask(); else if (/^words/.test(what)) await o.page.evaluate(() => document.querySelector('input').focus());
          await o.seen(); await o.press('y'); await yes(o, 'then a quiet Y');
        }
        console.log(`ok   ${name}`);
      } catch (e) { failed.push(name); console.error(`FAIL ${name}\n     ${String(e.stack).split('\n').slice(0, 12).join('\n     ')}`); }
      await o?.page.close();
    }
  }));
  await browser.close();
}
assert.deepEqual(failed, [], 'every case');
console.log('yes-keys tests: passed');
