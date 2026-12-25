// Voice helper for Jarvis (macOS). Watches ⌃⌥, captures the mic and transcribes on-device with
// Apple's SpeechAnalyzer (macOS 26+, works with Siri and Dictation off; SFSpeechRecognizer before that).
// A session never ends while ⌃⌥ is held: it ends on release (push-to-talk), or for hands-free
// (quick tap) on a pause or the next press-and-release. Hold ⌃⌥ = push-to-talk (release sends). Quick tap = hands-free
// (ends on a pause or another tap). JSON lines on stdout; exits when stdin closes.
// Modifier state is read with CGEventSource, which needs no Input Monitoring permission.
// The highlight chord (default ⌃⌘) is its own key: while it's held, the mic listens as for a hold of ⌃⌥ and moving
// the cursor draws on the screen (ink.swift); the circled area goes out with what was said. ⌃⌥ never draws.
// While listening, a small voice-bar pill rides beside the cursor (wave.swift) instead of a transcript bubble.
// With the wake word on, it also listens quietly for "Ei Balu" or "Hey Balu" and starts a hands-free take on hearing it.
import AVFoundation
import AppKit
import CoreAudio
import CoreGraphics
import Foundation
import Speech

setvbuf(stdout, nil, _IOLBF, 0)

func emit(_ obj: [String: Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject: obj), let line = String(data: data, encoding: .utf8) else { return }
    print(line)
}

/// Whether a click does something that changes what's on screen: a button, link, tab, menu item, pop-up or search
/// field, or a double-click that opens a row or icon in a list. Roles run from the clicked element up to its window.
enum ClickTarget {
    static let acting: Set<String> = ["AXButton", "AXLink", "AXMenuItem", "AXMenuBarItem", "AXMenuButton", "AXPopUpButton", "AXComboBox",
                                      "AXSearchField", "AXRadioButton", "AXTab", "AXDisclosureTriangle", "AXIncrementor", "AXColorWell",
                                      "AXDockItem", "AXSegmentedControl"]
    // Where climbing stops: a click on the empty part of one of these does nothing, but a double-click in a list opens.
    static let containers: Set<String> = ["AXWebArea", "AXScrollArea", "AXSplitGroup", "AXApplication", "AXLayoutArea", "AXWindow",
                                          "AXList", "AXTable", "AXOutline", "AXBrowser"]
    static let opensOnDouble: Set<String> = ["AXList", "AXTable", "AXOutline", "AXBrowser"]
    static func acts(roles: [String], count: Int) -> Bool {
        for r in roles {
            if acting.contains(r) { return true }
            if containers.contains(r) { return count >= 2 && opensOnDouble.contains(r) }
        }
        return false
    }
    /// The roles under a point and its app (empty when it can't be read); nil for Jarvis' own windows.
    static func at(_ p: CGPoint) -> (roles: [String], app: String)? {
        let system = AXUIElementCreateSystemWide()
        AXUIElementSetMessagingTimeout(system, 0.25)
        var hit: AXUIElement?
        guard AXUIElementCopyElementAtPosition(system, Float(p.x), Float(p.y), &hit) == .success, var e = hit else { return ([], "") }
        var pid: pid_t = 0
        AXUIElementGetPid(e, &pid)
        if pid == getpid() || pid == getppid() { return nil }
        var roles: [String] = []
        for _ in 0 ..< 10 {
            var v: CFTypeRef?
            if AXUIElementCopyAttributeValue(e, kAXRoleAttribute as CFString, &v) == .success, let r = v as? String { roles.append(r) }
            var up: CFTypeRef?
            guard AXUIElementCopyAttributeValue(e, kAXParentAttribute as CFString, &up) == .success, let u = up, CFGetTypeID(u) == AXUIElementGetTypeID() else { break }
            e = u as! AXUIElement
        }
        return (roles, NSRunningApplication(processIdentifier: pid)?.localizedName ?? "")
    }
}

func log(_ s: String) {
    FileHandle.standardError.write(Data("[voice] \(s)\n".utf8))
}

// Wake lines carry the time, so a missed "Ei Balu" can be matched to when it was said. So do the audio devices' lines,
// to the millisecond: what moved them is told by what came just before.
private let clock: DateFormatter = { let f = DateFormatter(); f.dateFormat = "HH:mm:ss.SSS"; return f }()
func timeLog(_ what: String, _ s: String) { log("\(what) \(clock.string(from: Date())): \(s)") }
func wakeLog(_ s: String) { timeLog("wake", s) }

let dryRun = ProcessInfo.processInfo.environment["JARVIS_VOICE_DRYRUN"] == "1"

// --test-live <wav>: the recording stands in for the room, played in real time to whatever is listening (wake or a
// take), with the wake word on and nothing muted. Runs the real paths end to end; exits 15 s after the recording ends.
enum LiveTest {
    static let url: URL? = {
        let a = CommandLine.arguments
        guard let i = a.firstIndex(of: "--test-live"), i + 1 < a.count else { return nil }
        return URL(fileURLWithPath: a[i + 1])
    }()
    static var sink: ((AVAudioPCMBuffer) -> Void)?
    private static var timer: DispatchSourceTimer?

    static func start() {
        guard let url, let file = try? AVAudioFile(forReading: url),
              let all = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(file.length)),
              (try? file.read(into: all)) != nil else { log("test-live: can't read the recording"); exit(2) }
        let fmt = all.format, chunk: AVAudioFrameCount = 1024
        var pos: AVAudioFrameCount = 0, silent = 0
        let t = DispatchSource.makeTimerSource(queue: .global())
        t.schedule(deadline: .now(), repeating: Double(chunk) / fmt.sampleRate)
        t.setEventHandler {
            guard let buf = AVAudioPCMBuffer(pcmFormat: fmt, frameCapacity: chunk) else { return }
            buf.frameLength = chunk
            for c in 0 ..< Int(fmt.channelCount) {
                let dst = buf.floatChannelData![c]
                for k in 0 ..< Int(chunk) { dst[k] = pos + AVAudioFrameCount(k) < all.frameLength ? all.floatChannelData![c][Int(pos) + k] : 0 }
            }
            if pos < all.frameLength { pos += chunk; if pos >= all.frameLength { log("test-live: recording ended") } }
            else { silent += 1; if Double(silent * Int(chunk)) / fmt.sampleRate > 15 { DispatchQueue.main.async { exit(0) } } }
            DispatchQueue.main.async { sink?(buf) }
        }
        t.resume()
        timer = t
    }
}
func uptime() -> Double { ProcessInfo.processInfo.systemUptime }

// One recognition session. Callbacks always arrive on the main queue.
protocol Recognizer: AnyObject {
    func append(_ buffer: AVAudioPCMBuffer)
    func end()
    func cancel()
}
struct RecognizerCallbacks {
    let onText: (String) -> Void
    let onDone: () -> Void
    let onError: (Error) -> Void
}

// Locale.current is limited to the bundle's localizations (Portuguese and English, for the permission texts):
// follow the user's own language list instead, which also honours a per-app language in System Settings.
func speechLocaleCandidates() -> [Locale] {
    Locale.preferredLanguages.map { Locale(identifier: $0) } + [Locale.current, Locale(identifier: "en-US")]
}

// The older recogniser wants an exact supported locale: take the first of the user's languages it has,
// in that language's main region when the user's region isn't offered (en-BR → en-US).
func legacySpeechLocale() -> Locale? {
    let supported = SFSpeechRecognizer.supportedLocales().sorted { $0.identifier < $1.identifier }
    for want in speechLocaleCandidates() {
        if let hit = supported.first(where: { speechKey($0.identifier) == speechKey(want.identifier) }) { return hit }
        let lang = speechKey(want.identifier).split(separator: "_").first.map(String.init) ?? ""
        let same = supported.filter { speechKey($0.identifier).split(separator: "_").first.map(String.init) == lang }
        if same.isEmpty { continue }
        if #available(macOS 13, *), let region = Locale.Language(identifier: lang).maximalIdentifier.split(separator: "-").last,
           let main = same.first(where: { speechKey($0.identifier) == "\(lang)_\(region.lowercased())" }) { return main }
        return same.first
    }
    return nil
}

// Compares locale ids loosely: "ar-SA", "ar_sa" and "AR-sa" are the same.
func speechKey(_ id: String) -> String { id.replacingOccurrences(of: "-", with: "_").lowercased() }

// The older recogniser's locale for an explicit speech language such as "ar-SA": the same id, else the first
// offered locale in that language (ar → ar_SA or whichever Apple lists first). nil when none is offered.
func legacyLocale(for id: String) -> Locale? {
    let supported = SFSpeechRecognizer.supportedLocales().sorted { $0.identifier < $1.identifier }
    let want = speechKey(id)
    if let hit = supported.first(where: { speechKey($0.identifier) == want }) { return hit }
    let lang = want.split(separator: "_").first.map(String.init) ?? ""
    return supported.first(where: { speechKey($0.identifier).split(separator: "_").first.map(String.init) == lang })
}

// macOS 26+: SpeechAnalyzer + SpeechTranscriber. Model assets are shared system-wide and
// downloaded on first use; the locale and audio format are resolved once and reused.
@available(macOS 26, *)
final class AnalyzerRecognizer: Recognizer {
    // One prepared task per locale (nil: the user's own languages, as before).
    private static var prepared: [String: Task<(Locale, AVAudioFormat?), Error>] = [:]
    static func prepare(locale given: Locale? = nil) -> Task<(Locale, AVAudioFormat?), Error> {
        let cacheKey = given?.identifier ?? ""
        if let p = prepared[cacheKey] { return p }
        let t = Task { () throws -> (Locale, AVAudioFormat?) in
            var locale: Locale?
            if let given {
                locale = await SpeechTranscriber.supportedLocale(equivalentTo: given)
            } else {
                for want in speechLocaleCandidates() where locale == nil {
                    locale = await SpeechTranscriber.supportedLocale(equivalentTo: want)
                }
            }
            let resolved = locale ?? Locale(identifier: "en-US")
            let probe = SpeechTranscriber(locale: resolved, preset: .progressiveTranscription)
            if let req = try await AssetInventory.assetInstallationRequest(supporting: [probe]) {
                log("downloading speech model for \(resolved.identifier)")
                try await req.downloadAndInstall()
            }
            let format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [probe])
            log("speech analyzer ready: \(resolved.identifier) \(format.map { "\($0.sampleRate)Hz" } ?? "native")")
            return (resolved, format)
        }
        prepared[cacheKey] = t
        return t
    }

    private let raw: AsyncStream<AVAudioPCMBuffer>.Continuation
    private var work: Task<Void, Never>?
    private var finalized = "", volatile = ""

    init(_ cb: RecognizerCallbacks, locale: Locale? = nil) {
        let (stream, cont) = AsyncStream<AVAudioPCMBuffer>.makeStream()
        raw = cont
        let wanted = locale
        work = Task { [weak self] in
            var analyzer: SpeechAnalyzer?, reader: Task<Void, Error>?
            do {
                let (locale, format) = try await Self.prepare(locale: wanted).value
                let tr = SpeechTranscriber(locale: locale, preset: .progressiveTranscription)
                let a = SpeechAnalyzer(modules: [tr])
                analyzer = a
                // Lean toward the app's names, as contextualStrings does for the older recogniser ("Ei Balu", "Hey Balu").
                let context = AnalysisContext()
                context.contextualStrings[.general] = WakeWord.hints
                try? await a.setContext(context)
                var converter: AVAudioConverter?
                let inputs = AsyncStream<AnalyzerInput> { out in
                    Task {
                        for await buf in stream {
                            if let format, buf.format != format {
                                if converter == nil || converter?.inputFormat != buf.format { converter = AVAudioConverter(from: buf.format, to: format) }
                                if let c = converter, let conv = Self.convert(buf, with: c, to: format) { out.yield(AnalyzerInput(buffer: conv)) }
                            } else {
                                out.yield(AnalyzerInput(buffer: buf))
                            }
                        }
                        out.finish()
                    }
                }
                try await a.start(inputSequence: inputs)
                reader = Task {
                    for try await r in tr.results {
                        let text = String(r.text.characters)
                        guard let self else { return }
                        if r.isFinal { self.finalized = Self.join(self.finalized, text); self.volatile = "" } else { self.volatile = text }
                        let shown = Self.join(self.finalized, self.volatile).trimmingCharacters(in: .whitespaces)
                        DispatchQueue.main.async { cb.onText(shown) }
                    }
                }
                // Hold until the user stops talking (end()), then flush what's left.
                await self?.waitForEnd()
                // Cancelled (Esc, or the wake recogniser's refresh): stop now, so this analyzer is let go at once and
                // can't hold up the next one.
                if Task.isCancelled { reader?.cancel(); await a.cancelAndFinishNow(); return }
                try await a.finalizeAndFinishThroughEndOfInput()
                try await reader?.value
                DispatchQueue.main.async { cb.onDone() }
            } catch is CancellationError {
                reader?.cancel(); await analyzer?.cancelAndFinishNow()
            } catch {
                reader?.cancel(); await analyzer?.cancelAndFinishNow()
                DispatchQueue.main.async { cb.onError(error) }
            }
        }
    }

    private var ended = false, endWaiters: [CheckedContinuation<Void, Never>] = []
    private func waitForEnd() async {
        await withCheckedContinuation { c in
            DispatchQueue.main.async { if self.ended { c.resume() } else { self.endWaiters.append(c) } }
        }
    }

    private static func join(_ a: String, _ b: String) -> String {
        if a.isEmpty { return b }
        if b.isEmpty { return a }
        return a.hasSuffix(" ") || b.hasPrefix(" ") ? a + b : a + " " + b
    }

    private static func convert(_ buf: AVAudioPCMBuffer, with c: AVAudioConverter, to format: AVAudioFormat) -> AVAudioPCMBuffer? {
        let cap = AVAudioFrameCount(Double(buf.frameLength) * format.sampleRate / buf.format.sampleRate) + 32
        guard let out = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: cap) else { return nil }
        var fed = false
        var err: NSError?
        c.convert(to: out, error: &err) { _, status in
            if fed { status.pointee = .noDataNow; return nil }
            fed = true; status.pointee = .haveData; return buf
        }
        return err == nil && out.frameLength > 0 ? out : nil
    }

    func append(_ buffer: AVAudioPCMBuffer) { raw.yield(buffer) }
    func end() {
        raw.finish()
        DispatchQueue.main.async { self.ended = true; self.endWaiters.forEach { $0.resume() }; self.endWaiters = [] }
    }
    func cancel() {
        raw.finish()
        work?.cancel()
        DispatchQueue.main.async { self.ended = true; self.endWaiters.forEach { $0.resume() }; self.endWaiters = [] }
    }
}

// Before macOS 26: SFSpeechRecognizer. Needs Siri or Dictation turned on in System Settings.
final class LegacyRecognizer: Recognizer {
    private let req = SFSpeechAudioBufferRecognitionRequest()
    private var task: SFSpeechRecognitionTask?

    /// onDeviceOnly: nil rather than sending audio to Apple's servers (wake listening, which hears everything).
    /// locale: the explicit speech language's locale; nil keeps the automatic choice (the user's own languages).
    init?(_ cb: RecognizerCallbacks, onDeviceOnly: Bool = false, locale: Locale? = nil) {
        let explicit = locale.flatMap { SFSpeechRecognizer(locale: $0) }
        guard let rec = explicit ?? legacySpeechLocale().flatMap({ SFSpeechRecognizer(locale: $0) }) ?? SFSpeechRecognizer(locale: Locale(identifier: "en-US")), rec.isAvailable else { return nil }
        if onDeviceOnly && !rec.supportsOnDeviceRecognition { return nil }
        req.shouldReportPartialResults = true
        if rec.supportsOnDeviceRecognition { req.requiresOnDeviceRecognition = true }
        if #available(macOS 13, *) { req.addsPunctuation = true }
        req.taskHint = .dictation
        req.contextualStrings = WakeWord.hints
        task = rec.recognitionTask(with: req) { result, error in
            DispatchQueue.main.async {
                if let result {
                    cb.onText(result.bestTranscription.formattedString)
                    if result.isFinal { cb.onDone() }
                }
                if let error { cb.onError(error) }
            }
        }
    }
    func append(_ buffer: AVAudioPCMBuffer) { req.append(buffer) }
    func end() { req.endAudio() }
    func cancel() { task?.cancel(); task = nil }
}

