// A stand-in for AVFAudio, for mic-change-swift.test.mjs: the voice helper's own mic code (cut from main.swift and
// livemic.swift where //SLICE names it) runs against these fakes on Linux. They keep the rules the real one broke the
// helper on: an engine is left alone inside its change notification, never let go of near a change, and some calls
// throw an Objective-C exception, which kills the helper unless SafeAudio makes them.
import Foundation

typealias AudioDeviceID = UInt32
typealias AVAudioFrameCount = UInt32
final class AVAudioTime {}
final class AVAudioFormat { let sampleRate: Double, channelCount: UInt32; init(_ r: Double, _ c: UInt32) { sampleRate = r; channelCount = c } }
final class AVAudioPCMBuffer { var floatChannelData: [[Float]]? = [[0.5]]; let frameLength: UInt32 = 1; init(_ v: Float) { floatChannelData = [[v]] } }
typealias TapBlock = (AVAudioPCMBuffer, AVAudioTime) -> Void
enum AVAuthorizationStatus { case authorized, notDetermined, denied, restricted }
extension Notification.Name { static let AVAudioEngineConfigurationChange = Notification.Name("change") }

var out: [[String: Any]] = [], logs: [String] = [], bad: [String] = []
func emit(_ m: [String: Any]) { out.append(m) }
func log(_ s: String) { logs.append(s) }
func wakeLog(_ s: String) { logs.append("wake: " + s) }
func uptime() -> Double { ProcessInfo.processInfo.systemUptime }
struct Raised: LocalizedError { let why: String; var errorDescription: String? { why } }

