// ElevenLabs' voice (elevenlabs.mjs) on its own and in the speaker: the request, the order, what is never read out loud,
// the standard voices, stopping half way, and every refusal as one of our own reasons, against the made-up service in
// elevenfake.mjs. No network. Run: node test/elevenlabs.test.mjs
import assert from 'node:assert/strict';
import { ELEVEN_API, ELEVEN_MODEL, ELEVEN_RATE, ElevenVoice, elevenAccount, elevenText, elevenWhy, plain } from '../elevenlabs.mjs';
import { PROVIDERS, createSpeaker } from '../speaker.mjs';
import { VOICE_CUES } from '../speech.mjs';
import { ELDRIN, GEORGE, REFUSED, THEIRS, VOICES, elevenServer } from './elevenfake.mjs';

const KEY = 'made-up-eleven-key-0123456789';
const settle = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, what) => { for (const end = Date.now() + 10000; Date.now() < end; await settle(5)) if (await f()) return; assert.fail(`timed out: ${what}`); };
const f = await elevenServer({ key: KEY });
const fetchImpl = (url, init) => { assert.ok(url.startsWith(`${ELEVEN_API}/`)); return fetch(url.replace(ELEVEN_API, f.url), init); };
const reset = (o = {}) => { Object.assign(f, { list: null, speak: null, voices: VOICES, page: undefined, asked: 0, spoken: [] }, o); };
/** A reply's voice, and what it hands on. */
const run = (o = {}) => {
  const got = { bytes: [], ended: 0, errors: [] };
  const v = new ElevenVoice({ key: KEY, voice: 'voiceCaio02', model: ELEVEN_MODEL, fetchImpl, onAudio: (a) => got.bytes.push(a.length), onEnd: () => got.ended++, onError: (e) => got.errors.push(e), ...o }).open();
  return { v, got, over: () => until(() => got.ended || got.errors.length, 'the voice to finish') };
};

// Every voice cue is taken out: this model would read them. A draft's own brackets stay.
for (const c of [...VOICE_CUES.sounds, ...VOICE_CUES.effects]) assert.equal(plain(`Well, [${c}] yes.`), 'Well, yes.', c);
assert.equal(plain('[warm] Hello there.'), 'Hello there.');
assert.equal(plain('[quietly proud] Done.'), 'Done.');
assert.equal(plain('[warm]'), '');
assert.equal(plain('Dear [Landlord Name], hello.'), 'Dear [Landlord Name], hello.');

{ // The request, and the audio: whole samples, in the order said, two sentences asked at a time.
  reset(); const { v, got, over } = run();
  v.say('[warm] One.'); v.say('[sighing]'); v.say('Two, [laughing] and more.'); v.say('Three.'); v.end(); await over();
  assert.deepEqual(got.errors, []); assert.equal(got.ended, 1);
  assert.deepEqual(f.spoken.map((s) => s.text), ['One.', 'Two, and more.', 'Three.'], 'a lone cue is not even asked');
  assert.deepEqual([...new Set(f.spoken.map((s) => `${s.voice} ${s.format} ${s.model_id}`))], [`voiceCaio02 pcm_${ELEVEN_RATE} ${ELEVEN_MODEL}`]);
  assert.ok(got.bytes.every((n) => n % 2 === 0), 'never half a sample');
  assert.equal(got.bytes.reduce((a, b) => a + b, 0), 3 * 9600, 'and nothing lost');
  assert.deepEqual(f.errors, []);
}
{ // Two at a time at most; stopping closes them, asks nothing more and says nothing.
  reset({ speak: 'endless' }); const { v, got } = run();
  for (const x of ['One.', 'Two.', 'Three.', 'Four.']) v.say(x);
  await until(() => f.open === 2 && got.bytes.length, 'two of them speaking'); await settle(50);
  assert.equal(f.spoken.length, 2);
  v.abort(); await until(() => f.open === 0, 'both closed');
  const n = got.bytes.length; await settle(80);
  assert.deepEqual([f.spoken.length, got.bytes.length, got.ended, got.errors.length], [2, n, 0, 0]);
}

