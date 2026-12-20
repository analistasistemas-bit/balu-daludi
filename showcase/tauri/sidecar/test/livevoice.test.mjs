// What's actually heard in a Live call: the real Live brain and call (livecall.mjs) feeding the real player
// (jarvis/voice-out.js) on a fake audio clock, with a fake Gemini. A noise that stops her locally without Gemini's
// `interrupted` may only hold her voice for a moment: the rest of the reply still plays (a reply once came as text
// only). A real interruption stops her at once and none of the old audio plays after it. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { z } from 'zod';
import { createLiveBrain } from '../livebrain.mjs';
import { createLiveCall, keepLiveVoice } from '../livecall.mjs';

const noop = () => {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 2000) => {
  const t0 = Date.now();
  while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await sleep(5); }
};
const SRC = fs.readFileSync(new URL('../../../jarvis/voice-out.js', import.meta.url), 'utf8');
const CONFIRM = 40; // ms, instead of the real wait

// The overlay's player with its own clock. heard(n): seconds of chunk n that were audible up to now.
function speaker() {
  const clock = { t: 0 }, played = [];
  class AudioContext {
    constructor() { this.state = 'running'; this.destination = {}; }
    get currentTime() { return clock.t; }
    resume() { return Promise.resolve(); }
    createGain() { return { gain: { value: 1, cancelScheduledValues: noop, setValueAtTime: noop, linearRampToValueAtTime: noop }, connect: noop }; }
    createAnalyser() { return { connect: noop, getFloatTimeDomainData: noop }; }
    createBuffer(_c, n, rate) { const d = new Float32Array(n); return { duration: n / rate, getChannelData: () => d }; }
    createBufferSource() {
      const me = { connect: noop, start(at, off = 0) { played.push(me); me.at = at; me.to = at + me.buffer.duration - off; me.n = Math.round(me.buffer.getChannelData()[0] * 32768); }, stop(at) { me.to = Math.min(me.to, Math.max(me.at, at)); } };
      return me;
    }
  }
  const window = { Jarvis: {} };
  vm.runInNewContext(SRC, { window, AudioContext, Float32Array, Math, Set, Map, setTimeout, atob });
  const heard = (n) => played.filter((s) => s.n === n).reduce((sum, s) => sum + Math.max(0, Math.min(s.to, clock.t) - s.at), 0);
  return { out: window.Jarvis.voiceOut, clock, heard };
}
// n: the chunk's number, readable from its first sample; half a second of her voice.
const her = (n) => {
  const b = Buffer.alloc(24000); b.writeInt16LE(n, 0);
  return { serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: b.toString('base64') } }] } } };
};
const frame = (level) => {
  const b = Buffer.alloc(336 * 2);
  for (let i = 0; i < 336; i++) b.writeInt16LE(Math.round(Math.sin(i / 3) * level * 32767), i * 2);
  return b.toString('base64');
};
const noise = (call) => { for (let i = 0; i < 8; i++) call.pcm(frame(0.3)); }; // 168 ms over the threshold

async function setup() {
  const sockets = [], logs = [], sp = speaker();
  let answer;
  const tool = { name: 'ask_claude', description: 'x', parameters: z.object({ question: z.string() }), execute: () => new Promise((r) => { answer = r; }) };
  const connect = async (params) => {
    const s = { sent: [], sendRealtimeInput: noop, sendToolResponse: (m) => s.sent.push(m), close: noop, server: (m) => params.callbacks.onmessage(m) };
    sockets.push(s);
    return s;
  };
  const call = createLiveCall({
    makeBrain: async (emit) => createLiveBrain({ emit, connect, key: 'k', tools: [tool], system: () => 'x' }),
    ui: (m) => { if (m.kind === 'speech') sp.out.handle(m); }, send: noop, ask: async () => null, toClassic: noop,
    log: (kind, data) => logs.push({ kind, ...data }), cutIn: { rms: 0.04, holdMs: 150, confirmMs: CONFIRM }, now: () => sp.clock.t * 1000,
  });
  const open = async () => { const n = sockets.length; await call.toggle(); await until(() => sockets.length > n); return sockets.at(-1); };
  return { call, open, logs, ...sp, claudeSays: (text) => answer(text) };
}

{ // A noise during "one sec", no `interrupted`, then Claude's answer in the same turn: the answer is heard, whole.
  const { call, open, clock, heard, claudeSays, logs } = await setup();
  const s = await open();
  s.server(her(1)); s.server(her(2)); // the beat: 1 s
  s.server({ toolCall: { functionCalls: [{ id: 't1', name: 'ask_claude', args: { question: 'q' } }] } });
  clock.t = 0.3;
  noise(call);
  const before = heard(1);
  clock.t = 0.5;
  assert.ok(heard(1) <= before + 0.06, 'she goes quiet at once');
  await sleep(CONFIRM * 2);
  claudeSays('the answer');
  await until(() => s.sent.length);
  clock.t = 2.5;
  s.server(her(3)); s.server(her(4)); s.server({ serverContent: { turnComplete: true } });
  clock.t = 6;
  assert.ok(heard(3) > 0.49 && heard(4) > 0.49, `the answer was muted: heard ${heard(3)} s and ${heard(4)} s of 0.5 s each`);
  assert.ok(heard(1) + heard(2) > 0.9, 'and the beat goes on from where it stopped');
  // Logged with levels and times only.
  const cut = logs.find((l) => l.kind === 'live_cut'), end = logs.find((l) => l.kind === 'live_cut_end');
  assert.ok(cut.rms > 0.04);
  assert.equal(end.how, 'timeout');
  call.hangUp();
  const total = logs.find((l) => l.kind === 'live_end');
  assert.deepEqual([total.cuts, total.cutsConfirmed, total.droppedChunks], [1, 0, 0]);
}

