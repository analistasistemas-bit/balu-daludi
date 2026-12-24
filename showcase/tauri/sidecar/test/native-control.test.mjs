// Slice 3 "Control and safety", native half: the shell (Rust) and the macOS voice helper (Swift) carry the messages
// the sidecar relies on (see the slice contract). The Rust and Swift can't build here, so this checks their source:
// the pause hotkey slot and its default, mic_pause forwarded as {"cmd":"pause"} (and sent again to a restarted
// helper), esc_guard, the double Esc (stop_all within 700 ms), control_watch / user_took_over, and the Swift helper
// handling "pause". Run: node test/native-control.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const main = src('../../src-tauri/src/main.rs');
const voice = src('../../src-tauri/src/voice.rs');
const control = src('../../src-tauri/src/control.rs');
const sidecar = src('../../src-tauri/src/sidecar.rs');
const swift = src('../../src-tauri/voice/main.swift');
const win = src('../../src-tauri/voice-win/src/main.rs');

// ---------- pause hotkey ----------
assert.match(main, /\(3, "pause"\)/, 'keybinds: a 4th slot "pause"');
assert.match(main, /set_hotkey\(3, "Control\+Alt\+KeyM"\)/, 'pause shortcut registered by default (⌃⌥M)');
assert.match(voice, /\[&SUMMON_ID, &SNAP_ID, &LIST_ID, &PAUSE_ID\]/, 'set_hotkey knows the pause slot');
assert.match(voice, /HotKey>; 4\]/, 'four hotkey slots');
assert.match(voice, /accel\.trim\(\)\.is_empty\(\)/, 'an empty accelerator removes the shortcut');
assert.match(voice, /"type": "mic_pause_toggle", "via": "hotkey"/, 'the pause hotkey tells the sidecar');
assert.match(voice, /!summon && !snap && !list && !pause/, 'the pause hotkey goes through the shortcut path (cancel_voice)');
assert.ok(voice.indexOf('cancel_voice(&app2)') < voice.indexOf('"mic_pause_toggle"'), 'the ⌃⌥ press is dropped as a talk first');

// ---------- mic_pause -> helper ----------
assert.match(main, /Some\("mic_pause"\) => voice::set_mic_pause\(/);
assert.match(voice, /MIC_PAUSED\.store\(on/, 'remembered');
assert.match(voice, /"cmd": "pause", "on": on/, 'forwarded as cmd pause');
const start = voice.slice(voice.indexOf('pub(crate) fn start_voice'), voice.indexOf('pub(crate) fn stop_voice'));
assert.match(start, /MIC_PAUSED\.load[\s\S]*"cmd": "pause", "on": true/, 'sent again to a (re)started helper');

// ---------- esc_guard ----------
assert.match(main, /Some\("esc_guard"\) => voice::set_esc_guard\(/);
assert.match(voice, /hold_esc\(up \|\| ESC_GUARD\.load/, 'Esc held while an overlay shows Jarvis or the guard is on');
assert.match(voice, /hold_esc\(up \|\| on\)/);
assert.match(sidecar, /set_esc_guard\(&app2, false\)/, 'a sidecar that died leaves no guard behind');

// ---------- double Esc ----------
assert.match(voice, /DOUBLE_ESC: Duration = Duration::from_millis\(700\)/, '700 ms');
assert.match(voice, /fn double_esc\(prev: Option<Instant>, now: Instant\) -> bool/);
assert.match(voice, /"type": "stop_all", "via": "esc2"/);
assert.match(voice, /fn a_second_esc_within_700_ms_stops_everything/, 'unit test for the timing');
// The single Esc still does today's step (overlay esc / panel hide) before the pair check.
const escBlock = voice.slice(voice.indexOf('if esc {'), voice.indexOf('"stop_all"'));
assert.match(escBlock, /"kind": "esc"/);
assert.match(escBlock, /hide_panel\(&app2, "esc"\)/);

// ---------- control_watch / user_took_over ----------
assert.match(main, /^mod control;/m);
assert.match(main, /Some\("control_watch"\) => control::set_control_watch\(/);
assert.match(control, /CGEventSourceSecondsSinceLastEventType/, 'macOS: HID idle time');
assert.match(control, /const HID: i32 = 1;/, 'kCGEventSourceStateHIDSystemState');
assert.match(control, /GetLastInputInfo/, 'Windows: last input');
assert.match(control, /Duration::from_millis\(150\)/, 'polled every ~150 ms');
assert.match(control, /"type": "user_took_over", "input": input/);
assert.match(control, /compare_exchange\(gen, gen \+ 1/, 'one message per watch, then it stops');
assert.match(control, /pub\(crate\) fn took_over\(elapsed: f64, any_idle: f64, key_idle: Option<f64>\)/);
assert.match(control, /"keyboard"/);
assert.match(control, /"mouse"/);
assert.match(control, /#\[cfg\(test\)\]/, 'unit tests for the decision');
assert.match(sidecar, /set_control_watch\(&app2, false\)/);

// ---------- Swift helper: {"cmd":"pause"} ----------
assert.match(swift, /case "pause": let on = msg\["on"\] as\? Bool == true; DispatchQueue\.main\.async \{ voice\.setPaused\(on\) \}/);
assert.match(swift, /func setPaused\(_ on: Bool\)/);
assert.match(swift, /private\(set\) var micPaused = false/);
assert.match(swift, /wakeOn && !wakeHold && !micPaused &&/, 'no wake listening while paused');
assert.match(swift, /guard phase == \.idle, !liveMode, !micPaused else \{ return \}/, 'no auto-listen while paused');
assert.match(swift, /if micPaused \{\n\s+if phase == \.wake \{ stopWake\(\) \}\n\s+return\n\s+\}\n\n\s+switch phase \{/, 'the chords are ignored while paused');

// ---------- Windows and Linux helper: {"cmd":"pause"} too (its cargo tests run it) ----------
const at = win.indexOf('Ev::Cmd(msg) => match msg.get("cmd")');
assert.ok(at >= 0, 'voice-win matches on cmd');
const cmds = win.slice(at);
assert.match(cmds.slice(0, 4000), /Some\("pause"\) => self\.set_paused\(/);
assert.match(cmds.slice(0, 4000), /_ => \{\}/, 'an unknown cmd is ignored');
assert.match(win, /if self\.mic_paused \{\n\s+if chord && !prev && !self\.blocked \{\n\s+emit\(json!\(\{ "type": "paused_press" \}\)\);\n\s+\}\n\s+return;/, 'paused, the chord only tells the app');

console.log('native-control tests: passed');
