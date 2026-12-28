// A message Balu was told to send never went out: Chrome's field held "u" and then "uoi, teste do Balu". The Mac helper sent
// Cmd+A and the text one after the other, and Chrome acts on Cmd+A later than on typed text: with the text sent in two
// pieces ("oi, teste do Bal", "u") the selection came between them. This runs the helper's own replaceText against a
// made-up field as slow as that one, with swiftc around (SWIFTC, or in PATH on Linux), and reads the rest. Run: npm test
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const main = fs.readFileSync(process.env.HANDS_MAIN || new URL('../../src-tauri/hands/main.swift', import.meta.url), 'utf8').replace(/\r\n/g, '\n'); // LF lines, also from a Windows checkout
const slice = (start, end) => {
  const i = main.indexOf(start);
  assert.ok(i >= 0, `found ${start}`);
  const j = main.indexOf(end, i + start.length);
  assert.ok(j > i, `found the end of ${start}`);
  return main.slice(i, j + end.length);
};

const code = () => `import Foundation
${slice('func fold(_ s: String)', '\n}\n')}${slice('func onlyInvisible(', '\n}\n')}${slice('extension Array { func chunked', '\n')}
${slice('struct TypingField {', '\n}\n')}${slice('func replaceText(', '\n}\n')}
/// A text field in a page: typed text goes in at once, Cmd+A acts \`lag\` later, and accessibility reads it \`stale\` late.
final class Page {
    var now = 0.0, text: [Character], from = 0, to = 0, due: [Double] = [], lag: Double, typed = 0
    var readable = true, tellsSelection = true, cmdA = true, api = true, mask: ((String) -> String)?, hasFocus = true, landsAtStart = false
    init(_ t: String, lag: Double) { text = Array(t); from = t.count; to = t.count; self.lag = lag }
    func run() { while let d = due.first, d <= now { due.removeFirst(); if cmdA { from = 0; to = text.count } } }
    func insert(_ s: [Character]) { run(); text.replaceSubrange(from..<to, with: s); from += s.count; to = from; if let mask { text = Array(mask(String(text))); from = text.count; to = from } }
    var field: TypingField {
        TypingField(value: { self.run(); return self.readable ? String(self.text) : nil },
                    selected: { self.run(); return self.tellsSelection ? self.to - self.from : nil },
                    focused: { self.hasFocus },
                    selectAll: { self.due.append(self.now + self.lag); self.now += 0.05 },
                    select: { n in if self.api { self.from = 0; self.to = min(n, self.text.count) } },
                    type: { s in
                        self.typed += 1
                        for c in Array(Array(s.utf16).chunked(16)) { self.insert(Array(String(decoding: c, as: UTF16.self))); self.now += 0.012 }
                    },
                    wait: { self.now += $0 })
    }
}
var bad = 0
func check(_ name: String, _ got: String, _ want: String) { let ok = got == want; print("\\(ok ? "ok" : "FAIL") \\(name): \\"\\(got)\\""); if !ok { bad += 1 } }
let msg = "oi, teste do Balu"
for lag in [0.0, 0.055, 0.06, 0.1, 0.2, 0.35] {
    for old in ["", "u", "um rascunho antigo"] {
        let p = Page(old, lag: lag)
        replaceText(p.field, msg, plain: true)
        p.now += 1; p.run()
        check("over \\"\\(old)\\", Cmd+A \\(lag) s late", String(p.text), msg)
        check("  typed once", "\\(p.typed)", "1")
    }
}
do {
    let long = String(repeating: "uma frase comprida ", count: 30) + "fim", p = Page("antes", lag: 0.1)
    replaceText(p.field, long, plain: true)
    check("a long text", String(p.text), long)
}
do { // Later than any wait, and no other way to select: the text is put right the second time.
    let p = Page("u", lag: 0.62); p.api = false
    replaceText(p.field, msg, plain: true)
    check("Cmd+A later than the wait", String(p.text), msg)
}
do { // Cmd+A never acts (an app behind the others): selected through accessibility.
    let p = Page("u", lag: 0); p.cmdA = false
    replaceText(p.field, msg, plain: true)
    check("Cmd+A that does nothing", String(p.text), msg)
}
do { // Nothing can select: typed once as before, never piled up.
    let p = Page("u", lag: 0); p.cmdA = false; p.api = false
    replaceText(p.field, msg, plain: true)
    check("no way to select", String(p.text), "u" + msg)
}
do { // The page's own format ("R$ 100") stays.
    let p = Page("", lag: 0.06); p.mask = { "R$ " + $0.replacingOccurrences(of: "R$ ", with: "") }
    replaceText(p.field, "100", plain: true)
    check("the page's own format", String(p.text), "R$ 100")
}
do { // A line break may have sent the first part: never typed twice.
    let p = Page("", lag: 0.06); p.mask = { $0.contains("\\n") ? "" : $0 }
    replaceText(p.field, "um\\n" + msg + msg, plain: true)
    check("text with a line break", "\\(p.typed)", "1")
}
do { // The page moved on to another box (a code, one digit each).
    let p = Page("", lag: 0.06); p.mask = { String($0.prefix(1)) }; p.hasFocus = false
    replaceText(p.field, "123456", plain: true)
    check("focus gone", "\\(p.typed)", "1")
}
do { // Nothing to read back (a password, a drawn page): once, still after the selection.
    let p = Page("segredo", lag: 0.1); p.readable = false; p.tellsSelection = false
    replaceText(p.field, msg, plain: false)
    check("a field that tells nothing", String(p.text), msg)
}
exit(bad == 0 ? 0 : 1)
`;

const swiftc = process.env.SWIFTC || (process.platform === 'linux' && spawnSync('swiftc', ['--version']).status === 0 ? 'swiftc' : '');
if (swiftc) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'filltext-'));
  try {
    fs.writeFileSync(path.join(dir, 'main.swift'), code());
    const built = spawnSync(swiftc, ['-swift-version', '5', '-suppress-warnings', '-module-cache-path', dir, '-o', path.join(dir, 'fill'), path.join(dir, 'main.swift')], { encoding: 'utf8' });
    assert.equal(built.status, 0, built.stdout + built.stderr);
    const ran = spawnSync(path.join(dir, 'fill'), { encoding: 'utf8' });
    assert.equal(ran.status, 0, ran.stdout.split('\n').filter((l) => l.startsWith('FAIL')).join('\n') + ran.stderr);
    console.log(`${ran.stdout.split('\n').filter((l) => l.startsWith('ok')).length} cases: ok`);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
} else console.log('no swiftc: the typing isn\'t run, only the source is read');

// ---------- where it's used ----------
const into = slice('func typeInto(', '\n}\n');
assert.match(into, /replaceText\(typingField\(app, e\), text, plain: !secure\)/, 'a filled field goes through it');
assert.ok(!into.includes('pressKey("cmd+a")'), 'and never sends Cmd+A and the text one after the other');
assert.match(slice('        case "key":', '        case "click_at":'), /steps\[i \+ 1\]\["do"\] as\? String == "type"[^]*waitSelected/, 'a Cmd+A step before typing waits too');
console.log('filltext-swift: ok');
