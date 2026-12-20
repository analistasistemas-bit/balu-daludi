// Claude inside a Live call (liveclaude.mjs): a fake Live transport plays Gemini, a stubbed SDK query plays Claude Code.
// Run: npm test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { claudeCodeEnv } from '@kenkaiiii/gg-core';
import { closeSpare } from '../claudecode.mjs';
import { createLiveBrain } from '../livebrain.mjs';
import { createLiveCall } from '../livecall.mjs';
import { CLAUDE_GUIDANCE, DEFAULT_LIVE_CLAUDE_MODEL, createLiveClaude } from '../liveclaude.mjs';

const until = async (fn, ms = 2000) => {
  const t0 = Date.now();
  while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 5)); }
};
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

// Claude Code's side. Each question waits until answer(text) or fail(text) is called for it; interrupt() ends it.
const fakeClaude = () => {
  const runs = [];
  const query = ({ prompt, options }) => {
    let settle;
    const run = { options, asked: null, interrupted: 0, closed: 0, end: new Promise((r) => { settle = r; }), answer: (text) => settle({ text }), fail: (error) => settle({ error }) };
    runs.push(run);
    const stream = (async function* () {
      const m = await prompt[Symbol.asyncIterator]().next();
      run.asked = m.value.message.content.map((p) => p.text).join('\n');
      yield { type: 'system', subtype: 'init', session_id: 'sess-1' };
      const { text, error } = await run.end;
      if (error) { yield { type: 'result', subtype: 'success', is_error: true, result: error }; return; }
      if (text === undefined) { yield { type: 'result', subtype: 'error_during_execution', errors: [] }; return; }
      yield { type: 'stream_event', parent_tool_use_id: null, session_id: 'sess-1', event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } };
      yield { type: 'assistant', parent_tool_use_id: null, message: { id: `m${runs.length}`, model: options.model, content: [{ type: 'text', text }] } };
      yield { type: 'result', subtype: 'success', is_error: false, result: text, session_id: 'sess-1' };
    })();
    return Object.assign(stream, { interrupt: async () => { run.interrupted++; settle({}); }, close: () => { run.closed++; } });
  };
  return { runs, query };
};

