// For tests of Live and Gemini's voice in the app itself (not a test itself): the real sidecar in a fresh home, Live on
// (livemac.mjs), a stand-in for Google (livefake.mjs), a scripted model and a made-up Gemini key. No network, no mic.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { APP_FOLDER } from '../identity.mjs';
import { createSecrets } from '../secrets.mjs';
import { killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';

const temps = [], temp = (n) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), n)); temps.push(d); return d; };
process.on('exit', () => { killAll(); for (const d of temps) fs.rmSync(d, { recursive: true, force: true }); });
export const until = async (f, what, ms = 10000) => { for (const end = Date.now() + ms; Date.now() < end; await settle(15)) if (await f()) return; assert.fail(`timed out: ${what}`); };
export const only = process.argv.slice(2).join(' ');
const failed = [];
let open = [];
/** One check; what it opened is closed after it. */
export const check = async (name, f) => {
  if (!name.includes(only)) return;
  try { await f(); console.log(`ok   ${name}`); } catch (e) { failed.push(name); console.error(`FAIL ${name}\n     ${String(e.stack).split('\n').slice(0, 8).join('\n     ')}`); }
  for (const a of open.splice(0)) a.s.child.kill();
};
let model = null;
export const finish = (name) => { killAll(); model?.close(); if (failed.length) { console.error(`${name}: ${failed.length} failed`); process.exit(1); } console.log(`${name} tests passed`); process.exit(0); };

// Linux: a fake secret-tool on a file per data folder, never the real keyring.
if (process.platform === 'linux') {
  const bin = temp('balu-bin-');
  fs.writeFileSync(path.join(bin, 'secret-tool'), `#!${process.execPath}
const fs = require('fs'); const f = process.env.JARVIS_DATA_DIR + '/keyring.json'; const a = process.argv.slice(2);
const all = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {}, id = a.slice(a.indexOf('service')).join(' ');
if (a[0] === 'lookup') { if (id in all) process.stdout.write(all[id]); else process.exit(1); }
else { if (a[0] === 'store') all[id] = fs.readFileSync(0, 'utf8'); else delete all[id]; fs.writeFileSync(f, JSON.stringify(all)); }
`, { mode: 0o755 });
  process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;
}
/** ai: with the scripted model connected. */
export async function liveApp({ settings = {}, env = {}, ai = true, root = temp('balu-live-app-') } = {}) {
  model ??= await scriptedModel();
  const data = path.join(root, APP_FOLDER, 'Data'), wire = temp('balu-live-wire-');
  fs.mkdirSync(data, { recursive: true });
  process.env.JARVIS_DATA_DIR = root; await createSecrets({ dataDir: data }).set('gemini-tts', 'made-up-key'); delete process.env.JARVIS_DATA_DIR;
  const kept = path.join(data, 'settings.json'), had = fs.existsSync(kept) ? JSON.parse(fs.readFileSync(kept, 'utf8')) : {};
  const s = await sidecar({ prefix: 'balu-live-home-', settings: { allowActions: true, voiceMode: 'live', liveScreenNoticed: true, geminiKeySaved: true, tts: 'gemini', replies: 'voice', ...settings, ...had },
    env: { JARVIS_DATA_DIR: root, JARVIS_SESSION: 'x11', JARVIS_PAUSED_PRESS_MS: '100', BALU_FAKE_LIVE: wire, NODE_OPTIONS: ['livefake', 'livemac'].map((f) => `--import=${new URL(`./${f}.mjs`, import.meta.url)}`).join(' '), ...env } });
  temps.push(s.home);
  const lines = (f) => (fs.existsSync(path.join(wire, f)) ? fs.readFileSync(path.join(wire, f), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const put = (f, text) => (text === null ? fs.rmSync(path.join(wire, f), { force: true }) : fs.writeFileSync(path.join(wire, f), text));
  const server = (m) => fs.appendFileSync(path.join(wire, 'in.jsonl'), `${JSON.stringify(m)}\n`);
  const isStrip = (m) => m.type === 'ui' && m.msg?.kind === 'strip' && !m.msg.gone;
  const a = {
    s, model, mark: () => s.out.length, next: (pred, what, from, ms = 6000) => s.next(pred, what, from, ms),
    none: (pred, what, from) => assert.ok(!s.out.slice(from).some(pred), what),
    isLive: (m, state) => m.type === 'ui' && m.msg?.kind === 'live' && m.msg.state === state,
    /** Calls Google let open so far; and how many times its voice was asked. */
    opened: () => lines('out.jsonl').filter((x) => x.open).length, voiced: () => lines('spoken.jsonl'),
    tap: async () => { const n = a.opened(); s.send({ type: 'live_toggle' }); await until(() => a.opened() > n, 'the call'); await settle(100); },
    /** That many seconds of her voice, all at once, as Gemini sends it ahead of playback. */
    voice: (secs) => server({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: Buffer.alloc(secs * 48_000).toString('base64') } }] } } }),
    hear: (text) => server({ serverContent: { inputTranscription: { text } } }),
    answer: (text) => { server({ serverContent: { outputTranscription: { text } } }); server({ serverContent: { turnComplete: true } }); },
    /** Google closes the call; refuses the next ones (null: no more); answers its voice with an error (null: no more). */
    drop: (reason, code = 1011) => server({ $close: { code, reason } }), refuse: (text) => put('refuse.txt', text), mute: (o) => put('tts.json', o && JSON.stringify(o)),
    /** The app's own line on screen (host.js onStrip): the next one, all of them, and a click on a button of it. */
    strip: async (from, ms) => (await a.next(isStrip, 'the line', from, ms)).msg, strips: (from) => s.out.slice(from).filter(isStrip).map((m) => m.msg),
    press: (m, i) => s.send({ type: 'answer', id: m.id, text: i, via: 'click', from: 'overlay' }),
    say: (text) => s.send({ type: 'chat_send', text, from: 'dashboard' }),
    /** The voice's key was read (it comes a moment after the app starts, later on a busy computer): replies can be spoken. */
    voiceReady: async () => {
      const from = a.mark();
      await until(async () => { s.send({ type: 'panel_open' }); await settle(100); return s.out.slice(from).some((m) => m.type === 'panel' && m.msg?.kind === 'state' && m.msg.state.geminiKey); }, 'the voice key', 20000);
      s.send({ type: 'panel_closed' }); await settle(50);
    },
    settings: () => JSON.parse(fs.readFileSync(kept, 'utf8')),
    logs: () => fs.readdirSync(data, { recursive: true }).map(String).filter((f) => /\.log$/.test(f)).map((f) => fs.readFileSync(path.join(data, f), 'utf8')).join(''),
    /** The app quit and opened again, with what it had saved. */
    again: async () => { await settle(400); s.child.kill(); await settle(200); return liveApp({ settings, env, ai, root }); },
  };
  open.push(a);
  if (ai && !had.micPaused && !had.localServers?.length) await ready(s, model.baseUrl); else { s.send({ type: 'ui_ready' }); await s.next((m) => m.type === 'mic_pause', 'started'); await settle(500); }
  return a;
}
