// The keys that say yes to a question (jarvis/host.js): Enter and Space on a button picked with Tab or an arrow, only
// once it has been in view for a while and with no typing around them. No letter does (Y and S neither), alone or in a
// phrase meant for somewhere else, however slowly it's typed. N and Esc say no at once. The real overlay (desktop.html) in a real Chrome,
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
      type: async (words, gap = 90) => { for (const c of words) { await page.keyboard.type(c); await settle(gap); } },
      answers: () => sent.filter((m) => m.type === 'answer').map((m) => [m.id, m.text]).splice(o.from),
      from: 0,
      next: async () => { await host({ kind: 'cancel_ask', id: o.id }); await settle(150); o.from = sent.filter((m) => m.type === 'answer').length; },
    };
    return o;
  }
  const open = (o, what) => assert.deepEqual(o.answers(), [], `${what}: still open, no answer`);
  const yes = async (o, what) => { await o.settle(AFTER); assert.deepEqual(o.answers(), [[o.id, 'yes']], what); };
  const SLOW = 900; // between letters: each one on its own for longer than YES_QUIET_MS
  // No N in these (N is a no, at once).
  const PHRASES = ['sabe', 'sim, pode', 'vamos', 'yes please', 'my day'];
  const CASES = {
    'a phrase as it shows': async (o) => { for (const p of PHRASES) { await o.ask(); await o.type(p); await o.seen(); open(o, p); await o.next(); } },
    'a phrase once it has been there a while': async (o) => { for (const p of PHRASES) { await o.ask(); await o.seen(); await o.type(p); await o.settle(AFTER); open(o, p); await o.next(); } },
    'a phrase typed slowly': async (o) => { for (const p of ['sim, pode', 'yes, yes']) { await o.ask(); await o.seen(); await o.type(p, SLOW); await o.settle(AFTER); open(o, p); await o.next(); } },
    'a phrase with an N closes it as a no, never a yes': async (o) => { for (const gap of [90, SLOW]) { await o.ask(); await o.seen(); await o.type('sim, manda', gap); await o.settle(AFTER); assert.deepEqual(o.answers(), [[o.id, null]], `${gap} ms`); await o.next(); } },
    'Y and S alone never answer, however long it waits': async (o) => {
      await o.ask(); await o.press('y'); await o.seen();
      for (const k of ['y', 's', 'Shift+Y', 'Shift+S']) { await o.settle(20_000); await o.press(k); await o.settle(20_000); open(o, k); }
    },
    'Enter held down': async (o) => {
      await o.ask(); await o.seen(); await o.press('Tab'); await o.page.keyboard.down('Enter'); await o.settle(300);
      for (let i = 0; i < 4; i++) { await o.page.keyboard.down('Enter'); await o.settle(60); } // repeats, as the system sends them
      await o.settle(AFTER); await o.page.keyboard.up('Enter'); await o.settle(AFTER); open(o, 'with repeats');
      await o.page.keyboard.down('Enter'); await o.settle(AFTER); await o.page.keyboard.up('Enter'); await o.settle(200); open(o, 'with none');
    },
    'Enter or Space with nothing picked': async (o) => { await o.ask(); await o.seen(); await o.press('Enter'); await o.settle(AFTER); await o.press('Space'); await o.settle(AFTER); open(o, 'Enter, Space'); },
    'Tab or an arrow, then Enter or Space: yes': async (o) => {
      for (const [pick, k] of [['Tab', 'Enter'], ['Tab', 'Space'], ['ArrowRight', 'Enter'], ['ArrowRight', 'Space']]) { await o.ask(); await o.seen(); await o.press(pick, k); open(o, 'not before the pause'); await yes(o, `${pick}, ${k}`); await o.next(); }
    },
    'Tab twice, then Enter: no': async (o) => { await o.ask(); await o.seen(); await o.press('Tab', 'Tab', 'Enter'); await o.settle(200); assert.deepEqual(o.answers(), [[o.id, null]]); },
    'Tab too soon, or typing around it': async (o) => {
      await o.ask(); await o.press('Tab', 'ArrowRight', 'Enter'); await o.seen(); await o.press('Enter'); await o.settle(AFTER); open(o, 'picked too soon');
      await o.type('ab'); await o.press('Tab', 'Enter'); await o.settle(AFTER); open(o, 'typing before');
      await o.press('Tab'); await o.type('ab'); await o.settle(AFTER); await o.press('Enter'); await o.settle(AFTER); open(o, 'typing after');
      await o.press('Tab', 'Enter'); await o.type('a'); await o.settle(AFTER); open(o, 'typing after Enter');
    },
    'a waiting yes never answers the next question': async (o) => {
      for (const more of [{}, { notice: undefined }]) {
        await o.ask(more); await o.seen(); await o.press('Tab', 'Enter'); await o.settle(100); const old = o.id;
        await o.ask(more); await o.seen(); assert.deepEqual(o.answers(), [[old, null]]); await o.next();
      }
      await o.ask(); await o.seen(); await o.press('Tab', 'Enter'); await o.host({ kind: 'cancel_ask', id: o.id }); await o.host(CARD); await o.settle(SEEN); open(o, 'nor a card'); await o.host({ kind: 'cancel_ask', id: 'c' });
    },
    'covered: a notice closes as a no, and its waiting yes goes with it': async (o) => {
      const WAYS = [(x) => say(x, { type: 'text', text: 'Here is the answer.' }), (x) => say(x, { type: 'error', message: 'Something broke.' })];
      for (const go of WAYS) {
        await o.ask(); await o.seen(); await o.press('Tab', 'Enter'); await go(o); await o.settle(AFTER); await o.press('Tab', 'Enter'); await o.settle(AFTER);
        assert.deepEqual(o.answers(), [[o.id, null]]); await o.next(); await say(o, { type: 'start' }); await say(o, { type: 'done' }); await o.settle(200); await o.next();
      }
    },
    'covered, any other question: no key says yes while it cannot be seen': async (o) => {
      await o.ask({ notice: undefined }); await o.seen(); await o.press('Tab', 'Enter');
      await say(o, { type: 'text', text: 'Here is the answer.' }); await o.settle(SEEN); await o.press('Tab', 'Enter'); await o.settle(AFTER);
      open(o, 'covered'); await o.press('n'); await o.settle(100); assert.deepEqual(o.answers(), [[o.id, null]]);
    },
    'a press on Continue let go elsewhere, then Enter or Space (the capsule)': async (o) => {
      if (!o.capsule) return;
      await o.ask(); await o.seen();
      // The capsule grows in real time, whatever the page's clock says: the button is where it stays once that is over.
      await o.page.waitForFunction(() => ['.nc', '.nc-body'].every((n) => !document.querySelector(n).getAnimations().length));
      const b = await o.page.getByRole('button', { name: 'Continue' }).boundingBox();
      await o.page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await o.page.mouse.down(); await o.page.mouse.move(400, 400); await o.page.mouse.up();
      await o.press('Enter', 'Space'); await o.settle(AFTER); open(o, 'Enter, Space');
      await o.page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await o.settle(50); assert.deepEqual(o.answers(), [[o.id, 'yes']], 'a click is one, at once');
    },
    'N and Esc: no at once': async (o) => { for (const k of ['n', 'Escape']) { await o.ask(); await o.press(k); await o.settle(80); assert.deepEqual(o.answers(), [[o.id, null]], k); await o.next(); } },
    'words typed elsewhere: a waiting yes goes when the keyboard does': async (o) => { await o.ask(); await o.seen(); await o.press('Tab', 'Enter'); await o.page.evaluate(() => document.activeElement.blur()); await o.settle(AFTER); open(o, 'blurred'); },
    'what the screen reader and the capsule offer: no letter for yes, and it fits': async (o) => {
      for (const [lang, label, hint, labels] of [['en', ' Use Tab and Enter to pick a button, or N to decline.', 'Tab, Enter or N', ['Switch to Classic', 'Not now']], ['pt-BR', ' Use Tab e Enter para escolher um botão, ou N para recusar.', 'Tab, Enter ou N', ['Mudar para o Clássico', 'Agora não']]]) {
        await o.page.evaluate((l) => window.JARVIS_I18N.set(l), lang); await o.ask({ choices: labels }); await o.seen();
        assert.ok((await o.page.evaluate(() => document.activeElement.getAttribute('aria-label'))).endsWith(label), lang);
        if (o.capsule) {
          const r = await o.page.evaluate(() => { const box = document.querySelector('.nc-choices'), k = document.querySelector('.nc-keys'), rows = (e) => { const g = document.createRange(); g.selectNodeContents(e); return new Set([...g.getClientRects()].map((c) => Math.round(c.top))).size; }; return { text: k.textContent, rows: [...box.children].map(rows), over: box.scrollWidth - box.clientWidth }; });
          assert.deepEqual(r, { text: hint, rows: [1, 1, 1], over: 0 }, lang);
        }
        await o.next();
      }
      await o.page.evaluate(() => window.JARVIS_I18N.set('en'));
    },
  };
  // Every question, once left open, still takes a quiet Tab and Enter (so a case that expects no answer can't pass by accident).
  const LEFT = /^(a phrase (as|once|typed)|Y and S|Enter (held|or Space with)|Tab too|words)/;
  // Four pages at a time (each has its own keyboard and its own clock), each kept for its next cases unless one fails.
  const jobs = [false, true].flatMap((capsule) => Object.entries(CASES).map(([what, f]) => ({ capsule, what, f })));
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let j, o = null; (j = jobs.shift());) {
      const { capsule, what, f } = j, name = `${capsule ? 'capsule' : 'bubble'}: ${what}`, t0 = Date.now();
      try {
        if (o?.capsule !== capsule) { await o?.page.close(); o = null; o = await overlay(capsule); }
        await f(o);
        if (LEFT.test(what)) {
          if (/^a phrase/.test(what)) await o.ask(); else if (/^words/.test(what)) await o.page.evaluate(() => document.querySelector('input').focus());
          await o.seen(); await o.press('a'); await o.settle(AFTER); await o.press('Tab', 'Enter'); await yes(o, 'then a quiet Tab and Enter');
        }
        await o.next(); await say(o, { type: 'start' }); await say(o, { type: 'done' }); await o.settle(AFTER); await o.next();
        console.log(`ok   ${name} (${Math.round((Date.now() - t0) / 100) / 10} s)`);
      } catch (e) { failed.push(name); console.error(`FAIL ${name}\n     ${String(e.stack).split('\n').slice(0, 12).join('\n     ')}`); await o?.page.close(); o = null; }
    }
  }));
  await browser.close();
}
assert.deepEqual(failed, [], 'every case');
console.log('yes-keys tests: passed');