{ // The whole reply already in the player when the noise comes (Gemini sends faster than it's spoken): nothing is lost.
  const { call, open, clock, heard } = await setup();
  const s = await open();
  for (const n of [1, 2, 3, 4]) s.server(her(n));
  s.server(her(5));
  clock.t = 0.4;
  noise(call);
  s.server({ serverContent: { turnComplete: true } }); // her turn ends while she's held
  await sleep(CONFIRM * 2);
  clock.t = 9;
  for (const n of [2, 3, 4, 5]) assert.ok(heard(n) > 0.49, `chunk ${n} was lost`);
  call.hangUp();
}

{ // A cut in one call doesn't mute the same-numbered reply of the next call.
  const { call, open, clock, heard } = await setup();
  let s = await open();
  s.server(her(1));
  clock.t = 0.3;
  noise(call);
  s.server({ serverContent: { interrupted: true } });
  call.hangUp();
  clock.t = 5;
  s = await open();
  s.server(her(7)); s.server(her(8));
  clock.t = 8;
  assert.ok(heard(7) > 0.49 && heard(8) > 0.49, 'the first reply of the next call was muted');
  call.hangUp();
}

{ // A real interruption: quiet at once, and none of the old audio after Gemini's `interrupted`; her next reply plays.
  const { call, open, clock, heard, logs } = await setup();
  const s = await open();
  s.server(her(1)); s.server(her(2));
  clock.t = 0.3;
  noise(call);
  const before = heard(1);
  s.server(her(3)); // still on its way when he cut in
  clock.t = 0.6;
  s.server({ serverContent: { interrupted: true } });
  await sleep(CONFIRM * 2); // the wait must not bring the old reply back
  s.server(her(4));
  clock.t = 5;
  assert.ok(heard(1) <= before + 0.06 && heard(2) === 0 && heard(3) === 0, 'no leftovers of the old reply');
  assert.ok(heard(4) > 0.49, 'the next reply plays');
  const end = logs.find((l) => l.kind === 'live_cut_end');
  assert.deepEqual([end.how, end.ms], ['interrupted', 300]);
  call.hangUp();
  const total = logs.find((l) => l.kind === 'live_end');
  assert.deepEqual([total.cuts, total.cutsConfirmed, total.droppedChunks], [1, 1, 1]);
}

{ // `interrupted` after the wait, or with no local cut at all, still stops her at once.
  for (const late of [true, false]) {
    const { call, open, clock, heard, logs } = await setup();
    const s = await open();
    for (const n of [1, 2, 3]) s.server(her(n));
    clock.t = 0.3;
    if (late) { noise(call); await sleep(CONFIRM * 2); }
    clock.t = 0.5;
    const before = heard(1) + heard(2) + heard(3);
    s.server({ serverContent: { interrupted: true } });
    clock.t = 5;
    assert.ok(heard(1) + heard(2) + heard(3) <= before + 0.06, `stopped (late: ${late})`);
    assert.equal(logs.find((l) => l.kind === 'live_interrupted').sinceCutMs, late ? 200 : null);
    call.hangUp();
  }
}

{ // One false alarm per reply: noise that goes on doesn't keep stopping her; Gemini decides for the rest of it.
  const { call, open, clock, heard, logs } = await setup();
  const s = await open();
  s.server(her(1)); s.server(her(2));
  clock.t = 0.2;
  noise(call); await sleep(CONFIRM * 2);
  noise(call); noise(call);
  clock.t = 5;
  assert.ok(heard(2) > 0.49);
  assert.equal(logs.filter((l) => l.kind === 'live_cut').length, 1);
  call.hangUp();
}

{ // Hanging up while she's held: nothing plays afterwards.
  const { call, open, clock, heard } = await setup();
  const s = await open();
  s.server(her(1)); s.server(her(2));
  clock.t = 0.2;
  noise(call);
  const before = heard(1);
  call.hangUp();
  await sleep(CONFIRM * 2);
  clock.t = 5;
  assert.ok(heard(1) <= before + 0.06 && heard(2) === 0);
}

{ // Classic's speaker stopping itself (a reminder comes up) doesn't throw away what she still has to say in a call.
  let open = true;
  const got = [], send = keepLiveVoice(() => open, (m) => got.push(m));
  send({ kind: 'speech', stop: true });
  assert.deepEqual(got, []);
  open = false;
  send({ kind: 'speech', stop: true }); send({ kind: 'speech', id: 'a', pcm: 'AAAA' });
  assert.equal(got.length, 2);
}

{ // The player says when it can't play (a suspended or stuck audio output), once per reply, and reports each reply's end.
  const { out, clock } = speaker();
  const got = [];
  out.report = (e) => got.push(e);
  out.watchMs = 10;
  const b = Buffer.alloc(24000).toString('base64');
  out.handle({ id: 'live-0', rate: 24000, pcm: b }); out.handle({ id: 'live-0', rate: 24000, pcm: b });
  await sleep(40); // the clock stands still: no sound is coming out
  assert.deepEqual(got.map((e) => [e.event, e.id, e.state]), [['stalled', 'live-0', 'running']]);
  clock.t = 1;
  out.handle({ id: 'live-1', rate: 24000, pcm: '%' }); // not audio: reported, not thrown
  assert.equal(got.at(-1).event, 'error');
}
console.log('live voice tests passed');
process.exit(0);