// Mutes the default output while you talk so music or videos don't drown you out (or end up in the
// transcript), then puts it back. Only ever un-mutes what it muted itself.
enum OutputMute {
    private static var device: AudioDeviceID?
    static var enabled = true

    private static func addr(_ sel: AudioObjectPropertySelector, _ scope: AudioObjectPropertyScope) -> AudioObjectPropertyAddress {
        AudioObjectPropertyAddress(mSelector: sel, mScope: scope, mElement: kAudioObjectPropertyElementMain)
    }
    static func defaultOutput() -> AudioDeviceID? {
        var id = AudioDeviceID(0), size = UInt32(MemoryLayout<AudioDeviceID>.size)
        var a = addr(kAudioHardwarePropertyDefaultOutputDevice, kAudioObjectPropertyScopeGlobal)
        return AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &a, 0, nil, &size, &id) == noErr && id != 0 ? id : nil
    }
    private static func muted(_ dev: AudioDeviceID) -> Bool? {
        var a = addr(kAudioDevicePropertyMute, kAudioDevicePropertyScopeOutput)
        guard AudioObjectHasProperty(dev, &a) else { return nil }
        var v = UInt32(0), size = UInt32(MemoryLayout<UInt32>.size)
        return AudioObjectGetPropertyData(dev, &a, 0, nil, &size, &v) == noErr ? v != 0 : nil
    }
    private static func set(_ dev: AudioDeviceID, _ on: Bool) -> Bool {
        var a = addr(kAudioDevicePropertyMute, kAudioDevicePropertyScopeOutput)
        var v: UInt32 = on ? 1 : 0
        return AudioObjectSetPropertyData(dev, &a, 0, nil, UInt32(MemoryLayout<UInt32>.size), &v) == noErr
    }

    static func begin() {
        guard enabled, device == nil, let dev = defaultOutput(), muted(dev) == false else { return }
        // A headset (AirPods) is one device for the ear and the mic: leave it alone while it's the mic, so a call-quality
        // link never sees a mute while it's listening. Its sound is in the ears anyway, not in the mic.
        if dev == InputDevice.resolved(InputDevice.picked()) { return log("output not muted: it's also the mic") }
        if set(dev, true) { device = dev; log("output muted while listening") }
    }
    /// Unmute for a moment (a cue that must be heard while listening), then mute again if still listening.
    static func lift(for seconds: Double) {
        guard let dev = device, set(dev, false) else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + seconds) {
            if device == dev, muted(dev) == false { _ = set(dev, true) }
        }
    }
    static func end() {
        guard let dev = device else { return }
        device = nil
        // Unmute only if it's still muted: the user may have unmuted by hand meanwhile.
        if muted(dev) == true, set(dev, false) { log("output restored") }
    }
}

// Where the mic's buffers go: swapped on the main thread while the audio thread feeds it, so wake listening can
// start a fresh recogniser without reopening the mic.
final class Feed {
    private let lock = NSLock()
    private var target: Recognizer?
    func set(_ r: Recognizer?) { lock.lock(); target = r; lock.unlock() }
    func append(_ buffer: AVAudioPCMBuffer) { lock.lock(); let t = target; lock.unlock(); t?.append(buffer) }
}

// A mic can open fine and send nothing (AirPods on macOS 26: the engine starts, the tap never gets a sound). Whether
// it sent any: set from the tap on the audio thread, read on the main thread MicHeard.wait after the mic opened.
final class MicHeard {
    /// How long a mic that just opened gets to send its first sound before the next one is tried.
    static let wait = 1.5
    private let lock = NSLock()
    private var heard = false
    var sounded: Bool { lock.lock(); defer { lock.unlock() }; return heard }
    /// Any sample that isn't exactly zero counts (a working mic always hears some room noise).
    func note(_ buffer: AVAudioPCMBuffer) {
        if sounded { return }
        // Samples that aren't float can't be checked here: count them as sound rather than drop a working mic.
        guard let data = buffer.floatChannelData else { return mark() }
        let lanes = buffer.format.isInterleaved ? 1 : Int(buffer.format.channelCount)
        let count = Int(buffer.frameLength) * buffer.stride
        for c in 0 ..< lanes {
            for i in 0 ..< count where data[c][i] != 0 { return mark() }
        }
    }
    private func mark() { lock.lock(); heard = true; lock.unlock() }
    /// Listens afresh, after a device change: the sound from before it says nothing about the mic now.
    func again() { lock.lock(); heard = false; lock.unlock() }
}

// Wake listening keeps the mic open. On a Bluetooth headset that drops it (AirPods too) to call-quality sound for as
// long as it's on, so it listens on the built-in mic instead. A mic picked in the panel is used for everything.
enum InputDevice {
    private static func addr(_ sel: AudioObjectPropertySelector, _ scope: AudioObjectPropertyScope = kAudioObjectPropertyScopeGlobal) -> AudioObjectPropertyAddress {
        AudioObjectPropertyAddress(mSelector: sel, mScope: scope, mElement: kAudioObjectPropertyElementMain)
    }
    private static func defaultInput() -> AudioDeviceID? {
        var id = AudioDeviceID(0), size = UInt32(MemoryLayout<AudioDeviceID>.size)
        var a = addr(kAudioHardwarePropertyDefaultInputDevice)
        return AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &a, 0, nil, &size, &id) == noErr && id != 0 ? id : nil
    }
    private static func transport(_ dev: AudioDeviceID) -> UInt32? {
        var v = UInt32(0), size = UInt32(MemoryLayout<UInt32>.size)
        var a = addr(kAudioDevicePropertyTransportType)
        return AudioObjectGetPropertyData(dev, &a, 0, nil, &size, &v) == noErr ? v : nil
    }
    private static func hasInput(_ dev: AudioDeviceID) -> Bool {
        var size = UInt32(0)
        var a = addr(kAudioDevicePropertyStreams, kAudioDevicePropertyScopeInput)
        return AudioObjectGetPropertyDataSize(dev, &a, 0, nil, &size) == noErr && size > 0
    }
    private static func all() -> [AudioDeviceID] {
        var size = UInt32(0)
        var a = addr(kAudioHardwarePropertyDevices)
        guard AudioObjectGetPropertyDataSize(AudioObjectID(kAudioObjectSystemObject), &a, 0, nil, &size) == noErr else { return [] }
        var ids = [AudioDeviceID](repeating: 0, count: Int(size) / MemoryLayout<AudioDeviceID>.size)
        return AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &a, 0, nil, &size, &ids) == noErr ? ids : []
    }
    private static func text(_ dev: AudioDeviceID, _ sel: AudioObjectPropertySelector) -> String? {
        var v: Unmanaged<CFString>?, size = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
        var a = addr(sel)
        guard AudioObjectGetPropertyData(dev, &a, 0, nil, &size, &v) == noErr, let s = v?.takeRetainedValue() else { return nil }
        return s as String
    }
    // The devices as last seen, each by its kind: a device that left can't be asked any more.
    private static var seen: [AudioDeviceID: String] = [:], seenIn: AudioDeviceID?, seenOut: AudioDeviceID?
    private static func kind(_ dev: AudioDeviceID) -> String {
        // The device macOS makes for voice processing (a call's mic) is told by its name; no other name is logged.
        if text(dev, kAudioObjectPropertyName)?.hasPrefix("VPAUAggregate") == true { return "voice processing" }
        guard let t = transport(dev) else { return "?" }
        return String(bytes: [24, 16, 8, 0].map { UInt8((t >> UInt32($0)) & 0xff) }, encoding: .ascii)?.trimmingCharacters(in: .whitespaces) ?? "?"
    }
    /// Logs what came and went since last time, by kind: whether Balu's own closed engines move the devices.
    static func logMoves(first: Bool = false) {
        let now = Dictionary(all().map { ($0, seen[$0] ?? kind($0)) }) { a, _ in a }, input = defaultInput(), output = OutputMute.defaultOutput()
        defer { seen = now; seenIn = input; seenOut = output }
        let came = now.filter { seen[$0.key] == nil }.values.sorted(), went = seen.filter { now[$0.key] == nil }.values.sorted()
        if first || (came.isEmpty && went.isEmpty && input == seenIn && output == seenOut) { return }
        timeLog("mic", "devices changed: +[\(came.joined(separator: ", "))] -[\(went.joined(separator: ", "))]; default input \(input == seenIn ? "same" : "moved"); default output \(output == seenOut ? "same" : "moved")\(ClosedEngines.since)")
    }
    /// The mic picked in the panel, by its UID (the same across replugs); nil is automatic.
    static var chosen: String?
    /// The picked mic while it's plugged in; nil means automatic.
    static func picked() -> AudioDeviceID? {
        guard let uid = chosen else { return nil }
        return all().first { hasInput($0) && text($0, kAudioDevicePropertyDeviceUID) == uid }
    }
    /// Wake listening's mic: the picked one, else the built-in one while the default is Bluetooth; nil is the default.
    static func forListening() -> AudioDeviceID? { picked() ?? forWake() }
    /// {"type":"mics"} for the panel's picker: every input [{id: UID, name}], the default's UID, and what automatic uses.
    static func list() -> [String: Any] {
        let mics = all().filter(hasInput).compactMap { d -> [String: String]? in
            guard let uid = text(d, kAudioDevicePropertyDeviceUID) else { return nil }
            return ["id": uid, "name": text(d, kAudioObjectPropertyName) ?? uid]
        }
        let uid = { (d: AudioDeviceID?) in d.flatMap { text($0, kAudioDevicePropertyDeviceUID) } ?? "" }
        return ["type": "mics", "list": mics, "default": uid(defaultInput()), "auto": uid(forWake() ?? defaultInput()), "chosen": chosen ?? ""]
    }
    /// The built-in mic when the default input is Bluetooth; nil means use the default.
    static func forWake() -> AudioDeviceID? {
        guard let dev = defaultInput(), let t = transport(dev), t == kAudioDeviceTransportTypeBluetooth || t == kAudioDeviceTransportTypeBluetoothLE else { return nil }
        return all().first { transport($0) == kAudioDeviceTransportTypeBuiltIn && hasInput($0) }
    }
    /// The default input as this process sees it now, if it's a live mic.
    static func current() -> AudioDeviceID? { defaultInput().flatMap { hasInput($0) ? $0 : nil } }
    static func builtIn() -> AudioDeviceID? { all().first { transport($0) == kAudioDeviceTransportTypeBuiltIn && hasInput($0) } }
    /// The mic a try of tries() opens: the one named, else the default input (nil when there's none).
    static func resolved(_ dev: AudioDeviceID?) -> AudioDeviceID? { dev ?? current() }
    /// A Bluetooth mic (AirPods and other headsets, at call quality while open).
    static func isBluetooth(_ dev: AudioDeviceID) -> Bool {
        let t = transport(dev)
        return t == kAudioDeviceTransportTypeBluetooth || t == kAudioDeviceTransportTypeBluetoothLE
    }
    /// A try's mic by name, for the log and mic_silent.
    static func label(_ dev: AudioDeviceID?) -> String {
        guard let d = resolved(dev) else { return "default input" }
        return text(d, kAudioObjectPropertyName) ?? "device \(d)"
    }
    /// The mics a take tries, in order. AVAudioEngine's input unit is shared by the whole process, and once it's stuck
    /// on a mic that went away (an iPhone's Continuity mic dropping out) every new engine fails on it until a restart;
    /// naming a live mic unsticks it. Automatic tries the system's choice, then the default by name, then the built-in.
    static func tries(picked: AudioDeviceID?, current: AudioDeviceID?, builtIn: AudioDeviceID?) -> [AudioDeviceID?] {
        if picked != nil { return [picked] }
        var out: [AudioDeviceID?] = [nil]
        for d in [current, builtIn] { if let d, !out.contains(d) { out.append(d) } }
        return out
    }
}

// Some mics (many USB, headset and webcam ones) deliver speech near -50 dBFS, too faint for Speech to make
// out words. Boost quiet speech toward ordinary level, at most +20 dB; normal and loud mics pass through as is.
// Only sounds well above the room's noise count as speech, so silence alone never raises the boost.
final class AutoGain {
    static let target: Float = 0.05 // about -26 dBFS RMS, ordinary speech
    static let maxGain: Float = 10
    private(set) var gain: Float = 1
    private var noise: Float = 0, speech: Float = 0

    /// Feed one buffer's RMS (before boosting); returns the boost for it.
    func next(_ rms: Float) -> Float {
        noise = noise == 0 ? max(rms, 1e-5) : rms < noise ? max(rms, 1e-5) : noise * 1.002
        if rms > noise * 3 && rms > 1e-4 { speech = max(speech, rms) } else { speech *= 0.998 }
        let want = speech > 0 ? min(Self.maxGain, max(1, Self.target / speech)) : 1
        // Down at once so a louder voice never clips; up gradually (about 0.5 s from 1x to 10x).
        gain = want < gain ? want : min(want, gain * 1.1)
        return gain
    }

    /// Boosts the buffer in place, ramping from the previous boost to avoid clicks.
    func apply(_ buffer: AVAudioPCMBuffer, rms: Float) {
        let from = gain, to = next(rms)
        guard let ch = buffer.floatChannelData, from != 1 || to != 1 else { return }
        let n = Int(buffer.frameLength), step = (to - from) / Float(max(n, 1))
        for c in 0 ..< Int(buffer.format.channelCount) {
            let x = ch[c]
            for i in 0 ..< n { x[i] = min(1, max(-1, x[i] * (from + step * Float(i + 1)))) }
        }
    }
}

// The wake phrase, "Ei Balu" or "Hey Balu" (either language): a greeting, then the name, at the start of something
// said (the text's start or after a sentence end). The default name takes the ways the recogniser writes it
// ("Baloo", "Valu", "Balú"); case and accents never matter. The name can be the user's own ("Hey Friday"); the
// greeting stays, so the name alone in a sentence never wakes it. The word lists are sidecar/wakename.mjs's
// (WAKE_GREETINGS, WAKE_DEFAULT_NAMES) and voice-win/src/wake.rs's: keep the three in step.
enum WakeWord {
    static let greetings: Set<String> = ["hey", "hi", "hay", "heya", "hiya", "ei", "hei", "ey", "oi", "ola"]
    static let defaultNames = ["balu", "baloo", "balou", "ballu", "valu", "vallu"]
    // The Mac's alone, on top of the shared lists. Spellings no everyday word has ("Balão", "Valeu" and "Malu" stay out).
    static let moreNames = ["ballou", "balloo", "balo", "balue", "ballue", "baluh", "bahlu", "valoo", "valou"]
    /// Greetings a recogniser runs into the name ("Eibalu"); not "hi", which makes words ("history").
    static let gluedGreetings = ["ei", "hei", "hey"]
    /// "Ei" misheard as a word people say all the time ("É Balu"): only when nothing else was said (ended).
    static let softGreetings: Set<String> = ["e", "eh", "ai", "ae", "ay"]
    // Set and read on the main thread.
    private(set) static var names = defaultNames + moreNames
    /// The chosen name as a word for the recogniser's hints ("Friday"); nil for the default, Balu.
    private(set) static var custom: String?
    static var hints: [String] { ["Balu", "Ei Balu", "Hey Balu"] + (custom.map { [$0, "Ei \($0)", "Hey \($0)"] } ?? []) }

