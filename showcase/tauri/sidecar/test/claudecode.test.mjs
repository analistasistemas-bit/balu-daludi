// The Claude Code route ("Sign in with Claude"), driven by a stubbed SDK query. Run: npm test
import assert from 'node:assert/strict';
import { z } from 'zod';
import { CLAUDE_CODE_UPDATING, ClaudeCodeAgent, claudeCodeInstaller, closeSpare, fingerprint, resumeId } from '../claudecode.mjs';
import { agentEvents } from '../agentstream.mjs';
import { CLAUDE_CODE_MANIFEST } from '@kenkaiiii/gg-core';
import { readFileSync } from 'node:fs';

const SESSION = 'sess-1', TOOL_ID = 'toolu_1', MSG1 = 'msg_1', MSG2 = 'msg_2';
const ev = (event) => ({ type: 'stream_event', event, parent_tool_use_id: null, session_id: SESSION });

// A fake query(): connects to our MCP server like Claude Code does, calls one tool, then answers.
function fakeQuery(script) {
  const calls = { options: null, inputs: [], interrupts: 0, closes: 0 };
  const query = ({ prompt, options }) => {
    calls.options = options;
    const inputs = prompt[Symbol.asyncIterator]();
    let rpc;
    const connect = async () => {
      const waiting = new Map();
      const transport = { onmessage: undefined, async send(msg) { waiting.get(msg.id)?.(msg); } };
      await options.mcpServers.gg.instance.connect(transport);
      let n = 0;
      return (method, params) => new Promise((resolve) => { const id = ++n; waiting.set(id, resolve); transport.onmessage({ jsonrpc: '2.0', id, method, params }); });
    };
    const ctx = {
      async nextInput() { const x = await inputs.next(); if (!x.done) calls.inputs.push(x.value); return x.value; },
      async rpc(method, params) { rpc ??= await connect(); return rpc(method, params); },
    };
    return Object.assign(script(ctx), { interrupt: async () => { calls.interrupts++; }, close: () => { calls.closes++; } });
  };
  return { query, calls };
}

async function* toolRun(ctx) {
  await ctx.nextInput();
  yield { type: 'system', subtype: 'init', session_id: SESSION };
  const listed = await ctx.rpc('tools/list', {});
  assert.deepEqual(listed.result.tools.map((t) => t.name), ['read_file'], 'our tools are listed over MCP');
  yield ev({ type: 'message_start', message: { id: MSG1, usage: { input_tokens: 10, cache_read_input_tokens: 4 } } });
  yield ev({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'Checking. ' } });
  yield { type: 'assistant', parent_tool_use_id: null, message: { id: MSG1, model: 'claude-haiku-5-5', content: [{ type: 'text', text: 'Checking. ' }, { type: 'tool_use', id: TOOL_ID, name: 'mcp__gg__read_file', input: { path: '~/a.txt' } }] } };
  yield ev({ type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { input_tokens: 10, output_tokens: 5 } });
  yield ev({ type: 'message_stop' });
  const called = await ctx.rpc('tools/call', { name: 'read_file', arguments: { path: '~/a.txt' }, _meta: { 'claudecode/toolUseId': TOOL_ID } });
  assert.deepEqual(called.result.content, [{ type: 'text', text: 'pancake' }], 'the tool result goes back to Claude Code');
  yield { type: 'user', parent_tool_use_id: null, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: TOOL_ID, content: [{ type: 'text', text: 'pancake' }] }] } };
  yield ev({ type: 'message_start', message: { id: MSG2, usage: {} } });
  yield ev({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'It says pancake.' } });
  yield { type: 'assistant', parent_tool_use_id: null, message: { id: MSG2, model: 'claude-haiku-5-5', content: [{ type: 'text', text: 'It says pancake.' }] } };
  yield ev({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { input_tokens: 20, output_tokens: 4 } });
  yield ev({ type: 'message_stop' });
  yield { type: 'result', subtype: 'success', is_error: false, result: 'It says pancake.', session_id: SESSION };
}

const ran = [];
const readFile = { name: 'read_file', description: 'Read a file', parameters: z.object({ path: z.string() }), execute: async (a) => { ran.push(a.path); return 'pancake'; } };
const { query, calls } = fakeQuery(toolRun);
let saved = null;
const agent = new ClaudeCodeAgent({
  model: 'claude-haiku-5-5', system: 'You are Jarvis.', tools: [readFile], maxTurns: 24, thinking: 'low',
  priorMessages: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: [{ type: 'text', text: 'hello!' }] }],
  transformContext: (msgs) => msgs.map((m, i) => (i === msgs.length - 1 ? { ...m, content: `<live-state>now</live-state>\n\n${m.content}` } : m)),
  executable: '/bin/claude', cwd: '/home/me', env: { A: '1' }, query, onRateLimit: () => {}, onResume: (s) => { saved = s; },
});

