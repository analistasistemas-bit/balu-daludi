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
        guard let src = buffer.floatChannelData, let out = AVAudioPCMBuffer(pcmFormat: mono, frameCapacity: buffer.frameLength),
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
/// another sample rate) opens it again on the same mic in the new format.
final class LiveMic {
    private var engine: AVAudioEngine?
    var running: Bool { engine != nil }
    /// The mic the call listens on (nil: the default input, when it can't be read).
    private(set) var mic: AudioDeviceID?
    private var observer: NSObjectProtocol?
    private var restarts = 0 // times this open was restarted after a device change
    // Every start and stop bumps it: a watchdog from an earlier open does nothing, so a closed call never reopens the mic.
    private var generation = 0
    // This start's mics by name (for mic_silent), and the (mic, voice processing) pairs that opened but sent no sound.
    private var tried: [String] = []
    private var silent: [(dev: AudioDeviceID?, vp: Bool)] = []
    private struct Attempt { let dev: AudioDeviceID?; let vp: Bool }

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
        tried = []; silent = []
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
        return tryOpen(steps, from: 0)
    }

    /// Opens the first of steps (from first on) that starts and arms its watchdog. Returns why none could, or nil.
    private func tryOpen(_ steps: [Attempt], from first: Int) -> String? {
        var problem = "no mic"
        for (i, step) in steps.enumerated() where i >= first {
            let dev = step.dev, mic = InputDevice.resolved(dev), label = InputDevice.label(dev)
            if silent.contains(where: { $0.dev == mic && $0.vp == step.vp }) { continue }
            let eng = AVAudioEngine()
            let input = eng.inputNode
            if let dev, !InputDevice.use(dev, on: input) { continue }
            var vp = false
            if step.vp {
                do {
                    // Before reading the format: voice processing changes it.
                    try input.setVoiceProcessingEnabled(true)
                    vp = true
                    if #available(macOS 14, *) {
                        // Don't turn down what's playing (Jarvis's own voice comes from the app, not this engine).
                        input.voiceProcessingOtherAudioDuckingConfiguration = .init(enableAdvancedDucking: false, duckingLevel: .min)
                    }
                } catch {
                    log("live mic: no echo cancellation on device \(dev ?? 0): \(error)")
                }
            }
            let format = input.outputFormat(forBus: 0)
            guard format.sampleRate > 0, format.channelCount > 0, let pcm = LivePCM(from: format) else { continue }
            let heard = MicHeard()
            Self.tap(input, format, pcm, heard)
            if !tried.contains(label) { tried.append(label) }
            do {
                eng.prepare()
                try eng.start()
                engine = eng
                self.mic = mic
                restarts = 0
                log("live mic: streaming 16 kHz PCM from \(Int(format.sampleRate)) Hz × \(format.channelCount)")
                log("live mic: on \(label) \(vp ? "with" : "without") voice processing")
                watch(eng, heard: heard, mic: mic, label: label, vp: vp, steps: steps, next: i + 1)
                observer = NotificationCenter.default.addObserver(forName: .AVAudioEngineConfigurationChange, object: eng, queue: .main) { [weak self] _ in
                    guard let self, self.engine === eng, self.restarts < 3 else { return }
                    self.restarts += 1
                    self.restart(eng, dev: dev, label: label, vp: vp, heard: heard)
                    // The watchdog starts over for the restarted mic (generation: the earlier one does nothing).
                    self.generation += 1
                    self.watch(eng, heard: heard, mic: mic, label: label, vp: vp, steps: steps, next: i + 1)
                }
                return nil
            } catch {
                input.removeTap(onBus: 0)
                if vp { try? input.setVoiceProcessingEnabled(false) }
                problem = "\(error)"
            }
        }
        return problem
    }

    /// The tap: each buffer converted for the call; sound counts only once it reaches it (a mic whose conversion yields
    /// nothing is silent too).
    private static func tap(_ input: AVAudioInputNode, _ format: AVAudioFormat, _ pcm: LivePCM, _ heard: MicHeard) {
        input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
            let data = pcm.convert(buffer)
            if !data.isEmpty { heard.note(buffer); DispatchQueue.main.async { emit(LivePCM.message(data)) } }
        }
    }

    /// The engine again on the same mic after a device change stopped it, in the mic's new format. Voice processing
    /// stays as it was on this input. A failure is left to the watchdog, which moves on to the next try.
    private func restart(_ eng: AVAudioEngine, dev: AudioDeviceID?, label: String, vp: Bool, heard: MicHeard) {
        let input = eng.inputNode
        input.removeTap(onBus: 0)
        eng.stop()
        if let dev { _ = InputDevice.use(dev, on: input) }
        let format = input.outputFormat(forBus: 0)
        guard format.sampleRate > 0, format.channelCount > 0, let pcm = LivePCM(from: format) else {
            return log("live mic: \(label) changed to a format it can't stream")
        }
        Self.tap(input, format, pcm, heard)
        eng.prepare()
        do {
            try eng.start()
            log("live mic: restarted on \(label) after a device change: streaming 16 kHz PCM from \(Int(format.sampleRate)) Hz × \(format.channelCount)")
        } catch {
            log("live mic: restarting on \(label) after a device change failed: \(error)")
        }
    }

    /// MicHeard.wait after a mic opened: if it sent no sound, close it and open the next try; none left is mic_silent.
    private func watch(_ eng: AVAudioEngine, heard: MicHeard, mic: AudioDeviceID?, label: String, vp: Bool, steps: [Attempt], next: Int) {
        let gen = generation
        DispatchQueue.main.asyncAfter(deadline: .now() + MicHeard.wait) { [weak self] in
            guard let self, self.generation == gen, self.engine === eng, !heard.sounded else { return }
            self.silent.append((dev: mic, vp: vp))
            self.shut(eng)
            let rest = steps.dropFirst(next).filter { s in !self.silent.contains(where: { $0.dev == InputDevice.resolved(s.dev) && $0.vp == s.vp }) }
            let nextStep = rest.first.map { "next: \(InputDevice.label($0.dev)) \($0.vp ? "with" : "without") voice processing" } ?? "no other mic to try"
            log("live mic: no audio in \(MicHeard.wait) s from \(label) \(vp ? "with" : "without") voice processing; \(nextStep)")
            if !rest.isEmpty, self.tryOpen(steps, from: next) == nil { return }
            log("live mic: no sound from any mic (tried \(self.tried.joined(separator: ", "))); left closed")
            emit(["type": "error", "code": "mic_silent", "mode": "live", "mic": self.tried.first ?? label, "tried": self.tried])
        }
    }

    private func shut(_ eng: AVAudioEngine) {
        if let o = observer { NotificationCenter.default.removeObserver(o); observer = nil }
        eng.inputNode.removeTap(onBus: 0)
        eng.stop()
        try? eng.inputNode.setVoiceProcessingEnabled(false)
        if engine === eng { engine = nil; mic = nil }
    }

    func stop() {
        generation += 1 // a pending watchdog does nothing now
        guard let eng = engine else { return }
        shut(eng)
        log("live mic: closed")
    }
}
