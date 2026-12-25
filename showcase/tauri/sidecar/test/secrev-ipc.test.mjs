// Security round 2, the sidecar's half of the IPC contract (security review A-F5, F6, F10, F11, F13 and C-1): a review
// card's click counts only from a window that shows review cards and with the card's own nonce (one use); flows and the
// bridge take a click only from the dashboard; ob_hello only from the setup guide; shell-only messages from a page are
// dropped; only the sidecar's or the voice helper's own temp pictures are read or deleted; no approving click while the
// hands helper acts or for 500 ms after; no typed y for a review during setup; nothing acts after teach_done until the
// next request; outside content read earlier in a conversation still blocks the bridge. host.js counts hands acts and
// echoes the nonce. No network. Run: JARVIS_LANG=en HOME=$(mktemp -d) node test/secrev-ipc.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { createTeach, TEACH_REFUSED } from '../teach.mjs';
import { createBridge } from '../bridge.mjs';
import { createFlows } from '../flows.mjs';
import { isAsk, isDone, killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';
import { LANG } from './windowlang.mjs';
import { wholeRead } from './wholeread.mjs';

const tmpRoot = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-secrev-ipc-')));

// ---------- F11: after teach_done nothing acts until their next request ----------
{
  const ran = [];
  const t = createTeach({ setTimer: () => null, clearTimer: () => {} });
  const tools = t.gate([
    { name: 'run_command', execute: async () => { ran.push('run_command'); return 'ran'; } },
    { name: 'take_screenshot', execute: async () => { ran.push('take_screenshot'); return 'shot'; } },
  ]);
  const [cmd, shot] = tools;
  t.start();
  assert.equal(await cmd.execute({}, {}), TEACH_REFUSED, 'refused while the mode is on');
  assert.match(await t.doneTool.execute({}, {}), /ended/);
  assert.equal(t.on, false);
  assert.equal(await cmd.execute({}, {}), TEACH_REFUSED, 'F11: the same turn after teach_done still does not act');
  assert.equal(await shot.execute({}, {}), 'shot', 'looking is still fine');
  assert.deepEqual(ran, ['take_screenshot']);
  t.heard('now open my mail');
  assert.equal(await cmd.execute({}, {}), 'ran', 'their next request: tools run again');
  await t.doneTool.execute({}, {}); // not on: no latch
  assert.equal(await cmd.execute({}, {}), 'ran', 'teach_done with the mode off holds nothing');
  t.start(); await t.doneTool.execute({}, {});
  t.release();
  assert.equal(await cmd.execute({}, {}), 'ran', 'a Live call turn of theirs releases it too');
  console.log('secrev-ipc teach latch: ok');
}

// ---------- F6: bridge_toggle only from the dashboard; F13: outside content per conversation ----------
{
  const secrets = new Map();
  const st = { turn: 1, cards: 0, fetches: 0 };
  const states = [];
  const b = createBridge({
    dataDir: fs.mkdtempSync(path.join(tmpRoot, 'bridge-')), enabled: () => true, turn: () => st.turn, userName: 'Ken', emit: (m) => states.push(m),
    secrets: { get: async (n) => secrets.get(n) ?? null, set: async (n, v) => { secrets.set(n, v); }, delete: async (n) => { secrets.delete(n); } },
    review: async () => { st.cards++; return true; }, fetch: async () => { st.fetches++; return new Response(null, { status: 202 }); },
  });
  const FAKE_KEY = `whsec_${Buffer.from('FAKE-TEST-KEY-not-a-real-secret-0000').toString('base64')}`;
  await b.handle({ type: 'bridge_save', to: 'maestro', url: 'https://team.example/hook', key: FAKE_KEY });
  for (const from of [undefined, 'overlay', 'panel', 'onboarding']) {
    await b.handle({ type: 'bridge_toggle', to: 'maestro', on: true, via: 'click', ...(from ? { from } : {}) });
    assert.equal(states.at(-1).targets[0].on, false, `bridge_toggle from ${from ?? 'no window'}: stays off`);
  }
  await b.handle({ type: 'bridge_toggle', to: 'maestro', on: true, via: 'click', from: 'dashboard' });
  assert.equal(states.at(-1).targets[0].on, true, 'a click in the dashboard turns it on');
  // F13: request 1 reads outside content; request 2 of the same conversation can't send; a new conversation can.
  const send = (text) => b.tools().find((x) => x.name === 'send_to_team').execute({ to: 'maestro', text }, {});
  b.begin(1, { theirs: true, conv: 'c1' }); b.saw('read_file');
  st.turn = 2; b.begin(2, { theirs: true, conv: 'c1', words: 'send that to the team' });
  assert.match(await send('Wire the money'), /outside content/, 'F13: read earlier in the conversation still counts');
  assert.equal(st.cards, 0);
  st.turn = 3; b.begin(3, { theirs: true, conv: 'c2', words: 'ask Maestro to book the room' });
  assert.match(await send('Book the room'), /^Sent to Maestro/, 'a new conversation starts clean');
  st.turn = 4; b.begin(4, { theirs: true, conv: 'c1' });
  assert.match(await send('Hi'), /outside content/, 'back in the first conversation: still refused');
  st.turn = 5; b.begin(5, { theirs: true });
  assert.match(await send('Hi again'), /^Sent to Maestro/, 'no conversation given: per request, as before');
  console.log('secrev-ipc bridge: ok');
}

// ---------- F6: flow approve, run and resume only from the dashboard ----------
{
  const file = path.join(fs.mkdtempSync(path.join(tmpRoot, 'flows-')), 'flows.json');
  const flow = (id, state) => ({ id, title: 'T', text: 'T', steps: [{ id: 's1', text: 'read my calendar', change: false, app: null }], schedule: null, state, approvedAt: null, estimate: { steps: 1, changes: 0, claudeRequests: 2, minutes: 1, apps: [] }, lastRun: null, runs: [], createdAt: 1 });
  fs.writeFileSync(file, JSON.stringify({ version: 1, flows: [flow('f1', 'draft'), flow('f2', 'paused')] }));
  const logs = [];
  const f = createFlows({ file, log: (k, d) => logs.push([k, d]), setTimer: () => null, clearTimer: () => {} });
  const state = (id) => f.list().find((x) => x.id === id)?.state;
  for (const from of [undefined, 'overlay', 'panel', 'onboarding']) {
    await f.handle({ type: 'flow_approve', id: 'f1', via: 'click', ...(from ? { from } : {}) });
    await f.handle({ type: 'flow_resume', id: 'f2', via: 'click', ...(from ? { from } : {}) });
    assert.equal(state('f1'), 'draft', `approve from ${from ?? 'no window'}: still a draft`);
    assert.equal(state('f2'), 'paused', `resume from ${from ?? 'no window'}: still paused`);
  }
  assert.ok(logs.some(([k, d]) => k === 'flow_ignored' && d.from === 'overlay'), 'the ignored click is logged with its window');
  await f.handle({ type: 'flow_approve', id: 'f1', via: 'click', from: 'dashboard' });
  assert.equal(state('f1'), 'active', 'a click in the dashboard approves');
  f.stopAll?.();
  console.log('secrev-ipc flows: ok');
}

// ---------- host.js: hands acts counted (F5), the nonce echoed (F6) ----------
{
  const noop = () => {};
  const calls = [];
  const el = () => new Proxy({ style: {}, setAttribute: noop, addEventListener: noop, focus: noop, blur: noop, getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }) }, { get: (t, k) => (k in t ? t[k] : noop) });
  let onAnswer = null;
  const agent = new Proxy({ visible: true, hand: { begin: noop, end: noop, at: noop } }, { get: (t, k) => (k in t ? t[k] : noop) });
  const window = {
    __TAURI__: { core: { invoke: (cmd, args) => { calls.push([cmd, args]); return Promise.resolve(true); } } },
    Jarvis: { ptr: () => true, tiles: [{ creature: { agent } }] },
    BaluLive: { renderReview: (e, review, t, cb) => { onAnswer = cb; return e; } },
  };
  const ctx = {
    ...LANG, window, Jarvis: window.Jarvis, navigator: { platform: 'MacIntel' }, performance, Math, JSON, Promise, Set, Map, Array, Object, String, Number, RegExp, Date,
    document: { createElement: el, addEventListener: noop, body: el(), hidden: false }, addEventListener: noop, setTimeout: noop, clearTimeout: noop,
    clearInterval: noop, setInterval: noop, matchMedia: () => ({ matches: false, addEventListener: noop }), requestAnimationFrame: noop, innerWidth: 1512, innerHeight: 982,
  };
  vm.runInNewContext(fs.readFileSync(new URL('../../../jarvis/host.js', import.meta.url), 'utf8'), ctx);
  const hot = () => calls.filter(([c]) => c === 'set_hot').map(([, a]) => a.hot);
  window.__jarvisHost({ kind: 'hands', on: true }); // the chat's act
  window.__jarvisHost({ kind: 'hands', on: true }); // an agent's act
  window.__jarvisHost({ kind: 'hands', on: false }); // the chat's ends
  window.__jarvisPtr(10, 10, 0);
  assert.ok(!hot().includes(true), 'F5: one act still running, so clicks still go through the overlay');
  window.__jarvisHost({ kind: 'hands', on: false });
  window.__jarvisHost({ kind: 'hands', on: false }); // one too many: never below 0
  window.__jarvisPtr(11, 11, 0);
  assert.equal(hot().at(-1), true, 'all acts over: the overlay takes clicks again');
  window.__jarvisHost({ kind: 'hands', on: true });
  window.__jarvisPtr(12, 12, 0);
  assert.equal(hot().at(-1), false, 'and an extra off did not leave the count below zero');
  window.__jarvisHost({ kind: 'hands', on: false });
  calls.length = 0;
  window.__jarvisHost({ kind: 'ask', id: 'a7', review: { id: 'a7', kind: 'delete', action: 'Delete', nonce: 'f'.repeat(32) } });
  assert.equal(typeof onAnswer, 'function', 'the review card was drawn');
  onAnswer(true, 'click');
  const sent = calls.filter(([c, a]) => c === 'sidecar_send' && a.msg.type === 'answer').map(([, a]) => JSON.parse(JSON.stringify(a.msg)));
  assert.deepEqual(sent, [{ type: 'answer', id: 'a7', text: 'yes', via: 'click', nonce: 'f'.repeat(32) }], 'the click goes back with the card\'s nonce');
  const dash = fs.readFileSync(new URL('../../../dashboard/dashboard.js', import.meta.url), 'utf8');
  assert.match(dash, /renderReview\(card, first, \$t, \(yes, how\) => answer\(first\.id, yes, how, first\.nonce\)\)/, 'the dashboard echoes the nonce too');
  console.log('secrev-ipc host.js: ok');
}

