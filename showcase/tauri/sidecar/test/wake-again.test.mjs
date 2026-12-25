// "Ei Balu" worked once: the app's half of it (the voice helper's: wake-again-swift.test.mjs). A sidecar that crashed in
// a call left the helper's mic with it; a wake right after a hang-up was dropped for as long as her cut-off voice would
// have lasted, with no word in the log; and silence paused the wake word too, right after a conversation even, which didn't
// count as using Balu. The real sidecar with a stand-in for Google (livefake.mjs). No network, no mic. Run: node test/wake-again.test.mjs [words]
import assert from 'node:assert/strict';
import { check, finish, liveApp, until } from './liveapp.mjs';
import { settle } from './scriptedmodel.mjs';

const wakes = { voice: true, wakeWord: true };
const wake = (a) => a.s.send({ type: 'live_wake' });
const dropped = (a, why) => a.logs().split('\n').filter((l) => / live_wake_dropped /.test(l) && l.includes(`"${why}"`)).length;
/** What the helper was last told of it. */
const told = (a, type, from = 0) => a.s.out.slice(from).filter((m) => m.type === type).at(-1)?.on;
const hangUp = async (a) => { const from = a.mark(); a.s.send({ type: 'live_hangup' }); await a.next((m) => a.isLive(m, 'closed'), 'hung up', from); };

await check('the sidecar crashes in a call: the new one lets go of the mic and the wake word, unasked', async () => {
  const a = await liveApp({ settings: wakes }); await a.tap();
  await until(() => told(a, 'live_capture') === true, 'the call has the mic');
  a.s.child.kill('SIGKILL');
  const b = await a.again();
  assert.equal(told(b, 'live_capture'), false, 'the mic is no call\'s'); assert.equal(told(b, 'wake_hold'), false, 'nothing being said');
  assert.equal(told(b, 'mic_pause'), false); assert.equal(b.s.out.find((m) => m.type === 'voice_config').wake, true);
  const n = b.opened(); wake(b); await until(() => b.opened() > n, '"Ei Balu" opens a call');
});
await check('the voice helper restarts: it is told all of it again, paused or not', async () => {
  const a = await liveApp({ settings: wakes });
  let from = a.mark(); a.s.send({ type: 'voice_ready' }); await a.next((m) => m.type === 'live_capture', 'the call mic', from);
  for (const [type, on] of [['mic_pause', false], ['wake_hold', false], ['live_capture', false]]) assert.equal(told(a, type, from), on, type);
  a.s.send({ type: 'mic_pause_toggle', via: 'hotkey' }); await a.next((m) => m.type === 'mic_pause' && m.on, 'paused', from);
  from = a.mark(); a.s.send({ type: 'voice_ready' }); await a.next((m) => m.type === 'live_capture', 'the call mic', from);
  assert.equal(told(a, 'mic_pause', from), true, 'still paused'); assert.equal(told(a, 'live_capture', from), false);
});
await check('hung up with 12 s of her voice still to play: "Ei Balu" is heard a second later, and the log says why not before', async () => {
  const a = await liveApp({ settings: wakes }); await a.tap();
  const from = a.mark(); a.voice(12); await a.next((m) => a.isLive(m, 'speaking') || (m.type === 'ui' && m.msg?.kind === 'speech' && m.msg.id), 'her voice', from);
  wake(a); await until(() => dropped(a, 'open') === 1, 'one in the call is noted');
  const n = a.opened(); await hangUp(a);
  wake(a); await until(() => dropped(a, 'settling') === 1, 'one right after is noted'); assert.equal(a.opened(), n);
  await settle(1100); wake(a); await until(() => a.opened() > n, 'the call', 4000);
  assert.ok(!a.logs().split('\n').some((l) => /live_wake_dropped/.test(l) && !/"why":"(open|settling)"\}?\s*$/.test(l)), 'only the reason is logged');
});
await check('in Classic, one that comes late is noted too', async () => {
  const a = await liveApp({ settings: { ...wakes, voiceMode: 'classic' } }); wake(a);
  await until(() => dropped(a, 'classic') === 1, 'noted'); assert.equal(a.opened(), 0);
});

