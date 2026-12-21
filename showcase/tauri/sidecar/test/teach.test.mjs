// Me ensina (teach.mjs): the trigger, stop and next words; only looking and marking while it's on (what acts is
// refused in code); a whole lesson of 3 steps on fake screens; the 10 quiet minutes on a fake clock; and with a Gemini
// brain, Claude (a stubbed Claude Code query) teaches and Gemini (a fake Live socket) never gets the screen.
// No network. Run: JARVIS_LANG=en node test/teach.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';
import { z } from 'zod';
import { closeSpare } from '../claudecode.mjs';
import { createLiveBrain } from '../livebrain.mjs';
import { createLiveCall } from '../livecall.mjs';
import { SLOW_TOOLS } from '../tools.mjs';
import { fakeHands, isDone, killAll, ready, scriptedModel, sidecar } from './scriptedmodel.mjs';
import { TEACH_ASK_MS, TEACH_IDLE_MS, TEACH_REFUSED, TEACH_SYSTEM, createTeach, isTeachNext, isTeachStart, isTeachStop, mentionsScreen, teachNote } from '../teach.mjs';

const until = async (fn, ms = 4000) => {
  const t0 = Date.now();
  while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 5)); }
};
let passed = 0;
const ok = (what) => { passed++; console.log(`ok ${passed} - ${what}`); };

// ---------- the words ----------
for (const t of ['me ensina a fazer uma planilha', 'Me ensina a exportar o PDF', 'me ensine como criar uma pasta', 'Pode me ensinar a mudar o papel de parede?',
  'me mostra como salvar no Drive', 'ME MOSTRE O PASSO A PASSO pra enviar', 'teach me how to rename a file', 'Teach me to make a chart', 'can you show me how to zip this folder?',
  '[seg 21 dez 10:00] me ensina a fazer isso']) assert.ok(isTeachStart(t), t);
for (const t of ['teach me how a jet engine works', 'me ensina como funciona um motor a jato', 'me mostra a tela', 'show me the weather', 'faz uma planilha pra mim', 'me ensina']) assert.ok(!isTeachStart(t), t);
ok('trigger words, pt-BR and English');
for (const t of ['parar', 'Pode parar.', 'chega', 'chega por hoje', 'para', 'cancela', 'stop', 'Stop it', 'ok, enough', 'never mind', 'deixa pra lá']) assert.ok(isTeachStop(t), t);
for (const t of ['para onde eu clico agora?', 'pronto', 'como eu paro a música no app sem fechar tudo de vez agora']) assert.ok(!isTeachStop(t), t);
for (const t of ['pronto', 'Pronto!', 'feito', 'próximo', 'proximo', 'cliquei', 'e agora?', 'done', 'next', 'ok', 'I clicked it']) assert.ok(isTeachNext(t), t);
for (const t of ['parar', 'onde fica o menu de exportar que você falou antes mesmo?']) assert.ok(!isTeachNext(t), t);
ok('stop and next words');
for (const t of ['me ensina a mudar o papel de parede no Mac', 'teach me how to add a filter in Excel', 'me mostra como achar esse botão', 'me ensina a salvar no Drive', 'Me ensina a criar uma PASTA',
  'teach me how to change the settings', 'me ensina a abrir uma nova aba', 'me ensina a usar o Word', 'me ensina a mudar os Ajustes do Sistema', '[seg 21 dez 10:00] me mostra como clicar ali']) assert.ok(mentionsScreen(t), t);
for (const t of ['me ensina a tabuada', 'teach me how to cook rice', 'teach me how to drive', 'me ensina a fazer bolo de cenoura', 'teach me to cook mac and cheese', 'teach me a word in French']) assert.ok(!mentionsScreen(t), t);
ok('screen words: UI words and app names, accents and case; plain words that are app names only capitalised');

