// While listening is paused, the talk chord (⌃⌥) used to be ignored silently on macOS. Now the voice helper reports
// each new press as {"type":"paused_press"} (still without opening the mic) and the app relays it to the sidecar as
// {"type":"voice_paused_press"}, so it can say how to resume. Swift can't be built here (Linux), so this reads the
// sources. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

// LF lines even from a Windows checkout (CRLF), so a slice ends where its function does.
const read = (rel) => fs.readFileSync(fileURLToPath(new URL(`../../src-tauri/${rel}`, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const main = read('voice/main.swift');
const rs = read('src/voice.rs');
const body = (src, start, end) => {
  const i = src.indexOf(start);
  assert.ok(i >= 0, `found ${start}`);
  const j = src.indexOf(end, i + start.length);
  return src.slice(i, j < 0 ? undefined : j);
};

// ---------- the helper ----------
const tick = body(main, '    func tick() {', '\n    }\n');
// started is set only on the frame the chord goes down (not while held, not when blocked by a shortcut).
assert.match(tick, /let started = pressed != nil && pressed != prevPressed && !blocked \? pressed : nil/, 'started is the press edge only');
assert.match(tick, /\n        if micPaused && started == \.talk \{ emit\(\["type": "paused_press"\]\) \}\n        if micPaused \{\n/, 'a new talk-chord press while paused is reported, right before the paused branch');
const paused = body(tick, '        if micPaused {', '\n        }\n');
assert.match(paused, /\n\s*return$/, 'and the paused branch still returns before any take can start');
assert.doesNotMatch(paused, /\barm\(|startWake\(|handsFree/, 'paused never opens the mic');
assert.equal((main.match(/"paused_press"/g) || []).length, 1, 'emitted in one place only');
assert.ok(tick.indexOf('if micPaused {') < tick.indexOf('switch phase {'), 'the paused check comes before the phases');

// ---------- the app ----------
const live = body(rs, 'fn live_line(msg: &Value) -> Option<Value> {', '\n}\n');
assert.match(live, /Some\("paused_press"\) => Some\(json!\(\{ "type": "voice_paused_press" \}\)\)/, 'relayed to the sidecar as voice_paused_press');
// live_line runs on every helper line before handle_voice (and its onboarding/overlay routing), like live_toggle.
assert.match(rs, /if let Some\(m\) = live_line\(&msg\) \{\n\s*to_sidecar\(&app, &m\);\n\s*continue;/, 'live_line lines go straight to the sidecar');
assert.match(rs, /live_line\(&json!\(\{ "type": "paused_press" \}\)\), Some\(json!\(\{ "type": "voice_paused_press" \}\)\)/, 'a Rust unit test pins it too');

console.log('paused-press-swift: ok');
