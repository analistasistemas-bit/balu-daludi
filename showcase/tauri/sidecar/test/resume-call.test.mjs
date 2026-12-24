// Listening paused with a Live call open (or tried to talk while it was) and then back on: the call opens again and
// answers with no other tap. With none to open, a line says what is left to do, with a button that opens it. And the
// ways the mic must NOT come on by itself. Then the voice helper crashing with a call open: it comes back once, or says so.
// The real sidecar with a made-up key and a stand-in for Google (livefake.mjs). No network, no mic. Run: node test/resume-call.test.mjs [words]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { finish, liveApp, check, only, until } from './liveapp.mjs';
import { settle } from './scriptedmodel.mjs';

const EN = {
  back: 'I am listening again. Go ahead.', live: (k) => `I am listening again. To talk, tap ${k}.`, classic: (k) => `I am listening again. Hold ${k} and speak.`,
  no: 'I am listening again, but the call did not open: ',
};
const WAYS = { 'the shortcut': (a) => a.s.send({ type: 'mic_pause_toggle', via: 'hotkey' }), 'the panel': (a) => a.s.send({ type: 'menu', id: 'micpause', from: 'panel' }), 'the big window': (a) => a.s.send({ type: 'mic_pause_toggle', via: 'dashboard' }) };
const pause = async (a) => { const from = a.mark(); a.s.send({ type: 'mic_pause_toggle', via: 'hotkey' }); await a.next((m) => m.type === 'mic_pause' && m.on, 'paused', from); };
const mic = (a, from) => a.s.out.slice(from).filter((m) => m.type === 'live_capture' && m.on);
/** Nothing opened the mic or a call since then. */
const quiet = async (a, from, ms = 700) => { const n = a.opened(); await settle(ms); assert.equal(a.opened(), n, 'no call was opened'); assert.deepEqual(mic(a, from), [], 'the mic stayed off'); };
/** The call is open, listening, and Google's answer comes through. */
const answers = async (a, from) => {
  const l = await a.next((m) => a.isLive(m, 'listening'), 'the call listening', from);
  await until(() => mic(a, from).length === 1, 'the call mic on');
  a.hear('que horas são'); a.answer('São nove horas.');
  await a.next((m) => m.type === 'ui' && m.msg?.kind === 'live' && m.msg.heard === 'que horas são', 'their words', from);
  return l;
};

