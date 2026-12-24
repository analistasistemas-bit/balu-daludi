// At Gemini's usage limit: the voice of the replies and a Live call each say so in one line on screen, with buttons
// that work, never aloud; the reply's text is all there; the words fit what Google said (a limit, or maybe no credit),
// with the seconds only when Google gives them and never for the day's allowance; one line per episode, an answer to every try; and Classic is offered
// only with an AI connected, and changes only on that click.
// The real sidecar with a made-up key and a stand-in for Google (livefake.mjs). No network. Run: node test/gemini-limit.test.mjs [words]
import assert from 'node:assert/strict';
import { check, finish, liveApp, until } from './liveapp.mjs';
import { settle } from './scriptedmodel.mjs';

const { limitOf } = await import('../gemini.mjs');
const VOICE = 'Gemini reached its usage limit and my voice stopped. I keep answering in writing.';
const VOICE_MAYBE = 'Gemini reached its usage limit or ran out of credit and my voice stopped. I keep answering in writing.';
const LIVE = 'Gemini reached its usage limit and the Live call stopped. You can go on in writing or in Classic mode.';
const LIVE_MAYBE = 'Gemini reached its usage limit or ran out of credit and the Live call stopped. You can go on in writing or in Classic mode.';
const exhausted = (message, details = []) => JSON.stringify({ error: { code: 429, message, status: 'RESOURCE_EXHAUSTED', details } });
const PER_MINUTE = exhausted('You exceeded your current quota. Quota exceeded for metric: generate_content_free_tier_requests, limit: 10. Please retry in 33.2s.', [{ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier' }, { '@type': 'RetryInfo', retryDelay: '33s' }]);
// As Google words it: the day's allowance gone still comes with a wait of a few seconds.
const violated = (...ids) => exhausted('You exceeded your current quota, please check your plan and billing details. Quota exceeded for metric: generate_content_free_tier_requests, limit: 20. Please retry in 33.2s.', [{ '@type': 'QuotaFailure', violations: ids.map((quotaId) => ({ quotaId })) }, { '@type': 'RetryInfo', retryDelay: '33s' }]);
const DAY_ID = 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', MINUTE_ID = 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier';
const DAY = violated(DAY_ID), BOTH = violated(MINUTE_ID, DAY_ID), UNKNOWN = violated('GenerateRequestsPerProjectPerModel-FreeTier');
const VOICE_DAY = 'Gemini reached its limit for the day and my voice stopped. I keep answering in writing.';
const LIVE_DAY = 'Gemini reached its limit for the day and the Live call stopped. You can go on in writing or in Classic mode.';
const VAGUE = exhausted('You exceeded your current quota, please check your plan and billing details.');
const isText = (m) => m.type === 'ui' && m.msg?.kind === 'agent' && m.msg.e?.type === 'text', isDone = (m) => m.type === 'ui' && m.msg?.kind === 'agent' && m.msg.e?.type === 'done';
const sound = (m) => m.type === 'ui' && m.msg?.kind === 'speech' && !!m.msg.pcm;
const alone = async (a, from, n = 1) => { await settle(500); assert.equal(a.strips(from).length, n, 'one line'); };
/** A request, answered in writing whatever the voice does. */
const reply = async (a, text = 'oi') => { const from = a.mark(); a.say(text); await a.next(isDone, 'the reply', from, 20000); assert.match(a.s.out.slice(from).filter(isText).map((m) => m.msg.e.text).join(''), /Okay\./, 'its text'); return from; };

await check('what Google says tells a limit from "a limit or no credit", and how long only when it says', async () => {
  assert.deepEqual(limitOf(PER_MINUTE, 429), { sure: true, secs: 33 });
  assert.deepEqual(limitOf(VAGUE, 429), { sure: false, secs: null });
  assert.deepEqual(limitOf('{}', 429, '12'), { sure: true, secs: 12 });
  assert.deepEqual(limitOf('{}', 429), { sure: false, secs: null });
  assert.deepEqual(limitOf('Your prepaid credits are depleted'), { sure: false, secs: null });
  for (const [s, code] of [['API key not valid', 400], ['socket hang up', null], ['internal', 500], ['', null]]) assert.equal(limitOf(s, code), null, s);
});

await check("the day's allowance: no seconds, also with the minute's gone or a retry-after; a period not named is not the day's", async () => {
  const day = { sure: true, secs: null, day: true };
  for (const s of [DAY, BOTH, violated(DAY_ID, MINUTE_ID), 'Quota exceeded for quota metric generate_requests_per_model_per_day']) assert.deepEqual(limitOf(s, 429, '33'), day, s);
  assert.deepEqual(limitOf(`got status: 429 Too Many Requests. ${JSON.stringify(DAY)}`), day, 'inside another message');
  for (const s of [violated(MINUTE_ID), UNKNOWN]) assert.deepEqual(limitOf(s, 429), { sure: true, secs: 33 }, s);
  assert.deepEqual(limitOf('no more for today', 429), { sure: false, secs: null });
});

// ---------- the voice of the replies ----------
// What each says, in the voice and in the call: the day's never gives a time, also on Try again; the minute's keeps its seconds.
const KINDS = [['the day', DAY, 'day'], ['the day and the minute', BOTH, 'day'], ['the minute', violated(MINUTE_ID), 'secs'], ['a period not named', UNKNOWN, 'secs']];
for (const [name, body, is] of KINDS) await check(`the voice, ${name}: what it says, and again on Try again`, async () => {
  const a = await liveApp(), said = is === 'day' ? VOICE_DAY : `${VOICE} Try again in 33 seconds.`; a.mute({ status: 429, body });
  let from = a.mark(); a.say('oi'); let s = await a.strip(from, 20000); await a.next(isDone, 'the reply', from, 20000); await settle(300);
  for (let i = 0; i < 2; i++) { assert.deepEqual([s.text, s.choices], [said, ['Try again', 'Change the voice']]); from = a.mark(); a.press(s, 0); s = await a.strip(from); }
});
for (const [name, body, is] of KINDS) await check(`a Live call, ${name}: what it says, and again on Try again`, async () => {
  const a = await liveApp(), said = is === 'day' ? LIVE_DAY : `${LIVE} Try again in 33 seconds.`; a.refuse(`got status: 429 Too Many Requests. ${body}`);
  let from = a.mark(); a.s.send({ type: 'live_toggle' }); let s = await a.strip(from);
  for (let i = 0; i < 2; i++) { assert.deepEqual([s.text, s.choices], [said, ['Use Classic', 'Try again']]); from = a.mark(); a.press(s, 1); s = await a.strip(from); }
});
await check("the day's in a call with no AI, and on resuming; and one second is one second", async () => {
  let a = await liveApp({ ai: false }); a.refuse(DAY);
  let from = a.mark(); a.s.send({ type: 'live_toggle' }); assert.equal((await a.strip(from)).text, 'Gemini reached its limit for the day and the Live call stopped.');
  a = await liveApp(); await a.tap(); a.s.send({ type: 'mic_pause_toggle', via: 'hotkey' }); await settle(200); a.refuse(DAY);
  from = a.mark(); a.s.send({ type: 'mic_pause_toggle', via: 'hotkey' }); const s = await a.strip(from);
  assert.equal(s.text, 'I am listening again, but the call did not open: Gemini reached its limit for the day.');
  a.refuse(DAY.replace('PerDay', 'PerMinute').replace('33s', '1s')); from = a.mark(); a.press(s, 1); assert.match((await a.strip(from)).text, / Try again in 1 second\.$/);
});
await check('the voice at the limit: the text is all there, one line within 2 s, not aloud, and one per episode', async () => {
  const a = await liveApp(); a.mute({ status: 429, body: VAGUE });
  let from = a.mark(); const t = Date.now(); a.say('oi');
  const s = await a.strip(from, 20000), wrote = a.s.out.slice(from).findIndex(isText);
  assert.ok(wrote >= 0 || Date.now() - t < 2000, 'with the reply');
  assert.deepEqual([s.text, s.choices], [VOICE_MAYBE, ['Try again', 'Change the voice']]);
  await a.next(isDone, 'the reply', from, 20000); assert.match(a.s.out.slice(from).filter(isText).map((m) => m.msg.e.text).join(''), /Okay\./);
  a.none(sound, 'no sound', from); a.none((m) => m.type === 'ui' && m.msg?.kind === 'say', 'said nowhere else', from);
  from = await reply(a, 'e agora'); from = await reply(a, 'mais uma'); await alone(a, from, 0);
});
await check('how long after the voice was refused the line is there: under 2 s', async () => {
  const a = await liveApp(); a.mute({ status: 429, body: VAGUE });
  const from = a.mark(); a.say('oi'); await until(() => a.voiced().some((x) => !x.ok), 'Google\'s refusal', 20000);
  const t = Date.now(); await a.strip(from, 2000); assert.ok(Date.now() - t < 2000);
});
await check('Try again: at the limit still, it says so again; over, the same reply is spoken; and a later limit is a new episode', async () => {
  const a = await liveApp(); a.mute({ status: 429, body: PER_MINUTE });
  let from = a.mark(); a.say('oi'); let s = await a.strip(from, 20000); assert.equal(s.text, `${VOICE} Try again in 33 seconds.`);
  await a.next(isDone, 'the reply', from, 20000); await settle(300);
  for (let i = 0; i < 2; i++) { from = a.mark(); a.press(s, 0); s = await a.strip(from); assert.equal(s.text, `${VOICE} Try again in 33 seconds.`); await alone(a, from); }
  a.mute(null); from = a.mark(); a.press(s, 0); await a.next(sound, 'the reply, aloud', from); await alone(a, from, 0);
  a.mute({ status: 429, body: '{}', headers: { 'retry-after': '7' } });
  from = a.mark(); a.say('outra'); assert.equal((await a.strip(from, 20000)).text, `${VOICE} Try again in 7 seconds.`);
});
await check('the voice back by itself: the line goes', async () => {
  const a = await liveApp(); a.mute({ status: 429, body: VAGUE });
  let from = a.mark(); a.say('oi'); const s = await a.strip(from, 20000); await a.next(isDone, 'the reply', from, 20000);
  a.mute(null); from = a.mark(); a.say('de novo'); await a.next(sound, 'spoken', from, 20000);
  await a.next((m) => m.type === 'ui' && m.msg?.kind === 'strip' && m.msg.gone && m.msg.id === s.id, 'the line gone', from);
});
await check('Change the voice opens the Speaking page', async () => {
  const a = await liveApp(); a.mute({ status: 429, body: VAGUE });
  let from = a.mark(); a.say('oi'); const s = await a.strip(from, 20000);
  from = a.mark(); a.press(s, 1); await a.next((m) => m.type === 'panel_show', 'the panel', from);
  a.s.send({ type: 'panel_open' }); const p = await a.next((m) => m.type === 'panel' && m.msg?.state?.tab, 'its page', from); assert.equal(p.msg.state.tab, 'speaking');
});

// ---------- the Live call ----------
await check('a Live call Google closed at the limit: one line, nothing aloud, no card, and the mode stays', async () => {
  const a = await liveApp(); await a.tap(); const from = a.mark(), t = Date.now();
  a.drop('You exceeded your current quota, please check your plan and billing details.');
  const s = await a.strip(from, 2000); assert.ok(Date.now() - t < 2000);
  assert.deepEqual([s.text, s.choices], [LIVE_MAYBE, ['Use Classic', 'Try again']]);
  await alone(a, from); a.none((m) => m.type === 'ui' && ['ask', 'said', 'speech'].includes(m.msg?.kind) && !m.msg.stop, 'only that line', from);
  assert.deepEqual(a.s.out.slice(from).filter((m) => m.type === 'live_capture').at(-1), { type: 'live_capture', on: false }, 'the call mic stops');
  assert.equal(a.settings().voiceMode, 'live');
  await reply(a, 'escrevendo');
});
await check('refused as it opens: every try is answered, by the button or the keys, with the seconds Google gives', async () => {
  const a = await liveApp(); a.refuse(`got status: 429 Too Many Requests. ${PER_MINUTE}`);
  let from = a.mark(); a.s.send({ type: 'live_toggle' }); let s = await a.strip(from); assert.equal(s.text, `${LIVE} Try again in 33 seconds.`);
  for (let i = 0; i < 2; i++) { from = a.mark(); a.press(s, 1); s = await a.strip(from); await alone(a, from); }
  from = a.mark(); a.s.send({ type: 'live_toggle' }); s = await a.strip(from); await alone(a, from);
  assert.equal(a.opened(), 0);
  a.refuse(null); from = a.mark(); a.press(s, 1); await a.next((m) => a.isLive(m, 'listening'), 'the call', from);
});
await check('Use Classic: the mode changes on that click alone, says how to go back, and nothing opens the mic', async () => {
  const a = await liveApp(); a.refuse(VAGUE);
  let from = a.mark(); a.s.send({ type: 'live_toggle' }); const s = await a.strip(from);
  a.s.send({ type: 'answer', id: s.id, text: 0, from: 'overlay' }); await settle(500); assert.equal(a.settings().voiceMode, 'live', 'not without a click');
  from = a.mark(); a.s.send({ type: 'live_toggle' }); const q = await a.strip(from);
  from = a.mark(); a.press(q, 0); const back = await a.strip(from);
  assert.deepEqual([back.text, back.choices], ['I switched to Classic. To go back, open Speaking, Voice mode.', []]);
  await settle(500); assert.equal(a.settings().voiceMode, 'classic'); a.none((m) => m.type === 'live_capture' && m.on, 'no mic', from);
  assert.ok(a.s.out.slice(from).some((m) => m.type === 'voice_config' && m.live === false), 'the voice helper is told');
});
await check('no AI connected: Classic is not offered nor named', async () => {
  const a = await liveApp({ ai: false }); a.refuse(VAGUE);
  let from = a.mark(); a.s.send({ type: 'live_toggle' }); let s = await a.strip(from);
  assert.deepEqual([s.text, s.choices], ['Gemini reached its usage limit or ran out of credit and the Live call stopped.', ['Try again']]);
  a.refuse(PER_MINUTE); from = a.mark(); a.press(s, 0); s = await a.strip(from);
  assert.deepEqual([s.text, s.choices], ['Gemini reached its usage limit and the Live call stopped. Try again in 33 seconds.', ['Try again']]);
});
await check('resuming into the limit: listening is back, and why the call did not open', async () => {
  const a = await liveApp(); await a.tap(); a.s.send({ type: 'mic_pause_toggle', via: 'hotkey' }); await settle(200); a.refuse(PER_MINUTE);
  const from = a.mark(); a.s.send({ type: 'mic_pause_toggle', via: 'hotkey' }); const s = await a.strip(from);
  assert.deepEqual([s.text, s.choices], ['I am listening again, but the call did not open: Gemini reached its usage limit. Try again in 33 seconds.', ['Use Classic', 'Try again']]);
  await alone(a, from);
});
await finish('gemini-limit');