// Each refusal as the documentation shows it: its reason, and a sentence with none of the service's words or numbers.
const why = { key: 'key', permission: 'permission', credit: 'credit', quota: 'credit', busy: 'busy', paid: 'paid', voice: 'voice', unusual: 'unusual', refused: 'refused', other: 'other' };
for (const [name, [status, body]] of Object.entries(REFUSED)) {
  assert.equal(elevenWhy(status, JSON.stringify(body)), why[name], name);
  reset({ speak: name }); const { v, got, over } = run(); v.say('One.'); v.say('Two.'); v.end(); await over(); await settle(20);
  assert.equal(got.errors.length, 1, `${name}: said once`); assert.equal(got.errors[0].why, why[name]); assert.equal(got.ended, 0);
  assert.doesNotMatch(elevenText(got.errors[0].why), THEIRS); assert.doesNotMatch(got.errors[0].message, new RegExp(`${KEY}|credits|Invalid|do not`), 'nor in the log');
}
for (const [status, body, is] of [
  [401, '{"detail":{"code":"detected_unusual_activity","message":"Free users are blocked here"}}', 'unusual'], [403, '{"detail":{"status":"detected_unusual_activity"}}', 'unusual'],
  ...['invalid_api_key', 'missing_api_key', 'invalid_authorization_header'].map((c) => [401, JSON.stringify({ detail: { code: c } }), 'key']), [401, '{"detail":{"message":"x"}}', 'key'], [401, '{"detail":{"status":"new_one"}}', 'refused'],
  [401, '', 'key'], [401, '<html>', 'key'], [402, '{}', 'credit'], [429, 'null', 'busy'], [500, '{"detail":"x"}', 'other'], [422, '{"detail":[{"loc":["body"],"msg":"x","type":"y"}]}', 'other'],
  [401, '{"detail":{"status":"missing_permissions","message":"x"}}', 'permission'],
  [429, '{"detail":{"status":"too_many_concurrent_requests","message":"x"}}', 'busy'],
  [403, '{"detail":{"code":"subscription_required","message":"x"}}', 'paid'],
  [402, '{"detail":{"code":"paid_plan_required","message":"Free users cannot use library voices via the API."}}', 'paid'],
]) assert.equal(elevenWhy(status, body), is, `${status} ${body}`);
{ // No connection, and one that drops.
  reset({ speak: 'network' }); const { v, got, over } = run(); v.say('One.'); v.end(); await over(); assert.equal(got.errors[0].why, 'network');
}
{ // No audio for too long.
  reset({ speak: 'endless' }); const { v, got, over } = run({ audioTimeout: 60 }); v.say('One.'); v.end(); await over(); assert.deepEqual([got.errors[0].why, got.errors[0].heard], ['other', true]);
}
{ // With no voice of the account: one they keep, then the older default; the one that worked is kept for the reply.
  reset({ speak: (id) => (id === ELDRIN ? 'paid' : null) }); const { v, got, over } = run({ voice: null }); v.say('One.'); await until(() => got.bytes.length, 'the voice'); v.say('Two.'); v.end(); await over();
  assert.deepEqual([got.errors.length, f.spoken.map((s) => s.voice)], [0, [ELDRIN, GEORGE, GEORGE]]);
  reset({ speak: (id) => (id === ELDRIN ? 'paid' : 'voice') }); const b = run({ voice: null }); b.v.say('One.'); b.v.end(); await b.over(); assert.deepEqual([b.got.errors.length, b.got.errors[0].why, f.spoken.map((s) => s.voice)], [1, 'standard', [ELDRIN, GEORGE]], 'neither: each asked once, and that is why');
  reset({ speak: 'credit' }); const c = run({ voice: null }); c.v.say('One.'); c.v.end(); await c.over(); assert.deepEqual([c.got.errors[0].why, f.spoken.length], ['credit', 1], 'no credit: not tried twice');
}

