// The Mac helper's own last look before something is sent (act's `expect`): it compares the window with what the sidecar
// read, and stops when anything changed. Also what makes a field "unread" instead of empty, and the text found out of
// view. The helper's own functions run here with swiftc (SWIFTC, or in PATH on Linux) against what the sidecar makes. Run: npm test
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expectOf, sumOf } from '../typedbefore.mjs';

const main = fs.readFileSync(process.env.HANDS_MAIN || new URL('../../src-tauri/hands/main.swift', import.meta.url), 'utf8').replace(/\r\n/g, '\n'); // LF lines, also from a Windows checkout
const slice = (start) => {
  const i = main.indexOf(start), one = main.indexOf('\n', i), j = main.slice(i, one).endsWith('}') ? one + 1 : main.indexOf('\n}\n', i) + 3;
  assert.ok(i >= 0 && j > i, `found ${start}`);
  return main.slice(i, j);
};
// The look comes before the plan's first step, and leaves before any of it.
const act = main.slice(main.indexOf('case "act":')), look = act.indexOf('asExpected(expect');
assert.ok(look > 0 && look < act.indexOf('for (i, s) in steps.enumerated()'), 'act looks before its first step');

const LONG = `Olá, Ana 👩‍👩‍👧. ${'Linha com acento: ação, é.\n'.repeat(200)}`;
const controls = [
  { role: 'search field', label: 'Pesquisar', bounds: [10, 60, 200, 30] },
  { role: 'button', label: 'Enviar', bounds: [900, 700, 40, 40] },
  { role: 'text area', label: 'Mensagem para Ana', value: [...LONG].slice(0, 80).join(''), bounds: [300, 700, 500, 40], focused: true },
  { role: 'password field', label: 'Senha', bounds: [1, 2, 30, 4] },
  { role: 'text field', label: 'Longe', value: 'x', bounds: [1, 9000, 30, 4], offscreen: true },
];
const seen = { win: 7, raw: 'WhatsApp — Ana', kind: 'chat', controls, long: [{ at: '300,700,500,40', text: LONG }], texts: ['Ana', 'Oi, tudo\u00a0bem?', 'digitando…'], lines: ['Ana', 'Oi, tudo bem?'] };
const expect = expectOf(seen);
assert.deepEqual(expect.lines, ['Ana', 'Oi, tudo\u00a0bem?'], 'the words as the helper gave them, without the ones that change on their own');
assert.equal(expect.fields.length, 2);
assert.equal(expect.fields[1][3], sumOf(LONG));

const cases = [
  ['the same', {}, true],
  ['another title', { title: 'WhatsApp — Bia' }, false],
  ['a line that went', { lines: ['Ana'] }, false],
  ['more lines', { lines: ['Nova', 'Ana', 'Oi, tudo\u00a0bem?'] }, true],
  ['another label', { edit: [2, { label: 'Mensagem para Bia' }] }, false],
  ['another start', { edit: [2, { value: 'Outra coisa' }] }, false],
  ['another end of a long text', { edit: [2, { whole: `${LONG}!` }] }, false],
  ['text in the other field', { edit: [0, { value: 'b' }] }, false],
  ['one field less', { drop: 2 }, false],
  ['only what is out of view changed', { edit: [4, { value: 'y' }] }, true],
];
const now = ({ title = seen.raw, lines = seen.texts, edit, drop }) => ({
  title, lines, fields: controls.map((c, i) => ({ whole: c.label === 'Mensagem para Ana' ? LONG : c.value ?? '', ...c, ...(edit?.[0] === i ? edit[1] : {}) })).filter((_, i) => i !== drop),
});
const code = `import Foundation
enum AXError { case success, noValue, attributeUnsupported, cannotComplete, failure }
${slice('func unreadField(')}${slice('func outOfView(')}${slice('func textField(')}${slice('func textSum(')}${slice('func asExpected(')}
let all = (try! JSONSerialization.jsonObject(with: FileManager.default.contents(atPath: CommandLine.arguments[1])!)) as! [String: Any]
let expect = all["expect"] as! [String: Any]
for c in all["cases"] as! [[String: Any]] {
    let fields = (c["fields"] as! [[String: Any]]).map { f in (f, { f["whole"] as! String }) }
    print(asExpected(expect, title: c["title"] as! String, lines: Set(c["lines"] as! [String]), fields: fields))
}
print(unreadField(text: false, error: .noValue, count: nil), unreadField(text: true, error: .success, count: 0), unreadField(text: true, error: .success, count: 1), unreadField(text: false, error: .noValue, count: 0))
print(unreadField(text: false, error: .attributeUnsupported, count: nil), unreadField(text: false, error: .cannotComplete, count: nil), unreadField(text: false, error: .success, count: nil), unreadField(text: true, error: .success, count: 9), unreadField(text: false, error: .noValue, count: 9))
let hits: [[String: Any]] = [["text": "Ana", "bounds": [10, 100, 50, 20]], ["text": "Ana", "bounds": [10, 5000, 50, 20]], ["text": "Ana"]]
let off = outOfView(hits, CGRect(x: 0, y: 0, width: 1000, height: 800))
print(off.count, (off.first?["bounds"] as? [Int])?[1] ?? 0, off.first?["offscreen"] as? Bool ?? false)
`;
const swiftc = process.env.SWIFTC || (process.platform === 'linux' && spawnSync('swiftc', ['--version']).status === 0 ? 'swiftc' : '');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'last-look-'));
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
if (!swiftc) console.log('last-look-swift: no swiftc, only the sidecar side was checked');
else {
  const src = path.join(dir, 'main.swift'), bin = path.join(dir, 'last-look'), data = path.join(dir, 'cases.json');
  fs.writeFileSync(src, code);
  fs.writeFileSync(data, JSON.stringify({ expect, cases: cases.map(([, c]) => now(c)) }));
  const built = spawnSync(swiftc, ['-swift-version', '5', '-suppress-warnings', '-module-cache-path', dir, '-o', bin, src], { encoding: 'utf8' });
  assert.equal(built.status, 0, built.stderr);
  const r = spawnSync(bin, [data], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split('\n');
  cases.forEach(([name, , want], i) => assert.equal(lines[i], String(want), name));
  assert.deepEqual(lines.slice(cases.length), ['false false false false', 'true true true true true', '1 5000 true']);
  console.log(`last-look-swift: ok (${cases.length} windows)`);
}
