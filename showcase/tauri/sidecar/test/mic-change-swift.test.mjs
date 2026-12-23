// Switching between the Mac's mic and AirPods killed the voice helper, and the call or take with it: once inside
// AVFAudio just after the switch (SIGSEGV: the engine was stopped, restarted and let go of from its own change
// notification, and its voice processing turned off as it closed), once on an Objective-C exception Swift can't catch
// (SIGABRT, setVoiceProcessingEnabled). Now a change is only noted, and once the devices settle a new engine opens; the
// calls that throw go through safeaudio.m. With a Swift toolchain on Linux (SWIFTC, or swiftc in PATH) the helper's own
// code runs against micsim.swift's fakes; without one this reads the source. Run: npm test
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const read = (rel) => fs.readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
// VOICE_SRC: another copy of the voice folder (an older version) to run instead.
const voice = process.env.VOICE_SRC ? (n) => fs.readFileSync(path.join(process.env.VOICE_SRC, n), 'utf8') : (n) => read(`../../src-tauri/voice/${n}`);
const main = voice('main.swift'), live = voice('livemic.swift');
const slice = (src, start, end) => {
  const i = src.indexOf(start);
  assert.ok(i >= 0, `found ${start}`);
  const j = end ? src.indexOf(end, i) : src.length;
  assert.ok(j > i, `found ${end}`);
  return src.slice(i, j);
};

const swiftc = process.env.SWIFTC || (process.platform === 'linux' && spawnSync('swiftc', ['--version']).status === 0 ? 'swiftc' : '');
if (swiftc) {
  const parts = {
    live: slice(live, "/// The Live call's mic"),
    openLiveMic: slice(main, '    private func openLiveMic() {', '    let ink = Ink()'),
    follow: slice(main, '    private func defaultInputMoved() {', '    // Wake listening that stops soon'),
    audio: slice(main, '    /// device: a particular mic instead', '    private func onLevel('),
  };
  const src = read('./micsim.swift').replace(/^\/\/SLICE (\w+)$/gm, (_, n) => parts[n].replace(/^    private /gm, "    "));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'micsim-'));
  try {
    fs.writeFileSync(path.join(dir, 'main.swift'), src);
    const built = spawnSync(swiftc, ['-swift-version', '5', '-suppress-warnings', '-module-cache-path', dir, '-o', path.join(dir, 'sim'), path.join(dir, 'main.swift')], { encoding: 'utf8' });
    assert.equal(built.status, 0, built.stdout + built.stderr);
    const ran = spawnSync(path.join(dir, 'sim'), { encoding: 'utf8', timeout: 90000 });
    console.log(ran.stdout + ran.stderr);
    assert.equal(ran.status, 0, 'the mic code, run against the fakes');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
} else console.log('no swiftc: the mic simulation is skipped, only the source is read');

// ---------- no call that can throw is made from Swift ----------
for (const [name, src] of [['main.swift', main], ['livemic.swift', live]]) {
  const code = src.replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /installTap\(|removeTap\(|\.setVoiceProcessingEnabled\(|\.prepare\(\)\n|\beng\.(start|stop|prepare)\(|\.inputNode\b|AudioUnitSetProperty|outputFormat\(forBus/, `${name}: AVAudioEngine is only touched through SafeAudio`);
  // Inside a change notification the engine is left alone: the reopening is scheduled.
  for (const m of code.matchAll(/addObserver\(forName: \.AVAudioEngineConfigurationChange[^]*?\n {8,20}\}\n/g)) assert.doesNotMatch(m[0], /SafeAudio|ClosedEngines\.close|shut\(/, `${name}: nothing touches the engine inside its notification`);
  assert.match(code, /addObserver\(forName: \.AVAudioEngineConfigurationChange/);
}
assert.match(live, /static func close\(_ eng: AVAudioEngine\) \{[^]*?SafeAudio\.close\(eng\)[^]*?kept\.append\(eng\)[^]*?asyncAfter\(deadline: \.now\(\) \+ hold, execute: work\)/, 'a closed engine is kept until the devices have been still for a few seconds');

// ---------- the Objective-C part: every method catches, and hands back an error ----------
const objc = voice('safeaudio.m'), header = voice('safeaudio.h');
const methods = objc.slice(objc.indexOf('@implementation')).split(/\n(?=\+ )/).slice(1);
assert.equal(methods.length, (header.match(/^\+ /gm) || []).length, 'every declared method is there');
for (const m of methods) {
  assert.equal(m.match(/@try/g)?.length, m.match(/@catch \(NSException \*e\)/g)?.length, `tried and caught: ${m.split('\n')[0]}`);
  assert.match(m, /@try/, m.split('\n')[0]);
  const outside = m.split('\n').slice(1).filter((l) => /\[(input|engine)\b/.test(l) && !/@try/.test(l) && !/^ {8}/.test(l));
  assert.deepEqual(outside, [], 'no audio call outside @try');
}
// It's built into the helper: an exception that ran on past ARC's clean-up would leak, so -fobjc-arc-exceptions.
const build = read('../../src-tauri/build.rs');
assert.match(build, /"-fobjc-arc", "-fobjc-arc-exceptions"/);
assert.match(build, /-import-objc-header/);

console.log('mic change (swift): ok');
