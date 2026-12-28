// "Ei Balu" didn't open the conversation: 6 tries heard and none taken. The matcher took only a few exact spellings, and
// wake listening followed the Mac's languages instead of the one talking is recognised in. This runs the matcher from
// voice/main.swift on its own --test-wake cases, with swiftc around (SWIFTC, or in PATH on Linux; on a Mac CI runs
// jarvis-voice --test-wake), and reads the rest. Run: npm test
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const main = fs.readFileSync(process.env.VOICE_MAIN || new URL('../../src-tauri/voice/main.swift', import.meta.url), 'utf8').replace(/\r\n/g, '\n'); // LF lines, also from a Windows checkout
const slice = (start, end) => {
  const i = main.indexOf(start);
  assert.ok(i >= 0, `found ${start}`);
  const j = main.indexOf(end, i + start.length);
  assert.ok(j > i, `found the end of ${start}`);
  return main.slice(i, j + end.length);
};

// The wake window as the app runs it: the real tick, recycling and hearing, with a made-up clock and recogniser.
const windows = () => `import Foundation
var clockNow = 100.0, events: [String] = [], logs: [String] = [], bad = 0
func uptime() -> Double { clockNow }
func wakeLog(_ s: String) { logs.append(s) }
func emit(_ m: [String: Any]) { events.append(m["type"] as! String) }
final class Rec { func cancel() {} }
final class Feed { func set(_ r: Rec?) {} }
${slice('enum WakeWord {', '\n}\n')}
final class Voice {
    enum Phase { case idle, wake, armed, holding, handsFree, finishing }
    var phase = Phase.wake, liveMode = true, wakeOn = true, wakeHold = false, woke = false, best = "", wakeText = "", wakeMiss: String?, wakeLoud = 0.0, wakeWords = 0
    var wakeAt = 100.0, heardAt = 100.0, voiceAt = 100.0, chordAt = 0.0, wakeRetryAt = 0.0, wakeCooldownUntil = 0.0, rec: Rec? = Rec(), feed = Feed(), made = 0
    ${['greetedAt', 'greetingKept', 'wakePause', 'wakeRecycle', 'wakeCooldown'].map((v) => main.match(new RegExp(`^    private ((?:static let|var) ${v} = .*)$`, 'm'))?.[1] ?? '').join('\n    ')}
    func makeRecognizer() -> Rec? { made += 1; return Rec() }
    func stopWake() { phase = .idle; wakeText = "" }
    func backOffWake(_ now: Double, mute: Bool = false) {}
    func wakeFresh() {}
    func showListening(_ via: String, _ now: Double) { events.append("take \\(via)") }
    func tick(_ now: Double) {
        guard phase == .wake else { return }
${slice('            if !wakeOn || wakeHold { stopWake(); return }', '> Self.wakeRecycle * 2 { recycleWake(now) }\n')}    }
${slice('    // A fresh recogniser on the open mic', '    // ---------- permissions').replace(/^    private /gm, '    ')}
}
/// Each thing said (words so far, one after the other), then a pause that long.
func say(_ what: String, _ said: [([String], Double)], live: Bool = true, hold: Bool = false, want: [String]) {
    events = []; logs = []
    let v = Voice(); v.liveMode = live; v.wakeHold = hold
    v.wakeAt = clockNow; v.heardAt = clockNow; v.voiceAt = clockNow
    for (texts, pause) in said {
        for t in texts { clockNow += 0.2; v.voiceAt = clockNow; if v.phase == .wake { v.heardWhileWaiting(t) }; v.tick(clockNow) }
        for _ in 0 ..< Int(pause / 0.1) { clockNow += 0.1; v.tick(clockNow) }
    }
    let ok = events == want
    print("\\(ok ? "ok" : "FAIL") \\(what): \\(events)"); if !ok { bad += 1 }
}
say("the phrase", [(["Ei", "Ei Balu"], 0)], want: ["live_wake"])
say("Ei, a pause, Balu", [(["Ei"], 1.6), (["Balu"], 0)], want: ["live_wake"])
say("Ei, much later Balu", [(["Ei"], 6), (["Balu"], 3)], want: [])
say("misheard Ei", [(["É", "É Balu"], 1.6)], want: ["live_wake"])
say("the same words going on", [(["É Balu", "É Balu que", "É Balu que disse"], 3)], want: [])
say("the name alone", [(["Balu"], 3)], want: [])
say("the balloon", [(["Olha", "Olha o balão", "Olha o balão, ei", "Olha o balão, ei balão"], 3)], want: [])
say("while Balu answers", [(["É Balu"], 1.6)], hold: true, want: [])
say("a take in Classic", [(["E aí", "E aí, Balu?"], 1.6)], live: false, want: ["take wake"])
if logs.joined().contains("Balu") { print("FAIL words in the log"); bad += 1 }
exit(bad == 0 ? 0 : 1)
`;
const swiftc = process.env.SWIFTC || (process.platform === 'linux' && spawnSync('swiftc', ['--version']).status === 0 ? 'swiftc' : '');
if (swiftc) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wakeword-'));
  try {
    for (const code of [`import Foundation\nlet args = ["--test-wake"]\n${slice('enum WakeWord {', '\n}\n')}${slice('if args.contains("--test-wake") {', '\n}\n')}`, windows()]) {
    fs.writeFileSync(path.join(dir, 'main.swift'), code);
    const built = spawnSync(swiftc, ['-swift-version', '5', '-suppress-warnings', '-module-cache-path', dir, '-o', path.join(dir, 'wake'), path.join(dir, 'main.swift')], { encoding: 'utf8' });
    assert.equal(built.status, 0, built.stdout + built.stderr);
    const ran = spawnSync(path.join(dir, 'wake'), { encoding: 'utf8' });
    assert.equal(ran.status, 0, ran.stdout.split('\n').filter((l) => !l.startsWith('ok')).join('\n') + ran.stderr);
    console.log(`${ran.stdout.split('\n').filter((l) => l.startsWith('ok')).length} cases: ok`);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
} else console.log('no swiftc: the matcher isn\'t run, only the source is read');

// ---------- where it's used ----------
const heard = slice('    private func heardWhileWaiting(', '\n    }\n');
assert.match(heard, /now - greetedAt < Self\.greetingKept[^]*WakeWord\.match\("Ei \\\(text\)"\)/, 'a greeting that ended the window before still counts, for a moment');
const tick = slice('        case .wake:\n', '        case .armed:');
assert.match(tick, /if paused, let rest = WakeWord\.ended\(wakeText\) \{ return wokenBy\(wakeText, rest: rest/, 'what was said alone is looked at once the pause ends it');
assert.ok(tick.indexOf('if !wakeOn || wakeHold') < tick.indexOf('WakeWord.ended'), 'never while Balu answers');
const woken = slice('    private func wokenBy(', '\n    }\n');
assert.match(woken, /if liveMode \{ stopWake\(\); wakeCooldownUntil = now \+ Self\.wakeCooldown; emit\(\["type": "live_wake"\]\); return \}/, 'in Live it opens the call, as before');
const engine = slice('    func takeEngine() -> (analyzer: Bool, locale: Locale?) {', '\n    }\n');
assert.match(engine, /if phase == \.wake \{[^]*wakeLang/, 'wake listening is in the language talking is recognised in');
assert.match(main, /custom\.map \{ \[\$0, "Ei \\\(\$0\)", "Hey \\\(\$0\)"\] \}/, 'a chosen name is hinted with its greeting');
// The log says why a try missed, never what was said.
for (const [, line] of main.matchAll(/wakeLog\(((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)\)/g)) assert.doesNotMatch(line, /\\\((?:wakeText|text|raw|rest|heard|best|late)\)/, `no words in the log: ${line}`);

console.log('wake word (swift): ok');
