// When the mic or the Live key can't do their part, the user is told (a spoken line and a bubble), in the app's
// language: the voice helper's mic_silent (a mic that opens but sends no sound, e.g. AirPods) said once per mic, and a
// Live call that stops for quota or credit. And the shell closing stdout (the app quitting) never turns a write into an
// uncaught EPIPE. The real sidekick.mjs spawned with a temp HOME and driven over stdin like the shell; the Live call
// with the real livebrain.mjs and a fake transport. No network. Run: npm test
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_FOLDER } from '../identity.mjs';
import { I18N } from '../i18n.mjs';
import { reasonFor } from '../live.mjs';
import { createLiveBrain } from '../livebrain.mjs';
import { createLiveCall, liveErrorText } from '../livecall.mjs';
import { MODEL } from '../voicemodel.mjs';
import { logLines, logWith, rows } from './applog.mjs';
import { standInModel } from './standinmodel.mjs';

const PT = (await import('../../../i18n/pt-BR.js'), globalThis.JARVIS_PT_BR);
const SIDEKICK = fileURLToPath(new URL('../sidekick.mjs', import.meta.url));
const settle = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 2000) => {
  const t0 = Date.now();
  while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await settle(5); }
};

const EN_NAMED = "I'm not getting any sound from the microphone AirPods Pro. Pick another in Listening > Microphone.";
const EN_PLAIN = "I'm not getting any sound from the microphone. Pick another in Listening > Microphone.";
const PT_NAMED = 'Não estou recebendo som do microfone AirPods Pro. Escolha outro em Escuta > Microfone.';
const PT_PLAIN = 'Não estou recebendo som do microfone. Escolha outro em Escuta > Microfone.';
const EN_QUOTA = 'Gemini reached its usage limit or ran out of credit and the Live call stopped. You can go on in writing or in Classic mode.';

const procs = [];
/** The real sidecar, in a fresh home: its messages (out), a waiter (next), stdin (send) and its Data folder (data). */
async function sidecar(lang = 'en') {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-micsilent-')));
  const env = { ...process.env, HOME: home, USERPROFILE: home, JARVIS_DATA_DIR: path.join(home, 'data'), JARVIS_LANG: lang };
  for (const k of Object.keys(env)) if (/_API_KEY$|^JARVIS_HANDS$|^JARVIS_AGENT$|^JARVIS_UPDATES$|^LOCALAPPDATA$/.test(k)) delete env[k];
  const dir = path.join(env.JARVIS_DATA_DIR, APP_FOLDER, 'Data');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ onboarded: true, setupVersion: 99, introDone: true, appLang: lang }));
  // Windows and Linux hear through an on-device model: a stand-in that looks downloaded (sizes only), so voice is on.
  standInModel(path.join(dir, 'models', MODEL.id));
  const child = spawn(process.execPath, [SIDEKICK], { env, stdio: ['pipe', 'pipe', 'pipe'] });
  procs.push(child);
  const out = [], waiters = [];
  let buf = '', err = '';
  child.stderr.on('data', (d) => { err += d; });
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      let m; try { m = JSON.parse(line); } catch { continue; }
      out.push(m);
      for (const w of [...waiters]) if (w.pred(m)) { waiters.splice(waiters.indexOf(w), 1); w.res(m); }
    }
  });
  const next = (pred, what, from = out.length, ms = 15000) => {
    const seen = out.slice(from).find(pred);
    if (seen) return Promise.resolve(seen);
    return new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error(`timed out waiting for ${what}\nstderr:\n${err.slice(-2000)}`)), ms);
      waiters.push({ pred, res: (m) => { clearTimeout(t); res(m); } });
    });
  };
  const send = (m) => child.stdin.write(`${JSON.stringify(m)}\n`);
  return { out, next, send, data: dir, child, stderr: () => err };
}
const isSay = (text) => (m) => m.type === 'ui' && m.msg?.kind === 'say' && m.msg.text === text;
const says = (s, text) => s.out.filter(isSay(text)).length;
const silent = (mic, mode = 'classic') => ({ type: 'voice_error', code: 'mic_silent', mode, mic, tried: mic ? [mic, 'MacBook Pro Microphone'] : [] });