const types = [];
for await (const e of agentEvents(agent.prompt('what is in a.txt?'))) types.push(e.type);
assert.deepEqual(types, ['text_delta', 'turn_end', 'tool_call_start', 'tool_call_end', 'checkpoint', 'text_delta', 'turn_end', 'agent_done'], 'SDK messages map to agent events');
assert.deepEqual(ran, ['~/a.txt'], 'the bridged tool ran once');

const o = calls.options;
assert.equal(o.systemPrompt.prompt, 'You are Jarvis.');
assert.deepEqual(o.tools, [], 'none of Claude Code\'s own tools');
assert.deepEqual(o.allowedTools, ['mcp__gg__read_file']);
assert.equal(o.cwd, '/home/me'); assert.equal(o.pathToClaudeCodeExecutable, '/bin/claude'); assert.deepEqual(o.env, { A: '1' });
assert.equal(o.effort, 'low'); assert.equal(o.maxTurns, 24); assert.equal(o.resume, undefined, 'a fresh session');
assert.equal(o.permissionMode, 'dontAsk', 'anything not pre-approved (not ours) is denied');
assert.ok(o.allowedTools.every((n) => n.startsWith('mcp__gg__')), 'only our bridge tools are pre-approved');
assert.deepEqual(o.settingSources, [], 'no settings files add allow rules'); assert.equal(o.strictMcpConfig, true, 'no other MCP servers');
assert.equal(o.canUseTool, undefined, 'no canUseTool: next to bare allowedTools the SDK never calls it (CLAUDE_SDK_CAN_USE_TOOL_SHADOWED)');
const sent = calls.inputs[0].message.content.map((p) => p.text).join('\n');
assert.match(sent, /<conversation_so_far>[\s\S]*User: hi[\s\S]*Assistant: hello!/, 'a fresh session is seeded with the history');
assert.match(sent, /<live-state>now<\/live-state>\n\nwhat is in a\.txt\?$/, 'the pending turn carries the live block');

const msgs = agent.getMessages();
assert.deepEqual(msgs.map((m) => m.role), ['system', 'user', 'assistant', 'user', 'assistant', 'tool', 'assistant']);
assert.equal(msgs[3].content, 'what is in a.txt?', 'the saved user turn has no live block');
assert.deepEqual(msgs[4].content.map((p) => p.type), ['text', 'tool_call']);
assert.equal(msgs[4].content[1].name, 'read_file', 'the MCP prefix is stripped');
assert.equal(msgs[5].content[0].content, 'pancake');
assert.equal(msgs[6].content[0].text, 'It says pancake.');
assert.equal(calls.closes, 1, 'the query is closed after the run');

// The next prompt continues the same Claude Code session, also after the agent is rebuilt from saved messages.
assert.equal(saved.sessionId, SESSION);
assert.equal(resumeId(saved, [...msgs, { role: 'user', content: 'and b?' }]), SESSION);
const fromDisk = msgs.map((m) => JSON.parse(JSON.stringify(m)));
assert.equal(resumeId(saved, [...fromDisk, { role: 'user', content: 'and b?' }]), SESSION, 'survives a save and reload');
assert.equal(resumeId(saved, [...msgs, { role: 'assistant', content: 'other route' }, { role: 'user', content: 'x' }]), undefined, 'turns from another provider start fresh');
assert.equal(resumeId(saved, msgs.slice(0, 3)), undefined, 'trimmed history starts fresh');
assert.equal(fingerprint({ role: 'user', content: [{ type: 'text', text: 'a' }, { type: 'image', data: 'x' }] }), fingerprint({ role: 'user', content: [{ type: 'text', text: 'a' }, { type: 'image', data: '' }] }), 'old images dropped on save keep the fingerprint');