    /// Lowercase without accents ("Balú" -> "balu").
    static func fold(_ s: String) -> String { s.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: nil).lowercased() }

    /// Sets the name after the greeting; nil, "" or Balu (as any of its spellings) goes back to Balu. Letters only, 4
    /// to 20 of them; anything else is refused (returns false) and the name stays as it was.
    @discardableResult static func setName(_ raw: String?) -> Bool {
        let w = fold(raw ?? "").filter { $0.isLetter }
        if w.isEmpty || defaultNames.contains(w) { names = defaultNames + moreNames; custom = nil; return true }
        guard w.count >= 4, w.count <= 20 else { return false }
        names = [w]
        custom = w.prefix(1).uppercased() + w.dropFirst()
        return true
    }

    /// Whether a heard word (within the allowed edits) is shaped like the name: the same first letter, and at most
    /// one letter short. The default's spellings follow the same rule as a name of the user's own.
    static func plausible(_ heard: String) -> Bool {
        names.contains { heard.first == $0.first && heard.count >= $0.count - 1 }
    }

    /// Edits allowed for the next word, and one fewer for two words joined ("Fri day"). A short name must be heard
    /// exactly ("Nova" mustn't take "Nora", "Balu" not "Bala"); 6 or 7 letters allow one edit, longer ones two.
    static var allowedEdits: Int {
        let n = names.first?.count ?? 0
        return n >= 8 ? 2 : n >= 6 ? 1 : 0
    }

    /// What was said after the phrase ("" if nothing yet), or nil when the phrase isn't there.
    static func match(_ text: String) -> String? { scan(text).rest }

    /// What was said after the phrase when that is all a finished window heard, or nil. Safe only then: "E aí, Balu?" ("E
    /// aí Balu falou que..." is a story), "Ei. Balu." and, for the default name, a misheard "Ei" ("É Balu"). The name
    /// alone still doesn't count: it answers too many questions, and it would open the mic to Gemini.
    static func ended(_ text: String) -> String? {
        let words = tokens(text)
        guard let n = greetingLength(words), words.count > n else { return nil }
        let name = words[n]
        guard distance(name.word) <= allowedEdits, plausible(name.word) else { return nil }
        let after = text[name.range.upperBound...]
        if words.count == n + 1 { return softGreetings.contains(words[0].word) && n == 1 && custom != nil ? nil : "" }
        // More after it: only called by name ("E aí, Balu, que horas são?").
        guard n == 2 || words[0].word == "eai", let next = after.first, ",.?!".contains(next) else { return nil }
        return String(after.drop(while: { !$0.isLetter && !$0.isNumber })).trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Only a greeting ("Ei", "E aí?"): the name may come in the next window.
    static func isGreeting(_ text: String) -> Bool {
        let words = tokens(text)
        return greetingLength(words) == words.count && !(words.count == 1 && softGreetings.contains(words[0].word))
    }

    /// How many words the greeting at the start takes ("E aí" is two), or nil without one.
    private static func greetingLength(_ words: [(word: String, range: Range<String.Index>)]) -> Int? {
        guard let first = words.first?.word else { return nil }
        if first == "e", words.count > 1, words[1].word == "ai" { return 2 }
        return greetings.contains(first) || first == "eai" || softGreetings.contains(first) ? 1 : nil
    }

    /// What follows the first n words of the text: the wake phrase as first heard, once a later reading of it no
    /// longer matches ("Hey Valu" revised to "Hey Va lu"), so it still isn't sent as part of the request.
    static func dropping(_ n: Int, from text: String) -> String {
        let words = tokens(text)
        guard n > 0 else { return text }
        guard words.count > n else { return "" }
        return String(text[words[n].range.lowerBound...]).trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// The match, plus the closest name's edit distance after a greeting (nil if no greeting), and when there's no match
    /// but it looks like a try, why it missed (for the log: never the words themselves).
    static func scan(_ text: String) -> (rest: String?, distance: Int?, miss: String?) {
        let words = tokens(text)
        var closest: Int?, late = false
        // Up to two stray words may come first ("um", "okay", a cough heard as "the"); live text rarely has a full stop.
        let starts = { (i: Int) in i <= 2 || text[words[i - 1].range.upperBound ..< words[i].range.lowerBound].contains(where: { ".?!".contains($0) }) }
        let rest = { (end: String.Index) in String(text[end...].drop(while: { !$0.isLetter && !$0.isNumber })).trimmingCharacters(in: .whitespacesAndNewlines) }
        for (i, w) in words.enumerated() where gluedGreetings.contains(where: { w.word.hasPrefix($0) && names.contains(String(w.word.dropFirst($0.count))) }) {
            if starts(i) { return (rest(w.range.upperBound), 0, nil) }
            late = true
        }
        for (i, w) in words.enumerated() where greetings.contains(w.word) && i + 1 < words.count {
            // Only spaces or a comma between greeting and name ("Ei, Balu").
            guard text[w.range.upperBound ..< words[i + 1].range.lowerBound].allSatisfy({ $0 == " " || $0 == "," }) else { continue }
            var candidates = [(words[i + 1].word, words[i + 1].range.upperBound, allowedEdits)]
            // Split in two ("Fri day"): joined, it must be a closer match. Balu's own must be exact ("Ba lu"); another short
            // name isn't joined, since its halves can be words ("Mari a").
            if i + 2 < words.count { candidates.append((words[i + 1].word + words[i + 2].word, words[i + 2].range.upperBound, custom == nil ? 0 : allowedEdits - 1)) }
            for (name, end, allowed) in candidates {
                let d = distance(name)
                closest = min(closest ?? d, d)
                if d <= allowed && plausible(name) {
                    guard starts(i) else { late = true; continue }
                    return (rest(end), d, nil)
                }
            }
        }
        if late { return (nil, closest, "the phrase came after other words") }
        if let c = closest, c <= 4 { return (nil, closest, "a greeting, then a name \(c) letters off") }
        let initial = names.first?.first ?? "b"
        if words.contains(where: { $0.word.first == initial && distance($0.word) <= 2 }) { return (nil, closest, "the name without a greeting") }
        return (nil, closest, nil)
    }

    /// Lowercased words without apostrophes or accents ("Balu's" -> "balus", "Balú" -> "balu"), with where each sits in the text.
    static func tokens(_ text: String) -> [(word: String, range: Range<String.Index>)] {
        var out: [(word: String, range: Range<String.Index>)] = []
        var start: String.Index?
        var i = text.startIndex
        while true {
            let c: Character? = i == text.endIndex ? nil : text[i]
            let inWord = c.map { $0.isLetter || $0.isNumber || (($0 == "'" || $0 == "\u{2019}") && start != nil) } ?? false
            if inWord { if start == nil { start = i } }
            else if let s = start {
                let w = fold(String(text[s ..< i])).filter { $0 != "'" && $0 != "\u{2019}" }
                if !w.isEmpty { out.append((w, s ..< i)) }
                start = nil
            }
            if c == nil { break }
            i = text.index(after: i)
        }
        return out
    }

    static func distance(_ word: String) -> Int { names.map { edits(word, $0) }.min() ?? Int.max }

    static func edits(_ a: String, _ b: String) -> Int {
        let a = Array(a), b = Array(b)
        if a.isEmpty || b.isEmpty { return max(a.count, b.count) }
        var prev = Array(0 ... b.count), cur = prev
        for i in 1 ... a.count {
            cur[0] = i
            for j in 1 ... b.count { cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] == b[j - 1] ? 0 : 1)) }
            swap(&prev, &cur)
        }
        return prev[b.count]
    }
}

final class Voice {
    // wake: listening quietly for "Ei Balu" (no pill, nothing muted); hearing it turns into a hands-free take.
    enum Phase { case idle, wake, armed, holding, handsFree, finishing }

    private var phase = Phase.idle
    // How long a hands-free take waits for words before giving up (auto-listen's setting; 8 s otherwise).
    private var nothingWait = 8.0
    private var chordAt = 0.0, listenAt = 0.0, heardAt = 0.0, voiceAt = 0.0, levelAt = 0.0, releasedAt: Double?
    // When talking ended and what finished the words (the recogniser, its 2.5 s cap): sent with them, for timing.
    private var finishedAt = 0.0, endedVia = ""
    private var blocked = false, prevChord = false, authorizing = false, reportEmpty = false, failed = false
    // The chord last read as pressed (talk or highlight), and whether this take is a highlight (it draws).
    private var prevPressed: Chord?
    private var highlighting = false
    // This Live highlight hold sent live_open: a shortcut caught later sends live_cancel, so that call is hung up.
    private var liveOpened = false
    // The keys already reading down when the chord went down: they can't be part of its shortcut (isShortcut).
    private var heldAtArm = Set<CGKeyCode>()
    private var engine: AVAudioEngine?
    // Kept across sessions (same mic, usually), so later takes start at the right boost.
    private let autoGain = AutoGain()
    private var rec: Recognizer?
    private var best = ""
    private var finishTimer: Timer?
    private let feed = Feed()
    private var configObserver: NSObjectProtocol?
    // Wake word: on in settings; held off while Jarvis answers and speaks; resting just after a take.
    private var wakeOn = false
    var wakeHold = false {
        didSet { if wakeOn && wakeHold != oldValue { wakeLog(wakeHold ? "paused while Jarvis answers" : "resumed") } }
    }
    // {"cmd":"pause"}: the mic is paused (the app's pause shortcut, or silence): no wake word, no chord, no auto-listen.
    private(set) var micPaused = false
    private var wakeLoud = 0.0, wakeLevelAt = 0.0 // seconds loud enough to be speech in this wake window
    private var wakeCooldownUntil = 0.0, wakeRetryAt = 0.0, wakeAt = 0.0
    // What stopped wake listening lately: its mic opened again at once (mayReopenWake), or it waited (backOffWake). Both
    // start over at wakeCalmAt, and at whatever says the trouble is over (wakeFresh).
    private var wakeReopens = 0, wakeDrops = 0, wakeMutes = 0, wakeCalmAt = 0.0 // wakeMutes: the waits for a mic that sent nothing
    private var wakeDeaf = 0.0, wakeTickAt = 0.0 // seconds wake listening has gone without a sound from its open mic
    private var engineRestarted = false // this engine was restarted once after a device change
    private var takeRestarts = 0 // times this take's mic was opened again after a device change
    private var changeSettle: DispatchWorkItem? // the reopening after a device change, waiting for the changes to end
    private var micWatch = 0 // the watchdog armed last (watchSilence): an earlier one does nothing
    // This start's mics that opened but sent no sound (watchSilence; never tried again in it) and every mic it tried.
    private var silentMics: [AudioDeviceID?] = [], triedMics: [String] = []
    private var silentReported = false // wake listening said mic_silent already (once, until a mic sends sound)
    // The mic the open engine listens on (nil: the default input). With the wake word on, the engine stays open between
    // takes: closing and reopening it reconfigures the audio devices, which briefly drops what's playing.
    private var engineDevice: AudioDeviceID?
    private var wakeText = "", woke = false, wakeMiss: String?
    private var greetedAt = -10.0 // when a window that heard only a greeting ended: "Ei", a pause, "Balu"
    private var wakeWords = 0 // how many words the wake phrase took, in the take it started
    private var useAnalyzer: Bool { if #available(macOS 26, *) { return SpeechTranscriber.isAvailable } else { return false } }

    // The speech language for takes: "auto" follows the Mac's language list; otherwise a locale id such as "ar-SA" ({"cmd":"lang"}).
    var speechLang = "auto"
    // Whether SpeechAnalyzer has speechLang (macOS 26+); nil until checked. Only read while speechLang is explicit.
    private var langOnAnalyzer: Bool?
    // The speech language wake listening can use (wakeSpeaks); until it is speechLang, wake listening stays automatic.
    private var wakeLang = ""

    /// Which recogniser a take uses. Wake listening follows the same language once it's ready on this Mac (it used to
    /// follow the Mac's own, so "Ei Balu" was heard in English on a Mac in English). An explicit speech language goes to SpeechAnalyzer when it has it, else to SFSpeechRecognizer with that exact locale. The automatic
    /// choice has a nil locale, which keeps each recogniser's own default.
    func takeEngine() -> (analyzer: Bool, locale: Locale?) {
        let automatic = (analyzer: useAnalyzer, locale: nil as Locale?)
        guard speechLang != "auto" else { return automatic }
        if phase == .wake {
            guard wakeLang == speechLang else { return automatic }
            return (useAnalyzer, useAnalyzer ? Locale(identifier: speechLang) : legacyLocale(for: speechLang))
        }
        if langOnAnalyzer == true { return (true, Locale(identifier: speechLang)) }
        if langOnAnalyzer == false, let loc = legacyLocale(for: speechLang) { return (false, loc) }
        return automatic
    }

    /// {"cmd":"lang"}: sets the speech language ("auto" or "" = the Mac's own languages) and tells the app which engine has it.
    func setSpeechLang(_ id: String) {
        let trimmed = id.trimmingCharacters(in: .whitespaces)
        speechLang = trimmed.isEmpty ? "auto" : trimmed
        langOnAnalyzer = nil
        let asked = speechLang
        guard asked != "auto" else { return resolveLang() }
        if #available(macOS 26, *), SpeechTranscriber.isAvailable {
            let want = Locale(identifier: asked)
            Task {
                let ok = await SpeechTranscriber.supportedLocale(equivalentTo: want) != nil
                DispatchQueue.main.async {
                    guard self.speechLang == asked else { return } // changed again while this was checked
                    self.langOnAnalyzer = ok
                    if ok {
                        let ready = AnalyzerRecognizer.prepare(locale: want) // fetch the model now, not on the first take
                        Task { if (try? await ready.value) != nil { DispatchQueue.main.async { self.wakeSpeaks(asked) } } }
                    }
                    self.resolveLang()
                }
            }
        } else {
            langOnAnalyzer = false
            resolveLang()
            // Wake listening hears everything, so never through Apple's servers.
            if let loc = legacyLocale(for: asked), SFSpeechRecognizer(locale: loc)?.supportsOnDeviceRecognition == true { wakeSpeaks(asked) }
        }
    }

    /// The speech language works on this Mac: wake listening uses it from now on.
    private func wakeSpeaks(_ lang: String) {
        guard speechLang == lang, wakeLang != lang else { return }
        wakeLang = lang
        wakeLog("listens in \(lang)")
        if phase == .wake { recycleWake(uptime()) }
    }

    // Logs and tells the app which engine the current speech language uses, and whether that engine sends audio to Apple.
    private func resolveLang() {
        let id = speechLang
        var engine = "none"
        var locale: Locale?
        if id == "auto" {
            engine = useAnalyzer ? "analyzer" : "sfspeech"
        } else if langOnAnalyzer == true {
            engine = "analyzer"
        } else if let loc = legacyLocale(for: id) {
            engine = "sfspeech"
            locale = loc
        } else {
            log("speech language \(id) isn't offered by either recogniser; using automatic")
        }
        var online = false
        if engine == "sfspeech" {
            let rec = SFSpeechRecognizer(locale: locale ?? legacySpeechLocale() ?? Locale(identifier: "en-US"))
            online = rec?.supportsOnDeviceRecognition != true
        }
        log("speech language \(id): \(engine)")
        emit(["type": "lang", "id": id, "engine": engine, "online": online])
    }

    init() {
        // Resolve the locale and fetch the model up front so the first ⌃⌥ is instant.
        if #available(macOS 26, *), SpeechTranscriber.isAvailable { _ = AnalyzerRecognizer.prepare() }
    }

    // The talk chord: any two of ⌃ ⌥ ⌘ ⇧ (default ⌃⌥). Set with --chord or {"cmd":"chord"}.
    private static let allMods: CGEventFlags = [.maskControl, .maskAlternate, .maskCommand, .maskShift]
    private var chordMask: CGEventFlags = [.maskControl, .maskAlternate]
    static func mask(_ names: [String]) -> CGEventFlags? {
        var m: CGEventFlags = []
        for n in names {
            switch n.lowercased() {
            case "control", "ctrl": m.insert(.maskControl)
            case "option", "alt": m.insert(.maskAlternate)
            case "command", "cmd": m.insert(.maskCommand)
            case "shift": m.insert(.maskShift)
            default: return nil
            }
        }
        return names.count == 2 && m.rawValue.nonzeroBitCount == 2 ? m : nil
    }
    func setChord(_ names: [String]) {
        guard let m = Self.mask(names) else { return log("ignored chord \(names)") }
        if phase == .wake { stopWake() } else if phase != .idle { cancel() }
        chordMask = m; blocked = true
        if highlightMask == m { highlightMask = nil; log("highlight chord off: it was the new talk chord") }
        log("talk chord: \(names.joined(separator: "+"))")
    }