const env = { HOME: '/tmp/nobody' };
const route = async () => ({ executable: '/bin/claude', env });
const setup = async (opts = {}) => {
  const claude = fakeClaude(), out = [], logs = [];
  let s;
  const connect = async (params) => {
    const sent = [];
    s = { params, sent, sendRealtimeInput: (m) => sent.push({ realtime: m }), sendToolResponse: (m) => sent.push({ tool: m }), close() { s.closed = true; }, server: (m) => params.callbacks.onmessage(m) };
    return s;
  };
  const live = createLiveClaude({ route, cwd: '/tmp', query: claude.query, startup: async () => null, log: (r) => logs.push(r), ...opts });
  const clock = { name: 'get_time', description: 'The time.', parameters: z.object({}), execute: async () => 'dez horas' };
  const makeBrain = async (emit) => createLiveBrain({ connect, key: 'k', emit: (e) => { out.push(e); emit?.(e); }, tools: [clock, ...live.tools], system: () => CLAUDE_GUIDANCE, speechLang: 'pt-BR' });
  const call = (id, name, args = {}) => s.server({ toolCall: { functionCalls: [{ id, name, args }] } });
  const replies = () => s.sent.filter((m) => m.tool).flatMap((m) => m.tool.functionResponses);
  const reply = async (id) => { await until(() => replies().some((r) => r.id === id)); return replies().find((r) => r.id === id); };
  return { claude, live, out, logs, makeBrain, call, replies, reply, get s() { return s; } };
};
const started = async (opts) => { const t = await setup(opts), brain = await t.makeBrain(); await brain.start(); return Object.assign(t, { brain }); };
const voice = { serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AAAA' } }] } } };

{ // Claude works without blocking the call: she keeps talking, quick tools still answer, and being cut in doesn't stop it.
  const t = await started();
  const decl = Object.fromEntries(t.s.params.config.tools[0].functionDeclarations.map((d) => [d.name, d.behavior]));
  assert.deepEqual(decl, { get_time: 'BLOCKING', ask_claude: 'NON_BLOCKING', cancel_claude: 'BLOCKING' });
  assert.match(t.s.params.config.systemInstruction, /greetings, small talk, quick facts and simple requests yourself/, 'small talk stays with Gemini');
  t.call('c1', 'ask_claude', { question: 'Alugo ou compro?', context: 'Fica dois anos na cidade.' });
  await until(() => t.claude.runs[0]?.asked);
  t.s.server(voice);
  t.s.server({ serverContent: { interrupted: true } });
  assert.ok(t.out.some((e) => e.type === 'audio') && t.out.some((e) => e.type === 'interrupted'), 'her voice plays and can be cut while Claude works');
  t.call('t1', 'get_time');
  assert.deepEqual((await t.reply('t1')).response, { output: 'dez horas' });
  await tick();
  assert.equal(t.claude.runs[0].interrupted, 0, 'talking over her leaves Claude working');
  assert.ok(!t.replies().some((r) => r.id === 'c1'));
  t.claude.runs[0].answer('Alugue: dois anos não pagam os custos da compra.');
  assert.deepEqual(await t.reply('c1'), { id: 'c1', name: 'ask_claude', response: { output: 'Alugue: dois anos não pagam os custos da compra.' } });
  const [{ options, asked }] = t.claude.runs;
  assert.match(asked, /Alugo ou compro\?[\s\S]*Fica dois anos na cidade\./);
  assert.equal(options.model, DEFAULT_LIVE_CLAUDE_MODEL);
  assert.equal(options.env, env, "the subscription sign-in's environment, as given");
  assert.deepEqual(options.allowedTools, [], 'Claude gets no tools');

  // A follow-up carries on the same conversation.
  t.call('c2', 'ask_claude', { question: 'E se forem dez?' });
  await until(() => t.claude.runs[1]?.asked);
  assert.equal(t.claude.runs[1].options.resume, 'sess-1');
  t.claude.runs[1].answer('Aí compre.');
  await t.reply('c2');
  assert.deepEqual(t.logs.map((l) => [l.model, l.ok, l.cancelled]), [[DEFAULT_LIVE_CLAUDE_MODEL, true, false], [DEFAULT_LIVE_CLAUDE_MODEL, true, false]]);
  t.brain.stop();
}

{ // "Deixa pra lá": the request stops, she has nothing to say about it, and the next question still knows the earlier ones.
  const t = await started();
  t.call('c0', 'cancel_claude');
  assert.match((await t.reply('c0')).response.output, /isn't working on anything/);
  t.call('c1', 'ask_claude', { question: 'Primeira?' });
  await until(() => t.claude.runs[0]?.asked);
  t.claude.runs[0].answer('Resposta um.');
  await t.reply('c1');
  t.call('c2', 'ask_claude', { question: 'Segunda?' });
  await until(() => t.claude.runs[1]?.asked);
  t.call('c3', 'cancel_claude');
  assert.equal((await t.reply('c3')).response.output, 'Stopped.');
  const r = await t.reply('c2');
  assert.equal(r.scheduling, 'SILENT');
  await until(() => t.claude.runs[1].interrupted === 1 && t.claude.runs[1].closed === 1);
  t.call('c4', 'ask_claude', { question: 'Terceira?' });
  await until(() => t.claude.runs[2]?.asked);
  assert.match(t.claude.runs[2].asked, /Primeira\?[\s\S]*Resposta um\.[\s\S]*Terceira\?/);
  assert.doesNotMatch(t.claude.runs[2].asked, /Segunda/);

  // A new question replaces the one running.
  t.call('c5', 'ask_claude', { question: 'Quarta?' });
  assert.equal((await t.reply('c4')).scheduling, 'SILENT');
  await until(() => t.claude.runs[3]?.asked);
  assert.equal(t.claude.runs[2].interrupted, 1);
  t.claude.runs[3].answer('Resposta quatro.');
  assert.equal((await t.reply('c5')).response.output, 'Resposta quatro.');

  // Gemini dropping the call itself stops it too, with no answer sent.
  t.call('c6', 'ask_claude', { question: 'Quinta?' });
  await until(() => t.claude.runs[4]?.asked);
  t.s.server({ toolCallCancellation: { ids: ['c6'] } });
  await until(() => t.claude.runs[4].interrupted === 1);
  await tick();
  assert.ok(!t.replies().some((x) => x.id === 'c6'));
  t.brain.stop();
}

{ // Hanging up stops the request, through the call the app really uses.
  const t = await setup();
  const call = createLiveCall({ makeBrain: t.makeBrain, ui: () => {}, send: () => {}, ask: async () => null, toClassic: () => {} });
  await call.toggle();
  t.call('c1', 'ask_claude', { question: 'Uma análise longa?' });
  await until(() => t.claude.runs[0]?.asked);
  assert.equal(call.hangUp('esc'), true);
  await until(() => t.claude.runs[0].interrupted === 1 && t.claude.runs[0].closed === 1);
  assert.deepEqual(t.replies(), []);
}

{ // Not signed in: she's told to say so, the app is told once, and nothing runs.
  let signedOut = 0;
  const t = await started({ route: async () => null, onSignedOut: () => { signedOut++; } });
  await t.live.warm();
  assert.equal(signedOut, 0, 'opening the call says nothing');
  for (const id of ['c1', 'c2']) {
    t.call(id, 'ask_claude', { question: 'Vale a pena?' });
    const { response } = await t.reply(id);
    assert.match(response.error, /isn't signed in[\s\S]*Tell them now[\s\S]*Don't answer the question in its place/);
  }
  assert.equal(signedOut, 1);
  assert.equal(t.claude.runs.length, 0, 'no model was asked');
  t.brain.stop();
}

{ // A failure is said, never covered by another model: Claude's own error, a wrong or paid model, or no answer in time.
  const t = await started();
  t.call('c1', 'ask_claude', { question: 'Oi?' });
  await until(() => t.claude.runs[0]?.asked);
  t.claude.runs[0].fail('You have hit your session limit');
  assert.match((await t.reply('c1')).response.error, /didn't answer \(You have hit your session limit\)/);
  assert.equal(t.claude.runs.length, 1, 'asked once, on one model');
  t.brain.stop();
  for (const [model, why] of [['gpt-6-luna', /isn't a Claude model/], ['claude-opus-5-5-fast', /bills usage credits/]]) {
    const b = await started({ model: () => model });
    b.call('c1', 'ask_claude', { question: 'Oi?' });
    assert.match((await b.reply('c1')).response.error, why);
    assert.equal(b.claude.runs.length, 0);
    b.brain.stop();
  }
  const slow = await started({ timeoutMs: 40, model: 'claude-sonnet-5-5' });
  slow.call('c1', 'ask_claude', { question: 'Oi?' });
  assert.match((await slow.reply('c1')).response.error, /took too long/);
  assert.equal(slow.claude.runs[0].options.model, 'claude-sonnet-5-5', 'the model is a setting');
  assert.equal(slow.claude.runs[0].interrupted, 1);
  slow.brain.stop();
}

{ // Claude Code's environment never carries an API key, and the app wires the call to the subscription sign-in.
  const e = claudeCodeEnv({}, { PATH: '/bin', ANTHROPIC_API_KEY: 'x', ANTHROPIC_AUTH_TOKEN: 'x' });
  assert.ok(!('ANTHROPIC_API_KEY' in e) && !('ANTHROPIC_AUTH_TOKEN' in e) && e.PATH === '/bin');
  const side = readFileSync(new URL('../sidekick.mjs', import.meta.url), 'utf8');
  assert.match(side, /createLiveClaude\(\{ route: \(\) => claudeCodeRoute\('anthropic'\), model: \(\) => config\.liveClaudeModel/);
  assert.match(side, /liveClaudeModel: DEFAULT_LIVE_CLAUDE_MODEL/);
  assert.match(side, /allowActions: false, skipAllow: false/, 'both stay off by default');
}
closeSpare();
console.log('liveclaude: ok');