// ---------- fake screens and tools ----------
// Three screens of an app, one per look; each picture carries a marker, so it can be traced wherever it goes.
const SCREENS = ['SCREEN-1-menu-Arquivo', 'SCREEN-2-Exportar', 'SCREEN-3-PDF'];
const img = (i) => Buffer.from(`FAKE-JPEG ${SCREENS[i]}`).toString('base64');
const IMGS = SCREENS.map((_, i) => img(i));
function fakeTools() {
  const log = { shots: 0, draws: [], acts: [], cleared: 0 };
  const tools = [
    { name: 'take_screenshot', description: 'Look at the screen.', parameters: z.object({ target: z.string().optional() }),
      execute: async () => { const i = Math.min(log.shots++, SCREENS.length - 1); return { content: [{ type: 'text', text: `Screenshot of the whole screen (${SCREENS[i]}).` }, { type: 'image', mediaType: 'image/jpeg', data: img(i) }] }; } },
    { name: 'draw', description: 'Draw on the screen.', parameters: z.object({ beats: z.array(z.any()).optional(), edit: z.array(z.any()).optional() }),
      execute: async (args) => { log.draws.push(args); const said = (args.beats ?? []).map((b) => `"${b.say}"`).join(' '); return `Drew p${log.draws.length}. On screen now: p${log.draws.length} (${args.beats?.[0]?.marks?.[0]?.kind}). Already said out loud as it drew: ${said} Don't repeat or rephrase any of that in your reply.`; } },
    ...['act_in_app', 'open', 'run_command', 'send_agent', 'use_connection', 'write_file'].map((name) => ({
      name, description: `${name} (acts).`, parameters: z.object({}).passthrough(), execute: async (args) => { log.acts.push(name); return `${name} ran.`; },
    })),
  ];
  return { tools, log, run: (name, args = {}) => tools.find((t) => t.name === name).execute(args, {}) };
}
const ring = (say, text) => ({ beats: [{ say, marks: [{ kind: 'ring', at: { text } }] }] });

