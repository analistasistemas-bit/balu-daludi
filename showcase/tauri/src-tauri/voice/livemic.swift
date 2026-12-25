// Live mode (a Gemini Live call): the mic goes out as raw audio instead of to the recogniser. While a call is open
// ({"cmd":"live_capture","on":true}) the mic streams {"type":"pcm","data":<base64>} lines: 16 kHz, 16-bit
// little-endian, mono. Apple's voice processing (echo cancellation) is on for this mic only, so Jarvis's own voice
// from the speakers doesn't count as you cutting in. Takes and the wake word never use it.
import AVFoundation
import CoreAudio
import Foundation

/// Converts mic buffers (any rate, float, any channel count) to the Live call's 16 kHz 16-bit mono PCM.
final class LivePCM {
    static let format = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16000, channels: 1, interleaved: true)!
    private let converter: AVAudioConverter
    private let mono: AVAudioFormat

    init?(from input: AVAudioFormat) {
        // The channels are averaged here, not by the converter: mics report a discrete layout (the built-in one 3
        // channels, 9 with voice processing on) and AVAudioConverter's downmix turns that into silence.
        guard input.commonFormat == .pcmFormatFloat32, !input.isInterleaved || input.channelCount == 1,
              let m = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: input.sampleRate, channels: 1, interleaved: false),
              let c = AVAudioConverter(from: m, to: Self.format) else { return nil }
        mono = m
        converter = c
    }

    /// The buffer's channels averaged into one.
    private func mixed(_ buffer: AVAudioPCMBuffer) -> AVAudioPCMBuffer? {
        let n = Int(buffer.format.channelCount), frames = Int(buffer.frameLength)
        guard frames > 0, let src = buffer.floatChannelData, let out = AVAudioPCMBuffer(pcmFormat: mono, frameCapacity: buffer.frameLength),
              let dst = out.floatChannelData?[0] else { return nil }
        out.frameLength = buffer.frameLength
        for i in 0 ..< frames {
            var sum: Float = 0
            for c in 0 ..< n { sum += src[c][i] }
            dst[i] = sum / Float(n)
        }
        return out
    }

    /// One mic buffer in, its PCM bytes out (the resampler may hold a few samples back for the next buffer).
    func convert(_ buffer: AVAudioPCMBuffer) -> Data {
        let room = AVAudioFrameCount(Double(buffer.frameLength) * Self.format.sampleRate / buffer.format.sampleRate) + 64
        guard let out = AVAudioPCMBuffer(pcmFormat: Self.format, frameCapacity: room) else { return Data() }
        guard let one = mixed(buffer) else { return Data() }
        var given = false
        var error: NSError?
        converter.convert(to: out, error: &error) { _, status in
            if given { status.pointee = .noDataNow; return nil }
            given = true
            status.pointee = .haveData
            return one
        }
        guard error == nil, out.frameLength > 0, let samples = out.int16ChannelData else { return Data() }
        return Data(bytes: samples[0], count: Int(out.frameLength) * MemoryLayout<Int16>.size)
    }

    static func message(_ pcm: Data) -> [String: Any] { ["type": "pcm", "data": pcm.base64EncodedString()] }
}

/// The Live call's mic: its own engine with voice processing, closed when the call ends so takes get a plain one back.
/// A Bluetooth headset (AirPods) opens without voice processing first: its sound is in the ears, so there's no echo to
/// cancel, and voice processing on its call-quality link is the suspect in AirPods sending nothing (macOS 26).
/// A mic that opens and sends no sound MicHeard.wait later gives way to the next try (the same Bluetooth mic with voice
/// processing, then the next mic in tries()). None sends any: {"type":"error","code":"mic_silent","mode":"live"} and
/// the mic stays closed. A device change that stops the engine (AirPods switching to call quality as they open, at
/// another sample rate) opens the mic again in the new format once the changes settle: on a new engine, since touching
/// the old one while the devices still move crashed the helper (changed, reopen).
final class LiveMic {
    private var engine: AVAudioEngine?
    var running: Bool { engine != nil }
    /// The mic the call listens on (nil: the default input, when it can't be read).
    private(set) var mic: AudioDeviceID?
    private var observer: NSObjectProtocol?
    private var pending: (() -> Void)? // what settle runs
    private var settle: DispatchWorkItem? // the reopening a device change asked for, waiting for the changes to end
    private var restarts = 0, changedAt = 0.0 // reopenings in a row after device changes, and the last one's time
    private weak var restarted: AVAudioEngine? // the engine already started again in place (once each)
    private var tapped = 0 // the tap whose sound goes out: buffers an earlier one left in the queue are dropped
    // Every start and stop bumps it: a watchdog from an earlier open does nothing, so a closed call never reopens the mic.
    private var generation = 0
    // This start's mics by name (for mic_silent), and the (mic, voice processing) pairs that opened but sent no sound.
    private var tried: [String] = []
    private var silent: [(dev: AudioDeviceID?, vp: Bool)] = []
    private struct Attempt { let dev: AudioDeviceID?; let vp: Bool }
    /// An open mic: its engine, what it was opened as, and the tries left after it (steps, from next on).
    private struct Opened { let eng: AVAudioEngine; let step: Attempt; let mic: AudioDeviceID?; let label: String; let heard: MicHeard; let steps: [Attempt]; let next: Int }

