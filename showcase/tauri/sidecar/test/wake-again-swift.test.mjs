// "Ei Balu" worked once and then not again for up to ten minutes: 5 s after a call its closed engine is let go of, the
// audio devices change, and wake listening, just started again, took that for a failure and waited longer after each
// call (5, 30, 120, 600 s). The helper's own code runs here against fakes (wakesim.swift): seven calls in a row, each
// ended another way, plus the changes, pauses and mute mics around them. It needs a Swift compiler (SWIFTC, or swiftc in
// PATH; a Mac's own will do: the fakes ask only for Foundation) and fails without one: this is the test that would have
// caught it. Only Windows, which has another helper (voice-win), goes without. VOICE_SRC: another copy of the voice folder. Run: npm test
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const read = (rel) => fs.readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const voice = process.env.VOICE_SRC ? (n) => fs.readFileSync(path.join(process.env.VOICE_SRC, n), 'utf8') : (n) => read(`../../src-tauri/voice/${n}`);
const main = voice('main.swift'), live = voice('livemic.swift'), fakes = read('./micsim.swift');
const slice = (src, start, end) => {
  const i = src.indexOf(start);
  assert.ok(i >= 0, `found ${start}`);
  const j = end ? src.indexOf(end, i) : src.length;
  assert.ok(j > i, `found ${end}`);
  return src.slice(i, j);
};

const swiftc = process.env.SWIFTC || 'swiftc';
if (spawnSync(swiftc, ['--version']).status !== 0) {
  if (process.platform === 'win32') {
    console.warn('SKIPPED, NOT TESTED: no Swift compiler here. The Swift voice helper is only for the Mac: Linux and macOS run this test.');
    process.exit(0);
  }
  console.error(`FAIL no Swift compiler: "${swiftc}" doesn't run. This test runs the voice helper's own code, so it can't pass without one.\n     Install Swift (swift.org/install; on a Mac: xcode-select --install) or point SWIFTC at a swiftc.`);
  process.exit(1);
}
const parts = {
  fakes: slice(fakes, 'typealias AudioDeviceID', '//SLICE live'),
  wakeword: slice(main, 'enum WakeWord {', '\n}\n') + '\n}\n',
  live: slice(live, "/// The Live call's mic"),
  timing: ['wakeRecycle', 'wakePause', 'greetingKept', 'wakeCooldown'].map((n) => main.match(new RegExp(`^    private static let ${n} = .*$`, 'm'))[0]).join('\n'),
  feed: '    let feed = Feed()\n    var configObserver: NSObjectProtocol?',
  state: slice(main, '    // Wake word: on in settings', '    private var useAnalyzer: Bool'),
  tick: slice(main, '        if micPaused {\n', '        case .armed:'),
  liveBlock: slice(main, '    private(set) var liveMode = false', '    let ink = Ink()'),
  wake: slice(main, '    /// {"cmd":"pause"}: on stops wake listening', '    func followDefaultInput() {'),
  follow: slice(main, '    private func defaultInputMoved() {', '    // ---------- permissions ----------'),
  audio: slice(main, '    /// device: a particular mic instead', '    private func onLevel('),
  heard: slice(main, '    private func onLevel(', '\n}\n\n// ---------- one-shot permission modes'),
};
const src = read('./wakesim.swift').replace(/^\/\/SLICE (\w+)$/gm, (_, n) => parts[n].replace(/^    private (?=static|func|var|let|struct)/gm, '    '));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wakesim-'));
try {
  fs.writeFileSync(path.join(dir, 'main.swift'), src);
  const built = spawnSync(swiftc, ['-swift-version', '5', '-suppress-warnings', '-module-cache-path', dir, '-o', path.join(dir, 'sim'), path.join(dir, 'main.swift')], { encoding: 'utf8' });
  assert.equal(built.status, 0, built.stdout + built.stderr);
  const ran = spawnSync(path.join(dir, 'sim'), { encoding: 'utf8', timeout: 90000 });
  console.log(ran.stdout + ran.stderr);
  assert.equal(ran.status, 0, 'the wake word, run against the fakes');
} finally { fs.rmSync(dir, { recursive: true, force: true }); }

console.log('wake again (swift): ok');
