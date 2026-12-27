// An ElevenLabs key that isn't at fault (the free plan blocked on this network, a refusal we don't know), the page after a
// key is turned down, and a key let go because the service was changed or the key removed while it was being checked. The
// real sidecar with a made-up ElevenLabs on localhost (elevenfake.mjs). No network. Run: node test/eleven-refused.test.mjs [words]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { APP_FOLDER } from '../identity.mjs';
import { createSecrets } from '../secrets.mjs';
import { check, finish, until } from './liveapp.mjs';
import { settle } from './scriptedmodel.mjs';
import { KEY, SAYS, app, clean, f, kept, notes, paste, ready, reply, says, state } from './elevenapp.mjs';

const NEW = 'made-up-eleven-key-the-new-one', LET_GO = "I stopped checking that key because the voice settings changed. It wasn't saved.", SAVED = 'ElevenLabs key saved. Voice is on.';
const temps = [], temp = (n) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), n)); temps.push(d); return d; };
process.on('exit', () => temps.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
/** The key in the store. */
const vault = async (root) => { process.env.JARVIS_DATA_DIR = root; try { return await createSecrets({ dataDir: path.join(root, APP_FOLDER, 'Data') }).get('elevenlabs'); } finally { delete process.env.JARVIS_DATA_DIR; } };
// Linux: the keyring takes its time while the file `hold` is there, and refuses while `broken` is.
const LINUX = process.platform === 'linux';
if (LINUX) {
  const real = process.env.PATH.split(path.delimiter).map((d) => path.join(d, 'secret-tool')).find((x) => fs.existsSync(x)), bin = temp('balu-slow-store-');
  fs.writeFileSync(path.join(bin, 'secret-tool'), `#!/bin/sh
d="$JARVIS_DATA_DIR"
if [ "$1" = store ]; then
  if [ -e "$d/broken" ]; then echo made-up trouble >&2; exit 1; fi
  if [ -e "$d/hold" ]; then : > "$d/storing"; while [ -e "$d/hold" ]; do sleep 0.05; done; fi
fi
exec '${real}' "$@"
`, { mode: 0o755 });
  process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;
}
/** The app with a key saved before (old) or none. */
const start = async (old, o = {}) => { const root = temp('balu-eleven-refused-'), a = old ? await ready({ app: { root } }) : await app({ app: { root } }); Object.assign(f, { more: [NEW] }, o); return { a, root }; };
const noKey = (a) => until(() => state(a) && !state(a).elevenlabsKey && !state(a).eleven, 'the page has no key and no voices');

for (const where of ['list', 'speak']) await check(`the free plan blocked on this network, a key just pasted, seen in ${where === 'list' ? 'the account' : 'the first words'}: its sentence, and the key is kept`, async () => {
  const { a, root } = await start(false, { [where]: 'unusual' }), from = paste(a);
  await a.next(notes(SAYS.unusual), 'in the panel', from); await a.next(says(SAYS.unusual), 'said', from); await kept(a, { elevenlabsKeySaved: true, tts: 'elevenlabs' });
  assert.equal(await vault(root), KEY); await until(() => state(a).elevenlabsKey && state(a).eleven?.note === SAYS.unusual, 'on the page');
  for (const no of [notes(SAYS.key), says(SAYS.key), notes(SAVED)]) a.none(no, 'not that the key is wrong, nor that the voice is on', from); clean(a);
});
await check('the free plan blocked, or a refusal we do not know, with the key in use: its sentence, the answer in writing, the key kept, and the voice back by itself', async () => {
  const a = await ready();
  for (const why of ['unusual', 'refused']) {
    f.speak = why; let from = await reply(a); await a.next(says(SAYS[why]), why, from); await until(() => state(a).eleven?.note === SAYS[why], 'on the page');
    a.none(says(SAYS.key), 'not that the key is wrong', from); assert.equal(a.settings().elevenlabsKeySaved, true);
    f.speak = null; from = await reply(a); await until(() => !state(a).eleven?.note, 'heard: the page says no more');
  }
  clean(a);
});
await check('a refusal we do not know, a key just pasted: not saved when the account could not be seen; kept when only the first words were refused', async () => {
  const { a, root } = await start(false, { list: 'refused' }); let from = paste(a);
  await a.next(notes(SAYS.refused), 'why', from); await noKey(a); assert.ok(!a.settings().elevenlabsKeySaved); assert.equal(await vault(root), null); a.none(notes(SAYS.key), 'not that the key is wrong', from);
  Object.assign(f, { list: null, speak: 'refused' }); from = paste(a); await a.next(notes(SAYS.refused), 'why', from); await kept(a, { elevenlabsKeySaved: true }); clean(a);
});
for (const old of [false, true]) await check(`a key turned down, ${old ? 'with one saved before: that one stays, with its voices' : 'none saved: the page has no key'}`, async () => {
  const { a, root } = await start(old), broken = path.join(root, 'broken');
  const right = () => (old ? until(() => state(a).elevenlabsKey && state(a).eleven?.voices.length === 2, 'the old one and its voices') : noKey(a));
  // In the account; in the first words; and when it can't be put away.
  let from = paste(a, 'a-made-up-wrong-key'); await a.next(notes(SAYS.key), 'turned down', from); await settle(200); await right();
  f.speak = 'key'; from = paste(a, NEW); await a.next(notes(SAYS.key), 'turned down', from); await settle(200); await right(); f.speak = null;
  if (LINUX) { fs.writeFileSync(broken, ''); from = paste(a, NEW); await a.next((m) => m.msg?.kind === 'note' && m.msg.bad, 'not put away', from); await settle(200); await right(); fs.rmSync(broken); }
  assert.equal(await vault(root), old ? KEY : null); assert.equal(!!a.settings().elevenlabsKeySaved, old); assert.equal(a.settings().replies, old ? 'voice' : 'text'); assert.ok(!JSON.stringify(a.s.out).includes(NEW));
});
await check('while a key is checked, only one saved before counts on the page', async () => {
  for (const old of [false, true]) {
    const { a } = await start(old, { list: 'hold' }), from = paste(a, NEW); await until(() => f.held.length, 'being checked'); a.s.send({ type: 'panel_open' }); await settle(150);
    assert.deepEqual([state(a).elevenlabsKey, !!state(a).eleven], [old, old]); f.list = null; f.go(); await a.next(notes(SAVED), 'saved', from); await until(() => state(a).elevenlabsKey && state(a).eleven?.voices.length, 'and now it counts');
  }
});

const REMOVE = { type: 'menu', id: 'elevenlabskey_remove' }, GEMINI = { type: 'menu', id: 'tts:gemini' };
for (const old of [false, true]) for (const what of ['removed', 'Gemini picked']) await check(`${what} while a key is checked, ${old ? 'with one saved before' : 'none saved'}: it is let go, and what was asked is what stays`, async () => {
  for (const where of ['list', 'speak']) {
    const { a, root } = await start(old, { [where]: 'hold' }), gone = what === 'removed', from = paste(a, NEW); await until(() => f.held.length, 'being checked');
    a.s.send(gone ? REMOVE : GEMINI); if (gone) await a.next(says('ElevenLabs key removed. Replies are text only.'), 'removed', from); else await kept(a, { tts: 'gemini' });
    f[where] = null; f.go(); await a.next((m) => m.msg?.kind === 'note', 'how it went', from); await settle(300);
    assert.equal(await vault(root), old && !gone ? KEY : null, `${where}: the store`); const s = a.settings();
    assert.deepEqual([!!s.elevenlabsKeySaved, s.tts, s.replies], [old && !gone, gone ? 'elevenlabs' : 'gemini', old && !gone ? 'voice' : 'text']);
    assert.deepEqual([state(a).tts, state(a).elevenlabsKey, state(a).geminiKey, state(a).eleven], [s.tts, old && !gone, !LINUX, null]); // (liveapp keeps a made-up Gemini key: only Linux waits for settings to say so before it looks)
    await a.next(notes(LET_GO), 'let go', from); await a.next(says(LET_GO), 'said', from);
    if (old && !gone) { f.spoken = []; f.more = []; a.s.send({ type: 'menu', id: 'tts:elevenlabs' }); await until(() => state(a).eleven?.voices.length === 2 && f.spoken.length, 'back: the old key speaks'); }
    clean(a); assert.ok(!JSON.stringify(a.s.out).includes(NEW));
  }
});
if (LINUX) for (const old of [false, true]) await check(`changed while the key is being put away, ${old ? 'with one saved before' : 'none saved'}: removed, it goes; Gemini picked, it is kept and Gemini stays`, async () => {
  for (const gone of [true, false]) {
    const { a, root } = await start(old), hold = path.join(root, 'hold'); fs.writeFileSync(hold, ''); const from = paste(a, NEW); await until(() => fs.existsSync(path.join(root, 'storing')), 'being put away');
    a.s.send(gone ? REMOVE : GEMINI); if (gone) await a.next(says('ElevenLabs key removed. Replies are text only.'), 'removed', from); else await kept(a, { tts: 'gemini' });
    fs.rmSync(hold); const end = notes(gone ? LET_GO : 'ElevenLabs key saved.'); await a.next((m) => m.msg?.kind === 'note', 'how it went', from); await settle(300); const s = a.settings();
    assert.equal(await vault(root), gone ? null : NEW); assert.deepEqual([!!s.elevenlabsKeySaved, s.tts, s.replies], [!gone, gone ? 'elevenlabs' : 'gemini', old && !gone ? 'voice' : 'text']);
    assert.deepEqual([state(a).tts, state(a).elevenlabsKey, state(a).eleven], [s.tts, !gone, null]); await a.next(end, 'its line', from); clean(a);
  }
});
await check('another key pasted while one is checked: the last one is the one kept, and only its answer is given', async () => {
  const { a, root } = await start(false, { list: 'hold' }), from = paste(a, NEW); await until(() => f.held.length === 1, 'the first'); paste(a); await until(() => f.held.length === 2, 'the second');
  f.list = null; f.go(); await a.next(notes(SAVED), 'saved', from); await kept(a, { elevenlabsKeySaved: true, replies: 'voice' }); await settle(200); assert.equal(await vault(root), KEY); a.none(notes(LET_GO), 'nothing about the first', from); clean(a);
});
f?.close();
await finish('eleven-refused');