{ // ---------- only showing while it's on: a tool that acts is refused, and allowed again after ----------
  const { tools, log, run } = fakeTools();
  const changes = [];
  const teach = createTeach({ onChange: (on, why) => changes.push([on, why]) });
  teach.gate(tools);
  assert.equal(await run('act_in_app', { steps: [] }), 'act_in_app ran.', 'off: it acts as usual');
  assert.equal(teach.start(), true);
  assert.equal(teach.start(), false, 'a second trigger keeps the lesson going');
  for (const name of ['act_in_app', 'open', 'run_command', 'send_agent', 'use_connection', 'write_file']) assert.equal(await run(name, { x: 1 }), TEACH_REFUSED, `${name} refused`);
  assert.deepEqual(log.acts, ['act_in_app'], 'nothing acted while teaching');
  assert.ok((await run('take_screenshot')).content.some((c) => c.type === 'image'), 'looking is allowed');
  assert.match(await run('draw', { beats: [{ say: 'Digita aqui.', marks: [{ kind: 'type', text: 'oi', at: { text: 'Nome' } }] }] }), /only show; you click\. \(Marks only/, 'a draw that types is refused');
  assert.match(await run('draw', { beats: [{ say: 'Abre.', marks: [{ kind: 'button', text: 'Abrir', action: { do: 'open', value: 'https://x.y' } }] }] }), /Marks only/, 'a draw button is refused');
  assert.equal(log.draws.length, 0);
  await run('draw', { beats: [{ say: 'Clique em Arquivo.', wait: 'click', marks: [{ kind: 'target', at: { text: 'Arquivo' } }] }] });
  assert.equal(log.draws.length, 1, 'a plain mark draws');
  assert.equal(log.draws[0].beats[0].wait, undefined, 'without waiting for the click: they say "pronto" instead');
  assert.equal(teach.end('stop'), true);
  assert.equal(teach.end('stop'), false, 'ending twice does nothing');
  assert.equal(await run('act_in_app', { steps: [] }), 'act_in_app ran.', 'after the lesson it acts again');
  assert.deepEqual(changes, [[true, 'start'], [false, 'stop']]);
  ok('acting tools refused while on (draw actions too, waits dropped), allowed after');
}

{ // ---------- a whole lesson, 3 steps, with a brain that isn't Gemini (it looks and marks itself) ----------
  const { tools, log, run } = fakeTools();
  const changes = [];
  const teach = createTeach({ onChange: (on, why) => { changes.push([on, why]); if (!on) log.cleared++; } });
  tools.push(teach.doneTool);
  teach.gate(tools);
  // A fake model: what it would do with each message (it reads the note riding with it).
  const model = async (said) => {
    const note = teachNote(said);
    assert.match(note, /take_screenshot[\s\S]*draw[\s\S]*never click, type or open/);
    const shot = await run('take_screenshot');
    const screen = shot.content[0].text;
    if (/SCREEN-1/.test(screen)) { await run('draw', ring('Clique no menu Arquivo.', 'Arquivo')); return { note, reply: 'Clique no menu Arquivo.' }; }
    if (/SCREEN-2/.test(screen)) {
      assert.match(note, /they did the last step/);
      assert.equal(await run('act_in_app', { steps: [{ do: 'click', text: 'Exportar' }] }), TEACH_REFUSED, 'it tries to click for them: refused');
      await run('draw', { beats: [{ say: 'Agora clique em Exportar.', marks: [{ kind: 'target', at: { text: 'Exportar' } }] }] });
      return { note, reply: 'Agora clique em Exportar.' };
    }
    await run('teach_done');
    return { note, reply: 'Pronto, terminou.' };
  };
  const turn = async (said) => {
    if (teach.on && isTeachStop(said)) { teach.end('stop'); return null; }
    if (isTeachStart(said)) teach.start(); else teach.touch();
    return teach.on ? model(said) : null;
  };
  assert.equal((await turn('me ensina a exportar em PDF')).reply, 'Clique no menu Arquivo.');
  assert.equal(teach.on, true);
  assert.deepEqual(log.draws[0].beats[0].marks, [{ kind: 'ring', at: { text: 'Arquivo' } }], 'a ring on the next thing to click');
  // …it waits: nothing happens until they say so.
  assert.equal(log.shots, 1);
  assert.equal((await turn('pronto')).reply, 'Agora clique em Exportar.');
  assert.equal(log.draws[1].beats[0].marks[0].kind, 'target');
  assert.equal((await turn('próximo')).reply, 'Pronto, terminou.');
  assert.equal(teach.on, false, 'finished: the mode is off');
  assert.equal(log.cleared, 1, 'and the marks are cleared');
  assert.deepEqual(log.acts, [], 'Balu never acted');
  assert.deepEqual(changes, [[true, 'start'], [false, 'done']]);
  assert.equal(await turn('pronto'), null, 'after it ends, "pronto" is just a message');
  assert.match(await run('teach_done'), /not on/);
  // Stopping in the middle (the screen is back at the first step).
  log.shots = 0;
  assert.equal((await turn('teach me how to export a PDF')).reply, 'Clique no menu Arquivo.');
  assert.equal(teach.on, true);
  assert.equal(await turn('chega'), null);
  assert.equal(teach.on, false);
  assert.deepEqual(changes.at(-1), [false, 'stop']);
  ok('a 3-step lesson: ring, wait, target, done; marks cleared; stop words');
}

{ // ---------- 10 quiet minutes, on a fake clock ----------
  let now = 0;
  const timers = new Map();
  let seq = 0;
  const setTimer = (fn, ms) => { const id = ++seq; timers.set(id, { at: now + ms, fn }); return id; };
  const clearTimer = (id) => timers.delete(id);
  const tick = (ms) => { now += ms; for (const [id, t] of [...timers]) if (t.at <= now) { timers.delete(id); t.fn(); } };
  const changes = [];
  const teach = createTeach({ setTimer, clearTimer, onChange: (on, why) => changes.push([on, why]) });
  assert.equal(TEACH_IDLE_MS, 10 * 60_000);
  teach.start();
  tick(9 * 60_000);
  assert.equal(teach.on, true, 'still on after 9 minutes');
  teach.touch(); // "pronto"
  tick(9 * 60_000);
  assert.equal(teach.on, true, 'a "pronto" starts the 10 minutes again');
  tick(60_000 + 1);
  assert.equal(teach.on, false, 'ten quiet minutes end it');
  assert.deepEqual(changes, [[true, 'start'], [false, 'timeout']]);
  assert.equal(timers.size, 0, 'no timer left behind');
  teach.start(); teach.end('esc');
  assert.equal(timers.size, 0, 'ending clears its timer');
  ok('the 10-minute timeout (fake clock)');
}

{ // ---------- no screen words: ask first; a yes starts it with the original request, a no answers it normally ----------
  let now = 0;
  const timers = new Map();
  let seq = 0;
  const setTimer = (fn, ms) => { const id = ++seq; timers.set(id, { at: now + ms, fn }); return id; };
  const clearTimer = (id) => timers.delete(id);
  const tick = (ms) => { now += ms; for (const [id, t] of [...timers]) if (t.at <= now) { timers.delete(id); t.fn(); } };
  const changes = [];
  const teach = createTeach({ setTimer, clearTimer, onChange: (on, why) => changes.push([on, why]) });
  assert.equal(TEACH_ASK_MS, 2 * 60_000);
  // "me ensina a tabuada": asks, the mode stays off.
  assert.equal(teach.heard('me ensina a tabuada'), null, 'asks first');
  assert.equal(teach.on, false);
  assert.equal(teach.pending, 'me ensina a tabuada');
  // "sim": on, with the original request.
  assert.equal(teach.heard('sim'), 'me ensina a tabuada', 'the original request comes back');
  assert.equal(teach.on, true);
  assert.equal(teach.pending, null);
  teach.end('stop');
  for (const yes of ['Sim!', 'pode', 'quero', 'Claro', 'ok', 'yes', 'yes please']) {
    assert.equal(teach.heard('teach me how to cook rice'), null);
    assert.equal(teach.heard(yes), 'teach me how to cook rice', yes);
    assert.equal(teach.on, true, yes);
    teach.end('stop');
  }
  // "não": off, and the original request goes to the normal path.
  assert.equal(teach.heard('me ensina a tabuada'), null);
  assert.equal(teach.heard('não'), 'me ensina a tabuada', 'a no answers the original request');
  assert.equal(teach.on, false);
  assert.equal(teach.pending, null);
  for (const no of ['no', 'Não, só me explica', 'sim, mas depois', 'quero não', 'agora não']) {
    teach.heard('me ensina a tabuada');
    assert.notEqual(teach.heard(no), null, no);
    assert.equal(teach.on, false, no);
  }
  // Something else: the question is dropped and the new message is handled as it is.
  assert.equal(teach.heard('me ensina a tabuada'), null);
  assert.equal(teach.heard('qual a previsão do tempo?'), 'qual a previsão do tempo?');
  assert.equal(teach.pending, null);
  assert.equal(teach.heard('sim'), 'sim', 'a later yes is just a message');
  assert.equal(teach.on, false);
  // Two minutes without an answer: dropped.
  assert.equal(teach.heard('me ensina a tabuada'), null);
  tick(TEACH_ASK_MS - 1);
  assert.equal(teach.pending, 'me ensina a tabuada', 'still waiting just before 2 minutes');
  tick(1);
  assert.equal(teach.pending, null, '2 minutes: dropped');
  assert.equal(teach.heard('sim'), 'sim');
  assert.equal(teach.on, false);
  // Esc (or stop, pause) drops it too.
  teach.heard('me ensina a tabuada');
  teach.end('esc');
  assert.equal(teach.pending, null);
  assert.equal(teach.heard('sim'), 'sim');
  assert.equal(teach.on, false);
  // With screen words it starts straight away.
  for (const t of ['me ensina a mudar o papel de parede no Mac', 'teach me how to add a filter in Excel', 'me mostra como achar esse botão']) {
    assert.equal(teach.heard(t), t, t);
    assert.equal(teach.on, true, t);
    assert.equal(teach.pending, null);
    teach.end('stop');
  }
  // While it's on, another "me ensina…" keeps the lesson going.
  teach.heard('me ensina a criar uma pasta');
  assert.equal(teach.heard('me ensina a tabuada'), 'me ensina a tabuada');
  assert.equal(teach.on, true);
  teach.end('stop');
  assert.equal(timers.size, 0, 'no timer left behind');
  assert.ok(changes.every(([, why]) => ['start', 'stop', 'esc'].includes(why)));
  ok('no screen words: asks; yes starts with the original request, no answers it normally, else/2 min/Esc drop it');
}

// ---------- Claude Code, stubbed: a scripted query that calls tools through the app's MCP bridge ----------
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
        const { calls = [], text = '' } = plan(asked, runs.reduce((n, r) => n + r.asked.length, 0));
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
  return { runs, query, all: () => runs.flatMap((r) => r.results) };
}
const route = async () => ({ executable: '/bin/claude', env: { HOME: '/tmp/nobody' } });
// Claude's lesson on the fake screens: look, then a ring (step 1), a target (step 2), then teach_done.
const lesson = (asked, n) => {
  if (/SAY-NOTHING/.test(asked)) return { calls: [['take_screenshot', { target: 'front' }], ['draw', ring('Clique em Salvar.', 'Salvar')]], text: '' };
  if (n === 1) return { calls: [['take_screenshot', { target: 'front' }], ['draw', ring('Clique no menu Arquivo.', 'Arquivo')]], text: 'Clique no menu Arquivo.' };
  if (n === 2) return { calls: [['take_screenshot', { target: 'front' }], ['act_in_app', { steps: [] }], ['draw', { beats: [{ say: 'Agora clique em Exportar.', wait: 'click', marks: [{ kind: 'target', at: { text: 'Exportar' } }] }] }]], text: 'Agora clique em Exportar.' };
  return { calls: [['take_screenshot', { target: 'front' }], ['teach_done', {}]], text: 'Pronto, terminou.' };
};

