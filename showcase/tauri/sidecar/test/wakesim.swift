// "Ei Balu" again and again, for wake-again-swift.test.mjs: the voice helper's own code for the wake word, its mic and a
// call's (cut from main.swift and livemic.swift where //SLICE names it) on micsim.swift's fakes, with a clock of its own
// (minutes run in a moment). Letting go of a call's engine moves the audio devices, as it does on the Mac: macOS takes
// down what it made for voice processing, and every other engine stops.
import Foundation

// ---------- the clock: what the slices ask of Foundation, in made-up time ----------
enum Clock {
    static var now = 1000.0, order = 0
    static var due: [(at: Double, n: Int, run: () -> Void)] = []
    static func after(_ s: Double, _ f: @escaping () -> Void) { order += 1; due.append((now + s, order, f)) }
    /// Runs what's due by then, in order.
    static func run(to end: Double) {
        while let i = due.indices.filter({ due[$0].at <= end + 1e-9 }).min(by: { (due[$0].at, due[$0].n) < (due[$1].at, due[$1].n) }) {
            let d = due.remove(at: i)
            now = max(now, d.at)
            d.run()
        }
        now = max(now, end)
    }
}
struct ProcessInfo { static let processInfo = ProcessInfo(); var systemUptime: Double { Clock.now } }
struct Moment { let s: Double; static func now() -> Moment { Moment(s: 0) }; static func + (a: Moment, b: Double) -> Moment { Moment(s: a.s + b) } }
final class DispatchWorkItem {
    private var f: (() -> Void)?
    init(block: @escaping () -> Void) { f = block }
    func cancel() { f = nil }
    func perform() { let g = f; f = nil; g?() }
}
final class DispatchQueue {
    static let main = DispatchQueue()
    static func global() -> DispatchQueue { main }
    func async(execute f: @escaping () -> Void) { Clock.after(0, f) }
    func asyncAfter(deadline: Moment, execute f: @escaping () -> Void) { Clock.after(deadline.s, f) }
    func asyncAfter(deadline: Moment, execute w: DispatchWorkItem) { Clock.after(deadline.s) { w.perform() } }
}
final class NotificationCenter {
    static let `default` = NotificationCenter()
    final class Seat: NSObject { let object: AnyObject?, f: (Notification) -> Void; init(_ o: AnyObject?, _ f: @escaping (Notification) -> Void) { object = o; self.f = f } }
    private var seats: [Seat] = []
    func addObserver(forName: Notification.Name, object: AnyObject?, queue: DispatchQueue, using f: @escaping (Notification) -> Void) -> NSObjectProtocol { let s = Seat(object, f); seats.append(s); return s }
    func removeObserver(_ o: NSObjectProtocol) { seats.removeAll { $0 === o } }
    func post(name: Notification.Name, object: AnyObject) { for s in seats where s.object === object { s.f(Notification(name: name)) } }
}

//SLICE fakes

enum AVMediaType { case audio }
enum AVCaptureDevice {
    static func authorizationStatus(for: AVMediaType) -> AVAuthorizationStatus { .authorized }
    static func requestAccess(for: AVMediaType, _ f: @escaping (Bool) -> Void) { f(true) }
}
let dryRun = false
var noRecognizer = false

//SLICE wakeword

//SLICE live

final class Voice {
    enum Phase { case idle, wake, armed, holding, handsFree, finishing }
    final class Wave { func setLevel(_ v: Double) {} }
    var phase = Phase.idle, best = "", failed = false, blocked = false, chordAt = 0.0, heardAt = 0.0, voiceAt = 0.0, levelAt = 0.0
    let autoGain = Gain(), wave = Wave()
    var rec: Recognizer?, engine: AVAudioEngine?
//SLICE timing
//SLICE feed
//SLICE state
    func makeRecognizer() -> Recognizer? { noRecognizer ? nil : Recognizer() }
    func authorized(wake: Bool) -> Bool { true }
    func cancel() { stopAudio(); rec = nil; phase = .idle }
    func showListening(_ via: String, _ now: Double) {}
    func end(_ why: String) {}
    func finish() {}
    func finalize() {}
    /// The talk chord in Live: a tap, told to the app.
    var chord = false
    func arm(_ now: Double, highlight: Bool) { emit(["type": "live_toggle"]) }
    enum Keys { case talk, highlight }
    func tick() {
        let now = uptime(), started: Keys? = chord ? .talk : nil
        chord = false
//SLICE tick
        default: break
        }
    }