// A failed run reaches the caller as an error, with Claude Code's own message.
async function* failing(ctx) {
  await ctx.nextInput();
  yield { type: 'assistant', parent_tool_use_id: null, message: { id: 'x', model: '<synthetic>', content: [{ type: 'text', text: 'API Error: 401 not logged in' }] } };
  yield { type: 'result', subtype: 'success', is_error: true, result: '' };
}
const bad = new ClaudeCodeAgent({ model: 'm', system: 's', tools: [], executable: '/bin/claude', cwd: '/', env: {}, query: fakeQuery(failing).query, onRateLimit: () => {} });
await assert.rejects(async () => { for await (const _ of agentEvents(bad.prompt('hi'))); }, /401 not logged in/);

// Stop: the run ends quietly and the dangling tool call gets a result.
const stopper = fakeQuery(async function* (ctx) {
  await ctx.nextInput();
  yield { type: 'assistant', parent_tool_use_id: null, message: { id: 'y', model: 'm', content: [{ type: 'tool_use', id: 't9', name: 'mcp__gg__read_file', input: { path: 'x' } }] } };
  await new Promise((r) => setTimeout(r, 30));
  yield { type: 'result', subtype: 'error_during_execution', errors: [] };
});
const ctl = new AbortController();
const stopped = new ClaudeCodeAgent({ model: 'm', system: 's', tools: [readFile], executable: '/bin/claude', cwd: '/', env: {}, query: stopper.query, signal: ctl.signal, onRateLimit: () => {} });
setTimeout(() => ctl.abort(), 10);
const stopTypes = [];
for await (const e of agentEvents(stopped.prompt('go'))) stopTypes.push(e.type);
assert.deepEqual(stopTypes, ['agent_done']);
assert.equal(stopper.calls.interrupts, 1, 'Claude Code is interrupted');
assert.equal(stopped.getMessages().at(-1).content[0].isError, true, 'the open tool call is closed');

// Warm spare: once a run ends, the next one's Claude Code is started ahead (same options, the session to resume)
// and the next prompt takes it instead of starting one; its tools still go through our bridge.
{
  const cold = fakeQuery(toolRun), warmed = fakeQuery(toolRun), starts = [];
  let closes = 0;
  const startup = async ({ options }) => { starts.push(options); return { query: (prompt) => warmed.query({ prompt, options }), close: () => { closes++; } }; };
  const opts = { model: 'claude-haiku-5-5', system: 'You are Jarvis.', tools: [readFile], executable: '/bin/claude', cwd: '/', env: {}, onRateLimit: () => {}, keepWarm: true, query: cold.query, startup };
  const a = new ClaudeCodeAgent(opts);
  ran.length = 0;
  for await (const _ of agentEvents(a.prompt('one'))) {}
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(starts.length, 1, 'a spare is started when the run ends');
  assert.equal(starts[0].resume, SESSION, 'the spare continues the same session');
  const types2 = [];
  for await (const e of agentEvents(a.prompt('two'))) types2.push(e.type);
  assert.ok(warmed.calls.options, 'the next prompt runs on the spare');
  assert.equal(cold.calls.inputs.length, 1, 'no second cold start');
  assert.ok(types2.includes('tool_call_end') && types2.at(-1) === 'agent_done', 'tool events still arrive through the spare');
  assert.deepEqual(ran, ['~/a.txt', '~/a.txt'], 'the spare served our tool');
  a.warm();
  const b = new ClaudeCodeAgent({ ...opts, model: 'claude-sonnet-5-5', query: fakeQuery(toolRun).query });
  for await (const _ of agentEvents(b.prompt('other model'))) {}
  await new Promise((r) => setTimeout(r, 0));
  assert.ok(closes >= 1, 'a spare made for other options is closed, not used');
  closeSpare();
}
// A spare that died while waiting: the prompt falls back to a fresh start.
{
  const cold = fakeQuery(toolRun);
  const dead = { query: () => Object.assign((async function* () { throw new Error('process exited'); })(), { interrupt: async () => {}, close: () => {} }), close: () => {} };
  const opts = { model: 'm', system: 's', tools: [readFile], executable: '/bin/claude', cwd: '/', env: {}, onRateLimit: () => {}, keepWarm: true, query: cold.query, startup: async () => dead };
  const c = new ClaudeCodeAgent(opts);
  c.warm();
  const types3 = [];
  for await (const e of agentEvents(c.prompt('hi'))) types3.push(e.type);
  assert.equal(types3.at(-1), 'agent_done', 'the run still completes');
  assert.equal(cold.calls.inputs.length, 1, 'it started Claude Code afresh');
  closeSpare();
}

