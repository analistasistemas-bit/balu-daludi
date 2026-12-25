// Flows (flows.mjs): Claude plans a draft with its estimate; only a click turns it on (no tool, voice or typed word);
// editing puts it back to draft; a run's read steps go and each step that changes something shows ONE review card, the
// exact app call with the flow and the step (a click runs that call only; no, or no answer, stops it 'waiting'; a second
// call in the step or a read-only step's call is refused with no card); Stop everything stops it; Claude signed out says so and no other model
// steps in; the 20-flow and 10-step limits; flows.json in a temp JARVIS_DATA_DIR; nothing goes to Gemini.
// A stubbed Claude Code query and a fake clock. No network. Run: JARVIS_LANG=en node test/flows.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-flows-'));
process.env.JARVIS_DATA_DIR = path.join(tmp, 'data');
const { MAX_FLOWS, MAX_STEPS, NEEDED_ANOTHER, NEEDED_APPROVAL, READ_ONLY_CHANGED, SIGNED_OUT, changes, createFlows, estimateOf, readReply } = await import('../flows.mjs');
const { DIR, flushWrites } = await import('../store.mjs');
const { closeSpare } = await import('../claudecode.mjs');
const { makeReview } = await import('../safety.mjs');
const { SLOW_TOOLS } = await import('../tools.mjs');

// Nothing here may reach the network (Gemini included): any fetch fails the test.
let fetched = 0;
globalThis.fetch = async (u) => { fetched++; throw new Error(`no network in this test: ${u}`); };

const until = async (fn, ms = 4000) => {
  const t0 = Date.now();
  while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 5)); }
};
let passed = 0;
const ok = (what) => { passed++; console.log(`ok ${passed} - ${what}`); };

// ---------- Claude Code, stubbed (as test/teach.test.mjs): a scripted query that calls tools through the MCP bridge ----------
const ev = (event) => ({ type: 'stream_event', event, parent_tool_use_id: null, session_id: 's1' });
function fakeClaude(plan) {
  const runs = [];
  const query = ({ prompt, options }) => {
    const run = { options, asked: [], results: [] };
    runs.push(run);
    const inputs = prompt[Symbol.asyncIterator]();
    const rpc = async (method, params) => {
      const waiting = new Map();
      const transport = { async send(msg) { waiting.get(msg.id)?.(msg); } };
      await options.mcpServers.gg.instance.connect(transport);
      return new Promise((resolve) => { waiting.set(1, resolve); transport.onmessage({ jsonrpc: '2.0', id: 1, method, params }); });
    };
    const stream = (async function* () {
      for (;;) {
        const m = await inputs.next();
        if (m.done) return;
        const asked = m.value.message.content.map((p) => p.text ?? '').join('\n');
        run.asked.push(asked);
        yield { type: 'system', subtype: 'init', session_id: 's1' };
        const { calls = [], text = '' } = plan(asked, options);
        let k = 0;
        for (const [name, input] of calls) {
          const id = `tu${runs.length}-${run.asked.length}-${++k}`;
          yield ev({ type: 'message_start', message: { id: `m${id}`, usage: {} } });
          yield { type: 'assistant', parent_tool_use_id: null, message: { id: `m${id}`, model: options.model, content: [{ type: 'tool_use', id, name: `mcp__gg__${name}`, input }] } };
          yield ev({ type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { input_tokens: 5, output_tokens: 5 } });
          yield ev({ type: 'message_stop' });
          const r = await rpc('tools/call', { name, arguments: input, _meta: { 'claudecode/toolUseId': id } });
          run.results.push({ name, content: r.result.content, isError: r.result.isError });
          yield { type: 'user', parent_tool_use_id: null, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: r.result.content }] } };
        }
        const mid = `t${runs.length}-${run.asked.length}`;
        yield ev({ type: 'message_start', message: { id: mid, usage: {} } });
        if (text) yield ev({ type: 'content_block_delta', delta: { type: 'text_delta', text } });
        yield { type: 'assistant', parent_tool_use_id: null, message: { id: mid, model: options.model, content: text ? [{ type: 'text', text }] : [] } };
        yield ev({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { input_tokens: 5, output_tokens: 5 } });
        yield ev({ type: 'message_stop' });
        yield { type: 'result', subtype: 'success', is_error: false, result: text, session_id: 's1' };
        if (!options.keepWarm) return;
      }
    })();
    return Object.assign(stream, { interrupt: async () => {}, close: () => {} });
  };
  return { runs, query, asked: () => runs.flatMap((r) => r.asked), results: () => runs.flatMap((r) => r.results) };
}
const signedIn = async () => ({ executable: '/bin/claude', env: { HOME: '/tmp/nobody' } });

