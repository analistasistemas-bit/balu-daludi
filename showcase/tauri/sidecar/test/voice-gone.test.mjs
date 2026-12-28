// The voice helper kept dying and the shell stopped starting it, without a word: Balu went on saying it listened. Now the
// shell tells the sidecar (voice_gone): the call ends for good, whatever waited for the mic is let go, the chip says off
// and one line on screen, never spoken, says to quit and open Balu again; so does each later try to talk.
// Reads voice.rs too, and with rustc around (RUSTC, or in PATH) runs its count of falls. Run: npm test
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { check, finish, liveApp } from './liveapp.mjs';
import { settle } from './scriptedmodel.mjs';

const GONE = 'The microphone stopped responding. Quit Balu and open it again.';
const isGone = (a, from) => a.strips(from).filter((s) => s.text === GONE);
const state = (a) => a.s.out.filter((m) => m.type === 'ui' && m.msg?.kind === 'status').at(-1)?.msg.status.state;
const isMic = (m) => (m.type === 'live_capture' && m.on) || m.type === 'listen' || m.type === 'talk_toggle';
/** The line, with no button, not spoken, and no mic nor call opened. */
const told = async (a, from) => {
  const s = await a.strip(from); assert.deepEqual([s.text, s.choices], [GONE, []]);
  await settle(500);
  assert.equal(isGone(a, from).length, 1, 'once'); a.none((m) => m.type === 'ui' && m.msg?.kind === 'said', 'not spoken', from);
  a.none(isMic, 'no mic', from); a.none((m) => a.isLive(m, 'connecting') || a.isLive(m, 'listening'), 'no call', from);
};
const gone = async (a) => { const from = a.mark(); a.s.send({ type: 'voice_gone' }); await told(a, from); return from; };

