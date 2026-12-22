// Listening paused (the pause shortcut, the panel, or by itself after a quiet while) and the user tries to talk anyway
// (the talk keys, the wake word, a Live tap): told once per pause, in a bubble (and spoken when replies are), in the
// app's language, how to resume, with a Resume button that turns listening back on. The Mac helper sends
// voice_paused_press; Windows and Linux, whose helpers have no pause, still send voice/live messages that are dropped.
// The real sidekick.mjs spawned with a temp HOME and driven over stdin like the shell. No network. Run: npm test
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_FOLDER } from '../identity.mjs';
import { MODEL } from '../voicemodel.mjs';

const SIDEKICK = fileURLToPath(new URL('../sidekick.mjs', import.meta.url));
const settle = (ms) => new Promise((r) => setTimeout(r, ms));

// The pause shortcut set to Control+Alt+KeyP, as this computer says it (keyWords in sidekick.mjs).
const KEY = process.platform === 'darwin' ? 'Control + Option + P' : 'Ctrl + Alt + P';
const EN_KEY = `Listening is paused. Press ${KEY} or click Resume.`;
const EN_NOKEY = 'Listening is paused. Click Resume to turn it back on.';
const PT_KEY = `A escuta está pausada. Aperte ${KEY} ou clique em Retomar.`;
const PT_NOKEY = 'A escuta está pausada. Clique em Retomar para ligar de novo.';

const PRESS_MS = 300;
const procs = [];
/** The real sidecar, in a fresh home: its messages (out), a waiter (next), stdin (send), settings and log lines. */
async function sidecar({ lang = 'en', settings = {}, env: more = {} } = {}) {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-pausednotice-')));
  // JARVIS_SESSION x11: global shortcuts on Linux too (no Wayland), so the pause shortcut can be named.
  // JARVIS_PAUSED_PRESS_MS: the wait after a Mac talk-chord press before the notice, short here.
  const env = { ...process.env, HOME: home, USERPROFILE: home, JARVIS_DATA_DIR: path.join(home, 'data'), JARVIS_LANG: lang, JARVIS_SESSION: 'x11', JARVIS_PAUSED_PRESS_MS: String(PRESS_MS), ...more };
  for (const k of Object.keys(env)) if (/_API_KEY$|^JARVIS_HANDS$|^JARVIS_AGENT$|^JARVIS_UPDATES$|^LOCALAPPDATA$/.test(k)) delete env[k];
  const dir = path.join(env.JARVIS_DATA_DIR, APP_FOLDER, 'Data'), config = path.join(dir, 'settings.json');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(config, JSON.stringify({ onboarded: true, setupVersion: 99, introDone: true, appLang: lang, ...settings }));
  // Windows and Linux hear through an on-device model: a stand-in that looks downloaded (sizes only), so voice is on.
  const mdir = path.join(dir, 'models', MODEL.id);
  fs.mkdirSync(mdir, { recursive: true });
  for (const f of MODEL.files) { const fd = fs.openSync(path.join(mdir, f.name), 'w'); fs.ftruncateSync(fd, f.size); fs.closeSync(fd); }
  fs.writeFileSync(path.join(mdir, 'ready.json'), JSON.stringify({ id: MODEL.id }));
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
  const logs = () => {
    const ld = path.join(dir, 'logs');
    return fs.existsSync(ld) ? fs.readdirSync(ld).map((f) => fs.readFileSync(path.join(ld, f), 'utf8')).join('').split('\n').filter(Boolean) : [];
  };
  const saved = () => JSON.parse(fs.readFileSync(config, 'utf8'));
  return { out, next, send, logs, saved, child };
}
const isAsk = (text) => (m) => m.type === 'ui' && m.msg?.kind === 'ask' && (text === undefined || m.msg.placeholder === text);
const asks = (s, from = 0) => s.out.slice(from).filter(isAsk());
const isType = (type, on) => (m) => m.type === type && (on === undefined || m.on === on);
const isStatus = (state) => (m) => m.type === 'ui' && m.msg?.kind === 'status' && m.msg.status?.state === state;
const withKey = { keys: { pause: 'Control+Alt+KeyP' } }, noKey = { keys: { pause: '' } };
/** Started paused, the overlay up. */
async function paused(o) {
  const s = await sidecar({ ...o, settings: { micPaused: true, ...o.settings } });
  await s.next(isType('keybinds'), 'startup', 0);
  s.send({ type: 'ui_ready' });
  await settle(200);
  return s;
}