try {
  // ---------- mic_silent, in English ----------
  {
    const s = await sidecar('en');
    await s.next((m) => m.type === 'keybinds', 'startup', 0);
    s.send({ type: 'ui_ready' });
    let from = s.out.length;
    s.send(silent('AirPods Pro'));
    await s.next(isSay(EN_NAMED), 'the mic_silent notice with the mic name', from);
    // The same mic again (the helper's next take, or another call): not said again.
    from = s.out.length;
    s.send(silent('AirPods Pro'));
    await settle(700);
    assert.equal(says(s, EN_NAMED), 1, 'said once per mic');
    assert.ok(!s.out.slice(from).some((m) => m.type === 'ui' && m.msg?.kind === 'say'), 'nothing else is said for the repeat (no generic hearing problem)');
    // No mic name: the line without one.
    s.send(silent(''));
    await s.next(isSay(EN_PLAIN), 'the notice without a mic name');
    // Live mode with no call open: the same notice (once for that mic), and nothing breaks.
    s.send(silent('USB Mic', 'live'));
    await s.next(isSay("I'm not getting any sound from the microphone USB Mic. Pick another in Listening > Microphone."), 'live mode notice');
    // These four in the log, whole, in whatever order they were written.
    const lines = await logWith(s.data, (l) => rows(l, 'mic_silent').length >= 4), sorted = (all) => all.map((r) => JSON.stringify(r)).sort();
    const airpods = { mode: 'classic', mic: 'AirPods Pro', tried: ['AirPods Pro', 'MacBook Pro Microphone'] };
    const want = sorted([airpods, airpods, { mode: 'classic', mic: '', tried: [] }, { mode: 'live', mic: 'USB Mic', tried: ['USB Mic', 'MacBook Pro Microphone'] }]);
    const logged = sorted(rows(lines, 'mic_silent'));
    assert.deepEqual(logged, want, `every mic_silent is logged, whole, and nothing more; the log has ${logged.length}:\n${logged.join('\n')}`);
    assert.ok(!lines.some((l) => / problem /.test(l) && /mic_silent/.test(l)), 'not the generic hearing problem');
    // Words heard again: the mic works, so a later silence is said again.
    s.send({ type: 'voice', text: 'hello there' });
    await settle(200);
    from = s.out.length;
    s.send(silent('AirPods Pro'));
    await s.next(isSay(EN_NAMED), 'said again after the mic was heard', from);
    s.child.kill();
  }

  // ---------- mic_silent, in Portuguese ----------
  {
    const s = await sidecar('pt-BR');
    await s.next((m) => m.type === 'keybinds', 'startup', 0);
    s.send({ type: 'ui_ready' });
    s.send(silent('AirPods Pro'));
    await s.next(isSay(PT_NAMED), 'the pt-BR notice with the mic name');
    s.send(silent('AirPods Pro'));
    s.send(silent(''));
    await s.next(isSay(PT_PLAIN), 'the pt-BR notice without a mic name');
    await settle(300);
    assert.equal(says(s, PT_NAMED), 1, 'said once per mic in Portuguese too');
    s.child.kill();
  }

  // ---------- EPIPE: the shell closes stdout (the app quitting), then stdin ----------
  {
    const s = await sidecar('en');
    await s.next((m) => m.type === 'keybinds', 'startup', 0);
    s.child.stdout.destroy(); // the shell stops reading: the sidecar's next write gets EPIPE
    await settle(100);
    s.send(silent('AirPods Pro')); // writes a bubble to the closed stdout
    s.send(silent(''));
    await settle(500);
    // (Waited for now: what isn't written yet when it exits never will be.)
    await logWith(s.data, (l) => rows(l, 'stdout_error').length);
    assert.equal(s.child.exitCode, null, 'still running after writing to a closed stdout');
    const code = new Promise((r) => s.child.once('exit', (c) => r(c)));
    s.child.stdin.end(); // the app quit: the sidecar saves and exits on its own
    assert.equal(await code, 0, `exits cleanly, not through the uncaught exception handler\n${s.stderr().slice(-1500)}`);
    assert.doesNotMatch(s.stderr(), /uncaught exception|EPIPE/, 'no uncaught EPIPE');
    const errs = rows(logLines(s.data), 'stdout_error');
    assert.equal(errs.length, 1, 'the closed stdout is logged once');
    assert.match(JSON.stringify(errs[0]), /EPIPE/);
  }

  // ---------- a Live call that stops for quota or credit ----------
  {
    for (const r of ['got status: 429 Too Many Requests', 'RESOURCE_EXHAUSTED', 'You exceeded your current quota, please check your plan and billing details.', 'Your credit balance is too low', 'insufficient_quota'])
      assert.equal(reasonFor(r), 'quota', r);
    assert.equal(reasonFor('API key not valid. Please pass a valid API key.'), 'key', 'a bad key is still a key');
    for (const r of ['socket hang up', 'response: 500', '']) assert.equal(reasonFor(r), null, r);

    const quotaCall = async (lang, how, trouble = false) => {
      I18N.set(lang);
      const calls = [];
      const connect = async (params) => {
        if (how === 'connect') throw new Error('got status: 429 Too Many Requests. {"error":{"status":"RESOURCE_EXHAUSTED"}}');
        const s = { params, sendRealtimeInput() {}, sendClientContent() {}, sendToolResponse() {}, close() {}, drop: (e) => params.callbacks.onclose(e) };
        calls.push(s);
        return s;
      };
      const asks = [], spoken = [], sends = [], logs = [], told = [];
      const call = createLiveCall({
        makeBrain: async (emit) => createLiveBrain({ emit, connect, key: 'k', tools: [], system: () => 'You are Jarvis.' }),
        ui: () => {}, send: (m) => sends.push(m), ask: async (o) => { asks.push(o); return null; }, toClassic: () => {},
        speak: (t) => spoken.push(t), trouble: (...a) => { told.push(a); return trouble; }, log: (kind, data) => logs.push([kind, data]),
      });
      await call.toggle();
      if (how === 'close') {
        await until(() => calls.length === 1);
        calls[0].drop({ code: 1011, reason: 'You exceeded your current quota, please check your plan and billing details.' });
      }
      await until(() => (trouble ? told : asks).length === 1);
      assert.equal(call.open, false, 'the call is over');
      return { asks, spoken, sends, logs, told };
    };
    {
      const { asks, spoken, sends, logs } = await quotaCall('en', 'close');
      assert.equal(asks[0].placeholder, EN_QUOTA, 'the card (the bubble) says it');
      assert.deepEqual(spoken, [], 'only on screen: nothing is said aloud');
      assert.deepEqual(sends.filter((m) => m.type === 'live_capture').at(-1), { type: 'live_capture', on: false }, 'the call mic stops');
      assert.ok(logs.some(([k, d]) => k === 'live_end' && d.why === 'quota'));
      assert.ok(logs.some(([k, d]) => k === 'live_error' && d.reason === 'quota'));
    }
    {
      const { asks, spoken } = await quotaCall('pt-BR', 'close');
      assert.equal(asks[0].placeholder, PT[EN_QUOTA] ?? EN_QUOTA); // until it's translated (i18n.test.mjs says so)
      assert.deepEqual(spoken, []);
    }
    {
      const { asks, spoken } = await quotaCall('en', 'connect'); // refused before it opens (a 429 on the handshake)
      assert.equal(asks[0].placeholder, EN_QUOTA);
      assert.deepEqual(spoken, []);
    }
    { // In the app that's a line with its own buttons (gemini-limit.test.mjs): told with Google's own words, and then no card.
      const { asks, told } = await quotaCall('en', 'close', true);
      await settle(50); assert.deepEqual(asks, []);
      assert.deepEqual(told, [['quota', 'You exceeded your current quota, please check your plan and billing details.', null]]);
    }
    I18N.set('en');
    assert.equal(liveErrorText('quota'), EN_QUOTA);
    // Other failures aren't said aloud (unchanged): only their card.
    const spoken = [], asks = [];
    const call = createLiveCall({ makeBrain: async (emit) => createLiveBrain({ emit, connect: async () => { throw new Error('socket hang up'); }, key: 'k', tools: [], system: () => '' }),
      ui: () => {}, send: () => {}, ask: async (o) => { asks.push(o); return null; }, toClassic: () => {}, speak: (t) => spoken.push(t) });
    await call.toggle();
    await until(() => asks.length === 1);
    assert.deepEqual(spoken, []);
  }
  console.log('mic-silent tests passed');
} finally {
  for (const p of procs) try { p.kill(); } catch {}
}