await check('a call open as the helper is given up: it ends, stays closed, the line says so and the chip says off', async () => {
  const a = await liveApp(); await a.tap(); assert.equal(state(a), 'listening');
  const from = await gone(a);
  assert.ok(a.s.out.slice(from).some((m) => a.isLive(m, 'closed')), 'hung up'); assert.equal(state(a), 'off'); assert.equal(a.opened(), 1);
  assert.ok(a.s.out.slice(from).some((m) => m.type === 'ui' && m.msg?.kind === 'voice' && m.msg.state === 'idle'), 'the listening bubble goes');
  // The shell says it again at every voice_config: told once.
  const at = a.mark(); a.s.send({ type: 'voice_gone' }); await settle(300); assert.deepEqual(a.strips(at), []);
});
await check('every try to talk after it says so again and opens nothing; a helper that is back listens as ever', async () => {
  const a = await liveApp(); await gone(a);
  for (const m of [{ type: 'live_toggle' }, { type: 'live_open' }]) { const from = a.mark(); a.s.send(m); await told(a, from); }
  let from = a.mark(); a.s.send({ type: 'mic_pause_toggle', via: 'hotkey' }); await a.next((m) => m.type === 'mic_pause' && m.on, 'paused', from);
  from = a.mark(); a.s.send({ type: 'mic_pause_toggle', via: 'hotkey' }); await told(a, from);
  from = a.mark(); a.s.send({ type: 'voice_ready' });
  await a.next((m) => m.type === 'ui' && m.msg?.kind === 'strip' && m.msg.gone, 'the line goes', from);
  await settle(300); assert.equal(state(a), 'listening'); assert.equal(a.opened(), 0); await a.tap();
});
await check('a call open at the pause, and the helper given up meanwhile: resuming opens no call', async () => {
  const a = await liveApp(); await a.tap(); let from = a.mark();
  a.s.send({ type: 'mic_pause_toggle', via: 'hotkey' }); await a.next((m) => m.type === 'mic_pause' && m.on, 'paused', from);
  await gone(a); from = a.mark(); a.s.send({ type: 'mic_pause_toggle', via: 'hotkey' }); await told(a, from); assert.equal(a.opened(), 1);
});
await check('Classic: the talk button says so, and voice switched off and on asks for the helper again', async () => {
  const a = await liveApp({ settings: { voiceMode: 'classic', voice: true } }); await gone(a); assert.equal(state(a), 'off');
  let from = a.mark(); a.s.send({ type: 'cli', action: 'talk' }); await told(a, from);
  from = a.mark(); a.s.send({ type: 'menu', id: 'voice', from: 'panel' }); await a.next((m) => m.type === 'voice_config' && !m.enabled, 'off', from);
  from = a.mark(); a.s.send({ type: 'menu', id: 'voice', from: 'panel' }); await a.next((m) => m.type === 'voice_config' && m.enabled, 'on', from);
});
await check('Classic: a circled area waiting for the mic opens the typing field at once, and the next one goes straight to it', async () => {
  const a = await liveApp({ settings: { voiceMode: 'classic', voice: true } });
  const circle = () => { const f = path.join(os.tmpdir(), `sidekick-marked-${Date.now()}.png`); fs.writeFileSync(f, 'a picture'); a.s.send({ type: 'highlight', area: { file: f } }); };
  const field = (from) => a.next((m) => m.type === 'ui' && m.msg?.kind === 'ask' && m.msg.placeholder === 'What about this?', 'the field', from, 3000); // not the 12 s it waits
  let from = a.mark(); circle(); await a.next((m) => m.type === 'listen', 'the mic', from); await settle(300);
  from = a.mark(); a.s.send({ type: 'voice_gone' }); const q = await field(from);
  a.s.send({ type: 'answer', id: q.msg.id, text: null, from: 'overlay' }); await settle(300);
  from = a.mark(); circle(); await field(from); a.none(isMic, 'no mic', from);
});
await check('no page can say it', async () => {
  const a = await liveApp(); await a.tap(); const from = a.mark();
  for (const w of ['overlay', 'panel', 'dashboard', 'onboarding']) a.s.send({ type: 'voice_gone', from: w });
  await settle(500); assert.deepEqual(a.strips(from), []); a.none((m) => a.isLive(m, 'closed'), 'the call goes on', from); assert.equal(state(a), 'listening');
});
await check('the shell: it tells when it gives up, and a helper that only just started does not clear the count', async () => {
  const src = (f) => fs.readFileSync(new URL(`../../src-tauri/src/${f}.rs`, import.meta.url), 'utf8').replace(/\r\n/g, '\n'); // LF lines, also from a Windows checkout
  const voice = src('voice'), slice = (a, b) => { const i = voice.indexOf(a), j = voice.indexOf(b, i); assert.ok(i >= 0 && j > i, `found ${a}`); return voice.slice(i, j + b.length); };
  assert.match(slice('fn voice_gone(', '\n}\n'), /to_sidecar\(app, &json!\(\{ "type": "voice_gone" \}\)\)/);
  const start = slice('pub(crate) fn start_voice(', '\n}\n');
  assert.match(start, /if falls > VOICE_TRIES \{\s*voice_gone\(&app\);\s*\} else \{\s*thread::sleep/); assert.equal(start.split('voice_gone(').length, 4, 'given up already, not started, and died too often');
  assert.match(slice('pub(crate) fn stop_voice(', '\n}\n'), /\.1\.store\(0/, 'switched off: a clean start');
  assert.equal([...voice.matchAll(/\.1\.store\(0/g)].length, 1); assert.doesNotMatch(src('main'), /Voice>\(\)\.1\.store/);
  const rustc = process.env.RUSTC || (spawnSync('rustc', ['--version']).status === 0 ? 'rustc' : '');
  if (!rustc) return console.log('no rustc: only the source is read');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voicegone-'));
  try {
    fs.writeFileSync(path.join(dir, 't.rs'), ['use std::time::Duration;', slice('const VOICE_TRIES', ';\n'), slice('const VOICE_STEADY', ';\n'), slice('pub(crate) fn voice_falls(', '\n}\n'), `#[test]\n${slice('    fn a_voice_helper_that_keeps_dying_is_given_up() {', '\n    }\n')}`].join('\n'));
    const bin = path.join(dir, process.platform === 'win32' ? 't.exe' : 't'); // Windows only runs it with .exe
    const built = spawnSync(rustc, ['--edition', '2021', '--test', '-o', bin, path.join(dir, 't.rs')], { encoding: 'utf8' }); assert.equal(built.status, 0, built.stderr);
    const ran = spawnSync(bin, { encoding: 'utf8' }); assert.equal(ran.status, 0, ran.stdout); assert.match(ran.stdout, /1 passed/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
await finish('voice-gone');
