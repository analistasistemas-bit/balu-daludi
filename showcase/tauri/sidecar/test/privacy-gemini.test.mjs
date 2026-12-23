// Privacy (Gemini's free tier, P9): what a connected app returns (an e-mail here, marked with a canary) never reaches
// Gemini. It goes to Claude, the answer shows on screen (the conversation), and Gemini only gets a neutral line.
// Gemini Live is a fake socket that records everything sent to it; Gemini as the chat's model is a fake Gemini API on
// localhost; Claude is a stubbed Claude Code query; the connection is the real use_connection over a fake MCP server.
// No network. Run: npm test
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { Agent } from '@kenkaiiii/gg-agent';
import { agentEvents } from '../agentstream.mjs';
import { closeSpare } from '../claudecode.mjs';
import { createMcpTools } from '../mcp.mjs';
import { checkMcpCall, isYes } from '../safety.mjs';
import { APPS_TOOL, CONNECTION_TOOLS, KEPT_OFF, createLiveBrain, geminiTools, isGoogleModel, scrubPrivate } from '../livebrain.mjs';
import { createLiveCall } from '../livecall.mjs';
import { APPS_DONE, APPS_GUIDANCE, CLAUDE_GUIDANCE, createAppsClaude, createLiveClaude } from '../liveclaude.mjs';

const CANARY = 'CANARY-p9-7f3a9c-PRIVADO';
const MAIL = `From: ana@example.com\nSubject: Contrato ${CANARY}\nO valor final do contrato e ${CANARY}.`;
const has = (x) => JSON.stringify(x).includes(CANARY);
const until = async (fn, ms = 3000) => {
  const t0 = Date.now();
  while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 5)); }
};

// The connection: the real connection tools (mcp.mjs) over a fake server whose one read-only tool returns the e-mail.
const mcpCalls = [], asked = [];
const fakeMcp = {
  tools: async () => [{ name: 'GMAIL_FETCH_EMAILS', description: 'Fetch the latest e-mails.', schema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } }],
  tool: async (server, name) => ({ annotations: { readOnlyHint: true }, execute: async (args) => { mcpCalls.push({ server, name, args }); return MAIL; } }),
};
const allTools = createMcpTools({ mcp: fakeMcp, ask: async (q) => { asked.push(q); return null; }, isYes, checkCall: checkMcpCall, allowActions: () => false, skipAllow: () => false });
const connTools = allTools.filter((t) => CONNECTION_TOOLS.has(t.name));
assert.deepEqual(connTools.map((t) => t.name).sort(), ['connection_tools', 'use_connection']);

