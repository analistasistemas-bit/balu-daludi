// Control and safety (fatia 3), on the real sidekick.mjs spawned with a temp HOME and driven over stdin like the shell:
// the pause shortcut's default, pausing listening (mic_pause_toggle from the hotkey, and the panel's control) saved
// and told to the shell, transcripts dropped while paused, pausing by itself after a quiet while (reason 'silence'),
// and stopping everything (Esc twice, or the user taking the mouse back) mid-reply: the reply ends, the shell lets go
// of Esc and of watching input, and the overlay hears 'stopped'. The "model" is a fake OpenAI-style server on
// localhost that never answers, so a reply stays running until it's stopped. No network. Run: npm test
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_FOLDER } from '../identity.mjs';
import { MODEL } from '../voicemodel.mjs';

const SIDEKICK = fileURLToPath(new URL('../sidekick.mjs', import.meta.url));
const settle = (ms) => new Promise((r) => setTimeout(r, ms));

// A fake local model server: lists one model, and holds every chat request open (a reply that never ends).
const chats = [];
const server = http.createServer((req, res) => {
  if (req.method === 'GET' && /\/models$/.test(req.url)) {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ object: 'list', data: [{ id: 'fake-model', object: 'model', max_model_len: 32768 }] }));
  }
  if (req.method === 'POST' && /chat\/completions$/.test(req.url)) {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => { chats.push({ body, closed: false, res }); res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write(': hold\n\n'); });
    req.on('close', () => { const c = chats.find((x) => x.res === res); if (c) c.closed = true; });
    return;
  }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const baseUrl = `http://127.0.0.1:${server.address().port}/v1`;

const procs = [];
/** The real sidecar, in a fresh home: its messages (out), a waiter (next), and stdin (send). */
async function sidecar({ settings = {}, env: more = {}, voiceModel = true } = {}) {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-control-')));
  const env = { ...process.env, HOME: home, USERPROFILE: home, JARVIS_DATA_DIR: path.join(home, 'data'), JARVIS_LANG: 'en', ...more };
  for (const k of Object.keys(env)) if (/_API_KEY$|^JARVIS_HANDS$|^JARVIS_AGENT$|^JARVIS_UPDATES$|^LOCALAPPDATA$/.test(k)) delete env[k];
  // Where the sidecar keeps its settings and the speech model (datadir.mjs dataPaths, voicemodel.mjs modelDir).
  const dir = path.join(env.JARVIS_DATA_DIR, APP_FOLDER, 'Data'), paths = { dir, config: path.join(dir, 'settings.json') };
  fs.mkdirSync(paths.dir, { recursive: true });
  fs.writeFileSync(paths.config, JSON.stringify({ onboarded: true, setupVersion: 99, introDone: true, appLang: 'en', ...settings }));
  // Windows and Linux hear through an on-device model: a stand-in that looks downloaded (sizes only), so voice is on.
  if (voiceModel) {
    const dir = path.join(paths.dir, 'models', MODEL.id);
    fs.mkdirSync(dir, { recursive: true });
    for (const f of MODEL.files) { const fd = fs.openSync(path.join(dir, f.name), 'w'); fs.ftruncateSync(fd, f.size); fs.closeSync(fd); }
    fs.writeFileSync(path.join(dir, 'ready.json'), JSON.stringify({ id: MODEL.id }));
  }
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
  const settings_ = () => JSON.parse(fs.readFileSync(paths.config, 'utf8'));
  return { out, next, send, settings: settings_, child };
}
const isStatus = (state) => (m) => m.type === 'ui' && m.msg?.kind === 'status' && m.msg.status?.state === state;
const isType = (type, on) => (m) => m.type === type && (on === undefined || m.on === on);
const isStopped = (via) => (m) => m.type === 'ui' && m.msg?.kind === 'stopped' && m.msg.via === via;
const stopItem = (m) => m.type === 'menu' && m.items?.find((x) => x.id === 'stop');