//SLICE liveBlock
//SLICE wake
//SLICE follow
//SLICE audio
//SLICE heard
}

// ---------- the room, and the app on the other side ----------
var failures = 0
func check(_ name: String, _ ok: Bool, _ more: String = "") { print("\(ok ? "ok" : "FAIL") \(name)\(more.isEmpty ? "" : " (\(more))")"); if !ok { failures += 1 } }
func engines() -> [AVAudioEngine] { Fake.made.compactMap { $0.e } }
func running() -> [AVAudioEngine] { engines().filter { $0.isRunning } }
func secs(_ s: Double) -> String { String(format: "%.2f s", s) }

final class Mac {
    let v = Voice()
    var inCall = false, paused = false
    var deaf = 0.0, longest = 0.0, total = 0.0 // while "Ei Balu" should be heard: seconds in a row, the most, and in all
    private var frame = 0
    init(picked: AudioDeviceID? = nil, airpods: Bool = false) {
        Fake.reset(); noRecognizer = false; Clock.due = []
        Fake.picked = picked; Fake.moveReports = true
        if airpods { Fake.current = 2 }
        // What a call's engine had made for it goes with it: the devices change and every other engine stops.
        Fake.onVoicedGone = { Clock.after(0.02) { for e in running() { e.change() } } }
        v.lastDefaultInput = Fake.current
        v.setLiveMode(true); v.setWake(true)
        go(3)
        fresh()
    }
    func fresh() { deaf = 0; longest = 0; total = 0 }
    /// The Mac runs that long: 60 ticks a second, and some room noise in every open mic.
    func go(_ s: Double) {
        for _ in 0 ..< Int((s * 60).rounded()) {
            Clock.run(to: Clock.now + 1.0 / 60)
            frame += 1
            if frame % 5 == 0 { for e in running() { e.hear(0.001) } }
            v.tick()
            for m in out { app(m) }
            out.removeAll { $0["type"] as? String != "error" }
            let should = v.wakeOn && !v.wakeHold && !paused && !inCall && Clock.now >= v.wakeCooldownUntil
            if should && !hears { deaf += 1.0 / 60; total += 1.0 / 60; longest = max(longest, deaf) } else { deaf = 0 }
        }
    }
    /// The wake word's recogniser would get what's said now.
    var hears: Bool { v.phase == .wake && v.feed.target != nil && v.feed.target === v.rec && running().contains { $0 === v.engine && !$0.dead && !Fake.mute.contains($0.inputNode.on) } }
    /// Said in the room; whether a call opened.
    func say(_ text: String = "Ei Balu") -> Bool {
        if hears { v.heardWhileWaiting(text) }
        go(0.1)
        return inCall
    }
    func app(_ m: [String: Any]) {
        switch m["type"] as? String {
        case "live_wake": if !paused { inCall = true; v.setLiveCapture(true) }
        case "live_toggle": if inCall { hangUp() }
        case "error": if inCall, m["mode"] as? String == "live" { out.removeAll { $0["type"] as? String == "error" }; hangUp() } // the call failed
        default: break
        }
    }
    func hangUp() { inCall = false; v.setLiveCapture(false) }
    func pause() { v.setPaused(true); paused = true; if inCall { hangUp() } }
    /// As the app does: what it says aloud holds the wake word before the mic is let go.
    func resume() { v.wakeHold = true; v.setPaused(false); paused = false; go(2); v.wakeHold = false }
    func clean(_ name: String) { check("\(name): nothing that crashes the helper", bad.isEmpty, Set(bad).sorted().joined(separator: "; ")) }
}
/// A device change every so many seconds, for that long. Returns how many engines opened.
func churn(_ m: Mac, every: Double, for s: Double) -> Int {
    let before = Fake.made.count
    for _ in 0 ..< Int(s / every) { for e in running() { e.change() }; m.go(every) }
    return Fake.made.count - before
}