// What Claude answers: a plan, a schedule, a step, the summary.
const PLAN = {
  title: 'Resumo dos e-mails',
  steps: [
    { text: 'Ler meus e-mails não lidos', change: false, app: 'Gmail', tool: 'GMAIL_FETCH_EMAILS' },
    { text: 'Enviar o resumo para mim', change: true, app: 'Gmail', tool: 'GMAIL_SEND_EMAIL' },
  ],
  schedule: { repeat: 'mon', due: '2026-12-28T08:00' },
};
let planReply = () => `Here it is:\n\`\`\`json\n${JSON.stringify(PLAN)}\n\`\`\``;
const SEND = ['use_connection', { server: 'composio', tool: 'GMAIL_SEND_EMAIL', args: '{"to":"me"}' }];
const FETCH = ['use_connection', { server: 'composio', tool: 'GMAIL_FETCH_EMAILS', args: '{}' }];
const sendInStep2 = (asked) => (/Step 2 of 2/.test(asked) ? [['use_connection', { server: 'composio', tool: 'GMAIL_SEND_EMAIL', args: '{"to":"me"}' }]] : []);
let stepCalls = sendInStep2;
const claudeScript = (asked) => {
  if (/^Request:/.test(asked)) return { text: planReply(asked) };
  if (/^Schedule:/.test(asked)) return { text: /never|nunca/.test(asked) ? '{"error":"unreadable"}' : '{"schedule":{"repeat":"daily","due":"2026-12-22T07:30"}}' };
  if (/All \d+ steps are done/.test(asked)) return { text: 'Você tem 3 e-mails novos; o resumo foi enviado.' };
  const m = /Step (\d+) of (\d+)/.exec(asked);
  if (m) return { calls: stepCalls(asked), text: `Feito o passo ${m[1]}.` };
  return { text: 'ok' };
};

// The clock, the timers, the review card, the connected app.
const T0 = new Date(2026, 11, 21, 9, 0).getTime(); // a Monday, 9:00
function harness({ route = signedIn, review: answer = () => true, keepDays } = {}) {
  const h = { t: T0, timers: [], emits: [], logs: [], shown: [], progress: [], reviews: [], appCalls: [], appAsks: [], answer };
  h.claude = fakeClaude(claudeScript);
  // The connection tools as mcp.mjs makes them: a call that changes something asks through `ask` with its review.
  const connectionTools = (ask) => [
    { name: 'connection_tools', description: 'List tools.', parameters: z.object({ server: z.string() }), execute: async () => 'GMAIL_FETCH_EMAILS, GMAIL_SEND_EMAIL' },
    {
      name: 'use_connection', description: 'Call a tool.', parameters: z.object({ server: z.string(), tool: z.string(), args: z.string().optional() }),
      execute: async ({ server, tool }, ctx) => {
        if (/SEND/.test(tool)) {
          const a = await ask({ placeholder: `${server}: ${tool}`, choices: ['Allow', "Don't allow"], review: makeReview({ kind: 'send', action: 'Send an email', app: 'Gmail', target: 'me', targetKind: 'recipient' }) }, ctx?.signal);
          h.appAsks.push(a);
          if (a !== 'yes') throw new Error('they said no');
        }
        h.appCalls.push(tool);
        return 'done';
      },
    },
  ];
  h.flows = createFlows({
    claude: { route, cwd: '/tmp', query: (...a) => (h.queryHook?.(), h.claude.query(...a)), startup: async () => null },
    review: async (o, signal) => { h.reviews.push(o); return h.answer(o, signal); },
    connectionTools, about: () => '- composio: Gmail', emit: (m) => h.emits.push(m), progress: (i) => h.progress.push(i), show: (t) => { h.shown.push(t); return { id: `h1:${h.shown.length - 1}` }; }, ...(keepDays ? { keepDays } : {}),
    log: (kind, data) => h.logs.push([kind, data]), userName: 'Ana', now: () => h.t,
    setTimer: (fn, ms) => { const x = { fn, ms }; h.timers.push(x); return x; }, clearTimer: (x) => { const i = h.timers.indexOf(x); if (i >= 0) h.timers.splice(i, 1); },
  });
  h.last = () => h.emits.at(-1);
  h.get = (id) => h.flows.list().find((f) => f.id === id);
  h.tool = (name) => h.flows.tools.find((t) => t.name === name);
  h.call = (name, args) => h.tool(name).execute(h.tool(name).parameters.parse(args), {});
  return h;
}
const FILE = path.join(DIR, 'flows.json');

// ---------- the pieces ----------
{
  assert.deepEqual(readReply('```json\n{"title":"x","steps":[{"text":"a"}]}\n```', z.object({ title: z.string(), steps: z.array(z.object({ text: z.string() })) })), { title: 'x', steps: [{ text: 'a' }] });
  assert.equal(readReply('not json at all', z.object({})), null);
  assert.equal(readReply('{"title": 3', z.object({ title: z.string() })), null);
  assert.equal(readReply('{"title": 3}', z.object({ title: z.string() })), null, 'the wrong shape is no plan');
  assert.equal(changes({ text: 'Ler meus e-mails', change: false, tool: 'GMAIL_FETCH_EMAILS' }), false);
  assert.equal(changes({ text: 'Ler meus e-mails' }), true, 'in doubt: it changes');
  assert.equal(changes({ text: 'Ler meus e-mails', change: null }), true);
  assert.equal(changes({ text: 'Mandar um e-mail', change: false, tool: 'GMAIL_SEND_EMAIL' }), true, 'composio says the tool changes');
  assert.equal(changes({ text: 'Enviar o resumo', change: false }), true, 'safety.mjs says the words send');
  assert.equal(changes({ text: 'Apagar os spams', change: false }), true);
  assert.deepEqual(estimateOf([{ change: false, app: 'Gmail' }, { change: true, app: 'Gmail' }, { change: true, app: null }]), { steps: 3, changes: 2, claudeRequests: 4, minutes: 3, apps: ['Gmail'] });
  assert.ok(SLOW_TOOLS.has('flow_create'), 'planning takes a while: a beat first, and a Live call stays free');
  ok('JSON replies read with zod (fences ok, bad ones null); change in doubt, by composio and safety words; the estimate');
}

