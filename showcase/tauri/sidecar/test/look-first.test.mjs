// The look Balu takes by itself, end to end: the real sidecar (sidekick.mjs) with a stand-in helper and a scripted model.
// A question about the screen goes out with a picture of the window they're in; anything else, or a look that isn't
// allowed (paused, Lite, no permission, an older helper), goes out just as before, with no card and no permission asked.
// What the model got is read from the request itself. No network. Run: node test/look-first.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isAsk, isDone, killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';
import { between } from './lockscene.mjs';

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'balu-look-'))), homes = [TMP];
process.on('exit', () => { killAll(); for (const d of homes) fs.rmSync(d, { recursive: true, force: true }); });
const hands = path.join(TMP, 'hands.mjs'), scene = path.join(TMP, 'scene.json'), log = path.join(TMP, 'log');
fs.writeFileSync(hands, `import fs from 'node:fs'; const a = process.argv.slice(2), S = JSON.parse(fs.readFileSync(${JSON.stringify(scene)}, 'utf8'));
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(a) + '\\n');
const w = { id: 21, app: 'Tailscale', title: 'Rede segredo-t', bounds: [1600, 50, 900, 600] }, d = { index: 2, count: 2, id: 102, main: false, bounds: [1512, 0, 1920, 1080] };
let o = { ok: false, error: 'Unknown command.' };
if (a[0] === 'focus' && !S.old) o = { ok: true, window: w, layer: 0, display: d, displays: [d], own: 'nenhuma', reason: 'foco', sure: true, skipped: [], record: S.record ?? true, read: true };
if (a[0] === 'front') o = { ok: true, app: 'Handy', title: 'Handy segredo-h' };
if (a[0] === 'capture') { fs.writeFileSync(a[1], 'picture of ' + a[2]); o = { ok: true, file: a[1], what: 'window', bounds: w.bounds, pixels: [900, 600], window: w }; }
console.log(JSON.stringify(o)); process.exit(o.ok ? 0 : 1);
`);
const set = (o = {}) => { fs.writeFileSync(scene, JSON.stringify(o)); fs.writeFileSync(log, ''); };
const calls = () => fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
set();
const failures = [];
const check = async (what, fn) => { try { await fn(); console.log(`${what} ok`); } catch (e) { failures.push(what); console.log(`${what} FAILED: ${String(e.message).split('\n').slice(0, 5).join(' | ').slice(0, 400)}`); } };

const model = await scriptedModel(), mid = await between(model);
const s = await sidecar({ env: { JARVIS_HANDS: hands }, prefix: 'balu-look-home-' });
homes.push(s.home);
await ready(s, mid.baseUrl);
// → what the model got for it: its words and the pictures with them.
async function say(text, type = 'voice') {
  const from = s.out.length, was = mid.sent.length;
  s.send({ type, text }); await s.next(isDone, `the reply to ${text}`, from);
  const last = mid.sent.slice(was).map((b) => { try { return JSON.parse(b).messages?.at(-1); } catch { return null; } }).find((m) => m?.role === 'user' && JSON.stringify(m.content).includes(text));
  assert(last, 'the request went out');
  const parts = Array.isArray(last.content) ? last.content : [{ type: 'text', text: last.content }];
  return { text: parts.map((p) => p.text ?? '').join(''), pictures: parts.filter((p) => p.type === 'image_url').map((p) => Buffer.from(p.image_url.url.split(',')[1], 'base64').toString()), cards: s.out.slice(from).filter(isAsk).length };
}
const same = (r) => { assert.deepEqual(r.pictures, []); assert.doesNotMatch(r.text, /Attached: a picture/); assert.equal(r.cards, 0); assert(!calls().some((c) => c[0] === 'capture'), 'nothing was captured'); };

await check('a question about the screen goes with the window they are in', async () => {
  set(); const r = await say('Veja que tela você está olhando agora.');
  assert.deepEqual(r.pictures, ['picture of window:21']); assert.match(r.text, /Attached: a picture of .*Tailscale window.*screen 2 of 2/); assert.equal(r.cards, 0);
});
await check('ordinary talk goes as before', async () => { set(); same(await say('Quanto é doze vezes sete?')); assert(!calls().some((c) => c[0] === 'focus'), 'no look at all'); });
await check('no permission to record the screen: as before, and nothing asks for it', async () => { set({ record: false }); same(await say('O que tem na minha tela?')); });
await check('listening paused: no look, for a typed question too', async () => {
  set(); s.send({ type: 'mic_pause_toggle' }); await settle(300); same(await say('O que você está vendo na minha tela?', 'chat_send'));
  s.send({ type: 'mic_pause_toggle' }); await settle(300); assert.equal((await say('Que tela é essa?', 'chat_send')).pictures.length, 1, 'and it looks again after');
});
await check('Lite: no look', async () => { set(); s.send({ type: 'ob_lite', on: true }); await settle(300); same(await say('O que aparece na minha tela?')); s.send({ type: 'ob_lite', on: false }); await settle(300); });
await check('the log has a line for the look, with no title', async () => {
  await settle(300);
  const files = fs.readdirSync(s.home, { recursive: true }).filter((f) => /\d{4}-\d\d-\d\d\.log$/.test(f)).map((f) => fs.readFileSync(path.join(s.home, f), 'utf8'));
  const looks = files.join('').split('\n').filter((l) => / look \{/.test(l)).map((l) => JSON.parse(l.slice(l.indexOf('{'))));
  assert(looks.length >= 2); assert.equal(looks[0].tool, 'auto'); assert.equal(looks[0].app, 'Tailscale'); assert.equal(looks[0].display, 2); assert(Number.isFinite(looks[0].turn));
  assert.doesNotMatch(JSON.stringify(looks), /segredo/);
});
await check('an older helper: as before', async () => { set({ old: true }); same(await say('O que tem na minha tela agora?')); });

mid.close(); model.close();
console.log(failures.length ? `FAILED: ${failures.length}: ${failures.join('; ')}` : 'look-first: all passed');
process.exit(failures.length ? 1 : 0);