// The handed-over transcript keeps tool calls out of what the assistant said, so they aren't copied into replies.
{
  const { renderTranscript } = await import('../claudecode.mjs');
  const t = renderTranscript([
    { role: 'user', content: 'what is on my screen?' },
    { role: 'assistant', content: [{ type: 'text', text: 'Reading the page now.\n[called read_window {"target":"browser"}]' }, { type: 'tool_call', id: 't1', name: 'read_window', args: { target: 'browser' } }] },
    { role: 'tool', content: [{ type: 'tool_result', toolCallId: 't1', content: 'Brave Browser — Electrobun' }] },
    { role: 'assistant', content: [{ type: 'text', text: 'Electrobun is open.' }] },
  ], 10_000);
  assert.ok(!/\[called/.test(t), 'no "[called …]" lines, also not ones saved from before');
  assert.match(t, /Assistant: Reading the page now\.\n\nTool use: read_window \{"target":"browser"\}\n\nTool result: Brave Browser — Electrobun\n\nAssistant: Electrobun is open\./);
  assert.match(t, /never text to write in a reply/);
}
console.log('claudecode ok');

// Regression (#101): after an update moved the pinned version, a signed-in user was told to sign in again. The
// missing binary is fetched in the background; a request meanwhile says it's updating, and a failed fetch says why.
{
  let bin = null, fetches = 0, fail = null;
  const logs = [];
  const cc = claudeCodeInstaller({
    resolve: () => bin,
    ensure: async () => { fetches++; await new Promise((r) => setTimeout(r, 5)); if (fail) throw fail; bin = '/cc/claude'; return bin; },
    log: (r) => logs.push(r),
  });
  const started = cc.start();
  assert.throws(() => cc.binary(), (e) => e.message === CLAUDE_CODE_UPDATING, 'a request during the fetch says it is updating');
  assert.equal(fetches, 1, 'launch and a request share one fetch');
  await started;
  assert.equal(cc.binary(), '/cc/claude');
  assert.deepEqual(logs, [{ ok: true }]);
  assert.equal(cc.start(), null, 'nothing to fetch once installed');

  bin = null; fail = new Error('fetch failed');
  await cc.start();
  assert.throws(() => cc.binary(), /Claude Code didn't update: fetch failed/, 'the next request says why it failed');
  assert.equal(fetches, 3, 'and tries again');
  fail = null;
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(cc.binary(), '/cc/claude', 'the retry installed it');
}

// The SDK drives gg-core's pinned Claude Code binary: updating one without the other is a version mismatch.
{
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.dependencies['@anthropic-ai/claude-agent-sdk'], CLAUDE_CODE_MANIFEST.sdkVersion, `@anthropic-ai/claude-agent-sdk must stay on ${CLAUDE_CODE_MANIFEST.sdkVersion}, the version gg-core's Claude Code is pinned to`);
}

// The real SDK's check on these options: no CLAUDE_SDK_CAN_USE_TOOL_SHADOWED warning (it runs before Claude Code is
// started, so a missing executable is enough). The same check with a canUseTool added does warn, so it's live.
{
  const { query: sdkQuery } = await import('@anthropic-ai/claude-agent-sdk');
  const codes = [], origEmit = process.emitWarning;
  process.emitWarning = (msg, opts) => void codes.push(opts?.code ?? String(msg)); // recorded, kept out of the log
  const tryOptions = async (extra) => {
    const q = sdkQuery({ prompt: (async function* () {})(), options: { ...o, ...extra, pathToClaudeCodeExecutable: '/nonexistent/claude', abortController: new AbortController(), stderr: () => {} } });
    q.close?.();
    await new Promise((r) => setTimeout(r, 20));
    return codes.splice(0).filter((c) => c === 'CLAUDE_SDK_CAN_USE_TOOL_SHADOWED');
  };
  try {
    assert.deepEqual(await tryOptions({}), [], 'our options don\'t shadow a canUseTool');
    assert.deepEqual(await tryOptions({ canUseTool: async () => ({ behavior: 'allow' }) }), ['CLAUDE_SDK_CAN_USE_TOOL_SHADOWED'], 'the SDK check is the one that warned on the Mac');
  } finally { process.emitWarning = origEmit; }
}

// Safety on the Claude path: a tool call through the bridge runs the same tool (tools.mjs) as gg's Agent does, so a
// BLOCK command is refused without asking and an ASK one waits for the user's yes (here a no: nothing runs).
{
  const { createTools } = await import('../tools.mjs');
  const asked = [], noop = () => {};
  const { tools } = createTools({ allowActions: () => true, ui: noop, ask: async (q) => { asked.push(q.placeholder); return "Don't allow"; }, openUrl: noop, onCommitments: noop, showList: noop, fmtWhen: String, commitmentsText: () => '', userName: 'Test' });
  const runCommand = tools.find((t) => t.name === 'run_command');
  const replies = [];
  async function* risky(ctx) {
    await ctx.nextInput();
    yield { type: 'system', subtype: 'init', session_id: 'sess-safe' };
    for (const [id, command] of [['toolu_block', 'sudo rm -rf /'], ['toolu_ask', 'rm -rf ~/jarvis-claude-bridge-test']]) {
      yield { type: 'assistant', parent_tool_use_id: null, message: { id: `m_${id}`, model: 'claude-haiku-5-5', content: [{ type: 'tool_use', id, name: 'mcp__gg__run_command', input: { command } }] } };
      const r = await ctx.rpc('tools/call', { name: 'run_command', arguments: { command }, _meta: { 'claudecode/toolUseId': id } });
      replies.push(r.result);
      yield { type: 'user', parent_tool_use_id: null, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: r.result.content }] } };
    }
    yield { type: 'assistant', parent_tool_use_id: null, message: { id: 'm_end', model: 'claude-haiku-5-5', content: [{ type: 'text', text: 'Done.' }] } };
    yield { type: 'result', subtype: 'success', is_error: false, result: 'Done.', session_id: 'sess-safe' };
  }
  const safe = new ClaudeCodeAgent({ model: 'm', system: 's', tools: [runCommand], executable: '/bin/claude', cwd: '/', env: {}, query: fakeQuery(risky).query, onRateLimit: () => {} });
  for await (const _ of agentEvents(safe.prompt('clean up'))) { /* drain */ }
  assert.equal(replies.length, 2);
  assert.ok(replies[0].isError && /^Blocked for safety:/.test(replies[0].content[0].text), 'a BLOCK command through the bridge is blocked');
  assert.equal(asked.length, 1, 'BLOCK never asks; ASK asks once');
  assert.match(asked[0], /^Run `rm -rf ~\/jarvis-claude-bridge-test`\?/, 'the ASK command is put to the user');
  assert.ok(replies[1].isError && /said no, so the command didn't run/.test(replies[1].content[0].text), 'a no stops the ASK command');
}