// ---------- plan → a draft with its estimate ----------
const h = harness();
{
  await h.flows.handle({ type: 'flow_plan', text: 'Toda segunda, lê meus e-mails não lidos e me manda um resumo', schedule: 'toda segunda às 8' });
  assert.equal(h.emits[0].busy, 'plan', 'the page shows it planning');
  const m = h.last();
  assert.equal(m.type, 'flows'); assert.equal(m.max, MAX_FLOWS); assert.equal(m.maxSteps, MAX_STEPS);
  assert.equal(m.busy, undefined); assert.equal(m.error, undefined);
  assert.equal(m.flows.length, 1);
  const f = m.flows[0];
  assert.equal(f.state, 'draft'); assert.equal(f.approvedAt, null); assert.equal(f.title, 'Resumo dos e-mails');
  assert.equal(f.text, 'Toda segunda, lê meus e-mails não lidos e me manda um resumo');
  assert.deepEqual(f.steps.map((s) => [s.text, s.change, s.app]), [['Ler meus e-mails não lidos', false, 'Gmail'], ['Enviar o resumo para mim', true, 'Gmail']]);
  assert.deepEqual(f.estimate, { steps: 2, changes: 1, claudeRequests: 3, minutes: 2, apps: ['Gmail'] });
  assert.equal(f.schedule.repeat, 'mon'); assert.equal(f.schedule.due, new Date(2026, 11, 28, 8, 0).getTime());
  assert.match(f.schedule.label, /repeats Mon/);
  assert.equal(f.lastRun, null); assert.deepEqual(f.runs, []);
  assert.equal(h.timers.length, 0, 'a draft is never scheduled');
  const asked = h.claude.asked()[0];
  assert.match(asked, /^Request: Toda segunda/); assert.match(asked, /Schedule: toda segunda às 8/); assert.match(asked, /composio: Gmail/);
  assert.ok(h.claude.runs.every((r) => /^claude-/.test(r.options.model)), 'a Claude model, on the subscription');
  ok('flow_plan: busy "plan", then a draft with steps, change marks, the estimate (steps+1 Claude requests) and its schedule label');
}
const id = h.last().flows[0].id;

// ---------- approving takes a click ----------
{
  for (const via of [undefined, 'voice', 'typed', 'tool', 'model', 'key', 'CLICK']) {
    await h.flows.handle({ type: 'flow_approve', id, ...(via ? { via } : {}), from: 'dashboard' });
    assert.equal(h.get(id).state, 'draft', `approve via ${via} is ignored`);
    assert.equal(h.get(id).approvedAt, null);
  }
  assert.equal(h.logs.filter(([k, d]) => k === 'flow_ignored' && d.action === 'approve').length, 7, 'each ignored attempt is logged');
  await h.flows.handle({ type: 'flow_resume', id, via: 'click', from: 'dashboard' });
  assert.equal(h.get(id).state, 'draft', "a draft can't be resumed into active");
  await h.flows.handle({ type: 'flow_run', id, via: 'click', from: 'dashboard' });
  assert.equal(h.get(id).state, 'draft'); assert.match(h.last().error, /Approve the flow with a click/);
  assert.equal(h.claude.asked().length, 1, 'a draft never ran');
  ok('flow_approve without via "click" (none, voice, typed, tool…) is ignored and logged; a draft neither resumes nor runs');
}
{
  await h.flows.handle({ type: 'flow_approve', id, via: 'click', from: 'dashboard' });
  const f = h.get(id);
  assert.equal(f.state, 'active'); assert.equal(f.approvedAt, T0);
  assert.equal(h.timers.length, 1, 'scheduled');
  assert.equal(h.timers[0].ms, 60_000, 'the timer wakes at least once a minute');
  assert.equal(h.last().error, undefined);
  ok('flow_approve with a click → active, approvedAt set and on the schedule');
}

