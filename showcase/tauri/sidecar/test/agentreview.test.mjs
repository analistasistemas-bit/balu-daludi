// A background agent's risky step goes on the same review card as the chat's (agents.mjs → sidekick.mjs agentReview):
// the card says which agent asks, only a mouse click on Approve says yes (a typed "yes", the row's Allow message and
// the chat's answer_agent with allow:true never do; a no still works), and with no card that can be seen it's a no
// the agent is told about. A plain yes/no (no review) works as before. First the manager with a fake fork, then the
// real sidecar, the real agent process (agentrun.mjs) and a stand-in agent that runs real tools (JARVIS_FAKE_AGENT).
// Also: Stop everything (Esc twice) leaves listening paused. No network. Run: npm test (or node test/agentreview.test.mjs)
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NO_CARD, createAgents } from '../agents.mjs';
import { checkLink, checkOpen, checkRead, checkWrite } from '../safety.mjs';
import { isAsk, killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';

const until = async (ok, what, ms = 20000) => {
  for (const t0 = Date.now(); !ok(); await settle(50)) if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what}`);
};

// ---------- the manager (fake fork): routing, refusing a typed yes, closing the card ----------
{
  const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-agentreview-')));
  const children = [], events = [], cards = [];
  const fork = () => { const c = new EventEmitter(); Object.assign(c, { sent: [], connected: true, send(m) { c.sent.push(m); }, kill(sig) { setImmediate(() => c.emit('close', null, sig)); } }); children.push(c); return c; };
  let skip = false;
  const config = {
    model: async () => ({ provider: 'anthropic', model: 'm1', route: 'api' }), creds: async () => ({}), allowActions: () => true, skipAllow: () => skip,
    open: async () => {}, reveal: async () => {},
    // The card: kept open until the test answers it; aborted when it's taken down.
    review: (o, signal) => new Promise((resolve) => { const card = { ...o, resolve, closed: false }; signal.addEventListener('abort', () => { card.closed = true; resolve(null); }); cards.push(card); }),
  };
  const mgr = createAgents({ fork, ui: (m) => events.push(m.e), config, root: path.join(home, 'Jarvis'), userName: 'Ken', runner: '/x/agentrun.mjs', safety: { checkRead, checkWrite, checkOpen, checkLink }, home, now: () => Date.now() });
  const tool = (name) => mgr.tools.find((t) => t.name === name);
  const a = await mgr.start({ type: 'organizer', title: 'Tidy Downloads', brief: 'Tidy my Downloads.' });
  const c = children[0];
  const replies = () => c.sent.filter((m) => m.t === 'reply');
  const review = { kind: 'delete', action: 'Run a command', app: 'Linux', target: '~/a.txt', targetKind: 'file', text: 'rm ~/a.txt', textKind: 'command', risk: 'Deletes files.', extra: 'dropped' };

  // A risky ask: on the card, with the agent's name; the row waits, with no Allow of its own.
  c.emit('message', { t: 'ask', id: 1, question: 'Run `rm ~/a.txt`?', review });
  await settle(20);
  assert.equal(cards.length, 1, 'a review goes to the card');
  assert.equal(cards[0].agent, 'Tidy Downloads', 'the card says which agent asks');
  assert.equal(cards[0].review.text, 'rm ~/a.txt');
  assert.equal(cards[0].review.extra, undefined, 'only the review\'s own fields');
  assert.equal(mgr.get(a.id).state, 'waiting', 'the row waits while the card is up');
  const asked = events.filter((e) => e.type === 'ask').at(-1);
  assert.equal(asked.agent.ask.review, true, 'the row knows it is a review (its Allow is hidden)');
  assert.match(mgr.liveText(), /review card[^\n]*only their click on Approve/);
  // A typed yes: refused, the card stays up, the agent gets nothing yet.
  assert.equal(mgr.answer(a.id, true), 'card', 'the row\'s Allow message (agent_answer) does not approve');
  await assert.rejects(tool('answer_agent').execute({ id: a.id, allow: true }), /only their click on its Approve says yes/, 'answer_agent allow:true does not approve');
  assert.equal(replies().length, 0, 'no answer reached the agent');
  assert.equal(cards[0].closed, false, 'the card is still up');
  assert.equal(mgr.get(a.id).state, 'waiting');
  // The card's answer (a click on Approve) is the agent's; it carries on.
  cards[0].resolve(true);
  await settle(20);
  assert.deepEqual(replies().at(-1), { t: 'reply', id: 1, value: true });
  assert.equal(mgr.get(a.id).state, 'working', 'it carries on after the card');

  // A no from its row (or the chat): the card is taken down and the agent hears no.
  c.emit('message', { t: 'ask', id: 2, question: 'Run `rm ~/b.txt`?', review });
  await settle(20);
  assert.equal(await tool('answer_agent').execute({ id: a.id, allow: false }), `Told ${a.id} no; it carries on without that.`);
  await settle(20);
  assert.equal(cards[1].closed, true, 'a no takes the card down');
  assert.deepEqual(replies().at(-1), { t: 'reply', id: 2, value: false });
  assert.equal(replies().length, 2, 'answered once');
  assert.equal(mgr.get(a.id).state, 'working');

  // No answer in time, and no card that can be seen: passed on as they are.
  c.emit('message', { t: 'ask', id: 3, question: 'Run `rm ~/c.txt`?', review });
  await settle(20);
  cards[2].resolve({ timedOut: true });
  await settle(20);
  assert.deepEqual(replies().at(-1), { t: 'reply', id: 3, value: { timedOut: true } });
  c.emit('message', { t: 'ask', id: 4, question: 'Run `rm ~/d.txt`?', review });
  await settle(20);
  cards[3].resolve({ refused: 'no card' });
  await settle(20);
  assert.deepEqual(replies().at(-1), { t: 'reply', id: 4, value: { refused: 'no card' } });

  // The agent's own call cut off (ask_cancel): the card comes down.
  c.emit('message', { t: 'ask', id: 5, question: 'Run `rm ~/e.txt`?', review });
  await settle(20);
  c.emit('message', { t: 'ask_cancel', id: 5 });
  await settle(20);
  assert.equal(cards[4].closed, true, 'cut off: the card comes down');
  assert.equal(replies().length, 4, 'and nothing more is sent');
  assert.equal(mgr.get(a.id).state, 'working');

  // A plain yes/no (no review): as before, no card, and a typed yes from the row or the chat says yes.
  c.emit('message', { t: 'ask', id: 6, question: 'Go on?' });
  await settle(20);
  assert.equal(cards.length, 5, 'no review: no card');
  assert.equal(events.filter((e) => e.type === 'ask').at(-1).agent.ask.review, undefined);
  assert.equal(mgr.answer(a.id, true), true);
  assert.deepEqual(replies().at(-1), { t: 'reply', id: 6, value: true });
  c.emit('message', { t: 'ask', id: 7, question: 'Go on again?' });
  assert.equal(await tool('answer_agent').execute({ id: a.id, allow: true }), `Allowed; ${a.id} carries on.`);
  assert.deepEqual(replies().at(-1), { t: 'reply', id: 7, value: true });

  // Skip Allow prompts (off by default): a review still goes to its card (security review F7); a plain yes/no
  // waits for them too, on its row.
  skip = true;
  c.emit('message', { t: 'ask', id: 8, question: 'Run `rm ~/f.txt`?', review });
  await settle(20);
  assert.equal(cards.length, 6, 'skip on: a review still shows its card');
  assert.notDeepEqual(replies().at(-1), { t: 'reply', id: 8, value: true }, 'and is not answered by itself');
  cards[5].resolve(false);
  await settle(20);
  assert.deepEqual(replies().at(-1), { t: 'reply', id: 8, value: false });
  c.emit('message', { t: 'ask', id: 80, question: 'Go on?' });
  await settle(20);
  assert.equal(cards.length, 6, 'no card for a plain ask');
  assert.notEqual(replies().at(-1).id, 80, 'and it is not answered by itself');
  mgr.answer(a.id, true);
  assert.deepEqual(replies().at(-1), { t: 'reply', id: 80, value: true });
  skip = false;

  // Ending with a card up takes it down.
  c.emit('message', { t: 'ask', id: 9, question: 'Run `rm ~/g.txt`?', review });
  await settle(20);
  mgr.stop(a.id);
  await until(() => cards[6].closed, 'the card closing as the agent ends', 3000);
  mgr.stopAll();

  // No card handler at all: a review ask is refused at once with the reason; it never waits for a typed yes.
  const { review: _, ...bare } = config;
  const kids = children.length;
  const ev2 = [];
  const mgr2 = createAgents({ fork, ui: (m) => ev2.push(m.e), config: bare, root: path.join(home, 'Jarvis'), userName: 'Ken', runner: '/x/agentrun.mjs', safety: { checkRead, checkWrite, checkOpen, checkLink }, home, now: () => Date.now() });
  const b = await mgr2.start({ type: 'organizer', title: 'No card', brief: 'Tidy.' });
  const c2 = children[kids];
  c2.emit('message', { t: 'ask', id: 1, question: 'Run `rm ~/h.txt`?', review });
  await settle(20);
  assert.deepEqual(c2.sent.filter((m) => m.t === 'reply'), [{ t: 'reply', id: 1, value: { refused: NO_CARD } }]);
  assert.match(NO_CARD, /couldn't see a review card/);
  assert.deepEqual(ev2.filter((e) => e.type === 'ask'), [], 'never put on the row');
  assert.notEqual(mgr2.get(b.id).state, 'waiting');
  assert.equal(mgr2.answer(b.id, true), false, 'nothing for a typed yes to approve');
  mgr2.stopAll();
}

// ---------- the real sidecar and agent process ----------
const model = await scriptedModel();
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-agentreview-fake-')));
// The stand-in agent: runs the steps written in its brief (STEPS: [[tool, args] | ['sleep', ms]]) with the real tools.
const fake = path.join(tmp, 'fakeagent.mjs');
fs.writeFileSync(fake, `import fs from 'node:fs';
export default class FakeAgent {
  constructor(o) { this.o = o; this.running = false; }
  steer() {}
  prompt(content) {
    const o = this, text = typeof content === 'string' ? content : content[0].text;
    const steps = JSON.parse(text.slice(text.indexOf('STEPS:') + 6).split('\\n')[0]);
    async function* run() {
      let i = 0;
      for (const [name, args] of steps) {
        if (name === 'sleep') { await new Promise((r) => setTimeout(r, args)); continue; }
        const id = 't' + (++i);
        yield { type: 'tool_call_start', toolCallId: id, name, args };
        let isError = false, result;
        try { result = await o.o.tools.find((t) => t.name === name).execute(args, { signal: o.o.signal }); } catch (e) { isError = true; result = e.message; }
        fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify({ name, isError, result }) + '\\n');
        yield { type: 'tool_call_end', toolCallId: id, isError, result };
        yield { type: 'turn_end', usage: { inputTokens: 10, outputTokens: 1 } };
      }
      return { message: { role: 'assistant', content: [] }, totalTurns: i, totalUsage: {} };
    }
    const g = run();
    return { [Symbol.asyncIterator]: () => g, then: (a, b) => Promise.resolve({}).then(a, b) };
  }
}
`);
const logOf = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const isAgents = (type) => (m) => m.type === 'ui' && m.msg?.kind === 'agents' && m.msg.e?.type === type;
let n = 0;
/** Sends an agent with these steps from a chat request; → its id. */
async function sendAgent(s, title, steps) {
  const marker = `go${++n}`, from = s.out.length;
  model.queue(marker, 'send_agent', { type: 'organizer', title, brief: `Do exactly this.\nSTEPS: ${JSON.stringify(steps)}\nThen stop.` });
  s.send({ type: 'voice', text: `send an agent [[${marker}]]` });
  return (await s.next(isAgents('launch'), `the launch of ${title}`, from, 30000)).msg.e.agent.id;
}
const isCancel = (id) => (m) => m.type === 'ui' && m.msg?.kind === 'cancel_ask' && m.msg.id === id;

try {
  // Seen card: typed yes, the row's Allow message and answer_agent allow:true don't approve; a click does; the row's no works.
  {
    const log = path.join(tmp, 'seen.log');
    const s = await sidecar({ settings: { allowActions: true }, env: { JARVIS_FAKE_AGENT: fake, FAKE_LOG: log }, prefix: 'jarvis-agentreview-' });
    await ready(s, model.baseUrl);
    const files = [1, 2, 3].map((i) => { const p = path.join(s.home, `old-${i}.txt`); fs.writeFileSync(p, 'x'); return p; });
    const rm = (p) => ['run_command', { command: `rm ${p}` }];
    const from = s.out.length;
    const id = await sendAgent(s, 'Cleanup Bot', [rm(files[0]), rm(files[1]), rm(files[2]), ['finish', { outcome: 'Tidied.', report: 'Tidied.' }]]);

    // 1. The card shows, with the agent's name; the row's Allow message and a typed yes don't approve.
    let ask = (await s.next((m) => isAsk(m) && m.msg.review, 'the agent\'s review card', from, 30000)).msg;
    assert.equal(ask.review.agent, 'Cleanup Bot', 'the card says which agent asks');
    assert.equal(ask.review.kind, 'delete');
    assert.equal(ask.review.text, `rm ${files[0]}`, 'the exact command');
    await s.next((m) => isAgents('ask')(m) && m.msg.e.agent.ask?.review === true, 'the row waiting on the card', from);
    let at = s.out.length;
    s.send({ type: 'agent_answer', id, allow: true });
    await settle(600);
    assert.ok(!s.out.slice(at).some(isCancel(ask.id)), 'the row\'s Allow message leaves the card up');
    assert.equal(logOf(log).length, 0, 'and the agent heard nothing');
    s.send({ type: 'answer', id: ask.id, text: 'yes', from: 'overlay', nonce: ask.review.nonce }); // typed (Enter in the field)
    await until(() => logOf(log).length >= 1, 'the first step\'s result');
    assert.equal(logOf(log)[0].isError, true);
    assert.match(logOf(log)[0].result, /said no/, 'a typed yes is a no');
    assert.ok(fs.existsSync(files[0]), 'the first file is still there');

    // 2. The chat's answer_agent with allow:true: refused, the card stays; then a click on Approve runs it.
    at = s.out.length;
    const first = ask.id;
    ask = (await s.next((m) => isAsk(m) && m.msg.review && m.msg.id !== first, 'the second card', from, 30000)).msg;
    model.queue('aa', 'answer_agent', { id, allow: true });
    s.send({ type: 'voice', text: 'allow it [[aa]]' });
    await until(() => model.resultFor('aa'), 'answer_agent\'s result');
    assert.match(model.resultFor('aa'), /review card/, 'answer_agent allow:true is refused');
    assert.ok(!s.out.slice(at).some(isCancel(ask.id)), 'the card is still up');
    assert.equal(logOf(log).length, 1);
    s.send({ type: 'answer', id: ask.id, text: 'yes', via: 'click', from: 'overlay', nonce: ask.review.nonce });
    await until(() => logOf(log).length >= 2, 'the second step\'s result');
    assert.equal(logOf(log)[1].isError, false, 'a click on Approve says yes');
    assert.ok(!fs.existsSync(files[1]), 'the second file is gone');
    await s.next((m) => isAgents('update')(m) && m.msg.e.agent.id === id && m.msg.e.agent.state === 'working', 'the row working again', at);

    // 3. Don't allow on its row: the card comes down and the agent hears no.
    at = s.out.length;
    const second = ask.id;
    ask = (await s.next((m) => isAsk(m) && m.msg.review && m.msg.id !== first && m.msg.id !== second, 'the third card', from, 30000)).msg;
    s.send({ type: 'agent_answer', id, allow: false });
    await s.next(isCancel(ask.id), 'the card taken down by the row\'s no', at);
    await until(() => logOf(log).length >= 3, 'the third step\'s result');
    assert.match(logOf(log)[2].result, /said no/);
    assert.ok(fs.existsSync(files[2]), 'the third file is still there');
    await s.next((m) => isAgents('done')(m) && m.msg.e.agent.id === id, 'the agent done', at, 30000);

    // Stop everything (Esc twice) also pauses listening, like the pause shortcut.
    at = s.out.length;
    s.send({ type: 'stop_all', via: 'esc2' });
    await s.next((m) => m.type === 'ui' && m.msg?.kind === 'stopped' && m.msg.via === 'esc2', 'stopped', at);
    await s.next((m) => m.type === 'mic_pause' && m.on === true, 'listening paused', at);
    await s.next((m) => m.type === 'ui' && m.msg?.kind === 'status' && m.msg.status?.state === 'paused', 'the status paused', at);
    s.child.kill();
  }

  // No card can be seen (the overlay never came up): a no, and the agent is told why. Nothing shows anywhere.
  {
    const log = path.join(tmp, 'nocard.log');
    const s = await sidecar({ settings: { allowActions: true }, env: { JARVIS_FAKE_AGENT: fake, FAKE_LOG: log }, prefix: 'jarvis-agentreview-' });
    await s.next((m) => m.type === 'mic_pause' && m.on === false, 'started');
    s.send({ type: 'panel_local_add', label: 'Fake box', baseUrl: model.baseUrl, images: true });
    await s.next((m) => m.type === 'menu' && /fake-model/i.test(m.items?.[0]?.label ?? ''), 'the fake model picked', 0, 30000);
    const p = path.join(s.home, 'keep.txt');
    fs.writeFileSync(p, 'x');
    const from = s.out.length;
    await sendAgent(s, 'Hidden Bot', [['run_command', { command: `rm ${p}` }], ['finish', { outcome: 'Tried.', report: 'Tried.' }]]);
    await until(() => logOf(log).length >= 1, 'the step\'s result', 30000);
    assert.equal(logOf(log)[0].isError, true);
    assert.match(logOf(log)[0].result, /couldn't see the review card/, 'the agent is told why');
    assert.ok(fs.existsSync(p), 'nothing was deleted');
    assert.ok(!s.out.slice(from).some((m) => (m.type === 'ui' || m.type === 'onboard') && m.msg?.kind === 'ask'), 'no ask shown anywhere');
    s.child.kill();
  }

  // The setup guide open (no review card there): a no too, never the guide's typed y.
  {
    const log = path.join(tmp, 'guide.log');
    const s = await sidecar({ settings: { allowActions: true }, env: { JARVIS_FAKE_AGENT: fake, FAKE_LOG: log }, prefix: 'jarvis-agentreview-' });
    await ready(s, model.baseUrl);
    const p = path.join(s.home, 'keep.txt');
    fs.writeFileSync(p, 'x');
    const from = s.out.length;
    await sendAgent(s, 'Guide Bot', [['sleep', 1500], ['run_command', { command: `rm ${p}` }], ['finish', { outcome: 'Tried.', report: 'Tried.' }]]);
    s.send({ type: 'ob_hello', from: 'onboarding' });
    await until(() => logOf(log).length >= 1, 'the step\'s result', 30000);
    assert.match(logOf(log)[0].result, /couldn't see the review card/);
    assert.ok(fs.existsSync(p));
    assert.ok(!s.out.slice(from).some((m) => (m.type === 'ui' || m.type === 'onboard') && m.msg?.kind === 'ask'), 'no ask in the guide');
    s.child.kill();
  }
  console.log('agentreview tests: passed');
} finally {
  killAll();
  model.close();
}