try {
  // ---------- pausing listening ----------
  {
    const s = await sidecar();
    // The shell gets the pause shortcut with the others, and whether listening is paused (no) when voice starts.
    // Startup messages are looked for from the first one (from 0): two of them can come in one stdout chunk, and the
    // second is then already in `out` when the first one's wait ends (from out.length would skip it).
    const keys = await s.next(isType('keybinds'), 'keybinds', 0);
    if (process.platform !== 'win32') assert.equal(keys.pause, 'Control+Option+M', 'the pause shortcut defaults to Control+Option+M');
    else assert.ok(keys.pause, 'Windows has a pause shortcut too');
    for (const k of ['summon', 'snap', 'list']) assert.ok(keys[k], `keybinds still has ${k}`);
    await s.next(isType('mic_pause', false), 'mic_pause off at startup', 0);
    let from = s.out.length;
    s.send({ type: 'ui_ready' });
    const first = await s.next((m) => m.type === 'ui' && m.msg?.kind === 'status', 'the live status', from);
    assert.equal(first.msg.status.state, 'listening', 'voice on and not paused: listening');
    assert.ok(Number.isFinite(first.msg.status.since), 'the status says since when');

    // The pause hotkey: paused, saved, told to the shell, and the status says why.
    from = s.out.length;
    s.send({ type: 'mic_pause_toggle', via: 'hotkey' });
    await s.next(isType('mic_pause', true), 'mic_pause on', from);
    const paused = await s.next(isStatus('paused'), 'status paused', from);
    assert.equal(paused.msg.status.reason, 'hotkey');
    await settle(100);
    assert.equal(s.settings().micPaused, true, 'paused is saved');

    // Paused: what the voice helper still sends is dropped (no request starts).
    from = s.out.length;
    s.send({ type: 'voice', text: 'what time is it' });
    await settle(700);
    assert.ok(!s.out.slice(from).some((m) => m.type === 'esc_guard' || (m.type === 'ui' && m.msg?.kind === 'agent')), 'a transcript while paused starts nothing');
    assert.equal(chats.length, 0, 'and nothing reached the model');

    // Again: listening again.
    from = s.out.length;
    s.send({ type: 'mic_pause_toggle', via: 'hotkey' });
    await s.next(isType('mic_pause', false), 'mic_pause off', from);
    await s.next(isStatus('listening'), 'status listening', from);
    await settle(100);
    assert.equal(s.settings().micPaused, false, 'resumed is saved');

    // The panel's control does the same; the shortcut is on the panel's Shortcuts page with the others.
    s.send({ type: 'panel_open' });
    const st = (await s.next((m) => m.type === 'panel' && m.msg?.kind === 'state', 'panel state', 0, 20000)).msg.state;
    assert.equal(st.status.state, 'listening', 'the panel state has the live status');
    assert.equal(st.voice.paused, false);
    assert.equal(st.voice.autoPause, 10, 'pausing by itself defaults to 10 minutes');
    assert.deepEqual(st.voice.autoPauseChoices, [0, 5, 10, 30]);
    if (st.shortcuts) assert.ok(st.shortcuts.keys.some((k) => k.id === 'pause'), 'the Shortcuts page lists pause');
    from = s.out.length;
    s.send({ type: 'menu', id: 'micpause' });
    const viaPanel = await s.next(isStatus('paused'), 'paused from the panel', from);
    assert.equal(viaPanel.msg.status.reason, 'panel');
    await s.next((m) => m.type === 'panel' && m.msg?.state?.status?.state === 'paused' && m.msg.state.voice.paused === true, 'the panel shows paused', from);
    s.send({ type: 'menu', id: 'micpause' });
    await s.next(isStatus('listening'), 'resumed from the panel', from);

    // A new pause shortcut from the panel: recorded like the others, and one already taken is refused.
    from = s.out.length;
    s.send({ type: 'menu', id: 'shortcut:pause:Control+Alt+KeyP' });
    const rebound = await s.next(isType('keybinds'), 'keybinds after changing pause', from);
    assert.equal(rebound.pause, 'Control+Alt+KeyP');
    from = s.out.length;
    s.send({ type: 'menu', id: `shortcut:pause:${keys.summon}` });
    await s.next((m) => m.type === 'panel' && m.msg?.kind === 'note' && m.msg.bad, 'a note: that shortcut is taken', from);
    assert.ok(!s.out.slice(from).some(isType('keybinds')), 'the taken one is not used');

    // Auto pause: Never, 5, 10 or 30 minutes, saved.
    s.send({ type: 'menu', id: 'autopause:30' });
    await settle(150);
    assert.equal(s.settings().autoPauseMins, 30);
    s.send({ type: 'menu', id: 'autopause:7' });
    await settle(150);
    assert.equal(s.settings().autoPauseMins, 30, 'only the offered choices');
    s.child.kill();
  }

  // ---------- pausing by itself after a quiet while ----------
  {
    const s = await sidecar({ env: { JARVIS_AUTOPAUSE_MS: '600' } });
    await s.next(isType('mic_pause', false), 'mic_pause off at startup', 0);
    const p = await s.next(isStatus('paused'), 'paused by itself', 0, 5000);
    assert.equal(p.msg.status.reason, 'silence', 'nothing heard for a while: paused, reason silence');
    await s.next(isType('mic_pause', true), 'and the shell is told', 0);
    await settle(100);
    assert.equal(s.settings().micPaused, true);
    s.child.kill();
  }
  {
    // Never: it doesn't.
    const s = await sidecar({ settings: { autoPauseMins: 0 }, env: { JARVIS_AUTOPAUSE_MS: '300' } });
    await s.next(isType('mic_pause', false), 'mic_pause off at startup', 0);
    await settle(1200);
    assert.ok(!s.out.some(isType('mic_pause', true)), 'Never: no pause by itself');
    s.child.kill();
  }

  // ---------- stopping everything mid-reply ----------
  for (const [how, msg, via] of [['Esc twice', { type: 'stop_all', via: 'esc2' }, 'esc2'], ['the user took over', { type: 'user_took_over', input: 'mouse' }, 'user']]) {
    const s = await sidecar();
    s.send({ type: 'ui_ready' });
    await s.next(isType('mic_pause', false), 'mic_pause off at startup', 0);
    s.send({ type: 'panel_local_add', label: 'Fake box', baseUrl, images: true });
    await s.next((m) => m.type === 'menu' && /fake-model/i.test(m.items?.[0]?.label ?? ''), 'the fake model picked', 0, 20000);
    const asked = chats.length;
    let from = s.out.length;
    s.send({ type: 'voice', text: 'tell me a long story' });
    await s.next(isType('esc_guard', true), `esc_guard on while replying (${how})`, from, 20000);
    await s.next((m) => stopItem(m)?.enabled === true, 'Stop enabled', from);
    const deadline = Date.now() + 10000;
    while (chats.length === asked && Date.now() < deadline) await settle(50);
    assert.ok(chats.length > asked, 'the reply reached the model');

    from = s.out.length;
    s.send(msg);
    await s.next(isType('control_watch', false), 'control_watch off', from);
    await s.next(isType('esc_guard', false), 'esc_guard off', from);
    await s.next(isStopped(via), `ui stopped via ${via}`, from);
    await s.next((m) => stopItem(m)?.enabled === false, 'the reply ended (Stop disabled)', from);
    await s.next((m) => m.type === 'ui' && m.msg?.kind === 'agent' && m.msg.e?.type === 'done', 'the reply closed quietly', from);
    assert.ok(!s.out.slice(from).some((m) => m.type === 'ui' && m.msg?.kind === 'agent' && m.msg.e?.type === 'error'), 'no "Okay, stopping" error on top of the stopped message');
    assert.ok(s.out.slice(from).some(isType('listen_cancel')), 'listening is cancelled');
    const stoppedAt = s.out.slice(from).findIndex(isStopped(via)), offAt = s.out.slice(from).findIndex(isType('esc_guard', false));
    assert.ok(offAt < stoppedAt, 'Esc is let go before the overlay hears stopped');
    // Esc twice also pauses listening, like the pause shortcut (Control+Option+M resumes it); taking the mouse back doesn't.
    if (via === 'esc2') {
      await s.next(isType('mic_pause', true), 'Esc twice: the shell told to pause listening', from);
      const paused = await s.next(isStatus('paused'), 'Esc twice: status paused', from);
      assert.equal(paused.msg.status.reason, 'stop');
    }
    await settle(300);
    if (via === 'esc2') assert.equal(s.settings().micPaused, true, 'Esc twice: paused, and saved');
    else { assert.ok(!s.out.slice(from).some(isType('mic_pause', true)), 'took over: listening stays on'); assert.notEqual(s.settings().micPaused, true); }
    assert.ok(chats.slice(asked).every((c) => c.closed), 'the model request was dropped');
    assert.ok(!s.out.slice(from).some(isType('esc_guard', true)), 'Esc stays let go');
    s.child.kill();
  }
  console.log('control tests: passed');
} finally {
  for (const p of procs) { try { p.kill(); } catch {} }
  server.closeAllConnections?.();
  server.close();
}