// ---------- the model's tools: a draft only, none turns a flow on ----------
{
  assert.deepEqual(h.flows.tools.map((t) => t.name).sort(), ['flow_create', 'flow_list', 'flow_run']);
  const before = h.claude.asked().length;
  const r = await h.call('flow_create', { text: 'Todo dia lê minha agenda', schedule: 'todo dia às 7', via: 'click', state: 'active', approvedAt: 1 });
  assert.match(r, /It's in Flows for you to check and approve\./);
  assert.match(r, /NOT on/);
  const made = h.last().flows.at(-1);
  assert.equal(made.state, 'draft', 'flow_create makes a draft only'); assert.equal(made.approvedAt, null);
  assert.equal(h.claude.asked().length, before + 1);
  await assert.rejects(h.call('flow_run', { id: made.id }), /draft: only Ana's click/);
  assert.equal(h.get(made.id).state, 'draft');
  // Whatever the model passes, no tool approves, resumes or activates anything.
  for (const t of h.flows.tools) {
    const keys = Object.keys(t.parameters.shape);
    assert.ok(!keys.some((k) => /via|state|approv|active/i.test(k)), `${t.name} takes nothing that could turn a flow on`);
    try { await t.execute(t.parameters.parse({ id: made.id, text: 'aprovar e ativar o fluxo', via: 'click', state: 'active' }), {}); } catch { /* a refusal is fine */ }
  }
  await until(() => !h.flows.running.length);
  assert.ok(h.flows.list().filter((f) => f.id !== id).every((f) => f.state === 'draft' && f.approvedAt == null), 'every flow a tool made is still a draft');
  const list = await h.call('flow_list', {});
  assert.match(list, new RegExp(`${id}: Resumo dos e-mails \\[active\\]`));
  for (const f of h.flows.list()) if (f.id !== id) await h.flows.handle({ type: 'flow_delete', id: f.id });
  assert.equal(h.flows.list().length, 1);
  ok('flow_create → a draft and "It\'s in Flows for you to check and approve."; no tool can approve (extra args dropped); flow_run refuses drafts');
}

// ---------- a run: read steps go, a change step shows one card, its exact call ----------
const CALL_REVIEW = makeReview({ kind: 'send', action: 'Send an email', app: 'Gmail', target: 'me', targetKind: 'recipient' });
const runOnce = async (x = h) => {
  x.shown.length = 0; x.progress.length = 0; x.reviews.length = 0; x.appCalls.length = 0; x.appAsks.length = 0;
  const before = x.claude.asked().length;
  await x.flows.handle({ type: 'flow_run', id, via: 'click', from: 'dashboard' });
  await until(() => !x.flows.running.length);
  return x.claude.asked().slice(before);
};
{
  h.shown.length = 0; h.progress.length = 0; h.reviews.length = 0;
  await h.flows.handle({ type: 'flow_run', id, via: 'click', from: 'dashboard' });
  assert.equal(h.last().busy, id, 'the page shows it running');
  await until(() => !h.flows.running.length);
  const f = h.get(id);
  assert.equal(f.lastRun.result, 'ok', JSON.stringify(f.lastRun)); assert.equal(f.runs.length, 1);
  assert.equal(h.reviews.length, 1, 'one card for the change step, never a step card and then the call\'s');
  const card = h.reviews[0];
  assert.deepEqual(card.review, CALL_REVIEW, 'the card shows the exact action in the app');
  assert.equal(card.agent, 'Resumo dos e-mails');
  assert.equal(card.question, 'Flow "Resumo dos e-mails", step 2: Enviar o resumo para mim', 'with the flow and the step');
  assert.deepEqual(h.appAsks, ['yes'], 'the click approves that one call');
  assert.deepEqual(h.appCalls, ['GMAIL_SEND_EMAIL'], 'the call ran once');
  const asked = h.claude.asked();
  assert.match(asked.find((a) => /Step 1 of 2/.test(a)), /Read-only step: do not send/);
  assert.doesNotMatch(asked.find((a) => /Step 2 of 2/.test(a)), /they approved it/, 'Claude is not told the step is already approved');
  assert.equal(asked.filter((a) => /Step \d of 2|All 2 steps are done/.test(a)).length, 3, 'steps + 1 Claude requests');
  assert.deepEqual(h.shown, ['Você tem 3 e-mails novos; o resumo foi enviado.'], 'the result in the conversation');
  assert.deepEqual(h.progress.map((p) => [p.what, p.result, p.approved ?? false]), [['Resumo dos e-mails: step 1 of 2', 'ok', false], ['Resumo dos e-mails: step 2 of 2', 'ok', true]], 'progress in Live');
  assert.equal(h.last().busy, undefined);
  ok('flow_run (click): read step runs with no card; the change step shows ONE card, the exact call with flow and step; the click runs it once; result shown, steps+1 requests');
}
for (const [what, answer] of [['a no', () => false], ['no answer in 2 minutes', () => ({ timedOut: true })], ['no card to be seen', () => ({ refused: 'x' })]]) {
  h.answer = answer;
  const asked = await runOnce();
  const f = h.get(id);
  assert.equal(f.lastRun.result, 'waiting', what); assert.equal(f.lastRun.note, 'Stopped: it needed your approval.');
  assert.equal(f.lastRun.note, NEEDED_APPROVAL);
  assert.equal(h.reviews.length, 1, `${what}: the one card, no other`); assert.deepEqual(h.reviews[0].review, CALL_REVIEW);
  assert.deepEqual(h.appCalls, [], `${what}: nothing was sent`);
  assert.ok(asked.some((a) => /Step 1 of 2/.test(a)) && !asked.some((a) => /All 2 steps/.test(a)), `${what}: the read step ran, the run went no further`);
  assert.deepEqual(h.shown, ['"Resumo dos e-mails" stopped: it needed your approval.']);
  ok(`a change step's card answered with ${what} → the call doesn't run, the run stops, lastRun 'waiting'`);
}
{ // A second call needing approval in the same change step: refused with no card, the run stops 'waiting'.
  h.answer = () => true; stepCalls = (asked) => (/Step 2 of 2/.test(asked) ? [SEND, SEND] : []);
  const asked = await runOnce();
  assert.equal(h.reviews.length, 1, 'no second card'); assert.deepEqual(h.reviews[0].review, CALL_REVIEW);
  assert.deepEqual(h.appCalls, ['GMAIL_SEND_EMAIL'], 'the approved call ran, the second one did not');
  assert.deepEqual(h.appAsks, ['yes', null], 'the click covered the first call only');
  assert.equal(h.get(id).lastRun.result, 'waiting'); assert.equal(h.get(id).lastRun.note, NEEDED_ANOTHER);
  assert.match(NEEDED_ANOTHER, /second approval/);
  assert.ok(!asked.some((a) => /All 2 steps/.test(a)));
  assert.deepEqual(h.shown, ['"Resumo dos e-mails" stopped: a step needed a second approval.']);
  assert.ok(h.logs.some(([k, d]) => k === 'flow_refused' && d.why === 'second_call'));
  ok("a second call needing approval in the same step: refused with no card, nothing more sent, lastRun 'waiting' (needed another approval)");
}
{ // A read-only step whose call needs approval: refused with no card, the run stops 'waiting'.
  stepCalls = (asked) => (/Step 1 of 2/.test(asked) ? [SEND] : []);
  const asked = await runOnce();
  assert.equal(h.reviews.length, 0, 'no card'); assert.deepEqual(h.appCalls, []); assert.deepEqual(h.appAsks, [null]);
  assert.equal(h.get(id).lastRun.result, 'waiting'); assert.equal(h.get(id).lastRun.note, READ_ONLY_CHANGED);
  assert.match(READ_ONLY_CHANGED, /read-only step tried to change something/);
  assert.ok(!asked.some((a) => /Step 2 of 2|All 2 steps/.test(a)), 'the run went no further');
  assert.deepEqual(h.shown, ['"Resumo dos e-mails" stopped: a read-only step tried to change something.']);
  ok("a read-only step's call needing approval: refused with no card, nothing sent, lastRun 'waiting' (tried to change something)");
}
{ // A change step where Claude makes no call needing approval: done with no card.
  stepCalls = (asked) => (/Step 2 of 2/.test(asked) ? [FETCH] : []);
  await runOnce();
  assert.equal(h.reviews.length, 0, 'no card'); assert.deepEqual(h.appCalls, ['GMAIL_FETCH_EMAILS']);
  assert.equal(h.get(id).lastRun.result, 'ok');
  assert.equal(h.progress.find((p) => /step 2 of 2/.test(p.what)).approved, undefined, 'nothing approved: not marked so');
  assert.deepEqual(h.shown, ['Você tem 3 e-mails novos; o resumo foi enviado.']);
  stepCalls = sendInStep2;
  assert.ok(h.get(id).runs.length <= 10);
  ok('a change step with no call needing approval completes with no card');
}
{ // Stop everything mid-run: 'stopped', not 'waiting'.
  let held = null;
  h.answer = (o, signal) => new Promise((res) => { held = o; signal.addEventListener('abort', () => res(false), { once: true }); });
  await h.flows.handle({ type: 'flow_run', id, via: 'click', from: 'dashboard' });
  await until(() => held);
  await h.flows.handle({ type: 'flow_run', id, via: 'click', from: 'dashboard' });
  assert.match(h.last().error, /already running/, 'one run per flow at a time');
  h.flows.stopAll();
  await until(() => !h.flows.running.length);
  assert.equal(h.get(id).lastRun.result, 'stopped'); assert.equal(h.get(id).lastRun.note, 'Stopped by you');
  ok("one run at a time; Stop everything mid-run → lastRun 'stopped'");
}

// ---------- the schedule: due runs, catch-up after sleep, nobody there ----------
{
  h.answer = () => ({ refused: 'no card' }); // nobody at the screen
  const due = h.get(id).schedule.due;
  h.t = due + 1000;
  await h.flows.tick();
  await until(() => !h.flows.running.length);
  assert.equal(h.get(id).lastRun.result, 'waiting', 'nobody there: stopped waiting for their approval');
  assert.equal(h.get(id).schedule.due, new Date(2026, 11, 28 + 7, 8, 0).getTime(), 'on to next Monday');
  const runs = h.get(id).runs.length;
  h.t = new Date(2027, 0, 25, 12, 0).getTime(); // asleep for three Mondays
  await h.flows.tick();
  await until(() => !h.flows.running.length);
  assert.equal(h.get(id).runs.length, Math.min(10, runs + 1), 'one catch-up run, never a stack');
  assert.equal(h.get(id).schedule.due, new Date(2027, 1, 1, 8, 0).getTime(), 'the next Monday still to come');
  assert.ok(h.get(id).runs.length <= 10, 'the last 10 runs only');
  ok('the timer: a due active flow runs (nobody there → waiting), one catch-up after sleep, the next time after now');
}

// ---------- pause, resume (a click), edit → draft ----------
{
  await h.flows.handle({ type: 'flow_pause', id });
  assert.equal(h.get(id).state, 'paused');
  h.t = new Date(2027, 1, 10, 12, 0).getTime();
  await h.flows.tick();
  assert.equal(h.flows.running.length, 0, 'a paused flow never runs on its schedule');
  await h.flows.handle({ type: 'flow_resume', id, via: 'voice', from: 'dashboard' });
  assert.equal(h.get(id).state, 'paused', 'resume needs a click');
  assert.ok(h.logs.some(([k, d]) => k === 'flow_ignored' && d.action === 'resume'));
  await h.flows.handle({ type: 'flow_resume', id, via: 'click', from: 'dashboard' });
  assert.equal(h.get(id).state, 'active');
  assert.equal(h.get(id).schedule.due, new Date(2027, 1, 15, 8, 0).getTime(), 'resumed: from the next Monday still to come');
  ok('pause stops the schedule; resume only with a click, from the next time still to come');
}
{
  const before = h.get(id);
  await h.flows.handle({ type: 'flow_edit', id, title: 'Resumo da manhã', steps: [{ id: before.steps[0].id, text: before.steps[0].text }, { text: 'Ler a agenda de hoje' }] });
  const f = h.get(id);
  assert.equal(f.state, 'draft', 'edited: a draft again'); assert.equal(f.approvedAt, null);
  assert.equal(f.title, 'Resumo da manhã');
  assert.deepEqual(f.steps.map((s) => [s.text, s.change]), [['Ler meus e-mails não lidos', false], ['Ler a agenda de hoje', true]], 'a new step changes something until Claude plans it again (in doubt)');
  assert.deepEqual(f.estimate, { steps: 2, changes: 1, claudeRequests: 3, minutes: 2, apps: ['Gmail'] });
  assert.equal(h.timers.length, 0, 'a draft is off the schedule');
  await h.flows.handle({ type: 'flow_edit', id, schedule: 'todo dia às 7:30' });
  assert.equal(h.get(id).schedule.repeat, 'daily'); assert.ok(h.claude.asked().at(-1).startsWith('Schedule: todo dia às 7:30'));
  await h.flows.handle({ type: 'flow_edit', id, schedule: 'nunca jamais' });
  assert.match(h.last().error, /couldn't understand the time "nunca jamais"/); assert.equal(h.get(id).schedule.repeat, 'daily', 'unchanged');
  await h.flows.handle({ type: 'flow_edit', id, schedule: null });
  assert.equal(h.get(id).schedule, null);
  await h.flows.handle({ type: 'flow_approve', id, via: 'click', from: 'dashboard' });
  assert.equal(h.get(id).state, 'active');
  await h.flows.handle({ type: 'flow_edit', id, steps: [{ text: 'Ler meus e-mails não lidos' }] });
  assert.equal(h.get(id).state, 'draft'); assert.equal(h.get(id).approvedAt, null, 'an approved flow edited needs a new click');
  ok('flow_edit → draft with approvedAt null and a new estimate; the schedule in their words through Claude; a bad one says so');
}

// ---------- the limits ----------
{
  planReply = () => JSON.stringify({ ...PLAN, steps: Array.from({ length: MAX_STEPS + 1 }, (_, i) => ({ text: `Ler item ${i}`, change: false })), schedule: null });
  await h.flows.handle({ type: 'flow_plan', text: 'muitos passos' });
  assert.match(h.last().error, /more than 10 steps/); assert.equal(h.flows.list().length, 1);
  await h.flows.handle({ type: 'flow_edit', id, steps: Array.from({ length: MAX_STEPS + 1 }, (_, i) => ({ text: `passo ${i}` })) });
  assert.match(h.last().error, /more than 10 steps/); assert.equal(h.get(id).steps.length, 1);
  planReply = () => 'Desculpe, não consigo.';
  await h.flows.handle({ type: 'flow_plan', text: 'algo' });
  assert.match(h.last().error, /form Balu can't read/, 'bad JSON: a plain error, no crash'); assert.equal(h.flows.list().length, 1);
  planReply = () => '{"title": "x", "steps": []}';
  await h.flows.handle({ type: 'flow_plan', text: 'algo' });
  assert.match(h.last().error, /form Balu can't read/);
  planReply = () => JSON.stringify({ ...PLAN, schedule: null });
  for (let i = 1; i < MAX_FLOWS; i++) await h.flows.handle({ type: 'flow_plan', text: `fluxo ${i}` });
  assert.equal(h.flows.list().length, MAX_FLOWS); assert.equal(h.last().error, undefined);
  await h.flows.handle({ type: 'flow_plan', text: 'mais um' });
  assert.match(h.last().error, /already 20 flows/); assert.equal(h.flows.list().length, MAX_FLOWS);
  await assert.rejects(h.call('flow_create', { text: 'mais um' }), /already 20 flows/);
  ok('the limits: 10 steps (plan and edit), 20 flows (page and tool); bad JSON or the wrong shape is a plain error');
}

// ---------- flows.json in the data folder ----------
{
  await flushWrites();
  assert.ok(FILE.startsWith(process.env.JARVIS_DATA_DIR), FILE);
  const saved = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  assert.equal(saved.version, 1); assert.equal(saved.flows.length, MAX_FLOWS);
  assert.equal(saved.flows.find((f) => f.id === id).title, 'Resumo da manhã');
  const again = harness();
  assert.deepEqual(again.flows.list().map((f) => f.id), h.flows.list().map((f) => f.id), 'read back after a restart');
  again.flows.send();
  assert.equal(again.last().flows.length, MAX_FLOWS);
  for (const f of again.flows.list()) await again.flows.handle({ type: 'flow_delete', id: f.id });
  await flushWrites();
  assert.deepEqual(JSON.parse(fs.readFileSync(FILE, 'utf8')).flows, []);
  ok('flows.json under JARVIS_DATA_DIR, read back by a new instance; delete removes');
}

// ---------- Claude not signed in: says so, no other model ----------
{
  const s = harness({ route: async () => null });
  s.queryHook = () => { throw new Error('no query without a sign-in'); };
  await s.flows.handle({ type: 'flow_plan', text: 'lê meus e-mails' });
  assert.equal(s.last().error, "Claude isn't connected. Sign in with Claude on the Model page of the Balu panel.");
  assert.equal(s.last().error, SIGNED_OUT); assert.equal(s.flows.list().length, 0); assert.equal(s.last().busy, undefined);
  await assert.rejects(s.call('flow_create', { text: 'lê meus e-mails' }), /Claude isn't connected/);
  assert.equal(s.claude.runs.length, 0, 'no Claude asked, no other model either');
  // An approved flow whose run finds Claude signed out.
  let on = true;
  const r = harness({ route: async () => (on ? signedIn() : null) });
  planReply = () => JSON.stringify({ ...PLAN, schedule: null });
  await r.flows.handle({ type: 'flow_plan', text: 'lê meus e-mails' });
  const fid = r.last().flows[0].id;
  await r.flows.handle({ type: 'flow_approve', id: fid, via: 'click', from: 'dashboard' });
  on = false;
  const before = r.claude.asked().length;
  await r.flows.handle({ type: 'flow_run', id: fid, via: 'click', from: 'dashboard' });
  await until(() => !r.flows.running.length);
  assert.equal(r.get(fid).lastRun.result, 'error'); assert.equal(r.get(fid).lastRun.note, SIGNED_OUT);
  assert.equal(r.claude.asked().length, before, 'nothing asked');
  assert.deepEqual(r.shown, [SIGNED_OUT]);
  await r.flows.handle({ type: 'flow_delete', id: fid });
  ok('Claude signed out: a clear message when planning and running, and no other model steps in');
}

// ---------- the last result, kept for the flow's card ----------
{
  const DAY = 864e5, RESULTS = path.join(DIR, 'flow-results.json');
  let days = 90;
  const g = harness({ keepDays: () => days });
  const onDisk = () => fs.readdirSync(DIR).filter((n) => /^flow/.test(n)).map((n) => fs.readFileSync(path.join(DIR, n), 'utf8')).join('\n');
  let answer = '# Resumo\n- Ana: **reunião** às 10h\n- chave: ghp_abcdefghijklmnopqrstuvwx e sk_4f9a1c7e2b8d4f9a1c7e2b8d4f9a1c7e2b8d4f9a1c7e2b8d, em task_list_with_many_words_here';
  g.claude = fakeClaude((asked) => (/All \d+ steps are done/.test(asked) ? { text: answer } : claudeScript(asked)));
  planReply = () => JSON.stringify({ ...PLAN, schedule: null });
  const make = async () => { await g.flows.handle({ type: 'flow_plan', text: 'lê meus e-mails' }); const fid = g.last().flows.at(-1).id; await g.flows.handle({ type: 'flow_approve', id: fid, via: 'click', from: 'dashboard' }); return fid; };
  const run = async (fid) => { const n = g.get(fid).runs.length; await g.flows.handle({ type: 'flow_run', id: fid, via: 'click', from: 'dashboard' }); await until(() => g.get(fid).runs.length > n && !g.flows.running.length); };
  const a = await make(), b = await make();
  assert.equal(g.get(a).lastResult, null, 'no run yet: no result');
  await run(a);
  const r = g.get(a).lastResult;
  assert.equal(r.at, T0); assert.equal(r.item, 'h1:0', 'where it is in the conversation');
  assert.match(r.text, /^# Resumo\n- Ana: \*\*reunião\*\* às 10h/); assert.ok(!r.text.includes('ghp_abc') && !r.text.includes('sk_4f') && r.text.includes('task_list_with_many_words_here'), 'a key is not kept, as in the History');
  assert.equal(g.last().flows.find((f) => f.id === a).lastResult.text, r.text, 'the page gets it');
  assert.equal(g.get(b).lastResult, null, "another flow's is its own");
  assert.equal(g.get(a).lastRun.text, true);
  ok("a run that went well leaves its result on the flow, with its time, its place in the conversation and no secrets");

  let asking = null;
  g.answer = () => { asking = g.last().flows.find((f) => f.id === a).asking; return false; }; g.t = T0 + 60_000;
  await run(a);
  assert.equal(asking, true, 'while its card is up, the page knows'); assert.equal(g.get(a).asking, undefined);
  assert.equal(g.get(a).lastRun.text, false);
  assert.equal(g.get(a).lastRun.result, 'waiting'); assert.equal(g.get(a).lastResult.at, T0, 'the last one that worked stays');
  g.answer = () => true;
  assert.ok(!(await g.call('flow_list', {})).includes('reunião'), "the model's list says nothing of it");
  assert.ok(!JSON.stringify(g.logs).includes('reunião'), 'nor the logs (they go in the diagnostics file)');
  await flushWrites();
  const again = harness({ keepDays: () => days }); again.t = T0 + DAY;
  assert.equal(again.get(a).lastResult.text, r.text, 'still there after a restart');
  answer = 'x'.repeat(50_000); await run(b);
  assert.ok(g.get(b).lastResult.text.length <= 20_001, 'a huge one is cut');
  ok('a run that stops keeps the last result; never in the model\'s list nor in the logs; read back after a restart; at most 20,000 characters');

  answer = 'segredo do segundo fluxo'; await run(b);
  await g.flows.handle({ type: 'flow_delete', id: b }); await flushWrites();
  assert.ok(!onDisk().includes('segredo do segundo'), 'deleting the flow deletes its result, in the backup too');
  assert.ok(onDisk().includes('reunião'));
  g.t = T0 + 89 * DAY; g.flows.send(); assert.ok(g.get(a).lastResult);
  days = 30; g.flows.send(); await flushWrites();
  assert.equal(g.last().flows.find((f) => f.id === a).lastResult, null, 'older than the History keeps: gone');
  assert.ok(!onDisk().includes('reunião'));
  answer = 'para sempre'; await run(a); days = 0; g.t += 5000 * DAY; g.flows.send();
  assert.equal(g.get(a).lastResult.text, 'para sempre', '"Always" keeps it');
  await g.flows.handle({ type: 'flow_delete', id: a }); await flushWrites();
  { const c = await make(), n = g.shown.length; answer = 'x'; await run(c); assert.ok(g.get(c).lastResult); answer = ' '; await run(c); assert.equal(g.get(c).lastRun.result, 'ok'); assert.equal(g.get(c).lastRun.text, false); assert.equal(g.get(c).lastResult, null, 'finished with no text'); assert.equal(g.shown.length, n + 1, 'no empty message'); await g.flows.handle({ type: 'flow_delete', id: c }); }
  await flushWrites();
  assert.deepEqual(JSON.parse(fs.readFileSync(RESULTS, 'utf8')).results, {});
  ok('deleting the flow, or the History keeping less time, takes the result off the disk');
}

// ---------- nothing goes to Gemini ----------
{
  const src = fs.readFileSync(new URL('../flows.mjs', import.meta.url), 'utf8');
  const imports = [...src.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
  assert.ok(!imports.some((i) => /gemini|livebrain|livecall|live\.mjs|providers|brain\.mjs|agents/.test(i)), `flows.mjs talks to Claude only: ${imports.join(', ')}`);
  assert.ok(imports.includes('./liveclaude.mjs'));
  assert.equal(fetched, 0, 'no network call at all');
  // What a run finds in the apps reaches the conversation only, never the tool's answer (which a Gemini brain reads).
  const g = harness();
  planReply = () => JSON.stringify({ ...PLAN, schedule: null });
  await g.flows.handle({ type: 'flow_plan', text: 'lê meus e-mails' });
  const fid = g.last().flows[0].id;
  await g.flows.handle({ type: 'flow_approve', id: fid, via: 'click', from: 'dashboard' });
  const said = await g.call('flow_run', { id: fid });
  await until(() => !g.flows.running.length);
  assert.ok(!said.includes('e-mails novos')); assert.match(said, /^Started/);
  assert.deepEqual(g.shown, ['Você tem 3 e-mails novos; o resumo foi enviado.']);
  assert.ok(g.claude.runs.every((x) => /^claude-/.test(x.options.model)));
  ok('nothing goes to Gemini: flows.mjs uses Claude only, no network, and app content never goes back through a tool result');
}

closeSpare();
console.log(`\n${passed} passed`);
process.exit(0);
