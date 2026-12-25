// "Ei Balu" worked once: the app's half of it (the voice helper's: wake-again-swift.test.mjs). A sidecar that crashed in
// a call left the helper's mic with it; a wake right after a hang-up was dropped for as long as her cut-off voice would
// have lasted, with no word in the log; and the pause for silence came right after a conversation, which didn't count as
// using Balu. The real sidecar with a stand-in for Google (livefake.mjs). No network, no mic. Run: node test/wake-again.test.mjs [words]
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
const WAIT = 3000, isPaused = (m) => m.type === 'mic_pause' && m.on;
await check('a conversation counts as use: the silence is counted from its end', async () => {
  const a = await liveApp({ settings: wakes, env: { JARVIS_AUTOPAUSE_MS: String(WAIT) } });
  const from = a.mark(); a.s.send({ type: 'menu', id: 'autopause:10', from: 'panel' }); // the wait starts here
  await a.tap(); await settle(WAIT * 0.7); await hangUp(a);
  const ended = Date.now();
  await a.next(isPaused, 'paused by silence', from, WAIT * 3);
  assert.ok(Date.now() - ended > WAIT * 0.9, `paused ${Date.now() - ended} ms after the call, not ${WAIT}`);
});
// Whether silence takes the wake word too is one constant (sidekick.mjs QUIET_PAUSES_WAKE): both ways work.
const other = (is) => `--import=data:text/javascript,${encodeURIComponent(`import { registerHooks } from 'node:module';
registerHooks({ load(url, context, next) {
  const out = next(url, context); if (!url.endsWith('/sidecar/sidekick.mjs')) return out;
  const src = String(out.source), re = /^const QUIET_PAUSES_WAKE = (true|false);$/m;
  if (!re.test(src)) throw new Error('QUIET_PAUSES_WAKE is not where it was');
  return { ...out, source: src.replace(re, 'const QUIET_PAUSES_WAKE = ${is};') };
} });`)}`;
const quiet = (is, settings) => liveApp({ settings: { ...wakes, ...settings }, env: { JARVIS_AUTOPAUSE_MS: '800',
  NODE_OPTIONS: [other(is), ...['livefake', 'livemac'].map((f) => `--import=${new URL(`./${f}.mjs`, import.meta.url)}`)].join(' ') } });
await check('silence pauses the wake word too: as it is now', async () => {
  const a = await liveApp({ settings: wakes, env: { JARVIS_AUTOPAUSE_MS: '800' } }); await a.next(isPaused, 'paused', 0);
});
await check('QUIET_PAUSES_WAKE true: silence pauses it', async () => { const a = await quiet(true); await a.next(isPaused, 'paused', 0); });
await check('QUIET_PAUSES_WAKE false: the wake word stays on, Pause still stops it, and without it silence pauses as ever', async () => {
  const a = await quiet(false); await settle(2500); a.none(isPaused, 'not paused', 0);
  await a.tap(); await hangUp(a); await settle(2000); a.none(isPaused, 'nor after a call', 0);
  const from = a.mark(); a.s.send({ type: 'mic_pause_toggle', via: 'hotkey' }); await a.next(isPaused, 'paused by hand', from);
  const b = await quiet(false, { wakeWord: false }); await b.next(isPaused, 'paused', 0);
});

finish('wake again');