    enum Access { case open, ask, refused }
    /// What the call does with the mic permission it finds.
    static func access(_ status: AVAuthorizationStatus) -> Access {
        switch status {
        case .authorized: return .open
        // Never asked, or an update re-signed ad hoc so the old grant no longer matches (macOS reports that as
        // never asked while Settings still shows Jarvis on): ask, which shows the prompt and grants this build.
        case .notDetermined: return .ask
        default: return .refused
        }
    }

    /// Opens the mic (the picked one, else the usual fallbacks). Returns why it couldn't, or nil once it streams.
    func start() -> String? {
        if engine != nil { return nil }
        generation += 1
        tried = []; silent = []; restarts = 0
        return tryOpen(plan(), from: 0)
    }

    /// The tries for the mics as they are now.
    private func plan() -> [Attempt] {
        var steps: [Attempt] = []
        for dev in InputDevice.tries(picked: InputDevice.picked(), current: InputDevice.current(), builtIn: InputDevice.builtIn()) {
            // Bluetooth: without voice processing first, then with it, before the next mic.
            if let mic = InputDevice.resolved(dev), InputDevice.isBluetooth(mic) {
                steps.append(Attempt(dev: dev, vp: false))
                steps.append(Attempt(dev: dev, vp: true))
            } else {
                steps.append(Attempt(dev: dev, vp: true))
            }
        }
        return steps
    }