enum Fake {
    static let lock = NSRecursiveLock()
    static var safe = false // inside SafeAudio, where an exception is caught
    static var changedAt = 0.0
    static var current: AudioDeviceID? = 1, bluetooth: Set<AudioDeviceID> = [2], mute: Set<AudioDeviceID> = []
    static var vpThrows: Set<AudioDeviceID> = [], tapThrows: Set<AudioDeviceID> = [], moveReports = false
    static var uids: [AudioDeviceID: String] = [:], muteWith: [AudioDeviceID: Bool] = [:] // silent only with (true) or without voice processing
    static var made: [Weak] = []
    final class Weak { weak var e: AVAudioEngine?; init(_ e: AVAudioEngine) { self.e = e } }
    static func raise(_ why: String) throws {
        if !safe { bad.append("killed by an exception: \(why)") }
        throw Raised(why: why)
    }
    static func reset() { current = 1; mute = []; vpThrows = []; tapThrows = []; bluetooth = [2]; uids = [2: "airpods"]; muteWith = [:]; moveReports = false; out = []; logs = []; bad = []; made = []; changedAt = 0 }
}
final class AVAudioInputNode {
    unowned let e: AVAudioEngine
    var dev: AudioDeviceID?, block: TapBlock?, vp = false
    init(_ e: AVAudioEngine) { self.e = e }
    var on: AudioDeviceID { dev ?? Fake.current ?? 0 }
    var voiceProcessingOtherAudioDuckingConfiguration = Duck(enableAdvancedDucking: false, duckingLevel: .min)
    func outputFormat(forBus: Int) -> AVAudioFormat { AVAudioFormat(on == 2 ? 24000 : 48000, 1) }
    func installTap(onBus: Int, bufferSize: Int, format: AVAudioFormat, block b: @escaping TapBlock) {
        e.touched("installTap")
        if Fake.tapThrows.contains(on) { e.threw = true; try? Fake.raise("installTap") } else { block = b }
    }
    func removeTap(onBus: Int) { e.touched("removeTap"); block = nil }
    func setVoiceProcessingEnabled(_ v: Bool) throws {
        e.touched("setVoiceProcessingEnabled")
        if e.stopped { bad.append("voice processing changed on a closing engine") }
        if Fake.vpThrows.contains(on) { e.threw = true; try Fake.raise("setVoiceProcessingEnabled") }
        vp = v
    }
}
struct Duck { enum Level { case min }; let enableAdvancedDucking: Bool, duckingLevel: Level }
final class AVAudioEngine: NSObject {
    private(set) var isRunning = false
    var stopped = false, posting = false, threw = false
    lazy var inputNode = AVAudioInputNode(self)
    override init() { super.init(); Fake.made.append(.init(self)) }
    func touched(_ what: String) { if posting { bad.append("\(what) inside the change notification") }; if threw, !["removeTap", "stop"].contains(what) { bad.append("\(what) on an engine that threw") } }
    func prepare() { touched("prepare") }
    func start() throws {
        touched("start"); isRunning = true; stopped = false
        if inputNode.dev != nil, Fake.moveReports, !moved { moved = true; DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { [weak self] in self?.change() } }
    }
    private var moved = false
    func stop() { touched("stop"); isRunning = false; stopped = true }
    /// The hardware changed: the engine stops and says so from a queue of its own, waiting for the observers as the real one does.
    func change() {
        isRunning = false; Fake.changedAt = uptime()
        DispatchQueue.global().async { self.posting = true; NotificationCenter.default.post(name: .AVAudioEngineConfigurationChange, object: self); self.posting = false }
    }
    func hear(_ v: Float = 0.5) { if isRunning, !Fake.mute.contains(inputNode.on), Fake.muteWith[inputNode.on] != inputNode.vp { inputNode.block?(AVAudioPCMBuffer(v), AVAudioTime()) } }
    deinit { if uptime() - Fake.changedAt < 1.5 { bad.append("engine let go right after a device change") } }
}
/// safeaudio.m, by its Swift names.
enum SafeAudio {
    private static func guarded<T>(_ f: () throws -> T) throws -> T { Fake.safe = true; defer { Fake.safe = false }; return try f() }
    static func input(of e: AVAudioEngine) throws -> AVAudioInputNode { e.inputNode }
    static func format(of i: AVAudioInputNode) throws -> AVAudioFormat { i.outputFormat(forBus: 0) }
    static func use(_ d: AudioDeviceID, on i: AVAudioInputNode) throws { i.e.touched("use"); i.dev = d }
    static func voiceProcessing(on i: AVAudioInputNode) throws { try guarded { try i.setVoiceProcessingEnabled(true) } }
    static func run(_ f: () -> Void) throws { f() }
    static func tap(_ i: AVAudioInputNode, format: AVAudioFormat, block: @escaping TapBlock) throws {
        try guarded { i.installTap(onBus: 0, bufferSize: 1024, format: format, block: block); if i.block == nil { throw Raised(why: "installTap") } }
    }
    static func start(_ e: AVAudioEngine) throws { e.prepare(); try e.start() }
    static func close(_ e: AVAudioEngine) throws { e.inputNode.removeTap(onBus: 0); e.stop() }
}
enum InputDevice {
    static func picked() -> AudioDeviceID? { nil }
    static func current() -> AudioDeviceID? { Fake.current }
    static func builtIn() -> AudioDeviceID? { 1 }
    static func forListening() -> AudioDeviceID? { Fake.current.flatMap { Fake.bluetooth.contains($0) ? 1 : nil } }
    static func resolved(_ d: AudioDeviceID?) -> AudioDeviceID? { d ?? current() }
    static func isBluetooth(_ d: AudioDeviceID) -> Bool { Fake.bluetooth.contains(d) }
    static func uid(_ d: AudioDeviceID) -> String? { Fake.uids[d] }
    static func label(_ d: AudioDeviceID?) -> String { "mic \(resolved(d) ?? 0)" }
    static func list() -> [String: Any] { ["type": "mics"] }
    static func tries(picked: AudioDeviceID?, current: AudioDeviceID?, builtIn: AudioDeviceID?) -> [AudioDeviceID?] { picked != nil ? [picked] : [nil, current, builtIn] }
    static func use(_ d: AudioDeviceID, on i: AVAudioInputNode) -> Bool { i.e.touched("use"); i.dev = d; return true }
}
final class LivePCM {
    init?(from: AVAudioFormat) {}
    func convert(_ b: AVAudioPCMBuffer) -> Data { Data([1]) }
    static func message(_ d: Data) -> [String: Any] { ["type": "pcm"] }
}
final class MicHeard {
    static let wait = 1.5
    private var heard = false
    var sounded: Bool { heard }
    func note(_ b: AVAudioPCMBuffer) { heard = true }
    func again() { heard = false }
}
final class Recognizer { var got = 0; func cancel() {}; func append(_ b: AVAudioPCMBuffer) { got += 1 } }
final class Feed { var target: Recognizer?; func set(_ r: Recognizer?) { target = r }; func append(_ b: AVAudioPCMBuffer) { target?.append(b) } }
final class Gain { func apply(_ b: AVAudioPCMBuffer, rms: Float) {} }
enum LiveTest { static let url: URL? = nil; static var sink: ((AVAudioPCMBuffer) -> Void)? }
enum OutputMute { static func end() {} }