// ---------- seven calls in a row, each ended another way ----------
let endings: [(String, (Mac) -> Void)] = [
    ("the keys", { $0.v.chord = true; $0.go(0.1) }),
    ("Esc", { $0.hangUp() }),
    ("the button", { $0.go(1); $0.hangUp() }),
    ("silence", { $0.go(120); $0.hangUp() }),
    ("an error", { m in Fake.mute = [1, 2, 3]; m.v.micChanged(); for _ in 0 ..< 200 where m.inCall { m.go(0.1) }; Fake.mute = [] }),
    ("a pause, and Resume", { $0.pause(); $0.go(3); $0.resume() }),
    ("another mic picked", { m in Fake.picked = Fake.picked == 3 ? 1 : 3; m.v.micChanged(); m.go(2); m.hangUp() }),
]
for (mic, make) in [("automatic", { Mac() }), ("a picked mic", { Mac(picked: 3) }), ("automatic, with AirPods", { Mac(airpods: true) })] {
    let m = make()
    var opened: [String] = [], missed: [String] = [], worst = 0.0, sum = 0.0
    for (i, (how, end)) in endings.enumerated() {
        if m.say() { opened.append(how) } else { missed.append("\(i + 1)"); m.inCall = true; m.v.setLiveCapture(true) }
        m.go(8); m.fresh(); end(m)
        check("\(mic), ended by \(how): the call's mic is closed", !m.inCall && !m.v.liveMic.running)
        // Right through the call's engine being let go of, 5 s later; longer after some.
        m.go(i % 2 == 0 ? 7 : 12); worst = max(worst, m.longest); sum += m.total
    }
    check("\(mic): 7 \"Ei Balu\", 7 calls", opened.count == 7, missed.isEmpty ? "" : "not heard: \(missed.joined(separator: ", "))")
    check("\(mic): never deaf for a second", worst < 1, "\(secs(worst)) at most, \(secs(sum)) in all")
    check("\(mic): and an 8th", m.say()); m.hangUp()
    m.clean(mic); m.go(14)
    check("\(mic): closed engines are let go in the end", engines().count == 1, "\(engines().count) left")
}

// ---------- what isn't Balu's doing ----------
do {
    let m = Mac(), opened = Fake.made.count
    m.v.engine?.change(); m.go(3)
    check("a device changes elsewhere: deaf for less than a second, on one new engine", m.longest < 1 && Fake.made.count == opened + 1 && m.hears, secs(m.longest))
    m.fresh(); Fake.current = 2; m.v.engine?.change(); m.v.defaultInputMoved(); m.go(4)
    check("AirPods connect: heard on the Mac's own mic", m.longest < 1 && m.hears && m.v.engine?.inputNode.on == 1, secs(m.longest))
    m.fresh(); Fake.current = 1; m.v.engine?.change(); m.v.defaultInputMoved(); m.go(4)
    check("and leave: still heard", m.longest < 1 && m.hears, secs(m.longest))
    // The default input is another one, but only the engine says so.
    m.go(25); m.fresh(); Fake.current = 2; m.v.engine?.change(); m.go(4)
    check("the mic to listen on is another one now: it moves there", m.longest < 1 && m.hears && m.v.engine?.inputNode.on == 1, secs(m.longest))
    m.clean("changes from outside")
}
do { // Changes that never end: a few engines at once, then one every so often; and it comes back.
    let m = Mac(), opened = churn(m, every: 0.6, for: 120)
    check("changes for 2 minutes: few engines opened", opened <= 18, "\(opened)")
    check("but it never gives up", opened >= 8, "\(opened)")
    m.fresh(); m.go(30)
    check("once they end, it listens again within 10 s", m.longest <= 10.6 && m.hears, secs(m.longest))
    m.go(25); m.fresh(); m.v.engine?.change(); m.go(3)
    check("and what happened before is forgotten", m.longest < 1 && m.hears, secs(m.longest))
    m.clean("changes without end")
}

// ---------- Resume, from the four places it can be asked ----------
for way in ["the shortcut", "the panel", "the big window", "the notice"] {
    let m = Mac(); _ = churn(m, every: 0.6, for: 60) // it was waiting its longest when it was paused
    m.pause(); m.go(2)
    if way == "the notice" { // its button opens the call again: the mic goes from the call to the wake word
        m.v.setPaused(false); m.paused = false; m.inCall = true; m.v.setLiveCapture(true); m.go(6); m.fresh(); m.hangUp()
    } else { m.fresh(); m.resume() }
    m.go(8)
    check("Resume from \(way): listening within a second", m.longest < 1 && m.hears, secs(m.longest))
    m.clean("Resume from \(way)")
}

