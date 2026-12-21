// A Live call's words in the big window's conversation and the History, as Classic's are: each finished turn (his
// words, then hers) is handed over once, in order, when the exchange ends (not only at hang-up, not per partial caption), and
// sidekick.mjs appends them as chat_add entries (user via voice, then assistant) to the History. A tool's turn keeps
// his words before it; nothing more goes to Gemini. The real call and brain on a fake Live transport, the real History
// store. Run: npm test (or JARVIS_LANG=en node test/live-conversa.test.mjs)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createLiveBrain } from '../livebrain.mjs';
import { createLiveCall } from '../livecall.mjs';
import { createHistory } from '../history.mjs';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-liveconversa-'));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));

const fakeConnect = (calls) => async (params) => {
  const sent = [];
  const s = { params, sent, sendRealtimeInput: (m) => sent.push({ realtime: m }), sendClientContent: (m) => sent.push({ content: m }), sendToolResponse: (m) => sent.push({ tool: m }), close() {}, server: (m) => params.callbacks.onmessage(m) };
  calls.push(s);
  return s;
};
const until = async (fn, ms = 2000) => {
  const t0 = Date.now();
  while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 5)); }
};
// What sidekick.mjs's liveSaid does with a turn, on a real History: chatAppend's entry, and its chat_add.
const setup = (tools = []) => {
  const calls = [], adds = [], history = createHistory({ dir: fs.mkdtempSync(path.join(TMP, 'h-')) });
  const conv = history.start({ sessionId: 's1' });
  const chatAppend = (entry) => { const e = history.append(conv, entry); adds.push({ kind: 'chat_add', id: conv, item: e }); };
  const call = createLiveCall({
    makeBrain: async (emit) => createLiveBrain({ emit, connect: fakeConnect(calls), key: 'k', tools, system: () => 'You are Balu.' }),
    ui() {}, send() {}, ask: async () => null, toClassic() {},
    onSaid: (who, text) => chatAppend(who === 'user' ? { role: 'user', via: 'voice', text } : { role: 'assistant', text }),
  });
  return { calls, call, adds, history, conv };
};

{ // His turn and her reply land live, one entry each, in order; partial captions don't add entries.
  const { calls, call, adds, history, conv } = setup();
  await call.toggle();
  await until(() => calls.length === 1);
  const s = calls[0];
  s.server({ serverContent: { inputTranscription: { text: 'What time' } } });
  s.server({ serverContent: { inputTranscription: { text: ' is it?' } } });
  assert.equal(adds.length, 0, 'nothing while he is still talking');
  s.server({ serverContent: { outputTranscription: { text: "It's" } } });
  s.server({ serverContent: { outputTranscription: { text: ' noon.' } } });
  assert.equal(adds.length, 0, 'partial captions add nothing');
  s.server({ serverContent: { turnComplete: true } }); // the exchange ends: his words, then her reply, once each
  assert.deepEqual(adds.map((a) => [a.item.role, a.item.text]), [['user', 'What time is it?'], ['assistant', "It's noon."]]);
  assert.equal(adds[0].item.via, 'voice', 'his words came by voice');
  assert.ok(adds.every((a) => a.kind === 'chat_add' && a.id === conv));
  // A second exchange, then hang-up: no duplicates of what was already added.
  s.server({ serverContent: { inputTranscription: { text: 'Thanks.' } } });
  s.server({ serverContent: { outputTranscription: { text: 'Anytime.' } } });
  s.server({ serverContent: { turnComplete: true } });
  call.hangUp('tap');
  const roles = adds.map((a) => `${a.item.role}:${a.item.text}`);
  assert.deepEqual(roles, ['user:What time is it?', "assistant:It's noon.", 'user:Thanks.', 'assistant:Anytime.']);
  // Kept in the History in the same order.
  assert.deepEqual(history.get(conv).messages.map((m) => [m.role, m.text]), [['user', 'What time is it?'], ['assistant', "It's noon."], ['user', 'Thanks.'], ['assistant', 'Anytime.']]);
}

{ // A tool call: his words before it are kept first; her line after it ("Done, it's on the screen.") is her reply.
  const { z } = await import('zod');
  const tools = [{ name: 'list_commitments', description: 'List.', parameters: z.object({}), execute: async () => 'private result' }];
  const { calls, call, adds } = setup(tools);
  await call.toggle();
  await until(() => calls.length === 1);
  const s = calls[0];
  s.server({ serverContent: { inputTranscription: { text: 'What do I have today?' } } });
  s.server({ toolCall: { functionCalls: [{ id: 'c1', name: 'list_commitments', args: {} }] } });
  await until(() => s.sent.some((m) => m.tool));
  const toGemini = JSON.stringify(s.sent);
  s.server({ serverContent: { outputTranscription: { text: "Done, it's on the screen." } } });
  s.server({ serverContent: { turnComplete: true } });
  assert.deepEqual(adds.map((a) => [a.item.role, a.item.text]), [['user', 'What do I have today?'], ['assistant', "Done, it's on the screen."]]);
  assert.equal(JSON.stringify(s.sent), toGemini, 'appending to the conversation sends nothing to Gemini');
  // A half-said turn when he hangs up is still kept, once.
  s.server({ serverContent: { inputTranscription: { text: 'And tomorrow' } } });
  call.hangUp('esc');
  assert.deepEqual(adds.at(-1).item, { ...adds.at(-1).item, role: 'user', text: 'And tomorrow' });
  assert.equal(adds.length, 3);
}

{ // sidekick.mjs wires it: each finished Live turn goes through chatAppend (user via voice, her reply as assistant).
  const src = fs.readFileSync(new URL('../sidekick.mjs', import.meta.url), 'utf8');
  assert.match(src, /onSaid: \(who, text\) => liveSaid\(who, text\)/);
  assert.match(src, /chatAppend\(who === 'user' \? \{ role: 'user', via: 'voice', text \} : \{ role: 'assistant', text: plain\(text\) \|\| text \}\)/);
}

console.log('live conversa tests passed');
