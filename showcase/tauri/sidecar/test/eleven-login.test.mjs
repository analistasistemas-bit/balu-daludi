// The ElevenLabs key pasted in the panel: a good one is kept and speaks, a wrong one is turned down, one that is good but
// can't speak is kept and says what to do, and with no voices to pick a default one speaks. The real sidecar with a
// made-up ElevenLabs on localhost (elevenfake.mjs). No network. Run: node test/eleven-login.test.mjs [words]
import assert from 'node:assert/strict';
import { check, finish, until } from './liveapp.mjs';
import { settle } from './scriptedmodel.mjs';
import { ELDRIN, GEORGE, VOICES } from './elevenfake.mjs';
import { ON, SAYS, app, clean, f, kept, notes, paste, reply, says, spoken, state } from './elevenapp.mjs';

await check('a good key: saved, that service speaks, in the account\'s own voice, and the voices are listed', async () => {
  const a = await app(), from = paste(a);
  await a.next(notes('ElevenLabs key saved. Voice is on.'), 'saved', from); await until(() => f.spoken.some((s) => s.text === ON), 'said aloud'); await a.next(spoken, 'heard', from);
  await kept(a, { elevenlabsKeySaved: true, replies: 'voice', tts: 'elevenlabs' });
  assert.deepEqual([...new Set(f.spoken.map((s) => s.voice))], ['voiceCaio02'], "the account's own one, not a library's");
  await until(() => state(a)?.eleven?.voices.length, 'the voices'); assert.deepEqual(state(a).eleven, { loading: false, voices: [{ id: 'voiceMarina01', name: 'Marina' }, { id: 'voiceCaio02', name: 'Caio' }], voice: 'voiceCaio02', why: null, note: '' });
  clean(a);
});
await check('a key turned down, or that could not be checked: said, nothing saved, and what was speaking stays', async () => {
  const a = await app({}, { tts: 'fish' });
  for (const why of ['key', 'network', 'busy']) {
    f.list = why === 'key' ? null : why; const from = paste(a, why === 'key' ? 'another-made-up-key' : undefined);
    await a.next(says(SAYS[why]), why, from); await a.next(notes(SAYS[why]), 'in the panel too', from);
    await settle(200); assert.ok(!a.settings().elevenlabsKeySaved); assert.deepEqual([a.settings().tts, a.settings().replies, f.spoken.length], ['fish', 'text', 0]);
  }
  clean(a);
});
await check("a key that is good but can't speak: says why, is kept, and the page goes on saying it; no credit, with the two buttons", async () => {
  const a = await app();
  for (const why of ['permission', 'paid', 'busy', 'network', 'credit']) {
    f.speak = why; const from = paste(a); await a.next(notes(SAYS[why]), why, from);
    if (why === 'credit') { const s = await a.strip(from); assert.deepEqual([s.text, s.choices], [SAYS.credit, ['Change the voice', 'Try again']]); } else await a.next(says(SAYS[why]), `${why}, said`, from);
    await until(() => state(a)?.eleven?.note === SAYS[why], 'under the voices'); await kept(a, { elevenlabsKeySaved: true, tts: 'elevenlabs' }); a.none(notes('ElevenLabs key saved. Voice is on.'), 'not that the voice is on', from);
  }
  clean(a);
});
await check('no voices to pick from (the key hides them, or there are none): said, and a default voice speaks', async () => {
  const a = await app();
  for (const [why, o] of [['hidden', { list: 'permission' }], ['empty', { list: null, voices: [] }]]) {
    Object.assign(f, o, { speak: (id) => (id === ELDRIN ? 'paid' : null) }); const from = paste(a); await a.next(notes(SAYS[why]), why, from); await a.next(spoken, 'heard', from);
    assert.equal(f.spoken.at(-1).voice, GEORGE); await until(() => state(a)?.eleven?.note === SAYS[why], 'under the voices'); assert.deepEqual(state(a).eleven.voices, []);
  }
  clean(a);
});
await check('a free account, and every default voice refused too: a clear sentence, the answer in writing, each voice asked once and never by itself again; a voice to pick puts it right', async () => {
  const none = (id) => (id === ELDRIN ? 'paid' : 'voice'), both = [ELDRIN, GEORGE];
  for (const [list, voices, why] of [['permission', undefined, 'standard'], [null, [], 'empty']]) {
    const a = await app({ app: { ai: true }, list, speak: none, ...(voices ? { voices } : {}) }); let from = paste(a);
    await a.next(notes(SAYS[why]), why, from); await a.next(says(SAYS[why]), 'said', from); await kept(a, { elevenlabsKeySaved: true }); await until(() => state(a)?.eleven?.note === SAYS[why], 'on the page');
    a.none(notes('ElevenLabs key saved. Voice is on.'), 'not that the voice is on', from); assert.deepEqual(f.spoken.map((s) => s.voice), both, 'each one asked once');
    for (let i = 0; i < 2; i++) {
      f.spoken = []; from = await reply(a); await until(() => f.spoken.length === 2 && !f.open, 'both asked'); await settle(1500);
      assert.deepEqual(f.spoken.map((s) => s.voice), both, 'once each for a reply, and no more'); a.none(spoken, 'no sound', from); a.none(says(SAYS[why]), 'not said at every reply', from); assert.equal(a.strips(from).length, 0);
    }
    assert.equal(state(a).tts, 'elevenlabs', 'no other service instead');
    Object.assign(f, { list: null, speak: (id) => (both.includes(id) ? none(id) : null), voices: VOICES, spoken: [] }); a.s.send({ type: 'menu', id: 'speaking_open' });
    await until(() => state(a).eleven?.voices.length === 2 && !state(a).eleven.note, 'the voices, and the page says no more'); await a.next(spoken, 'heard', await reply(a)); assert.equal(f.spoken.at(-1).voice, 'voiceCaio02'); clean(a);
  }
});
f?.close();
await finish('eleven-login');