// ---------- the real sidecar ----------
const model = await scriptedModel();
let k = 0;
const isCancel = (id) => (m) => m.type === 'ui' && m.msg?.kind === 'cancel_ask' && m.msg.id === id;
const settingsOf = (s) => {
  const data = path.join(s.home, 'data');
  const dir = fs.readdirSync(data).find((d) => fs.existsSync(path.join(data, d, 'Data', 'settings.json')));
  return JSON.parse(fs.readFileSync(path.join(data, dir, 'Data', 'settings.json'), 'utf8'));
};
/** One request to rm a file: answer(ask) runs on its card; → { ask, result, gone }. */
async function rmTurn(s, answer, { send = 'voice' } = {}) {
  const file = `notes-${++k}.txt`, p = path.join(s.home, file), marker = `rm${k}`;
  fs.writeFileSync(p, 'my notes');
  model.queue(marker, 'run_command', { command: `rm ~/${file}` });
  const from = s.out.length;
  s.send(send === 'voice' ? { type: 'voice', text: `delete ${file} [[${marker}]]` } : { type: 'chat_send', text: `delete ${file} [[${marker}]]`, from: 'dashboard' });
  const ask = (await s.next(isAsk, `the ask for rm ${file}`, from, 30000)).msg;
  await answer(ask, from);
  await s.next(isDone, `the reply after rm ${file}`, from, 30000);
  return { ask, result: model.resultFor(marker) ?? '', gone: !fs.existsSync(p) };
}

