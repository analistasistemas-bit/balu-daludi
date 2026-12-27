// Which window has the focus and which screen it's on (the Mac helper's `focus`, for looking only): two screens, one
// with negative coordinates, Balu in front, an app without a Dock icon, two Chrome windows. The helper's own choice and
// its --self-test cases run here with swiftc (SWIFTC, or in PATH on Linux). Run: npm test
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const main = fs.readFileSync(process.env.HANDS_MAIN || new URL('../../src-tauri/hands/main.swift', import.meta.url), 'utf8').replace(/\r\n/g, '\n'); // LF lines, also from a Windows checkout
const slice = (start) => {
  const i = main.indexOf(start), one = main.indexOf('\n', i), j = main.slice(i, one).endsWith('}') ? one + 1 : main.indexOf('\n}\n', i) + 3;
  assert.ok(i >= 0 && j > i, `found ${start}`);
  return main.slice(i, j);
};
// Only looking: `focus` and the choice behind it use nothing that says where to act, and move nothing.
const cmd = main.slice(main.indexOf('\ncase "focus":'), main.indexOf('\ncase "locate":'));
assert.ok(main.includes('\ncase "focus":') && cmd.length > 200, 'the helper has a focus command');
for (const s of [cmd, slice('func focusPick('), slice('func panes(')]) assert.doesNotMatch(s, /\b(?:resolve|resolveWin|userWindow|windows|axWindow|bringToFront)\(|activate\(|AXUIElementPerformAction|AXUIElementSetAttributeValue/, 'focus only looks');
assert.match(main, /lineCases\(\) \+ focusCases\(\)/, 'its cases are in the self-test');

// (As main.swift does: on a Mac, Foundation alone doesn't give CGRect its members; on Linux it does, and there is no CoreGraphics.)
const code = `#if canImport(CoreGraphics)
import CoreGraphics
#endif
import Foundation
${slice('struct Win {')}${slice('func mainWindow(')}${slice('struct Pane {')}${slice('struct Monitor {')}${slice('struct FocusPick {')}${slice('func focusPick(')}${slice('func focusCases(')}
for (name, ok) in focusCases() { print(ok ? "ok" : "FAIL", name) }
`;
const swiftc = process.env.SWIFTC || (process.platform !== 'win32' && spawnSync('swiftc', ['--version']).status === 0 ? 'swiftc' : '');
if (!swiftc && process.platform === 'win32') console.log('focus-swift: no swiftc on Windows, skipped');
else {
  assert.ok(swiftc, 'swiftc is needed here: set SWIFTC');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'focus-swift-'));
  process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
  const src = path.join(dir, 'main.swift'), bin = path.join(dir, 'focus');
  fs.writeFileSync(src, code);
  const c = spawnSync(swiftc, ['-module-cache-path', dir, '-o', bin, src], { encoding: 'utf8' });
  assert.equal(c.status, 0, c.stderr);
  const r = spawnSync(bin, [], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split('\n');
  assert.deepEqual(lines.filter((l) => !l.startsWith('ok')), []);
  assert.ok(lines.length >= 10, 'every case ran');
  console.log(`focus-swift: ${lines.length} cases passed`);
}