for (const [name, go] of Object.entries(WAYS)) await check(`a call open at the pause, resumed by ${name}: it opens again and answers, no other tap`, async () => {
  const a = await liveApp(); await a.tap(); await pause(a);
  let from = a.mark(); await quiet(a, from, 300);
  from = a.mark(); go(a);
  const l = await answers(a, from);
  assert.ok(l.msg.hint.startsWith(`${EN.back} Tap `), l.msg.hint); assert.equal(l.msg.hello, EN.back);
  assert.deepEqual(a.strips(from), [], 'nothing else to do'); a.none((m) => m.type === 'ui' && m.msg?.kind === 'said', 'not said aloud into the open mic', from);
  assert.equal(a.opened(), 2);
  a.s.send({ type: 'live_hangup' }); await a.next((m) => a.isLive(m, 'closed'), 'hung up', from);
  from = a.mark(); await a.tap(); assert.equal((await a.next((m) => a.isLive(m, 'listening'), 'listening', from)).msg.hello, undefined, 'a call of their own starts as ever');
});
await check('tried to talk while paused, then Resume in the notice: the call opens; and with the notice ignored, by the shortcut', async () => {
  const a = await liveApp(); await pause(a);
  let from = a.mark(); a.s.send({ type: 'live_toggle' });
  const q = await a.next((m) => m.type === 'ui' && m.msg?.kind === 'ask' && /^Listening is paused/.test(m.msg.placeholder), 'the notice', from);
  await quiet(a, from, 300);
  a.s.send({ type: 'answer', id: q.msg.id, text: 'yes', via: 'click', from: 'overlay' }); await answers(a, from);
  a.s.send({ type: 'live_hangup' }); await pause(a);
  from = a.mark(); a.s.send({ type: 'live_toggle' });
  const p = await a.next((m) => m.type === 'ui' && m.msg?.kind === 'ask', 'the notice again', from);
  a.s.send({ type: 'answer', id: p.msg.id, text: 'no', via: 'click', from: 'overlay' }); await quiet(a, from, 300);
  from = a.mark(); WAYS['the shortcut'](a); await answers(a, from);
});
await check('paused with no call open: resuming opens nothing and says what is left, and its button opens the call', async () => {
  const a = await liveApp(); await a.voiceReady(); await pause(a);
  let from = a.mark(); WAYS['the shortcut'](a);
  const s = await a.strip(from);
  assert.match(s.text, /^I am listening again\. To talk, tap .+\.$/); assert.deepEqual(s.choices, ['Talk now']);
  await quiet(a, from);
  // Its line said aloud holds the wake word, before the mic is let go, until it is over.
  const out = a.s.out.slice(from), hold = out.findIndex((m) => m.type === 'wake_hold' && m.on), off = out.findIndex((m) => m.type === 'mic_pause' && !m.on), said = out.find((m) => m.type === 'ui' && m.msg?.kind === 'said');
  assert.ok(said?.msg.speech, 'spoken, as replies are'); assert.ok(hold >= 0 && hold < off, `held (${hold}) before the mic (${off})`);
  assert.ok(!out.some((m) => m.type === 'wake_hold' && !m.on), 'still held while it is being said');
  a.s.send({ type: 'reply_said' }); await a.next((m) => m.type === 'wake_hold' && !m.on, 'let go once said', from);
  from = a.mark(); a.press(s, 0); await answers(a, from);
});
await check('replies in text only: the same line, never spoken', async () => {
  const a = await liveApp({ settings: { replies: 'text' } }); await pause(a);
  const from = a.mark(); WAYS['the panel'](a); await a.strip(from); await settle(400);
  a.none((m) => m.type === 'ui' && ['said', 'speech'].includes(m.msg?.kind), 'no sound', from);
});
await check('Classic: it says to hold the keys and speak, and nothing opens', async () => {
  const a = await liveApp({ settings: { voiceMode: 'classic', voice: true } }); await pause(a);
  const from = a.mark(); WAYS['the shortcut'](a);
  const s = await a.strip(from);
  assert.match(s.text, /^I am listening again\. Hold .+ and speak\.$/); assert.deepEqual(s.choices, []);
  await quiet(a, from);
});
await check('no talk keys: the Live line is short with its button, and Classic points at Shortcuts', async () => {
  for (const [settings, text, buttons] of [[{}, 'I am listening again.', ['Talk now']], [{ voiceMode: 'classic', voice: true }, 'I am listening again. Pick the keys in Shortcuts.', []]]) {
    const a = await liveApp({ settings: { keys: { talk: '' }, ...settings } }); await pause(a);
    const from = a.mark(); WAYS['the shortcut'](a); const s = await a.strip(from);
    assert.deepEqual([s.text, s.choices], [text, buttons]);
  }
});