try {
  // ---------- English, with a pause shortcut: once per pause, Not now, reset after resuming, Resume ----------
  {
    const s = await paused({ settings: withKey });
    let from = s.out.length;
    s.send({ type: 'voice', text: 'what time is it' }); // Windows/Linux: the helper has no pause, its words arrive
    const card = await s.next(isAsk(EN_KEY), 'the paused notice, naming the pause shortcut', from);
    assert.deepEqual(card.msg.choices, ['Resume', 'Not now'], 'a Resume button (and Not now)');
    // More tries in the same pause: the wake word, a Live tap, the Mac's talk keys, more words. Only logged.
    s.send({ type: 'live_wake' });
    s.send({ type: 'live_toggle' });
    s.send({ type: 'voice_paused_press' });
    s.send({ type: 'voice', text: 'hello?' });
    await settle(600);
    assert.equal(asks(s, from).length, 1, 'said once per pause');
    assert.ok(!s.out.slice(from).some(isType('mic_pause')), 'still paused: nothing resumed on its own');
    // Not now: closed, still paused, and later tries still say nothing.
    s.send({ type: 'answer', id: card.msg.id, text: null, from: 'overlay' });
    s.send({ type: 'voice', text: 'anyone there' });
    await settle(400);
    assert.equal(asks(s, from).length, 1, 'Not now: not said again in this pause');
    assert.equal(s.saved().micPaused, true);
    const lines = s.logs();
    assert.ok(lines.filter((l) => / voice_paused /.test(l)).length >= 4, 'every drop is still logged');
    assert.ok(lines.filter((l) => / live_paused /.test(l)).length >= 2, 'the Live drops too');
    assert.equal(lines.filter((l) => / paused_notice /.test(l)).length, 1, 'one notice');
    assert.ok(!s.out.slice(from).some((m) => m.type === 'esc_guard' && m.on), 'what is dropped still starts nothing');

    // Resumed with the shortcut, paused again: a new pause, told again (here by the wake word).
    from = s.out.length;
    s.send({ type: 'mic_pause_toggle', via: 'hotkey' });
    await s.next(isType('mic_pause', false), 'resumed', from);
    s.send({ type: 'mic_pause_toggle', via: 'hotkey' });
    await s.next(isType('mic_pause', true), 'paused again', from);
    s.send({ type: 'live_wake' });
    const again = await s.next(isAsk(EN_KEY), 'told again in the new pause', from);
    // Resume: listening again, saved, and the shell and status are told.
    s.send({ type: 'answer', id: again.msg.id, text: 'yes', from: 'overlay' });
    await s.next(isType('mic_pause', false), 'Resume turns listening back on', from);
    await s.next(isStatus('listening'), 'status listening', from);
    await settle(150);
    assert.equal(s.saved().micPaused, false, 'resumed is saved');
    // Listening: words go through again, and no notice.
    const n = asks(s).length;
    s.send({ type: 'voice_paused_press' }); // a late one from the helper: not paused, nothing said
    await settle(300);
    assert.equal(asks(s).length, n, 'not paused: no notice');
    s.child.kill();
  }

  // ---------- English, no pause shortcut; resuming another way closes the bubble ----------
  {
    const s = await paused({ settings: noKey });
    let from = s.out.length;
    s.send({ type: 'voice_paused_press' }); // the Mac helper: talk keys held while paused
    const card = await s.next(isAsk(EN_NOKEY), 'the no-shortcut notice', from);
    assert.deepEqual(card.msg.choices, ['Resume', 'Not now']);
    from = s.out.length;
    s.send({ type: 'menu', id: 'micpause' }); // resumed from the panel instead
    await s.next(isType('mic_pause', false), 'resumed from the panel', from);
    await s.next((m) => m.type === 'ui' && m.msg?.kind === 'cancel_ask' && m.msg.id === card.msg.id, 'the notice bubble closes', from);
    // Paused again from the panel: a new pause, so a Live tap tells again.
    s.send({ type: 'menu', id: 'micpause' });
    await s.next(isType('mic_pause', true), 'paused from the panel', from);
    s.send({ type: 'live_toggle' });
    await s.next(isAsk(EN_NOKEY), 'told again after resuming and pausing', from);
    s.child.kill();
  }

  // ---------- the pause shortcut (⌃⌥M) starts with the talk chord: a press then a resume says nothing ----------
  {
    const s = await paused({ settings: withKey });
    let from = s.out.length;
    s.send({ type: 'voice_paused_press' }); // ⌃⌥ down...
    await settle(50);
    s.send({ type: 'mic_pause_toggle', via: 'hotkey' }); // ...then M: resumed within the wait
    await s.next(isType('mic_pause', false), 'resumed by the shortcut', from);
    await settle(PRESS_MS * 3);
    assert.equal(asks(s, from).length, 0, 'no bubble when the press was the shortcut resuming');
    assert.ok(!s.logs().some((l) => / paused_notice /.test(l)), 'and no notice');
    // Paused again, a press with no resume: the notice comes after the wait, once.
    s.send({ type: 'mic_pause_toggle', via: 'hotkey' });
    await s.next(isType('mic_pause', true), 'paused again', from);
    from = s.out.length;
    const t0 = Date.now();
    s.send({ type: 'voice_paused_press' });
    s.send({ type: 'voice_paused_press' });
    const card = await s.next(isAsk(EN_KEY), 'the notice after a press with no resume', from);
    assert.ok(Date.now() - t0 >= PRESS_MS - 20, 'given only after the wait');
    await settle(PRESS_MS * 2);
    assert.equal(asks(s, from).length, 1, 'two presses, one notice');
    // Resume, as the overlay answers a click on the first choice (host.js finishAsk: text 'yes').
    s.send({ type: 'answer', id: card.msg.id, text: 'yes', from: 'overlay' });
    await s.next(isType('mic_pause', false), 'Resume resumes', from);
    s.child.kill();
  }

  // ---------- paused by itself after a quiet while: the same notice ----------
  {
    const s = await sidecar({ settings: withKey, env: { JARVIS_AUTOPAUSE_MS: '400' } });
    await s.next(isType('keybinds'), 'startup', 0);
    s.send({ type: 'ui_ready' });
    await s.next(isStatus('paused'), 'paused by itself', 0, 5000);
    const from = s.out.length;
    s.send({ type: 'voice', text: 'hey' });
    await s.next(isAsk(EN_KEY), 'the notice after the auto-pause', from);
    s.child.kill();
  }

  // ---------- Portuguese, with and without a pause shortcut ----------
  {
    const s = await paused({ lang: 'pt-BR', settings: withKey });
    const from = s.out.length;
    s.send({ type: 'live_open' });
    const card = await s.next(isAsk(PT_KEY), 'the pt-BR notice with the shortcut', from);
    assert.deepEqual(card.msg.choices, ['Retomar', 'Agora não']);
    s.send({ type: 'voice', text: 'oi' });
    await settle(400);
    assert.equal(asks(s, from).length, 1, 'once in Portuguese too');
    s.send({ type: 'answer', id: card.msg.id, text: 'yes', from: 'overlay' });
    await s.next(isType('mic_pause', false), 'Retomar resumes', from);
    s.child.kill();
  }
  {
    const s = await paused({ lang: 'pt-BR', settings: noKey });
    const from = s.out.length;
    s.send({ type: 'voice_paused_press' });
    const card = await s.next(isAsk(PT_NOKEY), 'the pt-BR notice without a shortcut', from);
    assert.deepEqual(card.msg.choices, ['Retomar', 'Agora não']);
    s.child.kill();
  }
  console.log('paused notice tests: passed');
} finally {
  for (const p of procs) if (p.exitCode === null) p.kill();
}
