// A mic that opens fine and sends nothing (AirPods Pro over Bluetooth on macOS 26, Balu 1.1.0): the Live call logged
// "streaming 16 kHz PCM from 24000 Hz × 3", then micSecs 0, and Classic heard nothing either, because the voice helper
// moved to the next mic only when the engine failed to start. Now a watchdog checks for sound MicHeard.wait after a mic
// opens and tries the next one (a Bluetooth mic first again without voice processing, in Live), and reports mic_silent
// when none sends any. This reads the source; mic-change-swift.test.mjs runs it against fakes. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

// LF lines even from a Windows checkout (CRLF), so a slice ends where its function does.
const read = (name) => fs.readFileSync(fileURLToPath(new URL(`../../src-tauri/voice/${name}`, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const main = read('main.swift');
const live = read('livemic.swift');
const body = (src, start, end) => {
  const i = src.indexOf(start);
  assert.ok(i >= 0, `found ${start}`);
  const j = src.indexOf(end, i + start.length);
  return src.slice(i, j < 0 ? undefined : j);
};

// The shared check: 1.5 s, any non-zero sample, set from the tap under a lock.
const heard = body(main, 'final class MicHeard {', '\n}\n');
assert.match(heard, /static let wait = 1\.5\b/, 'a mic gets 1.5 s to send its first sound');
assert.match(heard, /private let lock = NSLock\(\)/, 'the flag is locked (set on the audio thread, read on main)');
assert.match(heard, /data\[c\]\[i\] != 0/, 'any non-zero sample counts as sound');

// Bluetooth is read from CoreAudio's transport type.
const bt = body(main, 'static func isBluetooth(', '\n    }\n');
assert.match(bt, /kAudioDeviceTransportTypeBluetooth\b/);
assert.match(bt, /kAudioDeviceTransportTypeBluetoothLE\b/);

// ---------- Live ----------
const start = body(live, '    func start() -> String? {', '\n    }\n');
assert.match(start, /generation \+= 1/, 'each start is a new generation');
const plan = body(live, 'private func plan() -> [Attempt] {', '\n    }\n');
assert.match(start, /return tryOpen\(plan\(\), from: 0\)/, 'and tries the mics as they are now');
assert.match(plan, /InputDevice\.tries\(picked: InputDevice\.picked\(\), current: InputDevice\.current\(\), builtIn: InputDevice\.builtIn\(\)\)/, 'same order as before: picked, else default, then built-in');
assert.match(plan, /InputDevice\.isBluetooth\(mic\) \{\n\s*let first = InputDevice\.uid\(mic\)\.flatMap \{ heardWith\[\$0\] \} \?\? false\n\s*steps\.append\(Attempt\(dev: dev, vp: first\)\)\n\s*steps\.append\(Attempt\(dev: dev, vp: !first\)\)\n\s*\} else \{\n\s*steps\.append\(Attempt\(dev: dev, vp: true\)\)/, 'a Bluetooth mic opens the way it was last heard, else without voice processing, then the other way, before the next mic; others with it');
assert.match(body(main, 'static func uid(', '\n'), /text\(dev, kAudioDevicePropertyDeviceUID\)/, 'remembered by UID, the same after a reconnection');

const open = body(live, 'private func tryOpen(', '\n    /// Taps the mic');
assert.match(open, /if step\.vp \{[\s\S]*try SafeAudio\.voiceProcessing\(on: input\)/, 'voice processing only when the try asks for it');
assert.match(open, /try stream\(eng, input, heard\)/, 'the tap is the shared one');
const tap = body(live, 'private func stream(', '\n    }\n');
assert.match(tap, /let data = pcm\.convert\(buffer\)\n\s*if !data\.isEmpty \{ heard\.note\(buffer\); DispatchQueue\.main\.async \{ if self\?\.tapped == mine \{ emit\(LivePCM\.message\(data\)\) \} \} \}/, 'sound counts only when the converted PCM reaching the call is non-empty; a closed mic\'s is dropped');
assert.equal(live.match(/heard\.note\(/g)?.length, 1, 'note() is called nowhere else in Live');
// A device change that stops the engine (AirPods switching to call quality at another rate) opens the mic again once the
// devices settle, never inside the notification (it used to, on the same engine, and that crashed the helper).
assert.match(open, /addObserver\(forName: \.AVAudioEngineConfigurationChange, object: eng, queue: \.main\) \{ \[weak self\] _ in\n\s*self\?\.changed\(opened\.eng\) \{ self\?\.reopen\(opened\) \}\n\s*\}/, 'Live only notes a configuration change');
assert.match(body(live, 'private func changed(', '\n    }\n'), /settle\?\.cancel\(\)[\s\S]*self\.engine === eng[\s\S]*asyncAfter\(deadline: \.now\(\) \+ ClosedEngines\.settle, execute: work\)/, 'several changes in a row are one reopening');
const reopenLive = body(live, 'private func reopen(', '\n    /// MicHeard.wait after');
assert.match(reopenLive, /generation \+= 1[\s\S]*restarts <= 3 else \{ return giveUp\(/, 'at most 3 times in a row, then the next mic');
assert.match(reopenLive, /shut\(was\.eng\)[\s\S]*tryOpen\(steps, from: from\)[\s\S]*"code": "live_mic"/, 'on a new engine, which arms its own watchdog; none opening is reported');
assert.match(tap, /let format = try SafeAudio\.format\(of: input\)[\s\S]*LivePCM\(from: format\)[\s\S]*SafeAudio\.tap\(input, format: format\)[\s\S]*try SafeAudio\.start\(eng\)/, 'the mic\'s format is read as it opens');
assert.match(open, /log\("live mic: streaming 16 kHz PCM from \\\(Int\(format\.sampleRate\)\) Hz × \\\(format\.channelCount\)"\)/, 'the same streaming log line');
assert.match(open, /watch\(opened\)/, 'a started mic arms the watchdog');

const watch = body(live, 'private func watch(', '\n    private func shut(');
assert.match(watch, /asyncAfter\(deadline: \.now\(\) \+ MicHeard\.wait\)/, 'Live waits MicHeard.wait (1.5 s)');
assert.match(watch, /guard let self, self\.generation == gen, self\.engine === on\.eng else \{ return \}\n\s*if on\.heard\.sounded \{ return self\.remember\(on\) \}/, 'a stopped or restarted call, or a mic that sent sound, is left alone');
assert.match(watch, /self\.giveUp\(on,[\s\S]*\n        shut\(on\.eng\)/, 'the silent mic is closed first');
assert.match(watch, /tryOpen\(on\.steps, from: on\.next\)/, 'then the next try opens');
assert.match(watch, /emit\(\["type": "error", "code": "mic_silent", "mode": "live", "mic": [^,]+, "tried": tried\]\)/, 'none sends sound: mic_silent (live)');

const shut = body(live, 'private func shut(', '\n    }\n');
assert.match(shut, /removeObserver\(o\)/, 'the observer goes with the engine');
assert.match(shut, /ClosedEngines\.close\(eng\)/, 'tap off, engine stopped (SafeAudio.close)');
assert.doesNotMatch(shut, /voiceProcessing/, 'voice processing is left alone on an engine that is closing (that threw, and killed the helper)');
const stop = body(live, '    func stop() {', '\n    }\n');
assert.match(stop, /^\s*func stop\(\) \{\n\s*generation \+= 1/, 'stop bumps the generation before anything else, so a pending watchdog never reopens the mic');
assert.match(stop, /log\("live mic: closed"\)/);

// ---------- Classic (takes and the wake word) ----------
const startAudio = body(main, 'private func startAudio(', '\n    /// A mic can open fine');
assert.doesNotMatch(main, /setVoiceProcessingEnabled|SafeAudio\.voiceProcessing/, 'Classic never turns voice processing on');
assert.match(startAudio, /if !retry \{ silentMics = \[\]; triedMics = \[\] \}/, 'a fresh start forgets the last one\'s silent mics');
assert.match(startAudio, /heard\.note\(buffer\)/, 'the tap notes sound');
assert.match(startAudio, /if silentMics\.contains\(InputDevice\.resolved\(dev\)\) \{ continue \}/, 'a silent mic is tried once per start, so it can\'t loop');
assert.match(startAudio, /if retry \{ return micSilent\(\) \}/, 'no mic left after a silent one: mic_silent');
assert.match(startAudio, /\n        opened\(mic\)\n[\s\S]*private func opened\([\s\S]*watchSilence\(mic\)/, 'armed when the engine (re)starts');

const watchSilence = body(main, 'private func watchSilence(', '\n    /// Every mic this start tried');
assert.match(watchSilence, /asyncAfter\(deadline: \.now\(\) \+ MicHeard\.wait\)/, 'Classic waits MicHeard.wait (1.5 s)');
assert.match(watchSilence, /micWatch \+= 1\n\s*let gen = micWatch/, 'each arm is a new watchdog');
assert.match(watchSilence, /guard let self, self\.micWatch == gen, self\.engine === on\.eng else \{ return \}/, 'an earlier watchdog, or a closed or replaced engine, is left alone');
assert.match(watchSilence, /self\.nextMic\(on\)[\s\S]*silentMics\.append\(was\.mic\)[\s\S]*closeEngine\(\)/);
assert.match(watchSilence, /startAudio\(device: was\.device, retry: true\)/);

const micSilent = body(main, 'private func micSilent()', '\n    }\n');
assert.match(micSilent, /emit\(\["type": "error", "code": "mic_silent", "mode": "classic", "mic": [^,]+, "tried": triedMics\]\)/, 'none sends sound: mic_silent (classic)');
assert.match(micSilent, /if phase != \.wake \|\| !silentReported/, 'wake listening says it only once');
assert.match(micSilent, /backOffWake\(uptime\(\)\)/, 'wake listening waits longer each time, never a tight loop');

// A take's engine stopped by a device change (AirPods switching to call quality) opens again; it used to restart only
// for the wake word, so a take on AirPods heard nothing.
const reopen = body(main, 'private func reopen(', '\n    /// A mic can open fine');
assert.match(startAudio, /AVAudioEngineConfigurationChange[\s\S]*asyncAfter\(deadline: \.now\(\) \+ ClosedEngines\.settle, execute: work\)/, 'a configuration change is only noted; the mic opens again once the devices settle');
assert.match(reopen, /let take = phase == \.armed \|\| phase == \.holding \|\| phase == \.handsFree/, 'takes too');
assert.match(reopen, /guard takeRestarts <= 3 else \{ return nextMic\(was\) \}\n\s*closeEngine\(\)\n\s*do \{\n\s*opened\(try Self\.open\(was\.dev, for: was\.device, ingest: was\.ingest\)\)/, 'at most 3 times, on a new engine, with the watchdog re-armed (opened)');
assert.match(body(main, 'private static func start(', '\n    }\n'), /let format = try SafeAudio\.format\(of: input\)[\s\S]*SafeAudio\.tap\(input, format: format\)[\s\S]*heard\.note\(buffer\)[\s\S]*try SafeAudio\.start\(eng\)/, 'in the mic\'s format as it is now');

// Mute while talking: the output scope only, and never the headset that is also the mic.
const mute = body(main, 'enum OutputMute {', '\n}\n');
assert.equal(mute.match(/kAudioDevicePropertyMute, kAudioDevicePropertyScopeOutput/g)?.length, 2, 'mute is read and set on the output scope');
assert.doesNotMatch(mute, /kAudioDevicePropertyMute, kAudioObjectPropertyScope(Global|Input)|kAudioDevicePropertyMute, kAudioDevicePropertyScopeInput/, 'never the global or input scope');
assert.match(mute, /if dev == InputDevice\.resolved\(InputDevice\.picked\(\)\) \{ return log\("output not muted: it's also the mic"\) \}/, 'the output that is also the mic is left alone');

// Automatic follows the system's default input.
const follow = body(main, 'func followDefaultInput()', '\n    // Wake listening that stops soon');
assert.match(follow, /AudioObjectAddPropertyListenerBlock\(AudioObjectID\(kAudioObjectSystemObject\), &a, DispatchQueue\.main, changed\)/, 'listens on the system object, on the main queue');
assert.match(follow, /\[kAudioHardwarePropertyDefaultInputDevice, kAudioHardwarePropertyDevices\]/, 'for the default input and the device list');
assert.match(follow, /asyncAfter\(deadline: \.now\(\) \+ 0\.5, execute: work\)/, 'settles for 0.5 s');
assert.match(follow, /emit\(InputDevice\.list\(\)\)/, 'the panel gets the mic list (voice_mics)');
assert.match(follow, /guard InputDevice\.picked\(\) == nil else \{ return \}/, 'a picked mic stays put');
assert.match(follow, /if liveMic\.running, liveMic\.mic != now \{[^}]*liveMic\.stop\(\); openLiveMic\(\) \}/, 'an open call moves to the new default');
assert.match(main, /let voice = Voice\(\)\nvoice\.followDefaultInput\(\)/, 'registered at launch');
assert.match(body(main, 'func micChanged()', '\n    }\n'), /if liveMic\.running \{[^}]*liveMic\.stop\(\); openLiveMic\(\) \}/, 'a mic picked during a call moves the call to it');

// The app relays the helper's error with every field as voice_error (src-tauri/src/voice.rs).
const rust = fs.readFileSync(fileURLToPath(new URL('../../src-tauri/src/voice.rs', import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
assert.match(rust, /Some\("error"\) => \{\n\s*let mut m = msg\.clone\(\);\n\s*m\["type"\] = json!\("voice_error"\);\n\s*to_sidecar\(app, &m\);/, 'mode, mic and tried pass through');

console.log('mic watchdog (swift source): ok');
