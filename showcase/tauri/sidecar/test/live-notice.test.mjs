// Live's two questions, what a call sends to Google (before the first one) and Switch to Classic (a call that failed),
// are notices (tools.mjs oneYesNoAtATime): ignored, they never hold a card up, and only their own button is a yes.
// First the call with the real queue, then the real sidecar with a scripted model and no Gemini key (a call fails
// before any connection), then the real overlay (desktop.html) in a real Chrome.
// No Chrome: that part is skipped, or fails with BALU_REQUIRE_CHROME=1. No network. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chrome } from './chromewindow.mjs';
import { createLiveCall, LIVE_SCREEN_NOTICE, liveErrorText, liveScreenNotice } from '../livecall.mjs';
import { isAsk, isDone, killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';
import { wholeRead } from './wholeread.mjs';
import { oneYesNoAtATime } from '../tools.mjs';

const failed = [];
const check = async (name, f) => { try { await f(); console.log(`ok   ${name}`); } catch (e) { failed.push(name); console.error(`FAIL ${name}\n     ${String(e.stack).split('\n').slice(0, 6).join('\n     ')}`); } };

// ---------- the call and the queue ----------
/** A call whose brain is a stub, asking through the app's queue. up(): the question on screen; answer(v) answers it. */
function setup({ seen = false } = {}) {
  const open = [], pushed = [], switched = [], s = { made: 0, seen, pushed, switched };
  const ask = oneYesNoAtATime((opts, signal) => new Promise((res) => {
    const q = { text: opts.placeholder, res: (v) => { const i = open.indexOf(q); if (i >= 0) { open.splice(i, 1); res(v); } } };
    open.push(q); signal?.addEventListener('abort', () => q.res(null), { once: true });
  }));
  s.up = () => open.map((q) => q.text); s.answer = (v) => open.at(-1).res(v);
  s.card = () => ask({ placeholder: 'card', choices: ['Allow', "Don't allow"] });
  s.request = () => ask.closeNotice();
  s.call = createLiveCall({
    makeBrain: async (emit) => { s.made++; s.emit = emit; return { start: async () => emit({ type: 'state', state: 'listening' }), stop() {}, pushAudio() {}, pushImage: (d) => pushed.push(d), quiet: () => true, news() {} }; },
    ui: () => {}, send: () => {}, ask, toClassic: () => switched.push(1), notice: liveScreenNotice({ ask, seen: () => s.seen, markSeen: () => { s.seen = true; } }),
  });
  return s;
}
const SCREEN = [LIVE_SCREEN_NOTICE], CLASSIC = [liveErrorText('dropped')];
const WAYS = {
  'a card covers it': (s) => { s.card(); },
  'a new request': (s) => { s.request(); },
  'closed': (s) => s.answer(null),
  'a card it could not show': (s) => s.answer(Symbol('no card')),
  'words typed for something else': (s) => s.answer('sim'),
};
for (const [what, go] of Object.entries(WAYS)) {
  await check(`screen question, ${what}: no call, no picture, asked again`, async () => {
    const s = setup();
    s.call.look('old', 'image/png'); await settle(5);
    assert.deepEqual(s.up(), SCREEN);
    go(s); await settle(5);
    if (/covers/.test(what)) { assert.deepEqual(s.up(), ['card'], 'the card, at once'); s.answer('yes'); await settle(5); }
    assert.deepEqual([s.up(), s.made, s.seen, s.call.open], [[], 0, false, false]);
    s.call.toggle(); await settle(5);
    assert.deepEqual(s.up(), SCREEN, 'the next tap asks again');
    s.answer('yes'); await settle(5);
    assert.deepEqual([s.made, s.seen, s.call.open, s.pushed], [1, true, true, []], 'Continue opens it, without the picture of the time before');
    s.call.hangUp('quit');
  });
  await check(`Switch to Classic, ${what}: nothing switches`, async () => {
    const s = setup({ seen: true });
    s.call.fail('dropped'); await settle(5);
    assert.deepEqual(s.up(), CLASSIC);
    go(s); await settle(5);
    if (/covers/.test(what)) { assert.deepEqual(s.up(), ['card']); s.answer('yes'); await settle(5); }
    assert.deepEqual([s.up(), s.switched], [[], []]);
    s.call.fail('dropped'); await settle(5); s.answer('yes'); await settle(5);
    assert.equal(s.switched.length, 1, 'its button does');
  });
}
await check('hung up from outside (paused, asleep, switched) with the screen question up or waiting: it closes, and the next tap asks', async () => {
  for (const waiting of [false, true]) {
    const s = setup();
    if (waiting) s.card();
    s.call.look('old', 'image/png'); await settle(5);
    assert.deepEqual(s.up(), waiting ? ['card'] : SCREEN);
    assert.equal(s.call.hangUp('pause'), false); await settle(5);
    assert.deepEqual(s.up(), waiting ? ['card'] : [], 'a card stays');
    s.call.toggle(); await settle(5);
    if (waiting) { s.answer(null); await settle(5); }
    assert.deepEqual([s.up(), s.made], [SCREEN, 0]);
    s.answer('yes'); await settle(5);
    assert.deepEqual([s.made, s.pushed], [1, []]);
    s.call.hangUp('quit');
  }
});
await check('a new call closes an ignored Switch to Classic', async () => {
  const s = setup({ seen: true });
  s.call.fail('dropped'); await settle(5);
  s.call.toggle(); await settle(5);
  assert.deepEqual([s.up(), s.switched, s.call.open], [[], [], true]);
  s.call.hangUp('quit');
});

// ---------- the real sidecar ----------
const model = await scriptedModel();
const isCard = (m) => isAsk(m) && !!m.msg.review, isLive = (m) => m.type === 'ui' && m.msg?.kind === 'live' && m.msg.state === 'connecting';
const starts = (re) => (m) => (isAsk(m) || (m.type === 'onboard' && m.msg?.kind === 'ask')) && re.test(m.msg.placeholder);
const isScreen = starts(/^In Live calls/), isClassic = starts(/Gemini key/), isPaused = starts(/^Listening is paused/);
const closes = (id) => (m) => ['ui', 'onboard'].includes(m.type) && m.msg?.kind === 'cancel_ask' && m.msg.id === id;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-live-hands-')), slowHands = path.join(tmp, 'hands.mjs');
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
fs.writeFileSync(slowHands, `const a = process.argv[2], window = { id: 7, app: 'WhatsApp', title: 'Ana', bounds: [0, 0, 800, 600] };
if (a === 'act') await new Promise((r) => setTimeout(r, 2000));
const wholeRead = ${wholeRead};
console.log(JSON.stringify(wholeRead(process.argv.slice(2), a === 'windows' ? { ok: true, windows: [{ ...window, frontApp: true }] } : { ok: true, app: 'WhatsApp', title: 'Ana', window, done: ['click_text'], controls: [{ id: 1, role: 'button', label: 'Open', bounds: [10, 10, 80, 24] }], texts: ['Ana'] })));
`);
const liveMac = `--import=${new URL('./livemac.mjs', import.meta.url)}`; // Live is a Mac's: this sidecar takes itself for one
let n = 0;
async function scenario(name, f, { settings = {}, env = {} } = {}) {
  await check(name, async () => {
    const s = await sidecar({ settings: { allowActions: true, voiceMode: 'live', ...settings }, prefix: 'balu-live-notice-', env: { JARVIS_SESSION: 'x11', NODE_OPTIONS: liveMac, ...env } });
    try {
      await ready(s, model.baseUrl);
      await f({
        s, mark: () => s.out.length,
        tap: () => s.send({ type: 'live_toggle' }),
        next: (pred, what, from, ms = 5000) => s.next(pred, what, from, ms),
        none: (pred, what, from) => assert.ok(!s.out.slice(from).some(pred), what),
        answer: (q, text) => s.send({ type: 'answer', id: q.msg.id, text, from: 'overlay' }),
        /** The settings file, once what was being written is there. */
        saved: async () => { await settle(400); return JSON.parse(fs.readFileSync(path.join(s.home, 'data', fs.readdirSync(path.join(s.home, 'data'))[0], 'Data', 'settings.json'), 'utf8')); },
        /** A request whose command deletes a file (a card). slow: a 2 s step first (slowHands). */
        ask: (slow = false) => {
          const k = `l${++n}`, file = path.join(s.home, `${k}.txt`); fs.writeFileSync(file, 'x');
          if (slow) model.queue(k, 'act_in_app', { target: 'WhatsApp', steps: [{ do: 'click_text', text: 'Open' }] });
          model.queue(slow ? `${k}>` : k, 'run_command', { command: `rm ~/${k}.txt` });
          s.send({ type: 'chat_send', text: `do it [[${k}]]`, from: 'dashboard' });
          return { there: () => fs.existsSync(file) };
        },
      });
    } finally { s.child.kill(); }
  });
}

await scenario('screen question ignored, then a request: its card at once, a late Continue opens nothing, the next tap asks', async (a) => {
  a.tap(); const q = await a.next(isScreen, 'the question', 0), from = a.mark(), t = Date.now();
  assert.equal(q.msg.notice, true);
  const file = a.ask(), c = await a.next(isCard, 'the card', from);
  console.log(`     card in ${Date.now() - t} ms`);
  assert.ok(Date.now() - t < 2500);
  assert.ok(a.s.out.findIndex(closes(q.msg.id)) < a.s.out.indexOf(c), 'the question closes first');
  a.answer(q, 'yes'); await settle(400);
  assert.ok(file.there(), 'never the card\'s yes'); a.none(isLive, 'no call', 0);
  assert.ok(!(await a.saved()).liveScreenNoticed, 'not kept as a yes');
  a.answer(c, null); await a.next(isDone, 'done', from);
  a.tap(); await a.next(isScreen, 'asked again', from);
});
await scenario('screen question: a spoken yes is a request of its own, not an answer', async (a) => {
  a.tap(); const q = await a.next(isScreen, 'the question', 0), from = a.mark();
  a.s.send({ type: 'voice', text: 'sim' });
  await a.next(closes(q.msg.id), 'closed', from); await a.next(isDone, 'answered as a request', from);
  a.none(isLive, 'no call', 0); assert.ok(!(await a.saved()).liveScreenNoticed);
});
await scenario('screen question and the paused notice: pausing closes it, one at a time, and resuming after that tap asks', async (a) => {
  a.tap(); const q = await a.next(isScreen, 'the question', 0); let from = a.mark();
  a.s.send({ type: 'mic_pause_toggle', via: 'hotkey' }); await a.next(closes(q.msg.id), 'closed by the pause', from);
  a.answer(q, 'yes'); a.tap(); const p = await a.next(isPaused, 'the paused notice', from);
  a.none(isScreen, 'only that one', from); a.none(isLive, 'no call while paused', 0);
  a.answer(p, 'yes'); from = a.mark(); await a.next((m) => m.type === 'mic_pause' && !m.on, 'resumed', from);
  await a.next(isScreen, 'asked, with no other tap', from); a.none(isLive, 'and no call until it is answered', 0);
});
await scenario('Switch to Classic: ignored under a card nothing switches; its button does', async (a) => {
  a.tap(); a.answer(await a.next(isScreen, 'the question', 0), 'yes'); await a.next(isLive, 'the call', 0);
  let q = await a.next(isClassic, 'the failure', 0); const from = a.mark(), t = Date.now();
  assert.equal(q.msg.notice, true); assert.equal((await a.saved()).liveScreenNoticed, true);
  a.ask(); const c = await a.next(isCard, 'the card', from);
  assert.ok(Date.now() - t < 2500);
  a.answer(q, 'yes'); a.answer(c, null); await a.next(isDone, 'done', from);
  assert.equal((await a.saved()).voiceMode, 'live');
  a.tap(); q = await a.next(isClassic, 'failed again', from); a.none(isScreen, 'the screen is asked once', from);
  a.answer(q, 'yes'); await settle(300);
  assert.equal((await a.saved()).voiceMode, 'classic');
});
await scenario('Approve in the big window with a question of Live\'s up: it runs at once, and the question goes', async (a) => {
  const approve = async (q, isIt) => {
    const from = a.mark(), file = a.ask(), c = await a.next(isCard, 'the card', from), t = Date.now();
    a.s.send({ type: 'answer', id: c.msg.id, text: 'yes', via: 'click', nonce: c.msg.review.nonce, from: 'dashboard' });
    while (file.there() && Date.now() - t < 5000) await settle(20);
    assert.ok(Date.now() - t < 2000, `ran in ${Date.now() - t} ms`);
    await a.next(closes(q.msg.id), 'the question closed', 0); await a.next(isDone, 'done', from); a.none(isIt, 'not asked again by itself', from);
  };
  a.tap(); let q = await a.next(isScreen, 'the question', 0); await approve(q, isScreen);
  assert.ok(!(await a.saved()).liveScreenNoticed); a.none(isLive, 'no call', 0);
  const from = a.mark(); a.tap(); a.answer(await a.next(isScreen, 'asked again', from), 'yes');
  q = await a.next(isClassic, 'the failure', from); await approve(q, isClassic);
  assert.equal((await a.saved()).voiceMode, 'live');
});
await scenario('the setup guide: nothing typed there says yes to either, nor is it offered; closing it leaves nothing stuck', async (a) => {
  a.s.send({ type: 'ob_hello', from: 'onboarding' }); await settle(300);
  let from = a.mark(); a.s.send({ type: 'voice_error', code: 'live_mic', reason: 'x' });
  const q = await a.next((m) => m.type === 'onboard' && m.msg?.kind === 'ask', 'the failure, in the guide', from);
  assert.equal(q.msg.placeholder, liveErrorText('mic'), 'the question alone: no letter offered for yes');
  for (const [i, words] of ['yes', 'y', 's', 'n'].entries()) { // "yes" is what a click sends
    const p = i ? await (from = a.mark(), a.s.send({ type: 'voice_error', code: 'live_mic', reason: 'x' }), a.next((m) => m.type === 'onboard' && m.msg?.kind === 'ask', 'the failure again', from)) : q;
    a.answer(p, words); await settle(300);
    assert.equal((await a.saved()).voiceMode, 'live', `a typed "${words}" is a no`);
  }
  from = a.mark(); a.tap(); let g = await a.next(isScreen, 'the question, in the guide', from); assert.equal(g.type, 'onboard'); assert.equal(g.msg.placeholder, LIVE_SCREEN_NOTICE);
  a.answer(g, 'yes'); await settle(300); a.none(isLive, 'no call from typed words', 0); assert.ok(!(await a.saved()).liveScreenNoticed);
  from = a.mark(); a.tap(); g = await a.next(isScreen, 'and again', from);
  from = a.mark(); a.s.send({ type: 'ob_closed' }); await a.next(closes(g.msg.id), 'closed with the guide', from);
  a.tap(); assert.equal((await a.next(isScreen, 'asked again', from)).type, 'ui');
  a.none(isLive, 'no call', 0);
});

// ---------- the real overlay ----------
const browser = await chrome();
if (browser) {
  /** desktop.html tied to that sidecar: what it sends goes there, and the sidecar's messages for it come here. */
  async function overlay(s, capsule) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }), sent = [];
    await page.exposeFunction('__shell', (m) => { sent.push(m); s.send({ ...m, from: 'overlay' }); });
    await page.addInitScript(() => { window.JARVIS_LANG = 'en'; window.__TAURI__ = { core: { invoke: async (c, a) => { if (a?.msg) window.__shell(a.msg); return null; } } }; });
    await page.goto(new URL('../../../desktop.html', import.meta.url).href);
    await page.waitForFunction(() => window.__jarvisHost && window.BaluLive?.renderReview);
    await page.evaluate(() => window.__jarvisPtr(640, 400));
    await settle(400);
    const host = (m) => page.evaluate((x) => window.__jarvisHost(x), m);
    if (capsule) await host({ kind: 'notch', on: true });
    let at = s.out.length, line = Promise.resolve();
    const pump = setInterval(() => { for (; at < s.out.length; at++) { const m = s.out[at]; if (m.type === 'ui' && m.msg.kind !== 'notch') line = line.then(() => host(m.msg)).catch(() => {}); } }, 10);
    return { page, host, answered: (q) => sent.filter((m) => m.type === 'answer' && m.id === q.msg.id).map((m) => m.text), close: async () => { clearInterval(pump); await page.close(); } };
  }
  const SEEN = 2500, QUIET = 1100; // Tab and Enter say yes once a question has been up for a while, with no typing around them (host.js yesSoon)
  const tabEnter = async (o) => { await o.page.keyboard.press('Tab'); await o.page.keyboard.press('Enter'); };
  for (const capsule of [false, true]) {
    const where = capsule ? 'capsule' : 'bubble';
    await scenario(`overlay (${where}): both questions stay up until answered; Y and S do nothing, Tab and Enter answer them`, async (a) => {
      const o = await overlay(a.s, capsule);
      a.tap(); let q = await a.next(isScreen, 'the question', 0); await settle(SEEN);
      assert.deepEqual(o.answered(q), [], 'still up');
      const letters = async () => { for (const k of ['y', 's']) { await o.page.keyboard.press(k); await settle(QUIET); } assert.deepEqual(o.answered(q), [], 'Y and S'); };
      await letters(); await tabEnter(o); await a.next(isLive, 'the call', 0);
      q = await a.next(isClassic, 'the failure', 0); await settle(SEEN);
      assert.deepEqual(o.answered(q), [], 'still up, after the call closed');
      await letters(); await tabEnter(o); await settle(QUIET);
      assert.equal((await a.saved()).voiceMode, 'classic');
      await o.close();
    });
    await scenario(`overlay (${where}): what they were typing as the question came up opens no call and sends no picture`, async (a) => {
      const o = await overlay(a.s, capsule);
      for (const words of ['sabe', 'yes please']) {
        const from = a.mark(); a.tap(); const q = await a.next(isScreen, 'the question', from);
        await o.page.keyboard.type(words, { delay: 60 }); await settle(SEEN);
        assert.deepEqual(o.answered(q), [], `"${words}": still open`);
        await o.page.keyboard.press('Escape'); await settle(400); assert.deepEqual(o.answered(q), [null]);
      }
      a.none(isLive, 'no call', 0); assert.ok(!(await a.saved()).liveScreenNoticed);
      await o.close();
    });
    await scenario(`overlay (${where}): under another reply it's a no: no key and no late answer opens a call`, async (a) => {
      const o = await overlay(a.s, capsule);
      for (const over of [{ type: 'text', text: 'Here is the answer.' }, { type: 'error', message: 'Something broke.' }]) {
        const from = a.mark(); a.tap(); const q = await a.next(isScreen, 'the question', from); await settle(SEEN);
        await o.host({ kind: 'agent', e: over }); await settle(QUIET);
        for (const k of ['s', 'y']) { await o.page.keyboard.press(k); await settle(QUIET); }
        await tabEnter(o); await settle(QUIET);
        a.answer(q, 'yes'); await settle(300);
        assert.deepEqual(o.answered(q), [null], over.type);
        await o.host({ kind: 'agent', e: { type: 'done' } }); await settle(300);
      }
      a.none(isLive, 'no call', 0); assert.ok(!(await a.saved()).liveScreenNoticed, 'not kept as a yes');
      await o.close();
    });
    await scenario(`overlay (${where}): a tap while a request runs stops it, and the question stays up`, async (a) => {
      const o = await overlay(a.s, capsule);
      a.ask(true); await settle(1000);
      a.tap(); const q = await a.next(isScreen, 'the question', 0); await settle(3000);
      assert.deepEqual(o.answered(q), [], 'the stopped request does not close it');
      await o.close();
    }, { env: { JARVIS_HANDS: slowHands } });
    await scenario(`overlay (${where}): closed with Esc or hidden, no call and nothing switched; a new tap asks`, async (a) => {
      const o = await overlay(a.s, capsule);
      for (const go of [() => o.page.keyboard.press('Escape'), () => o.page.evaluate((c) => (c ? Jarvis.notch.close() : window.__jarvisHost({ kind: 'summon' })), capsule)]) {
        const from = a.mark(); a.tap(); const q = await a.next(isScreen, 'the question', from); await settle(SEEN);
        await go(); await settle(600); await tabEnter(o); await settle(QUIET);
        assert.deepEqual(o.answered(q), [null]);
      }
      a.none(isLive, 'no call', 0);
      const from = a.mark(); a.s.send({ type: 'voice_error', code: 'live_mic', reason: 'x' });
      const q = await a.next(isAsk, 'the failure', from); await settle(SEEN);
      await o.page.evaluate((c) => (c ? Jarvis.notch.close() : window.__jarvisHost({ kind: 'summon' })), capsule); await settle(600);
      await tabEnter(o); await settle(QUIET);
      assert.deepEqual(o.answered(q), [null]); assert.equal((await a.saved()).voiceMode, 'live');
      await o.close();
    });
  }
  await browser.close();
}
killAll(); model.close();
assert.deepEqual(failed, [], 'every scenario');
console.log('live-notice tests: passed');