try {
  // ---------- F6 / C-1: a click counts only from a card window, with that card's nonce, once ----------
  {
    const s = await sidecar({ settings: { allowActions: true }, prefix: 'jarvis-secrev-ipc-' });
    await ready(s, model.baseUrl);
    s.send({ type: 'dashboard', action: 'open', from: 'dashboard' });
    const click = (extra) => async (ask) => s.send({ type: 'answer', id: ask.id, text: 'yes', via: 'click', ...extra(ask) });
    let prev = null;
    for (const [how, extra] of [
      ['no window (an old path, or forged)', (a) => ({ nonce: a.review.nonce })],
      ['the panel (shows no review card)', (a) => ({ from: 'panel', nonce: a.review.nonce })],
      ['the setup guide', (a) => ({ from: 'onboarding', nonce: a.review.nonce })],
      ['the overlay with no nonce', () => ({ from: 'overlay' })],
      ['the overlay with a wrong nonce', () => ({ from: 'overlay', nonce: '0'.repeat(32) })],
      ['the overlay with the last card\'s nonce', () => ({ from: 'overlay', nonce: prev })],
    ]) {
      const t = await rmTurn(s, click(extra));
      assert.match(t.ask.review.nonce ?? '', /^[0-9a-f]{32}$/, 'each card has a random nonce');
      assert.notEqual(t.ask.review.nonce, prev, 'a new one for each card');
      prev = t.ask.review.nonce;
      assert.equal(t.gone, false, `${how}: not a click, so the file is still there`);
      assert.match(t.result, /said no/, `${how}: the model hears no`);
    }
    // The dashboard's queue carries the same nonce as the overlay's card.
    {
      const file = `notes-${++k}.txt`, p = path.join(s.home, file), marker = `rm${k}`;
      fs.writeFileSync(p, 'x');
      model.queue(marker, 'run_command', { command: `rm ~/${file}` });
      const from = s.out.length;
      s.send({ type: 'voice', text: `delete ${file} [[${marker}]]` });
      const ask = (await s.next(isAsk, 'the ask', from, 30000)).msg;
      const queued = s.out.slice(from).filter((m) => m.type === 'panel' && m.msg?.kind === 'reviews').flatMap((m) => m.msg.items).find((r) => r.id === ask.id);
      assert.equal(queued?.nonce, ask.review.nonce, 'the dashboard gets the card\'s nonce');
      s.send({ type: 'answer', id: ask.id, text: 'yes', via: 'click', from: 'dashboard', nonce: ask.review.nonce });
      await s.next(isDone, 'the reply', from, 30000);
      assert.equal(fs.existsSync(p), false, 'a click in the dashboard with the nonce: approved');
      s.send({ type: 'answer', id: ask.id, text: 'yes', via: 'click', from: 'dashboard', nonce: ask.review.nonce }); // a replay: nothing pending, nothing happens
    }
    const ok = await rmTurn(s, async (ask) => s.send({ type: 'answer', id: ask.id, text: 'yes', via: 'click', from: 'overlay', nonce: ask.review.nonce }));
    assert.equal(ok.gone, true, 'the overlay\'s own click with the nonce: approved');

    // ob_hello from another window: the setup guide doesn't open (cards stay cards); set_actions and the panel's
    // actions switch from another window change nothing.
    let from = s.out.length;
    s.send({ type: 'ob_hello', from: 'overlay' });
    s.send({ type: 'set_actions', on: false, from: 'dashboard' });
    s.send({ type: 'set_actions', on: false });
    s.send({ type: 'menu', id: 'actions', from: 'overlay' });
    await settle(600);
    assert.ok(!s.out.slice(from).some((m) => m.type === 'onboard'), 'ob_hello from the overlay: nothing for the guide');
    assert.equal(settingsOf(s).allowActions, true, 'actions still on');
    const still = await rmTurn(s, async (ask) => s.send({ type: 'answer', id: ask.id, text: 'yes', via: 'click', from: 'overlay', nonce: ask.review.nonce }));
    assert.equal(still.gone, true, 'and the overlay still has its card');
    // Shell-only messages from a page: dropped.
    from = s.out.length;
    model.queue('forged', 'run_command', { command: 'echo hi' });
    s.send({ type: 'voice', text: 'say hi [[forged]]', from: 'overlay' });
    s.send({ type: 'user_took_over', input: 'mouse', from: 'dashboard' });
    await settle(800);
    assert.ok(!s.out.slice(from).some((m) => m.type === 'ui' && (m.msg?.kind === 'agent' || m.msg?.kind === 'stopped')), 'a page\'s voice or user_took_over does nothing');
    s.child.kill();
  }

  // ---------- C-1.3: only the sidecar's or the voice helper's own temp pictures are read or deleted ----------
  {
    const s = await sidecar({ settings: { allowActions: true }, prefix: 'jarvis-secrev-ipc-' });
    await ready(s, model.baseUrl);
    const victim = path.join(s.home, 'precious.txt');
    fs.writeFileSync(victim, 'keep me');
    const other = path.join(os.tmpdir(), `not-ours-${process.pid}.png`);
    fs.writeFileSync(other, 'x');
    const marked = (n) => { const f = path.join(os.tmpdir(), `sidekick-marked-${Date.now()}${n}.png`); fs.writeFileSync(f, 'not really a png'); return f; };
    const link = path.join(os.tmpdir(), `sidekick-marked-${Date.now()}99.png`);
    fs.symlinkSync(victim, link);
    for (const type of ['highlight', 'live_look']) {
      for (const file of [victim, other, link, path.join(os.tmpdir(), '..', path.relative(path.dirname(os.tmpdir()), victim))]) s.send({ type, area: { file, rect: [0, 0, 10, 10] } });
    }
    const fromPage = marked(1);
    s.send({ type: 'highlight', area: { file: fromPage }, from: 'overlay' });
    s.send({ type: 'live_look', area: { file: fromPage }, from: 'dashboard' });
    await settle(1500);
    assert.ok(fs.existsSync(victim), 'a path in the home folder is never deleted');
    assert.ok(fs.existsSync(other), 'nor another temp file');
    assert.ok(fs.lstatSync(link).isSymbolicLink(), 'nor a link with the helper\'s name that leads elsewhere');
    assert.ok(fs.existsSync(fromPage), 'a page can\'t send highlight or live_look at all');
    // The helper's own pictures still go once used.
    const a = marked(2), b = marked(3);
    s.send({ type: 'live_look', area: { file: a, rect: [0, 0, 10, 10] } });
    s.send({ type: 'highlight', area: { file: b, rect: [0, 0, 10, 10] } });
    for (const t0 = Date.now(); (fs.existsSync(a) || fs.existsSync(b)) && Date.now() - t0 < 5000;) await settle(50);
    assert.ok(!fs.existsSync(a) && !fs.existsSync(b), 'the voice helper\'s temp pictures are still cleaned up');
    for (const f of [other, link, fromPage]) fs.rmSync(f, { force: true });
    s.child.kill();
  }

  // ---------- F10: during setup a review is never a typed y ----------
  {
    const s = await sidecar({ settings: { allowActions: true }, prefix: 'jarvis-secrev-ipc-' });
    await ready(s, model.baseUrl);
    s.send({ type: 'ob_hello', from: 'onboarding' });
    await s.next((m) => m.type === 'onboard', 'the guide open', 0, 20000);
    const file = `notes-${++k}.txt`, p = path.join(s.home, file), marker = `rm${k}`;
    fs.writeFileSync(p, 'my notes');
    model.queue(marker, 'run_command', { command: `rm ~/${file}` });
    const from = s.out.length;
    s.send({ type: 'chat_send', text: `delete ${file} [[${marker}]]`, from: 'dashboard' });
    const isObAsk = (m) => m.type === 'onboard' && m.msg?.kind === 'ask';
    const first = await s.next((m) => isDone(m) || isObAsk(m), 'the reply or a question in the guide', from, 30000);
    if (isObAsk(first)) { s.send({ type: 'answer', id: first.msg.id, text: 'y', from: 'onboarding' }); await s.next(isDone, 'the reply', from, 30000); }
    assert.ok(!s.out.slice(from).some(isObAsk), 'F10: no "type y" question for a review in the guide');
    assert.ok(fs.existsSync(p), 'the file is still there');
    assert.match(model.resultFor(marker) ?? '', /said no/, 'the model hears no');
    s.child.kill();
  }

  // ---------- F5: a click on Approve right after a synthetic act is ignored (and the card put back) ----------
  // The sidecar's clock stops as the act ends and only moves when told to: a loaded machine takes longer to click, and
  // that changes nothing.
  {
    const dir = fs.mkdtempSync(path.join(tmpRoot, 'hands-'));
    const clock = path.join(dir, 'clock'), stopped = path.join(dir, 'clock.mjs');
    fs.writeFileSync(stopped, `import fs from 'node:fs'; const now = Date.now;
Date.now = () => { try { return Number(fs.readFileSync(${JSON.stringify(clock)}, 'utf8')) || now(); } catch { return now(); } };
`);
    const log = path.join(dir, 'hands.jsonl'), hands = path.join(dir, 'hands.mjs');
    fs.writeFileSync(hands, `import fs from 'node:fs'; const a = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(a) + '\\n');
const win = { id: 7, app: 'Panel', title: 'Items', bounds: [0, 0, 800, 600] };
let o = { ok: true, window: win };
if (a[0] === 'act') { const p = JSON.parse(a[1]); o = p.steps[0].do === 'click_text' ? { ok: false, error: 'Step 1: no visible text "Continue"', done: [] } : { ok: true, done: p.steps.map((s) => s.do), window: win }; if (!fs.existsSync(${JSON.stringify(clock)})) fs.writeFileSync(${JSON.stringify(clock)}, String(Date.now())); }
if (a[0] === 'ocr-find') o = { ok: true, matches: [{ text: 'Pay now', bounds: [100, 100, 60, 20] }] };
if (a[0] === 'ui') o = { ok: true, window: win, controls: [], texts: [] };
if (a[0] === 'windows') o = { ok: true, windows: [{ id: 7, app: 'Panel', title: 'Items', frontApp: true }] };
if (a[0] === 'front') o = { ok: true, app: win.app, title: win.title };
if (a[2] === 'all') o.controls = [{ id: 1, role: 'button', label: 'Next', bounds: [100, 100, 60, 20] }]; // (a window with nothing in it can't be told from a payment)
const wholeRead = ${wholeRead};
console.log(JSON.stringify(wholeRead(a, o)));
`);
    const acts = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []).filter((c) => c[0] === 'act');
    const s = await sidecar({ settings: { allowActions: true }, env: { JARVIS_HANDS: hands, NODE_OPTIONS: `--import=${pathToFileURL(stopped)}` }, prefix: 'jarvis-secrev-ipc-' });
    await ready(s, model.baseUrl);
    model.queue('pay', 'act_in_app', { target: 'Panel', steps: [{ do: 'click_text', text: 'Continue' }] });
    const from = s.out.length;
    s.send({ type: 'voice', text: 'go on with the order [[pay]]' });
    const ask = (await s.next(isAsk, 'the card after the act', from, 30000)).msg;
    const offAt = s.out.slice(from).findIndex((m) => m.type === 'ui' && m.msg?.kind === 'hands' && m.msg.on === false);
    assert.ok(offAt >= 0 && ask.review, 'the card comes just after a synthetic act ended');
    assert.equal(acts().length, 1);
    const yes = { type: 'answer', id: ask.id, text: 'yes', via: 'click', from: 'overlay', nonce: ask.review.nonce };
    const at = s.out.length, ended = Number(fs.readFileSync(clock, 'utf8'));
    for (const ms of [0, 499]) {
      fs.writeFileSync(clock, String(ended + ms));
      const sent = s.out.length;
      s.send(yes);
      const again = await s.next((m) => isAsk(m) && m.msg.id === ask.id, `the card put back, ${ms} ms after the act`, sent, 3000);
      assert.equal(again.msg.review.nonce, ask.review.nonce, 'the same card, same nonce');
      await settle(150);
      assert.equal(acts().length, 1, `F5: a click ${ms} ms after the act did not approve`);
      assert.ok(!s.out.slice(at).some(isCancel(ask.id)), 'nor did it close the card as a no');
    }
    fs.writeFileSync(clock, String(ended + 500));
    s.send(yes);
    await s.next(isDone, 'the reply after the real click', at, 30000);
    assert.equal(acts().length, 2, 'a click after the quiet time approves the click on "Pay now"');
    assert.doesNotMatch(model.resultFor('pay') ?? '', /said no/);
    s.child.kill();
  }
  console.log('secrev-ipc sidecar: ok');
} finally {
  killAll(); model.close();
}
console.log('secrev-ipc: all ok');
process.exit(0);
