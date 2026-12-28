// The Mac helper's `ui <target> all`, what the lock on a press reads: every phrase in the window to its end, the browser's own
// bar apart, and whole only when nothing was left out. The helper's own functions and its --self-test cases for them run here
// with swiftc (SWIFTC, or in PATH on Linux), and against the stand-ins' own reader (readlines.mjs), line by line; reading the real screen needs a Mac. Run: npm test
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { VECTORS, readLines } from './readlines.mjs';

const main = fs.readFileSync(process.env.HANDS_MAIN || new URL('../../src-tauri/hands/main.swift', import.meta.url), 'utf8').replace(/\r\n/g, '\n'); // LF lines, also from a Windows checkout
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
assert.ok(reader.includes('string(v.0) ?? optionMark(role: role, (v.0 as? NSNumber)?.intValue)'), 'a value is its text or, with none, the mark of an option');

// act's very last look, right before the first step: every phrase, read as `ui … all` reads them.
const every = main.indexOf('sameLines($0, wholeWindow(app, w).all)');
assert.ok(all.includes('text = wholeWindow(uiApp, w)') && all.includes('"all": text.all') && every > main.indexOf('sameAround(expect, controls') && every < main.indexOf('for (i, s) in steps.enumerated()'), 'both sides read the lines with one function');
// act's last look: the same reading of the address and the dialogs, after the controls are read and with only the steps left.
const act = main.slice(main.indexOf('case "act":')), last = act.indexOf('sameAround(expect');
assert.ok([all, act.slice(last)].every((part) => part.includes('aroundPage(')) && !/"AXURL"/.test(reader), 'both sides read the address with one function');
assert.ok(last > act.indexOf('var controls = walk(app, w)') && last < act.indexOf('for (i, s) in steps.enumerated()') && act.slice(last).indexOf('"changed": true') < 400, 'and it comes right before the first step');

// The windows both readers are given, as the Mac has them: an option's value and a slider's are numbers.
const ROLES = { button: 'AXButton', link: 'AXLink', checkbox: 'AXCheckBox', switch: 'AXCheckBox', radio: 'AXRadioButton', 'radio button': 'AXRadioButton', 'password field': 'AXSecureTextField', 'text field': 'AXTextField', dropdown: 'AXPopUpButton', slider: 'AXSlider', stepper: 'AXIncrementor', disclosure: 'AXDisclosureTriangle' };
const ofMac = ({ role, value, label, placeholder }) => { assert.ok(ROLES[role], role); return { role: ROLES[role], names: [label, placeholder].filter((x) => x != null), ...(value == null ? {} : /^(?:checkbox|switch|radio|slider|stepper|disclosure)/.test(role) && Number.isInteger(Number(value)) ? { number: Number(value) } : { text: value }) }; };
const macs = VECTORS.map(({ texts, controls }) => [...texts.map((text) => ({ role: 'AXStaticText', names: [], text })), ...controls.map(ofMac)]);

const code = `import Foundation
enum AXError { case success, noValue, attributeUnsupported, cannotComplete, failure, invalidUIElement, apiDisabled }
${['struct WholeNode', 'struct WholeText', 'func readWhole', 'func wholeTexts(', 'func optionMark(', 'func unanswered(', 'func wholeCases(', 'func sameAround(', 'struct AroundNode', 'func readAround', 'func aroundCases(', 'func sameLines(', 'func lineCases('].map(slice).join('')}
for (name, ok) in wholeCases() + aroundCases() + lineCases() { print(ok ? "ok" : "FAIL", name) }
for window in try! JSONSerialization.jsonObject(with: Data(CommandLine.arguments[1].utf8)) as! [[[String: Any]]] {
    let r = readWhole([(0, true)], late: { false }) { (i: Int, _: Bool) -> WholeNode<Int> in
        if i == 0 { return WholeNode(kids: Array(1..<(window.count + 1))) }
        let e = window[i - 1], role = e["role"] as! String
        return WholeNode(texts: wholeTexts(role: role, subrole: "", root: false, web: true, leaf: true, names: e["names"] as! [String]) { e["text"] as? String ?? optionMark(role: role, e["number"] as? Int) })
    }
    print("lines", String(decoding: try! JSONSerialization.data(withJSONObject: r.whole ? r.all : ["not whole"]), as: UTF8.self))
}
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
  const r = spawnSync(bin, [JSON.stringify(macs)], { encoding: 'utf8' }), lines = r.stdout.trim().split('\n');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(lines.filter((l) => l.startsWith('FAIL')), []);
  assert.equal(lines.at(-1), 'true 30000 true');
  const swift = lines.filter((l) => l.startsWith('lines ')).map((l) => JSON.parse(l.slice(6)));
  assert.equal(swift.length, VECTORS.length);
  for (const [i, { what, texts, controls }] of VECTORS.entries()) assert.deepEqual(readLines(texts, controls), swift[i], `the stand-ins read it as the Mac does: ${what}`);
  const cases = lines.filter((l) => l.startsWith('ok ')).length;
  assert.ok(cases >= 42 && swift.length >= 12, `${cases} cases, ${swift.length} windows`);
  console.log(`whole-read-swift: ok (${cases} cases, ${swift.length} windows read by both)`);
}