// ---------- listening, but nothing comes ----------
do {
    let m = Mac(); m.go(10); let opened = Fake.made.count
    m.v.engine?.dead = true; m.go(4)
    check("the mic goes mute and says nothing: a new engine within 3 s", m.longest < 3 && m.hears && Fake.made.count == opened + 1, secs(m.longest))
    m.go(120)
    check("a mic that works is left alone", Fake.made.count == opened + 1)
    Clock.run(to: Clock.now + 3600); m.go(5) // the Mac slept
    check("and after an hour asleep too", Fake.made.count == opened + 1 && m.hears, "\(Fake.made.count - opened - 1) more")
    m.clean("a mute engine")
}
do { // No mic sends anything (the lid closed, a mute switch): tried now and then, said once, and heard when it's back.
    let m = Mac(); out = []; Fake.mute = [1, 2, 3]; let opened = Fake.made.count
    m.go(300)
    check("a mic that stays mute for 5 minutes: opened a few times", Fake.made.count - opened <= 12, "\(Fake.made.count - opened) engines")
    let later = Fake.made.count; m.go(300)
    check("and 5 more: once a minute", Fake.made.count - later <= 6, "\(Fake.made.count - later) engines")
    check("said once", out.filter { $0["code"] as? String == "mic_silent" }.count == 1)
    for _ in 0 ..< 1200 where m.v.wakeRetryAt - Clock.now < 59 { m.go(0.1) } // at the worst moment: a wait just began
    Fake.mute = []; m.fresh(); while !m.hears && m.longest < 70 { m.go(0.1) }
    check("and heard within a minute of its coming back", m.longest <= 60.6 && m.hears, secs(m.longest))
    m.go(1); var most = 0.0
    for _ in 0 ..< 100 { _ = churn(m, every: 0.6, for: 0.6); most = max(most, m.v.wakeRetryAt - Clock.now) }
    check("then the devices change without end: their wait is still 10 s at most", most > 5 && most <= 10, secs(most))
    m.fresh(); m.go(15)
    check("and once they end, it listens again", m.longest <= 10.6 && m.hears, secs(m.longest))
    Fake.mute = [1, 2, 3]; m.go(300); Fake.mute = []; m.fresh(); Fake.current = 2; m.v.defaultInputMoved(); m.go(3)
    check("mute, and another mic comes: listening at once", m.longest < 1 && m.hears, secs(m.longest))
    m.clean("a mute mic")
}
do { // The mic, or the recogniser, won't start: the same short waits.
    let m = Mac(); Fake.tapThrows = [1, 2, 3]; m.v.engine?.change(); m.go(60)
    check("no mic opens: still waiting", m.v.phase == .idle)
    Fake.tapThrows = []; m.fresh(); m.go(15)
    check("no mic opened: heard within 10 s of one that does", m.longest <= 10.6 && m.hears, secs(m.longest))
    m.go(25); noRecognizer = true; m.go(60); noRecognizer = false; m.fresh(); m.go(15)
    check("no recogniser: the same", m.longest <= 10.6 && m.hears, secs(m.longest))
    m.go(25); m.fresh(); m.v.onError(NSError(domain: "made up", code: 1)); m.go(5)
    check("one failure of the recogniser: back in a second", m.longest < 1.1 && m.hears, secs(m.longest))
    m.clean("what won't start")
}
do { // The wake word held off just after it started, as Balu speaks: listening as soon as it's let go.
    let m = Mac(); m.v.micChanged(); m.go(0.5); m.v.wakeHold = true; m.go(1); m.v.wakeHold = false; m.fresh(); m.go(2)
    check("held off right after it starts: heard once let go", m.longest < 0.1 && m.hears, secs(m.longest))
}

// ---------- the rules of 23/12 hold ----------
do {
    let m = Mac(); _ = m.say(); m.go(8); weak var call = running().first { $0.inputNode.vp }
    check("the call listens with voice processing", call != nil)
    m.hangUp(); m.go(4.8)
    check("its engine is kept for 5 s after it closes", call != nil)
    m.go(0.4)
    check("and let go of then", call == nil)
    m.go(1)
    m.clean("letting go")
    check("the log tells what moved the devices", logs.contains { $0.contains("letting go of 2 closed engines (1 with voice processing)") } && logs.contains { $0.contains("audio devices changed") && $0.contains("after letting engines go") && $0.contains("after closing a call's mic") })
    check("no mic is named in it", !logs.contains { ($0.hasPrefix("mic: ") || $0.hasPrefix("wake: ")) && $0.contains("mic 1") })
}
exit(failures == 0 ? 0 : 1)