// ---------- never by itself ----------
const NEVER = {
  'hung up while paused': async (a) => { a.s.send({ type: 'live_hangup' }); },
  'stopped everything (Esc twice) while paused': async (a) => { a.s.send({ type: 'stop_all', via: 'esc2' }); },
  'the voice mode changed and changed back': async (a) => { a.s.send({ type: 'menu', id: 'voicemode_classic', from: 'panel' }); a.s.send({ type: 'menu', id: 'voicemode_live', from: 'panel' }); },
  'the computer slept': async (a) => { a.s.send({ type: 'system_sleep' }); },
};
for (const [name, f] of Object.entries(NEVER)) await check(`a call open at the pause, then ${name}: resuming opens no call`, async () => {
  const a = await liveApp(); await a.tap(); await pause(a); await f(a); await settle(300);
  const from = a.mark(); WAYS['the shortcut'](a); assert.deepEqual((await a.strip(from)).choices, ['Talk now']); await quiet(a, from);
});
await check('Esc twice in a call pauses listening: resuming opens no call', async () => {
  const a = await liveApp(); await a.tap(); let from = a.mark();
  a.s.send({ type: 'stop_all', via: 'esc2' }); await a.next((m) => m.type === 'mic_pause' && m.on, 'paused by the stop', from);
  from = a.mark(); WAYS['the shortcut'](a); await a.strip(from); await quiet(a, from);
});
await check('paused for too long (half an hour; short here): resuming opens no call', async () => {
  const a = await liveApp({ env: { JARVIS_RESUME_CALL_MS: '500' } }); await a.tap(); await pause(a); await settle(700);
  const from = a.mark(); WAYS['the shortcut'](a); await a.strip(from); await quiet(a, from);
});
await check('the app restarted while paused, and a resume nobody made: no call, no mic', async () => {
  const a = await liveApp(); await a.tap(); await pause(a);
  const b = await a.again(); let from = b.mark(); await quiet(b, 0);
  WAYS['the shortcut'](b); await b.strip(from); await quiet(b, from);
  const c = await liveApp(); await c.tap(); await pause(c);
  from = c.mark(); c.s.send({ type: 'mic_pause_toggle', via: 'timer' }); await c.next((m) => m.type === 'mic_pause' && !m.on, 'on again', from);
  await quiet(c, from); assert.deepEqual(c.strips(from), []);
});
await check('the line\'s button: only a real click on the screen\'s own line, once, and never one of mine in an app', async () => {
  const a = await liveApp(); await pause(a);
  const from = a.mark(); WAYS['the shortcut'](a); const s = await a.strip(from);
  const bad = [{ text: 'yes', via: 'click', from: 'overlay' }, { text: '0', via: 'click', from: 'overlay' }, { text: 7, via: 'click', from: 'overlay' }, { text: 0, from: 'overlay' }, { text: 0, via: 'click', from: 'dashboard' }];
  for (const [i, m] of bad.entries()) {
    const at = i ? a.mark() : from; let q = s;
    if (i) { await pause(a); WAYS['the shortcut'](a); q = await a.strip(at); }
    a.s.send({ type: 'answer', id: q.id, ...m }); await quiet(a, at, 200);
  }
  const at = a.mark(); a.press(s, 0); await quiet(a, at, 200); // an old line
});
await check('the call that did not open says why, with Try again, which answers every time', async () => {
  const a = await liveApp(); await a.tap(); await pause(a); a.refuse('fetch failed');
  let from = a.mark(); WAYS['the shortcut'](a); let s = await a.strip(from);
  assert.equal(s.text, `${EN.no}I could not reach Gemini.`); assert.deepEqual(s.choices, ['Try again']);
  from = a.mark(); a.press(s, 0); s = await a.strip(from); assert.equal(s.text, `${EN.no}I could not reach Gemini.`);
  a.refuse(null); from = a.mark(); a.press(s, 0); await answers(a, from);
});

// ---------- the voice helper crashed ----------
await check('the voice helper restarted with a call open: the call comes back by itself, once, and then it says so with a button', async () => {
  const a = await liveApp(); await a.tap();
  let from = a.mark(); a.s.send({ type: 'voice_ready' });
  const l = await answers(a, from); assert.equal(l.msg.hello, 'The call dropped and is back. Go ahead.'); assert.equal(a.opened(), 2);
  from = a.mark(); a.s.send({ type: 'voice_ready' });
  const s = await a.strip(from); assert.deepEqual([s.text, s.choices], ['The Live call dropped.', ['Try again']]);
  await quiet(a, from);
  from = a.mark(); a.press(s, 0); await answers(a, from);
});
await check('the voice helper restarted with no call open, after hanging up, paused, or in Classic: nothing opens', async () => {
  const a = await liveApp(); let from = a.mark(); a.s.send({ type: 'voice_ready' }); await quiet(a, from, 400); assert.deepEqual(a.strips(from), []);
  await a.tap(); a.s.send({ type: 'live_hangup' }); await settle(200);
  from = a.mark(); a.s.send({ type: 'voice_ready' }); await quiet(a, from, 400);
  await a.tap(); from = a.mark(); a.s.send({ type: 'mic_pause_toggle', via: 'hotkey' }); a.s.send({ type: 'voice_ready' }); await quiet(a, from, 400);
  // Paused as the call was coming back: it is not open any more, and resuming opens it, since it was theirs.
  from = a.mark(); WAYS['the shortcut'](a); await answers(a, from);
  from = a.mark(); a.s.send({ type: 'voice_ready' }); a.s.send({ type: 'live_hangup' }); await settle(500); a.s.send({ type: 'voice_ready' }); const n = a.opened(); await settle(400); assert.equal(a.opened(), n, 'hung up as it came back: it stays so');
});
await finish('resume-call');
