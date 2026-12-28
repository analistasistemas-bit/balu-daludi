// ElevenLabs in use: spoken replies, stopping half way, Text only, every refusal with its own sentence while the answer
// stays in writing, no credit, the voices, going to another service and back, and the key out of the problem report. The
// real sidecar with a made-up ElevenLabs on localhost (elevenfake.mjs). No network. Run: node test/eleven-app.test.mjs [words]
import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { APP_FOLDER } from '../identity.mjs';
import { logWith } from './applog.mjs';
import { check, finish, liveApp, until } from './liveapp.mjs';
import { settle } from './scriptedmodel.mjs';
import { VOICES } from './elevenfake.mjs';
import { KEY, SAYS, clean, f, kept, ready, reply, says, spoken, state } from './elevenapp.mjs';

const home = (n) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), n)); process.on('exit', () => fs.rmSync(d, { recursive: true, force: true })); return d; };
await check('replies are spoken and written, and stop half way: silence at once, nothing more asked, the text stays', async () => {
  const a = await ready(); let from = await reply(a); await a.next(spoken, 'heard', from); assert.equal(f.spoken[0].text, 'Okay.');
  for (const stop of [{ type: 'menu', id: 'stop' }, { type: 'voice_state', state: 'listening' }]) {
    f.speak = 'endless'; from = await reply(a); await a.next(spoken, 'half way', from); assert.equal(f.open, 1);
    const at = a.mark(), n = f.spoken.length; a.s.send(stop); await a.next((m) => m.msg?.kind === 'speech' && m.msg.stop, 'silence', at); await until(() => f.open === 0, 'its request closed'); await settle(100);
    a.none(spoken, 'no more sound', a.s.out.findIndex((m, i) => i >= at && m.msg?.stop)); assert.equal(f.spoken.length, n); assert.equal(a.strips(at).length, 0); a.none((m) => Object.values(SAYS).some((t) => says(t)(m)), 'and no complaint', at);
    if (stop.type === 'voice_state') a.s.send({ type: 'voice_state', state: 'idle' });
  }
  f.speak = null; from = await reply(a); await a.next(spoken, 'the next one is heard', from); clean(a);
});
await check('Text only: nothing is sent to ElevenLabs; and voice again', async () => {
  const a = await ready(); a.s.send({ type: 'menu', id: 'replies:text' }); await until(() => state(a).replies === 'text', 'text only'); f.spoken = [];
  const from = await reply(a); await settle(200); assert.equal(f.spoken.length, 0); a.none(spoken, 'quiet', from);
  a.s.send({ type: 'menu', id: 'replies:voice' }); await until(() => state(a).replies === 'voice', 'voice'); await a.next(spoken, 'heard', await reply(a)); clean(a);
});
await check('in the middle of using it, each refusal: its sentence once, the answers in writing, no other service; and the voice back by itself', async () => {
  const a = await ready();
  for (const why of ['key', 'permission', 'paid', 'busy', 'network', 'other']) {
    f.speak = why; let from = await reply(a); await a.next(says(SAYS[why]), why, from); await until(() => state(a).eleven?.note === SAYS[why], `${why}, on the page`);
    from = await reply(a); await settle(150); a.none(says(SAYS[why]), 'not at every reply', from); assert.equal(state(a).tts, 'elevenlabs'); assert.equal(a.settings().tts, 'elevenlabs');
    f.speak = null; from = await reply(a); await a.next(spoken, `heard again after ${why}`, from); await until(() => !state(a).eleven?.note, 'the page says no more');
  }
  clean(a);
});
await check('no credit: one line with Change the voice and Try again, the text all there; Try again speaks that reply once there is', async () => {
  const a = await ready(); f.speak = 'credit'; let from = await reply(a); let s = await a.strip(from); assert.deepEqual([s.text, s.choices], [SAYS.credit, ['Change the voice', 'Try again']]);
  const again = await reply(a); await settle(200); assert.equal(a.strips(again).length, 0, 'one per episode'); a.none(spoken, 'no sound', from); a.none(says(SAYS.credit), 'said nowhere else', from);
  from = a.mark(); a.press(s, 1); s = await a.strip(from); assert.equal(s.text, SAYS.credit, 'still none: said again');
  f.speak = null; f.spoken = []; from = a.mark(); a.press(s, 1); await a.next(spoken, 'the reply, aloud', from); assert.deepEqual(f.spoken.map((x) => x.text), ['Okay.']);
  f.speak = 'quota'; from = await reply(a); s = await a.strip(from); from = a.mark(); a.press(s, 0); await a.next((m) => m.type === 'panel_show', 'the panel', from);
  a.s.send({ type: 'panel_open' }); assert.equal((await a.next((m) => m.type === 'panel' && m.msg?.state?.tab, 'its page', from)).msg.state.tab, 'speaking'); assert.equal(state(a).tts, 'elevenlabs', 'nothing changed by itself'); clean(a);
});
await check('picking a voice: it is the one that speaks, kept for the look; one of the paid plan says so, and another clears it', async () => {
  const a = await ready({ speak: (id) => (id === 'voiceMarina01' ? 'paid' : null) }); let from = a.mark(); a.s.send({ type: 'menu', id: 'elevenvoice:voiceMarina01' });
  await a.next(says(SAYS.paid), 'why', from); await until(() => state(a).eleven?.note === SAYS.paid, 'on the page'); assert.equal(state(a).eleven.voice, 'voiceMarina01');
  from = a.mark(); a.s.send({ type: 'menu', id: 'elevenvoice:voiceCaio02' }); await a.next(spoken, 'heard', from); await until(() => !state(a).eleven?.note, 'cleared'); assert.equal(f.spoken.at(-1).voice, 'voiceCaio02');
  a.s.send({ type: 'menu', id: 'elevenvoice:notOneOfTheirs' }); await settle(150); assert.equal(state(a).eleven.voice, 'voiceCaio02'); await until(() => Object.values(a.settings().elevenVoices).filter((v) => v === 'voiceCaio02').length === 2, 'kept'); clean(a);
});
await check('a voice added on their site shows when the Speaking page opens', async () => {
  const a = await ready(); f.voices = [...VOICES, { voice_id: 'voiceNew03', name: 'Nova', category: 'cloned' }]; a.s.send({ type: 'menu', id: 'speaking_open' }); await until(() => state(a).eleven?.voices.length === 3, 'the new one'); assert.equal(state(a).eleven.voice, 'voiceCaio02', 'the pick stays'); clean(a);
});
await check('to another service half way through a reply, and back: silence, its key kept, and it speaks again', async () => {
  const a = await ready(); f.speak = 'endless'; let from = await reply(a); await a.next(spoken, 'half way', from);
  from = a.mark(); a.s.send({ type: 'menu', id: 'tts:gemini' }); await until(() => state(a).tts === 'gemini' && f.open === 0, 'Gemini, and quiet'); f.spoken = []; assert.equal(state(a).elevenlabsKey, true, 'its key is still there'); assert.equal(state(a).eleven, null);
  await reply(a); assert.equal(f.spoken.length, 0, 'asked nothing');
  f.speak = null; from = a.mark(); a.s.send({ type: 'menu', id: 'tts:elevenlabs' }); await a.next(spoken, 'heard', from); assert.equal(f.spoken.at(-1).voice, 'voiceCaio02'); clean(a);
});
await check('the app opened again: the saved key speaks; taken out, it is gone', async () => {
  const root = home('balu-eleven-again-'); let a = await ready({ app: { ai: true, root } }); await kept(a, { elevenlabsKeySaved: true, tts: 'elevenlabs', replies: 'voice' }); await settle(400); f.spoken = [];
  // Its sign-ins were in the home folder, a new one here: the scripted model is added again, the rest is what was saved.
  const file = path.join(root, APP_FOLDER, 'Data', 'settings.json'), over = once(a.s.child, 'exit'); a.s.child.kill(); await over; fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), localServers: [], provider: null, model: null }));
  a = await liveApp({ root, env: f.env }); a.s.send({ type: 'panel_open' }); await until(() => state(a)?.eleven?.voices.length, 'the key and the voices', 20000);
  await a.next(spoken, 'heard', await reply(a)); let from = a.mark(); a.s.send({ type: 'menu', id: 'elevenlabskey_remove' }); await a.next(says('ElevenLabs key removed. Replies are text only.'), 'removed', from);
  await until(() => !a.settings().elevenlabsKeySaved, 'not saved'); await until(() => !state(a).elevenlabsKey, 'and the page knows'); f.spoken = []; await reply(a); assert.equal(f.spoken.length, 0); clean(a);
});
await check('the problem report has the key nowhere, even where a log had it', async () => {
  const root = home('balu-eleven-report-');
  const a = await ready({ app: { ai: true, root } }), dir = path.join(a.s.home, 'Downloads'); fs.mkdirSync(dir, { recursive: true }); await reply(a); await logWith(a.s.data, (l) => l.length);
  const log = fs.readdirSync(root, { recursive: true }).map(String).find((x) => /[\\/]logs[\\/].*\.log$/.test(x)); fs.appendFileSync(path.join(root, log), `${JSON.stringify({ at: new Date().toISOString(), kind: 'speech_error', message: `made-up-leak ${KEY}` })}\n`);
  let file; a.s.send({ type: 'menu', id: 'diagnostics' }); await until(() => (file = fs.readdirSync(dir).map((x) => path.join(dir, x)).find((x) => /diagnostics/.test(x) && fs.statSync(x).size)), 'the report', 20000);
  const text = fs.readFileSync(file, 'utf8'); assert.match(text, /made-up-leak/, 'the log is in it'); assert.doesNotMatch(text, new RegExp(KEY)); assert.match(text, /elevenlabsKeySaved/, 'only that there is one');
});
f?.close();
await finish('eleven-app');