    // The highlight chord: held to circle part of the screen (default ⌃⌘), never the talk chord; nil is off.
    // Set with --highlight or {"cmd":"highlight"} (an empty list or "off" switches it off).
    enum Chord { case talk, highlight }
    private var highlightMask: CGEventFlags? = [.maskControl, .maskCommand]
    static func highlightMask(_ names: [String], talk: CGEventFlags) -> CGEventFlags? {
        guard let m = mask(names), m != talk else { return nil }
        return m
    }
    func setHighlight(_ names: [String]) {
        let m = Self.highlightMask(names, talk: chordMask)
        if m != highlightMask, highlighting, phase != .idle { cancel() }
        highlightMask = m; blocked = true
        log(m == nil ? "highlight chord off" : "highlight chord: \(names.joined(separator: "+"))")
    }
    /// Which chord the modifier keys are, exactly (an extra modifier makes it neither).
    static func pressed(_ f: CGEventFlags, talk: CGEventFlags, highlight: CGEventFlags?) -> Chord? {
        if f == talk { return .talk }
        if let h = highlight, f == h { return .highlight }
        return nil
    }
    /// The drawing layer is on only while the highlight chord is held for its take; the talk chord never draws.
    static func inks(highlight: Bool, phase: Phase) -> Bool { highlight && (phase == .armed || phase == .holding) }
    enum HighlightRelease { case look, clear, finish }
    /// Letting go of the highlight chord. Live: a closed circle is a look at that area (the call opened at the hold
    /// stays); no circle just clears the ink and leaves the call as it is. Classic: the take finishes either way (the
    /// words, if any, are still coming in; highlightEnd decides once they have).
    static func highlightRelease(live: Bool, circled: Bool) -> HighlightRelease { live ? (circled ? .look : .clear) : .finish }
    enum HighlightEnd { case send, listen, quiet }
    /// A Classic highlight take once its words are in: words go out (with the circled area, if any); a circle with no
    /// words yet keeps listening hands-free for the question (the app asks by typing after 12 s); neither is dropped
    /// quietly (no "I didn't hear you" for a highlight that was let go).
    static func highlightEnd(words: Bool, circled: Bool) -> HighlightEnd { words ? .send : circled ? .listen : .quiet }

    private static let modifierKeys: Set<CGKeyCode> = [0x36, 0x37, 0x38, 0x39, 0x3A, 0x3B, 0x3C, 0x3D, 0x3E, 0x3F]
    private static let tapLimit = 0.25
    // A release must last this long to count, so one glitchy frame of key state can't end a session.
    private static let releaseDebounce = 0.09
    private static let pauseEnds = 1.5
    private static let wordsEnd = 2.5 // hands-free: no new words for this long ends it, even with background sound
    private static let maxSession = 60.0
    private static let wakeRecycle = 30.0 // a fresh wake recogniser this often, so memory stays bounded
    private static let wakePause = 1.2 // words stopped this long without the phrase: start fresh for the next thing said
    private static let greetingKept = 3.0 // how long after "Ei" alone the name still counts
    private static let wakeCooldown = 2.0

    var engineName: String { useAnalyzer ? "speechanalyzer" : "sfspeech" }

    // ---------- hotkey ----------

    private func keysDown() -> Set<CGKeyCode> {
        Set((CGKeyCode(0) ..< 0x80).filter { !Self.modifierKeys.contains($0) && CGEventSource.keyState(.combinedSessionState, key: $0) })
    }

    /// At the chord's first moment: an extra ⇧ or ⌘, or a key pressed since the chord went down, makes it a shortcut
    /// (⌃⌥S), not a talk. A key that already read as down then doesn't count: macOS can report a key as held that
    /// isn't (seen: one key code reading down at almost every press, which a real press of it didn't clear), and that
    /// turned nearly every talk into a "shortcut".
    static func isShortcut(extra: Bool, heldAtArm: Set<CGKeyCode>, now: Set<CGKeyCode>) -> Bool {
        extra || !now.subtracting(heldAtArm).isEmpty
    }
    /// A highlight is a shortcut on the same terms, and also when a mouse button is down with it (a ⌃⌘-click or drag):
    /// the ink follows the cursor and never needs the button.
    static func highlightShortcut(extra: Bool, heldAtArm: Set<CGKeyCode>, now: Set<CGKeyCode>, mouse: Bool) -> Bool {
        mouse || isShortcut(extra: extra, heldAtArm: heldAtArm, now: now)
    }
    /// When the chord is checked for a shortcut: a talk only at its first moment (armed); a highlight for its whole hold,
    /// since ⌃⌘ starts many macOS shortcuts and a slow ⌃⌘Q or ⌃⌘F is still one.
    static func checksShortcut(highlight: Bool, phase: Phase) -> Bool { phase == .armed || (highlight && phase == .holding) }
    /// Whether the mic opens at the press: a talk's does, so the first word isn't lost; a highlight's waits until it's
    /// clearly a hold, so a ⌃⌘ shortcut never opens and closes the audio engine (which drops what's playing).
    static func micAtArm(highlight: Bool) -> Bool { !highlight }
    private static func mouseDown() -> Bool {
        CGEventSource.buttonState(.combinedSessionState, button: .left) || CGEventSource.buttonState(.combinedSessionState, button: .right)
    }

    // ---------- Live mode ----------
    // {"cmd":"live_mode"}: the chord's tap is reported as {"type":"live_toggle"} (the app opens or hangs up the call)
    // instead of starting a take, so there's no pause that ends a turn and no muted output. The wake word, when on, is
    // listened for only while no call has the mic, and reported as {"type":"live_wake"} (the app opens a call).
    // {"cmd":"live_capture"}: the open call's mic stream (livemic.swift).
    private(set) var liveMode = false
    private let liveMic = LiveMic()

    func setLiveMode(_ on: Bool) {
        guard on != liveMode else { return }
        if phase == .wake { stopWake() } else if phase != .idle { cancel() }
        if !on { setLiveCapture(false) }
        liveMode = on
        if on { stopAudio(close: true) }
        log("live mode \(on ? "on" : "off")")
    }

    private var liveWanted = false // the call still wants its mic (an answer to the prompt can come after a hang-up)

    func setLiveCapture(_ on: Bool) {
        liveWanted = on
        if !on { wakeFresh(); return liveMic.stop() }
        guard liveMode else { return log("live capture refused: not in live mode") }
        if phase == .wake { stopWake() }
        switch LiveMic.access(AVCaptureDevice.authorizationStatus(for: .audio)) {
        case .open: openLiveMic()
        case .refused: emit(["type": "error", "code": "live_mic", "reason": "permission"])
        case .ask:
            log("live mic: asking for the microphone")
            AVCaptureDevice.requestAccess(for: .audio) { ok in
                DispatchQueue.main.async {
                    guard self.liveWanted, self.liveMode else { return }
                    if ok { self.openLiveMic() } else { emit(["type": "error", "code": "live_mic", "reason": "permission"]) }
                }
            }
        }
    }

    private func openLiveMic() {
        if let problem = liveMic.start() { emit(["type": "error", "code": "live_mic", "reason": "failed", "message": problem]) }
    }

    let ink = Ink()
    let wave = Wave()
    let buddy = Buddy()