//SLICE live

final class Voice {
    enum Phase { case idle, wake, armed, holding, handsFree, finishing }
    var phase = Phase.idle, failed = false, wakeOn = false, wakeRetryAt = 0.0
    let autoGain = Gain(), feed = Feed(), liveMic = LiveMic()
    var engine: AVAudioEngine?, engineDevice: AudioDeviceID?, rec: Recognizer?, configObserver: NSObjectProtocol?
    var engineRestarted = false, takeRestarts = 0, micWatch = 0, silentReported = false, changeSettle: DispatchWorkItem?
    var silentMics: [AudioDeviceID?] = [], triedMics: [String] = []
    var lastDefaultInput: AudioDeviceID? = 1, defaultSettle: DispatchWorkItem?
    var backedOff = 0
    func makeRecognizer() -> Recognizer? { Recognizer() }
    func onLevel(_ v: Double) {}
    func cancel() { stopAudio(); rec = nil; phase = .idle }
    func stopWake() { stopAudio(); rec = nil; phase = .idle }
    func recycleWake(_ now: Double) { let r = Recognizer(); rec = r; feed.set(r) }
    func backOffWake(_ now: Double) { backedOff += 1 }
//SLICE openLiveMic
//SLICE follow
//SLICE audio
}

// ---------- the scenarios ----------
var failures = 0
func check(_ name: String, _ ok: Bool) { print("\(ok ? "ok" : "FAIL") \(name)"); if !ok { failures += 1 } }
func wait(_ s: Double) { RunLoop.main.run(until: Date().addingTimeInterval(s)) }
func engines() -> [AVAudioEngine] { Fake.made.compactMap { $0.e } }
func running() -> [AVAudioEngine] { engines().filter { $0.isRunning } }
func hear() { for e in running() { e.hear() } }
func clean(_ name: String) { check("\(name): nothing that crashes the helper\(bad.isEmpty ? "" : " (\(Array(Set(bad)).sorted().joined(separator: "; ")))")", bad.isEmpty) }
func pcm() -> Int { out.filter { $0["type"] as? String == "pcm" }.count }
func errors() -> [String] { out.compactMap { $0["type"] as? String == "error" ? $0["code"] as? String : nil } }
/// AirPods connect (or go): the default input moves, and the open engine reports several changes.
func move(_ v: Voice, to d: AudioDeviceID, _ eng: AVAudioEngine?) {
    Fake.current = d
    eng?.change(); v.defaultInputMoved(); wait(0.1)
    if let eng, !eng.isRunning { eng.change() }; v.defaultInputMoved(); wait(0.1)
    for e in running() where e !== eng { e.change() }
}