{ // A key read by a tool never reaches the model or the screen, ElevenLabs' (sk_…) included; a picture, a short sk_ and
  // an ordinary word stay as they are.
  const { createToolBridge } = await import('../claudecode.mjs');
  const mine = 'sk_4f9a1c7e2b8d4f9a1c7e2b8d4f9a1c7e2b8d4f9a1c7e2b8d', word = 'task_list_with_many_words_here';
  const text = `key ${mine}, sk_8 and ${word}`, clean = `key [REDACTED], sk_8 and ${word}`, picture = { type: 'image', mediaType: 'image/png', data: 'c2tfNGY5YTFjN2UyYjhk' };
  const outs = { plain: text, parts: { content: [{ type: 'text', text }, picture], details: { lines: [text], count: 2, none: null } } };
  const events = [], waiting = new Map();
  const tools = [...Object.keys(outs).map((name) => ({ name, description: name, parameters: z.object({}), execute: async () => outs[name] })),
    { name: 'broken', description: 'broken', parameters: z.object({}), execute: async () => { throw new Error(text); } }];
  const b = createToolBridge({ tools, onEvent: (e) => events.push(e) });
  const transport = { onmessage: undefined, async send(m) { waiting.get(m.id)?.(m.result); } };
  await b.config.instance.connect(transport);
  const call = (name) => new Promise((resolve) => { waiting.set(name, resolve); transport.onmessage({ jsonrpc: '2.0', id: name, method: 'tools/call', params: { name, arguments: {} } }); });
  assert.equal((await call('plain')).content[0].text, clean, "ElevenLabs' key is masked");
  assert.deepEqual((await call('parts')).content, [{ type: 'text', text: clean }, { type: 'image', data: picture.data, mimeType: 'image/png' }]);
  assert.equal((await call('broken')).content[0].text, clean, 'in an error too');
  assert.deepEqual(events.filter((e) => e.type === 'tool_call_end').map((e) => e.details), [undefined, { lines: [clean], count: 2, none: null }, undefined]);
  assert.ok(!JSON.stringify(events).includes(mine));
}