{ // ---------- Gemini as the chat model: Claude teaches (Classic's teachClassic path, teach.ask) ----------
  const { tools, log } = fakeTools();
  const claude = fakeClaude(lesson);
  const changes = [];
  const teach = createTeach({ geminiNow: () => true, claude: { route, cwd: '/tmp', query: claude.query, startup: async () => null }, onChange: (on, why) => changes.push([on, why]) });
  tools.push(teach.doneTool);
  teach.gate(tools);
  teach.start();
  // Gemini itself gets nothing while it's on, not even a look.
  assert.match(await tools.find((t) => t.name === 'take_screenshot').execute({}, {}), /only show; you click\.[\s\S]*teach_me/);
  assert.equal(log.shots, 0, 'Gemini never took a screenshot');
  assert.equal(await teach.ask('me ensina a exportar em PDF'), 'Clique no menu Arquivo.');
  assert.equal(teach.drew, true);
  const opts = claude.runs[0].options;
  assert.equal(opts.systemPrompt?.prompt, TEACH_SYSTEM, 'on the teaching brief');
  assert.deepEqual(opts.allowedTools.sort(), ['mcp__gg__draw', 'mcp__gg__take_screenshot', 'mcp__gg__teach_done'], 'Claude has only looking, marking and teach_done');
  assert.ok(claude.all()[0].content.some((c) => c.type === 'image' && c.data === IMGS[0]), 'Claude saw the screen');
  assert.match(claude.all()[1].content[0].text, /Drew p1[\s\S]*Now reply with just that step's sentence\.$/, "draw's note about lines said out loud is left out");
  assert.doesNotMatch(claude.all()[1].content[0].text, /Already said/);
  assert.equal(await teach.ask('pronto'), 'Agora clique em Exportar.');
  assert.match(claude.runs.flatMap((r) => r.asked).at(-1), /pronto\n\(They did the last step: look again and mark the next one\.\)/);
  const step2 = claude.all().slice(2);
  assert.ok(step2[0].content.some((c) => c.type === 'image' && c.data === IMGS[1]));
  assert.ok(step2.find((r) => r.name === 'act_in_app').isError, "act_in_app isn't one of Claude's tools here");
  assert.equal(log.acts.length, 0, 'nothing acted');
  assert.equal(log.draws[1].beats[0].wait, undefined, 'no wait');
  assert.equal(await teach.ask('pronto'), 'Pronto, terminou.');
  assert.equal(teach.on, false);
  assert.deepEqual(changes, [[true, 'start'], [false, 'done']]);
  // Drew the step and wrote nothing after it: the step's sentence is the answer (not "Claude didn't answer").
  teach.start();
  assert.equal(await teach.ask('SAY-NOTHING me ensina a salvar'), 'Clique em Salvar.');
  teach.end('stop');
  assert.match(TEACH_SYSTEM, /never click, type, open[\s\S]*teach_done[\s\S]*Brazilian Portuguese/);
  ok('Gemini chat model: Claude looks and marks, 3 steps, teach_done; Gemini gets no screen');
}

{ // ---------- Claude isn't signed in: a plain error, and nothing else teaches ----------
  const { tools, log } = fakeTools();
  let opened = 0;
  const teach = createTeach({ geminiNow: () => true, claude: { route: async () => null, cwd: '/tmp', onSignedOut: () => opened++, query: () => { throw new Error('no query without a sign-in'); }, startup: async () => null } });
  teach.gate(tools);
  teach.start();
  const err = await teach.ask('me ensina a exportar').then(() => null, (e) => e);
  assert.ok(err && teach.signedOut(err), 'says Claude is not signed in');
  assert.equal(opened, 1, 'the Model page opens');
  assert.equal(log.shots, 0, 'no screenshot was taken');
  ok('Claude off: a plain "not signed in", no fallback');
}

{ // ---------- a Live call: Gemini hands each step to Claude and never gets a screen ----------
  const toGemini = [], sessions = [];
  const connect = async (params) => {
    toGemini.push({ setup: { model: params.model, config: params.config } });
    const s = { sendRealtimeInput: (m) => toGemini.push({ realtime: m }), sendClientContent: (m) => toGemini.push({ content: m }), sendToolResponse: (m) => toGemini.push({ tool: m }), close() {}, params, server: (m) => params.callbacks.onmessage(m) };
    sessions.push(s);
    return s;
  };
  const { tools, log } = fakeTools();
  const claude = fakeClaude(lesson), shown = [];
  let callOpen = false, signedIn = true;
  const teach = createTeach({ geminiNow: () => callOpen, claude: { route: async () => (signedIn ? route() : null), cwd: '/tmp', query: claude.query, startup: async () => null }, show: (t) => shown.push(t) });
  tools.push(teach.doneTool);
  teach.gate(tools);
  const liveTools = [teach.liveTool];
  teach.gate(liveTools);
  const call = createLiveCall({
    makeBrain: async (emit) => { callOpen = true; return createLiveBrain({ emit, connect, key: 'k', tools: () => [...tools, ...liveTools], system: () => 'You are Balu.', speechLang: 'pt-BR' }); },
    ui: () => {}, send: () => {}, ask: async () => null, toClassic: () => {},
  });
  await call.toggle();
  await until(() => sessions.length === 1);
  const s = () => sessions.at(-1);
  const replies = () => toGemini.filter((m) => m.tool).flatMap((m) => m.tool.functionResponses);
  const reply = async (id) => { await until(() => replies().some((r) => r.id === id)); return replies().find((r) => r.id === id); };
  const decls = Object.fromEntries(s().params.config.tools[0].functionDeclarations.map((d) => [d.name, d.behavior]));
  assert.ok(SLOW_TOOLS.has('teach_me'));
  assert.equal(decls.teach_me, 'NON_BLOCKING', "teach_me doesn't block the call");

  // No screen words: Gemini is told to ask first, and nothing starts or looks.
  s().server({ toolCall: { functionCalls: [{ id: 'g0', name: 'teach_me', args: { request: 'me ensina a exportar em PDF' } }] } });
  assert.match((await reply('g0')).response.output, /Quer que eu te mostre na tela\?[\s\S]*confirmed: true/);
  assert.equal(teach.on, false, 'not without their yes');
  assert.equal(claude.runs.length, 0, 'Claude was not asked');
  assert.equal(log.shots, 0);
  s().server({ toolCall: { functionCalls: [{ id: 'g1', name: 'teach_me', args: { request: 'me ensina a exportar em PDF', confirmed: true } }] } });
  const r1 = await reply('g1');
  assert.equal(teach.on, true);
  assert.match(r1.response.output, /marked on their screen[\s\S]*don't guess it/, 'Gemini hears only that it is on the screen');
  assert.deepEqual(shown, ['Clique no menu Arquivo.'], "Claude's step goes on screen");
  // Gemini trying to look or act by itself while teaching: refused, no picture taken.
  s().server({ toolCall: { functionCalls: [{ id: 'g2', name: 'take_screenshot', args: {} }, { id: 'g3', name: 'act_in_app', args: {} }] } });
  for (const id of ['g2', 'g3']) assert.match(JSON.stringify((await reply(id)).response), /only show; you click/);
  s().server({ toolCall: { functionCalls: [{ id: 'g4', name: 'teach_me', args: { request: 'pronto' } }] } });
  await reply('g4');
  assert.deepEqual(shown.at(-1), 'Agora clique em Exportar.');
  assert.equal(log.shots, 2, 'only Claude looked, once per step');
  assert.equal(log.acts.length, 0);
  // Stop by voice.
  s().server({ toolCall: { functionCalls: [{ id: 'g5', name: 'teach_me', args: { request: 'para' } }] } });
  assert.match((await reply('g5')).response.output, /ended/);
  assert.equal(teach.on, false);
  // Claude signed out: a plain line for Gemini to say, the mode ends, Gemini still gets no screen.
  signedIn = false;
  s().server({ toolCall: { functionCalls: [{ id: 'g6', name: 'teach_me', args: { request: 'teach me how to export a PDF in Word' } }] } });
  assert.match((await reply('g6')).response.output, /needs Claude[\s\S]*isn't signed in[\s\S]*Don't look at their screen yourself/);
  assert.equal(teach.on, false);
  assert.equal(log.shots, 2);

  const all = JSON.stringify(toGemini);
  for (const b of IMGS) assert.ok(!all.includes(b), 'no screen image bytes ever reached Gemini');
  for (const sc of SCREENS) assert.ok(!all.includes(sc), "nor the screenshot's text");
  assert.ok(!all.includes('Clique no menu Arquivo') && !all.includes('Agora clique em Exportar'), "nor Claude's step (it came from the screen)");
  assert.ok(!toGemini.some((m) => m.realtime?.video || m.realtime?.media), 'no picture frames at all');
  call.hangUp('test');
  ok('Live call: teach_me to Claude, Gemini refused, no image bytes to Gemini, Claude off says so');
}

{ // ---------- the status chip says Teaching while it's on (live-status.js, shared by the overlay, panel, dashboard) ----------
  const { window, document } = parseHTML('<html><head></head><body><div id="chip"></div></body></html>');
  const c = vm.createContext({ window, document });
  vm.runInContext(fs.readFileSync(new URL('../../../jarvis/live-status.js', import.meta.url), 'utf8'), c);
  const el = document.getElementById('chip'), pt = { 'Teaching§status': 'Ensinando', 'Listening§status': 'Ouvindo' };
  window.BaluLive.renderStatus(el, { state: 'listening', teaching: true, since: 1 }, (k) => pt[k] ?? k);
  assert.equal(el.textContent, 'Ensinando');
  assert.ok(el.classList.contains('is-teaching') && !el.classList.contains('is-listening'));
  assert.equal(el.dataset.state, 'listening', 'the state itself is unchanged (the mic button still reads it)');
  window.BaluLive.renderStatus(el, { state: 'controlling', teaching: true, since: 1 }, (k) => pt[k] ?? k);
  assert.equal(el.textContent, 'Controlling the Mac', 'working the Mac still shows first');
  window.BaluLive.renderStatus(el, { state: 'listening', since: 2 }, (k) => pt[k] ?? k);
  assert.equal(el.textContent, 'Ouvindo');
  assert.ok(!el.classList.contains('is-teaching'));
  ok('the status chip says Ensinando / Teaching');
}

{ // ---------- the real sidecar (sidekick.mjs), a scripted model that isn't Gemini and a fake hands helper ----------
  const model = await scriptedModel();
  const isTeachStatus = (on) => (m) => m.type === 'ui' && m.msg?.kind === 'status' && !!m.msg.status?.teaching === on;
  const said = (re) => (m) => m.type === 'ui' && m.msg?.kind === 'say' && re.test(m.msg.text ?? '');
  try {
    const hands = fakeHands(fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-teach-'))));
    const s = await sidecar({ settings: { allowActions: true, skipAllow: true }, env: { JARVIS_HANDS: hands.file }, prefix: 'jarvis-teach-' });
    await ready(s, model.baseUrl);
    // "Me ensina…": the mode starts (the chip says Teaching) and the model's click is refused, in code.
    model.queue('t1', 'act_in_app', { target: 'WhatsApp', steps: [{ do: 'click', text: 'Ana' }] });
    let from = s.out.length;
    s.send({ type: 'voice', text: 'me ensina a mandar mensagem pra Ana no WhatsApp [[t1]]' });
    await s.next(isTeachStatus(true), 'the status says teaching', from);
    await s.next(isDone, 'the reply', from, 30000);
    assert.equal(model.resultFor('t1'), TEACH_REFUSED, 'act_in_app refused while teaching');
    assert.ok(!hands.calls().some((c) => c[0] === 'act'), 'nothing was clicked');
    // "parar": it ends, and acting works again.
    from = s.out.length;
    s.send({ type: 'voice', text: 'parar' });
    await s.next(said(/stopped teaching/), 'it says it stopped', from);
    await s.next(isTeachStatus(false), 'the status is back', from);
    model.queue('t2', 'act_in_app', { target: 'WhatsApp', steps: [{ do: 'click', text: 'Ana' }] });
    from = s.out.length;
    s.send({ type: 'voice', text: 'clica na Ana [[t2]]' });
    await s.next(isDone, 'the reply', from, 30000);
    assert.notEqual(model.resultFor('t2'), TEACH_REFUSED, 'after the lesson it acts again');
    assert.ok(hands.calls().some((c) => c[0] === 'act'), 'the click reached the helper');
    // No screen words: it asks first; "sim" starts it with the original request, "não" answers that normally.
    model.queue('t3', 'act_in_app', { target: 'WhatsApp', steps: [{ do: 'click', text: 'Ana' }] });
    from = s.out.length;
    s.send({ type: 'voice', text: 'me ensina a tabuada [[t3]]' });
    await s.next(said(/^Want me to show you on the screen\?$/), 'it asks first', from);
    assert.ok(!s.out.slice(from).some(isTeachStatus(true)), 'the mode is not on yet');
    assert.equal(model.resultFor('t3'), undefined, 'the model was not asked yet');
    from = s.out.length;
    s.send({ type: 'voice', text: 'sim' });
    await s.next(isTeachStatus(true), 'the yes starts it', from);
    await s.next(isDone, 'the reply', from, 30000);
    assert.equal(model.resultFor('t3'), TEACH_REFUSED, 'the original request, in the mode');
    from = s.out.length;
    s.send({ type: 'voice', text: 'parar' });
    await s.next(isTeachStatus(false), 'stopped', from);
    model.queue('t4', 'act_in_app', { target: 'WhatsApp', steps: [{ do: 'click', text: 'Ana' }] });
    from = s.out.length;
    s.send({ type: 'voice', text: 'me ensina a tabuada [[t4]]' });
    await s.next(said(/^Want me to show you on the screen\?$/), 'it asks again', from);
    from = s.out.length;
    s.send({ type: 'voice', text: 'não' });
    await s.next(isDone, 'the reply', from, 30000);
    assert.ok(!s.out.slice(from).some(isTeachStatus(true)), 'the mode stayed off');
    assert.ok(model.resultFor('t4') && model.resultFor('t4') !== TEACH_REFUSED, 'the original request went the normal way');
    s.child.kill();

    // Gemini answering and Claude not signed in: a plain line, and the mode ends (nothing else teaches).
    const g = await sidecar({ settings: { provider: 'gemini', model: 'gemini-2.5-flash' }, prefix: 'jarvis-teach-g-' });
    g.send({ type: 'ui_ready' });
    await g.next((m) => m.type === 'mic_pause' && m.on === false, 'started');
    from = g.out.length;
    g.send({ type: 'voice', text: 'me ensina a exportar em PDF no Word' });
    const e = await g.next((m) => m.type === 'ui' && m.msg?.kind === 'agent' && m.msg.e?.type === 'error', 'the error', from, 30000);
    assert.equal(e.msg.e.message, 'Teach me needs Claude connected.');
    await g.next(isTeachStatus(false), 'the mode ended', from);
    g.child.kill();
    ok('the real sidecar: refused while teaching, "parar" ends it, Gemini without Claude says so');
  } finally { killAll(); model.close(); }
}

closeSpare();
console.log(`teach: ${passed} passed`);