// The account: all its voices, page by page; may not see them; or why not.
reset({ page: 1 }); assert.deepEqual(await elevenAccount(KEY, { fetchImpl }), { ok: true, credit: null, voices: [{ id: 'voiceMarina01', name: 'Marina', own: false }, { id: 'voiceCaio02', name: 'Caio', own: true }] }); assert.equal(f.asked, 2);
reset({ voices: [] }); assert.deepEqual(await elevenAccount(KEY, { fetchImpl }), { ok: true, credit: null, voices: [] });
reset({ voices: [{ voice_id: '../x', name: 'Bad' }, { voice_id: 'ok1', name: ' ' }] }); assert.deepEqual((await elevenAccount(KEY, { fetchImpl })).voices, [{ id: 'ok1', name: 'ok1', own: false }], 'an id that is not one is left out');
reset({ list: 'permission' }); assert.deepEqual(await elevenAccount(KEY, { fetchImpl }), { ok: true, credit: null, voices: null });
for (const x of ['key', 'busy', 'network', 'unusual', 'refused', 'other']) { reset({ list: x }); assert.deepEqual(await elevenAccount(KEY, { fetchImpl }), { ok: false, reason: x }); }
reset(); assert.deepEqual(await elevenAccount('another-made-up-key', { fetchImpl }), { ok: false, reason: 'key' });
assert.equal(f.spoken.length, 0, 'asking about the account speaks nothing');

// ---------- in the speaker ----------
class Local extends ElevenVoice { constructor(o) { super({ ...o, fetchImpl }); } }
const speaker = () => {
  const sent = [], problems = [], logs = [];
  const s = createSpeaker({ emit: (m) => sent.push(m), onProblem: (p) => problems.push(p), log: (k, d) => logs.push([k, d]), providers: { elevenlabs: { ...PROVIDERS.elevenlabs, Voice: Local, account: (k) => elevenAccount(k, { fetchImpl }) } } });
  s.setProvider('elevenlabs'); s.setKey(KEY); s.setVoice('voiceCaio02');
  return { s, sent, problems, logs };
};
assert.deepEqual(Object.keys(PROVIDERS), ['fish', 'gemini', 'elevenlabs'], 'after Gemini');
{ // A key set, a voice picked: nothing is made ahead, since each line would be charged.
  reset(); const { s } = speaker(); await until(() => f.asked, 'who the key is'); await settle(100); assert.equal(f.spoken.length, 0);
  assert.equal(s.provider, 'elevenlabs'); assert.equal(s.on, true);
}
{ // Spoken, at its own pace; and stopped half way: silence, its requests closed, nothing about it, and the next one is heard.
  reset({ speak: 'endless' }); const { s, sent, problems } = speaker();
  let v = s.start(); v.say('[warm] A long one.'); v.say('And more.'); await until(() => sent.some((m) => m.pcm), 'sound');
  assert.equal(sent.find((m) => m.pcm).rate, ELEVEN_RATE);
  s.stop(); await until(() => f.open === 0, 'closed'); const n = sent.length; assert.ok(sent.at(-1).stop); await settle(80);
  assert.deepEqual([sent.length, problems.length], [n, 0]);
  f.speak = null; v = s.start(); v.say('The next.'); v.end(); await until(() => sent.slice(n).some((m) => m.end), 'the next one'); assert.ok(sent.slice(n).some((m) => m.pcm));
}
for (const x of ['key', 'permission', 'credit', 'busy', 'paid', 'other', 'network']) { // Each reaches the app with its reason, once; no other service or voice is tried.
  reset({ speak: x }); const { s, sent, problems, logs } = speaker(); const v = s.start(); v.say('One.'); v.end();
  await until(() => problems.length, x); await settle(30);
  assert.deepEqual(problems.map((p) => [p.provider, p.why, p.said]), [['elevenlabs', x, ['One.']]]); assert.ok(!sent.some((m) => m.pcm)); assert.equal(f.spoken.length, 1);
  assert.doesNotMatch(JSON.stringify(logs), new RegExp(KEY));
  assert.equal((await s.probe()).why, x);
}
f.close();
console.log('elevenlabs tests: passed');