    // ---------- clicks under a drawing ----------
    // Only while the sidekick has a drawing on a window (it says so): each click on another app is reported, with
    // whether it's on something that does something, so the drawing goes with the screen it was about. A global
    // monitor, not the button state, so a tap-to-click (shorter than a frame) isn't missed.
    private var clickMonitor: Any?
    private let clickQueue = DispatchQueue(label: "jarvis.voice.clicks")
    var watchClicks = false {
        didSet {
            guard watchClicks != oldValue else { return }
            if watchClicks { clickMonitor = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown]) { [weak self] e in self?.clicked(count: e.clickCount) } }
            else if let m = clickMonitor { NSEvent.removeMonitor(m); clickMonitor = nil }
        }
    }
    private func clicked(count: Int) {
        let m = NSEvent.mouseLocation, top = NSScreen.screens.first?.frame.maxY ?? 0, p = CGPoint(x: m.x, y: top - m.y)
        clickQueue.async {
            guard let hit = ClickTarget.at(p) else { return }
            let acts = ClickTarget.acts(roles: hit.roles, count: count)
            DispatchQueue.main.async { emit(["type": "click", "x": Int(p.x.rounded()), "y": Int(p.y.rounded()), "role": hit.roles.first ?? "", "app": hit.app, "acts": acts]) }
        }
    }

    func tick() {
        // Drawing follows the keys: only while the highlight chord is down for its take.
        defer { ink.setArmed(Self.inks(highlight: highlighting, phase: phase)); ink.follow(); wave.tick(); buddy.tick() }
        let now = uptime()
        let f = CGEventSource.flagsState(.combinedSessionState).intersection(Self.allMods)
        let pressed = Self.pressed(f, talk: chordMask, highlight: highlightMask)
        // A chord newly pressed (not one still held from a shortcut or a take that was dropped).
        let started = pressed != nil && pressed != prevPressed && !blocked ? pressed : nil
        defer { prevPressed = pressed }
        // The chord this take listens to: the one that started it.
        let mask = highlighting ? (highlightMask ?? chordMask) : chordMask
        let held = f.intersection(mask)
        let down = held == mask // once talking, a stray extra modifier doesn't count as letting go
        let extra = !f.subtracting(mask).isEmpty
        let chord = pressed == .talk
        defer { prevChord = chord }
        if f.intersection(chordMask.union(highlightMask ?? [])).isEmpty { blocked = false }

        // Debounced release: true only once ⌃⌥ has been up for releaseDebounce.
        let released: Bool = {
            if down { releasedAt = nil; return false }
            if releasedAt == nil { releasedAt = now }
            return now - (releasedAt ?? now) >= Self.releaseDebounce
        }()

        // A highlight is checked for a shortcut for its whole hold (checksShortcut); a talk only while armed.
        if down && Self.checksShortcut(highlight: highlighting, phase: phase) {
            let keys = keysDown()
            let shortcut = highlighting
                ? Self.highlightShortcut(extra: extra, heldAtArm: heldAtArm, now: keys, mouse: Self.mouseDown())
                : Self.isShortcut(extra: extra, heldAtArm: heldAtArm, now: keys)
            if shortcut { dropShortcut(); return }
        }

        // Paused: the chords and the wake word are ignored until the app unpauses (a take is never started here).
        // A talk chord newly pressed is told to the app once (started is only set on the press), so it can say how to resume.
        if micPaused && started == .talk { emit(["type": "paused_press"]) }
        if micPaused {
            if phase == .wake { stopWake() }
            return
        }

        switch phase {
        case .idle:
            if let c = started { arm(now, highlight: c == .highlight) }
            else if wakeAllowed(now) { startWake(now) }
        case .wake:
            if let c = started { stopWake(); arm(now, highlight: c == .highlight); return }
            if !wakeOn || wakeHold { stopWake(); return } // while Jarvis answers, the mic stays open but unheard
            let paused = !wakeText.isEmpty && now - heardAt > Self.wakePause && now - voiceAt > Self.wakePause / 2
            // The 30 s refresh waits for a quiet moment, so it can't split "Hey" from "Balu".
            let quiet = now - voiceAt > Self.wakePause / 2 && now - heardAt > Self.wakePause
            if paused, let rest = WakeWord.ended(wakeText) { return wokenBy(wakeText, rest: rest, distance: 0) }
            if paused || (now - wakeAt > Self.wakeRecycle && quiet) || now - wakeAt > Self.wakeRecycle * 2 { recycleWake(now) }
            watchWake(now)
        case .armed:
            // A shortcut (⌃⌥ plus a key pressed since, an extra ⇧ or ⌘) was already caught above.
            if highlighting {
                if released { releaseHighlight(now); return }
                // Clearly a hold, not a shortcut: Live opens the call now so it hears what's said while circling.
                if down && now - chordAt >= Self.tapLimit {
                    phase = .holding
                    if liveMode { liveOpened = true; emit(["type": "live_open"]) } else { showListening("hold", now) }
                }
                return
            }
            if liveMode {
                // A shortcut (⌃⌥A) was already caught above, so a release here is a tap that opens or hangs up the call;
                // holding just waits for the release. The talk chord never draws.
                if released { phase = .idle; emit(["type": "live_toggle"]) }
                return
            }
            if released { phase = .handsFree; showListening("handsfree", now); return }
            if down && now - chordAt >= Self.tapLimit { phase = .holding; showListening("hold", now) }
        case .holding:
            if released { if highlighting { releaseHighlight(now) } else { end("released"); finish() }; return }
            if !liveMode && now - listenAt > Self.maxSession { end("max length"); finish() }
        case .handsFree:
            // Pressing again switches to push-to-talk; letting go then sends.
            if chord && !prevChord && !blocked { phase = .holding; releasedAt = nil; return }
            let quiet = now - max(heardAt, voiceAt)
            // Steady sound in the room (a fan, music) keeps the level up, so words that stopped coming end it too.
            if !best.isEmpty && (quiet > Self.pauseEnds || now - heardAt > Self.wordsEnd) { end(quiet > Self.pauseEnds ? "pause" : "no new words"); finish() }
            else if best.isEmpty && now - listenAt > nothingWait { end("nothing heard"); cancel() }
            else if now - listenAt > Self.maxSession { end("max length"); finish() }
        case .finishing:
            break
        }
    }

    /// The highlight chord was let go (highlightRelease). Live: the circle goes into the call as a look, or the ink
    /// clears; Classic: the take finishes, and finalize sends the words with the circle or keeps listening.
    private func releaseHighlight(_ now: Double) {
        if !liveMode { end("highlight released"); finish(); return }
        phase = .idle; highlighting = false; liveOpened = false
        switch Self.highlightRelease(live: true, circled: ink.capture()) {
        case .look: ink.take { area in if let area { emit(["type": "live_look", "area": area]) } }
        case .clear, .finish: ink.clear()
        }
    }

    /// The chord was part of a shortcut (⌃⌥S, ⌃⌘Q, a ⌃⌘-click): drop the take, and hang up a call this hold opened.
    private func dropShortcut() {
        log("not a \(highlighting ? "highlight" : "talk"): the chord was part of a shortcut")
        if liveOpened { emit(["type": "live_cancel"]) }
        cancel(); blocked = true
    }

    private func end(_ why: String) { log("session end: \(why) after \(String(format: "%.1f", uptime() - listenAt))s, mic boost \(String(format: "%.1f", autoGain.gain))x") }

    // ---------- session ----------

    private func arm(_ now: Double, highlight: Bool = false) {
        phase = .armed
        highlighting = highlight
        nothingWait = 8
        chordAt = now
        heldAtArm = keysDown()
        if !heldAtArm.isEmpty { log("chord: keys already down don't count toward a shortcut: \(heldAtArm.sorted())") }
        best = ""
        woke = false
        // The drawing layer first (highlight only): starting the mic below holds this thread for a moment (longer
        // with Bluetooth), and a drag begun in that moment would otherwise land in the app underneath.
        if highlight { ink.setArmed(true) }
        // JARVIS_VOICE_DRYRUN_TEXT: what a dry run "hears", to test what goes out with the words (like pen marks).
        if dryRun { best = ProcessInfo.processInfo.environment["JARVIS_VOICE_DRYRUN_TEXT"] ?? ""; return }
        if liveMode { return } // the call's mic is opened by live_capture, not by the chord
        // Already allowed: start the mic now so the first word isn't lost. Otherwise wait until
        // the press is clearly a talk (hold or tap), so shortcuts like ⌃⌥S never trigger a prompt.
        if authorized() && Self.micAtArm(highlight: highlight) { startAudio(device: InputDevice.picked()) }
    }

    // Whether the recogniser needs Speech Recognition permission: a take's (its speech language decides), or the wake word's.
    private func needsSpeechPermission(wake: Bool = false) -> Bool { wake ? !useAnalyzer : !takeEngine().analyzer }

    private func authorized(wake: Bool = false) -> Bool {
        LiveTest.url != nil || AVCaptureDevice.authorizationStatus(for: .audio) == .authorized && (!needsSpeechPermission(wake: wake) || SFSpeechRecognizer.authorizationStatus() == .authorized)
    }

    private func showListening(_ mode: String, _ now: Double) {
        listenAt = now; heardAt = now; voiceAt = now
        if !dryRun && rec == nil {
            ensureAuthorized { [weak self] in
                guard let self, self.phase == .holding || self.phase == .handsFree, self.rec == nil else { return }
                self.startAudio(device: InputDevice.picked())
            }
        }
        if !dryRun { OutputMute.begin() }
        wave.show()
        // wave: the cursor shows the listening, so the app shows no listening bubble.
        emit(["type": "state", "state": "listening", "mode": mode, "wave": true])
        if !best.isEmpty { emit(["type": "partial", "text": best]) }
    }

    private func finish() {
        guard phase == .armed || phase == .holding || phase == .handsFree else { return }
        let shown = phase != .armed
        reportEmpty = shown && !failed
        phase = .finishing
        finishedAt = uptime(); endedVia = "recognizer"
        wave.think()
        wave.setHidden(true)
        ink.capture { [weak self] in self?.wave.setHidden(false) }
        if shown { emit(["type": "state", "state": "processing"]) }
        guard let r = rec, !failed else { stopAudio(); endedVia = "failed"; finalize(); return }
        // Keep the mic open a moment after release so a word said while letting go isn't clipped.
        let tail = Timer(timeInterval: 0.3, repeats: false) { [weak self] _ in
            guard let self, self.phase == .finishing, self.rec === r else { return }
            self.stopAudio()
            r.end()
            let t = Timer(timeInterval: 2.5, repeats: false) { [weak self] _ in self?.endedVia = "cap"; self?.finalize() }
            RunLoop.main.add(t, forMode: .common)
            self.finishTimer = t
        }
        RunLoop.main.add(tail, forMode: .common)
        finishTimer = tail
    }

    private func finalize() {
        guard phase == .finishing else { return }
        // An error or final result can land before the tail timer fires; its stop must still happen.
        stopAudio()
        finishTimer?.invalidate(); finishTimer = nil
        rec?.cancel(); rec = nil
        phase = .idle
        woke = false; wakeCooldownUntil = uptime() + Self.wakeCooldown
        let text = best.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.isEmpty { wave.hide() } else { wave.awaitAnswer() }
        let empty = text.isEmpty && reportEmpty, spoke = voiceAt > listenAt + 0.05
        reportEmpty = false
        let highlight = highlighting
        highlighting = false
        if highlight && text.isEmpty {
            // A highlight with nothing said yet: the circled area goes to the app, which keeps listening for the
            // question (then asks by typing); with no circle either, it was let go and is dropped quietly.
            ink.take { area in
                switch Self.highlightEnd(words: false, circled: area != nil) {
                case .listen: log("highlight: circled, nothing said yet"); emit(["type": "highlight", "area": area ?? [:]])
                case .send, .quiet: break
                }
                emit(["type": "state", "state": "idle"])
            }
            return
        }
        let rest = {
            emit(["type": "state", "state": "idle"])
            // Listened but got no words: say so instead of closing silently.
            if empty { emit(["type": "error", "code": "nothing_heard", "spoke": spoke]) }
        }
        if text.isEmpty {
            // Circled something but said nothing: drop it quietly and just go (no "I didn't hear you").
            ink.take { area in
                guard let file = area?["file"] as? String else { return rest() }
                try? FileManager.default.removeItem(atPath: file)
                log("nothing said, dropped the circled area")
                emit(["type": "state", "state": "idle"])
            }
            return
        }
        // What was marked on screen while talking rides along with the words.
        ink.take { area in
            var msg: [String: Any] = ["type": "final", "text": text, "ms": Int(((uptime() - self.finishedAt) * 1000).rounded()), "via": self.endedVia]
            if let area { msg["area"] = area }
            log("sent what was said\(area == nil ? "" : ", with the circled area")")
            emit(msg)
            rest()
        }
    }

    private func cancel() {
        stopAudio()
        rec?.cancel(); rec = nil
        finishTimer?.invalidate(); finishTimer = nil
        phase = .idle
        highlighting = false; liveOpened = false
        woke = false; wakeCooldownUntil = uptime() + Self.wakeCooldown
        reportEmpty = false
        ink.clear()
        wave.hide()
        emit(["type": "state", "state": "idle", "cancelled": true])
    }

    /// The shell saw ⌃⌥S: that ⌃⌥ was a shortcut, not a request to talk.
    /// Start listening hands-free without a key press (after an area snap). Ends on a pause or a tap.
    func listenNow(wait: Double? = nil) {
        if phase == .wake { stopWake() }
        guard phase == .idle, !liveMode, !micPaused else { return }
        arm(uptime())
        nothingWait = min(15, max(3, wait ?? 8))
        phase = .handsFree
        blocked = true // the snap shortcut's keys may still be held: don't read them as a tap
        showListening("handsfree", uptime())
    }

    func externalCancel() {
        if phase == .armed || phase == .holding || phase == .handsFree { cancel() }
        blocked = true
    }

    /// {"cmd":"pause"}: on stops wake listening and closes the mic; a take under way is dropped. Off: the wake word and
    /// the chords work again as configured. Either way a chord still held (the pause shortcut is ⌃⌥M) isn't a talk.
    func setPaused(_ on: Bool) {
        blocked = true
        guard on != micPaused else { return }
        micPaused = on
        log("mic \(on ? "paused" : "resumed")")
        guard on else { return wakeFresh() }
        if phase == .wake { stopWake() } else if phase == .armed || phase == .holding || phase == .handsFree { cancel() }
        if phase == .idle { stopAudio(close: true) }
    }

    // ---------- wake word ----------

    func setWake(_ on: Bool) {
        guard on != wakeOn else { return }
        wakeOn = on
        if on { wakeFresh() }
        log("wake word \(on ? "on" : "off")")
        if !on { stopWake(); if phase == .idle { stopAudio(close: true) } }
    }

    // Never asks for permission: wake listening starts only once talking has been allowed.
    private func wakeAllowed(_ now: Double) -> Bool {
        wakeOn && !wakeHold && !micPaused && !dryRun && !(liveMode && liveWanted) && now >= wakeCooldownUntil && now >= wakeRetryAt && authorized(wake: true)
    }

    private func startWake(_ now: Double) {
        phase = .wake
        wakeDeaf = 0; wakeTickAt = now
        best = ""; wakeText = ""; wakeMiss = nil; woke = false; wakeLoud = 0; greetedAt = -10
        wakeAt = now; heardAt = now; voiceAt = now
        let device = InputDevice.forListening()
        startAudio(device: device)
        if phase == .wake { wakeLog("listening\(device == nil ? "" : InputDevice.picked() != nil ? " on the picked mic" : " on the built-in mic (the default input is Bluetooth)")") }
    }

    /// Another mic was picked: wake listening, or a mic kept open between takes, starts again on it next time; an
    /// open Live call's mic moves to it now.
    func micChanged() {
        wakeFresh()
        if phase == .wake { stopWake() }
        if phase == .idle { stopAudio(close: true) }
        if liveMic.running { log("live mic: reopening on the newly picked mic"); liveMic.stop(); openLiveMic() }
    }

    // ---------- following the system's default input ----------
    // Automatic (no mic picked) follows the default input as it changes: AirPods connecting, or another input chosen in
    // System Settings > Sound, reopen the open mic on it with nothing to touch. CoreAudio reports it on the main queue;
    // a headset switching to call quality reports several changes in a row, so it settles for 0.5 s first.
    private var lastDefaultInput = InputDevice.current()
    private var defaultSettle: DispatchWorkItem?

    func followDefaultInput() {
        let changed: AudioObjectPropertyListenerBlock = { [weak self] _, _ in InputDevice.logMoves(); self?.defaultInputMoved() }
        InputDevice.logMoves(first: true)
        for sel in [kAudioHardwarePropertyDefaultInputDevice, kAudioHardwarePropertyDevices] {
            var a = AudioObjectPropertyAddress(mSelector: sel, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
            let status = AudioObjectAddPropertyListenerBlock(AudioObjectID(kAudioObjectSystemObject), &a, DispatchQueue.main, changed)
            if status != noErr { log("mic: can't follow the default input (\(status))") }
        }
    }

    private func defaultInputMoved() {
        defaultSettle?.cancel()
        ClosedEngines.changed()
        liveMic.holdOff() // the call's own reopening waits with this one
        let work = DispatchWorkItem { [weak self] in self?.defaultSettle = nil; self?.defaultInputSettled() }
        defaultSettle = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5, execute: work)
    }

    private func defaultInputSettled() {
        emit(InputDevice.list()) // the panel's picker: the mics and what automatic uses now
        let now = InputDevice.current()
        guard now != lastDefaultInput else { return }
        lastDefaultInput = now
        wakeFresh()
        log("mic: the default input is now \(InputDevice.label(nil))")
        guard InputDevice.picked() == nil else { return } // a picked mic stays put
        if liveMic.running, liveMic.mic != now { log("live mic: reopening on the new default input"); liveMic.stop(); openLiveMic() }
        // Wake listening, or a mic kept open between takes, on the old default: closed, and wake listening starts again
        // at once on its mic (the built-in one while the default is Bluetooth). A take in progress keeps its mic.
        if phase == .wake || phase == .idle, engine != nil, engineDevice == nil || engineDevice != InputDevice.forListening() {
            if phase == .wake { stopWake() }
            stopAudio(close: true)
        }
    }

    // Wake listening that stops soon after starting, again and again, waits longer each time, so a mic that keeps
    // reporting changes doesn't interrupt what's playing every few seconds. Never long: "Ei Balu" goes unheard meanwhile.
    // Only a mic that opens and sends nothing (mute: the lid closed, a mute switch) goes on to the last two waits: it can
    // stay so for hours, and each try may interrupt the music.
    private static let wakeWaits = [1.0, 2, 5, 10], muteWaits = [1.0, 2, 5, 10, 30, 60], wakeCalm = 20.0, wakeReopenMax = 3
    private func backOffWake(_ now: Double, mute: Bool = false) {
        if now >= wakeCalmAt { wakeFresh() }
        wakeDrops += 1
        if mute { wakeMutes += 1 }
        let most = mute ? max(Self.wakeWaits.count, min(wakeMutes, Self.muteWaits.count)) : Self.wakeWaits.count
        let wait = Self.muteWaits[min(wakeDrops, most) - 1]
        wakeRetryAt = now + wait
        wakeCalmAt = wakeRetryAt + Self.wakeCalm
        // The longest wait is said once.
        if mute ? wakeMutes <= Self.muteWaits.count : wakeDrops <= Self.wakeWaits.count { wakeLog("next try in \(Int(wait)) s") }
    }

    /// Whether wake listening may open its mic again at once: the devices changing is no failure (a call's own closed
    /// engine moves them, seconds after it ends). A few times in wakeCalm; more is a mic that won't settle (backOffWake).
    private func mayReopenWake(_ now: Double) -> Bool {
        if now >= wakeCalmAt { wakeFresh() }
        if wakeReopens == 0 && wakeDrops == 0 { wakeCalmAt = now + Self.wakeCalm }
        guard wakeDrops == 0, wakeReopens < Self.wakeReopenMax else { return false }
        wakeReopens += 1
        return true
    }

    /// Wake listening has a clean slate and no wait: the only place that forgets what went wrong. The phrase was heard, a
    /// call ended, listening was resumed or switched on, the mic is another one, or all went well for wakeCalm.
    private func wakeFresh() { wakeReopens = 0; wakeDrops = 0; wakeMutes = 0; wakeCalmAt = 0; wakeRetryAt = 0 }

    /// Listening, but nothing reaches it: an open mic always hears some room noise, so with none for this long (its engine
    /// stopped or went mute and nothing said so) a new one opens. Not while the devices are changing: that ends in a
    /// reopening of its own.
    private static let wakeDeafMax = 2.0
    private func watchWake(_ now: Double) {
        guard phase == .wake, LiveTest.url == nil else { return }
        wakeDeaf += min(0.1, max(0, now - wakeTickAt)) // a stalled or sleeping Mac isn't a mute mic
        wakeTickAt = now
        guard wakeDeaf > Self.wakeDeafMax, changeSettle == nil, defaultSettle == nil else { return }
        wakeLog("no sound from the open mic for \(Int(Self.wakeDeafMax)) s: opening it again")
        stopWake()
        stopAudio(close: true)
        if mayReopenWake(now) { startWake(now) } else { backOffWake(now, mute: true) }
    }

    private func stopWake() {
        guard phase == .wake else { return }
        logNearMiss()
        stopAudio()
        rec?.cancel(); rec = nil
        phase = .idle
        best = ""; wakeText = ""
    }

    // A fresh recogniser on the open mic: after a pause with no phrase (so it must start what's said next), or every 30 s.
    private func recycleWake(_ now: Double) {
        logNearMiss()
        if WakeWord.isGreeting(wakeText) { greetedAt = now }
        feed.set(nil)
        rec?.cancel(); rec = nil
        guard let r = makeRecognizer() else { stopWake(); return backOffWake(now) }
        rec = r; feed.set(r)
        wakeAt = now; heardAt = now; wakeText = ""
    }

    // Only how close it came, never what was said.
    private func logNearMiss() {
        // How a window ended, never what was said: a near try, other words, or sound the recogniser made no words of.
        if let m = wakeMiss { wakeLog("missed (\(m))") }
        else if !wakeText.isEmpty { wakeLog("heard \(WakeWord.tokens(wakeText).count) words, not the phrase") }
        else if wakeLoud >= 0.5 { wakeLog("heard sound for \(String(format: "%.1f", wakeLoud)) s, but no words came back") }
        wakeMiss = nil; wakeLoud = 0
    }

    private func heardWhileWaiting(_ text: String) {
        guard text != wakeText else { return }
        let now = uptime()
        wakeText = text; heardAt = now
        let (rest, d, miss) = WakeWord.scan(text)
        let late = now - greetedAt < Self.greetingKept ? WakeWord.match("Ei \(text)") : nil
        guard let rest = rest ?? late else { if let miss { wakeMiss = miss }; return }
        wokenBy(text, rest: rest, distance: d ?? 0)
    }

    /// The phrase was heard in text; rest is what followed it.
    private func wokenBy(_ text: String, rest: String, distance: Int) {
        let now = uptime()
        wakeLog("heard the phrase (distance \(distance))")
        wakeFresh()
        wakeMiss = nil; wakeText = ""; wakeLoud = 0
        // Live mode: no take; the app opens a call (as a tap would), and the call's mic takes over.
        if liveMode { stopWake(); wakeCooldownUntil = now + Self.wakeCooldown; emit(["type": "live_wake"]); return }
        // Same mic, same recogniser: what follows the phrase is already the start of the take.
        woke = true
        wakeWords = max(0, WakeWord.tokens(text).count - WakeWord.tokens(rest).count)
        phase = .handsFree
        chordAt = now
        best = rest
        showListening("wake", now)
    }

    // ---------- permissions ----------

    private func ensureAuthorized(_ then: @escaping () -> Void) {
        let mic = AVCaptureDevice.authorizationStatus(for: .audio)
        let speech = SFSpeechRecognizer.authorizationStatus()
        let needsSpeech = needsSpeechPermission()
        if mic == .authorized && (!needsSpeech || speech == .authorized) { then(); return }
        if mic == .denied || mic == .restricted { return denied("microphone") }
        if needsSpeech && (speech == .denied || speech == .restricted) { return denied("speech") }
        if authorizing { return }
        authorizing = true
        AVCaptureDevice.requestAccess(for: .audio) { micOK in
            guard micOK else {
                DispatchQueue.main.async { self.authorizing = false; self.denied("microphone") }
                return
            }
            if !needsSpeech { DispatchQueue.main.async { self.authorizing = false; then() }; return }
            SFSpeechRecognizer.requestAuthorization { status in
                DispatchQueue.main.async {
                    self.authorizing = false
                    if status == .authorized { then() } else { self.denied("speech") }
                }
            }
        }
    }

    private func denied(_ what: String) {
        emit(["type": "error", "code": "permission", "what": what])
        cancel()
    }

    // ---------- audio + recognition ----------

    private func makeRecognizer() -> Recognizer? {
        var mine: Recognizer?
        let cb = RecognizerCallbacks(
            onText: { [weak self] text in guard let self, self.rec === mine else { return }; self.onText(text) },
            onDone: { [weak self] in
                guard let self, self.rec === mine else { return }
                if self.phase == .wake { self.recycleWake(uptime()) } else if self.phase == .finishing { self.finalize() }
            },
            onError: { [weak self] err in guard let self, self.rec === mine else { return }; self.onError(err) }
        )
        let engine = takeEngine()
        if phase != .wake { // one line per take, not per wake window
            let shown = engine.locale?.identifier ?? (engine.analyzer ? "auto" : legacySpeechLocale()?.identifier ?? "auto")
            log("speech: \(engine.analyzer ? "analyzer" : "sfspeech") \(shown)")
        }
        if #available(macOS 26, *), engine.analyzer { mine = AnalyzerRecognizer(cb, locale: engine.locale) } else { mine = LegacyRecognizer(cb, onDeviceOnly: phase == .wake, locale: engine.locale) }
        return mine
    }

    /// device: a particular mic instead of the default one (wake listening, when the default is Bluetooth).
    /// retry: the mic this start opened sent no sound (watchSilence); the next one in tries() opens instead.
    private func startAudio(device: AudioDeviceID? = nil, retry: Bool = false) {
        failed = false
        // The wake word's open mic, on the mic this session wants: just a fresh recogniser on it.
        if let eng = engine, eng.isRunning, engineDevice == device, LiveTest.url == nil, let r = makeRecognizer() {
            rec = r; feed.set(r)
            return
        }
        if engine != nil { stopAudio(close: true) }
        if !retry { silentMics = []; triedMics = [] }
        // Wake listening fails quietly and tries again later; a take tells the user.
        let fail = { (code: String, extra: [String: Any]) in
            if self.phase == .wake { self.phase = .idle; wakeLog("couldn't start (\(code))"); self.backOffWake(uptime()) } else { emit(["type": "error", "code": code].merging(extra) { a, _ in a }); self.cancel() }
        }
        guard let r = makeRecognizer() else { return fail("unavailable", [:]) }
        let gain = autoGain, feed = feed
        let ingest = { [weak self] (buffer: AVAudioPCMBuffer) in
            // Any channel's: a mic on the second input of an audio interface leaves the first one silent.
            let heard = MicHeard()
            heard.note(buffer)
            let sound = heard.sounded
            guard let samples = buffer.floatChannelData?[0] else { feed.append(buffer); DispatchQueue.main.async { self?.wakeDeaf = 0 }; return }
            let n = Int(buffer.frameLength)
            var sum: Float = 0
            for i in 0 ..< n { sum += samples[i] * samples[i] }
            let rms = sqrt(sum / Float(max(n, 1)))
            gain.apply(buffer, rms: rms)
            feed.append(buffer)
            // Level and pause detection use the mic's own level, so boosted room noise can't hold a session open.
            let level = min(1, max(0, (Double(20 * log10(max(rms, 1e-7))) + 55) / 40))
            DispatchQueue.main.async { if sound { self?.wakeDeaf = 0 }; self?.onLevel(level) }
        }
        if LiveTest.url != nil { feed.set(r); rec = r; LiveTest.sink = ingest; return }

        feed.set(r)
        var started: OpenMic?, problem: String?
        for dev in InputDevice.tries(picked: device, current: InputDevice.current(), builtIn: InputDevice.builtIn()) {
            // A mic that opened but sent no sound isn't tried again in this start.
            if silentMics.contains(InputDevice.resolved(dev)) { continue }
            let label = InputDevice.label(dev)
            do {
                started = try Self.open(dev, for: device, ingest: ingest)
                if !triedMics.contains(label) { triedMics.append(label) }
                if dev != device { log("mic opened on device \(dev ?? 0) after the default one failed") }
                if retry { log("mic: trying \(label)") }
                break
            } catch {
                log("engine start failed\(dev.map { " on device \($0)" } ?? ""): \(error.localizedDescription)")
                problem = error.localizedDescription
            }
        }
        guard let mic = started else {
            feed.set(nil)
            r.cancel()
            if retry { return micSilent() }
            // A mic that's there but won't open isn't a missing mic.
            return fail("no_input", problem.map { ["reason": "failed", "message": $0] } ?? [:])
        }
        rec = r
        takeRestarts = 0
        opened(mic)
    }

    /// An open mic of a take or the wake word: its engine, the try it was opened as (dev, nil for the default input),
    /// the mic that was, the mic the session asked for, and where its sound goes.
    private struct OpenMic { let eng: AVAudioEngine; let dev: AudioDeviceID?; let mic: AudioDeviceID?; let device: AudioDeviceID?; let heard: MicHeard; let ingest: (AVAudioPCMBuffer) -> Void }

    /// A new engine on the mic, started. Throws why it couldn't (AVAudioEngine's own exceptions too: safeaudio.h).
    private static func open(_ dev: AudioDeviceID?, for device: AudioDeviceID?, ingest: @escaping (AVAudioPCMBuffer) -> Void) throws -> OpenMic {
        let eng = AVAudioEngine(), heard = MicHeard()
        do {
            let input = try SafeAudio.input(of: eng)
            if let dev { try SafeAudio.use(dev, on: input) }
            try start(eng, input, heard, ingest)
        } catch { ClosedEngines.close(eng); throw error }
        return OpenMic(eng: eng, dev: dev, mic: InputDevice.resolved(dev), device: device, heard: heard, ingest: ingest)
    }

    /// Taps the mic in the format it has now and starts the engine.
    private static func start(_ eng: AVAudioEngine, _ input: AVAudioInputNode, _ heard: MicHeard, _ ingest: @escaping (AVAudioPCMBuffer) -> Void) throws {
        let format = try SafeAudio.format(of: input)
        try SafeAudio.tap(input, format: format) { buffer, _ in heard.note(buffer); ingest(buffer) }
        try SafeAudio.start(eng)
    }

    /// The mic is this session's: watched for sound, and for device changes (a mic plugged in or out, AirPods switching
    /// to call quality just after they open), which stop its engine.
    private func opened(_ mic: OpenMic) {
        engine = mic.eng
        engineDevice = mic.device
        engineRestarted = false
        wakeDeaf = 0
        watchSilence(mic)
        // Only noted here: the notification comes while the engine is still taking itself apart, so nothing touches it
        // until the changes have settled (livemic.swift does the same).
        configObserver = NotificationCenter.default.addObserver(forName: .AVAudioEngineConfigurationChange, object: mic.eng, queue: .main) { [weak self] _ in
            guard let self, self.engine === mic.eng else { return }
            ClosedEngines.changed()
            self.changeSettle?.cancel()
            let work = DispatchWorkItem { [weak self] in
                guard let self, self.engine === mic.eng else { return }
                self.changeSettle = nil
                self.reopen(mic)
            }
            self.changeSettle = work
            DispatchQueue.main.asyncAfter(deadline: .now() + ClosedEngines.settle, execute: work)
        }
    }

    /// The devices changed under the open mic and have settled. A take opens it again, a few times at most, and keeps its
    /// recogniser, which converts whatever format comes. So does wake listening, with a fresh one (mayReopenWake), then waits.
    /// A mic opened by name reports that move as a change of its own, on every new engine too: its first one starts that
    /// engine again (a new one each time reopened the mic every 5 s and kept interrupting what was playing).
    private func reopen(_ was: OpenMic) {
        let take = phase == .armed || phase == .holding || phase == .handsFree
        guard take || phase == .wake else { return }
        was.heard.again()
        wakeDeaf = 0
        if was.eng.isRunning { return watchSilence(was) } // the change didn't stop it: only check that sound still comes
        if take { takeRestarts += 1 }
        if take ? takeRestarts <= 3 : was.device != nil && InputDevice.forListening() == was.device, let dev = was.dev, !engineRestarted {
            engineRestarted = true
            do {
                try? SafeAudio.close(was.eng)
                let input = try SafeAudio.input(of: was.eng)
                try? SafeAudio.use(dev, on: input)
                try Self.start(was.eng, input, was.heard, was.ingest)
                if take { log("mic: restarted after a device change") } else {
                    wakeLog("restarted on the \(InputDevice.picked() != nil ? "picked" : "built-in") mic after a device change")
                    recycleWake(uptime()) // a fresh recogniser for the restarted mic's format
                }
                return watchSilence(was)
            } catch { log("mic: restarting after a device change failed: \(error.localizedDescription)") }
        }
        guard take else {
            let now = uptime()
            wakeLog("audio devices changed\(ClosedEngines.since)")
            guard mayReopenWake(now) else { stopWake(); return backOffWake(now) }
            // Another mic is the one to listen on now: tick starts on it.
            if InputDevice.forListening() != was.device { stopWake(); return stopAudio(close: true) }
            closeEngine()
            do {
                opened(try Self.open(was.dev, for: was.device, ingest: was.ingest))
                recycleWake(now)
                if phase == .wake { wakeLog("reopened after the change") }
            } catch {
                wakeLog("couldn't reopen after the change: \(error.localizedDescription)")
                stopWake()
                backOffWake(now)
            }
            return
        }
        guard takeRestarts <= 3 else { return nextMic(was) }
        closeEngine()
        do {
            opened(try Self.open(was.dev, for: was.device, ingest: was.ingest))
            log("mic: reopened after a device change")
        } catch {
            log("mic: reopening after a device change failed: \(error.localizedDescription)")
            nextMic(was)
        }
    }

    /// A mic can open fine and send nothing (AirPods on macOS 26). No sound within MicHeard.wait: close it and open the
    /// next mic in tries(), each at most once per start (silentMics); none left is mic_silent (micSilent). Takes and wake
    /// listening only, armed when the engine starts; a closed or replaced engine (engine !== eng) is left alone.
    private func watchSilence(_ on: OpenMic) {
        micWatch += 1
        let gen = micWatch
        DispatchQueue.main.asyncAfter(deadline: .now() + MicHeard.wait) { [weak self] in
            guard let self, self.micWatch == gen, self.engine === on.eng else { return }
            if on.heard.sounded { self.silentReported = false; return }
            // Mid-change (changeSettle): its engine is stopped or about to be, and reopening it checks again.
            guard self.changeSettle == nil else { return }
            guard self.phase == .wake || self.phase == .armed || self.phase == .holding || self.phase == .handsFree else { return }
            log("mic: no audio in \(MicHeard.wait) s from \(InputDevice.label(on.mic)); closing it for the next mic")
            self.nextMic(on)
        }
    }

    /// Gives up on a mic for this start and opens the next one, with a fresh recogniser.
    private func nextMic(_ was: OpenMic) {
        silentMics.append(was.mic)
        // Closed here rather than by stopAudio, which would also put back the output it muted for this take.
        closeEngine()
        feed.set(nil)
        let old = rec
        rec = nil
        old?.cancel()
        startAudio(device: was.device, retry: true)
    }

    private func closeEngine() {
        changeSettle?.cancel(); changeSettle = nil
        if let o = configObserver { NotificationCenter.default.removeObserver(o); configObserver = nil }
        guard let eng = engine else { return }
        engine = nil
        ClosedEngines.close(eng)
    }

    /// Every mic this start tried opened without sending sound: the take ends as a failed start would; wake listening
    /// waits (backOffWake) and says so only once until a mic sends sound.
    private func micSilent() {
        log("mic: no sound from any mic (tried \(triedMics.joined(separator: ", ")))")
        if phase != .wake || !silentReported {
            silentReported = true
            emit(["type": "error", "code": "mic_silent", "mode": "classic", "mic": triedMics.first ?? InputDevice.label(nil), "tried": triedMics])
        }
        if phase == .wake { phase = .idle; backOffWake(uptime(), mute: true) } else { cancel() }
    }

    /// With the wake word on, a running engine on the wake word's own mic stays open with its sound going nowhere (see
    /// engineDevice), unless close. Any other mic closes: an open Bluetooth mic would keep the headset at call quality.
    private func stopAudio(close: Bool = false) {
        OutputMute.end()
        feed.set(nil)
        if !close, wakeOn, LiveTest.url == nil, let eng = engine, eng.isRunning, engineDevice == InputDevice.forListening() { return }
        LiveTest.sink = nil
        closeEngine()
    }

    private func onLevel(_ v: Double) {
        let now = uptime()
        if phase == .wake { if v > 0.2 { wakeLoud += min(0.2, now - wakeLevelAt) }; wakeLevelAt = now }
        if v > 0.2 { voiceAt = now }
        if phase == .holding || phase == .handsFree { wave.setLevel(v) }
        guard phase == .holding || phase == .handsFree, now - levelAt >= 0.05 else { return }
        levelAt = now
        emit(["type": "level", "v": (v * 100).rounded() / 100])
    }

    private func onText(_ raw: String) {
        if phase == .wake { return heardWhileWaiting(raw) }
        // A take started by the wake phrase: the phrase itself isn't part of what was said.
        let text = woke ? (WakeWord.match(raw) ?? WakeWord.dropping(wakeWords, from: raw)) : raw
        guard text != best else { return }
        best = text
        heardAt = uptime()
        if phase != .armed && phase != .idle { emit(["type": "partial", "text": text]) }
    }

    private func onError(_ error: Error) {
        let msg = error.localizedDescription
        // Ending a request early reports "no speech"/cancel errors; only real failures reach the user.
        let ns = error as NSError
        let benign = ns.domain == "kAFAssistantErrorDomain" && [203, 216, 301, 1110].contains(ns.code)
        // Wake listening never bothers the user: start fresh, or rest a while after a real failure.
        if phase == .wake {
            if benign { recycleWake(uptime()) } else { wakeLog("recognition: \(msg)"); stopWake(); backOffWake(uptime()) }
            return
        }
        log("recognition: \(msg)")
        if !benign && best.isEmpty {
            failed = true
            let code = msg.localizedCaseInsensitiveContains("dictation") || msg.localizedCaseInsensitiveContains("siri") ? "dictation_off" : "recognition"
            emit(["type": "error", "code": code, "message": msg])
        }
        // A failed recognizer can't hear anything more, so end; otherwise keep listening while held.
        if phase == .finishing { finalize() }
        else if failed { end("recognition error"); finish() }
    }
}