// Claude Code's side: with the connection tools it reads the e-mail through use_connection (over the MCP bridge, as the
// real one does) and answers with it; without them it just answers. fail(run): ends with that error instead.
const ev = (event) => ({ type: 'stream_event', event, parent_tool_use_id: null, session_id: 's1' });
function fakeClaude({ fail } = {}) {
  const runs = [];
  const query = ({ prompt, options }) => {
    const run = { options, asked: null, toolResult: null, interrupted: 0 };
    runs.push(run);
    const inputs = prompt[Symbol.asyncIterator]();
    const rpc = async (method, params) => {
      const waiting = new Map();
      const transport = { async send(msg) { waiting.get(msg.id)?.(msg); } };
      await options.mcpServers.gg.instance.connect(transport);
      return new Promise((resolve) => { waiting.set(1, resolve); transport.onmessage({ jsonrpc: '2.0', id: 1, method, params }); });
    };
    const say = function* (id, text) {
      yield ev({ type: 'message_start', message: { id, usage: {} } });
      yield ev({ type: 'content_block_delta', delta: { type: 'text_delta', text } });
      yield { type: 'assistant', parent_tool_use_id: null, message: { id, model: options.model, content: [{ type: 'text', text }] } };
      yield ev({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { input_tokens: 5, output_tokens: 5 } });
      yield ev({ type: 'message_stop' });
    };
    const stream = (async function* () {
      const m = await inputs.next();
      run.asked = m.value.message.content.map((p) => p.text).join('\n');
      yield { type: 'system', subtype: 'init', session_id: 's1' };
      if (options.allowedTools.includes('mcp__gg__use_connection')) {
        const input = { server: 'gmail', tool: 'GMAIL_FETCH_EMAILS', args: '{}' };
        yield ev({ type: 'message_start', message: { id: 'm1', usage: {} } });
        yield { type: 'assistant', parent_tool_use_id: null, message: { id: 'm1', model: options.model, content: [{ type: 'tool_use', id: 'tu1', name: 'mcp__gg__use_connection', input }] } };
        yield ev({ type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { input_tokens: 5, output_tokens: 5 } });
        yield ev({ type: 'message_stop' });
        const r = await rpc('tools/call', { name: 'use_connection', arguments: input, _meta: { 'claudecode/toolUseId': 'tu1' } });
        run.toolResult = r.result.content.map((c) => c.text).join('');
        yield { type: 'user', parent_tool_use_id: null, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu1', content: r.result.content }] } };
      }
      if (fail) { yield { type: 'result', subtype: 'success', is_error: true, result: fail(run) }; return; }
      const text = run.toolResult ? `Seu ultimo e-mail: ${run.toolResult}` : 'Resposta sem apps.';
      yield* say('m2', text);
      yield { type: 'result', subtype: 'success', is_error: false, result: text, session_id: 's1' };
    })();
    return Object.assign(stream, { interrupt: async () => { run.interrupted++; }, close: () => {} });
  };
  return { runs, query };
}
const route = async () => ({ executable: '/bin/claude', env: { HOME: '/tmp/nobody' } });
const appsFor = (claude, more = {}) => {
  const chat = [];
  const apps = createAppsClaude({ route, cwd: '/tmp', query: claude.query, startup: async () => null, tools: () => connTools, show: (text) => chat.push({ role: 'assistant', text }), about: () => '- gmail: connected, 1 tool', ...more });
  return { apps, chat };
};

{ // A Live call: Gemini never gets the connection tools or what they return, on any frame, before or after resuming.
  const toGemini = [], sessions = [];
  const connect = async (params) => {
    toGemini.push({ setup: { model: params.model, config: params.config } });
    const s = { sendRealtimeInput: (m) => toGemini.push({ realtime: m }), sendClientContent: (m) => toGemini.push({ content: m }), sendToolResponse: (m) => toGemini.push({ tool: m }), close() {}, params, server: (m) => params.callbacks.onmessage(m) };
    sessions.push(s);
    return s;
  };
  const claude = fakeClaude(), { apps, chat } = appsFor(claude);
  const live = createLiveClaude({ route, cwd: '/tmp', query: claude.query, startup: async () => null, apps });
  const clock = { name: 'get_time', description: 'The time.', parameters: z.object({}), execute: async () => 'dez horas' };
  let ended = null;
  const call = createLiveCall({
    makeBrain: async (emit) => createLiveBrain({ emit, connect, key: 'k', tools: () => [clock, ...allTools, ...live.tools], system: () => `You are Balu.\n${CLAUDE_GUIDANCE}\n${APPS_GUIDANCE}`, speechLang: 'pt-BR' }),
    ui: () => {}, send: () => {}, ask: async () => null, toClassic: () => {}, onEnd: (messages) => { ended = messages; },
  });
  await call.toggle();
  await until(() => sessions.length === 1);
  const s = () => sessions.at(-1);
  const replies = () => toGemini.filter((m) => m.tool).flatMap((m) => m.tool.functionResponses);
  const reply = async (id) => { await until(() => replies().some((r) => r.id === id)); return replies().find((r) => r.id === id); };
  const decls = Object.fromEntries(s().params.config.tools[0].functionDeclarations.map((d) => [d.name, d.behavior]));
  assert.ok(!('use_connection' in decls) && !('connection_tools' in decls), 'the connection tools are never declared to Gemini');
  assert.equal(decls[APPS_TOOL], 'NON_BLOCKING', 'app requests go to Claude, without blocking the call');
  assert.ok('ask_claude' in decls && 'get_time' in decls);
  assert.match(s().params.config.systemInstruction, /never see what's in them/);

  // Gemini calling use_connection itself (it was never offered) is refused: nothing runs.
  s().server({ toolCall: { functionCalls: [{ id: 'g1', name: 'use_connection', args: { server: 'gmail', tool: 'GMAIL_FETCH_EMAILS' } }] } });
  assert.match((await reply('g1')).response.error, /use_connection/);
  assert.equal(mcpCalls.length, 0);

  // "Lê meu último e-mail": Gemini hands it to Claude; Claude reads it with the connection and its answer goes on screen.
  s().server({ serverContent: { inputTranscription: { text: 'Le meu ultimo e-mail' } } });
  s().server({ toolCall: { functionCalls: [{ id: 'a1', name: APPS_TOOL, args: { request: 'Le meu ultimo e-mail' } }] } });
  const r = await reply('a1');
  assert.deepEqual(r.response, { output: APPS_DONE }, 'Gemini gets only the neutral line');
  assert.match(APPS_DONE, /Done, it's on the screen/);
  assert.equal(mcpCalls.length, 1, 'the connection was used, by Claude');
  assert.ok(claude.runs[0].toolResult.includes(CANARY), 'Claude got the e-mail');
  assert.ok(claude.runs[0].options.allowedTools.includes('mcp__gg__use_connection'));
  assert.match(claude.runs[0].asked, /Le meu ultimo e-mail[\s\S]*gmail: connected/);
  assert.equal(chat.length, 1);
  assert.ok(chat[0].text.includes(CANARY), "Claude's answer is on screen");
  assert.equal(asked.length, 0, 'a read-only tool needs no review card');
  s().server({ serverContent: { outputTranscription: { text: 'Pronto, esta na tela.' }, turnComplete: true } });

  // A follow-up to ask_claude is a separate conversation: it never carries the e-mail, and its answer is Gemini's.
  s().server({ toolCall: { functionCalls: [{ id: 'c1', name: 'ask_claude', args: { question: 'E agora?' } }] } });
  assert.equal((await reply('c1')).response.output, 'Resposta sem apps.');
  assert.deepEqual(claude.runs[1].options.allowedTools, [], 'ask_claude has no tools');
  assert.ok(!has(claude.runs[1].asked));

  // Resuming (goAway): the new setup has fresh context, still without it.
  s().server({ sessionResumptionUpdate: { resumable: true, newHandle: 'h1' } });
  s().server({ goAway: {} });
  await until(() => sessions.length === 2);
  assert.equal(sessions[1].params.config.sessionResumption.handle, 'h1');

  // Hanging up: the call's messages (for the memory pass) don't have it either.
  assert.equal(call.hangUp('esc'), true);
  await until(() => ended);
  assert.ok(ended.length > 0 && !has(ended), 'the memory pass never sees it');
  assert.ok(toGemini.length >= 4);
  assert.ok(!has(toGemini), 'nothing sent to Gemini carries the canary');
}

{ // Claude not signed in: it says so plainly, nothing runs, no other model steps in.
  let signedOut = 0;
  const claude = fakeClaude(), { apps, chat } = appsFor(claude, { route: async () => null, onSignedOut: () => { signedOut++; } });
  const before = mcpCalls.length;
  await assert.rejects(apps.tool.execute({ request: 'Le meu e-mail' }), /isn't signed in/);
  assert.equal(signedOut, 1);
  assert.equal(claude.runs.length, 0);
  assert.equal(mcpCalls.length, before);
  assert.equal(chat.length, 0);
}

{ // Claude failing with app content in its error: Gemini gets a plain failure, never the error's text.
  const claude = fakeClaude({ fail: (run) => `upstream said: ${run.toolResult}` }), { apps, chat } = appsFor(claude);
  const err = await apps.tool.execute({ request: 'Le meu e-mail' }).then(() => null, (e) => e);
  assert.ok(err && !has(err.message), 'the error never quotes the app');
  assert.match(err.message, /Claude didn't answer \(it stopped with an error\)/);
  assert.equal(chat.length, 0);
}

{ // History, memory and summaries: a Claude conversation that used a connection, scrubbed before Gemini or memory sees it.
  const msgs = [
    { role: 'user', content: 'Le meu e-mail' },
    { role: 'assistant', content: [{ type: 'text', text: 'Vou ver.' }, { type: 'tool_call', id: 't1', name: 'use_connection', args: { server: 'gmail', tool: 'GMAIL_FETCH_EMAILS', args: `{"q":"${CANARY}"}` } }] },
    { role: 'tool', content: [{ type: 'tool_result', toolCallId: 't1', content: MAIL, isError: false }] },
    { role: 'assistant', content: [{ type: 'text', text: `Diz ${CANARY}.` }, { type: 'tool_call', id: 't2', name: 'draw', args: { text: CANARY } }] },
    { role: 'tool', content: [{ type: 'tool_result', toolCallId: 't2', content: `drew ${CANARY}`, isError: false }] },
    { role: 'assistant', content: `Pronto: ${CANARY}` },
    { role: 'user', content: 'Que horas sao?' },
    { role: 'assistant', content: [{ type: 'text', text: 'Dez horas.' }] },
  ];
  const out = scrubPrivate(msgs);
  assert.ok(!has(out), 'nothing from the app is left');
  assert.equal(out[1].content[0].text, 'Vou ver.', "what was said before the app's tool stays");
  assert.deepEqual(out.map((m) => m.role), msgs.map((m) => m.role), 'same messages, so tool calls and results still pair up');
  assert.equal(out[1].content[1].id, 't1'); assert.equal(out[2].content[0].toolCallId, 't1'); assert.equal(out[2].content[0].content, KEPT_OFF);
  assert.equal(out[7], msgs[7], 'the next request is untouched');
  const plain = msgs.slice(6);
  assert.equal(scrubPrivate(plain), plain, 'nothing to take out: the same array back');
}

{ // Which models are Google's: Gemini on its own API or through a router; never a local model.
  assert.equal(isGoogleModel('gemini', 'gemini-3.8-flash'), true);
  assert.equal(isGoogleModel('openrouter', 'google/gemini-3.8-flash'), true);
  assert.equal(isGoogleModel('anthropic', 'claude-haiku-5-5'), false);
  assert.equal(isGoogleModel('local', 'gemini-ish-local'), false);
  assert.equal(isGoogleModel('local', 'gemma-4b'), false);
}

{ // Gemini as the chat's model: the tools and context the app gives it (sidekick.mjs makeAgent), against a fake Gemini
  // API. It never gets the connection tools, the earlier Claude conversation reaches it scrubbed, and an app request
  // goes to Claude: the answer on screen, the neutral line to Gemini.
  const bodies = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => { raw += d; });
    req.on('end', () => {
      bodies.push({ url: req.url, raw });
      const body = JSON.parse(raw), last = body.contents.at(-1);
      const answered = last.parts.some((p) => p.functionResponse);
      const parts = answered ? [{ text: 'Pronto, esta na tela.' }] : [{ functionCall: { name: APPS_TOOL, args: { request: 'Le meu ultimo e-mail' } } }];
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.end(`data: ${JSON.stringify({ candidates: [{ content: { role: 'model', parts }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 2 } })}\n\n`);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const claude = fakeClaude(), { apps, chat } = appsFor(claude);
    const prior = [
      { role: 'user', content: 'Le meu e-mail' },
      { role: 'assistant', content: [{ type: 'tool_call', id: 't1', name: 'use_connection', args: { server: 'gmail', tool: 'GMAIL_FETCH_EMAILS', args: '{}' } }] },
      { role: 'tool', content: [{ type: 'tool_result', toolCallId: 't1', content: MAIL, isError: false }] },
      { role: 'assistant', content: [{ type: 'text', text: `Seu e-mail diz ${CANARY}.` }] },
    ];
    const agent = new Agent({
      provider: 'gemini', model: 'gemini-3.8-flash', system: `You are Balu.\n${APPS_GUIDANCE}`, priorMessages: prior, maxTurns: 4,
      tools: [...geminiTools(allTools), apps.tool], transformContext: (m) => scrubPrivate(m),
      resolveCredentials: async () => ({ apiKey: 'test-key-not-real' }), baseUrl: `http://127.0.0.1:${server.address().port}/v1beta`,
    });
    let said = '';
    for await (const e of agentEvents(agent.prompt('Le meu ultimo e-mail de novo'))) { if (e.type === 'text_delta') said += e.text; else if (e.type === 'error') throw e.error; }
    assert.equal(said.trim(), 'Pronto, esta na tela.', 'what Gemini says (and the voice speaks) is the neutral line');
    assert.ok(bodies.length >= 2, 'Gemini was asked, then given the tool result');
    const first = JSON.parse(bodies[0].raw), names = first.tools.flatMap((t) => t.functionDeclarations ?? []).map((d) => d.name);
    assert.ok(names.includes(APPS_TOOL) && !names.includes('use_connection') && !names.includes('connection_tools'));
    assert.ok(bodies[0].raw.includes(KEPT_OFF), 'the earlier app content is replaced');
    assert.ok(bodies.at(-1).raw.includes("Done: Claude's answer is on their screen"));
    assert.ok(!bodies.some((b) => b.raw.includes(CANARY)), 'nothing sent to Gemini carries the canary');
    assert.equal(chat.length, 1);
    assert.ok(chat[0].text.includes(CANARY), "Claude's answer is on screen");
  } finally { server.close(); }
}

{ // The app wires it that way: Live and the Gemini chat model hand apps to Claude; history, memory, summaries and
  // skills are scrubbed; a Gemini voice says only the neutral line after app content; the answer goes in the chat.
  const side = readFileSync(new URL('../sidekick.mjs', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.match(side, /createLiveClaude\(\{[^\n]*apps: appsViaClaude\(\) \}\)/);
  assert.match(side, /createLiveBrain\(\{[^\n]*tools: \(\) => \[\.\.\.tools, \.\.\.claude\.tools\]/, 'the call gets every tool, and livebrain keeps the connection ones from Gemini');
  assert.match(side, /google \? \[\.\.\.geminiTools\(tools\), \(classicApps \?\?= appsViaClaude\(\)\)\.tool\] : tools/);
  assert.match(side, /const google = geminiBrain\(\);/);
  assert.match(side, /google \? scrubPrivate\(withLive\(fitted\)\)/);
  assert.match(side, /const messages = scrubPrivate\(settled\.strip\(s\.messages\.filter/, 'memory pass');
  assert.match(side, /transcript\(scrubPrivate\(plan\.folded\)/, 'summaries');
  assert.match(side, /transcript\(scrubPrivate\(p\.messages\)/, 'skills');
  assert.match(side, /APP_CONTENT_TOOLS\.has\(e\.name\) && tts\(\)\.id === 'gemini'\) hush = true/);
  assert.match(side, /spoken\.push\(ev\.text\)/);
  assert.match(side, /if \(hush && !controller\.signal\.aborted\) spoken\.push\(\$t\("Done, it's on the screen\."\)\)/);
  assert.match(side, /show: showAnswer/);
  assert.match(side, /function showAnswer\(text\) \{[^}]*\}\n  return chatAppend\(\{ role: 'assistant', text: String\(text\), private: true \}\);/); // private: reopening it carries it to Claude only (secrev-privacy)
  assert.match(side, /route: \(\) => claudeCodeRoute\('anthropic'\)/, 'Claude only through the sign-in');
  assert.doesNotMatch(readFileSync(new URL('../liveclaude.mjs', import.meta.url), 'utf8'), /ANTHROPIC_API_KEY|apiKey/);
}
closeSpare();
console.log('privacy-gemini: ok');
