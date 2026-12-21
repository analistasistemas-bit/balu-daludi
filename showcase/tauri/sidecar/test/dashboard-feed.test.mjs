// The big window's feed (v2.0 dashboard: Conversation, Live, History), from the sidecar's side, on the real sidekick.mjs
// driven over stdin like the shell, with a scripted model (test/scriptedmodel.mjs): the conversation's entries in order
// (chat_add: the request with how it came, the action card, the reply), kept in the History and listed, searched,
// reopened and removed through messages; the review queue (reviews) answered by a click on the dashboard (the overlay's
// card comes down and it's approved), a typed yes still a no; Stop everything empties the queue as no and pauses; the
// action log (log_add) with approved; a background agent's card in the queue with its name. No network. Run: npm test (or JARVIS_LANG=en node test/dashboard-feed.test.mjs)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { APP_FOLDER } from '../identity.mjs';
import { isAsk, killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';

const model = await scriptedModel();
const isPanel = (kind, also = () => true) => (m) => m.type === 'panel' && m.msg?.kind === kind && also(m.msg);
const isHome = (also = () => true) => (m) => m.type === 'panel' && m.msg?.type === 'home' && also(m.msg);
const isCancel = (id) => (m) => m.type === 'ui' && m.msg?.kind === 'cancel_ask' && m.msg.id === id;
const panels = (s, kind, from) => s.out.slice(from).filter(isPanel(kind)).map((m) => m.msg);
const historyDir = (s) => path.join(s.home, 'data', APP_FOLDER, 'Data', 'history');
const until = async (f, what, ms = 20000) => {
  for (const end = Date.now() + ms; Date.now() < end; await settle(50)) if (f()) return;
  throw new Error(`timed out waiting for ${what}`);
};
let k = 0;
/** Asks for rm of a new file in the home folder; → { file, marker, from }. */
function rmRequest(s) {
  const file = path.join(s.home, `notes-${++k}.txt`), marker = `rm${k}`;
  fs.writeFileSync(file, 'my notes');
  model.queue(marker, 'run_command', { command: `rm ~/${path.basename(file)}` });
  const from = s.out.length;
  s.send({ type: 'voice', text: `delete it [[${marker}]]` });
  return { file, marker, from };
}

try {
  const s = await sidecar({ settings: { allowActions: true }, prefix: 'jarvis-dashfeed-' });
  await ready(s, model.baseUrl);

  // 1. A spoken request with an action: chat_add user (voice) → action → assistant, one conversation.
  let from = s.out.length;
  model.queue('ls1', 'list_files', { dir: s.home });
  s.send({ type: 'voice', text: 'what is in my home folder [[ls1]]' });
  await s.next(isPanel('chat_add', (m) => m.item.role === 'assistant'), 'the reply\'s chat_add', from, 30000);
  let adds = panels(s, 'chat_add', from);
  assert.deepEqual(adds.map((a) => a.item.role), ['user', 'action', 'assistant'], 'user → action → assistant');
  const conv = adds[0].id;
  assert.match(conv, /^\d{8}-\d{6}-[a-z0-9]{6}$/, 'a History id');
  assert.ok(adds.every((a) => a.id === conv), 'all in one conversation');
  assert.equal(adds[0].item.via, 'voice');
  assert.match(adds[0].item.text, /what is in my home folder/);
  assert.equal(adds[1].item.action.result, 'ok');
  assert.equal(adds[1].item.action.app, 'Mac');
  assert.equal(adds[1].item.action.approved, null, 'no review, nothing approved');
  assert.equal(adds[1].item.via, null);
  assert.equal(adds[2].item.text, 'Done.');
  // Any partial reply (chat_update, the full text so far) is on the id the finished reply gets, or the action's that took it over.
  for (const u of panels(s, 'chat_update', from)) {
    assert.equal(u.id, conv);
    assert.ok([adds[1].item.id, adds[2].item.id].includes(u.itemId), 'a partial reply on the next entry\'s id');
    assert.equal(typeof u.text, 'string');
  }
  assert.equal(new Set(adds.map((a) => a.item.id)).size, 3, 'each item has its own id');
  await s.next(isPanel('now', (m) => m.text === null), 'now cleared once done', from);
  assert.ok(panels(s, 'now', from).some((n) => typeof n.text === 'string' && n.text), 'now while working');
  let logs = panels(s, 'log_add', from);
  assert.equal(logs.length, 1);
  assert.equal(logs[0].item.result, 'ok');
  assert.equal(logs[0].item.approved, null);

  // 2. Typed in the dashboard (chat_send): the same conversation, via text.
  from = s.out.length;
  s.send({ type: 'chat_send', text: '  hello from the window  ' });
  await s.next(isPanel('chat_add', (m) => m.item.role === 'assistant'), 'the reply to chat_send', from, 30000);
  adds = panels(s, 'chat_add', from);
  assert.deepEqual(adds.map((a) => [a.id, a.item.role, a.item.via]), [[conv, 'user', 'text'], [conv, 'assistant', null]]);
  assert.equal(adds[0].item.text, 'hello from the window');

  // 3. Opening the dashboard: the whole conversation, now, reviews and the log.
  from = s.out.length;
  s.send({ type: 'dashboard', action: 'open' });
  const chat = (await s.next(isPanel('chat'), 'chat on open', from)).msg;
  assert.equal(chat.id, conv);
  assert.deepEqual(chat.items.map((i) => i.role), ['user', 'action', 'assistant', 'user', 'assistant']);
  await s.next(isPanel('now', (m) => m.text === null), 'now on open', from);
  await s.next(isPanel('reviews', (m) => m.items.length === 0), 'reviews on open', from);
  const log = (await s.next(isPanel('log'), 'log on open', from)).msg;
  assert.equal(log.items.length, 1);
  const home0 = (await s.next(isHome(), 'Home on open', from)).msg;
  assert.equal(home0.type, 'home');
  assert.ok(typeof home0.name === 'string' && home0.name, "the user's name, for the greeting");
  assert.deepEqual(home0.totals, { conversations: 1, messages: 4, approved: 0 }, 'one conversation: 2 messages and 2 replies (the action is not a message)');
  assert.equal(home0.since, null, 'never reset');

  // 4. A review answered by a click on the dashboard: the overlay's card comes down, it's approved and done.
  let r = rmRequest(s);
  let ask = (await s.next(isAsk, 'the review card', r.from, 30000)).msg;
  let q = (await s.next(isPanel('reviews', (m) => m.items.length === 1), 'the queue with the card', r.from)).msg;
  assert.equal(q.items[0].id, ask.id, 'the queued review has the ask id');
  assert.equal(q.items[0].kind, 'delete');
  assert.equal(q.items[0].agent, undefined, 'the chat\'s own');
  from = s.out.length;
  assert.equal(q.items[0].nonce, ask.review.nonce, 'the queued card carries the card\'s nonce');
  s.send({ type: 'answer', id: ask.id, text: 'yes', via: 'click', from: 'dashboard', nonce: q.items[0].nonce });
  await s.next(isCancel(ask.id), 'the overlay\'s card closed', from);
  await s.next(isPanel('chat_add', (m) => m.item.role === 'assistant'), 'the reply after approving', from, 30000);
  assert.ok(!fs.existsSync(r.file), 'approved: the file is gone');
  assert.ok(panels(s, 'reviews', from).some((m) => m.items.length === 0), 'the queue emptied');
  logs = panels(s, 'log_add', from);
  assert.deepEqual(logs.map((l) => [l.item.result, l.item.approved]), [['ok', true]]);
  adds = panels(s, 'chat_add', r.from);
  assert.deepEqual(adds.map((a) => a.item.role), ['user', 'action', 'assistant']);
  assert.equal(adds[1].item.action.approved, true);

  // 5. A typed yes is still a no: the file stays, the log and the card say so.
  r = rmRequest(s);
  ask = (await s.next(isAsk, 'the second review card', r.from, 30000)).msg;
  from = s.out.length;
  s.send({ type: 'answer', id: ask.id, text: 'yes', from: 'dashboard', nonce: ask.review.nonce });
  await until(() => model.resultFor(r.marker), 'the tool result');
  assert.match(model.resultFor(r.marker), /said no/);
  assert.ok(fs.existsSync(r.file), 'a typed yes deletes nothing');
  await s.next(isPanel('chat_add', (m) => m.item.role === 'assistant'), 'the reply after the no', from, 30000);
  logs = panels(s, 'log_add', from);
  assert.deepEqual(logs.map((l) => [l.item.result, l.item.approved]), [['cancelled', false]]);
  const card = panels(s, 'chat_add', from).find((a) => a.item.role === 'action').item.action;
  assert.equal(card.result, 'error');
  assert.equal(card.approved, false);
  assert.match(card.reason, /You said no/);

  // Esc on the dashboard's card (no text, no via): a no too, and the overlay's card comes down.
  r = rmRequest(s);
  ask = (await s.next(isAsk, 'the card for Esc', r.from, 30000)).msg;
  from = s.out.length;
  s.send({ type: 'answer', id: ask.id, text: null, from: 'dashboard', nonce: ask.review.nonce });
  await s.next(isCancel(ask.id), 'the overlay\'s card closed by Esc', from);
  await until(() => model.resultFor(r.marker), 'the tool result after Esc');
  assert.ok(fs.existsSync(r.file), 'Esc deletes nothing');
  await s.next(isPanel('log_add', (m) => m.item.result === 'cancelled' && m.item.approved === false), 'Esc logged as a no', from);
  await s.next(isPanel('chat_add', (m) => m.item.role === 'assistant'), 'the reply after Esc', from, 30000);

  // 6. Stop everything with a card up: the queue empties as no, and listening pauses.
  r = rmRequest(s);
  ask = (await s.next(isAsk, 'the third review card', r.from, 30000)).msg;
  await s.next(isPanel('reviews', (m) => m.items.length === 1), 'queued', r.from);
  from = s.out.length;
  s.send({ type: 'stop_all', via: 'esc2' });
  await s.next(isCancel(ask.id), 'the card taken down', from);
  await s.next(isPanel('reviews', (m) => m.items.length === 0), 'the queue emptied by stop', from);
  await s.next((m) => m.type === 'mic_pause' && m.on === true, 'listening paused', from);
  await settle(500);
  assert.ok(fs.existsSync(r.file), 'stopped: nothing deleted');
  logs = panels(s, 'log_add', from);
  assert.ok(logs.length >= 1 && logs.every((l) => l.item.result === 'cancelled' && l.item.approved !== true), 'logged as not done');
  // A late click on the stopped card does nothing.
  s.send({ type: 'answer', id: ask.id, text: 'yes', via: 'click', from: 'dashboard', nonce: ask.review.nonce });
  await settle(300);
  assert.ok(fs.existsSync(r.file));

  // 7. The History: stored on disk, listed and searched, reopened after a new conversation, removed.
  const files = fs.readdirSync(historyDir(s)).filter((n) => n.startsWith(conv));
  assert.equal(files.length, 1, 'the conversation is a file in Data/history');
  from = s.out.length;
  s.send({ type: 'history_list' });
  let h = (await s.next(isPanel('history'), 'the History list', from)).msg;
  assert.ok(h.items.some((c) => c.id === conv && c.count > 0), 'listed');
  assert.equal(h.retention, 90, 'kept 90 days by default');
  from = s.out.length;
  s.send({ type: 'history_list', query: 'HELLO FROM THE' });
  h = (await s.next(isPanel('history'), 'a search', from)).msg;
  assert.deepEqual(h.items.map((c) => c.id), [conv], 'found by its words');
  from = s.out.length;
  s.send({ type: 'history_list', query: 'nothing like this anywhere' });
  h = (await s.next(isPanel('history'), 'an empty search', from)).msg;
  assert.deepEqual(h.items, []);

  // A new conversation (typed: listening is paused now), then the old one continued.
  from = s.out.length;
  s.send({ type: 'menu', id: 'new' });
  await s.next(isPanel('chat', (m) => m.id === null), 'an empty conversation', from);
  from = s.out.length;
  s.send({ type: 'chat_send', text: 'second chat here' });
  const second = (await s.next(isPanel('chat_add', (m) => m.item.role === 'user'), 'the second conversation', from, 30000)).msg.id;
  assert.notEqual(second, conv);
  await s.next(isPanel('chat_add', (m) => m.item.role === 'assistant'), 'its reply', from, 30000);
  from = s.out.length;
  s.send({ type: 'history_open', id: conv });
  const opened = (await s.next(isPanel('history_open'), 'history_open', from)).msg;
  assert.equal(opened.id, conv);
  assert.ok(opened.items.length >= 5);
  await s.next(isPanel('chat', (m) => m.id === conv), 'the old conversation on show', from);
  from = s.out.length;
  s.send({ type: 'chat_send', text: 'back to the first one' });
  adds = [(await s.next(isPanel('chat_add', (m) => m.item.role === 'user'), 'a message in the reopened one', from, 30000)).msg];
  assert.equal(adds[0].id, conv, 'continued in the same History conversation');
  await s.next(isPanel('chat_add', (m) => m.item.role === 'assistant'), 'its reply', from, 30000);

  // Retention: 30 days saved; anything else ignored.
  from = s.out.length;
  s.send({ type: 'history_retention', days: 30 });
  h = (await s.next(isPanel('history'), 'retention changed', from)).msg;
  assert.equal(h.retention, 30);
  const saved = () => { try { return JSON.parse(fs.readFileSync(path.join(s.home, 'data', APP_FOLDER, 'Data', 'settings.json'), 'utf8')).historyDays; } catch { return undefined; } };
  await until(() => saved() === 30, 'historyDays saved in the settings');
  from = s.out.length;
  s.send({ type: 'history_retention', days: 7 });
  h = (await s.next(isPanel('history'), 'a bad retention', from)).msg;
  assert.equal(h.retention, 30);

  // Home: the History's numbers (same files) and the log's approved actions; the last 14 days by voice and typed.
  from = s.out.length;
  s.send({ type: 'history_list' });
  const all = (await s.next(isPanel('history'), 'the whole list', from)).msg.items;
  from = s.out.length;
  s.send({ type: 'home_get' });
  let home = (await s.next(isHome(), 'Home', from)).msg;
  assert.equal(home.totals.conversations, all.length, 'conversations = the History list');
  assert.equal(home.totals.messages, all.reduce((n, c) => n + c.count, 0), 'messages = the History counts');
  const approvedInLog = panels(s, 'log_add', 0).filter((l) => l.item.approved === true).length;
  assert.equal(approvedInLog, 1, 'one approved by a click (a typed yes, Esc and Stop are not)');
  assert.equal(home.totals.approved, approvedInLog, "approved actions = the log's approved ones");
  const d = new Date(), today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  assert.equal(home.days.length, 14, '14 days');
  assert.equal(home.days.at(-1).date, today, 'oldest first, today last');
  const users = panels(s, 'chat_add', 0).filter((a) => a.item.role === 'user');
  assert.deepEqual(home.days.at(-1), { date: today, voice: users.filter((a) => a.item.via === 'voice').length, text: users.filter((a) => a.item.via === 'text').length }, 'by voice and typed');
  assert.ok(home.days.at(-1).voice > 0 && home.days.at(-1).text > 0);
  assert.ok(home.days.slice(0, -1).every((x) => x.voice === 0 && x.text === 0), 'zeros on the other days');
  // Reset statistics: the numbers start again; the conversations stay; only what comes after counts.
  from = s.out.length;
  s.send({ type: 'stats_reset' });
  home = (await s.next(isHome(), 'Home after the reset', from)).msg;
  assert.ok(Number.isFinite(home.since), 'since when');
  assert.deepEqual(home.totals, { conversations: 0, messages: 0, approved: 0 }, 'zero');
  assert.ok(home.days.every((x) => x.voice === 0 && x.text === 0), 'the chart too');
  const statsSince = () => { try { return JSON.parse(fs.readFileSync(path.join(s.home, 'data', APP_FOLDER, 'Data', 'settings.json'), 'utf8')).statsSince; } catch { return undefined; } };
  await until(() => statsSince() === home.since, 'statsSince saved in the settings');
  from = s.out.length;
  s.send({ type: 'history_list' });
  assert.deepEqual((await s.next(isPanel('history'), 'the list after the reset', from)).msg.items.map((c) => c.id), all.map((c) => c.id), 'no conversation deleted');
  from = s.out.length;
  s.send({ type: 'chat_send', text: 'after the reset' });
  await s.next(isPanel('chat_add', (m) => m.item.role === 'assistant'), 'the reply after the reset', from, 30000);
  home = (await s.next(isHome((m) => m.totals.messages === 2), 'Home sent by itself after the change', from, 5000)).msg;
  assert.deepEqual(home.totals, { conversations: 1, messages: 2, approved: 0 }, 'what came after the reset');
  assert.deepEqual([home.days.at(-1).voice, home.days.at(-1).text], [0, 1]);

  // Removing the second one (not on show), then the one on show (a new conversation starts).
  from = s.out.length;
  s.send({ type: 'history_remove', id: second });
  h = (await s.next(isPanel('history'), 'removed', from)).msg;
  assert.ok(!h.items.some((c) => c.id === second));
  assert.ok(!fs.readdirSync(historyDir(s)).some((n) => n.startsWith(second)), 'its file is gone');
  from = s.out.length;
  s.send({ type: 'history_remove', id: conv });
  h = (await s.next(isPanel('history'), 'removed the open one', from)).msg;
  assert.deepEqual(h.items, []);
  await s.next(isPanel('chat', (m) => m.id === null), 'a fresh conversation on show', from);
  from = s.out.length;
  s.send({ type: 'history_remove', id: '../settings' });
  await s.next(isPanel('history'), 'a bad id ignored', from);
  assert.ok(fs.existsSync(path.join(s.home, 'data', APP_FOLDER, 'Data', 'settings.json')));
  s.child.kill();

  // 8. A background agent's review is in the queue too, with its name; a no clicked on the dashboard goes in the log.
  {
    const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-dashfeed-agent-')));
    const fake = path.join(tmp, 'fakeagent.mjs'), done = path.join(tmp, 'steps.log');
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
        const id = 't' + (++i);
        yield { type: 'tool_call_start', toolCallId: id, name, args };
        let isError = false, result;
        try { result = await o.o.tools.find((t) => t.name === name).execute(args, { signal: o.o.signal }); } catch (e) { isError = true; result = e.message; }
        fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify({ name, isError }) + '\\n');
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
    const a = await sidecar({ settings: { allowActions: true }, env: { JARVIS_FAKE_AGENT: fake, FAKE_LOG: done }, prefix: 'jarvis-dashfeed-' });
    await ready(a, model.baseUrl);
    const keep = path.join(a.home, 'keep.txt');
    fs.writeFileSync(keep, 'x');
    const steps = [['run_command', { command: `rm ${keep}` }], ['finish', { outcome: 'Tried.', report: 'Tried.' }]];
    model.queue('agent1', 'send_agent', { type: 'organizer', title: 'Cleanup Bot', brief: `Do exactly this.\nSTEPS: ${JSON.stringify(steps)}\nThen stop.` });
    let at = a.out.length;
    a.send({ type: 'voice', text: 'send an agent [[agent1]]' });
    const card = (await a.next((m) => isAsk(m) && m.msg.review, 'the agent\'s card', at, 30000)).msg;
    q = (await a.next(isPanel('reviews', (m) => m.items.length === 1), 'the agent\'s review queued', at)).msg;
    assert.equal(q.items[0].id, card.id);
    assert.equal(q.items[0].agent, 'Cleanup Bot', 'says which agent asks');
    at = a.out.length;
    a.send({ type: 'answer', id: card.id, text: 'no', via: 'click', from: 'dashboard', nonce: q.items[0].nonce });
    await a.next(isCancel(card.id), 'the overlay\'s card closed', at);
    await a.next(isPanel('log_add', (m) => m.item.agent === 'Cleanup Bot'), 'the agent\'s no in the log', at);
    const item = panels(a, 'log_add', at).find((l) => l.item.agent).item;
    assert.deepEqual([item.result, item.approved], ['cancelled', false]);
    await until(() => fs.existsSync(done), 'the agent heard the answer');
    assert.ok(fs.existsSync(keep), 'nothing deleted');
    a.child.kill();
  }
  console.log('dashboard feed tests: passed');
} finally {
  killAll();
  model.close();
}