// ---------- one-shot permission modes (used by the setup guide) ----------
// --perms prints the current state; --request <mic|speech|screen> asks, then prints the state.
// Run as a child of Jarvis, so macOS attributes the prompts and grants to Jarvis.
func permStatus() -> [String: Any] {
    func av(_ s: AVAuthorizationStatus) -> String { s == .authorized ? "granted" : s == .notDetermined ? "unknown" : "denied" }
    func sp(_ s: SFSpeechRecognizerAuthorizationStatus) -> String { s == .authorized ? "granted" : s == .notDetermined ? "unknown" : "denied" }
    var analyzer = false
    if #available(macOS 26, *) { analyzer = SpeechTranscriber.isAvailable }
    return [
        "type": "perms",
        "mic": av(AVCaptureDevice.authorizationStatus(for: .audio)),
        // SpeechAnalyzer (macOS 26+) needs no speech-recognition permission.
        "speech": analyzer ? "granted" : sp(SFSpeechRecognizer.authorizationStatus()),
        "speechNeeded": !analyzer,
        "screen": CGPreflightScreenCaptureAccess() ? "granted" : "unknown",
    ]
}
let args = CommandLine.arguments
// --test-gain checks the quiet-mic boost with made-up levels; exits 1 on a failure.
if args.contains("--test-gain") {
    var bad = 0
    func check(_ name: String, _ ok: Bool) { print("\(ok ? "ok" : "FAIL") \(name)"); if !ok { bad += 1 } }
    func run(_ g: AutoGain, _ rms: Float, _ n: Int) { for _ in 0 ..< n { _ = g.next(rms) } }
    var g = AutoGain(); run(g, 0.001, 50); run(g, 0.06, 50)
    check("normal mic stays at 1x", g.gain == 1)
    g = AutoGain(); run(g, 0.0003, 50); run(g, 0.003, 30)
    check("quiet mic (-50 dB) boosted to 10x within 0.7 s", g.gain == AutoGain.maxGain)
    g = AutoGain(); run(g, 0.0003, 50); run(g, 0.01, 50)
    check("slightly quiet mic boosted just to ordinary level", abs(g.gain - 5) < 0.01)
    g = AutoGain(); run(g, 0.0005, 500)
    check("silence alone never boosted", g.gain == 1)
    g = AutoGain(); run(g, 0.0003, 50); run(g, 0.003, 50); _ = g.next(0.2)
    check("loud sound drops the boost at once", g.gain == 1)
    let fmt = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)!
    let buf = AVAudioPCMBuffer(pcmFormat: fmt, frameCapacity: 4)!
    buf.frameLength = 4
    for c in 0 ..< 2 { for i in 0 ..< 4 { buf.floatChannelData![c][i] = 0.5 } }
    g = AutoGain(); run(g, 0.0003, 50); run(g, 0.003, 50); g.apply(buf, rms: 0.003)
    check("boost applies to every channel and never clips", (0 ..< 2).allSatisfy { c in buf.floatChannelData![c][3] == 1 })
    exit(bad == 0 ? 0 : 1)
}
// --test-wake checks the wake phrase matcher on transcripts the recogniser could write; exits 1 on a failure.
if args.contains("--test-wake") {
    var bad = 0
    func check(_ text: String, _ want: String?) {
        let got = WakeWord.match(text)
        print("\(got == want ? "ok" : "FAIL") \"\(text)\" -> \(got.map { "\"\($0)\"" } ?? "no wake")")
        if got != want { bad += 1 }
    }
    // "Ei Balu" in Portuguese and "Hey Balu" in English, as the recogniser could write them (the same cases as
    // voice-win/src/wake.rs and sidecar/test/wakename.test.mjs).
    check("Ei Balu", "")
    check("Ei Balu, abre o Safari.", "abre o Safari.")
    check("ei balu que horas são", "que horas são")
    check("Ei, Balu.", "")
    check("Oi Balu, toca uma música", "toca uma música")
    check("Ei Balú, abre as notas", "abre as notas")
    check("EI BALU! O que tem hoje?", "O que tem hoje?")
    check("Hei Valu, abre o Mail", "abre o Mail")
    check("Olá Balu", "")
    check("Então ei Balu, abre o Mail", "abre o Mail")
    check("Ei Baloo, que horas são?", "que horas são?")
    check("Hey Balu", "")
    check("Hey Balu, open Safari.", "open Safari.")
    check("hey baloo open safari", "open safari")
    check("Hey, Balu.", "")
    check("Hi Balu what time is it?", "what time is it?")
    check("Hey Balou, open Notes", "open Notes")
    check("That's it. Hey Balu, open Mail", "open Mail")
    check("HEY BALU! What's on today?", "What's on today?")
    check("Hey Balu’ open notes", "open notes")
    check("Um hey Balu, open Mail", "open Mail")
    check("Okay, hi Balu", "")
    check("The hey Valu what time is it", "what time is it")
    check("Hey Bala", nil)
    check("Ei Paulo", nil)
    check("Hey Jarvis", nil)
    check("Ei Jarvis, abre o Mail", nil)
    check("Balu is great", nil)
    check("O Balu é legal", nil)
    check("I told him hey Balu", nil)
    check("Eu disse pra ele ei Balu", nil)
    check("So I said hey Balu", nil)
    check("Hey there", nil)
    check("Ei", nil)
    check("Hey. Balu", nil)
    check("", nil)
    // Written as one word, the name in two, and spellings only the Mac's recogniser gives.
    check("Eibalu", "")
    check("eibalu, abre o Safari", "abre o Safari")
    check("Heybaloo open Safari", "open Safari")
    check("Ei ba lu, que horas são?", "que horas são?")
    check("Ei Ballou, abre o Mail", "abre o Mail")
    check("Ei Balo", "")
    // Everyday talk that must never wake it.
    let never = ["Ei, balão!", "Ei, olha o balão", "Hey balloon", "Ei, baluarte", "Ei baluarte da defesa", "A Balu falou", "a Balu falou comigo ontem",
                 "Ei, a Balu falou", "Balu", "Eu vi o Balu no filme", "Ei, valeu!", "Ei valeu, até mais", "Ei Malu, tudo bem?", "Ei Paulo", "Ei, bala", "Ei, falou",
                 "Ei, baú", "Ei, Raul", "Rei Balu", "Lei Balu", "E o Balu?", "E a Balu falou", "E aí a Balu falou", "E aí Balu falou que sim", "e aí Balu", "É Balu",
                 "Ei, bom dia", "Oi, tudo bem?", "Hey, what's up", "Hey bah, look", "Ei ba"]
    for t in never { check(t, nil) }
    // What a finished window says on its own (after the pause), where more can be taken safely.
    func ended(_ text: String, _ want: String?) {
        let got = WakeWord.ended(text)
        print("\(got == want ? "ok" : "FAIL") said alone \"\(text)\" -> \(got.map { "\"\($0)\"" } ?? "no wake")")
        if got != want { bad += 1 }
    }
    ended("E aí Balu", "")
    ended("E aí, Balu?", "")
    ended("E aí, Balu, que horas são?", "que horas são?")
    ended("Eaí Balu", "")
    ended("Ei. Balu.", "")
    ended("É Balu", "")
    ended("Aí, Balu!", "")
    for t in never where !["e aí Balu", "É Balu"].contains(t) { ended(t, nil) }
    ended("E Balu, que é meu cachorro", nil)
    ended("Ei. Balu falou", nil)
    ended("E aí. A Balu falou", nil)
    ended("Hey. Friday", nil)
    ended("", nil)
    // "Ei", a pause long enough to start a new window, then the name.
    func after(_ first: String, _ text: String, _ want: String?) {
        let got = WakeWord.isGreeting(first) ? WakeWord.match("Ei \(text)") : nil
        print("\(got == want ? "ok" : "FAIL") \"\(first)\" then \"\(text)\" -> \(got.map { "\"\($0)\"" } ?? "no wake")")
        if got != want { bad += 1 }
    }
    after("Ei", "Balu", "")
    after("Hey,", "Balu, open Safari", "open Safari")
    after("E aí?", "Balu", "")
    after("Ei", "a Balu falou", nil)
    after("Ei", "balão", nil)
    after("Ei gente", "Balu", nil)
    after("Então", "Balu", nil)
    after("", "Balu", nil)
    // A later reading of the take that no longer matches the phrase: its words still come off.
    func dropped(_ n: Int, _ text: String, _ want: String) { let got = WakeWord.dropping(n, from: text); print("\(got == want ? "ok" : "FAIL") drop \(n) \"\(text)\" -> \"\(got)\""); if got != want { bad += 1 } }
    dropped(2, "Ei Valu, que horas são?", "que horas são?")
    dropped(2, "Hey Baloo", "")
    dropped(3, "Um hey Valu open Mail", "open Mail")
    dropped(0, "open Mail", "open Mail")
    // A name of the user's own.
    func named(_ ok: Bool, _ name: String) { let got = WakeWord.setName(name); print("\(got == ok ? "ok" : "FAIL") name \"\(name)\" \(ok ? "taken" : "refused")"); if got != ok { bad += 1 } }
    named(false, "Bob")
    named(false, "a really very long name for this")
    named(true, "Friday")
    check("Hey Friday", "")
    check("Hey Friday, open Safari.", "open Safari.")
    check("Ei Friday, abre o Safari.", "abre o Safari.")
    check("hi friday what time is it", "what time is it")
    check("Hey Fryday, open Notes", "open Notes")
    check("Hey Fri day, hello", "hello")
    check("Hey Monday", nil)
    check("Hey Balu", nil)
    check("Friday is great", nil)
    check("I told him hey Friday", nil)
    check("Heyfriday", "")
    ended("E aí, Friday?", "")
    ended("Ei. Friday.", "")
    ended("E Friday?", nil) // "And Friday?": a name that is also a word
    ended("Friday", nil)
    after("Ei", "Friday, abre o Mail", "abre o Mail")
    named(true, "Maria")
    check("Ei Mari, a gente vai", nil)
    named(true, "Nova")
    check("Hey Nova, play music", "play music")
    check("Hey Nora", nil) // a short name must be heard exactly
    named(true, "Balu") // the default's own name: back to the default
    check("Ei Balu, abre o Mail", "abre o Mail")
    named(true, "Balú")
    check("Hey Baloo, open Mail", "open Mail")
    named(true, "Jarvis") // no longer the default: a name of the user's own, like any other
    check("Hey Jarvis", "")
    check("Ei Balu", nil)
    named(true, "")
    check("Hey Balu, open Mail", "open Mail")
    check("Hey Jarvis", nil)
    check("Hey Friday", nil)
    exit(bad == 0 ? 0 : 1)
}
// --test-snap checks which drawn paths count as a circled area; exits 1 on a failure.
if args.contains("--test-snap") {
    var bad = 0
    func check(_ name: String, _ ok: Bool) { print("\(ok ? "ok" : "FAIL") \(name)"); if !ok { bad += 1 } }
    func arc(_ cx: CGFloat, _ cy: CGFloat, _ r: CGFloat, turns: CGFloat, steps: Int = 80) -> [CGPoint] {
        (0 ... steps).map { k in let a = turns * 2 * .pi * CGFloat(k) / CGFloat(steps); return CGPoint(x: cx + r * cos(a), y: cy + r * sin(a)) }
    }
    let lead = (0 ..< 20).map { CGPoint(x: 100 + CGFloat($0) * 4, y: 300) }
    check("a full circle snaps", Loop.closing(arc(300, 300, 60, turns: 1)) != nil)
    check("a circle with a run-up and overshoot snaps from where the loop starts", Loop.closing(lead + arc(200, 300, 60, turns: 1.08)).map { $0 >= lead.count - 2 } == true)
    check("three-quarters of a circle doesn't", Loop.closing(arc(300, 300, 60, turns: 0.75)) == nil)
    check("three-quarters doesn't close even at the end", Loop.closing(arc(300, 300, 60, turns: 0.75), gap: Loop.closeGap * 1.8) == nil)
    check("a nearly closed circle closes with the looser gap at the end", Loop.closing(arc(300, 300, 60, turns: 0.93), gap: Loop.closeGap * 1.8) != nil)
    check("a straight line doesn't", Loop.closing((0 ..< 80).map { CGPoint(x: CGFloat($0) * 5, y: 200) }) == nil)
    let there = (0 ..< 40).map { CGPoint(x: CGFloat($0) * 5, y: 200) }
    check("a line drawn back over itself doesn't", Loop.closing(there + there.reversed().map { CGPoint(x: $0.x, y: $0.y + 3) }) == nil)
    check("a zigzag doesn't", Loop.closing((0 ..< 60).map { CGPoint(x: CGFloat($0) * 6, y: 200 + ($0 % 2 == 0 ? 0 : 30)) }) == nil)
    check("a tiny scribble doesn't", Loop.closing(arc(300, 300, 8, turns: 3)) == nil)
    var box: [CGPoint] = stride(from: CGFloat(0), through: 120, by: 6).map { CGPoint(x: $0, y: 0) }
    box += stride(from: CGFloat(0), through: 90, by: 6).map { CGPoint(x: 120, y: $0) }
    box += stride(from: CGFloat(120), through: 0, by: -6).map { CGPoint(x: $0, y: 90) }
    box += stride(from: CGFloat(90), through: 0, by: -6).map { CGPoint(x: 2, y: $0) }
    check("a rough box snaps", Loop.closing(box) != nil)
    // Each closed loop in one hold replaces the one before; loose lines aren't loops.
    let first = InkStroke(), line = InkStroke(), second = InkStroke()
    first.closed = true; second.closed = true
    check("a new circle replaces the last", Ink.replaced([first, line, second], newest: second).map { $0 === first } == [true])
    check("the only circle stays", Ink.replaced([line, second], newest: second).isEmpty)
    // Letting go can snap a nearly closed loop shut (end()): it still replaces the circle before it, so only the
    // newest loop is sent, whichever screen it's on.
    SnapCue.soundOn = false
    func loop(_ cx: CGFloat) -> InkStroke {
        let s = InkStroke(); s.pts = arc(cx, 300, 60, turns: 1); s.radii = s.pts.map { _ in 2 }; s.snap(from: 0); return s
    }
    let a = loop(200), b = loop(500)
    check("two loops on one screen: only the newer is sent", Ink.toSend([[a, line, b]]).map { $0.panel == 0 && $0.loop === b } == true)
    let c = loop(200), d = loop(500)
    check("the newer loop is sent even listed first", Ink.toSend([[d], [c]]).map { $0.panel == 0 && $0.loop === d } == true)
    check("no loop, nothing sent", Ink.toSend([[line], []]) == nil)
    let v = InkView(frame: NSRect(x: 0, y: 0, width: 900, height: 600))
    v.begin(at: CGPoint(x: 260, y: 300))
    for p in arc(200, 300, 60, turns: 1.05) { _ = v.move(to: p) }
    v.begin(at: CGPoint(x: 560, y: 300))
    for p in arc(500, 300, 60, turns: 0.93) { _ = v.move(to: p) }
    let snappedAtRelease = v.end()
    check("a nearly closed loop snaps shut at the release", snappedAtRelease)
    check("the loop snapped at the release is the one sent", Ink.toSend([v.strokes]).map { $0.loop === v.strokes.last } == true && v.strokes.filter(\.closed).count == 2)
    exit(bad == 0 ? 0 : 1)
}
// --test-chord checks when the talk chord counts as part of a shortcut, with made-up key states; exits 1 on a failure.
if args.contains("--test-chord") {
    var bad = 0
    func check(_ name: String, _ ok: Bool) { print("\(ok ? "ok" : "FAIL") \(name)"); if !ok { bad += 1 } }
    check("the chord alone is a talk", !Voice.isShortcut(extra: false, heldAtArm: [], now: []))
    check("a key pressed with it is a shortcut (⌃⌥S)", Voice.isShortcut(extra: false, heldAtArm: [], now: [0x01]))
    check("an extra ⇧ or ⌘ is a shortcut", Voice.isShortcut(extra: true, heldAtArm: [], now: []))
    // Regression: key code 0 read as held at almost every press, though no key was, so nearly every talk was rejected.
    check("a key already down when the chord went down doesn't count", !Voice.isShortcut(extra: false, heldAtArm: [0x00], now: [0x00]))
    check("a key pressed after it still does", Voice.isShortcut(extra: false, heldAtArm: [0x00], now: [0x00, 0x01]))
    check("a held key let go isn't a key pressed", !Voice.isShortcut(extra: false, heldAtArm: [0x00], now: []))
    check("an extra ⇧ or ⌘ still counts with a key held", Voice.isShortcut(extra: true, heldAtArm: [0x00], now: [0x00]))
    // The highlight chord (⌃⌘ by default) is its own key: it circles; the talk chord (⌃⌥) only talks.
    let ctrlOpt: CGEventFlags = [.maskControl, .maskAlternate], ctrlCmd: CGEventFlags = [.maskControl, .maskCommand]
    check("⌃⌥ is the talk chord", Voice.pressed(ctrlOpt, talk: ctrlOpt, highlight: ctrlCmd) == .talk)
    check("⌃⌘ is the highlight chord", Voice.pressed(ctrlCmd, talk: ctrlOpt, highlight: ctrlCmd) == .highlight)
    check("⌃⌥⌘ together is neither", Voice.pressed([.maskControl, .maskAlternate, .maskCommand], talk: ctrlOpt, highlight: ctrlCmd) == nil)
    check("⌃ alone is neither", Voice.pressed([.maskControl], talk: ctrlOpt, highlight: ctrlCmd) == nil)
    check("highlight off: ⌃⌘ is nothing", Voice.pressed(ctrlCmd, talk: ctrlOpt, highlight: nil) == nil)
    check("the highlight pair is read like the talk pair", Voice.highlightMask(["control", "command"], talk: ctrlOpt) == ctrlCmd)
    check("a highlight pair the same as talk is refused", Voice.highlightMask(["option", "control"], talk: ctrlOpt) == nil)
    check("no pair (off) is no highlight", Voice.highlightMask([], talk: ctrlOpt) == nil)
    check("the talk chord never inks", !Voice.inks(highlight: false, phase: .armed) && !Voice.inks(highlight: false, phase: .holding))
    check("the highlight chord inks while it's held", Voice.inks(highlight: true, phase: .armed) && Voice.inks(highlight: true, phase: .holding))
    check("no ink once it's let go", !Voice.inks(highlight: true, phase: .finishing) && !Voice.inks(highlight: true, phase: .idle))
    // Classic: letting go finishes the take (the words, if any, are still coming in), circle or not.
    check("Classic, let go with a circle: the take finishes", Voice.highlightRelease(live: false, circled: true) == .finish)
    check("Classic, let go with no circle: the take finishes", Voice.highlightRelease(live: false, circled: false) == .finish)
    check("Classic, words heard: sent with the circled area", Voice.highlightEnd(words: true, circled: true) == .send)
    check("Classic, words and no circle: sent like a talk", Voice.highlightEnd(words: true, circled: false) == .send)
    check("Classic, a circle and no words yet: keep listening for the question", Voice.highlightEnd(words: false, circled: true) == .listen)
    check("Classic, no circle and no words: dropped quietly", Voice.highlightEnd(words: false, circled: false) == .quiet)
    // ⌃⌘ is a common macOS pair (⌃⌘Q, ⌃⌘F, ⌃⌘Space): a highlight is checked for a shortcut for its whole hold, not just
    // the first 250 ms, and a click or drag with it held is a shortcut too (the ink never needs the mouse button).
    check("a highlight held past the tap limit is still checked for a shortcut", Voice.checksShortcut(highlight: true, phase: .holding))
    check("a highlight is checked from the first moment", Voice.checksShortcut(highlight: true, phase: .armed))
    check("a talk hold isn't checked once it's listening", !Voice.checksShortcut(highlight: false, phase: .holding) && Voice.checksShortcut(highlight: false, phase: .armed))
    check("a ⌃⌘-click is a shortcut, not a highlight", Voice.highlightShortcut(extra: false, heldAtArm: [], now: [], mouse: true))
    check("a slow ⌃⌘Q is a shortcut", Voice.highlightShortcut(extra: false, heldAtArm: [], now: [0x0C], mouse: false))
    check("⌃⌘ alone with the mouse up is a highlight", !Voice.highlightShortcut(extra: false, heldAtArm: [0x00], now: [0x00], mouse: false))
    // The mic waits for a highlight to be clearly a hold, so ⌃⌘ shortcuts never open and close the audio engine.
    check("a highlight doesn't start the mic at the press", !Voice.micAtArm(highlight: true))
    check("a talk still starts the mic at the press", Voice.micAtArm(highlight: false))
    exit(bad == 0 ? 0 : 1)
}
// --test-livemic: the Live call's mic frames (16 kHz 16-bit mono PCM) from a 48 kHz float mic, and the crop chord
// (⌃⌥A) never counting as a tap that opens or hangs up the call; exits 1 on a failure.
if args.contains("--test-livemic") {
    var bad = 0
    func check(_ name: String, _ ok: Bool) { print("\(ok ? "ok" : "FAIL") \(name)"); if !ok { bad += 1 } }
    let mic = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)!
    let pcm = LivePCM(from: mic)!
    var out = Data(), peak: Int16 = 0
    // One second of a 440 Hz tone at half scale, in 10 ms buffers like a mic tap.
    for k in 0 ..< 100 {
        let buf = AVAudioPCMBuffer(pcmFormat: mic, frameCapacity: 480)!
        buf.frameLength = 480
        for c in 0 ..< 2 { for i in 0 ..< 480 { buf.floatChannelData![c][i] = 0.5 * sin(2 * .pi * 440 * Float(k * 480 + i) / 48000) } }
        out.append(pcm.convert(buf))
    }
    out.withUnsafeBytes { raw in for v in raw.bindMemory(to: Int16.self) { peak = max(peak, Int16(littleEndian: v)) } }
    check("whole 16-bit samples", out.count % 2 == 0)
    check("16 kHz: one second is about 16000 samples (got \(out.count / 2))", abs(out.count / 2 - 16000) <= 160)
    check("mono, half scale stays half scale (peak \(peak))", abs(Int(peak) - 16384) < 1200)
    // Regression: the built-in mic reports 3 discrete channels (9 with voice processing on), and AVAudioConverter's
    // downmix turns a discrete layout into silence, so every Live call streamed zeros and Gemini never heard a word.
    func discretePeak(_ channels: UInt32, live: Set<Int>) -> Int16 {
        let f = AVAudioFormat(standardFormatWithSampleRate: 48000, channelLayout: AVAudioChannelLayout(layoutTag: kAudioChannelLayoutTag_DiscreteInOrder | channels)!)
        let p = LivePCM(from: f)!
        var o = Data(), top: Int16 = 0
        for k in 0 ..< 20 {
            let buf = AVAudioPCMBuffer(pcmFormat: f, frameCapacity: 480)!
            buf.frameLength = 480
            for c in 0 ..< Int(channels) { for i in 0 ..< 480 { buf.floatChannelData![c][i] = live.contains(c) ? 0.5 * sin(2 * .pi * 440 * Float(k * 480 + i) / 48000) : 0 } }
            o.append(p.convert(buf))
        }
        o.withUnsafeBytes { raw in for v in raw.bindMemory(to: Int16.self) { top = max(top, Int16(littleEndian: v)) } }
        return top
    }
    let vp = discretePeak(9, live: Set(0 ..< 9))
    check("9 discrete channels (voice processing): half scale stays half scale (peak \(vp))", abs(Int(vp) - 16384) < 1200)
    let one = discretePeak(3, live: [0])
    check("3 discrete channels, one with signal: still heard (peak \(one))", one > 3000)
    let msg = LivePCM.message(Data([1, 0, 2, 0]))
    check("the frame message", msg["type"] as? String == "pcm" && msg["data"] as? String == "AQACAA==")
    check("⌃⌥A (the crop) is a shortcut, not a tap", Voice.isShortcut(extra: false, heldAtArm: [], now: [0x00]))
    // Circling in a call is the highlight chord's: a closed circle on release is a look; no circle just clears the
    // ink and leaves the call as it is. The talk chord in a call is a plain tap that opens or hangs up.
    check("highlight let go after circling: the circled area is a look", Voice.highlightRelease(live: true, circled: true) == .look)
    check("highlight let go without a circle: the ink clears, the call stays", Voice.highlightRelease(live: true, circled: false) == .clear)
    check("allowed: the call's mic opens", LiveMic.access(.authorized) == .open)
    // Not asked yet, or an ad-hoc update whose old grant no longer matches (macOS reports it as not asked): ask, as a take does.
    check("not asked yet: the call asks for the mic", LiveMic.access(.notDetermined) == .ask)
    check("turned off: refused", LiveMic.access(.denied) == .refused && LiveMic.access(.restricted) == .refused)
    exit(bad == 0 ? 0 : 1)
}
// --test-mics: which mics a take tries when the first won't open; exits 1 on a failure.
if args.contains("--test-mics") {
    var bad = 0
    func check(_ name: String, _ ok: Bool) { print("\(ok ? "ok" : "FAIL") \(name)"); if !ok { bad += 1 } }
    check("a picked mic is the only one tried", InputDevice.tries(picked: 7, current: 3, builtIn: 4) == [7])
    check("automatic: the system's choice, then the default by name, then the built-in", InputDevice.tries(picked: nil, current: 3, builtIn: 4) == [nil, 3, 4])
    check("the default is the built-in: tried once by name", InputDevice.tries(picked: nil, current: 4, builtIn: 4) == [nil, 4])
    check("no live default: straight to the built-in", InputDevice.tries(picked: nil, current: nil, builtIn: 4) == [nil, 4])
    check("nothing else to try", InputDevice.tries(picked: nil, current: nil, builtIn: nil) == [nil])
    exit(bad == 0 ? 0 : 1)
}
// --test-clicks: which clicks count as changing the screen, with made-up element roles; exits 1 on a failure.
if args.contains("--test-clicks") {
    var bad = 0
    func check(_ name: String, _ ok: Bool) { print("\(ok ? "ok" : "FAIL") \(name)"); if !ok { bad += 1 } }
    check("a link in a web page", ClickTarget.acts(roles: ["AXStaticText", "AXLink", "AXGroup", "AXWebArea"], count: 1))
    check("a button", ClickTarget.acts(roles: ["AXButton", "AXToolbar", "AXWindow"], count: 1))
    check("a menu item", ClickTarget.acts(roles: ["AXMenuItem", "AXMenu"], count: 1))
    check("a tab", ClickTarget.acts(roles: ["AXRadioButton", "AXTabGroup", "AXWindow"], count: 1))
    check("plain text in a page doesn't", !ClickTarget.acts(roles: ["AXStaticText", "AXGroup", "AXWebArea", "AXScrollArea"], count: 1))
    check("one click on a list row doesn't", !ClickTarget.acts(roles: ["AXStaticText", "AXCell", "AXRow", "AXOutline"], count: 1))
    check("a double-click on a list row opens it", ClickTarget.acts(roles: ["AXStaticText", "AXCell", "AXRow", "AXOutline"], count: 2))
    check("a double-click on page text doesn't (it selects a word)", !ClickTarget.acts(roles: ["AXStaticText", "AXWebArea"], count: 2))
    check("a link inside a list still counts", ClickTarget.acts(roles: ["AXLink", "AXCell", "AXRow", "AXTable"], count: 1))
    exit(bad == 0 ? 0 : 1)
}
// --wake-file <wav>: a recording through the real recogniser (with the mic boost) and the wake matcher, as live
// listening would hear it. Prints one JSON line: whether it woke, what followed the phrase, the closest name.
if let i = args.firstIndex(of: "--wake-file"), i + 1 < args.count {
    let url = URL(fileURLWithPath: args[i + 1])
    guard let file = try? AVAudioFile(forReading: url) else { emit(["type": "wake_file", "error": "can't read \(url.path)"]); exit(2) }
    var heard = "", woke = false, closest: Int?
    let report = {
        emit(["type": "wake_file", "file": url.lastPathComponent, "woke": woke, "rest": woke ? WakeWord.match(heard) ?? "" : "", "distance": closest ?? -1, "heard": heard])
        exit(0)
    }
    let cb = RecognizerCallbacks(
        onText: { text in
            heard = text
            let (rest, d, _) = WakeWord.scan(text)
            if rest != nil { woke = true }
            if let d { closest = min(closest ?? d, d) }
        },
        onDone: { report() },
        onError: { e in log("recognition: \(e.localizedDescription)"); report() }
    )
    var r: Recognizer?
    if #available(macOS 26, *), SpeechTranscriber.isAvailable { r = AnalyzerRecognizer(cb) } else { r = LegacyRecognizer(cb) }
    guard let r else { emit(["type": "wake_file", "error": "speech recognition unavailable"]); exit(2) }
    let gain = AutoGain()
    while let buf = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: 1024), (try? file.read(into: buf)) != nil, buf.frameLength > 0 {
        if let x = buf.floatChannelData?[0] {
            var sum: Float = 0
            for k in 0 ..< Int(buf.frameLength) { sum += x[k] * x[k] }
            gain.apply(buf, rms: sqrt(sum / Float(buf.frameLength)))
        }
        r.append(buf)
    }
    r.end()
    DispatchQueue.main.asyncAfter(deadline: .now() + 60) { report() }
    dispatchMain()
}
if args.contains("--perms") { emit(permStatus()); exit(0) }
if let i = args.firstIndex(of: "--request"), i + 1 < args.count {
    let done = DispatchSemaphore(value: 0)
    switch args[i + 1] {
    case "mic": AVCaptureDevice.requestAccess(for: .audio) { _ in done.signal() }; done.wait()
    case "speech": SFSpeechRecognizer.requestAuthorization { _ in done.signal() }; done.wait()
    case "screen": _ = CGRequestScreenCaptureAccess()
    default: break
    }
    emit(permStatus()); exit(0)
}