// ---------- the pause for silence ----------
// With the wake word on, silence pauses nothing: "Ei Balu" is there until they pause it or turn the word off.
const WAIT = 3000, QUIET = 800, isPaused = (m) => m.type === 'mic_pause' && m.on;
const quiet = (settings, env) => liveApp({ settings: { ...wakes, ...settings }, env: { JARVIS_AUTOPAUSE_MS: String(QUIET), ...env } });
const pause = async (a, how, from = a.mark()) => { a.s.send(how); await a.next(isPaused, 'paused by hand', from); };
/** Longer than the limit with nobody talking, and not paused. */
const silence = async (a, what, from = 0) => { await settle(QUIET * 3); a.none(isPaused, what, from); };
await check('a conversation counts as use: the silence is counted from its end', async () => {
  const a = await liveApp({ settings: { ...wakes, wakeWord: false }, env: { JARVIS_AUTOPAUSE_MS: String(WAIT) } });
  const from = a.mark(); a.s.send({ type: 'menu', id: 'autopause:10', from: 'panel' }); // the wait starts here
  await a.tap(); await settle(WAIT * 0.7); await hangUp(a);
  const ended = Date.now();
  await a.next(isPaused, 'paused by silence', from, WAIT * 3);
  assert.ok(Date.now() - ended > WAIT * 0.9, `paused ${Date.now() - ended} ms after the call, not ${WAIT}`);
});
for (const wakeName of ['', 'Assistente']) await check(`the wake word on (${wakeName || 'Balu'}), silence past the limit: still heard, before and after a call`, async () => {
  const a = await quiet({ wakeName }); await silence(a, 'not paused');
  const cfg = a.s.out.filter((m) => m.type === 'voice_config').at(-1); assert.deepEqual([cfg.wake, cfg.wakeName], [true, wakeName]);
  for (const what of ['the first call', 'the second']) {
    const n = a.opened(); wake(a); await until(() => a.opened() > n, what);
    await settle(100); await hangUp(a); await silence(a, `nor after ${what}`);
  }
  assert.notEqual(a.settings().micPaused, true);
});
await check('the same on Classic', async () => { await silence(await quiet({ voiceMode: 'classic', wakeName: 'Assistente' }), 'not paused'); });
await check('the wake word off: silence pauses, as ever', async () => {
  const a = await quiet({ wakeWord: false }); await a.next(isPaused, 'paused', 0); await settle(100); assert.equal(a.settings().micPaused, true);
});
await check('the wake word on, paused by hand (keys, panel, Esc twice): it stays paused, also after a restart, until resumed', async () => {
  for (const how of [{ type: 'mic_pause_toggle', via: 'hotkey' }, { type: 'menu', id: 'micpause', from: 'panel' }, { type: 'stop_all', via: 'esc2' }]) {
    let a = await quiet(); await silence(a, 'not by silence'); await pause(a, how);
    const n = a.opened(), still = async (what) => { wake(a); await settle(QUIET * 2); assert.equal(a.opened(), n, `${what}: the wake word opens nothing`); assert.equal(told(a, 'mic_pause'), true, what); assert.equal(a.settings().micPaused, true, `${what}: saved`); };
    await still(how.type);
    if (how.via !== 'hotkey') continue;
    a = await a.again(); await still('opened again'); // the update too: no saved pause is undone by itself
    a.s.send(how); await until(() => told(a, 'mic_pause') === false, 'resumed'); wake(a); await until(() => a.opened() > n, 'and heard again');
  }
});
await check('the wake word turned off midway: silence pauses again; turned on midway: the wait is dropped', async () => {
  for (const flip of [() => ({ type: 'menu', id: 'wakeword', from: 'panel' }), (on) => ({ type: 'ob_wake', on })]) {
    const a = await quiet(); await silence(a, 'not paused while on');
    const from = a.mark(), at = Date.now(); a.s.send(flip(false)); await a.next(isPaused, 'paused by silence', from);
    assert.ok(Date.now() - at > QUIET * 0.9, 'the whole wait, from when it was turned off');
    const b = await quiet({ wakeWord: false }, { JARVIS_AUTOPAUSE_MS: String(WAIT) }), was = b.mark();
    b.s.send({ type: 'menu', id: 'autopause:10', from: 'panel' }); await settle(WAIT / 2); b.s.send(flip(true)); // the wait was half gone
    await settle(WAIT); b.none(isPaused, 'not paused once on', was);
  }
});
// Whether silence takes the wake word too is one constant (sidekick.mjs QUIET_PAUSES_WAKE): the other way works as well.
const other = `--import=data:text/javascript,${encodeURIComponent(`import { registerHooks } from 'node:module';
registerHooks({ load(url, context, next) {
  const out = next(url, context); if (!url.endsWith('/sidecar/sidekick.mjs')) return out;
  const src = String(out.source), was = 'const QUIET_PAUSES_WAKE = false;';
  if (!src.includes(was)) throw new Error('QUIET_PAUSES_WAKE is not where it was');
  return { ...out, source: src.replace(was, 'const QUIET_PAUSES_WAKE = true;') };
} });`)}`;
await check('QUIET_PAUSES_WAKE true: silence pauses the wake word too', async () => {
  const a = await quiet({}, { NODE_OPTIONS: [other, ...['livefake', 'livemac'].map((f) => `--import=${new URL(`./${f}.mjs`, import.meta.url)}`)].join(' ') });
  await a.next(isPaused, 'paused', 0);
});

finish('wake again');