    /// Opens the first of plan (from first on) that starts and arms its watchdog. Returns why none could, or nil.
    private func tryOpen(_ plan: [Attempt], from first: Int) -> String? {
        var steps = plan, next = first, problem = "no mic"
        while next < steps.count {
            let step = steps[next], mic = InputDevice.resolved(step.dev), label = InputDevice.label(step.dev)
            next += 1
            if silent.contains(where: { $0.dev == mic && $0.vp == step.vp }) { continue }
            let eng = AVAudioEngine()
            do {
                let input = try SafeAudio.input(of: eng)
                if let dev = step.dev { try SafeAudio.use(dev, on: input) }
                if step.vp {
                    do {
                        // Before reading the format: voice processing changes it.
                        try SafeAudio.voiceProcessing(on: input)
                        ClosedEngines.voiced.insert(ObjectIdentifier(eng))
                    } catch {
                        // Some mics refuse it: then the same mic without it, on a new engine (this one is half set up).
                        log("live mic: no echo cancellation on \(label): \(error.localizedDescription)")
                        if !steps.contains(where: { !$0.vp && InputDevice.resolved($0.dev) == mic }) { steps.insert(Attempt(dev: step.dev, vp: false), at: next) }
                        throw error
                    }
                    if #available(macOS 14, *) {
                        // Don't turn down what's playing (Jarvis's own voice comes from the app, not this engine).
                        try? SafeAudio.run { input.voiceProcessingOtherAudioDuckingConfiguration = .init(enableAdvancedDucking: false, duckingLevel: .min) }
                    }
                }
                let heard = MicHeard()
                let format = try stream(eng, input, heard)
                if !tried.contains(label) { tried.append(label) }
                engine = eng
                self.mic = mic
                log("live mic: streaming 16 kHz PCM from \(Int(format.sampleRate)) Hz × \(format.channelCount)")
                log("live mic: on \(label) \(step.vp ? "with" : "without") voice processing")
                let opened = Opened(eng: eng, step: step, mic: mic, label: label, heard: heard, steps: steps, next: next)
                watch(opened)
                // Only noted here: the notification comes while the engine is still taking itself apart, so nothing
                // touches it until the changes settle (Apple: never let go of an engine inside this notification).
                observer = NotificationCenter.default.addObserver(forName: .AVAudioEngineConfigurationChange, object: eng, queue: .main) { [weak self] _ in
                    self?.changed(opened.eng) { self?.reopen(opened) }
                }
                return nil
            } catch {
                problem = error.localizedDescription
                log("live mic: \(label) didn't open: \(problem)")
                ClosedEngines.close(eng)
            }
        }
        return problem
    }

    /// Taps the mic in the format it has now and starts the engine. Each buffer is converted for the call; sound counts
    /// only once it reaches it (a mic whose conversion yields nothing is silent too).
    private func stream(_ eng: AVAudioEngine, _ input: AVAudioInputNode, _ heard: MicHeard) throws -> AVAudioFormat {
        let format = try SafeAudio.format(of: input)
        guard let pcm = LivePCM(from: format) else { throw NSError(domain: "LiveMic", code: 1, userInfo: [NSLocalizedDescriptionKey: "a format it can't stream"]) }
        tapped += 1
        let mine = tapped
        try SafeAudio.tap(input, format: format) { [weak self] buffer, _ in
            let data = pcm.convert(buffer)
            if !data.isEmpty { heard.note(buffer); DispatchQueue.main.async { if self?.tapped == mine { emit(LivePCM.message(data)) } } }
        }
        try SafeAudio.start(eng)
        return format
    }

    /// The devices changed: then runs once they have been still for ClosedEngines.settle, unless this engine was closed
    /// by then. A connecting headset reports several changes in a row: each one starts the wait over.
    private func changed(_ eng: AVAudioEngine, then: @escaping () -> Void) {
        guard engine === eng else { return }
        ClosedEngines.changed()
        settle?.cancel()
        let work = DispatchWorkItem { [weak self] in
            guard let self, self.engine === eng else { return }
            self.settle = nil; self.pending = nil
            then()
        }
        pending = then
        settle = work
        DispatchQueue.main.asyncAfter(deadline: .now() + ClosedEngines.settle, execute: work)
    }

    /// The mic again after a device change stopped its engine, the changes settled. A mic opened by name reports that
    /// move as a change of its own, on every new engine too, so its first one starts that engine again. Any other:
    /// a new engine, on the default input as it is now. Changing over and over counts as a silent mic (the next try).
    private func reopen(_ was: Opened) {
        generation += 1 // the earlier watchdog does nothing
        was.heard.again()
        if was.eng.isRunning { return watch(was) } // the change didn't stop it: only check that sound still comes
        let now = ProcessInfo.processInfo.systemUptime
        restarts = now - changedAt < 10 ? restarts + 1 : 1
        changedAt = now
        guard restarts <= 3 else { return giveUp(was, "\(was.label) keeps changing") }
        if let dev = was.step.dev, restarted !== was.eng {
            restarted = was.eng
            do {
                try? SafeAudio.close(was.eng)
                let input = try SafeAudio.input(of: was.eng)
                try? SafeAudio.use(dev, on: input)
                let format = try stream(was.eng, input, was.heard)
                log("live mic: restarted on \(was.label) after a device change: \(Int(format.sampleRate)) Hz × \(format.channelCount)")
                return watch(was)
            } catch { log("live mic: restarting on \(was.label) after a device change failed: \(error.localizedDescription)") }
        }
        shut(was.eng)
        log("live mic: reopening after a device change")
        var steps = was.steps, from = was.next - 1
        if InputDevice.picked() == nil, InputDevice.current() != was.mic { steps = plan(); from = 0; silent = [] } // moved to another mic
        if let problem = tryOpen(steps, from: from) { emit(["type": "error", "code": "live_mic", "reason": "failed", "message": problem]) }
    }

    /// MicHeard.wait after a mic opened: if it sent no sound, close it and open the next try.
    private func watch(_ on: Opened) {
        let gen = generation
        DispatchQueue.main.asyncAfter(deadline: .now() + MicHeard.wait) { [weak self] in
            guard let self, self.generation == gen, self.engine === on.eng, !on.heard.sounded else { return }
            // Mid-change (settle): its engine is stopped or about to be, and reopening it checks again.
            if self.settle != nil { return }
            self.giveUp(on, "no audio in \(MicHeard.wait) s from \(on.label)")
        }
    }

    /// Closes a mic that sends nothing and opens the next try; none left is mic_silent.
    private func giveUp(_ on: Opened, _ why: String) {
        silent.append((dev: on.mic, vp: on.step.vp))
        shut(on.eng)
        let rest = on.steps.dropFirst(on.next).filter { s in !silent.contains(where: { $0.dev == InputDevice.resolved(s.dev) && $0.vp == s.vp }) }
        let nextStep = rest.first.map { "next: \(InputDevice.label($0.dev)) \($0.vp ? "with" : "without") voice processing" } ?? "no other mic to try"
        log("live mic: \(why) \(on.step.vp ? "with" : "without") voice processing; \(nextStep)")
        if !rest.isEmpty, tryOpen(on.steps, from: on.next) == nil { return }
        log("live mic: no sound from any mic (tried \(tried.joined(separator: ", "))); left closed")
        emit(["type": "error", "code": "mic_silent", "mode": "live", "mic": tried.first ?? on.label, "tried": tried])
    }

    // Voice processing is left as it is: turning it off on an engine that's closing threw while a headset connected, and
    // it goes with the engine anyway.
    private func shut(_ eng: AVAudioEngine) {
        settle?.cancel(); settle = nil; pending = nil
        if let o = observer { NotificationCenter.default.removeObserver(o); observer = nil }
        tapped += 1
        ClosedEngines.close(eng)
        if engine === eng { engine = nil; mic = nil }
    }

    /// The default input is moving: a reopening already waiting waits with it, so the two make one.
    func holdOff() {
        if let eng = engine, let pending { changed(eng, then: pending) }
    }

    func stop() {
        generation += 1 // a pending watchdog does nothing now
        guard let eng = engine else { return }
        shut(eng)
        log("live mic: closed")
    }
}

