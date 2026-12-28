// The paused notice (paused-notice.test.mjs) and the review cards: an ignored notice never holds a card up, a card open
// never loses its place to a notice, and neither's answer goes to the other. The real sidecar with a scripted model, and
// the real overlay (desktop.html) in a real Chrome. Also a mic with no sound while a card is open, and that no key
// resumes listening: only a click on Resume. A notice that came late never asks for the keyboard (set_typing).
// No Chrome: that part is skipped, or fails with BALU_REQUIRE_CHROME=1. No network. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chrome } from './chromewindow.mjs';
import { isAsk, isDone, killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';
import { wholeRead } from './wholeread.mjs';

const AFTER = 700; // JARVIS_PAUSED_AFTER_MS
const ARM_MS = Number(/const ARM_MS = (\d+);/.exec(fs.readFileSync(new URL('../../../jarvis/review-card.js', import.meta.url), 'utf8'))?.[1]);
assert.ok(ARM_MS > 0, 'how long a new card takes no Approve');
const model = await scriptedModel(), failed = [];
const isCard = (m) => isAsk(m) && !!m.msg.review, isNotice = (m) => isAsk(m) && !m.msg.review && m.msg.choices?.[0] === 'Resume';
const isPause = (on) => (m) => m.type === 'mic_pause' && m.on === on;
const closes = (id) => (m) => m.type === 'ui' && m.msg?.kind === 'cancel_ask' && m.msg.id === id;
const says = (m) => m.type === 'ui' && m.msg?.kind === 'say' && /not getting any sound/.test(m.msg.text);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-paused-hands-')), slowHands = path.join(tmp, 'hands.mjs');
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
fs.writeFileSync(slowHands, `const a = process.argv[2], window = { id: 7, app: 'WhatsApp', title: 'Ana', bounds: [0, 0, 800, 600] };
if (a === 'act') await new Promise((r) => setTimeout(r, 2000));
const wholeRead = ${wholeRead};
console.log(JSON.stringify(wholeRead(process.argv.slice(2), a === 'windows' ? { ok: true, windows: [{ ...window, frontApp: true }] } : { ok: true, app: 'WhatsApp', title: 'Ana', window, done: ['click_text'], controls: [{ id: 1, role: 'button', label: 'Open', bounds: [10, 10, 80, 24] }], texts: ['Ana'] })));
`);
let n = 0;

async function app(env = {}) {
  const s = await sidecar({ settings: { allowActions: true }, prefix: 'balu-paused-card-', env: { JARVIS_SESSION: 'x11', JARVIS_PAUSED_PRESS_MS: '50', JARVIS_PAUSED_AFTER_MS: String(AFTER), ...env } });
  await ready(s, model.baseUrl);
  const a = {
    s, mark: () => s.out.length,
    pause: async (on = true) => { const from = s.out.length; s.send({ type: 'mic_pause_toggle', via: 'hotkey' }); await s.next(isPause(on), `paused ${on}`, from); },
    talk: () => s.send({ type: 'voice_paused_press' }),
    notice: (from, ms = 8000) => s.next(isNotice, 'the notice', from, ms),
    card: (from, ms = 8000) => s.next(isCard, 'the card', from, ms),
    none: async (f, ms, what, from = s.out.length) => { await settle(ms); assert.ok(!s.out.slice(from).some(f), what); },
    /** A request whose command deletes this file (a card): there() is whether it still exists. slow: a step with no
     *  card first, that takes 2 s (slowHands). */
    ask: (slow = false) => {
      const k = `c${++n}`, file = path.join(s.home, `${k}.txt`); fs.writeFileSync(file, 'x');
      if (slow) model.queue(k, 'act_in_app', { target: 'WhatsApp', steps: [{ do: 'click_text', text: 'Open' }] });
      model.queue(slow ? `${k}>` : k, 'run_command', { command: `rm ~/${k}.txt` });
      s.send({ type: 'chat_send', text: `do it [[${k}]]`, from: 'dashboard' });
      return { there: () => fs.existsSync(file) };
    },
    click: (c, text) => s.send({ type: 'answer', id: c.msg.id, text, via: 'click', nonce: c.msg.review.nonce, from: 'overlay' }),
    say: (q, text) => s.send({ type: 'answer', id: q.msg.id, text, from: 'overlay' }),
    stop: () => new Promise((r) => { s.child.once('exit', r); s.child.kill(); }),
  };
  return a;
}
async function scenario(name, f, env) {
  const a = await app(env);
  try { await f(a, a.s); console.log(`ok   ${name}`); } catch (e) { failed.push(name); console.error(`FAIL ${name}\n     ${String(e.stack).split('\n').slice(0, 6).join('\n     ')}`); }
  await a.stop();
}

await scenario('ignored, then a request: its card comes at once, times out by itself, and nothing runs', async (a, s) => {
  await a.pause(); a.talk(); const note = await a.notice(0), from = a.mark(), t = Date.now();
  const file = a.ask(), c = await a.card(from);
  assert.ok(Date.now() - t < 2500, `the card in ${Date.now() - t} ms`);
  const cut = s.out.findIndex(closes(note.msg.id));
  assert.ok(cut >= 0 && cut < s.out.indexOf(c), 'the notice closes first');
  a.say(note, 'yes'); // Resume, too late
  await s.next(isDone, 'the request over: the card timed out', from, 10000);
  assert.ok(file.there(), 'nothing ran');
  assert.ok(!s.out.slice(from).some(isPause(false)), 'a late Resume does nothing');
  a.talk(); await a.none(isNotice, AFTER * 2, 'ignored: still once per pause', from);
}, { JARVIS_REVIEW_MS: '1500' });

await scenario('answers do not cross: a yes to the card runs it and leaves listening paused', async (a, s) => {
  await a.pause(); a.talk(); const note = await a.notice(0), from = a.mark();
  const file = a.ask(), c = await a.card(from);
  a.say(note, 'yes'); await settle(400);
  assert.ok(file.there(), 'Resume never approves');
  a.click(c, 'yes'); await s.next(isDone, 'done', from);
  assert.ok(!file.there(), 'the click does');
  assert.ok(!s.out.slice(from).some(isPause(false)), 'and does not resume listening');
});

await scenario('with a card open: the card stays, the notice comes once after the reply, and Resume works', async (a, s) => {
  await a.pause(); const from = a.mark(), file = a.ask(), c = await a.card(from);
  for (let i = 0; i < 3; i++) { a.talk(); await settle(120); }
  await a.none((m) => isNotice(m) || closes(c.msg.id)(m), AFTER * 2, 'the card as it was, no notice over it', from);
  a.click(c, 'yes'); await s.next(isDone, 'done', from); const t = Date.now();
  assert.ok(!file.there(), 'its yes still counts');
  const note = await a.notice(from);
  assert.ok(Date.now() - t >= AFTER - 150, 'after the reply, and a while more');
  a.talk(); await settle(AFTER * 2);
  assert.equal(s.out.slice(from).filter(isNotice).length, 1, 'one');
  a.say(note, 'yes'); await s.next(isPause(false), 'Resume resumes', from);
});

await scenario('with a card open: a line says at once that listening is paused, only once, and the card keeps its place', async (a, s) => {
  const told = (from) => s.out.slice(from).filter((m) => m.type === 'ui' && m.msg?.kind === 'status' && m.msg.status?.told);
  await a.pause(); let from = a.mark(); a.ask(); const c = await a.card(from), t = Date.now();
  a.talk(); await s.next((m) => m.type === 'ui' && m.msg?.kind === 'status' && m.msg.status?.told, 'the line', from, 2000);
  assert.ok(Date.now() - t < 1500, `after ${Date.now() - t} ms`);
  assert.match(told(from)[0].msg.status.told.text, /^Listening is paused\./);
  for (let i = 0; i < 3; i++) { a.talk(); await settle(120); }
  assert.equal(told(from).length, 1);
  assert.ok(!s.out.slice(from).some((m) => isNotice(m) || closes(c.msg.id)(m)));
  a.click(c, null); await a.notice(from); // with nothing open, the notice alone
  await a.pause(false); await a.pause(); from = a.mark(); a.talk(); await a.notice(from);
  assert.equal(told(from).length, 0);
});

await scenario('with a card open, resumed before it ends: no notice; the next pause tells', async (a, s) => {
  await a.pause(); const from = a.mark(); a.ask(); const c = await a.card(from);
  a.talk(); await settle(200); await a.pause(false);
  a.click(c, null); await s.next(isDone, 'done', from);
  await a.none(isNotice, AFTER * 2, 'no notice', from);
  await a.pause(); a.talk(); await a.notice(from);
});

await scenario('covered by the card of a request that was already running: the next try tells again', async (a, s) => {
  await a.pause(); const from = a.mark(); a.ask(true); await settle(900);
  a.talk(); const note = await a.notice(from, 1500), c = await a.card(from);
  assert.ok(s.out.slice(from).some(closes(note.msg.id)), 'covered');
  a.click(c, null); await s.next(isDone, 'done', from);
  const later = a.mark(); a.talk(); await a.notice(later);
}, { JARVIS_HANDS: slowHands });

await scenario('stop everything and resuming another way close it', async (a, s) => {
  await a.pause(); a.talk(); let note = await a.notice(0), from = a.mark();
  s.send({ type: 'stop_all', via: 'esc2' }); await s.next(closes(note.msg.id), 'closed by Stop', from);
  await a.pause(false); await a.pause(); from = a.mark(); a.talk(); note = await a.notice(from);
  await a.pause(false); await s.next(closes(note.msg.id), 'closed by the shortcut', from);
  from = a.mark(); a.ask(); await a.card(from);
});

await scenario('a mic with no sound: never holds a card up, and with one open it is said after it', async (a, s) => {
  let from = a.mark();
  s.send({ type: 'voice_error', code: 'mic_silent', mode: 'classic', mic: 'One' }); await s.next(says, 'said at once', from, 1500);
  a.ask(); const c = await a.card(from);
  from = a.mark();
  s.send({ type: 'voice_error', code: 'mic_silent', mode: 'classic', mic: 'Two' });
  await a.none(says, AFTER * 2, 'not said under the card, where the overlay drops it', from);
  a.click(c, null); await s.next(says, 'said once the card is gone', from, 5000);
  from = a.mark(); s.send({ type: 'menu', id: 'ask', from: 'panel' }); await s.next(isAsk, 'the field', from);
  s.send({ type: 'voice_error', code: 'mic_silent', mode: 'classic', mic: 'Three' }); await s.next(says, 'the typing field does not delay it', from, 1500);
});

// ---------- the real overlay ----------
const browser = await chrome();
if (browser) {
  /** desktop.html tied to that sidecar (or alone): sent, host(message), card() and frames as the shell has them. */
  async function overlay(s = null) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }), sent = [], typing = [];
    await page.exposeFunction('__shell', (m) => { sent.push(m); s?.send({ ...m, from: 'overlay' }); });
    await page.exposeFunction('__typing', (on) => { typing.push(on); });
    await page.addInitScript(() => { window.JARVIS_LANG = 'en'; window.__TAURI__ = { core: { invoke: async (c, a) => { if (a?.msg) window.__shell(a.msg); else if (c === 'set_typing') window.__typing(a.on); return null; } } }; });
    await page.goto(new URL('../../../desktop.html', import.meta.url).href);
    await page.waitForFunction(() => window.__jarvisHost && window.BaluLive?.renderReview);
    await page.evaluate(() => window.__jarvisPtr(640, 400));
    await settle(400);
    const host = (m) => page.evaluate((x) => window.__jarvisHost(x), m);
    let at = s?.out.length ?? 0, line = Promise.resolve();
    const pump = setInterval(() => { for (; at < (s?.out.length ?? 0); at++) { const m = s.out[at]; if (m.type === 'ui') line = line.then(() => host(m.msg)).catch(() => {}); } }, 10);
    // A real mouse click on the notice, in the bubble (drawn: agent.js) or the capsule (page buttons): a button by its
    // place (0: Resume), or the notice itself (-1). null: not drawn yet.
    const place = (i) => page.evaluate((n) => {
      if (Jarvis.notchTakes?.()) {
        const e = [...document.querySelectorAll('button')].filter((b) => b.getClientRects().length && ['Resume', 'Not now'].includes(b.textContent));
        if (!e[Math.max(n, 0)]) return null;
        const c = e[Math.max(n, 0)].getBoundingClientRect(), box = Jarvis.notch.rect();
        return n < 0 ? [box[0] + box[2] / 2, c.top - 12] : [c.left + c.width / 2, c.top + c.height / 2];
      }
      const r = Jarvis.tiles.find((t) => t.creature?.agent).creature.agent.bubble?.input?.choices?.rects[Math.max(n, 0)];
      if (!r) return null;
      const [x, y, w, h] = r;
      return n < 0 ? [x + w / 2, y - 14] : [x + w / 2, y + h / 2];
    }, i);
    // The bubble opens and settles frame by frame, slower on a busy machine: the click waits until the button is there and
    // in the same place twice in a row, drawn again in between.
    const click = async (i) => {
      const t = Date.now();
      let was = null, p = await place(i);
      while (!was || !p || Math.hypot(p[0] - was[0], p[1] - was[1]) >= 1) {
        if (Date.now() - t > 5000) throw new Error(`button ${i} of the notice ${p ? `still moving (${was} to ${p})` : 'not on screen'} after 5 s`);
        await page.evaluate(() => new Promise((r) => { let k = 3; const f = () => (--k ? requestAnimationFrame(f) : r()); requestAnimationFrame(f); }));
        was = p; p = await place(i);
      }
      await page.mouse.click(...p); await settle(250);
    };
    // On screen, buttons and all: the mascot comes in frame by frame too, and only from there does the time a question has been
    // up count (host.js since).
    const up = async () => { const t = Date.now(); while (!(await place(0))) { if (Date.now() - t > 5000) throw new Error('the question is not on screen after 5 s'); await settle(20); } };
    const focus = () => page.evaluate(() => document.activeElement?.tagName);
    return { page, sent, typing, host, click, up, focus, answers: () => sent.filter((m) => m.type === 'answer').map((m) => [m.id, m.text]), close: async () => { clearInterval(pump); await page.close(); } };
  }
  const SEEN = 2500, QUIET = 1100; // Tab and Enter say yes once a question has been up for a while, with no typing around them (host.js yesSoon)
  const q = (id, more = {}) => ({ kind: 'ask', id, placeholder: 'Listening is paused.', choices: ['Resume', 'Not now'], notice: true, ...more });
  const only = async (name, f) => { const o = await overlay(); try { await f(o); console.log(`ok   ${name}`); } catch (e) { failed.push(name); console.error(`FAIL ${name}\n     ${String(e.stack).split('\n').slice(0, 5).join('\n     ')}`); } await o.close(); };

  const GONE = {
    'a reply takes its place': [false, (o) => o.host({ kind: 'agent', e: { type: 'start' } }).then(() => o.host({ kind: 'agent', e: { type: 'text', text: 'Here is the answer.' } }))],
    'sent away (hidden)': [false, (o) => o.host({ kind: 'summon' })],
    'in the capsule, a new request': [true, (o) => o.page.evaluate(() => Jarvis.notch.begin())],
    'in the capsule, put away': [true, (o) => o.page.evaluate(() => Jarvis.notch.close())],
  };
  for (const [what, [capsule, go]] of Object.entries(GONE)) await only(`overlay: the bubble goes (${what}) and the question closes with it`, async (o) => {
    if (capsule) await o.host({ kind: 'notch', on: true });
    await o.host(q('n1')); await settle(500);
    assert.deepEqual(o.answers(), [], 'open');
    await go(o); await o.page.keyboard.press('y'); await settle(300);
    for (const k of ['s', 'Enter', 'y']) await o.page.keyboard.press(k);
    await settle(200);
    assert.deepEqual(o.answers(), [['n1', null]], 'one no, and keys after it do nothing');
    await o.host(q('n2')); await o.up(); await settle(SEEN); await o.page.keyboard.press('Tab'); await o.page.keyboard.press('Enter'); await settle(QUIET);
    assert.deepEqual(o.answers(), [['n1', null], ['n2', 'yes']], 'the next one answers for itself');
  });
  for (const capsule of [false, true]) await only(`overlay: a card in the notice's place gets no answer of its (${capsule ? 'capsule' : 'bubble'})`, async (o) => {
    if (capsule) await o.host({ kind: 'notch', on: true });
    await o.host(q('n1')); await settle(300);
    await o.host({ kind: 'cancel_ask', id: 'n1' });
    await o.host({ kind: 'ask', id: 'c1', placeholder: 'x', choices: ['Allow', "Don't allow"], review: { id: 'c1', nonce: 'k', kind: 'delete', action: 'Run', app: 'Terminal', target: 'a', text: 'rm a' } });
    await settle(900); await o.page.keyboard.press('y'); await o.page.keyboard.press('Enter'); await settle(200);
    assert.deepEqual(o.answers(), [], 'still open');
    assert.ok(await o.page.$eval('#balu-review-card', (e) => !e.hidden && e.getClientRects().length > 0));
  });

  await scenario('with the overlay: ignored, a request, the card beside the mascot; a click on Approve runs it', async (a, s) => {
    const o = await overlay(s);
    await a.pause(); a.talk(); await a.notice(0); await settle(600);
    const from = a.mark(), t = Date.now(), file = a.ask();
    await o.page.waitForSelector('#balu-review-card:not([hidden])', { timeout: 8000 });
    assert.ok(Date.now() - t < 2500, `seen in ${Date.now() - t} ms`);
    console.log(`     card seen in ${Date.now() - t} ms`);
    for (const k of ['y', 's', 'Enter']) await o.page.keyboard.press(k);
    await settle(300); assert.ok(file.there(), 'keys never approve');
    // A card just drawn takes no Approve yet (ARM_MS), and on a fast machine the click got there before: it waits, on the
    // page's own clock, until the card seen above is older than that.
    await o.page.waitForFunction(([t0, ms]) => performance.now() - t0 > ms, [await o.page.evaluate(() => performance.now()), ARM_MS]);
    await o.page.click('#balu-review-card [data-answer="yes"]'); await s.next(isDone, 'done', from);
    assert.ok(!file.there()); assert.ok(!s.out.slice(from).some(isPause(false)), 'still paused');
    await o.close();
  });
  await scenario('with the overlay: a card open, and the line about the pause in full view, clear of it, then gone', async (a, s) => {
    for (const capsule of [false, true]) {
      const o = await overlay(s); if (capsule) await o.host({ kind: 'notch', on: true });
      await a.pause(); const from = a.mark(); a.ask(); await o.page.waitForSelector('#balu-review-card:not([hidden])', { timeout: 8000 });
      a.talk(); await o.page.waitForFunction(() => /^Listening is paused\./.test(document.getElementById('balu-live-chip').textContent), null, { timeout: 2000 });
      await settle(100);
      const [line, card] = await o.page.evaluate(() => ['balu-live-chip', 'balu-review-card'].map((id) => { const r = document.getElementById(id).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; }));
      assert.ok(line.r - line.l > 60 && line.l >= 0 && line.t >= 0 && line.r <= 1280 && line.b <= 800, JSON.stringify(line));
      assert.ok(line.r <= card.l || line.l >= card.r || line.b <= card.t || line.t >= card.b, `over the card: ${JSON.stringify([line, card])}`);
      if (process.env.BALU_SHOTS) await o.page.screenshot({ path: path.join(process.env.BALU_SHOTS, `pausa-com-cartao-${capsule ? 'capsula' : 'mascote'}.png`) });
      await o.page.waitForFunction(() => { const e = document.getElementById('balu-live-chip'); return e.hidden || !/Listening is/.test(e.textContent); }, null, { timeout: 9000 });
      assert.ok(await o.page.$eval('#balu-review-card', (e) => !e.hidden), 'the card stays');
      await o.page.click('#balu-review-card [data-answer="no"]'); await a.notice(from); await a.pause(false);
      await o.close();
    }
  });
  await scenario('with the overlay: a card open, then the notice on screen after the reply, and a click on Resume resumes', async (a, s) => {
    const o = await overlay(s);
    await a.pause(); const from = a.mark(); a.ask(); await o.page.waitForSelector('#balu-review-card:not([hidden])', { timeout: 8000 });
    a.talk(); await settle(AFTER * 2);
    assert.ok(await o.page.$eval('#balu-review-card', (e) => !e.hidden), 'the card stays');
    await settle(300); await o.page.click('#balu-review-card [data-answer="no"]');
    await a.notice(from); await settle(900);
    assert.ok(!s.out.slice(from).some(isPause(false)));
    await o.click(0); await s.next(isPause(false), 'resumed', from, 3000);
    await o.close();
  });

  // ---------- no key resumes listening ----------
  const PHRASES = ['segunda-feira', 'sim', 'vamos sair'], KEYS = ['Enter', 'Space', 'Tab', 'Enter', 'Tab', 'Space', 'ArrowRight', 'Enter', 'ArrowLeft', 'Enter'];
  const press = async (o, keys) => { for (const k of keys) await o.page.keyboard.press(k); await settle(250); };
  for (const capsule of [false, true]) {
    const where = capsule ? 'capsule' : 'bubble';
    const open = async (s) => { const o = await overlay(s); if (capsule) await o.host({ kind: 'notch', on: true }); return o; };
    /** Paused, a card open, they try to talk, the card is answered: the notice comes late. → { from, kb }: marks taken before it. */
    const late = async (a, s, o) => {
      await a.pause(); const from = a.mark(); a.ask(); await o.page.waitForSelector('#balu-review-card:not([hidden])', { timeout: 8000 });
      a.talk(); await settle(300); await o.page.click('#balu-review-card [data-answer="no"]'); await settle(300);
      const kb = o.typing.length, answers = o.answers().length;
      const note = await a.notice(from); return { from, kb, note, answers };
    };
    await scenario(`late notice (${where}): what they were typing never resumes listening, and the keyboard is not asked for`, async (a, s) => {
      const o = await open(s), resumed = [];
      for (const phrase of PHRASES) {
        const { from, kb, answers } = await late(a, s, o);
        await settle(150); await o.page.keyboard.type(phrase, { delay: 30 }); await settle(300);
        if (s.out.slice(from).some(isPause(false))) { resumed.push(phrase); continue; }
        assert.equal(o.answers().length, answers, `"${phrase}": the notice is still open`);
        assert.equal(await o.focus(), 'BODY', 'the hidden field is not focused');
        await a.pause(false); await settle(300); // resumed by the shortcut: it closes
        assert.deepEqual(o.typing.slice(kb), [], `"${phrase}": no set_typing, from opening to closing by the shortcut`);
      }
      assert.ok(!resumed.length, `turned the mic back on: ${resumed.join(', ')}`);
      const { from, kb } = await late(a, s, o); await settle(150);
      await press(o, KEYS); assert.ok(!s.out.slice(from).some(isPause(false)), 'Enter, Space, Tab and arrows: still paused');
      assert.deepEqual(o.typing.slice(kb), []);
      await o.close();
    });
    await scenario(`late notice (${where}): a click on Resume resumes; a card takes its place; no set_typing of its own`, async (a, s) => {
      const o = await open(s);
      let l = await late(a, s, o); await settle(700);
      await o.click(0); await s.next(isPause(false), 'resumed by the click', l.from, 3000);
      assert.deepEqual(o.typing.slice(l.kb), []);
      l = await late(a, s, o); await settle(400); a.ask();
      await o.page.waitForSelector('#balu-review-card:not([hidden])', { timeout: 8000 }); await settle(200);
      assert.deepEqual(o.typing.slice(l.kb), [true], 'only the card asks for the keyboard');
      await o.close();
    });
    await scenario(`the notice at once (${where}): no key resumes, N and Esc close it, a click on Resume resumes`, async (a, s) => {
      const o = await open(s), resumed = [];
      const now = async () => { await a.pause(); const from = a.mark(); a.talk(); const note = await a.notice(from); return { from, note }; };
      const paused = (from, what) => assert.ok(!s.out.slice(from).some(isPause(false)), `${what}: still paused`);
      for (const phrase of PHRASES) {
        const { from } = await now(); await settle(150); await o.page.keyboard.type(phrase, { delay: 30 }); await settle(300);
        if (s.out.slice(from).some(isPause(false))) resumed.push(phrase); else { await a.pause(false); await settle(200); }
      }
      assert.ok(!resumed.length, `turned the mic back on: ${resumed.join(', ')}`);
      for (const no of ['n', 'Escape']) {
        const { from, note } = await now(); await settle(400);
        assert.equal(await o.focus(), 'INPUT', 'it has the keyboard');
        assert.equal(await o.page.evaluate(() => document.activeElement.getAttribute('aria-label')), note.msg.placeholder, 'its name offers no key');
        const n = o.answers().length;
        await press(o, [...KEYS, 'y', 's']); paused(from, 'keys'); assert.equal(o.answers().length, n, 'and still open');
        await press(o, [no]); assert.deepEqual(o.answers().slice(n), [[note.msg.id, null]], `${no} closes it`); paused(from, no);
        await a.pause(false);
      }
      const { from } = await now(); await settle(700); await o.click(0); await s.next(isPause(false), 'resumed by the click', from, 3000);
      await o.close();
    });
    const LATE = { clickOnly: true, quiet: true };
    const WAYS = {
      'Not now': (o) => o.click(1), Resume: (o) => o.click(0),
      'a click on the notice, then Not now': async (o) => { await o.click(-1); assert.deepEqual(o.answers(), [], 'still open'); await o.click(1); },
      'a text over it': (o) => o.host({ kind: 'agent', e: { type: 'start' } }).then(() => o.host({ kind: 'agent', e: { type: 'text', text: 'Here is the answer.' } })),
      'the app': (o) => o.host({ kind: 'cancel_ask', id: 'n1' }),
      'the global Esc': (o) => o.host({ kind: 'esc' }),
    };
    for (const [way, go] of Object.entries(WAYS)) await only(`overlay: a late notice closed by ${way} (${where}): no set_typing`, async (o) => {
      if (capsule) await o.host({ kind: 'notch', on: true });
      await o.host(q('n1', LATE)); await settle(700); await go(o); await settle(300);
      assert.deepEqual(o.answers(), way === 'the app' ? [] : [['n1', way === 'Resume' ? 'yes' : null]]);
      assert.deepEqual(o.typing, []);
      await o.host(q('n2', { notice: undefined })); await o.up(); await settle(SEEN); await o.page.keyboard.press('Tab'); await o.page.keyboard.press('Enter'); await settle(QUIET);
      assert.deepEqual(o.answers().at(-1), ['n2', 'yes'], 'any other question still takes Tab and Enter');
      assert.deepEqual(o.typing, [true, false], 'and the keyboard');
    });
  }
  await only('overlay: the capsule offers keys, but not on this notice', async (o) => {
    await o.host({ kind: 'notch', on: true });
    const hint = () => o.page.evaluate(() => [...document.querySelectorAll('.nc-keys')].some((e) => e.getClientRects().length > 0));
    await o.host(q('n1', { clickOnly: true })); await settle(500); assert.equal(await hint(), false);
    await o.host(q('n2', { notice: undefined })); await settle(500); assert.equal(await hint(), true);
  });
  await only('overlay: in the capsule, Enter or Space on a focused Resume button does nothing', async (o) => {
    await o.host({ kind: 'notch', on: true }); await o.host(q('n1', { clickOnly: true, quiet: true })); await settle(500);
    await o.page.getByRole('button', { name: 'Resume' }).focus(); assert.equal(await o.focus(), 'BUTTON');
    await press(o, ['Enter', 'Space']); assert.deepEqual(o.answers(), []);
    await o.click(0); assert.deepEqual(o.answers(), [['n1', 'yes']], 'the mouse does');
  });
  await browser.close();
}
killAll(); model.close();
assert.deepEqual(failed, [], 'every scenario');
console.log('paused-card tests: passed');
