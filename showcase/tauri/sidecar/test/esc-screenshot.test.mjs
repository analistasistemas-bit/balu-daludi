// Taking a screenshot hung up the Live call: the Esc that cancels one (Cmd+Shift+4, 5), or that macOS sends as it ends,
// reached the global Esc, and Esc hangs a call up (host.js). An Esc that belongs to a screenshot now does nothing.
// Reads voice.rs, and with rustc around (RUSTC, or in PATH) runs its Esc logic and unit tests. Run: npm test
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const src = fs.readFileSync(process.env.VOICE_RS || new URL('../../src-tauri/src/voice.rs', import.meta.url), 'utf8').replace(/\r\n/g, '\n'); // LF lines, also from a Windows checkout
const slice = (start, end) => {
  const i = src.indexOf(start);
  assert.ok(i >= 0, `found ${start}`);
  const j = src.indexOf(end, i);
  assert.ok(j > i, `found the end of ${start}`);
  return src.slice(i, j + end.length);
};

// ---------- the handler: a screenshot's Esc stops before anything is told ----------
const handler = slice('        if esc {\n', '        if !summon');
const left = handler.indexOf('if esc_is_shots(');
assert.ok(left > 0, 'an Esc that belongs to a screenshot stops there');
assert.match(handler.slice(left), /^if esc_is_shots\(shot\.is_some\(\), seen, pair, Instant::now\(\)\) \{\n\s*return eprintln!/, 'with only a line in the log');
for (const out of ['to_overlays(', 'hide_panel(', 'tour_esc(', '"stop_all"']) assert.ok(handler.indexOf(out) > left, `${out} comes after it`);
assert.match(handler, /let shot = shots::open\(\);[^]*\*last = if shot\.is_some\(\) \{ None \} else \{ next \};/, 'the windows are read at the press, not only by the watcher');
assert.match(handler, /EscTo::Overlays => to_overlays\(&app2, &json!\(\{ "kind": "esc" \}\)\)[^]*if pair \{\n\s*to_sidecar\(&app2, &json!\(\{ "type": "stop_all", "via": "esc2" \}\)\)/, 'any other Esc goes where it went, and a pair still stops everything');
// While one is open the hotkey is let go, so Esc reaches the screenshot; it's held again after.
assert.match(src, /let any = any && !SHOT_OPEN\.load\(Ordering::Relaxed\);/);
assert.match(src, /SHOT_OPEN\.swap\(open, Ordering::Relaxed\) != open \{\n\s*let _ = app\.run_on_main_thread\(\|\| hold_esc\(ESC_WANTED\.load\(Ordering::Relaxed\)\)\)/);
// Owners, sizes and held modifiers need no permission; names, images and key taps would.
const shots = slice('mod shots {', '\n}\n');
assert.doesNotMatch(shots, /kCGWindowName|CGWindowListCreateImage|CGEventTapCreate|IOHIDRequestAccess|AXIsProcessTrusted/, 'nothing that asks for a permission');

// ---------- the logic, run ----------
const rustc = process.env.RUSTC || (spawnSync('rustc', ['--version']).status === 0 ? 'rustc' : '');
if (rustc) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'escshot-'));
  try {
    const test = (name) => `#[test]\n${slice(`    fn ${name}() {`, '\n    }\n')}`;
    fs.writeFileSync(path.join(dir, 't.rs'), [
      'use std::time::{Duration, Instant};',
      slice('const DOUBLE_ESC', ';\n'), slice('const SHOT_ESC', ';\n'),
      ...['double_esc', 'esc_press', 'esc_is_shots', 'is_shot'].map((f) => slice(`pub(crate) fn ${f}(`, '\n}\n')),
      ...['a_second_esc_within_700_ms_stops_everything', 'the_esc_of_a_screenshot_is_left_to_it', 'only_a_screenshot_being_taken_counts'].map(test),
    ].join('\n'));
    const bin = path.join(dir, process.platform === 'win32' ? 't.exe' : 't'); // Windows only runs it with .exe
    const built = spawnSync(rustc, ['--edition', '2021', '--test', '-o', bin, path.join(dir, 't.rs')], { encoding: 'utf8' });
    assert.equal(built.status, 0, built.stderr);
    const ran = spawnSync(bin, { encoding: 'utf8' });
    assert.equal(ran.status, 0, ran.stdout);
    assert.match(ran.stdout, /3 passed/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
} else console.log('no rustc: only the source is read');

console.log('esc and screenshots: ok');