/// How an engine is closed, for calls, takes and the wake word alike. It's kept until the devices have been still for a
/// few seconds: AVFAudio may be handling a change on its own queue, and an engine let go under it crashes the helper.
enum ClosedEngines {
    /// How long the audio devices must be still after a change before the mic is opened again.
    static let settle = 0.5
    static let hold = 5.0
    // Main thread only.
    private static var kept: [AVAudioEngine] = [], letGo: DispatchWorkItem?
    static var voiced: Set<ObjectIdentifier> = [] // the engines with voice processing (a call's), until they're let go
    private static var letGoAt: Double?, callAt: Double? // the last time any was let go, and a call's was closed
    static func close(_ eng: AVAudioEngine) {
        do { try SafeAudio.close(eng) } catch { log("mic: closing threw: \(error.localizedDescription)") }
        kept.append(eng)
        let call = voiced.contains(ObjectIdentifier(eng))
        if call { callAt = uptime() }
        timeLog("mic", "engine closed and kept, \(call ? "with" : "without") voice processing")
        changed()
    }
    /// The devices changed, or an engine closed: the wait before letting them go starts over.
    static func changed() {
        letGo?.cancel()
        let work = DispatchWorkItem {
            guard !kept.isEmpty else { return }
            let ids = Set(kept.map { ObjectIdentifier($0) })
            timeLog("mic", "letting go of \(ids.count) closed engines (\(ids.intersection(voiced).count) with voice processing), \(Int(hold)) s after the last change")
            voiced.subtract(ids)
            letGoAt = uptime()
            kept = []
        }
        letGo = work
        DispatchQueue.main.asyncAfter(deadline: .now() + hold, execute: work)
    }
    /// For the log: how long after Balu's own doings a device change came.
    static var since: String {
        let ago = { (t: Double?, what: String) in t.map { "; \(String(format: "%.1f", uptime() - $0)) s after \(what)" } ?? "" }
        return ago(letGoAt, "letting engines go") + ago(callAt, "closing a call's mic")
    }
}
