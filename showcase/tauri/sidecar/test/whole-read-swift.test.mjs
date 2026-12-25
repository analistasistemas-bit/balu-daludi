// The Mac helper's `ui <target> all`, what the lock on a press reads: every phrase in the window to its end, the browser's own
// bar apart, and whole only when nothing was left out. The helper's own functions and its --self-test cases for them run here
// with swiftc (SWIFTC, or in PATH on Linux); reading the real screen needs a Mac. Run: npm test
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const main = fs.readFileSync(process.env.HANDS_MAIN || new URL('../../src-tauri/hands/main.swift', import.meta.url), 'utf8');
const slice = (start) => {
  const i = main.indexOf(start), one = main.indexOf('\n', i), j = main.slice(i, one).endsWith('}') ? one + 1 : main.indexOf('\n}\n', i) + 3;
  assert.ok(i >= 0 && j > i, `found ${start}`);
  return main.slice(i, j);
};
// Everyday `ui` and `ui … controls` say nothing of it, and it never reaches the log.
const ui = main.slice(main.indexOf('case "ui":'), main.indexOf('case "locate-control":')), all = ui.slice(ui.indexOf('args[2] == "all"'), ui.indexOf('let scan ='));
assert.ok(['"controls"', '"all"', '"bar"', '"url"', '"whole"', '"dialogs"', '"windows"'].every((k) => all.includes(`${k}:`)) && all.includes('winInfo(w)'), 'ui … all answers with every part');
assert.ok(!/"(?:all|bar|whole)":/.test(ui.replace(all, '')), 'and only it does');
assert.ok(main.slice(main.indexOf('case "--self-test":'), main.indexOf('case "trusted":')).includes('wholeCases() + aroundCases() + lineCases()'), 'the Mac runs the same cases');
const reader = slice('func wholeWindow(');
assert.ok(!/progress\(|print\(|write/.test(reader) && reader.indexOf('kAXValueAttribute') > reader.indexOf('wholeTexts('), 'a value is only asked for once wholeTexts wants it');

// act's very last look, right before the first step: every phrase, read as `ui … all` reads them.
const every = main.indexOf('sameLines($0, wholeWindow(app, w).all)');
assert.ok(all.includes('text = wholeWindow(uiApp, w)') && all.includes('"all": text.all') && every > main.indexOf('sameAround(expect, controls') && every < main.indexOf('for (i, s) in steps.enumerated()'), 'both sides read the lines with one function');
// act's last look: the same reading of the address and the dialogs, after the controls are read and with only the steps left.
const act = main.slice(main.indexOf('case "act":')), last = act.indexOf('sameAround(expect');
assert.ok([all, act.slice(last)].every((part) => part.includes('aroundPage(')) && !/"AXURL"/.test(reader), 'both sides read the address with one function');
assert.ok(last > act.indexOf('var controls = walk(app, w)') && last < act.indexOf('for (i, s) in steps.enumerated()') && act.slice(last).indexOf('"changed": true') < 400, 'and it comes right before the first step');

const code = `import Foundation
enum AXError { case success, noValue, attributeUnsupported, cannotComplete, failure, invalidUIElement, apiDisabled }
${['struct WholeNode', 'struct WholeText', 'func readWhole', 'func wholeTexts(', 'func unanswered(', 'func wholeCases(', 'func sameAround(', 'struct AroundNode', 'func readAround', 'func aroundCases(', 'func sameLines(', 'func lineCases('].map(slice).join('')}
for (name, ok) in wholeCases() + aroundCases() + lineCases() { print(ok ? "ok" : "FAIL", name) }
let t = Date(), big = readWhole([(0, true)], late: { false }) { (i: Int, _: Bool) in WholeNode(texts: ["line \\(i)"], kids: i == 0 ? Array(1..<30_000) : []) }
print(big.whole, big.all.count, Date().timeIntervalSince(t) < 5)
`;
const swiftc = process.env.SWIFTC || (process.platform === 'linux' && spawnSync('swiftc', ['--version']).status === 0 ? 'swiftc' : '');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'whole-read-'));
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
if (!swiftc) console.log('whole-read-swift: no swiftc, only the text of the helper was checked');
else {
  const src = path.join(dir, 'main.swift'), bin = path.join(dir, 'whole-read');
  fs.writeFileSync(src, code);
  const built = spawnSync(swiftc, ['-swift-version', '5', '-suppress-warnings', '-module-cache-path', dir, '-o', bin, src], { encoding: 'utf8' });
  assert.equal(built.status, 0, built.stderr);
  const r = spawnSync(bin, [], { encoding: 'utf8' }), lines = r.stdout.trim().split('\n');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(lines.filter((l) => l.startsWith('FAIL')), []);
  assert.equal(lines.at(-1), 'true 30000 true');
  assert.ok(lines.length > 36);
  console.log(`whole-read-swift: ok (${lines.length - 1} cases)`);
}