var signalSources: [DispatchSourceSignal] = []
let voice = Voice()
voice.followDefaultInput()
if args.contains("--no-mute") { OutputMute.enabled = false }
if let i = args.firstIndex(of: "--chord"), i + 1 < args.count { voice.setChord(args[i + 1].components(separatedBy: ",")) }
if let i = args.firstIndex(of: "--highlight"), i + 1 < args.count { voice.setHighlight(args[i + 1] == "off" ? [] : args[i + 1].components(separatedBy: ",")) }
if LiveTest.url != nil { OutputMute.enabled = false; voice.setWake(true); LiveTest.start() }
// The Mac is going to sleep: the app hangs up a Live call, so no session keeps running (and costing) while it sleeps.
NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.willSleepNotification, object: nil, queue: .main) { _ in emit(["type": "sleep"]) }
let timer = Timer(timeInterval: 1.0 / 60.0, repeats: true) { _ in voice.tick() }
RunLoop.main.add(timer, forMode: .common)
Thread.detachNewThread {
    while let line = readLine() {
        guard let data = line.data(using: .utf8), let msg = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { continue }
        switch msg["cmd"] as? String {
        case "cancel": DispatchQueue.main.async { voice.externalCancel() }
        case "listen": let wait = msg["wait"] as? Double; DispatchQueue.main.async { voice.listenNow(wait: wait) }
        // The sidekick is answering (it appears where the cursor is): the listening pill can go.
        case "handoff": DispatchQueue.main.async { voice.wave.handoff() }
        // The sidekick following the cursor in its cursor form, drawn here (buddy.swift) until the page takes it back.
        case "buddy": DispatchQueue.main.async { if msg["on"] as? Bool == true { voice.buddy.show(msg) } else { voice.buddy.hide() } }
        case "buddy_alpha": if let a = msg["a"] as? Double { DispatchQueue.main.async { voice.buddy.setHidden(a < 0.5) } }
        case "chord": if let mods = msg["mods"] as? [String] { DispatchQueue.main.async { voice.setChord(mods) } }
        // The highlight chord (held to circle part of the screen); an empty list switches it off.
        case "highlight": if let mods = msg["mods"] as? [String] { DispatchQueue.main.async { voice.setHighlight(mods) } }
        case "watch_clicks": let on = msg["on"] as? Bool == true; DispatchQueue.main.async { voice.watchClicks = on }
        case "sound": if let on = msg["on"] as? Bool { DispatchQueue.main.async { SnapCue.soundOn = on } }
        // The listening pill beside the cursor: off while the notch capsule shows it instead.
        case "pill": if let on = msg["on"] as? Bool { DispatchQueue.main.async { voice.wave.off = !on; if !on { voice.wave.hide() } } }
        case "wake": if let on = msg["on"] as? Bool { DispatchQueue.main.async { voice.setWake(on) } }
        // The name after "Hey" (empty: Balu). Only whether it's custom is logged, never the word.
        case "wake_name":
            let word = msg["word"] as? String ?? ""
            DispatchQueue.main.async { log(WakeWord.setName(word) ? "wake name: \(WakeWord.custom == nil ? "Balu" : "custom")" : "wake name refused") }
        // Jarvis is answering or speaking: don't listen for the phrase (it mustn't wake itself).
        case "wake_hold": let on = msg["on"] as? Bool == true; DispatchQueue.main.async { voice.wakeHold = on }
        // The mic is paused (the pause shortcut, or a long silence): no wake word, no talk chord, no auto-listen.
        case "pause": let on = msg["on"] as? Bool == true; DispatchQueue.main.async { voice.setPaused(on) }
        case "mute": if let on = msg["on"] as? Bool { DispatchQueue.main.async { OutputMute.enabled = on; if !on { OutputMute.end() } } }
        // The speech language for takes: a locale id such as "ar-SA", or "auto" / "" for the Mac's own languages.
        case "lang": let id = msg["id"] as? String ?? ""; DispatchQueue.main.async { voice.setSpeechLang(id) }
        // The panel's mic picker: the list, and a pick (a UID from it; none or "" is automatic).
        case "mics": DispatchQueue.main.async { emit(InputDevice.list()) }
        // Live mode on or off, and the open call's mic stream (livemic.swift).
        case "live_mode": let on = msg["on"] as? Bool == true; DispatchQueue.main.async { voice.setLiveMode(on) }
        case "live_capture": let on = msg["on"] as? Bool == true; DispatchQueue.main.async { voice.setLiveCapture(on) }
        case "mic":
            let id = (msg["id"] as? String).flatMap { $0.isEmpty ? nil : $0 }
            DispatchQueue.main.async { if InputDevice.chosen != id { InputDevice.chosen = id; log("mic: \(id ?? "automatic")"); voice.micChanged() } }
        default: break
        }
    }
    // Jarvis quit: never leave the Mac muted.
    DispatchQueue.main.sync { OutputMute.end() }
    exit(0)
}
// Killed (Quit, crash restart): restore output on the way out too.
for sig in [SIGTERM, SIGINT, SIGHUP] {
    signal(sig, SIG_IGN)
    let src = DispatchSource.makeSignalSource(signal: sig, queue: .main)
    src.setEventHandler { OutputMute.end(); exit(0) }
    src.resume()
    signalSources.append(src)
}
emit(["type": "ready", "engine": voice.engineName, "dryRun": dryRun])
// An app run loop (no Dock icon) so the drawing panels get mouse events.
NSApplication.shared.setActivationPolicy(.accessory)
NSApplication.shared.run()