do { // A call on the Mac's mic when AirPods connect, and back again.
    Fake.reset(); let v = Voice()
    check("the call opens", v.liveMic.start() == nil); hear(); wait(0.1)
    let before = Fake.made.count
    move(v, to: 2, running().first); wait(1.2); hear(); wait(0.1)
    clean("AirPods connect in a call")
    check("AirPods connect: one reopening, on the AirPods, without voice processing", Fake.made.count == before + 1 && running().count == 1 && running()[0].inputNode.on == 2 && !running()[0].inputNode.vp && v.liveMic.mic == 2)
    out = []; hear(); wait(0.1); check("and the call hears", pcm() == 1 && errors().isEmpty)
    move(v, to: 1, running().first); wait(1.2); out = []; hear(); wait(0.1)
    clean("AirPods leave a call")
    check("AirPods leave: the call hears on the Mac's mic, with voice processing", running().count == 1 && running()[0].inputNode.on == 1 && running()[0].inputNode.vp && pcm() == 1)
    // Only the format changes (AirPods to call quality): the same mic, a new engine.
    let same = running().first; same?.change(); wait(0.9); out = []; hear(); wait(0.1)
    clean("a format change in a call")
    check("a format change: heard again on the same mic", pcm() == 1 && v.liveMic.mic == 1)
    // Hung up while a reopening waits.
    running().first?.change(); wait(0.2); v.liveMic.stop(); wait(1)
    check("hung up mid-change: the mic stays closed", running().isEmpty && !v.liveMic.running)
    clean("hanging up mid-change")
}
do { // AirPods that send nothing, then throw when voice processing is asked for (the 16:29 crash).
    Fake.reset(); Fake.current = 2; Fake.mute = [2]; Fake.vpThrows = [2]; let v = Voice()
    check("the call opens on AirPods", v.liveMic.start() == nil)
    wait(1.8); hear(); wait(0.1)
    clean("silent AirPods that refuse voice processing")
    check("silent AirPods: on to the Mac's mic, heard", v.liveMic.mic == 1 && pcm() >= 1 && errors().isEmpty)
    check("each try had an engine of its own: without voice processing, the two that threw (the default, then by name), the Mac's mic", Fake.made.count == 4 && Fake.made[1].e?.threw == true && Fake.made[2].e?.threw == true && running().first === Fake.made[3].e)
    v.liveMic.stop()
}
do { // A mic that refuses voice processing still carries the call; one that refuses the tap gives way.
    Fake.reset(); Fake.vpThrows = [1]; let v = Voice()
    check("no echo cancellation: the call opens without it", v.liveMic.start() == nil && running().first?.inputNode.vp == false)
    check("on a new engine, not the one that threw", Fake.made.count == 2 && Fake.made[0].e?.threw == true && running().first === Fake.made[1].e)
    clean("a mic that refuses voice processing"); v.liveMic.stop()
    Fake.reset(); Fake.current = 2; Fake.tapThrows = [2]
    check("the tap refused: the next mic", v.liveMic.start() == nil && v.liveMic.mic == 1)
    clean("a mic that refuses the tap"); v.liveMic.stop()
}
/// What a call that just opened is on: "2 with" is AirPods with voice processing. "" when it isn't one engine.
func on() -> String { running().count == 1 ? "\(running()[0].inputNode.on) \(running()[0].inputNode.vp ? "with" : "without")" : "" }
/// AirPods silent without voice processing: a first call that ends up heard with it, hung up at once or after the watchdog looked.
func learn(_ v: Voice, hangUp: Bool) -> Bool {
    Fake.reset(); Fake.current = 2; Fake.muteWith = [2: false]
    guard v.liveMic.start() == nil, on() == "2 without" else { return false }
    hear(); wait(1.7); hear(); wait(hangUp ? 0.1 : 1.7)
    defer { if hangUp { v.liveMic.stop() } }
    return on() == "2 with" && pcm() == 1
}
do { // The next call on the same AirPods starts with what was heard.
    let v = Voice(); check("AirPods heard only with voice processing: the first call finds it", learn(v, hangUp: true))
    let made = Fake.made.count; _ = v.liveMic.start()
    check("the second call opens that way at once (\(on()))", on() == "2 with" && Fake.made.count == made + 1)
    hear(); wait(1.7); check("and stays", on() == "2 with" && Fake.made.count == made + 1); v.liveMic.stop()
    // Other Bluetooth mics start as usual.
    Fake.bluetooth = [2, 3]; Fake.uids[3] = "headset"; Fake.current = 3; _ = v.liveMic.start()
    check("another Bluetooth mic doesn't inherit it (\(on()))", on() == "3 without"); v.liveMic.stop()
    // Remembered, but silent now: the other way, which is remembered instead.
    Fake.current = 2; Fake.muteWith = [2: true]; _ = v.liveMic.start(); let first = on(); hear(); wait(1.7)
    check("remembered but silent: the other way (\(first), \(on()))", first == "2 with" && on() == "2 without" && errors().isEmpty)
    hear(); v.liveMic.stop(); _ = v.liveMic.start(); check("and the next call starts there", on() == "2 without"); v.liveMic.stop()
    clean("remembering how AirPods were heard")
}
do { // Silent both ways: forgotten, and on to the Mac's mic.
    let v = Voice(); _ = learn(v, hangUp: true); Fake.mute = [2]; _ = v.liveMic.start(); let first = on(); wait(1.7); let second = on(); wait(1.6)
    check("silent both ways: on to the Mac's mic (\(first), \(second), \(on()))", first == "2 with" && second == "2 without" && on() == "1 with")
    v.liveMic.stop(); _ = v.liveMic.start(); check("and forgotten: the usual order again", on() == "2 without"); v.liveMic.stop()
}
do { // Reconnected under another AudioDeviceID, the AirPods are the same ones. Their sound was noted during the call.
    let v = Voice(); check("a call on AirPods goes on", learn(v, hangUp: false))
    Fake.uids = [:]; Fake.current = 1; v.liveMic.stop()
    Fake.bluetooth = [7]; Fake.uids = [7: "airpods"]; Fake.muteWith = [7: false]; Fake.current = 7; _ = v.liveMic.start()
    check("AirPods reconnected with another id: still remembered (\(on()))", on() == "7 with"); v.liveMic.stop()
}
do { // The default input moves and the open engine hears the new mic: that says nothing about the AirPods.
    Fake.reset(); Fake.current = 2; Fake.mute = [2]; let v = Voice(); _ = v.liveMic.start(); wait(1.7); let was = on()
    Fake.current = 1; hear(); v.liveMic.stop(); Fake.current = 2; _ = v.liveMic.start()
    check("the Mac's sound isn't taken for the AirPods'", was == "2 with" && on() == "2 without"); v.liveMic.stop()
}
do { // Remembered with voice processing, which throws this time (the 16:29 crash).
    let v = Voice(); _ = learn(v, hangUp: true); Fake.vpThrows = [2]; Fake.muteWith = [:]; let made = Fake.made.count
    check("voice processing throws in the remembered way: the call opens without it", v.liveMic.start() == nil && on() == "2 without")
    check("on a new engine", Fake.made.count == made + 2 && Fake.made[made].e?.threw == true && running().first === Fake.made[made + 1].e)
    clean("the remembered way throwing"); v.liveMic.stop()
}
do { // Sound still queued when the call hangs up isn't sent.
    Fake.reset(); let v = Voice(); _ = v.liveMic.start(); hear(); v.liveMic.stop(); wait(0.1)
    check("sound queued at hang-up isn't sent", pcm() == 0)
}
do { // Changes that never end: said once, no loop.
    Fake.reset(); let v = Voice(); _ = v.liveMic.start(); hear()
    for _ in 0 ..< 14 { running().first?.change(); wait(0.6) }
    check("changing over and over ends in an error the app hears about (\(errors()))", errors() == ["mic_silent"] && !v.liveMic.running)
    clean("changing over and over")
}
do { // A take whose AirPods switch to call quality keeps its recogniser.
    Fake.reset(); Fake.current = 2; let v = Voice(); v.phase = .holding; v.startAudio(); hear()
    let r = v.rec; running().first?.change(); wait(0.8); hear(); wait(0.1)
    clean("a format change in a take")
    check("the take goes on: same recogniser, still heard", v.rec === r && r!.got == 2 && v.phase == .holding)
    v.cancel(); wait(0.1)
}
do { // Wake listening on the built-in mic: naming the mic reports a change of its own.
    Fake.reset(); Fake.current = 2; Fake.moveReports = true; let v = Voice(); v.phase = .wake; v.wakeOn = true; v.startAudio(device: 1)
    wait(0.9); hear()
    check("the wake word's mic restarts once on the same engine", v.phase == .wake && Fake.made.count == 1 && running().count == 1 && v.rec!.got == 1)
    running().first?.change(); wait(0.8)
    check("a second change: it stops and waits", v.phase == .idle && v.backedOff == 1 && running().isEmpty)
    clean("the wake word's mic changing")
}
wait(6)
check("closed engines are let go in the end", engines().isEmpty)
clean("letting them go")
exit(failures == 0 ? 0 : 1)
