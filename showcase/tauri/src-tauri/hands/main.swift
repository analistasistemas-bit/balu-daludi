// Hands helper for Jarvis (macOS): lets the agent see one window or app, read its controls, and type,
// press keys or click into it. One command per run; prints one JSON object. Runs as a child of Jarvis,
// so macOS attributes Screen Recording and Accessibility to Jarvis.
//
//   jarvis-hands windows                      visible windows, front to back
//   jarvis-hands focus                        the window with the focus and the screen it's on, for looking only
//   jarvis-hands capture <out.jpg> front|app:<name>|window:<id>|screen|display:<id>
//   jarvis-hands locate front|app:<name>|window:<id>   which window that is, without capturing (for the animation)
//   jarvis-hands select <out.png>             drag to choose an area (built-in macOS selection UI)
//   jarvis-hands ui front|app:<name>          the window's buttons, fields, etc. with ids
//   jarvis-hands ui <target> all             its every phrase, page and browser bar apart, and whether that's all of it (for the sidecar's lock on a press only)
//   jarvis-hands act <json>                   {"app":"Brave","steps":[{"do":"focus","id":3},{"do":"type","text":"hi"}]}
//   jarvis-hands trusted [--prompt]           Accessibility permission status
//   jarvis-hands locate-control <target> <id>  where one control (from `ui`) is on screen, for pointing
//   jarvis-hands screencheck                  takes (and deletes) one test screenshot: {"seen": true|false}
//   jarvis-hands guide accessibility|screen [<Jarvis.app>] [--preview]  drag-me-in panel under System Settings (until stdin closes)
import AppKit
import ApplicationServices
import CoreGraphics
import Foundation
import ImageIO
import Security
import UniformTypeIdentifiers
import Vision

setvbuf(stdout, nil, _IOLBF, 0)
func out(_ o: [String: Any]) -> Never {
    giveBack()
    let d = (try? JSONSerialization.data(withJSONObject: o)) ?? Data("{}".utf8)
    print(String(data: d, encoding: .utf8) ?? "{}")
    exit(0)
}
func fail(_ msg: String) -> Never { out(["ok": false, "error": msg]) }

let me = ProcessInfo.processInfo.processIdentifier
let myParent = getppid()
// Never point at Jarvis itself (its overlay windows cover every screen).
func isJarvis(_ pid: pid_t) -> Bool {
    pid == me || pid == myParent || NSRunningApplication(processIdentifier: pid)?.bundleIdentifier == appID
}

// ---------- windows ----------

struct Win { let id: Int; let pid: pid_t; let app: String; let title: String; let x, y, w, h: Double }

func windows() -> [Win] {
    let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
    return list.compactMap { w in
        guard (w[kCGWindowLayer as String] as? Int) == 0,
              let id = w[kCGWindowNumber as String] as? Int,
              let pid = w[kCGWindowOwnerPID as String] as? Int32, !isJarvis(pid),
              let b = w[kCGWindowBounds as String] as? [String: Double],
              (b["Width"] ?? 0) > 80, (b["Height"] ?? 0) > 60 else { return nil }
        return Win(id: id, pid: pid, app: (w[kCGWindowOwnerName as String] as? String) ?? "?",
                   title: (w[kCGWindowName as String] as? String) ?? "", x: b["X"] ?? 0, y: b["Y"] ?? 0, w: b["Width"] ?? 0, h: b["Height"] ?? 0)
    }
}

let BROWSERS = ["Brave Browser", "Google Chrome", "Safari", "Arc", "Firefox", "Microsoft Edge", "Opera", "Vivaldi", "Chromium", "Orion", "Zen"]
/// App names compared without case or accents ("Música" = "musica").
func nameFold(_ s: String) -> String {
    s.folding(options: [.caseInsensitive, .diacriticInsensitive, .widthInsensitive], locale: nil).trimmingCharacters(in: .whitespacesAndNewlines)
}
/// How well an app fits a wanted name: 3 one of its names is it, 2 a shown name starts with it (or it with one),
/// 1 a shown name holds it (or it holds one), 0 not at all. shown: the names people see (window list owner,
/// localized name: "Editor de Texto" on a Portuguese Mac); ids: bundle id's last part and program file name
/// ("TextEdit"), matched whole only. "browser" fits any known browser.
func nameScore(shown: [String], ids: [String], _ want: String) -> Int {
    let w = nameFold(want)
    if w.isEmpty { return 0 }
    if ["browser", "web browser", "my browser"].contains(w) { return shown.contains { BROWSERS.contains($0) } ? 3 : 0 }
    let s = shown.map(nameFold).filter { !$0.isEmpty }
    if (s + ids.map(nameFold)).contains(w) { return 3 }
    if s.contains(where: { $0.hasPrefix(w) || w.hasPrefix($0) }) { return 2 }
    if s.contains(where: { $0.contains(w) || w.contains($0) }) { return 1 }
    return 0
}
/// nameScore for a running app, by every name it goes by, so its English and its translated name both find it.
func appScore(_ pid: pid_t, owner: String, _ want: String) -> Int {
    guard let a = NSRunningApplication(processIdentifier: pid) else { return nameScore(shown: [owner], ids: [], want) }
    let ids = [a.bundleIdentifier?.split(separator: ".").last.map(String.init), a.executableURL?.lastPathComponent,
               a.bundleURL?.deletingPathExtension().lastPathComponent].compactMap { $0 }
    return nameScore(shown: [owner, a.localizedName ?? ""], ids: ids, want)
}
/// The windows (front first) of the app that best fits a wanted name: its exact name before one starting with it,
/// before one holding it. Empty: no app fits.
func appWindows(_ all: [Win], _ want: String) -> [Win] {
    var memo: [pid_t: Int] = [:]
    let scored = all.map { w -> (Win, Int) in
        let s = memo[w.pid] ?? appScore(w.pid, owner: w.app, want)
        memo[w.pid] = s
        return (w, s)
    }
    let best = scored.map { $0.1 }.max() ?? 0
    return best > 0 ? scored.filter { $0.1 == best }.map { $0.0 } : []
}

/// A regular app: a Dock icon and normal windows. Background helpers and agents (menu-bar apps, automation drivers
/// such as Cua Driver) are never the app the user is working in.
func isRegular(_ pid: pid_t) -> Bool { NSRunningApplication(processIdentifier: pid)?.activationPolicy == .regular }
/// The window the user is working in ("front"): the frontmost app's when that's a regular app (windows() already
/// leaves Jarvis out). With Jarvis' own panel or a background helper in front, the regular app with the highest
/// window on screen: the one the user was last in. nil when no regular app has a window: never a guess.
func userWindow(_ all: [Win], frontPid: pid_t?, regular: (pid_t) -> Bool) -> Win? {
    let mine = all.filter { regular($0.pid) }
    if let f = frontPid, let w = mainWindow(mine.filter { $0.pid == f }) { return w }
    guard let top = mine.first else { return nil }
    return mainWindow(mine.filter { $0.pid == top.pid })
}
let NO_FRONT = "No matching window is open: I can't tell which app the user is in. Ask them to name the app, or to click its window once and ask again."

/// Resolves a target to a window. "front" = the app the user is in (userWindow), never Jarvis or a background helper.
func resolve(_ target: String) -> Win? {
    let w = resolveWin(target)
    if BG, let w { bgPid = w.pid }
    return w
}
/// An app's window to use, from its windows front to back: the frontmost one, passing over small untitled ones
/// floating above a much bigger window (CapCut's EditPilot button). Capturing one of those gave the big window's
/// picture with the button's bounds, so drawings landed squeezed into the button's corner.
func mainWindow(_ wins: [Win]) -> Win? {
    let big = wins.map { $0.w * $0.h }.max() ?? 0
    return wins.first { !$0.title.isEmpty || $0.w * $0.h >= big * 0.05 } ?? wins.first
}

// The same app's windows that opened over the plan's window (a new document, a dialog), front first, at most 3;
// all of that app's windows when the plan's window has closed. Never the older windows behind it.
func newerWindows(_ all: [Win], pinned: Win) -> [Win] {
    let own = all.filter { $0.pid == pinned.pid }
    return Array((own.firstIndex { $0.id == pinned.id }.map { own[..<$0] } ?? own[...]).prefix(3))
}

// The plan's window as it is now (it may have moved or been resized); once it has closed, that app's front window.
// nil: the app has no window open.
func currentWindow(_ all: [Win], pinned: Win) -> Win? {
    all.first { $0.id == pinned.id } ?? mainWindow(all.filter { $0.pid == pinned.pid })
}

/// What a window capture really shows, when it isn't just the window: macOS adds the window's child windows
/// (CapCut's EditPilot button hangs past its corner), so the picture covers both. nil: the window alone.
func shotArea(_ w: Win, _ all: [Win], _ px: [Int]) -> CGRect? {
    let own = CGRect(x: w.x, y: w.y, width: w.w, height: w.h)
    let group = all.filter { $0.pid == w.pid && $0.id != w.id }.map { CGRect(x: $0.x, y: $0.y, width: $0.w, height: $0.h) }
        .filter { $0.intersects(own) }.reduce(own) { $0.union($1) }
    guard group != own, px.count == 2, px[1] > 0 else { return nil }
    let ratio = Double(px[0]) / Double(px[1]), off = { (r: CGRect) in abs(r.width / r.height - ratio) }
    return off(group) < off(own) ? group : nil
}

func resolveWin(_ target: String) -> Win? {
    let all = windows()
    if target == "front" {
        return userWindow(all, frontPid: NSWorkspace.shared.frontmostApplication?.processIdentifier, regular: isRegular)
    }
    if target.hasPrefix("window:"), let id = Int(target.dropFirst(7)) { return all.first { $0.id == id } }
    if target.hasPrefix("app:") {
        let name = String(target.dropFirst(4))
        if let w = mainWindow(appWindows(all, name)) { return w }
        // Running but no visible window (hidden or minimised): bring it forward and look again.
        let running = NSWorkspace.shared.runningApplications.filter { !isJarvis($0.processIdentifier) }
            .map { ($0, appScore($0.processIdentifier, owner: "", name)) }
        let best = running.map { $0.1 }.max() ?? 0
        if best > 0, let app = running.first(where: { $0.1 == best })?.0 {
            app.unhide()
            app.activate(options: [.activateAllWindows])
            Thread.sleep(forTimeInterval: 0.6)
            return windows().first { $0.pid == app.processIdentifier }
        }
    }
    return nil
}

// ---------- the window with the focus (`focus`), for looking only ----------
// Apart from windows() and userWindow(), which say where to act: this one also knows the layers, apps without a Dock
// icon, Jarvis' own windows and the screens.

struct Pane { let win: Win; let layer: Int; let ours: Bool; let regular: Bool }
struct Monitor { let id: Int; let main: Bool; let rect: CGRect }
struct FocusPick {
    var window: Pane?, monitor = 0, own = "nenhuma", reason = "nenhuma", sure = false
    var skipped: [(app: String, layer: Int, why: String)] = []
}
/// Which window has the focus. all: every window, front to back; frontOurs: Jarvis is the app in front; focused: the
/// front app's focused window, by Accessibility. The front app's focused window, Dock icon or not. With Jarvis in
/// front, the ordinary window right behind it, and `own` says so. Else what's on top, with sure: false.
func focusPick(_ all: [Pane], frontPid: pid_t?, frontOurs: Bool, focused: (rect: CGRect, title: String)?, monitors: [Monitor]) -> FocusPick {
    let box = { (w: Win) in CGRect(x: w.x, y: w.y, width: w.w, height: w.h) }
    let big = { (w: Win) in w.w > 80 && w.h > 60 }
    let area = { (r: CGRect) -> Double in r.isNull ? 0 : Double(r.width * r.height) }
    var p = FocusPick()
    if !frontOurs, let pid = frontPid {
        let mine = all.filter { $0.win.pid == pid && !$0.ours && big($0.win) }
        if let f = focused {
            let same = mine.filter { let r = box($0.win); return abs(r.minX - f.rect.minX) <= 2 && abs(r.minY - f.rect.minY) <= 2 && abs(r.width - f.rect.width) <= 2 && abs(r.height - f.rect.height) <= 2 }
            // Windows stacked at the same size: the title tells them apart.
            if let w = same.first(where: { $0.win.title == f.title }) ?? same.first { p.window = w; p.reason = w.regular ? "foco" : "acessorio"; p.sure = true }
        }
        let plain = mine.filter { $0.layer == 0 && $0.regular }
        if p.window == nil, let w = mainWindow(plain.map { $0.win }) { p.window = plain.first { $0.win.id == w.id }; p.reason = "empilhamento"; p.sure = plain.count == 1 }
    }
    if p.window == nil {
        let plain = all.filter { !$0.ours && $0.layer == 0 && $0.regular && big($0.win) }
        if let top = plain.first, let w = mainWindow(plain.filter { $0.win.pid == top.win.pid }.map { $0.win }) {
            p.window = plain.first { $0.win.id == w.id }; p.reason = "empilhamento"; p.sure = frontOurs
        }
    }
    p.monitor = monitors.firstIndex { $0.main } ?? 0
    let r = p.window.map { box($0.win) }
    if let r {
        var most = 0.0
        for (i, m) in monitors.enumerated() { let a = area(m.rect.intersection(r)); if a > most { most = a; p.monitor = i } }
    }
    if frontOurs { p.own = "frente" }
    for x in all {
        if x.win.id == p.window?.win.id { break }
        if let r, area(box(x.win).intersection(r)) <= 0 { continue }
        // Jarvis' see-through windows are as big as a screen: they cover nothing.
        if x.ours, r != nil, !monitors.contains(where: { area($0.rect.intersection(box(x.win))) >= area($0.rect) * 0.9 }) { p.own = "cobre" }
        if p.skipped.count < 5 { p.skipped.append((x.win.app, x.layer, x.ours ? "balu" : x.layer != 0 ? "camada" : !big(x.win) ? "pequena" : !x.regular ? "sem-dock" : "outra")) }
    }
    return p
}
/// Made-up windows and screens for --self-test and sidecar/test/focus-swift.test.mjs.
func focusCases() -> [(String, Bool)] {
    let one = [Monitor(id: 1, main: true, rect: CGRect(x: 0, y: 0, width: 1512, height: 982))]
    let two = one + [Monitor(id: 2, main: false, rect: CGRect(x: -1920, y: -100, width: 1920, height: 1080))]
    func pane(_ id: Int, _ pid: pid_t, _ app: String, _ x: Double, _ y: Double, _ w: Double, _ h: Double, title: String = "", layer: Int = 0, ours: Bool = false, regular: Bool = true) -> Pane {
        Pane(win: Win(id: id, pid: pid, app: app, title: title, x: x, y: y, w: w, h: h), layer: layer, ours: ours, regular: regular)
    }
    func at(_ p: Pane, title: String? = nil) -> (rect: CGRect, title: String) { (CGRect(x: p.win.x, y: p.win.y, width: p.win.w, height: p.win.h), title ?? p.win.title) }
    let slack = pane(1, 10, "Slack", 0, 40, 1400, 900), left = pane(2, 20, "Google Chrome", -1900, -50, 1600, 1000, title: "A"), twin = pane(3, 20, "Google Chrome", -1900, -50, 1600, 1000, title: "B")
    let handy = pane(4, 30, "Handy", 300, 200, 900, 600), balu = pane(5, 40, "Balu", 200, 150, 1000, 700, ours: true, regular: false), glass = pane(6, 40, "Balu", 0, 0, 1512, 982, layer: 26, ours: true, regular: false)
    let tail = pane(7, 50, "Tailscale", 600, 100, 500, 400, regular: false), float = pane(8, 60, "Notas", 400, 300, 300, 300, layer: 3)
    let a = focusPick([left, slack], frontPid: 20, frontOurs: false, focused: at(left), monitors: two)
    let b = focusPick([balu, left, slack], frontPid: 40, frontOurs: true, focused: nil, monitors: two)
    let d = focusPick([left, twin, slack], frontPid: 20, frontOurs: false, focused: at(twin), monitors: two)
    let e = focusPick([slack], frontPid: 20, frontOurs: false, focused: nil, monitors: two)
    let f = focusPick([glass, balu, handy], frontPid: 40, frontOurs: true, focused: nil, monitors: one)
    let g = focusPick([glass, float, handy], frontPid: 30, frontOurs: false, focused: at(handy), monitors: one)
    let h = focusPick([tail, handy], frontPid: 50, frontOurs: false, focused: at(tail), monitors: one)
    let idle = focusPick([tail, handy], frontPid: 30, frontOurs: false, focused: at(handy), monitors: one)
    let lost = focusPick([left, twin], frontPid: 20, frontOurs: false, focused: (CGRect(x: 1, y: 1, width: 300, height: 200), "sheet"), monitors: two)
    let none = focusPick([glass], frontPid: 40, frontOurs: true, focused: nil, monitors: one)
    return [
        ("the focused window and its screen, left of the main one", a.window?.win.id == 2 && a.monitor == 1 && a.reason == "foco" && a.sure && a.own == "nenhuma"),
        ("Jarvis in front: the ordinary window behind it", b.window?.win.id == 2 && b.monitor == 1 && b.own == "frente" && b.reason == "empilhamento"),
        ("two windows of one app: the focused one, by its title", d.window?.win.id == 3 && d.sure),
        ("the front app has no window: what's on top, and not sure", e.window?.win.id == 1 && e.reason == "empilhamento" && !e.sure),
        ("Jarvis' window over it: said, and in the skipped ones", f.window?.win.id == 4 && f.own == "cobre" && f.skipped.map { $0.why } == ["balu", "balu"] && f.skipped.map { $0.layer } == [26, 0]),
        ("Jarvis' see-through window covers nothing; a floating panel isn't the focus", g.window?.win.id == 4 && g.own == "nenhuma" && g.skipped.map { $0.why } == ["balu", "camada"]),
        ("an app without a Dock icon that really has the focus", h.window?.win.id == 7 && h.reason == "acessorio" && h.sure),
        ("one that's only on top doesn't", idle.window?.win.id == 4 && idle.skipped.map { $0.why } == ["sem-dock"]),
        ("a focused window that isn't in the list: that app's, never another's, and not sure", lost.window?.win.pid == 20 && !lost.sure),
        ("no window at all: the main screen", none.window == nil && none.monitor == 0 && none.reason == "nenhuma" && !none.sure),
    ]
}
/// Every window on screen with its layer, front to back, Jarvis' own too.
func panes() -> [Pane] {
    let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
    var known: [pid_t: (ours: Bool, regular: Bool)] = [:]
    return list.compactMap { w in
        guard let id = w[kCGWindowNumber as String] as? Int, let pid = w[kCGWindowOwnerPID as String] as? Int32,
              let b = w[kCGWindowBounds as String] as? [String: Double], (w[kCGWindowAlpha as String] as? Double ?? 1) > 0 else { return nil }
        let k = known[pid] ?? (isJarvis(pid) || Shot.isOurs(pid), isRegular(pid))
        known[pid] = k
        return Pane(win: Win(id: id, pid: pid, app: (w[kCGWindowOwnerName as String] as? String) ?? "?", title: (w[kCGWindowName as String] as? String) ?? "",
                             x: b["X"] ?? 0, y: b["Y"] ?? 0, w: b["Width"] ?? 0, h: b["Height"] ?? 0), layer: w[kCGWindowLayer as String] as? Int ?? 0, ours: k.ours, regular: k.regular)
    }
}
/// The screens in use: the main one first, then left to right.
func monitors() -> [Monitor] {
    var ids = [CGDirectDisplayID](repeating: 0, count: 16), n: UInt32 = 0
    CGGetActiveDisplayList(16, &ids, &n)
    let main = CGMainDisplayID()
    return ids.prefix(Int(n)).map { Monitor(id: Int($0), main: $0 == main, rect: CGDisplayBounds($0)) }
        .sorted { ($0.main ? 0 : 1, $0.rect.minX, $0.rect.minY) < ($1.main ? 0 : 1, $1.rect.minX, $1.rect.minY) }
}
func rectInts(_ r: CGRect) -> [Int] { [Int(r.minX), Int(r.minY), Int(r.width), Int(r.height)] }

func winInfo(_ w: Win) -> [String: Any] { ["id": w.id, "app": w.app, "title": w.title, "bounds": [Int(w.x), Int(w.y), Int(w.w), Int(w.h)]] }

func run(_ path: String, _ args: [String]) -> Int32 {
    let p = Process(); p.executableURL = URL(fileURLWithPath: path); p.arguments = args
    p.standardOutput = FileHandle.nullDevice; p.standardError = FileHandle.nullDevice
    do { try p.run() } catch { return -1 }
    p.waitUntilExit()
    return p.terminationStatus
}

// ---------- accessibility tree ----------

func attr(_ el: AXUIElement, _ name: String) -> AnyObject? {
    var v: AnyObject?
    return AXUIElementCopyAttributeValue(el, name as CFString, &v) == .success ? v : nil
}
func str(_ el: AXUIElement, _ name: String) -> String? {
    guard let v = attr(el, name) else { return nil }
    if let s = v as? String { return s.isEmpty ? nil : s }
    if let n = v as? NSNumber { return n.stringValue }
    return nil
}
/// Several attributes in one round trip to the app: each attr() call is its own message to the app, and walking a
/// web page makes thousands of them. Missing attributes come back nil. Falls back to one call each if the app refuses.
func attrs(_ el: AXUIElement, _ names: [String]) -> [AnyObject?] {
    var v: CFArray?
    guard AXUIElementCopyMultipleAttributeValues(el, names as CFArray, AXCopyMultipleAttributeOptions(rawValue: 0), &v) == .success,
          let arr = v as [AnyObject]?, arr.count == names.count else { return names.map { attr(el, $0) } }
    return arr.map { x in
        if x is NSNull { return nil }
        if CFGetTypeID(x) == AXValueGetTypeID(), AXValueGetType(x as! AXValue) == .axError { return nil }
        return x
    }
}
/// str() for a value already fetched.
func strOf(_ v: AnyObject?) -> String? {
    if let s = v as? String { return s.isEmpty ? nil : s }
    if let n = v as? NSNumber { return n.stringValue }
    return nil
}
/// A field whose text can't be told isn't an empty one: it gave no text, and why isn't "there is none", or it says how
/// many characters it has. (One alone may be the line break an empty web field ends with.)
func unreadField(text: Bool, error: AXError, count: Int?) -> Bool {
    (count ?? 0) > 1 || (!text && error != .noValue)
}
func unread(_ el: AXUIElement, _ v: AnyObject?) -> Bool {
    if strOf(v) != nil { return false }
    var raw: CFTypeRef?
    let e = AXUIElementCopyAttributeValue(el, kAXValueAttribute as CFString, &raw), now = raw as AnyObject?
    if strOf(now) != nil { return true } // it changed since: the next look tells
    return unreadField(text: now is String, error: e, count: (attr(el, kAXNumberOfCharactersAttribute) as? NSNumber)?.intValue)
}
/// frame() from already-fetched position and size.
func frameOf(_ p: AnyObject?, _ s: AnyObject?) -> CGRect? {
    guard let p, let s, CFGetTypeID(p) == AXValueGetTypeID(), CFGetTypeID(s) == AXValueGetTypeID() else { return nil }
    var pt = CGPoint.zero, sz = CGSize.zero
    guard AXValueGetValue(p as! AXValue, .cgPoint, &pt), AXValueGetValue(s as! AXValue, .cgSize, &sz) else { return nil }
    return CGRect(origin: pt, size: sz)
}
func frame(_ el: AXUIElement) -> CGRect? {
    guard let p = attr(el, kAXPositionAttribute), let s = attr(el, kAXSizeAttribute) else { return nil }
    var pt = CGPoint.zero, sz = CGSize.zero
    guard AXValueGetValue(p as! AXValue, .cgPoint, &pt), AXValueGetValue(s as! AXValue, .cgSize, &sz) else { return nil }
    return CGRect(origin: pt, size: sz)
}

let INTERACTIVE: Set<String> = ["AXButton", "AXTextField", "AXTextArea", "AXSearchField", "AXSecureTextField", "AXCheckBox", "AXRadioButton",
                                "AXPopUpButton", "AXComboBox", "AXMenuButton", "AXLink", "AXSlider", "AXTab", "AXDisclosureTriangle", "AXIncrementor",
                                "AXDateField", "AXTimeField", "AXDateTimeArea"]
let ROLE_NAME: [String: String] = ["AXButton": "button", "AXTextField": "text field", "AXTextArea": "text area", "AXSearchField": "search field",
                                   "AXSecureTextField": "password field", "AXCheckBox": "checkbox", "AXRadioButton": "radio", "AXPopUpButton": "dropdown",
                                   "AXComboBox": "combo box", "AXMenuButton": "menu button", "AXLink": "link", "AXSlider": "slider", "AXTab": "tab",
                                   "AXDisclosureTriangle": "disclosure", "AXIncrementor": "stepper",
                                   "AXDateField": "date field", "AXTimeField": "time field", "AXDateTimeArea": "date field"]

/// The app's accessibility window that is the same window as `w` (by position and size), so apps with
/// several windows are read from the one that was asked for, not whichever has focus.
func axWindow(_ app: AXUIElement, _ w: Win?) -> AXUIElement? {
    let all = attr(app, kAXWindowsAttribute) as? [AXUIElement] ?? []
    if let w {
        let want = CGRect(x: w.x, y: w.y, width: w.w, height: w.h)
        let same = all.filter { frame($0).map { abs($0.minX - want.minX) <= 2 && abs($0.minY - want.minY) <= 2 && abs($0.width - want.width) <= 2 && abs($0.height - want.height) <= 2 } ?? false }
        // Windows stacked at the same size (Safari's often are): the title tells them apart.
        if let m = same.first(where: { str($0, kAXTitleAttribute) == w.title }) ?? same.first { return m }
    }
    if let f = attr(app, kAXFocusedWindowAttribute) { return (f as! AXUIElement) }
    return all.first
}

/// Walks the window's tree and numbers every control. Ids are stable for the same walk, so
/// `act` re-walks and finds the element that has the id now, whatever it's called: only expect.target checks its role and label.
func frontPid() -> pid_t? { NSWorkspace.shared.frontmostApplication?.processIdentifier }

/// Brings the window's app forward and waits until macOS reports it frontmost (up to ~1.2 s).
func bringToFront(_ w: Win, _ app: AXUIElement, raise: Bool = true) -> Bool {
    if BG, !fgActive { return true }
    if frontPid() == w.pid { return true }
    let run = NSRunningApplication(processIdentifier: w.pid)
    for attempt in 0..<3 {
        run?.unhide()
        run?.activate(options: [.activateAllWindows])
        AXUIElementSetAttributeValue(app, kAXFrontmostAttribute as CFString, kCFBooleanTrue)
        if raise, let win = axWindow(app, w) { AXUIElementPerformAction(win, kAXRaiseAction as CFString) }
        if attempt == 2, let url = run?.bundleURL {
            // Last resort: open the app again, which macOS always honours.
            let cfg = NSWorkspace.OpenConfiguration(); cfg.activates = true
            NSWorkspace.shared.openApplication(at: url, configuration: cfg) { _, _ in }
        }
        // Opening the app again is asynchronous, so give the last attempt longer.
        for _ in 0..<(attempt == 2 ? 40 : 8) {
            RunLoop.current.run(until: Date().addingTimeInterval(0.05))
            if frontPid() == w.pid { Thread.sleep(forTimeInterval: 0.1); return true }
        }
    }
    return frontPid() == w.pid
}

/// A field with no label of its own: the text just before it in its row (many forms put the label in a
/// plain element next to the field instead of a linked <label>).
func nearbyLabel(_ e: AXUIElement) -> String? {
    var cur = e
    for _ in 0..<3 {
        guard let parent = attr(cur, kAXParentAttribute).map({ $0 as! AXUIElement }),
              let kids = attr(parent, kAXChildrenAttribute) as? [AXUIElement],
              let at = kids.firstIndex(where: { CFEqual($0, cur) }) else { return nil }
        for sib in kids[..<at].reversed() {
            var stack: [(AXUIElement, Int)] = [(sib, 0)]
            while let (el, d) = stack.popLast() {
                let role = axRole(el)
                if FIELD_ROLES.contains(role) || INTERACTIVE.contains(role) { break }
                if role == "AXStaticText", let t = str(el, kAXValueAttribute), t.trimmingCharacters(in: .whitespaces).count >= 2 {
                    return String(t.trimmingCharacters(in: .whitespacesAndNewlines).prefix(60))
                }
                if d < 3 { stack += ((attr(el, kAXChildrenAttribute) as? [AXUIElement]) ?? []).reversed().map { ($0, d + 1) } }
            }
        }
        cur = parent
    }
    return nil
}

/// Controls scrolled out of view come after the visible ones (marked offscreen), so long pages and chat
/// histories can't push what's actually on screen off the list.
func walk(_ app: AXUIElement, _ w: Win? = nil, limit: Int = 260) -> [(AXUIElement, [String: Any])] {
    guard let root = axWindow(app, w) else { return [] }
    let view = w.map { CGRect(x: $0.x, y: $0.y, width: $0.w, height: $0.h) } ?? frame(root) ?? .infinite
    var found: [(AXUIElement, [String: Any])] = [], hidden: [(AXUIElement, [String: Any])] = []
    var stack: [(AXUIElement, Int)] = [(root as! AXUIElement, 0)]
    var visited = 0
    while let (el, depth) = stack.popLast(), found.count < limit, visited < 8000 {
        visited += 1
        let rc = attrs(el, [kAXRoleAttribute, kAXChildrenAttribute])
        let role = strOf(rc[0]) ?? ""
        // Everything a control's line needs, in one round trip.
        let c = INTERACTIVE.contains(role) ? attrs(el, [kAXPositionAttribute, kAXSizeAttribute, kAXEnabledAttribute, kAXTitleAttribute, kAXDescriptionAttribute,
                                                        "AXPlaceholderValue", kAXHelpAttribute, kAXTitleUIElementAttribute, kAXValueAttribute, kAXFocusedAttribute]) : []
        if !c.isEmpty, let f = frameOf(c[0], c[1]), f.width > 1, f.height > 1 {
            if (c[2] as? Bool) != false {
                let title = strOf(c[3]), placeholder = strOf(c[5])
                var label = title ?? strOf(c[4]) ?? placeholder ?? strOf(c[6]) ?? ""
                if label.isEmpty, let t = c[7], CFGetTypeID(t) == AXUIElementGetTypeID() { label = str(t as! AXUIElement, kAXValueAttribute) ?? "" }
                if label.isEmpty, FIELD_ROLES.contains(role) { label = nearbyLabel(el) ?? "" }
                // A placeholder alone hides the real label ("e.g. Jane Doe" is the Full Name field): add the label too.
                if FIELD_ROLES.contains(role), title == nil, let ph = placeholder, label == ph, let near = nearbyLabel(el), near != ph { label = "\(near) (\(ph))" }
                var item: [String: Any] = ["role": ROLE_NAME[role] ?? role, "bounds": [Int(f.minX), Int(f.minY), Int(f.width), Int(f.height)]]
                item.merge(nameInfo("label", label)) { $1 }
                if role != "AXSecureTextField", let v = strOf(c[8]), !v.isEmpty { item["value"] = String(v.prefix(80)) }
                else if TEXT_BOXES.contains(role), str(el, kAXSubroleAttribute) != "AXSecureTextField", unread(el, c[8]) { item["unread"] = true }
                if (c[9] as? Bool) == true { item["focused"] = true }
                // Mostly on screen counts as visible; a sliver at the edge doesn't.
                let seen = view.intersection(f)
                if !seen.isNull, seen.width * seen.height >= f.width * f.height * 0.5 { found.append((el, item)) }
                else if hidden.count < 40 { item["offscreen"] = true; hidden.append((el, item)) }
            }
        }
        if depth < 40, let kids = rc[1] as? [AXUIElement] {
            for k in kids.reversed() { stack.append((k, depth + 1)) }
        }
    }
    return (found + hidden.prefix(max(0, limit - found.count))).enumerated().map { i, c in
        var item = c.1; item["id"] = i + 1; return (c.0, item)
    }
}

/// Any visible element whose text matches `query` (labels, headings, version numbers, plain text), best first:
/// exact matches, then whole words, then contains; on screen in this window; smallest first (the text, not its container).
/// off: then the ones scrolled out of view too, marked offscreen.
func findText(_ app: AXUIElement, _ w: Win, _ query: String, off: Bool = false) -> [[String: Any]] {
    let on = findTextEls(app, w, query).map { $0.1 }
    return off ? on + outOfView(findTextEls(app, w, query, hidden: true, limit: .max).map { $0.1 }, CGRect(x: w.x, y: w.y, width: w.w, height: w.h)) : on
}
func outOfView(_ hits: [[String: Any]], _ win: CGRect) -> [[String: Any]] {
    hits.filter { m in (m["bounds"] as? [Int]).map { $0.count == 4 && !win.intersects(CGRect(x: $0[0], y: $0[1], width: $0[2], height: $0[3])) } ?? false }
        .prefix(8).map { $0.merging(["offscreen": true]) { $1 } }
}

/// How text (lowercased, trimmed) holds the query: 0 the whole text, 1 a whole word or phrase in it, 2 only inside other
/// words. Joined by . : _ / @ or \ isn't a word of its own: "speed" in a clip called "MTLSVideoP:speed.mp4" is part of a
/// name. (\b fails when the text starts or ends with a symbol, like "$1,250".)
/// Text as click_text compares it: lowercased, with "…" (one character) spelled as the three dots a model writes.
func textFold(_ s: String) -> String { s.lowercased().replacingOccurrences(of: "\u{2026}", with: "...") }
/// The ways the same words may be written on screen, for matching against pixels read as they are ("…" or "...").
func dotSpellings(_ q: String) -> [String] {
    var out = [q]
    for alt in [q.replacingOccurrences(of: "...", with: "\u{2026}"), q.replacingOccurrences(of: "\u{2026}", with: "...")] where !out.contains(alt) { out.append(alt) }
    return out
}
func matchScore(_ low: String, _ q: String) -> Int {
    if low == q { return 0 }
    let pat = "(?<![\\p{L}\\p{N}_./:@\\\\])\(NSRegularExpression.escapedPattern(for: q))(?![\\p{L}\\p{N}_])(?![./:@\\\\][\\p{L}\\p{N}])"
    return low.range(of: pat, options: .regularExpression) != nil ? 1 : 2
}

/// A dialog or sheet in front of a page or window. Chrome gives every ARIA role=dialog the AXApplicationDialog subrole,
/// modal or not (a cookie banner, Gmail's compose pane), so one only hides what's under it unless it is modal.
func isModal(_ role: String, _ subrole: String) -> Bool { role == "AXSheet" || subrole == "AXApplicationDialog" || subrole == "AXDialog" }
struct TextRank { let score: Int; let dialog: Bool; let web: Bool; let area: CGFloat }
/// Which of two text hits click_text takes first: the closer match, then one inside a dialog, then words in the page
/// over the browser's own tabs and toolbar (a tab titled "Sign in"), then the smaller one.
func textHitFirst(_ a: TextRank, _ b: TextRank) -> Bool {
    a.score != b.score ? a.score < b.score : a.dialog != b.dialog ? a.dialog : a.web != b.web ? a.web : a.area < b.area
}
/// Text hits in click order, without those behind a dialog: a hit outside every dialog whose middle lies under one
/// can't be clicked (a "Public" cell in the table behind YouTube Studio's visibility dialog).
func rankTextHits<T>(_ hits: [(rank: TextRank, frame: CGRect, el: T)], dialogs: [CGRect]) -> [T] {
    hits.filter { h in h.rank.dialog || !dialogs.contains { $0.contains(CGPoint(x: h.frame.midX, y: h.frame.midY)) } }
        .sorted { textHitFirst($0.rank, $1.rank) }.map { $0.el }
}
/// The checkbox or radio a label only starts with (`boxLabelMatch`) is taken over the text click_text found only when
/// nothing was found, or the text is outside the page or the dialog the box is in.
func takeLooseBox(hit: (web: Bool, dialog: Bool)?, box: (web: Bool, dialog: Bool)) -> Bool {
    guard let h = hit else { return true }
    return (!h.web && box.web) || (!h.dialog && box.dialog)
}
/// Inside a dialog or sheet (see isModal).
func inDialog(_ e: AXUIElement) -> Bool {
    var cur: AXUIElement? = e
    for _ in 0..<40 {
        guard let c = cur else { return false }
        if isModal(str(c, kAXRoleAttribute) ?? "", str(c, kAXSubroleAttribute) ?? "") { return true }
        cur = attr(c, kAXParentAttribute).map { $0 as! AXUIElement }
    }
    return false
}

/// A field with text that isn't a password (the sidecar's isField, typedbefore.mjs).
func textField(_ item: [String: Any]) -> Bool {
    let role = item["role"] as? String ?? ""
    return !role.contains("password") && ["field", "area", "combo"].contains { role.contains($0) }
}
/// A short sum of a text (FNV-1a, 32 bits, over its UTF-8), as the sidecar makes it (typedbefore.mjs sumOf).
func textSum(_ s: String) -> UInt32 { s.utf8.reduce(0x811c_9dc5) { ($0 ^ UInt32($1)) &* 0x0100_0193 } }
/// Is the window as the sidecar just read it (typedbefore.mjs expectOf)? Its title, its fields in order (role, label, the
/// start of their text, and the sum of a long one) and the words it had.
func asExpected(_ x: [String: Any], title: String, lines: Set<String>, fields: [([String: Any], () -> String)]) -> Bool {
    guard x["title"] as? String == title, let want = x["fields"] as? [[Any]], let said = x["lines"] as? [String], said.allSatisfy(lines.contains) else { return false }
    let now = fields.filter { textField($0.0) && $0.0["offscreen"] == nil }
    return now.count == want.count && zip(now, want).allSatisfy { f, w in
        guard w.count >= 3, w[0] as? String == f.0["role"] as? String, w[1] as? String == f.0["label"] as? String ?? "", w[2] as? String == f.0["value"] as? String ?? "" else { return false }
        return w.count < 4 || (w[3] as? NSNumber)?.uint32Value == textSum(f.1())
    }
}

/// What `expect` may also have, for the lock on a press (sidecar/presslock.mjs). Each key only counts when it's there, and
/// what it's about must be read and the same: target { id, role, label } (and name, a long label's whole), the control with
/// that id now; url, the page's address; windows, the ids of the app's windows; dialogs, how many are on the window (`ui <target> all` gives the last three); focus
/// { role, label } (and name), the one control that has the keyboard.
func sameAround(_ x: [String: Any], controls: [[String: Any]], windows: () -> [Int], around: () -> (url: String, dialogs: Int)?) -> Bool {
    if let v = x["windows"] {
        let now = Set(windows())
        guard let want = v as? [Int], !now.isEmpty, Set(want) == now else { return false }
    }
    if x["url"] != nil || x["dialogs"] != nil {
        guard let now = around() else { return false }
        if let v = x["url"], v as? String != now.url { return false }
        if let v = x["dialogs"], v as? Int != now.dialogs { return false }
    }
    if let v = x["target"] {
        guard let t = v as? [String: Any], let id = t["id"] as? Int, let role = t["role"] as? String, let label = t["label"] as? String else { return false }
        let its = controls.filter { $0["id"] as? Int == id }
        guard its.count == 1, its[0]["role"] as? String == role, its[0]["label"] as? String ?? "" == label else { return false }
        if let n = t["name"], n as? String != its[0]["name"] as? String { return false }
    }
    if let v = x["focus"] {
        guard let t = v as? [String: Any], let role = t["role"] as? String, let label = t["label"] as? String else { return false }
        let its = controls.filter { $0["focused"] as? Bool == true }
        guard its.count == 1, its[0]["role"] as? String == role, its[0]["label"] as? String ?? "" == label else { return false }
        if let n = t["name"], n as? String != its[0]["name"] as? String { return false }
    }
    return true
}

/// expect.all: every phrase of the window as `ui <target> all` gave them, in that order, against the ones it has now (wholeWindow),
/// byte by byte. A clock or a countdown comes as [what's before it, what's after it]: only a short time may be between them.
func sameLines(_ want: Any, _ now: [String]) -> Bool {
    guard let want = want as? [Any], want.count == now.count else { return false }
    let units: Set<String> = ["m", "min", "mins", "minuto", "minutos", "minute", "minutes", "s", "seg", "segs", "segundo", "segundos", "sec", "secs", "second", "seconds"]
    return zip(want, now).allSatisfy { w, line in
        if let same = w as? String { return same.utf8.elementsEqual(line.utf8) }
        guard let ends = w as? [String], ends.count == 2 else { return false }
        let all = Array(line.utf8), before = Array(ends[0].utf8), after = Array(ends[1].utf8), end = all.count - after.count
        guard before.count < end, all.starts(with: before), all.suffix(after.count).elementsEqual(after),
              let time = String(bytes: all[before.count..<end], encoding: .utf8), time.count <= 24 else { return false }
        let digit = { (c: Character) in "0123456789".contains(c) }
        return time.contains(where: digit) && time.allSatisfy { digit($0) || $0.isLetter || ": \u{a0}".contains($0) }
            && time.lowercased().split { !$0.isLetter }.allSatisfy { units.contains(String($0)) }
    }
}

func findTextEls(_ app: AXUIElement, _ w: Win, _ query: String, hidden: Bool = false, limit: Int = 8) -> [(AXUIElement, [String: Any])] {
    guard let root = axWindow(app, w) else { return [] }
    let q = textFold(query.trimmingCharacters(in: .whitespacesAndNewlines))
    guard !q.isEmpty else { return [] }
    let win = CGRect(x: w.x, y: w.y, width: w.w, height: w.h)
    var hits: [(rank: TextRank, frame: CGRect, el: (AXUIElement, [String: Any]))] = []
    var dialogs: [CGRect] = [] // what each dialog covers: a modal one (a sheet, aria-modal) the whole window
    var stack: [(AXUIElement, Int, Bool)] = [(root, 0, false)]
    var visited = 0
    while let (el, depth, inside) = stack.popLast(), visited < 12000 {
        visited += 1
        let a = attrs(el, [kAXValueAttribute, kAXTitleAttribute, kAXDescriptionAttribute, "AXPlaceholderValue", kAXChildrenAttribute, kAXPositionAttribute, kAXSizeAttribute, kAXRoleAttribute, kAXSubroleAttribute, "AXModal"])
        let own = isModal(strOf(a[7]) ?? "", strOf(a[8]) ?? ""), dialog = inside || own
        if own, let f = frameOf(a[5], a[6]) { dialogs.append(strOf(a[7]) == "AXSheet" || strOf(a[8]) == "AXDialog" || (a[9] as? Bool) == true ? win : f) }
        let texts = a[0..<4].compactMap { strOf($0) }
        if let t = texts.first(where: { textFold($0).contains(q) }), let f = frameOf(a[5], a[6]), f.width > 1, f.height > 1, hidden || win.intersects(f) {
            let low = textFold(t.trimmingCharacters(in: .whitespacesAndNewlines))
            // A whole word: no letter or digit right before or after. (\\b fails when the text starts or ends with a symbol, like "$1,250".)
            let score = matchScore(low, q)
            let role = strOf(a[7]) ?? ""
            hits.append((TextRank(score: score, dialog: dialog, web: inWebPage(el), area: f.width * f.height), f, (el, nameInfo("text", t).merging(["match": ["exact", "word", "partial"][score], "role": ROLE_NAME[role] ?? role.replacingOccurrences(of: "AX", with: "").lowercased(),
                                                     "bounds": [Int(f.minX), Int(f.minY), Int(f.width), Int(f.height)]]) { $1 })))
        }
        if depth < 60, let kids = a[4] as? [AXUIElement] {
            for k in kids.reversed() { stack.append((k, depth + 1, dialog)) }
        }
    }
    return Array(rankTextHits(hits, dialogs: dialogs).prefix(limit))
}

/// Activates what a piece of text belongs to: focuses a text field, else presses the element or the nearest
/// ancestor that can be pressed (a link around its text, a button around its label). Returns false if nothing could.
func pressText(_ e: AXUIElement) -> Bool {
    // Words inside a button or link (a web "Sign in" button holds a text "Sign in"): press the button itself. Safari
    // reports pressing the inner text as done but never submits the form, so the login silently didn't happen.
    if ["AXStaticText", "AXImage", "AXHeading", "AXGroup"].contains(str(e, kAXRoleAttribute) ?? "") {
        var up = attr(e, kAXParentAttribute).map { $0 as! AXUIElement }
        for _ in 0..<3 {
            guard let c = up else { break }
            if ["AXButton", "AXLink", "AXMenuItem", "AXMenuButton", "AXPopUpButton", "AXTab", "AXCheckBox", "AXRadioButton"].contains(str(c, kAXRoleAttribute) ?? ""),
               AXUIElementPerformAction(c, kAXPressAction as CFString) == .success { return true }
            up = attr(c, kAXParentAttribute).map { $0 as! AXUIElement }
        }
    }
    var cur: AXUIElement? = e
    for _ in 0..<6 {
        guard let c = cur else { break }
        let role = str(c, kAXRoleAttribute) ?? ""
        if ["AXTextField", "AXTextArea", "AXSearchField", "AXComboBox"].contains(role) {
            AXUIElementSetAttributeValue(c, kAXFocusedAttribute as CFString, kCFBooleanTrue)
            if let f = frame(c) { click(CGPoint(x: f.midX, y: f.midY)) }
            return true
        }
        var names: CFArray?
        if AXUIElementCopyActionNames(c, &names) == .success, let n = names as? [String], n.contains(kAXPressAction as String),
           AXUIElementPerformAction(c, kAXPressAction as CFString) == .success { return true }
        cur = attr(c, kAXParentAttribute).map { $0 as! AXUIElement }
    }
    return false
}

// Clicks that delete, pay, send or sign out (in English and other common languages) run only when the sidecar
// has asked the user ("confirmed").
// Kept in sync with RISKY_CLICK in sidecar/safety.mjs.
let RISKY = try! NSRegularExpression(pattern: #"(?:^|[^\p{L}])((?:(?:(?:mover|enviar|mandar|move|send)\s(?:[\s\S]{0,300}?[^\p{L}](?=[ptaàindevk]))?(?:para|pra|pro|ao|à|to|into)|(?:colocar|jogar|put|throw)\s(?:[\s\S]{0,300}?[^\p{L}](?=[ptaàindevk]))?(?:para|pra|pro|ao|à|n[oa]|to|into|in))\s+(?:(?:[oa]s?|meus?|minha|seus?|sua|the|my|your|this)\s+){0,2}(?:pasta\s+(?:d[aeo]\s+)?)?[“”‘’'\x22]?(?:lixo|lixeira|(?:itens\s+)?(?:exclu[ií]dos|eliminados)|trash|(?:(?:recycle|recycling|rubbish|waste)\s+)?bin|deleted\s+items)|(?:mover|mueve|enviar|mandar|poner|tirar|echar|pasar|d[eé]placer|placer|mettre|envoyer|jeter|sposta|spostare|metti|verschieben?|bewegen?|legen?|verplaats|verplaatsen|zet|gooi|pindahkan|pindah|alihkan|alih|buang)\s(?:[\s\S]{0,300}?[^\p{L}](?=[ptaàindevk]))?(?:a|à|al|dans|vers|en|nel|in|naar|ke)\s+(?:(?:la|mi|tu|su|ma|votre|mio|tuo|den|de)\s+)?[“”‘’'\x22]?(?:papelera|basura|corbeille|poubelle|papierkorb|cestino|prullenmand|prullenbak|(?:tong\s+)?sampah))(?!@)|in\s+(?:den\s+)?papierkorb\s+(?:legen|verschieben|bewegen|werfen)|naar\s+(?:de\s+)?prullen(?:mand|bak)\s+verplaatsen|vaciar\s+(?:(?:la|mi|tu|su|esta)\s+)?[“”‘’'\x22]?(?:papelera|basura)|vider\s+(?:(?:la|ma|votre)\s+)?[“”‘’'\x22]?(?:corbeille|poubelle)|svuota(?:re)?\s+(?:(?:il|mio|tuo)\s+){0,2}[“”‘’'\x22]?cestino|papierkorb\s+(?:leeren|entleeren)|prullen(?:mand|bak)\s+(?:legen|leegmaken)|leeg\s+(?:de\s+)?[“”‘’'\x22]?prullen(?:mand|bak)|kosongkan\s+[“”‘’'\x22]?(?:tong\s+)?sampah|mover?(?<=^mover?)(?=[\s\S]{74,90}$|[\s\S]{300})|(?:colocar|jogar|put|throw)(?<=^(?:colocar|jogar|put|throw))(?=[\s\S]{72,90}$|[\s\S]{300})|limpar\s+(?:todo\s+)?(?:o\s+)?(?:(?:meu|seu)\s+)?hist[oó]rico|clear\s+(?:(?:the|my|your|this|all)\s+){0,2}(?:(?:(?:browsing|browser|search)\s+)?history|(?:cache\s+and\s+)?(?:(?:browsing|browser|site|website|app|cached|third(?:[-‑–]|\s+)party)\s+)?(?:data(?!\s+filters[\s….]*$)|storage|cookies)|chats|chat(?!\s+filters[\s….]*$)|conversations?|messages)|(?:empty|clear)\s+(?:(?:the|my|your|this|all)\s+){0,2}[“”‘’'\x22]?(?:trash|(?:(?:recycle|recycling|rubbish|waste)\s+)?bins?|deleted\s+items|spam|junk)|(?:esvaziar|limpar)\s+(?:tod[oa]s?\s+)?(?:[oa]s?\s+)?(?:(?:minhas?|meus?|suas?|seus?|outr[oa]s|est[ea]|ess[ea])\s+)?(?:(?:(?:pasta|caixa)\s+(?:d[aeo]s?\s+)?)?[“”‘’'\x22]?(?:spam|lixos?|lixeiras?|(?:itens\s+)?(?:exclu[ií]dos|eliminados))|conversas?|mensagens|(?:cache\s+e\s+)?(?:dados(?!\s+d[eo]\s+formul[aá]rio[\s….]*$)|cookies|armazenamento))|jogar\s+fora(?!\s+de\s+casa[\s….]*$)|trash\s+this|clear\s+all(?!\s+(?:(?:the|my)\s+)?(?:filters|notifications)[\s….]*$)|(?:leave|exit)\s+(?:(?:the|this|my|your)\s+)?(?:group|channel)|start\s+(?:(?:a|the|my|your|this)\s+)?(?:free\s+)?(?:[0123456789]{0,2}[0123456789](?:[-‑–]|\s+)days?\s+)?(?:free\s+)?trial|(?:iniciar|come[cç]ar)\s+(?:(?:o|um)\s+)?(?:(?:meu|seu)\s+)?teste\s+(?:gr[aá]tis|gratuito)|(?:iniciar|come[cç]ar)\s+(?:(?:a|uma)\s+)?(?:(?:minha|sua)\s+)?avalia[cç][aã]o\s+(?:gr[aá]tis|gratuita)|(?:submit|make(?!\s+(?:(?:the|my|your|this|it)\s+){0,2}default\s+payment\s+method[\s….]*$)|complete|authori[sz]e|approve|process|finali[sz]e|schedule|send|confirm)\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}(?:\S{1,30}\s+)?payments?(?!\s+method\s+(?:as\s+)?default[\s….]*$)|(?:submit|complete(?!\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}offers?\s+form[\s….]*$)|finali[sz]e|finish|place|confirm)\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}(?:(?!(?:job|work|sort)\s)\S{1,30}\s+)?(?:orders?|purchases?|bids?|bookings?|reservations?(?!\s+details[\s….]*$)|offers?)|(?:make|accept)\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}(?:(?!(?:job|work|sort)\s)\S{1,30}\s+)?offers?|(?:concluir|confirmar|finalizar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}reservas?|(?:autorizar|aprovar|agendar|enviar|submeter|processar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}pagamentos?|submeter\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}pedidos?|(?:dar|fazer|enviar|aceitar|confirmar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:lances?|ofertas?)|(?:fazer|confirmar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}apostas?|autorizar\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}d[eé]bitos?|aceitar\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:proposta(?!\s+de\s+hor[aá]rio[\s….]*$)|propostas)|(?:aplicar|liberar|mover)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}dinheiro|(?:programar|(?:re)?agendar|(?:re)?schedule)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?|an|the|your|my|our|this|all)\s+){0,2}(?:nov[oa]s?\s+|new\s+)?(?:pix|transfer[eê]ncias?|transfers?|pagamentos?|payments?|boletos?|saques?|withdrawals?|bills?)|(?:programar|(?:re)?agendar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:pix|teds?|docs?|transfer[eê]ncias?|pagamentos?|boletos?|saques?|resgates?(?!\s+d[eo]s?\s+(?:cupom|c[oó]digo|pontos)[\s….]*$)|investimentos?|dep[oó]sitos?)|(?:autorizar|aprovar|agendar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}faturas?|(?:cancelar|confirmar|finalizar|concluir|fazer|efetuar|efetivar|realizar|autorizar|aprovar|liberar|processar|submeter|executar|iniciar|repetir|aceitar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:pix|teds?|transfer[eê]ncias?|pagamentos?|saques?|resgates?(?!\s+d[eo]s?\s+(?:cupom|c[oó]digo|pontos)[\s….]*$)|investimentos?|dep[oó]sitos?|empr[eé]stimos?)|(?:enviar|mandar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:pix|teds?|docs?|transfer[eê]ncias?|pagamentos?|dinheiro)|(?:cancelar|confirmar|finalizar|concluir|fazer|efetuar|efetivar|realizar|autorizar|aprovar|liberar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}docs?|efetivar\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:compras?|pedidos?)|devolver\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:pix|teds?|transfer[eê]ncias?|pagamentos?|dinheiro|valor(?:es)?|r?[$€£¥])|(?:efetivar|efetuar|realizar|finalizar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}boletos?|estornar|reembolsar|(?:fazer|efetuar|efetivar|realizar|emitir|confirmar|finalizar|concluir|autorizar|aprovar|liberar|processar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:estornos?|reembolsos?)|refund\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:payments?|pix|transfers?|transactions?|charges?|deposits?|orders?|purchases?|sales?|customers?|buyers?|clients?|money)|(?:issue|give|make|process|approve|authori[sz]e|confirm|complete|finish|finali[sz]e|release|initiate)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:(?:full|partial)\s+)?refunds?(?!\s+forms?[\s….]*$)|submit\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:(?:full|partial)\s+)?refunds?(?!\s+(?:requests?|forms?)[\s….]*$)|return\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:payments?(?!\s+methods?[\s….]*$)|pix(?!\s+keys?[\s….]*$)|transfers?|money|funds)|(?:confirmar|autorizar|aprovar|liberar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:boletos?|d[eé]bitos?)|solicitar\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:teds?|transfer[eê]ncias?(?!\s+de\s+titularidade[\s….]*$)|saques?|resgates?(?!\s+d[eo]s?\s+(?:cupom|c[oó]digo|pontos)[\s….]*$)|investimentos?|empr[eé]stimos?)|(?:cancel|finish|release|start|repeat|accept|initiate)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}payments?(?!\s+methods?[\s….]*$)|(?:cancel|confirm|complete|finish|finali[sz]e|authori[sz]e|approve|release|submit|process|start|repeat|accept|initiate|(?:re)?schedule|make)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:(?:(?:wire|bank)\s+)?transfers?|wires?\s+(?:to|of|for|now)|withdrawals?|deposits?|loans?|investments?(?!\s+profiles?[\s….]*$)|redemptions?(?!\s+(?:codes?|of\s+(?:(?:an?|the|your|my)\s+)?(?:coupon|code|points|gift\s+card))[\s….]*$)|pix(?!\s+keys?[\s….]*$))|send\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:(?:(?:wire|bank)\s+)?transfers?|wires?|money|funds|pix(?!\s+keys?[\s….]*$))|(?:wire|release|move)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:money|funds)|redeem\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:investments?|shares?|funds)|(?:confirm|approve|authori[sz]e)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}bills?|(?:place|confirm)\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}bets?|pedir\s+de\s+novo|order\s+again|confirm(?:ar)?\s+uberx?|solicitar\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}viage(?:m|ns)|request\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}rides?|(?:pe[cç]a|pedir|doe|alugue|alugar|reserve|reservar|renove|renovar|recarregue|recarregar|adquira|adquirir|encomende|encomendar|garanta|invista|investir|venda|vender|aposte|apostar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:j[aá]|agora)|(?:order|rent|book|reserve|bid|hire|upgrade|renew|subscribe|donate|invest|sell|trade|recharge)\s+now|pague\s+(?:n[oa]|via)|(?:compre|pague)\s+com|(?:alugar|alugue|rent|obter(?!\s+cupo(?:m|ns)\s+de\s+(?:r|us)?[$€£¥](?:\s+)?[0123456789.,]{0,6}[\s….]*$)|obtenha|get(?!\s+(?:r|us)?[$€£¥](?:\s+)?[0123456789.,]{0,6}\s+off[\s….]*$))(?:[^\p{L}]\s*[\s\S]{0,80}?)?[$€£¥]|(?:r|us)?[$€£¥](?:[^$€£¥]{0,80}?[^\p{L}])?(?:alugar|alugue|rent|obter|obtenha|get)|(?:assine(?!\s+(?:(?:a|nossa|minha|sua)\s+)?newsletter\s+agora[\s….]*$)|compre|contrate|pague)\s+(?:\S{1,30}\s+){0,5}(?:j[aá]|agora)|(?:fazer\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:up|down)grade(?!\s+do\s+navegador[\s….]*$)|(?:alterar|mudar|trocar|atualizar)\s+(?:de\s+)?(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:plano(?!\s+de\s+(?:fundo(?:\s+da\s+(?:mesa|[aá]rea\s+de\s+trabalho))?|aula|estudos|projeto)[\s….]*$)|planos|assinatura(?!\s+d[eo]\s+e(?:[-‑–]|\s+)?mail[\s….]*$)|assinaturas)|change\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}plan|(?:go|get|seja)\s+premium|top(?:[-‑–]|\s+)up(?!\s+history[\s….]*$)|upgrade\s+to\s+(?:\S{1,30}\s+)?(?:pro|premium|plus|max|business))|recarregar\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:saldos?|celular|cr[eé]ditos?|contas?|moedas?)|(?:boost|promote)\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}(?:posts?|ads?)|(?:turbinar|promover)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:posts?|publica[cç](?:[aã]o|[oõ]es)|an[uú]ncios?)|(?:start|(?:re)?activate|renew(?!(?<=^auto[-‑–\s]renew)\s+subscription[\s….]*$)|resume|upgrade)\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}(?:subscriptions?|memberships?|plan)|(?:ativar|efetivar|iniciar|come[cç]ar|retomar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:planos?(?!\s+de\s+(?:fundo|treinos?|leitura|aulas?|estudos?)[\s….]*$)|assinaturas?)|(?:reativar|renovar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:planos?|assinaturas?)|(?:add|deposit)\s+(?:(?:more|some|the|your|my)\s+){0,2}(?:funds?|money|credits?(?!\s+cards?[\s….]*$)|balance)|(?:adicionar|colocar|depositar)\s+(?:(?:mais|[oa]s?|meus?|seus?)\s+){0,2}(?:saldos?|fundos|dinheiro|cr[eé]ditos?)|(?:start|(?:re)?activate|launch)\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}campaigns?|(?:(?:re)?ativar|iniciar|come[cç]ar|lan[cç]ar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}campanhas?|(?:concluir|executar|processar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}boletos?|(?:fazer|efetuar|efetivar|realizar|confirmar|finalizar|concluir|autorizar|aprovar|processar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:devolu[cç](?:[aã]o|[oõ]es)\s+d[aeo]s?\s+(?:pix|teds?|transfer[eê]ncias?|pagamentos?|valor(?:es)?|dinheiro)|transa[cç](?:[aã]o|[oõ]es)|valor(?:es)?\s+d[aeo]s?\s+(?:pix|teds?|transfer[eê]ncias?|pagamentos?|saques?|resgates?|boletos?))|(?:confirm|authori[sz]e|approve|release|submit|process|complete|finish|finali[sz]e|accept|make)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}transactions?|(?:request|apply\s+for)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:withdrawals?|redemptions?|loans?)|pedir\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:empr[eé]stimos?|saques?|resgates?(?!\s+d[eo]s?\s+(?:cupom|c[oó]digo|pontos)[\s….]*$))|(?:quitar|parcelar|antecipar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:faturas?|parcelas?|d[ií]vidas?|empr[eé]stimos?|financiamentos?|boletos?|contas?|pagamentos?|compras?|saldos?|d[eé]bitos?|valor(?:es)?|tota(?:l|is)|restantes?|cart(?:[aã]o|[oõ]es)|cr[eé]ditos?|carn[eê]s?|contratos?|acordos?|multas?|juros|impostos?|hipotecas?|mensalidades?|presta[cç](?:[aã]o|[oõ]es)|pend[eê]ncias?|pix)|prepay|settle\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:bills?|invoices?|debts?|loans?|balances?)|vender\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:a[cç](?:[aã]o|[oõ]es)|ativos?|cotas?|fundos?|t[ií]tulos?|moedas?|cripto(?:moedas?)?|bitcoins?|tudo)|sell\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:shares?|stocks?|assets?|bonds?|funds?|coins?|crypto|bitcoins?|positions?|all|everything)|reenviar(?!\s+(?:(?:o|um)\s+)?c[oó]digo(?:\s+(?:de\s+(?:verifica[cç][aã]o|seguran[cç]a|confirma[cç][aã]o|acesso)|por\s+(?:sms|e[-‑–]?mail)))?[\s….]*$)|resend(?!\s+(?:(?:the|a|my)\s+)?(?:(?:verification|security|confirmation|access)\s+)?code[\s….]*$)|zerar|resetar|limpar\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:carrinhos?|cestas?|sacolas?)|(?:clear|empty)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:shopping\s+)?(?:carts?|baskets?|bags?)|doar|donate|impulsionar|assinar|subscribe|contratar|(?:programar|(?:re)?agendar|(?:re)?schedule)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?|an|the|your|my|our|this|all)\s+){0,2}(?:nov[oa]s?\s+|new\s+)?(?:envios?|sends?|mensage(?:m|ns)|messages?|e[-‑–]?mails?|publica[cç](?:[aã]o|[oõ]es)|posts?|postage(?:m|ns)|tweets?|campanhas?|campaigns?|respostas?|repl(?:y|ies)|sms|newsletters?|stor(?:y|ies)|reels?)|post\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}(?:comment|reply)|submit\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}forms?|(?:re)?schedule\s+for\s+later|delete|remove|erase|destroy|wipe|reset|deactivate|close (my |your )?account|cancel (my |your |the )?(subscription|plan|membership|account|order)|unsubscribe|pay|purchase|buy|place (the |your )?order|checkout|check out|confirm (payment|order|purchase|transfer)|send|transfer|withdraw|uninstall|discard|sign out|log out|logout|format|revoke|publish|(?:excluir|apagar|deletar|remover|eliminar|desativar|cancelar|encerrar|finalizar|terminar|fechar|sair\s+d[ae]s?)\s+(?:tod[oa]s\s+)?(?:[oa]s?\s+)?(?:(?:minhas?|meus?|suas?|seus?|outr[oa]s|est[ea]|ess[ea])\s+)?(?:contas?|sess(?:[aã]o|[oõ]es)|dispositivos)|(?:cancelar|encerrar|confirmar|finalizar|concluir|fechar|fazer|efetuar|realizar)\s+(?:tod[oa]s\s+)?(?:(?:[oa]s?|uma?)\s+)?(?:(?:minhas?|meus?|suas?|seus?|outr[oa]s|est[ea]|ess[ea])\s+)?(?:assinaturas?|planos?|inscri[cç](?:[aã]o|[oõ]es)|pedidos?|compras?|pagamentos?|transfer[eê]ncias?|saques?|pix)|confirmar\s+(?:a\s+)?exclus[aã]o|restaurar\s+(?:[oa]s?\s+)?(?:padr(?:[aã]o|[oõ]es)|configura[cç](?:[aã]o|[oõ]es))\s+d[ae]\s+f[aá]brica|restore\s+(?:(?:the|my|your|all)\s+){0,2}factory\s+(?:defaults?|settings)|limpar\s+tudo|sair(?<!\p{L}[^\p{L}]sair)(?!\s+d[aeo]s?\s+(?:telas?|modo|apresenta[cç][aã]o|visualiza[cç][aã]o)(?!\p{L}))|formatar(?!\s+(?:[oa]s?\s+)?(?:textos?|par[aá]grafos?|c[eé]lulas?|fontes?)(?!\p{L}))|deletar|remover|publicar|postar|transferir|sacar|desinstalar|esvaziar|descartar|redefinir|desativar|revogar|desconectar|deslogar|desinscrever|descadastrar|eliminar|borrar|pagar|comprar|enviar|cerrar sesi[oó]n|supprimer|effacer|payer|acheter|envoyer|se d[eé]connecter|d[eé]connexion|l[oö]schen|entfernen|bezahlen|kaufen|senden|abmelden|excluir|apagar|elimina|cancella|paga|acquista|invia|esci|verwijderen|betalen|kopen|verzenden|uitloggen|afmelden|padam|hapus|bayar|beli|hantar|kirim|log keluar|nyahlanggan)(?![\p{L}])|删除|刪除|移除|清空|支付|付款|购买|購買|发送|發送|退出登录|登出|注销|削除|消去|支払|購入|送信|ログアウト|退会|삭제|결제|구매|전송|보내기|로그아웃|(?:移到|移至|移入|移动到|移動到|放入|放到|丢到|丟到|扔到)(?:废纸篓|廢紙簍|回收站|垃圾桶|垃圾箱|資源回收筒)|(?:ゴミ箱|ごみ箱)(?:に入れる|に移動|へ移動|に移す|に捨てる|を空にする)|휴지통(?:으로|에)\s+(?:이동|옮기기|버리기|넣기)|휴지통을?\s+비우기|^\s*(?:(?:substituir|replace|sobrescrever|overwrite)\s*|(?:upgrade|renovar|renew|reservar|reserve|depositar|deposit|refund|quitar|parcelar|empty|programar|agendar|schedule|post|tweet|repost|repostar|submit|clear|limpar|sell|vender|(?:cancel|confirm|complete|finish|finali[sz]e|authori[sz]e|approve|release|submit|process|start|repeat|accept|initiate|(?:re)?schedule|make)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}wires?|(?:full|partial|total)\s+refund|(?:reembolso|estorno|devolu[cç][aã]o)\s+(?:total|parcial|integral)|(?:full|total|early|partial)\s+(?:redemption|withdrawal)|confirmar\s+(?:(?:os?|este|esse|meu|seu)\s+)?valor(?:es)?(?:\s+total)?|confirm\s+(?:(?:the|this|your|my)\s+)?(?:total\s+)?amounts?)[\s….]*)$|^\s*(?:(?:n[aã]o\s+(?:salvar|guardar)|(?:don['’]?t|do\s+not)\s+save|(?:fechar|sair|continuar|encerrar|prosseguir)\s+sem\s+(?:salvar|guardar)|(?:close|exit|quit|leave|continue)\s+without\s+saving)(?:\s+(?:(?:todas|as|suas|minhas|all|the|my|your)\s+){0,3}(?:altera[cç][oõ]es|mudan[cç]as|changes))?|reverter\s+(?:(?:todas|as|suas|minhas)\s+){0,3}(?:altera[cç][oõ]es|mudan[cç]as)|revert\s+(?:(?:all|the|my|your)\s+){0,3}changes)[\s.…]*$|^\s*(?:apostar|bet\s+(?:now|r?[$€£¥]|[0123456789])|refund\s+(?:now|all|r?[$€£¥]|[0123456789])|(?:finalizar|concluir|dobrar|aumentar|registrar)\s+(?:(?:as?|uma|minhas?|suas?)\s+){0,2}apostas?|(?:place|submit|confirm|make|double|raise)\s+(?:(?:an?|the|my|your|all)\s+){0,2}(?:bets?|wagers?)|cash(?:[-‑–]|\s+)?out|investir|resgatar(?!\s+(?:(?:os?|um)\s+)?(?:cupom|c[oó]digo|pontos)[\s….]*$)|redeem(?!\s+(?:(?:an?|the|your|my)\s+)?(?:coupons?|codes?|points|vouchers?|gift\s+cards?)[\s….]*$)|resgate\s+(?:total|parcial|antecipado)|(?:sell|vender)\s+(?:r?[$€£¥]|[0123456789])|(?:quitar|parcelar)\s+(?:tudo|agora|j[aá]|hoje|antes|antecipad(?:[oa]s?|amente)|(?:integral|total|parcial)(?:mente)?|[aà]\s+vista|com|sem|em|e|nas?|pel[oa]s?|via|(?:nos?|por)\s+(?:(?:meu|seu)\s+)?(?:pix|boletos?|cart(?:[aã]o|[oõ]es)|cr[eé]dito|d[eé]bito|carn[eê]|dinheiro|saldo|banco|app|aplicativo|site)|de\s+uma\s+(?:s[oó]\s+)?vez|(?:(?:o|[oa]s|at[eé])\s+)?(?:(?:r|us)?[$€£¥]|[0123456789]x|[0123456789](?![0123456789]{0,6}\s+(?:filtros?|favoritos?|elementos?|art[ií]culos?|productos?|etiquetas?|archivos?|fotos?)[\s….]*$)))|confirmar\s+(?:o\s+)?valor\s+(?:de\s+)?(?:r?[$€£¥]|[0123456789]))(?!\p{L})"#, options: .caseInsensitive)
/// A longer name (counted as JavaScript does) isn't read through: it asks. Same in sidecar/safety.mjs.
let NAME_MAX = 2000
/// What a name can hold that nobody sees: soft hyphens, zero-width characters and direction marks. Same as UNSEEN in sidecar/safety.mjs.
let UNSEEN = #"[\u00AD\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]"#
func risky(_ label: String) -> Bool {
    if label.utf16.count > NAME_MAX { return true }
    // As it's seen, and with a space for each unseen character: one may be all that parts two words.
    return ["", " "].contains { gap in
        let s = label.replacingOccurrences(of: UNSEEN, with: gap, options: .regularExpression).precomposedStringWithCanonicalMapping // "ã" can come as two characters
        return RISKY.firstMatch(in: s, range: NSRange(s.startIndex..., in: s)) != nil
    }
}

/// What a control is called, as it goes out: at most 80 characters under `key`, and when that may have cut it, the whole
/// name beside them (up to NAME_MAX, with "cut" when even that isn't all of it).
func nameInfo(_ key: String, _ full: String) -> [String: Any] {
    let short = String(full.prefix(80))
    guard short.count == 80 else { return [key: short] }
    var d: [String: Any] = [key: short, "name": String(full.prefix(NAME_MAX))]
    if !full.dropFirst(NAME_MAX).isEmpty { d["cut"] = true }
    return d
}
/// The name for a message or a card, with "…" when it was shortened.
func shownName(_ d: [String: Any], _ key: String = "label") -> String {
    let short = d[key] as? String ?? ""
    return (d["cut"] as? Bool) == true || ((d["name"] as? String).map { $0 != short } ?? false) ? short + "…" : short
}
/// Does clicking this control need the user's yes? It goes by the whole name, never only the 80 characters shown, and one
/// that came cut asks. In a field (its name can be the text in it) a click only puts the cursor there, so what's shown is
/// enough. Same as isRiskyControl in sidecar/safety.mjs.
func riskyControl(_ d: [String: Any], _ key: String = "label", field: Bool = false) -> Bool {
    let short = d[key] as? String ?? ""
    if risky(short) { return true }
    return !field && ((d["cut"] as? Bool) == true || risky((d["name"] as? String) ?? short))
}

/// A key that answers a dialog without a click: Return presses its default button, Space the focused one, and Cmd+D
/// (Alt+letter, or a letter alone, on Windows) the button it stands for ("Don't Save").
enum DialogKey { case enter, space, cmdD, letter, other }
func dialogKey(_ key: String) -> DialogKey {
    let k = key.lowercased().filter { !$0.isWhitespace }
    if key == " " || k.range(of: "^(?:shift\\+)?space(?:bar)?$", options: .regularExpression) != nil { return .space }
    let parts = k.split(separator: "+", omittingEmptySubsequences: false).map(String.init), last = parts.last ?? ""
    let mods = Set(parts.dropLast())
    guard mods.isSubset(of: ["cmd", "command", "ctrl", "control", "shift", "opt", "option", "alt", "meta", "super", "win", "cmdorctrl"]) else { return .other }
    if ["return", "enter", "kpenter", "kp_enter", "keypadenter", "numpadenter", "numenter"].contains(last) { return .enter }
    if last == "d", !mods.isEmpty, mods.isSubset(of: ["cmd", "command", "meta", "super", "cmdorctrl"]) { return .cmdD }
    if last.count == 1, last.first!.isLetter, mods.isSubset(of: ["alt", "opt", "option"]) { return .letter }
    return .other
}
enum DialogVerdict { case go, unknown, ask([String: Any]) }
/// Does this key need the user's yes with this dialog open? By the same list as a click on the button it would press; a
/// button nobody can name asks. d (dialogNow): web, button (the default one), focus (field: text or a list, which it doesn't press)
/// and buttons.
/// Same as dialogAsks in sidecar/safety.mjs.
func dialogVerdict(_ key: String, _ d: [String: Any]?) -> DialogVerdict {
    let kind = dialogKey(key)
    guard let d, kind != .other else { return .go }
    let web = (d["web"] as? Bool) == true, focus = d["focus"] as? [String: Any], button = d["button"] as? [String: Any]
    let field = (focus?["field"] as? Bool) == true
    let named = { (c: [String: Any]?) in !((c?["label"] as? String) ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
    switch kind {
    case .cmdD, .letter:
        // In a web page these are the browser's; a letter alone in a field is only typed.
        if web || (kind == .letter && field && !key.contains("+")) { return .go }
        let all = ((d["buttons"] as? [[String: Any]]) ?? []).filter { named($0) }
        if let b = all.first(where: { riskyControl($0) }) { return .ask(b) }
        return all.isEmpty ? .unknown : .go
    case .space:
        if field { return .go }
    default:
        if let b = button, riskyControl(b) { return .ask(b) }
        if let f = focus, !field, riskyControl(f) { return .ask(f) }
        if named(button) || (web && field) { return .go }
    }
    guard let f = focus, !field, named(f) else { return .unknown }
    return riskyControl(f) ? .ask(f) : .go
}

/// Text fields inside web pages (browsers, Electron apps) ignore a value set through accessibility:
/// the page never hears about it and submits an empty field. Those need real keystrokes.
func inWebPage(_ e: AXUIElement) -> Bool {
    var cur = attr(e, kAXParentAttribute).map { $0 as! AXUIElement }
    for _ in 0..<40 {
        guard let c = cur else { return false }
        if str(c, kAXRoleAttribute) == "AXWebArea" { return true }
        cur = attr(c, kAXParentAttribute).map { $0 as! AXUIElement }
    }
    return false
}

// ---------- forms ----------

let FIELD_ROLES: Set<String> = ["AXTextField", "AXTextArea", "AXSearchField", "AXComboBox", "AXSecureTextField", "AXDateField", "AXTimeField", "AXDateTimeArea"]
let TEXT_BOXES: Set<String> = ["AXTextField", "AXTextArea", "AXSearchField", "AXComboBox"]
let DROP_ROLES: Set<String> = ["AXPopUpButton", "AXComboBox", "AXMenuButton", "AXTextField", "AXButton"]
func axRole(_ e: AXUIElement) -> String { str(e, kAXRoleAttribute) ?? "" }
func fold(_ s: String) -> String {
    // "…" (one character) on the page and "..." typed from a screenshot are the same words.
    s.lowercased().replacingOccurrences(of: "\u{2026}", with: "...").replacingOccurrences(of: "*", with: "").replacingOccurrences(of: ":", with: "")
        .replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression).trimmingCharacters(in: .whitespacesAndNewlines)
}
/// A checkbox or radio label that click_text's words name: the whole label, or its start as a whole word (a YouTube
/// radio is named "Public Everyone can watch your video").
func boxLabelMatch(_ label: String, _ q: String) -> Bool {
    let l = fold(label), f = fold(q)
    guard !f.isEmpty, l.hasPrefix(f) else { return false }
    guard let next = l.dropFirst(f.count).first else { return true }
    return !next.isLetter && !next.isNumber
}

/// The field a form label names: one whose own label or placeholder matches, else the field nearest the
/// visible label text (to its right on the same row, or just below it). Labels on many sites aren't linked
/// to their field, so clicking the label puts the cursor nowhere.
func fieldFor(_ app: AXUIElement, _ w: Win, _ controls: [(AXUIElement, [String: Any])], _ name: String, roles: Set<String>) -> (AXUIElement, [String: Any])? {
    let q = fold(name)
    guard !q.isEmpty else { return nil }
    let cands = controls.filter { roles.contains(axRole($0.0)) && ($0.1["offscreen"] as? Bool) != true } + controls.filter { roles.contains(axRole($0.0)) && ($0.1["offscreen"] as? Bool) == true }
    let names: ((AXUIElement, [String: Any])) -> [String] = { c in
        let l = (c.1["label"] as? String) ?? ""
        let base = l.range(of: " (").map { String(l[..<$0.lowerBound]) } ?? l
        return [l, base, str(c.0, "AXPlaceholderValue") ?? "", str(c.0, kAXTitleAttribute) ?? "", str(c.0, kAXDescriptionAttribute) ?? ""].map(fold).filter { !$0.isEmpty }
    }
    if let m = cands.first(where: { names($0).contains(q) }) { return m }
    if let m = cands.first(where: { names($0).contains { $0.hasPrefix(q) || q.hasPrefix($0) && $0.count >= 4 } }) { return m }
    guard let (_, lab) = findTextEls(app, w, name, hidden: true).first(where: { wholeMatch($0.1, name) }), let lb = lab["bounds"] as? [Int] else { return nil }
    let L = CGRect(x: lb[0], y: lb[1], width: lb[2], height: lb[3])
    // A field on the label's own row always beats one below it; "below" means stacked under the label
    // (same left edge), not merely lower down, which is the next row's field in a two-column form.
    var row: (CGFloat, (AXUIElement, [String: Any]))?, under: (CGFloat, (AXUIElement, [String: Any]))?
    for c in cands {
        guard let f = frame(c.0) else { continue }
        if f.minX >= L.midX, f.minY <= L.midY, f.maxY >= L.midY, f.minX - L.maxX < 500 {
            let d = f.minX - L.maxX
            if row == nil || d < row!.0 { row = (d, c) }
        } else if f.minY >= L.minY + 2, f.minY - L.maxY <= 60, abs(f.minX - L.minX) <= 60 {
            let d = f.minY - L.maxY
            if under == nil || d < under!.0 { under = (d, c) }
        }
    }
    return row?.1 ?? under?.1
}

/// The element that has keyboard focus in this app, if any.
func focusedEl(_ app: AXUIElement) -> AXUIElement? { attr(app, kAXFocusedUIElementAttribute).map { $0 as! AXUIElement } }

/// The dialog or alert a key pressed now would answer, for dialogVerdict; nil when none is open. It's the app's focused
/// window (or a sheet hanging from it), else the one the focused element is in (a web page's).
func dialogNow(_ app: AXUIElement, _ w: Win?) -> [String: Any]? {
    func modal(_ e: AXUIElement) -> Bool {
        let sub = str(e, kAXSubroleAttribute) ?? ""
        return isModal(axRole(e), sub) || sub == "AXSystemDialog" || sub == "AXApplicationAlertDialog" || (attr(e, "AXModal") as? Bool) == true
    }
    guard var root = attr(app, kAXFocusedWindowAttribute).map({ $0 as! AXUIElement }) ?? axWindow(app, w) else { return nil }
    for _ in 0..<4 {
        guard let sheet = ((attr(root, kAXChildrenAttribute) as? [AXUIElement]) ?? []).last(where: { axRole($0) == "AXSheet" }) else { break }
        root = sheet
    }
    let focus = focusedEl(app)
    var web = false
    if !modal(root) {
        var cur = focus
        for _ in 0..<40 {
            guard let c = cur, !modal(c) else { break }
            cur = attr(c, kAXParentAttribute).map { $0 as! AXUIElement }
        }
        guard let d = cur, modal(d) else { return nil }
        root = d; web = inWebPage(d)
    }
    let called = { (e: AXUIElement) -> [String: Any] in nameInfo("label", str(e, kAXTitleAttribute) ?? str(e, kAXDescriptionAttribute) ?? "") }
    var d: [String: Any] = ["web": web], buttons: [[String: Any]] = [], visited = 0
    if let b = attr(root, kAXDefaultButtonAttribute), CFGetTypeID(b) == AXUIElementGetTypeID() { d["button"] = called(b as! AXUIElement) }
    if let f = focus {
        // Only something a key can press has a name here: the dialog's own title says nothing about its buttons.
        let role = axRole(f), list = ["AXList", "AXTable", "AXOutline", "AXBrowser"].contains(role)
        d["focus"] = (INTERACTIVE.contains(role) || role == "AXMenuItem" ? called(f) : ["label": ""]).merging(["field": list || isEditable(f)]) { $1 }
    }
    var stack: [(AXUIElement, Int)] = [(root, 0)]
    while let (e, depth) = stack.popLast(), visited < 2000, buttons.count < 30 {
        visited += 1
        if axRole(e) == "AXButton" { buttons.append(called(e)) }
        if depth < 40, let kids = attr(e, kAXChildrenAttribute) as? [AXUIElement] { for k in kids.reversed() { stack.append((k, depth + 1)) } }
    }
    d["buttons"] = buttons
    return d
}

/// Somewhere typing goes into text: a field, or anything whose value can be edited.
func isEditable(_ e: AXUIElement?) -> Bool {
    guard let e else { return false }
    if FIELD_ROLES.contains(axRole(e)) { return true }
    var settable: DarwinBoolean = false
    return AXUIElementIsAttributeSettable(e, kAXValueAttribute as CFString, &settable) == .success && settable.boolValue
}

/// Whether a type step may go ahead. Typing outside a text field fires page shortcuts, so normally the focused
/// thing must be editable. Some apps (CapCut) don't show their fields to accessibility at all and report only the
/// window as focused: there, right after a click at a spot, the typing goes into what was clicked.
func mayType(editable: Bool, focusRole: String?, clickedSpot: Bool) -> Bool {
    editable || (clickedSpot && (focusRole == nil || ["AXWindow", "AXApplication"].contains(focusRole!)))
}

/// A value shown inside quotes in an error, with its own double quotes made single: the sidecar's log takes out
/// everything between quotes (loopguard.mjs errorText), and a quote inside one ("5' 11" tall") ended that early.
func qt(_ v: Any?) -> String { (v.map { "\($0)" } ?? "").replacingOccurrences(of: "\"", with: "'") }

/// Whether a click_at waits before the step after it: keys and typing do. A canvas page (Google Docs) moves its caret
/// and focus a moment after the click, and keys sent at once went to where the caret was (the answer landed on the
/// question's line, not the one below).
func pauseAfterClick(next: String?) -> Bool { next == "key" || next == "type" }

/// Only zero-width characters (and spaces): what a web document's hidden input holds. Google Docs types through a
/// focused "Document content" text area that shows "\u{200B}\u{200B}" before and after typing; the text is on its canvas.
func onlyInvisible(_ s: String) -> Bool {
    let zw: Set<Unicode.Scalar> = ["\u{200B}", "\u{200C}", "\u{200D}", "\u{2060}", "\u{FEFF}"]
    return s.unicodeScalars.contains { zw.contains($0) } && s.unicodeScalars.allSatisfy { zw.contains($0) || CharacterSet.whitespacesAndNewlines.contains($0) }
}
/// Whether typing reached the field, from its value before and after: it changed, or shows the text, or it's a web
/// document's hidden input (nothing to read back there; the result shows on screen). A real field that still shows
/// what it held (an app that dropped keys sent in the background) is a stop: a following Return would submit that.
func typingTook(before: String, now: String, text: String) -> Bool {
    now != before || fold(now).contains(fold(text).prefix(40)) || (onlyInvisible(before) && onlyInvisible(now))
}

enum TypeVerdict { case took, dropped, unconfirmed }
/// Whether typed text landed, from the focused field's value before and after (nil: the field gives none to read).
/// With nothing to read back it's unconfirmed: never reported as plain success.
func typeVerdict(before: String?, now: String?, text: String) -> TypeVerdict {
    guard let now else { return .unconfirmed }
    return typingTook(before: before ?? "", now: now, text: text) ? .took : .dropped
}
/// The done line for typing that couldn't be read back; the sidecar keys its "check the screen" note on it.
let TYPED_UNCONFIRMED = "typed text, but couldn't confirm the field took it (check the screen)"

// ---------- replacing a field's text ----------

/// The field being filled, as closures, so the order and the waits also run against a made-up field in a test.
struct TypingField {
    var value: () -> String?      // nil: the app gives none to read
    var selected: () -> Int?      // how much of it is selected, in UTF-16 units (nil: not told)
    var focused: () -> Bool
    var selectAll: () -> Void     // Cmd+A
    var select: (Int) -> Void     // the same through accessibility
    var type: (String) -> Void
    var wait: (Double) -> Void

    func shows(_ text: String) -> Bool { value().map { fold($0) == fold(text) } ?? false }
    /// All its text is selected. Line breaks aren't always counted the same way in both numbers.
    func allSelected() -> Bool {
        guard let n = selected() else { return false }
        return n >= max(1, (value() ?? "").filter { !$0.isNewline }.utf16.count)
    }
    func waitSelected(_ tries: Int) -> Bool {
        for _ in 0..<tries { if allSelected() { return true }; wait(0.04) }
        return allSelected()
    }
    func selectWhole() -> Bool {
        selectAll()
        if waitSelected(10) { return true }
        guard let v = value(), !v.isEmpty else { return false }
        select(v.utf16.count)
        return waitSelected(5)
    }
}
/// Replaces the field's text. Chrome shows Cmd+A to the page before acting on it, while typed text goes straight in: sent
/// one after the other, "oi, teste do Balu" (typed as "oi, teste do Bal" and "u") was selected in the middle and only "u"
/// stayed. So: nothing to select in an empty field, typing waits for the selection, and a field that ends up showing
/// something else is typed once more, only with its text really selected. `plain`: a field whose text can be read back.
func replaceText(_ f: TypingField, _ text: String, plain: Bool) {
    for again in [false, true] {
        if f.value() != "" {
            let whole = f.selectWhole()
            if again, !whole { return }
        }
        f.type(text)
        f.wait(0.12)
        guard plain, !text.isEmpty else { return }
        for _ in 0..<10 { if f.shows(text) { return }; f.wait(0.05) }
        // Typed again only when that can't repeat anything: a line break may have sent the first part.
        guard let now = f.value(), !fold(now).isEmpty, !onlyInvisible(now), !text.contains(where: { $0.isNewline }), f.focused() else { return }
    }
}

func typingField(_ app: AXUIElement, _ e: AXUIElement) -> TypingField {
    TypingField(value: { attr(e, kAXValueAttribute) as? String },
                selected: {
                    guard let v = attr(e, kAXSelectedTextRangeAttribute), CFGetTypeID(v) == AXValueGetTypeID() else { return nil }
                    var r = CFRange()
                    return AXValueGetValue(v as! AXValue, .cfRange, &r) ? r.length : nil
                },
                focused: { (attr(e, kAXFocusedAttribute) as? Bool) == true || focusedEl(app).map { CFEqual($0, e) } ?? false },
                selectAll: { _ = pressKey("cmd+a") },
                select: { n in
                    var r = CFRange(location: 0, length: n)
                    if let v = AXValueCreate(.cfRange, &r) { AXUIElementSetAttributeValue(e, kAXSelectedTextRangeAttribute as CFString, v) }
                },
                type: typeText,
                wait: { Thread.sleep(forTimeInterval: $0) })
}

/// Puts the cursor in a field, replaces its text and reads back what it shows. Never types unless the field
/// really has focus, so text can't land in some other field or set off page shortcuts.
func typeInto(_ app: AXUIElement, _ e: AXUIElement, _ text: String) -> (ok: Bool, shows: String) {
    // A field further down the page: scroll it into view first, or the click lands on whatever is at its old spot.
    if let f = frame(e), let wf = axWindowFrame(e), !wf.contains(CGPoint(x: f.midX, y: min(f.midY, f.minY + 12))) {
        AXUIElementPerformAction(e, "AXScrollToVisible" as CFString); Thread.sleep(forTimeInterval: 0.3)
    }
    AXUIElementSetAttributeValue(e, kAXFocusedAttribute as CFString, kCFBooleanTrue)
    if let f = frame(e) { click(CGPoint(x: f.midX, y: min(f.midY, f.minY + 12))) }
    Thread.sleep(forTimeInterval: 0.08)
    let role = axRole(e)
    if !inWebPage(e), !["AXDateField", "AXTimeField", "AXDateTimeArea"].contains(role),
       AXUIElementSetAttributeValue(e, kAXValueAttribute as CFString, text as CFString) == .success, str(e, kAXValueAttribute) == text {
        return (true, text)
    }
    let focusedHere: Bool = {
        if (attr(e, kAXFocusedAttribute) as? Bool) == true { return true }
        guard let f = focusedEl(app) else { return false }
        return CFEqual(f, e) || (frame(f).map { fr in frame(e).map { $0.intersects(fr) } ?? false } ?? false)
    }()
    if !focusedHere, !["AXDateField", "AXTimeField", "AXDateTimeArea"].contains(role) { return (false, str(e, kAXValueAttribute) ?? "") }
    if ["AXDateField", "AXTimeField", "AXDateTimeArea"].contains(role) {
        // Date fields are a row of segments (month, day, year): start in the first and type digits; each
        // segment moves on by itself when full.
        // The segments (month, day, year steppers) can sit a few levels down inside the field.
        var segs: [(AXUIElement, CGRect)] = []
        var stack: [(AXUIElement, Int)] = ((attr(e, kAXChildrenAttribute) as? [AXUIElement]) ?? []).map { ($0, 1) }
        while let (c, d) = stack.popLast() {
            if axRole(c) == "AXIncrementor", let f = frame(c) { segs.append((c, f)) }
            else if d < 5 { stack += ((attr(c, kAXChildrenAttribute) as? [AXUIElement]) ?? []).map { ($0, d + 1) } }
        }
        segs.sort { $0.1.minX < $1.1.minX }
        // Click each segment and type its part with real number keys (segments ignore keyless characters
        // and don't always move on by themselves). Parts go in the order the segments appear.
        let digitKey: [Character: CGKeyCode] = ["0": 29, "1": 18, "2": 19, "3": 20, "4": 21, "5": 23, "6": 22, "7": 26, "8": 28, "9": 25]
        let parts = text.split { !$0.isNumber }.map(String.init)
        var pid: pid_t = 0
        AXUIElementGetPid(e, &pid)
        let before = Set(windows().filter { $0.pid == pid }.map { $0.id })
        let pairs: [((AXUIElement, CGRect)?, String)] = segs.count == parts.count ? zip(segs, parts).map { ($0, $1) } : [(segs.first, parts.joined())]
        for (seg, part) in pairs {
            if let seg { click(CGPoint(x: seg.1.midX, y: seg.1.midY)); Thread.sleep(forTimeInterval: 0.08) }
            for ch in part {
                guard let k = digitKey[ch] else { continue }
                let d = CGEvent(keyboardEventSource: src, virtualKey: k, keyDown: true)!, u = CGEvent(keyboardEventSource: src, virtualKey: k, keyDown: false)!
                d.flags = []; u.flags = []
                send(d); send(u)
                Thread.sleep(forTimeInterval: 0.03)
            }
        }
        Thread.sleep(forTimeInterval: 0.15)
        // Safari opens a calendar in its own little window over the form; later clicks would land on its days.
        // Tab closes it and keeps the date (Return would submit the form).
        if windows().contains(where: { $0.pid == pid && !before.contains($0.id) && $0.title.isEmpty && $0.w < 500 && $0.h < 500 }) {
            _ = pressKey("tab"); Thread.sleep(forTimeInterval: 0.2)
        }
        return (true, segs.compactMap { str($0.0, kAXValueAttribute) }.joined(separator: "/"))
    } else {
        let secure = role == "AXSecureTextField" || str(e, kAXSubroleAttribute) == "AXSecureTextField"
        replaceText(typingField(app, e), text, plain: !secure)
    }
    return (true, str(e, kAXValueAttribute) ?? "")
}

/// A menu item or list option with this text anywhere in the app: open dropdown menus and pickers often
/// live outside the window. Exact text first, then text that starts with it.
func findOption(_ app: AXUIElement, _ w: Win, _ option: String, excluding: AXUIElement? = nil) -> AXUIElement? {
    let q = fold(option)
    var roots: [AXUIElement] = (attr(app, kAXChildrenAttribute) as? [AXUIElement]) ?? []
    if let win = axWindow(app, w) { roots.insert(win, at: 0) }
    var exact: AXUIElement?, prefix: AXUIElement?, visited = 0
    var stack: [(AXUIElement, Int)] = roots.reversed().map { ($0, 0) }
    while let (el, depth) = stack.popLast(), visited < 20000, exact == nil {
        visited += 1
        let a = attrs(el, [kAXRoleAttribute, kAXTitleAttribute, kAXValueAttribute, kAXDescriptionAttribute, kAXChildrenAttribute])
        let role = strOf(a[0]) ?? ""
        if role == "AXMenuBar" { continue }
        // The dropdown's own text (a search box shows what was typed) isn't an option.
        if let x = excluding, CFEqual(el, x) { continue }
        if ["AXMenuItem", "AXStaticText", "AXCell", "AXRow", "AXButton", "AXRadioButton", "AXLink", "AXGroup", "AXListItem", "AXOption"].contains(role) {
            for t in [strOf(a[1]), strOf(a[2]), strOf(a[3])].compactMap({ $0 }).map(fold) where !t.isEmpty {
                if t == q { exact = el; break }
                if prefix == nil, t.hasPrefix(q), t.count <= q.count + 25 { prefix = el }
            }
        }
        if depth < 60, let kids = a[4] as? [AXUIElement] { for k in kids.reversed() { stack.append((k, depth + 1)) } }
    }
    return exact ?? prefix
}

/// The frame of the window an element is in.
func axWindowFrame(_ e: AXUIElement) -> CGRect? { attr(e, kAXWindowAttribute).flatMap { frame($0 as! AXUIElement) } }

/// Of many matches (every post's "Reply" button), the one that belongs with the anchor text: the first one at
/// or below the anchor's top, nearest first; if none is below, the nearest one above.
func nearestAfter(_ anchor: CGRect, _ cands: [(AXUIElement, [String: Any])]) -> (AXUIElement, [String: Any])? {
    let placed = cands.compactMap { c in frame(c.0).map { (c, $0) } }
    let below = placed.filter { $0.1.minY >= anchor.minY - 4 }.min { ($0.1.minY - anchor.minY) + abs($0.1.minX - anchor.minX) * 0.2 < ($1.1.minY - anchor.minY) + abs($1.1.minX - anchor.minX) * 0.2 }
    return below?.0 ?? placed.min { anchor.minY - $0.1.maxY < anchor.minY - $1.1.maxY }?.0
}
/// Where the `near` text is (on screen or scrolled out of view), for nearestAfter.
func anchorFrame(_ app: AXUIElement, _ w: Win, _ near: String) -> CGRect? {
    findTextEls(app, w, near, hidden: true).first.flatMap { frame($0.0) }
}

/// The text of an option-like element: title, value or description.
func optionText(_ el: AXUIElement) -> [String] { [str(el, kAXTitleAttribute), str(el, kAXValueAttribute), str(el, kAXDescriptionAttribute)].compactMap { $0 }.map(fold) }
func isInside(_ el: AXUIElement, _ ancestor: AXUIElement) -> Bool {
    var cur: AXUIElement? = el
    for _ in 0..<12 { guard let c = cur else { return false }; if CFEqual(c, ancestor) { return true }; cur = attr(c, kAXParentAttribute).map { $0 as! AXUIElement } }
    return false
}
/// The list a dropdown opened: the on-screen list, menu or table nearest below the dropdown (or above it).
func openList(_ app: AXUIElement, _ w: Win, near: CGRect) -> AXUIElement? {
    guard let root = axWindow(app, w) else { return nil }
    let win = CGRect(x: w.x, y: w.y, width: w.w, height: w.h)
    var best: (CGFloat, AXUIElement)?, stack: [(AXUIElement, Int)] = [(root, 0)], visited = 0
    while let (el, depth) = stack.popLast(), visited < 8000 {
        visited += 1
        let a = attrs(el, [kAXRoleAttribute, kAXChildrenAttribute])
        if ["AXList", "AXMenu", "AXTable", "AXOutline", "AXListBox"].contains(strOf(a[0]) ?? ""), let f = frame(el), f.intersects(win), f.height > 20 {
            let d = abs(f.minY - near.maxY) + abs(f.minX - near.minX) * 0.5
            if best == nil || d < best!.0 { best = (d, el) }
        }
        if depth < 60, let kids = a[1] as? [AXUIElement] { for k in kids.reversed() { stack.append((k, depth + 1)) } }
    }
    return best?.1
}
/// The rows of a list that are in view right now (a virtualized list only has these).
func visibleRows(_ list: AXUIElement, _ win: CGRect) -> [AXUIElement] {
    let kids = (attr(list, "AXVisibleChildren") as? [AXUIElement]) ?? (attr(list, kAXChildrenAttribute) as? [AXUIElement]) ?? []
    return kids.filter { frame($0).map { win.intersects($0) } ?? false }
}
func optionIn(_ list: AXUIElement, _ q: String) -> AXUIElement? {
    var stack: [(AXUIElement, Int)] = [(list, 0)], prefix: AXUIElement?, visited = 0
    while let (el, d) = stack.popLast(), visited < 3000 {
        visited += 1
        let a = attrs(el, [kAXTitleAttribute, kAXValueAttribute, kAXDescriptionAttribute, kAXChildrenAttribute])
        let t = [strOf(a[0]), strOf(a[1]), strOf(a[2])].compactMap { $0 }.map(fold)
        if t.contains(q) { return el }
        if prefix == nil, t.contains(where: { $0.hasPrefix(q) && $0.count <= q.count + 25 }) { prefix = el }
        if d < 8, let kids = a[3] as? [AXUIElement] { for k in kids.reversed() { stack.append((k, d + 1)) } }
    }
    return prefix
}
/// Scrolls an open list a screenful at a time, down to its end and then back up, until the option shows up.
/// Works for long lists and virtualized ones, where rows out of view don't exist until scrolled to.
func scrollListFor(_ app: AXUIElement, _ w: Win, _ list: AXUIElement, _ option: String) -> AXUIElement? {
    // In the background: an option already in view needs no scrolling; finding one further down needs the wheel,
    // which only the real cursor can turn.
    if inBackground { if let o = optionIn(list, fold(option)) { return o }; return withRealCursor { scrollListFor(app, w, list, option) } ?? nil }
    let q = fold(option), win = CGRect(x: w.x, y: w.y, width: w.w, height: w.h)
    let deadline = Date().addingTimeInterval(20)
    for dir: Int32 in [-1, 1] {
        var last = "", same = 0
        while Date() < deadline {
            if let o = optionIn(list, q) { return o }
            let rows = visibleRows(list, win)
            let box = rows.compactMap(frame).reduce(CGRect.null) { $0.union($1) }.intersection(win)
            guard !box.isNull, box.height > 4 else { return nil }
            let sig = rows.map { optionText($0).first ?? "" }.joined(separator: "|")
            if sig == last { same += 1; if same >= 2 { break } } else { same = 0 }
            last = sig
            // Most of a screenful, so a virtualized list never skips rows between looks.
            let px = Int32(max(40, box.height * 0.7))
            moveTo(CGPoint(x: box.midX, y: box.midY))
            if let e = CGEvent(scrollWheelEvent2Source: src, units: .pixel, wheelCount: 1, wheel1: dir * px, wheel2: 0, wheel3: 0) { e.flags = []; sendScroll(e) }
            Thread.sleep(forTimeInterval: 0.07)
        }
    }
    return optionIn(list, q)
}

/// Presses an element, or clicks its middle if it can't be pressed. Scrolls it into view first.
func activate(_ e: AXUIElement) {
    AXUIElementPerformAction(e, "AXScrollToVisible" as CFString)
    if axRole(e) == "AXMenuItem" || AXUIElementPerformAction(e, kAXPressAction as CFString) == .success {
        if axRole(e) == "AXMenuItem" { AXUIElementPerformAction(e, kAXPressAction as CFString) }
        return
    }
    if pressText(e) { return }
    if let f = frame(e) { click(CGPoint(x: f.midX, y: f.midY)) }
}

func scrollAt(_ p: CGPoint, dy: Int32, dx: Int32) {
    moveTo(p)
    Thread.sleep(forTimeInterval: 0.03)
    if let e = CGEvent(scrollWheelEvent2Source: src, units: .line, wheelCount: 2, wheel1: dy, wheel2: dx, wheel3: 0) { e.flags = []; sendScroll(e) }
}

/// What click_text may click: the words as a whole label or a whole word in one, never inside other words
/// ("Follow" must not click "Following", "Speed" not a clip called "MTLSVideoP:speed.mp4").
func clickMatch(_ m: [String: Any]) -> Bool { (m["match"] as? String) != "partial" }

/// A whole label or heading, not the same words buried in a paragraph.
func wholeMatch(_ m: [String: Any], _ q: String) -> Bool {
    (m["match"] as? String) != "partial" || ((m["text"] as? String) ?? "").count <= max(40, q.count * 3)
}

/// Visible text isn't there, but it may be further down the page: scroll the best match into view.
/// Returns true if something was scrolled.
func scrollToText(_ app: AXUIElement, _ w: Win, _ q: String) -> Bool {
    let win = CGRect(x: w.x, y: w.y, width: w.w, height: w.h)
    guard let (e, _) = findTextEls(app, w, q, hidden: true).first(where: { wholeMatch($0.1, q) && !(frame($0.0).map { win.intersects($0) } ?? false) }) else { return false }
    var cur: AXUIElement? = e
    for _ in 0..<4 {
        guard let c = cur else { break }
        if AXUIElementPerformAction(c, "AXScrollToVisible" as CFString) == .success { Thread.sleep(forTimeInterval: 0.35); return true }
        cur = attr(c, kAXParentAttribute).map { $0 as! AXUIElement }
    }
    return false
}

/// Readable text in the window (headings, paragraphs, labels), top to bottom, so pages can be read without
/// a screenshot. Visible text only, capped so a long page can't flood the reply.
/// Text on the page that's scrolled out of view, top to bottom. When it's long, the start and the end are
/// kept (headings up top, contact details and footers at the bottom), with a note for what's in between.
/// Every text and heading in the window, in one pass (role, text, place and children in one round trip each):
/// on-screen texts as (y, x, text) for pageText, and scrolled-out-of-view ones for offscreenText.
struct TextScan { var on: [(CGFloat, CGFloat, String)] = []; var off: [(CGFloat, String)] = [] }
func scanText(_ app: AXUIElement, _ w: Win, wantOn: Bool = true, wantOff: Bool = true) -> TextScan {
    var scan = TextScan()
    guard let root = axWindow(app, w) else { return scan }
    let win = CGRect(x: w.x, y: w.y, width: w.w, height: w.h)
    var seenOn = Set<String>(), seenOff = Set<String>(), visited = 0
    var stack: [(AXUIElement, Int)] = [(root, 0)]
    // The in-view pass stopped at 8000 elements and the out-of-view one at 12000; keep both limits.
    let maxVisit = wantOff ? 12000 : 8000
    while let (el, depth) = stack.popLast(), visited < maxVisit {
        visited += 1
        let a = attrs(el, [kAXRoleAttribute, kAXValueAttribute, kAXTitleAttribute, kAXDescriptionAttribute, kAXPositionAttribute, kAXSizeAttribute, kAXChildrenAttribute])
        let role = strOf(a[0]) ?? ""
        if role == "AXStaticText" || role == "AXHeading", let f = frameOf(a[4], a[5]) {
            let norm = { (t: String) in t.replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression).trimmingCharacters(in: .whitespaces) }
            if win.intersects(f) {
                if wantOn, visited <= 8000, let t = strOf(a[1]) ?? strOf(a[2]) ?? strOf(a[3]) {
                    let line = norm(t)
                    if line.count >= 2, seenOn.insert(line).inserted { scan.on.append((f.minY, f.minX, String(line.prefix(160)))) }
                }
            } else if wantOff, f.height > 1, let t = strOf(a[1]) ?? strOf(a[2]) {
                let line = norm(t)
                if line.count >= 2, seenOff.insert(line).inserted { scan.off.append((f.minY, String(line.prefix(160)))) }
            }
        }
        if depth < 60, let kids = a[6] as? [AXUIElement] { for k in kids.reversed() { stack.append((k, depth + 1)) } }
    }
    return scan
}

func offscreenText(_ app: AXUIElement, _ w: Win, cap: Int, scan: TextScan? = nil) -> [String] {
    let found = (scan ?? scanText(app, w, wantOn: false)).off
    let lines = found.sorted { $0.0 < $1.0 }.map { $0.1 }
    if lines.reduce(0, { $0 + $1.count + 1 }) <= cap { return lines }
    var head: [String] = [], tail: [String] = [], h = 0, t = 0
    for l in lines { if h + l.count > cap / 2 { break }; head.append(l); h += l.count + 1 }
    for l in lines.reversed() { if t + l.count > cap / 2 { break }; tail.insert(l, at: 0); t += l.count + 1 }
    return head + ["…(\(lines.count - head.count - tail.count) more lines in between; point_at or click_text with their words scrolls there)"] + tail
}

func pageText(_ app: AXUIElement, _ w: Win, cap: Int = 1800, scan: TextScan? = nil) -> [String] {
    let found = (scan ?? scanText(app, w, wantOff: false)).on
    var out: [String] = [], total = 0
    let sorted = found.sorted(by: { abs($0.0 - $1.0) > 4 ? $0.0 < $1.0 : $0.1 < $1.1 })
    for (k, (_, _, t)) in sorted.enumerated() {
        if total + t.count > cap { out.append("…(\(sorted.count - k) more lines further down this screen; read_window shows them all)"); break }
        out.append(t); total += t.count + 1
    }
    return out
}

// ---------- every phrase in the window (ui <target> all) ----------
// Only for the sidecar's lock on a press, never for the model, a log or a file. pageText and offscreenText cut what they
// show; this gives each phrase to its end, on screen or not, or says it isn't the whole window (whole: false).

/// What one element gives: its phrases, what's in it, whether a page or a dialog starts there, and whether the app didn't answer for it.
struct WholeNode<T> { var texts: [String?] = [], kids: [T] = [], web = false, dialog = false, lost = false }
/// all: the page's (or the app's) phrases and its dialogs', in their order and each time they come; bar: what a browser shows around its page (tabs, favourites, address).
struct WholeText { var all: [String] = [], bar: [String] = [], whole = false, lost = false }
/// Reads the roots (each with: is it page already?) to the last element. Any limit reached, no time left or no answer: whole stays false.
func readWhole<T>(_ roots: [(T, Bool)], visits: Int = 40_000, deepest: Int = 400, bytes: Int = 2_000_000, late: () -> Bool, read: (T, Bool) -> WholeNode<T>) -> WholeText {
    var r = WholeText(), count = 0, size = 0
    var stack = roots.reversed().map { (el: $0.0, depth: 0, page: $0.1, web: false) }
    if stack.isEmpty { return r }
    while let s = stack.popLast() {
        count += 1
        if count > visits || late() { return r }
        let n = read(s.el, s.web), page = s.page || n.web || n.dialog
        for case let raw? in n.texts {
            let t = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            if t.isEmpty { continue }
            size += t.utf8.count
            if size > bytes { return r }
            if page { r.all.append(t) } else { r.bar.append(t) }
        }
        if n.lost { r.lost = true; return r }
        if n.kids.isEmpty { continue }
        if s.depth >= deepest { return r }
        stack += n.kids.reversed().map { (el: $0, depth: s.depth + 1, page: page, web: s.web || n.web) }
    }
    r.whole = true
    return r
}
/// An element's phrases. Not a password's value, which isn't even asked for (what the field is called counts). A window's or
/// a page's own title is the window's, and its close, minimise and zoom buttons say nothing: with those, one that shows
/// no text at all would look read. In a page a group's value is only what's inside it.
func wholeTexts(role: String, subrole: String, root: Bool, web: Bool, leaf: Bool, names: [String?], value: () -> String?) -> [String?] {
    if root || (role == "AXWebArea" && !web) || ["AXCloseButton", "AXMinimizeButton", "AXZoomButton", "AXFullScreenButton"].contains(subrole) { return [] }
    if role == "AXSecureTextField" || subrole == "AXSecureTextField" || (web && !leaf && role == "AXGroup") { return names }
    return [value()] + names
}
/// What a checkbox or a radio button shows: only a sign, so it never counts as a word. nil: any other element, or no number.
func optionMark(role: String, _ n: Int?) -> String? {
    guard let n, ["AXCheckBox", "AXRadioButton"].contains(role) else { return nil }
    return n == 0 ? "○" : n == 1 ? "◉" : "◐"
}
/// Did the app fail to answer, rather than say there's none? Any doubt counts for what's inside an element (kids).
func unanswered(_ e: AXError, kids: Bool) -> Bool {
    if e == .success || e == .noValue || e == .attributeUnsupported { return false }
    return kids || e == .cannotComplete || e == .invalidUIElement || e == .apiDisabled
}
/// What one element says of what's around the page: page is its size and address, when it is one.
struct AroundNode<T> { var kids: [T] = [], dialog = false, lost = false, page: (size: Double, url: String)? = nil }
/// The main page's address ("" with no page) and how many sheets, dialogs and popovers are on a window (over: those that
/// are windows of their own). It never goes into a page. Not read to the end: nil.
func readAround<T>(_ root: T, over: [T], visits: Int = 8000, late: () -> Bool, read: (T) -> AroundNode<T>) -> (url: String, dialogs: Int)? {
    var url = "", biggest = -1.0, dialogs = over.count, count = 0
    var stack = (over.reversed() + [root]).map { (el: $0, top: true) }
    while let s = stack.popLast() {
        count += 1
        if count > visits || late() { return nil }
        let n = read(s.el)
        if n.lost { return nil }
        if n.dialog, !s.top { dialogs += 1 }
        if let p = n.page { if p.size > biggest { biggest = p.size; url = p.url }; continue }
        stack += n.kids.reversed().map { (el: $0, top: false) }
    }
    return (url, dialogs)
}
/// Made-up windows for --self-test and sidecar/test/whole-read-swift.test.mjs.
func aroundCases() -> [(String, Bool)] {
    var tree: [Int: AroundNode<Int>] = [
        1: AroundNode(kids: [2, 3, 5]), 2: AroundNode(kids: [6]), 3: AroundNode(kids: [4], page: (900, "https://loja.test/pagar")), 4: AroundNode(dialog: true, lost: true),
        5: AroundNode(kids: [7], dialog: true), 6: AroundNode(page: (20, "https://anuncio.test/")), 7: AroundNode(dialog: true), 8: AroundNode(dialog: true),
    ]
    let look = { (over: [Int], visits: Int, late: Bool) in readAround(1, over: over, visits: visits, late: { late }) { tree[$0] ?? AroundNode() } }
    let a = look([], 99, false), b = look([8], 99, false), few = look([], 5, false), enough = look([], 6, false), late = look([], 99, true)
    tree[2]?.lost = true
    let lost = look([], 99, false), none = readAround(1, over: [], late: { false }) { _ in AroundNode<Int>() }
    let pay: [String: Any] = ["id": 2, "role": "button", "label": "Continuar"], controls: [[String: Any]] = [["id": 1, "role": "link", "label": "Ajuda"], pay, ["id": 3, "role": "button", "label": "x", "name": "x e pagar"]]
    let same = { (x: [String: Any], now: (url: String, dialogs: Int)?) in sameAround(x, controls: controls, windows: { [7, 9] }, around: { now }) }
    let now = (url: "https://loja.test/pagar", dialogs: 1), all: [String: Any] = ["target": pay, "url": now.url, "windows": [9, 7], "dialogs": 1]
    let with = { (k: String, v: Any) in same(all.merging([k: v]) { $1 }, now) }
    let keys = { (want: Any, on: [Int]) in sameAround(["focus": want], controls: controls.map { c in on.contains(c["id"] as? Int ?? 0) ? c.merging(["focused": true]) { $1 } : c }, windows: { [] }, around: { nil }) }
    var asked = false
    let old = sameAround(["title": "Loja", "fields": [Any](), "lines": [String]()], controls: [], windows: { asked = true; return [] }, around: { asked = true; return nil })
    return [
        ("the biggest page's address, without going into it", a?.url == "https://loja.test/pagar"),
        ("a sheet and the one on it are counted, and a dialog window", a?.dialogs == 2 && b?.dialogs == 3),
        ("a window with no page has no address", none?.url == "" && none?.dialogs == 0),
        ("no answer, no time or too much isn't read", lost == nil && late == nil && few == nil && enough != nil),
        ("without the lock's keys nothing more is looked at", old && !asked),
        ("all the same goes on, windows in any order", same(all, now)),
        ("the control with that id has another name, role or is gone", !with("target", ["id": 2, "role": "button", "label": "Pagar"]) && !with("target", ["id": 2, "role": "link", "label": "Continuar"]) && !with("target", ["id": 4, "role": "button", "label": "Continuar"])),
        ("a long name is compared whole when it's given", with("target", ["id": 3, "role": "button", "label": "x", "name": "x e pagar"]) && !with("target", ["id": 3, "role": "button", "label": "x", "name": "x e sair"])),
        ("another address", !with("url", "https://loja.test/") && !with("url", "")),
        ("a window more or less", !with("windows", [7]) && !with("windows", [7, 9, 11])),
        ("the keyboard is in another control, in two or in none", keys(pay, [2]) && !keys(pay, [1]) && !keys(pay, [1, 2]) && !keys(pay, []) && !keys(NSNull(), [2]) && !keys(["role": "link", "label": "Continuar"], [2])),
        ("a dialog more or less", !with("dialogs", 0) && !with("dialogs", 2)),
        ("what can't be read has changed", !same(["url": ""], nil) && !same(["dialogs": 0], nil) && !sameAround(["windows": [Int]()], controls: [], windows: { [] }, around: { nil })),
        ("a key that says nothing has changed too", ["target", "url", "windows", "dialogs"].allSatisfy { !with($0, NSNull()) }),
    ]
}
func lineCases() -> [(String, Bool)] {
    let was: [Any] = ["Entrada", "R$ 10,00", "Total", "R$ 90,00", ["Expira em ", ""]]
    let now = { (lines: String...) in sameLines(was, lines) }, time = { (line: String) in sameLines([["Expira em ", " (Pix)"]], [line]) }
    return [
        ("every line the same, and the countdown went on", now("Entrada", "R$ 10,00", "Total", "R$ 90,00", "Expira em 09:57")),
        ("two amounts that change places", !now("Entrada", "R$ 90,00", "Total", "R$ 10,00", "Expira em 09:57")),
        ("a line more, a line less, another line", !now("Entrada", "R$ 10,00", "Total", "R$ 90,00", "Expira em 09:57", "Seguro R$ 5,00") && !now("Entrada", "R$ 10,00", "Total", "R$ 90,00") && !now("Entrada", "R$ 10,00", "Total", "R$ 90,01", "Expira em 09:57")),
        ("a time in any of its ways", ["09:57", "00:09:57", "9 min 57 s", "09m57s", "9 minutes 57 seconds", "30\u{a0}segundos", "2 MIN"].allSatisfy { time("Expira em \($0) (Pix)") }),
        ("between what is around it only a short time", ["", " ", "min", "R$ 9", "9,57", "9 dias", "9 min para Bia", "٩:٥٧", "5\u{301}", "9\n57", "1111111111111111111111111"].allSatisfy { !time("Expira em \($0) (Pix)") }),
        ("another start or end, or one inside the other", !time("Vence em 09:57 (Pix)") && !time("Expira em 09:57 (TED)") && !sameLines([["1:2", "2:1"]], ["1:2:1"])),
        ("the same letters written another way aren't the same", !sameLines(["caf\u{e9}"], ["cafe\u{301}"])),
        ("what says nothing has changed", !sameLines(NSNull(), []) && !sameLines("x", ["x"]) && !sameLines([NSNull()], ["x"]) && !sameLines([["x"]], ["x1"]) && !sameLines([["", "", ""]], ["1"]) && !sameLines([1], ["1"]) && sameLines([Any](), [])),
    ]
}
func wholeCases() -> [(String, Bool)] {
    let long = String(repeating: "Leia com calma. ", count: 20) + "Total R$ 120,00", label = String(repeating: "x", count: 80) + " e pagar R$ 9,90"
    let tree: [Int: WholeNode<Int>] = [
        1: WholeNode(kids: [2, 3, 7]), 2: WholeNode(texts: ["Nubank", "Favoritos"]), 3: WholeNode(kids: [4, 5], web: true),
        4: WholeNode(texts: [long, nil, "  "]), 5: WholeNode(texts: [label, long], kids: [6]), 6: WholeNode(texts: ["Ajuda"]),
        7: WholeNode(texts: ["Salvar senha?"], dialog: true),
    ]
    let read = { (id: Int, _: Bool) in tree[id] ?? WholeNode<Int>() }, never = { false }
    let page = readWhole([(1, false)], late: never, read: read), app = readWhole([(1, true)], late: never, read: read)
    let deep = { (id: Int, _: Bool) in WholeNode(texts: ["\(id)"], kids: id < 9 ? [id + 1] : []) }
    var asked = false, ticks = 0
    let secret = { (role: String, sub: String) in wholeTexts(role: role, subrole: sub, root: false, web: true, leaf: true, names: ["Senha"]) { asked = true; return "1234" } }
    let plain = { (role: String, sub: String, root: Bool, web: Bool, leaf: Bool) in wholeTexts(role: role, subrole: sub, root: root, web: web, leaf: leaf, names: ["Nome"]) { "R$ 5,00" }.compactMap { $0 } }
    let bill = { (last: String, bytes: Int) in readWhole([(1, true)], bytes: bytes, late: never) { (_: Int, _: Bool) in WholeNode(texts: ["Fatura", "R$ 900,00", "Mínimo", "R$ 90,00", "Você vai pagar", last]) } }
    let least = bill("R$ 90,00", 999).all, total = bill("R$ 900,00", 999).all
    let lost = readWhole([(1, true)], late: never) { id, _ in id == 5 ? WholeNode(lost: true) : read(id, false) }
    return [
        ("a price at the end of a long paragraph is read", long.count > 160 && page.all.contains { $0.hasSuffix("R$ 120,00") }),
        ("a long label is read to its end", page.all.contains(label)),
        ("every phrase, repeated ones too, in order", page.all == [long, label, long, "Ajuda", "Salvar senha?"]),
        ("an amount that turns into another one on the screen is another screen", least.count == 6 && total.count == 6 && least != total && sameLines(least, least) && !sameLines(least, total) && !sameLines(total, least)),
        ("a favourite is only in bar", page.bar == ["Nubank", "Favoritos"] && !page.all.contains("Nubank")),
        ("an app that is no browser has no bar", app.bar.isEmpty && app.all.first == "Nubank" && app.whole),
        ("read to the end, it's whole", page.whole && !page.lost),
        ("a page with no text leaves all empty", { let r = readWhole([(1, false)], late: never) { id, _ in id == 1 ? WholeNode(kids: [2, 3]) : id == 2 ? WholeNode(texts: ["Aba"]) : WholeNode(web: true) }; return r.all.isEmpty && r.bar == ["Aba"] }()),
        ("too many elements isn't whole", !readWhole([(1, false)], visits: 6, late: never, read: read).whole && readWhole([(1, false)], visits: 7, late: never, read: read).whole),
        ("too deep isn't whole", !readWhole([(1, true)], deepest: 7, late: never, read: deep).whole && readWhole([(1, true)], deepest: 8, late: never, read: deep).whole),
        ("too much text isn't whole", !readWhole([(1, true)], bytes: 8, late: never, read: deep).whole && readWhole([(1, true)], bytes: 9, late: never, read: deep).whole),
        ("repeated ones count as text too", !bill("R$ 90,00", 52).whole && bill("R$ 90,00", 53).whole),
        ("an option's mark: off, on, mixed", [0, 1, 2, -1].map { optionMark(role: "AXCheckBox", $0) } == ["○", "◉", "◐", "◐"] && [0, 1].map { optionMark(role: "AXRadioButton", $0) } == ["○", "◉"]),
        ("no mark for what isn't an option, or has no number", ["AXSlider", "AXScrollBar", "AXProgressIndicator", "AXDisclosureTriangle", "AXStaticText"].allSatisfy { optionMark(role: $0, 1) == nil } && optionMark(role: "AXCheckBox", nil) == nil),
        ("no time left isn't whole", !readWhole([(1, true)], late: { ticks += 1; return ticks > 3 }, read: deep).whole),
        ("no window or no answer isn't whole", !readWhole([], late: never, read: read).whole && !lost.whole && lost.lost),
        ("a password's value isn't asked for, its name is read", secret("AXSecureTextField", "") + secret("AXTextField", "AXSecureTextField") == ["Senha", "Senha"] && !asked),
        ("any other element gives its value and names", plain("AXImage", "", false, false, true) == ["R$ 5,00", "Nome"] && plain("AXGroup", "", false, false, false) == ["R$ 5,00", "Nome"] && plain("AXGroup", "", false, true, true) == ["R$ 5,00", "Nome"]),
        ("a window's own title and buttons aren't its text", plain("AXWindow", "", true, false, false) == [] && plain("AXButton", "AXCloseButton", false, false, true) == [] && plain("AXWebArea", "", false, false, false) == [] && plain("AXWebArea", "", false, true, false) == ["R$ 5,00", "Nome"]),
        ("no answer isn't the same as none", !unanswered(.noValue, kids: true) && !unanswered(.attributeUnsupported, kids: true) && unanswered(.failure, kids: true) && !unanswered(.failure, kids: false) && unanswered(.cannotComplete, kids: false)),
    ]
}
/// attrs(), saying also which error each one gave.
func attrsAsked(_ el: AXUIElement, _ names: [String]) -> [(AnyObject?, AXError)] {
    var v: CFArray?
    let e = AXUIElementCopyMultipleAttributeValues(el, names as CFArray, AXCopyMultipleAttributeOptions(rawValue: 0), &v)
    if e == .cannotComplete || e == .invalidUIElement { return names.map { _ in (nil, e) } }
    guard e == .success, let arr = v as [AnyObject]?, arr.count == names.count else {
        return names.map { n -> (AnyObject?, AXError) in var x: AnyObject?; let e = AXUIElementCopyAttributeValue(el, n as CFString, &x); return (e == .success ? x : nil, e) }
    }
    return arr.map { x -> (AnyObject?, AXError) in
        if x is NSNull { return (nil, .noValue) }
        guard CFGetTypeID(x) == AXValueGetTypeID(), AXValueGetType(x as! AXValue) == .axError else { return (x, .success) }
        var why = AXError.failure
        return (nil, AXValueGetValue(x as! AXValue, .axError, &why) ? why : .failure)
    }
}
/// A sheet, a dialog or a popover.
func overWindow(_ role: String, _ subrole: String) -> Bool { isModal(role, subrole) || role == "AXPopover" || subrole == "AXSystemDialog" }
/// The app's windows, and the ones among them that are dialogs over this one (root). nil: the app didn't answer.
func dialogWindows(_ app: AXUIElement, _ root: AXUIElement, _ here: CGRect) -> (wins: [AXUIElement], over: [AXUIElement])? {
    let own = attrsAsked(app, [kAXWindowsAttribute, kAXChildrenAttribute]), wins = own[0].0 as? [AXUIElement] ?? []
    if own.contains(where: { unanswered($0.1, kids: true) }) { return nil }
    var over: [AXUIElement] = []
    for e in wins + (own[1].0 as? [AXUIElement] ?? []) where !CFEqual(root, e) && !over.contains(where: { CFEqual($0, e) }) {
        let a = attrs(e, [kAXRoleAttribute, kAXSubroleAttribute, "AXModal"]), modal = (a[2] as? Bool) == true
        if modal || (overWindow(strOf(a[0]) ?? "", strOf(a[1]) ?? "") && frame(e)?.intersects(here) != false) { over.append(e) }
    }
    return (wins, over)
}
/// readAround of a real window, the one read for `ui <target> all` and for act's last look alike, in at most a second.
func aroundPage(_ app: AXUIElement, _ w: Win) -> (url: String, dialogs: Int)? {
    let until = Date().addingTimeInterval(1), everything = AXUIElementCreateSystemWide()
    // An app that hangs isn't waited for past that; after it, the usual wait again.
    AXUIElementSetMessagingTimeout(everything, 1)
    defer { AXUIElementSetMessagingTimeout(everything, 0) }
    guard let root = axWindow(app, w), let tops = dialogWindows(app, root, CGRect(x: w.x, y: w.y, width: w.w, height: w.h)) else { return nil }
    return readAround(root, over: tops.over, late: { Date() > until }) { (el: AXUIElement) -> AroundNode<AXUIElement> in
        let a = attrsAsked(el, [kAXRoleAttribute, kAXSubroleAttribute, kAXChildrenAttribute]), role = strOf(a[0].0) ?? ""
        var n = AroundNode<AXUIElement>(kids: a[2].0 as? [AXUIElement] ?? [], dialog: overWindow(role, strOf(a[1].0) ?? ""))
        n.lost = a.enumerated().contains { unanswered($0.element.1, kids: $0.offset == 2) }
        if role == "AXWebArea" {
            let u = attrsAsked(el, ["AXURL"])[0]
            if unanswered(u.1, kids: true) { n.lost = true }
            n.page = (frame(el).map { Double($0.width * $0.height) } ?? 0, (u.0 as? URL)?.absoluteString ?? strOf(u.0) ?? "")
        }
        // A long list: only the rows in view can have a popover.
        if n.kids.count > 100, role == "AXTable" || role == "AXOutline", let rows = attr(el, "AXVisibleRows") as? [AXUIElement], !rows.isEmpty { n.kids = rows }
        return n
    }
}
/// The window's every phrase (with the sheets, dialogs and popovers on it, windows of their own too), in at most ~3 s.
func wholeWindow(_ app: AXUIElement, _ w: Win) -> WholeText {
    let until = Date().addingTimeInterval(3), browser = BROWSERS.contains(w.app) || BROWSERS.contains(NSRunningApplication(processIdentifier: w.pid)?.localizedName ?? "")
    // An app that hangs isn't waited for past that; after it, the usual wait again.
    let everything = AXUIElementCreateSystemWide()
    AXUIElementSetMessagingTimeout(everything, 1)
    defer { AXUIElementSetMessagingTimeout(everything, 0) }
    let here = CGRect(x: w.x, y: w.y, width: w.w, height: w.h)
    let same = { (f: CGRect?) in f.map { abs($0.minX - here.minX) <= 2 && abs($0.minY - here.minY) <= 2 && abs($0.width - here.width) <= 2 && abs($0.height - here.height) <= 2 } ?? false }
    let mostly = { (f: CGRect) in let i = f.intersection(here); return !i.isNull && i.width * i.height >= max(f.width * f.height, here.width * here.height) * 0.8 }
    let string = { (v: AnyObject?) in (v as? String) ?? (v as? NSAttributedString)?.string }
    var text = WholeText(), tries = 0
    // A page redrawing itself loses an element now and then: read once more, in the time that's left.
    repeat {
        text = WholeText(); tries += 1
        guard let root = axWindow(app, w) else { return text }
        guard let tops = dialogWindows(app, root, here) else { text.lost = true; continue }
        var found = same(frame(root)) || (tops.wins.count == 1 && (frame(root).map(mostly) ?? false))
        text = readWhole(([root] + tops.over).enumerated().map { ($0.element, !browser || $0.offset > 0) }, late: { Date() > until }) { (el: AXUIElement, web: Bool) -> WholeNode<AXUIElement> in
            let a = attrsAsked(el, [kAXRoleAttribute, kAXSubroleAttribute, kAXChildrenAttribute, kAXTitleAttribute, kAXDescriptionAttribute, "AXPlaceholderValue", kAXHelpAttribute])
            let role = strOf(a[0].0) ?? "", subrole = strOf(a[1].0) ?? "", kids = a[2].0 as? [AXUIElement] ?? []
            var n = WholeNode<AXUIElement>(kids: kids, web: role == "AXWebArea", dialog: overWindow(role, subrole))
            n.lost = a.enumerated().contains { unanswered($0.element.1, kids: $0.offset == 2) }
            // (Only words and an option's mark: a scroll bar's 0.25 isn't a price.)
            n.texts = wholeTexts(role: role, subrole: subrole, root: CFEqual(el, root), web: web, leaf: kids.isEmpty, names: a[3...].map { string($0.0) }) {
                let v = attrsAsked(el, [kAXValueAttribute])[0]
                if unanswered(v.1, kids: false) { n.lost = true }
                return string(v.0) ?? optionMark(role: role, (v.0 as? NSNumber)?.intValue)
            }
            if n.dialog, same(frame(el)) { found = true }
            return n
        }
        // Another window than the one asked for (axWindow falls back to the one in use) says nothing of this one.
        if !found { text.whole = false }
    } while text.lost && tries < 2 && Date() < until
    // Without Screen Recording the window list has no titles: the title is only here.
    if w.title.isEmpty, !text.all.isEmpty, let t = axWindow(app, w).flatMap({ str($0, kAXTitleAttribute) }) { text.all.insert(t, at: 0) }
    return text
}

/// After a click or key press the page may be loading: re-read until the controls stop changing (max ~1.2 s).
// ---------- precise places: a guess fitted to the pixels, and text found by reading the screen ----------

/// Grows `m` by `r` pixels (square), so nearby ink counts as one piece: a word's letters, an icon's strokes.
func dilate(_ m: [Bool], _ w: Int, _ h: Int, _ r: Int) -> [Bool] {
    guard r > 0 else { return m }
    var a = [Bool](repeating: false, count: w * h)
    for y in 0 ..< h {
        var d = r + 1
        for x in 0 ..< w { d = m[y * w + x] ? 0 : d + 1; if d <= r { a[y * w + x] = true } }
        d = r + 1
        for x in stride(from: w - 1, through: 0, by: -1) { d = m[y * w + x] ? 0 : d + 1; if d <= r { a[y * w + x] = true } }
    }
    var b = [Bool](repeating: false, count: w * h)
    for x in 0 ..< w {
        var d = r + 1
        for y in 0 ..< h { d = a[y * w + x] ? 0 : d + 1; if d <= r { b[y * w + x] = true } }
        d = r + 1
        for y in stride(from: h - 1, through: 0, by: -1) { d = a[y * w + x] ? 0 : d + 1; if d <= r { b[y * w + x] = true } }
    }
    return b
}

/// The tight box of what's drawn in `px` (RGBA, w×h, top row first) that the guessed box `g` (pixels) was meant for.
/// The background is read off the edges; whatever differs from it is ink; ink within `join` px counts as one piece;
/// the pieces centred in the guess make the box. Else the nearest piece of about the right size, else nil (nothing
/// stands out there, or the guess sits inside something big like a photo).
func fitBox(_ px: [UInt8], _ w: Int, _ h: Int, _ g: CGRect, join: Int) -> CGRect? {
    guard w >= 3, h >= 3, px.count >= w * h * 4, g.width > 0, g.height > 0 else { return nil }
    var rs: [UInt8] = [], gs: [UInt8] = [], bs: [UInt8] = []
    func edge(_ x: Int, _ y: Int) { let i = (y * w + x) * 4; rs.append(px[i]); gs.append(px[i + 1]); bs.append(px[i + 2]) }
    for x in 0 ..< w { edge(x, 0); edge(x, h - 1) }
    for y in 1 ..< h - 1 { edge(0, y); edge(w - 1, y) }
    func median(_ a: [UInt8]) -> Int { Int(a.sorted()[a.count / 2]) }
    let bg = (median(rs), median(gs), median(bs))
    var ink = [Bool](repeating: false, count: w * h), count = 0
    for i in 0 ..< w * h {
        let d = max(abs(Int(px[i * 4]) - bg.0), abs(Int(px[i * 4 + 1]) - bg.1), abs(Int(px[i * 4 + 2]) - bg.2))
        if d > 38 { ink[i] = true; count += 1 }
    }
    if count == 0 || Double(count) > 0.6 * Double(w * h) { return nil }
    let joined = dilate(ink, w, h, join)
    var label = [Int32](repeating: -1, count: w * h)
    var pieces: [CGRect] = [], sizes: [Int] = [], stack: [Int] = []
    for start in 0 ..< w * h where joined[start] && label[start] < 0 {
        let id = Int32(pieces.count)
        var x0 = Int.max, y0 = Int.max, x1 = -1, y1 = -1, n = 0
        label[start] = id; stack.append(start)
        while let i = stack.popLast() {
            let x = i % w, y = i / w
            if ink[i] { x0 = min(x0, x); y0 = min(y0, y); x1 = max(x1, x); y1 = max(y1, y); n += 1 }
            for j in [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1] where j >= 0 && joined[j] && label[j] < 0 {
                label[j] = id; stack.append(j)
            }
        }
        pieces.append(n > 0 ? CGRect(x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1) : .null); sizes.append(n)
    }
    let area = Double(g.width * g.height), roomy = g.insetBy(dx: -g.width * 0.15, dy: -g.height * 0.15)
    var pick: CGRect?
    // Specks (anti-aliasing) and panels far bigger than the guess don't count.
    for (r, n) in zip(pieces, sizes) where n >= 3 && Double(r.width * r.height) <= 6 * area && roomy.contains(CGPoint(x: r.midX, y: r.midY)) {
        pick = pick.map { $0.union(r) } ?? r
    }
    if pick == nil {
        var best = CGFloat.greatestFiniteMagnitude
        for (r, n) in zip(pieces, sizes) where n >= 3 {
            let ratio = Double(r.width * r.height) / area, d = hypot(r.midX - g.midX, r.midY - g.midY)
            if ratio > 0.08, ratio < 6, d <= max(g.width, g.height) * 0.75, d < best { best = d; pick = r }
        }
    }
    guard let p = pick else { return nil }
    let ratio = Double(p.width * p.height) / area
    return ratio > 0.04 && ratio < 6 ? p : nil
}

/// `r` cut to the display it's on (a capture can't reach past it).
func onDisplay(_ r: CGRect) -> CGRect {
    var ids = [CGDirectDisplayID](repeating: 0, count: 16), n: UInt32 = 0
    CGGetActiveDisplayList(16, &ids, &n)
    let c = CGPoint(x: r.midX, y: r.midY)
    let d = ids.prefix(Int(n)).map { CGDisplayBounds($0) }.first { $0.contains(c) } ?? CGDisplayBounds(CGMainDisplayID())
    return r.intersection(d)
}

/// A guessed box (global points) fitted to what's drawn around it in `img`, a capture of `area` (global points).
/// Letter-sized guesses join nothing, so neighbouring letters stay apart; bigger ones join ink up to 3 points apart.
func fitRect(in img: CGImage, area: CGRect, guess g: CGRect) -> CGRect? {
    let scale = CGFloat(img.width) / max(1, area.width)
    let pad = max(12, 0.6 * max(g.width, g.height))
    let want = g.insetBy(dx: -pad, dy: -pad).intersection(area)
    guard !want.isEmpty else { return nil }
    let cut = CGRect(x: ((want.minX - area.minX) * scale).rounded(.down), y: ((want.minY - area.minY) * scale).rounded(.down),
                     width: (want.width * scale).rounded(.up), height: (want.height * scale).rounded(.up))
        .intersection(CGRect(x: 0, y: 0, width: img.width, height: img.height))
    guard let crop = img.cropping(to: cut) else { return nil }
    let w = crop.width, h = crop.height
    var buf = [UInt8](repeating: 0, count: w * h * 4)
    let drawn: Bool = buf.withUnsafeMutableBytes { raw in
        guard let ctx = CGContext(data: raw.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                                  space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
        ctx.draw(crop, in: CGRect(x: 0, y: 0, width: w, height: h))
        return true
    }
    guard drawn else { return nil }
    let ox = area.minX + cut.minX / scale, oy = area.minY + cut.minY / scale
    let gp = CGRect(x: (g.minX - ox) * scale, y: (g.minY - oy) * scale, width: g.width * scale, height: g.height * scale)
    let side = min(g.width, g.height)
    let join = side < 16 ? 0 : Int((min(3, side * 0.1) * scale).rounded())
    guard let r = fitBox(buf, w, h, gp, join: join) else { return nil }
    return CGRect(x: ox + r.minX / scale, y: oy + r.minY / scale, width: r.width / scale, height: r.height / scale)
}

/// A window's own pixels (what a screenshot of it shows, even under other windows), and the area they cover in global
/// points; or the main display when `win` is nil.
func pixelsOf(_ win: Win?) -> (CGImage, CGRect)? {
    guard let w = win else {
        let d = CGDisplayBounds(CGMainDisplayID())
        return Shot.image(d).map { ($0, d) }
    }
    let file = NSTemporaryDirectory() + "jarvis-look-\(getpid()).png"
    defer { try? FileManager.default.removeItem(atPath: file) }
    guard run("/usr/sbin/screencapture", ["-x", "-o", "-t", "png", "-l", String(w.id), file]) == 0,
          let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: file) as CFURL, nil),
          // Decoded now: the image would otherwise be read from the file lazily, after it's deleted.
          let img = CGImageSourceCreateImageAtIndex(src, 0, [kCGImageSourceShouldCacheImmediately: true] as CFDictionary) else { return nil }
    return (img, CGRect(x: w.x, y: w.y, width: w.w, height: w.h))
}

/// Text read off a window (or the main display), with the exact box of each match: words anywhere, inside
/// paragraphs, images and canvases too, and single characters (case-sensitive). Top to bottom.
func ocrFind(_ win: Win?, _ needle: String, all: Bool) -> [[String: Any]] {
    guard let (img, area) = pixelsOf(win), !area.isEmpty else { return [] }
    // .fast: about 0.05 s for a whole Retina window, with a box per character. (.accurate took ~30 s there and only
    // gives word-sized boxes for part of a word.)
    let req = VNRecognizeTextRequest()
    req.recognitionLevel = .fast
    req.usesLanguageCorrection = false
    try? VNImageRequestHandler(cgImage: img).perform([req])
    let q = needle.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !q.isEmpty else { return [] }
    let single = q.count == 1
    var found: [(CGRect, String)] = []
    for obs in req.results ?? [] {
        guard let cand = obs.topCandidates(1).first else { continue }
        let s = cand.string
        for q in dotSpellings(q) {
        var from = s.startIndex
        while from < s.endIndex, let r = s.range(of: q, options: single ? [] : [.caseInsensitive], range: from ..< s.endIndex) {
            from = r.upperBound
            // Words match whole words only ("harbor" isn't in "harbors"); a character can sit anywhere.
            if !single {
                let before: Character = r.lowerBound > s.startIndex ? s[s.index(before: r.lowerBound)] : " "
                let after: Character = r.upperBound < s.endIndex ? s[r.upperBound] : " "
                if before.isLetter || before.isNumber || after.isLetter || after.isNumber { continue }
            }
            guard let box = (try? cand.boundingBox(for: r))?.boundingBox else { continue }
            var rect = CGRect(x: area.minX + box.minX * area.width, y: area.minY + (1 - box.maxY) * area.height,
                              width: box.width * area.width, height: box.height * area.height)
            // Vision's box for one character is loose: fit it to the glyph's own pixels.
            if single, let tight = fitRect(in: img, area: area, guess: rect) { rect = tight }
            found.append((rect, s))
        }
        }
    }
    found.sort { abs($0.0.minY - $1.0.minY) > 4 ? $0.0.minY < $1.0.minY : $0.0.minX < $1.0.minX }
    return (all ? found : Array(found.prefix(1))).map { r, s in
        ["text": s, "role": "text", "bounds": [r.minX, r.minY, r.width, r.height].map { ($0 * 10).rounded() / 10 }]
    }
}

/// The waits (by index) that come right after a click or key, so they can end once the page has reacted.
func reactWaits(_ dos: [String]) -> Set<Int> {
    let reacts: Set<String> = ["click", "click_text", "press_button", "key", "click_at", "choose"]
    return Set(dos.indices.filter { $0 >= 1 && dos[$0] == "wait" && reacts.contains(dos[$0 - 1]) })
}

func settle(_ app: AXUIElement, _ w: Win) -> [(AXUIElement, [String: Any])] {
    var prev: [String] = [], cur = walk(app, w)
    for _ in 0..<4 {
        Thread.sleep(forTimeInterval: 0.2)
        prev = cur.map { "\($0.1["role"] ?? "")|\($0.1["label"] ?? "")" }
        cur = walk(app, w)
        if cur.map({ "\($0.1["role"] ?? "")|\($0.1["label"] ?? "")" }) == prev { break }
    }
    return cur
}

func axApp(_ w: Win) -> AXUIElement {
    let app = AXUIElementCreateApplication(w.pid)
    // Chromium and Electron only build their accessibility tree when asked to.
    AXUIElementSetAttributeValue(app, "AXManualAccessibility" as CFString, kCFBooleanTrue)
    AXUIElementSetAttributeValue(app, "AXEnhancedUserInterface" as CFString, kCFBooleanTrue)
    return app
}

// ---------- input ----------

// A private source: events don't pick up modifier keys still held (or just "pressed" by a cmd+a step),
// which turned typed digits into Cmd+1… and switched browser tabs.
let src = CGEventSource(stateID: .privateState)

// Background mode (the default; JARVIS_BG=0 turns it off). Jarvis acts in an app without the user's cursor or
// keyboard focus, so they can keep working: keys and typing go straight to that app, shortcuts like Cmd+S press the
// app's own menu item, clicks are accessibility presses on what's at the spot, scrolls are sent to the app.
// A step that only works with the real cursor (date pickers, a field that didn't take the typing, a spot with nothing
// pressable) borrows it: the app comes forward, the step runs, then the cursor goes back where it was and the user's
// app comes back to the front.
let BG = ProcessInfo.processInfo.environment["JARVIS_BG"] != "0"
var bgPid: pid_t? = nil
var bgPoint = CGPoint.zero
var fgActive = false
var bgWin: Win? = nil
var bgApp: AXUIElement? = nil
var usedRealCursor = false
var inBackground: Bool { BG && !fgActive && bgPid != nil }
func send(_ e: CGEvent) { if inBackground { e.postToPid(bgPid!) } else { e.post(tap: .cghidEventTap) } }
func moveTo(_ p: CGPoint) {
    if inBackground { bgPoint = p; return }
    CGEvent(mouseEventSource: src, mouseType: .mouseMoved, mouseCursorPosition: p, mouseButton: .left)?.post(tap: .cghidEventTap)
}
func sendScroll(_ e: CGEvent) { if inBackground { e.location = bgPoint; e.postToPid(bgPid!) } else { e.post(tap: .cghidEventTap) } }
/// A click without the cursor: focuses the text field at that spot, or presses the nearest pressable thing there.
/// False when nothing there can be focused or pressed (then the real cursor is needed).
func bgClick(_ pid: pid_t, _ p: CGPoint) -> Bool {
    // Chromium answers hit tests late: the first answer can be the last one asked about, or a group the size of the whole
    // page (pressing that clicks the middle of the page). Ask again until it names something small that sits right here.
    let maxArea = (bgWin.map { $0.w * $0.h } ?? 1_000_000) * 0.25
    let small = { (e: AXUIElement) -> Bool in frame(e).map { $0.insetBy(dx: -1, dy: -1).contains(p) && $0.width * $0.height <= maxArea } ?? false }
    var hit: AXUIElement?
    for _ in 0..<4 {
        var el: AXUIElement?
        if AXUIElementCopyElementAtPosition(AXUIElementCreateApplication(pid), Float(p.x), Float(p.y), &el) == .success, let e = el, small(e) { hit = e; break }
        Thread.sleep(forTimeInterval: 0.08)
    }
    guard var cur = hit else { return false }
    for _ in 0..<6 {
        let role = str(cur, kAXRoleAttribute) ?? ""
        if ["AXTextField", "AXTextArea", "AXSearchField", "AXComboBox", "AXSecureTextField"].contains(role) {
            return AXUIElementSetAttributeValue(cur, kAXFocusedAttribute as CFString, kCFBooleanTrue) == .success
        }
        if ["AXWebArea", "AXWindow", "AXScrollArea", "AXApplication"].contains(role) { return false }
        var names: CFArray?
        if small(cur), AXUIElementCopyActionNames(cur, &names) == .success, let n = names as? [String], n.contains(kAXPressAction as String),
           AXUIElementPerformAction(cur, kAXPressAction as CFString) == .success { return true }
        guard let up = attr(cur, kAXParentAttribute) else { return false }
        cur = up as! AXUIElement
    }
    return false
}
/// Live progress for the overlay while acting: one JSON line per event on stderr, prefixed with "@" (stdout keeps
/// the single result line). The sidecar turns these into the Sidekick's cursor, window peek and heads-up.
func progress(_ d: [String: Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject: d), let line = String(data: data, encoding: .utf8) else { return }
    FileHandle.standardError.write(("@" + line + "\n").data(using: .utf8)!)
}
/// Before taking the real cursor: tell the user (the Sidekick says so), and if they're using the mouse or keyboard
/// right now give them a moment to let go. Returns what to restore afterwards.
func borrowBegin() -> (CGPoint?, NSRunningApplication?)? {
    progress(["ev": "borrow"])
    // A moment for the heads-up to show, then wait until they've stopped typing and moving the mouse for a second:
    // taking over mid-sentence sends their keystrokes into the target app. If they keep going, don't take over.
    Thread.sleep(forTimeInterval: 0.9)
    let anyInput = CGEventType(rawValue: ~0)!
    let until = Date().addingTimeInterval(8)
    while CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: anyInput) < 1.0 {
        if Date() > until { progress(["ev": "return"]); return nil }
        Thread.sleep(forTimeInterval: 0.1)
    }
    return (CGEvent(source: nil)?.location, NSWorkspace.shared.frontmostApplication)
}
/// Set when a step needed the real cursor but the user was busy, so it was skipped instead.
var userBusy = false
/// Gives the cursor and the front app back.
func borrowEnd(_ saved: (CGPoint?, NSRunningApplication?), _ w: Win) {
    if let c = saved.0 { CGWarpMouseCursorPosition(c); CGAssociateMouseAndMouseCursorPosition(1) }
    if let prev = saved.1, prev.processIdentifier != w.pid, !isJarvis(prev.processIdentifier) { prev.activate(options: []) }
    progress(["ev": "return"])
}
/// Set when a borrowed step's app didn't come forward, so nothing was pressed: why, for that step's error.
var wrongFront: String? = nil
/// After a borrowed step asked its app to come forward: nil to go ahead, else why it stops. Real keys and clicks
/// land in whichever app is in front, so with anything but the target app there nothing is pressed.
func borrowVerdict(target: String, targetPid: pid_t, frontPid: pid_t?, frontName: String?) -> String? {
    if frontPid == targetPid { return nil }
    let other = frontName.flatMap { $0.isEmpty ? nil : $0 } ?? "another app"
    return "\(other) is in front instead of \(target), so I stopped before pressing keys in the wrong app."
}
/// What to give back once this run ends, after a step took the real cursor and keyboard.
var borrowed: (CGPoint?, NSRunningApplication?)? = nil
/// Runs body with the real cursor and keyboard. They stay borrowed (the app in front) until the run ends: an app in the
/// background ignores keys sent to it, so a Return after a borrowed fill did nothing and the search never ran.
@discardableResult
func withRealCursor<T>(raise: Bool = true, _ body: () -> T) -> T? {
    guard BG, !fgActive, let w = bgWin, let app = bgApp else { return body() }
    usedRealCursor = true
    guard let saved = borrowBegin() else { userBusy = true; return nil }
    borrowed = saved; fgActive = true
    _ = bringToFront(w, app, raise: raise)
    let front = NSWorkspace.shared.frontmostApplication
    if let why = borrowVerdict(target: w.app, targetPid: w.pid, frontPid: front?.processIdentifier, frontName: front?.localizedName) {
        giveBack(); wrongFront = why; return nil
    }
    return body()
}
/// Gives the cursor and the front app back, if a step borrowed them.
func giveBack() {
    guard let saved = borrowed, let w = bgWin else { return }
    borrowed = nil; fgActive = false
    borrowEnd(saved, w)
}
/// Saves the document in that window without bringing its app forward: AppleScript's save, which document-based
/// apps (TextEdit, Pages, Numbers, Preview…) support. Only documents that already have a file (no Save dialog).
func saveInBackground(_ w: Win) -> Bool {
    guard let bundle = NSRunningApplication(processIdentifier: w.pid)?.bundleIdentifier else { return false }
    // The window's own file, from its accessibility info: matches the right document even when several share a name.
    // TextEdit saves but often never answers the save event, so don't wait for a reply: watch the file change instead.
    if let axw = axWindow(axApp(w), w), let doc = str(axw, "AXDocument"), let url = URL(string: doc), url.isFileURL {
        let path = url.path
        let esc = path.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"")
        let mtime = { (try? FileManager.default.attributesOfItem(atPath: path)[.modificationDate] as? Date) ?? nil }
        let before = mtime()
        let script = """
        with timeout of 3 seconds
        tell application id "\(bundle)"
        repeat with x in documents
        set p to ""
        try
        set p to (path of x) as text
        end try
        if p is "\(esc)" or "/private" & p is "\(esc)" or p is "/private\(esc)" then
        ignoring application responses
        save x
        end ignoring
        return
        end if
        end repeat
        end tell
        end timeout
        error "not found"
        """
        if run("/usr/bin/osascript", ["-e", script]) == 0 {
            let until = Date().addingTimeInterval(3)
            while Date() < until {
                if let a = mtime(), a != before { return true }
                Thread.sleep(forTimeInterval: 0.1)
            }
        }
    }
    let title = w.title.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"")
    let script = """
    with timeout of 8 seconds
    tell application id "\(bundle)"
    set d to missing value
    repeat with x in documents
    if name of x is "\(title)" or "\(title)" starts with (name of x) then set d to x
    end repeat
    if d is missing value then set d to document 1
    if path of d is missing value then error "no file"
    save d
    end tell
    end timeout
    """
    return run("/usr/bin/osascript", ["-e", script]) == 0
}
enum MenuShortcut { case pressed, greyedOut, notFound }
enum ShortcutRoute { case menu, realKeyboard, sendKey }
// Measured with TextEdit behind another app: Close reads greyed out there and Cmd+W sent to it does nothing, so a
// greyed-out item needs the real keyboard. Items that read enabled are still pressed in place.
let MENU_WORKS_BEHIND = true
// In front the key goes straight to the app. Behind: the menu item if it was pressed, the real keyboard (app brought
// forward, then given back) if it is greyed out or menus can't be trusted there, else the key is sent to the app.
func shortcutRoute(item: MenuShortcut, appInFront: Bool, trustMenu: Bool) -> ShortcutRoute {
    if appInFront || item == .notFound { return .sendKey }
    return item == .pressed && trustMenu ? .menu : .realKeyboard
}
/// Cmd shortcuts in the background: press the app's menu item that has that shortcut (keys sent to a background
/// app don't reach its menus, so Cmd+S typed the line but never saved). press: false only looks, so an item that
/// could be pressed still reads .pressed.
func pressMenuShortcut(_ app: AXUIElement, _ combo: String, press: Bool = true) -> MenuShortcut {
    let parts = combo.lowercased().replacingOccurrences(of: " ", with: "").split(separator: "+").map(String.init)
    guard let key = parts.last, key.count == 1, parts.contains(where: { ["cmd", "command", "meta", "super"].contains($0) }) else { return .notFound }
    let shift = parts.contains("shift"), opt = parts.contains { ["opt", "option", "alt"].contains($0) }, ctrl = parts.contains { ["ctrl", "control"].contains($0) }
    let want = (shift ? 1 : 0) | (opt ? 2 : 0) | (ctrl ? 4 : 0)
    guard let bar = attr(app, kAXMenuBarAttribute) else { return .notFound }
    var stack: [(AXUIElement, Int)] = [(bar as! AXUIElement, 0)]
    var visited = 0, greyed = false
    while let (el, d) = stack.popLast(), visited < 3000 {
        visited += 1
        let a = attrs(el, ["AXMenuItemCmdChar", "AXMenuItemCmdModifiers", kAXEnabledAttribute, kAXChildrenAttribute])
        if let ch = a[0] as? String, ch.lowercased() == key, let mods = (a[1] as? NSNumber)?.intValue, mods & 8 == 0, mods & 7 == want {
            if (a[2] as? Bool) == false { greyed = true }
            // A press that fails counts as not found, so the key is sent to the app as before.
            else { return !press || AXUIElementPerformAction(el, kAXPressAction as CFString) == .success ? .pressed : .notFound }
        }
        if d < 4, let kids = a[3] as? [AXUIElement] { for k in kids { stack.append((k, d + 1)) } }
    }
    return greyed ? .greyedOut : .notFound
}
func typeText(_ s: String) {
    for chunk in Array(s.utf16).chunked(16) {
        var u = chunk
        let d = CGEvent(keyboardEventSource: src, virtualKey: 0, keyDown: true)!, up = CGEvent(keyboardEventSource: src, virtualKey: 0, keyDown: false)!
        d.keyboardSetUnicodeString(stringLength: u.count, unicodeString: &u)
        up.keyboardSetUnicodeString(stringLength: u.count, unicodeString: &u)
        d.flags = []; up.flags = []
        send(d); send(up)
        Thread.sleep(forTimeInterval: 0.012)
    }
}
extension Array { func chunked(_ n: Int) -> [[Element]] { stride(from: 0, to: count, by: n).map { Array(self[$0 ..< Swift.min($0 + n, count)]) } } }

let KEYS: [String: CGKeyCode] = ["return": 36, "enter": 36, "tab": 48, "space": 49, "delete": 51, "backspace": 51, "escape": 53, "esc": 53,
    "left": 123, "right": 124, "down": 125, "up": 126, "home": 115, "end": 119, "pageup": 116, "pagedown": 121, "forwarddelete": 117,
    "a": 0, "s": 1, "d": 2, "f": 3, "h": 4, "g": 5, "z": 6, "x": 7, "c": 8, "v": 9, "b": 11, "q": 12, "w": 13, "e": 14, "r": 15, "y": 16, "t": 17,
    "1": 18, "2": 19, "3": 20, "4": 21, "6": 22, "5": 23, "9": 25, "7": 26, "8": 28, "0": 29, "o": 31, "u": 32, "i": 34, "p": 35, "l": 37,
    "j": 38, "k": 40, "n": 45, "m": 46, "f1": 122, "f2": 120, "f3": 99, "f4": 118, "f5": 96, "f6": 97, "f7": 98, "f8": 100, "f9": 101,
    "f10": 109, "f11": 103, "f12": 111, "=": 24, "-": 27, "/": 44, ".": 47, ",": 43, ";": 41, "'": 39, "[": 33, "]": 30, "\\": 42, "`": 50]
/// Keys people (and models) name by symbol or word: Calculator's "*" or "multiply" is shift+8. Unknown names
/// used to fail the whole step list.
let KEY_ALIASES: [String: String] = ["*": "shift+8", "multiply": "shift+8", "times": "shift+8", "+": "shift+=", "plus": "shift+=", "add": "shift+=",
    "minus": "-", "subtract": "-", "divide": "/", "slash": "/", "equals": "=", "equal": "=", "period": ".", "dot": ".", "decimal": ".", "comma": ",",
    "%": "shift+5", "percent": "shift+5", "(": "shift+9", ")": "shift+0", "!": "shift+1", "@": "shift+2", "#": "shift+3", "$": "shift+4",
    "^": "shift+6", "&": "shift+7", "_": "shift+-", "?": "shift+/", ":": "shift+;", "\"": "shift+'", "<": "shift+,", ">": "shift+.",
    "{": "shift+[", "}": "shift+]", "|": "shift+\\", "~": "shift+`", "page_up": "pageup", "page_down": "pagedown", "pgup": "pageup", "pgdn": "pagedown",
    "del": "forwarddelete", "arrowleft": "left", "arrowright": "right", "arrowup": "up", "arrowdown": "down", "spacebar": "space", "back": "backspace",
    // Mac text has no Cmd/Ctrl+End: the end and start of a document are Cmd+Down and Cmd+Up.
    "cmd+end": "cmd+down", "cmd+home": "cmd+up", "ctrl+end": "cmd+down", "ctrl+home": "cmd+up", "command+end": "cmd+down", "command+home": "cmd+up"]
/// "cmd+a", "shift+tab", "return", "*", "cmd+end".
func pressKey(_ combo: String) -> Bool {
    var flags: CGEventFlags = []
    var key: CGKeyCode?
    var c = combo.lowercased().trimmingCharacters(in: .whitespaces).replacingOccurrences(of: " ", with: "")
    if let a = KEY_ALIASES[c] { c = a }
    // "+" alone, or "cmd++": the last + is the key itself.
    var parts = c.split(separator: "+", omittingEmptySubsequences: true).map(String.init)
    if c.hasSuffix("++") || c == "+" { parts += ["shift", "="] }
    parts = parts.flatMap { KEY_ALIASES[$0].map { $0.split(separator: "+").map(String.init) } ?? [$0] }
    for part in parts {
        switch part {
        case "cmd", "command": flags.insert(.maskCommand)
        case "ctrl", "control": flags.insert(.maskControl)
        case "opt", "option", "alt": flags.insert(.maskAlternate)
        case "shift": flags.insert(.maskShift)
        default: key = KEYS[part]
        }
    }
    guard let k = key else { return false }
    let d = CGEvent(keyboardEventSource: src, virtualKey: k, keyDown: true)!, u = CGEvent(keyboardEventSource: src, virtualKey: k, keyDown: false)!
    d.flags = flags; u.flags = flags
    send(d); send(u)
    Thread.sleep(forTimeInterval: 0.05)
    return true
}
func click(_ p: CGPoint) {
    if inBackground {
        if bgClick(bgPid!, p) { return }
        withRealCursor { click(p) }
        return
    }
    for t in [CGEventType.mouseMoved, .leftMouseDown, .leftMouseUp] {
        let e = CGEvent(mouseEventSource: src, mouseType: t, mouseCursorPosition: p, mouseButton: .left)!
        e.flags = []
        e.post(tap: .cghidEventTap)
        Thread.sleep(forTimeInterval: 0.04)
    }
}

// Apps Sidekick may point at but never type or click in: typing into a terminal would run commands
// past every check, and these others hold passwords or security settings.
let HANDS_OFF: [String: String] = [
    "com.apple.Terminal": "Terminal", "com.googlecode.iterm2": "iTerm", "dev.warp.Warp-Stable": "Warp", "dev.warp.Warp": "Warp",
    "com.mitchellh.ghostty": "Ghostty", "net.kovidgoyal.kitty": "kitty", "org.alacritty": "Alacritty", "io.alacritty": "Alacritty",
    "com.github.wez.wezterm": "WezTerm", "co.zeit.hyper": "Hyper", "org.tabby": "Tabby", "com.raphaelamorim.rio": "Rio",
    "com.apple.keychainaccess": "Keychain Access", "com.apple.Passwords": "Passwords", "com.apple.ScriptEditor2": "Script Editor",
    "com.apple.Automator": "Automator", "com.apple.systempreferences": "System Settings", "com.apple.Settings": "System Settings",
    "com.1password.1password": "1Password", "com.agilebits.onepassword7": "1Password", "com.bitwarden.desktop": "Bitwarden",
    "com.apple.dt.Xcode": "Xcode", "com.apple.Console": "Console", "com.apple.ActivityMonitor": "Activity Monitor",
    "com.apple.DiskUtility": "Disk Utility", "com.apple.MigrateAssistant": "Migration Assistant", "com.apple.installer": "Installer",
]

func handsOff(_ pid: pid_t) -> String? {
    guard let id = NSRunningApplication(processIdentifier: pid)?.bundleIdentifier else { return nil }
    return HANDS_OFF[id]
}

// ---------- permission guide ----------
// A small panel that sits under System Settings while a Privacy pane is open, holding Jarvis' icon
// so it can be dragged straight into the list (macOS sometimes leaves the app out). Lives until
// stdin closes (Jarvis quit or stopped it), Settings closes, or Accessibility is granted.

enum Pal {
    static func c(_ hex: Int) -> NSColor {
        NSColor(srgbRed: CGFloat(hex >> 16 & 255) / 255, green: CGFloat(hex >> 8 & 255) / 255, blue: CGFloat(hex & 255) / 255, alpha: 1)
    }
    static let bg = c(0x051214), panel = c(0x071a1c), ink = c(0xe8fffa), ink2 = c(0xb4d8d1)
    static let line = c(0x1d4a48), lineHi = c(0x2f7c74), lineHot = c(0x4fbfa9), accent = c(0x78ffe2)
}

/// The onboarding's pixel frame: corners cut in two steps of `s` points (same polygon as .px in onboarding.css).
func pixelPath(_ r: NSRect, _ s: CGFloat = 2) -> NSBezierPath {
    let (x0, y0, x1, y1) = (r.minX, r.minY, r.maxX, r.maxY)
    let pts: [(CGFloat, CGFloat)] = [
        (x0 + 2 * s, y0), (x1 - 2 * s, y0), (x1 - 2 * s, y0 + s), (x1 - s, y0 + s), (x1 - s, y0 + 2 * s), (x1, y0 + 2 * s),
        (x1, y1 - 2 * s), (x1 - s, y1 - 2 * s), (x1 - s, y1 - s), (x1 - 2 * s, y1 - s), (x1 - 2 * s, y1), (x0 + 2 * s, y1),
        (x0 + 2 * s, y1 - s), (x0 + s, y1 - s), (x0 + s, y1 - 2 * s), (x0, y1 - 2 * s), (x0, y0 + 2 * s), (x0 + s, y0 + 2 * s),
        (x0 + s, y0 + s), (x0 + 2 * s, y0 + s),
    ]
    let p = NSBezierPath()
    p.move(to: NSPoint(x: pts[0].0, y: pts[0].1))
    for q in pts.dropFirst() { p.line(to: NSPoint(x: q.0, y: q.1)) }
    p.close()
    return p
}

func drawFrame(_ r: NSRect, frame: NSColor, fill: NSColor, width: CGFloat = 2) {
    frame.setFill(); pixelPath(r).fill()
    fill.setFill(); pixelPath(r.insetBy(dx: width, dy: width)).fill()
}

func guideEvent(_ o: [String: Any]) {
    if let d = try? JSONSerialization.data(withJSONObject: o), let t = String(data: d, encoding: .utf8) { print(t) }
}

final class GuideBack: NSView {
    override var isFlipped: Bool { true }
    override func draw(_ dirtyRect: NSRect) { drawFrame(bounds, frame: Pal.lineHi, fill: Pal.panel) }
}

/// Jarvis' icon and name. Dragging it hands System Settings the app bundle, like dragging it from Finder.
final class DragPill: NSView, NSDraggingSource {
    let url: URL
    let icon: NSImage
    static let labelStyle: [NSAttributedString.Key: Any] = [.font: NSFont.monospacedSystemFont(ofSize: 12, weight: .semibold), .foregroundColor: Pal.ink]
    /// Wide enough for the icon (40 pt, 10 in and 8 from the name) and the app's whole name, whatever it is.
    static let width: CGFloat = max(132, ceil(58 + NSAttributedString(string: appName, attributes: labelStyle).size().width + 10))
    var hot = false { didSet { needsDisplay = true } }
    var dragging = false { didSet { needsDisplay = true } }
    init(frame: NSRect, url: URL) {
        self.url = url
        icon = NSWorkspace.shared.icon(forFile: url.path)
        super.init(frame: frame)
        setAccessibilityElement(true)
        setAccessibilityRole(.button)
        setAccessibilityLabel(tr("{0} app. Drag into the list above.", appName))
        addTrackingArea(NSTrackingArea(rect: .zero, options: [.mouseEnteredAndExited, .activeAlways, .inVisibleRect], owner: self))
    }
    required init?(coder: NSCoder) { nil }
    override var isFlipped: Bool { true }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func resetCursorRects() { addCursorRect(bounds, cursor: dragging ? .closedHand : .openHand) }
    override func mouseEntered(with event: NSEvent) { hot = true }
    override func mouseExited(with event: NSEvent) { hot = false }
    override func draw(_ dirtyRect: NSRect) {
        drawFrame(bounds, frame: hot || dragging ? Pal.accent : Pal.lineHot, fill: Pal.bg)
        let side = bounds.height - 16
        icon.draw(in: NSRect(x: 10, y: 8, width: side, height: side), from: .zero, operation: .sourceOver, fraction: dragging ? 0.35 : 1, respectFlipped: true, hints: nil)
        let label = NSAttributedString(string: appName, attributes: DragPill.labelStyle)
        let sz = label.size()
        label.draw(at: NSPoint(x: 10 + side + 8, y: (bounds.height - sz.height) / 2))
    }
    override func mouseDown(with event: NSEvent) {
        let item = NSDraggingItem(pasteboardWriter: url as NSURL)
        let img = NSImage(size: NSSize(width: 64, height: 64))
        img.lockFocus(); icon.draw(in: NSRect(x: 0, y: 0, width: 64, height: 64)); img.unlockFocus()
        let p = convert(event.locationInWindow, from: nil)
        item.setDraggingFrame(NSRect(x: p.x - 32, y: p.y - 32, width: 64, height: 64), contents: img)
        dragging = true
        window?.invalidateCursorRects(for: self)
        guideEvent(["event": "drag_started"])
        beginDraggingSession(with: [item], event: event, source: self)
    }
    func draggingSession(_ session: NSDraggingSession, sourceOperationMaskFor context: NSDraggingContext) -> NSDragOperation {
        context == .outsideApplication ? [.copy, .link, .generic] : []
    }
    func draggingSession(_ session: NSDraggingSession, endedAt screenPoint: NSPoint, operation: NSDragOperation) {
        dragging = false
        window?.invalidateCursorRects(for: self)
        guideEvent(["event": "drag_ended", "dropped": !operation.isEmpty])
    }
}

final class Guide: NSObject {
    static let settingsID = "com.apple.systempreferences"
    let kind: String
    let preview: Bool
    let panel: NSPanel
    let title = NSTextField(labelWithString: ""), body = NSTextField(wrappingLabelWithString: "")
    var pill: DragPill?
    var seen = false, missing = 0, done = false
    var dragging: Bool { pill?.dragging ?? false }

    init(kind: String, app: URL?, preview: Bool) {
        self.kind = kind
        self.preview = preview
        let hasPill = app != nil
        let size = NSSize(width: hasPill ? 320 + DragPill.width : 320, height: 80)
        panel = NSPanel(contentRect: NSRect(origin: .zero, size: size), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        super.init()
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = true
        panel.level = .floating
        panel.hidesOnDeactivate = false
        panel.becomesKeyOnlyIfNeeded = true
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .transient]
        panel.alphaValue = 0
        let back = GuideBack(frame: NSRect(origin: .zero, size: size))
        panel.contentView = back
        var textX: CGFloat = 16
        if let app {
            let p = DragPill(frame: NSRect(x: 12, y: 12, width: DragPill.width, height: 56), url: app)
            back.addSubview(p)
            pill = p
            textX = 12 + DragPill.width + 14
        }
        title.font = .monospacedSystemFont(ofSize: 12, weight: .semibold)
        title.textColor = Pal.ink
        body.font = .monospacedSystemFont(ofSize: 11, weight: .regular)
        body.textColor = Pal.ink2
        body.maximumNumberOfLines = 2
        let w = size.width - textX - 14
        title.frame = NSRect(x: textX, y: 14, width: w, height: 18)
        body.frame = NSRect(x: textX, y: 34, width: w, height: 34)
        for t in [title, body] { t.lineBreakMode = .byWordWrapping; back.addSubview(t) }
        // The guide opens Settings directly (no macOS dialog), so Jarvis usually isn't in the list yet.
        title.stringValue = hasPill ? tr("Drag me into the list above.") : tr("Add me to the list above.")
        body.stringValue = kind == "screen"
            ? tr("Use Screen & System Audio Recording, not the audio-only list.")
            : hasPill ? tr("Already there? Just switch me on.") : tr("Press + under the list and pick {0}.", appName)
        panel.setAccessibilityLabel(tr("{0} permission guide", appName))
    }

    /// The biggest System Settings window, in AppKit coordinates (origin bottom-left of the main screen).
    func settingsFrame() -> NSRect? {
        let pids = Set(NSRunningApplication.runningApplications(withBundleIdentifier: Guide.settingsID).map { $0.processIdentifier })
        guard !pids.isEmpty, let main = NSScreen.screens.first else { return nil }
        let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
        let rects: [NSRect] = list.compactMap { w in
            guard (w[kCGWindowLayer as String] as? Int) == 0, let pid = w[kCGWindowOwnerPID as String] as? Int32, pids.contains(pid),
                  let b = w[kCGWindowBounds as String] as? [String: Double], (b["Width"] ?? 0) > 300, (b["Height"] ?? 0) > 200 else { return nil }
            let (x, y, ww, hh) = (b["X"] ?? 0, b["Y"] ?? 0, b["Width"] ?? 0, b["Height"] ?? 0)
            return NSRect(x: x, y: main.frame.maxY - y - hh, width: ww, height: hh)
        }
        return rects.max { $0.width * $0.height < $1.width * $1.height }
    }

    /// Under the window, centred on its content side (right of the sidebar); inside its bottom edge if there's no room below.
    func place(_ win: NSRect) {
        let size = panel.frame.size
        let screen = NSScreen.screens.first { $0.frame.intersects(win) }?.visibleFrame ?? win
        let sidebar: CGFloat = win.width > 640 ? 220 : 0
        var x = win.minX + sidebar + (win.width - sidebar - size.width) / 2
        var y = win.minY - size.height - 10
        if y < screen.minY { y = win.minY + 14 }
        x = min(max(x, screen.minX + 8), screen.maxX - size.width - 8)
        y = min(max(y, screen.minY + 8), screen.maxY - size.height - 8)
        let to = NSRect(origin: NSPoint(x: x.rounded(), y: y.rounded()), size: size)
        if to != panel.frame { panel.setFrame(to, display: true) }
    }

    func show(_ on: Bool) {
        let target: CGFloat = on ? 1 : 0
        if panel.alphaValue == target { return }
        if on { panel.orderFrontRegardless() }
        NSAnimationContext.runAnimationGroup { ctx in
            ctx.duration = 0.18
            panel.animator().alphaValue = target
        }
    }

    func tick() {
        if done { return }
        if kind == "accessibility" && !preview && AXIsProcessTrusted() {
            done = true
            title.stringValue = tr("All set!")
            body.stringValue = tr("You can close System Settings.")
            pill?.isHidden = true
            guideEvent(["event": "granted"])
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.6) { self.show(false) }
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) { exit(0) }
            return
        }
        guard let win = settingsFrame() else {
            missing += 1
            // Settings closed after it was up (or never opened within a minute): nothing left to guide.
            if !dragging && ((seen && missing > 8) || missing > 240) { guideEvent(["event": "closed"]); exit(0) }
            if !dragging { show(false) }
            return
        }
        missing = 0
        if !seen { seen = true; guideEvent(["event": "attached"]) }
        place(win)
        let front = NSWorkspace.shared.frontmostApplication?.bundleIdentifier
        show(dragging || front == Guide.settingsID || front == nil)
    }
}

func runGuide(_ rest: [String]) -> Never {
    // --preview: stay up even when already allowed, to look at the panel.
    let preview = rest.contains("--preview")
    let pos = rest.filter { $0 != "--preview" }
    let kind = pos.first ?? "accessibility"
    let app = pos.count > 1 && pos[1].hasSuffix(".app") ? URL(fileURLWithPath: pos[1]) : nil
    let nsApp = NSApplication.shared
    nsApp.setActivationPolicy(.accessory)
    let guide = Guide(kind: kind, app: app, preview: preview)
    // Jarvis holds our stdin open; when it closes (stopped, or Jarvis quit), go.
    Thread { while FileHandle.standardInput.availableData.count > 0 {}; exit(0) }.start()
    Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { _ in guide.tick() }
    guide.tick()
    nsApp.run()
    exit(0)
}

// ---------- secrets ----------
// The user's own API keys (Fish Audio) live in their login keychain: encrypted at rest, locked with their Mac
// login, and readable without a prompt only by this signed helper. A secret comes in on stdin and goes out on
// stdout, never in arguments (other processes can read those).
let secretService = appID
// The services the app's keys were kept under before it was renamed: `secret-get <name> --service <one of these>`
// reads (only reads) one there, so the sidecar can save it again under secretService (secrets.mjs, migrate.mjs).
let oldSecretServices = ["br.daludi.jarvis"]
func secretName(_ i: Int) -> String {
    guard args.count > i, args[i].range(of: "^[a-z0-9-]{1,40}$", options: .regularExpression) != nil else { fail("bad secret name") }
    return args[i]
}
func secretQuery(_ name: String) -> [String: Any] {
    [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: secretService, kSecAttrAccount as String: name]
}

// ---------- commands ----------

let args = Array(CommandLine.arguments.dropFirst())
guard let cmd = args.first else { fail("no command") }

switch cmd {
// --self-test checks which of an app's windows is used and when typing may go ahead, with made-up cases; exits 1 on a failure.
case "--self-test":
    var bad = 0
    func check(_ name: String, _ ok: Bool) { print("\(ok ? "ok" : "FAIL") \(name)"); if !ok { bad += 1 } }
    let win = { (id: Int, title: String, w: Double, h: Double) in Win(id: id, pid: 1, app: "App", title: title, x: 0, y: 0, w: w, h: h) }
    check("a small untitled button over the main window is passed over", mainWindow([win(1, "", 183, 88), win(2, "CapCut", 1800, 1066)])?.id == 2)
    check("even when the main window is untitled", mainWindow([win(1, "", 183, 88), win(2, "", 1800, 1066)])?.id == 2)
    check("a titled small window in front is kept", mainWindow([win(1, "Export", 300, 200), win(2, "Doc", 1800, 1066)])?.id == 1)
    check("a sizeable untitled window in front is kept", mainWindow([win(1, "", 900, 600), win(2, "Doc", 1800, 1066)])?.id == 1)
    check("an app with only a small window still has it", mainWindow([win(1, "", 183, 88)])?.id == 1)
    // Regression (pt-BR Mac, 2026-12): "press Enter" with no app named acted in Cua Driver (a background automation
    // helper) instead of the app the user was in; "in TextEdit press Enter" found no window ("Editor de Texto").
    check("a field that gives no text, and not because it has none, is unread", unreadField(text: false, error: .attributeUnsupported, count: nil) && unreadField(text: false, error: .cannotComplete, count: nil) && unreadField(text: true, error: .success, count: 12))
    check("an empty field isn't", !unreadField(text: true, error: .success, count: 0) && !unreadField(text: true, error: .success, count: 1) && !unreadField(text: false, error: .noValue, count: nil))
    let uw = { (id: Int, pid: pid_t) in Win(id: id, pid: pid, app: "A\(pid)", title: "T", x: 0, y: 0, w: 900, h: 700) }
    let regularPids: Set<pid_t> = [2, 3]
    check("a background helper's window is never the user's app", userWindow([uw(1, 9), uw(2, 2), uw(3, 3)], frontPid: nil, regular: { regularPids.contains($0) })?.id == 2)
    check("a background helper in front is passed over too", userWindow([uw(1, 9), uw(2, 3), uw(3, 2)], frontPid: 9, regular: { regularPids.contains($0) })?.id == 2)
    check("the regular app in front wins over a higher window", userWindow([uw(1, 2), uw(2, 3)], frontPid: 3, regular: { regularPids.contains($0) })?.id == 2)
    check("only background helpers on screen: no guess", userWindow([uw(1, 9)], frontPid: 9, regular: { regularPids.contains($0) }) == nil)
    let textEdit = (shown: ["Editor de Texto", "Editor de Texto"], ids: ["TextEdit", "TextEdit", "TextEdit"])
    check("an app's English name finds it on a Portuguese Mac", nameScore(shown: textEdit.shown, ids: textEdit.ids, "TextEdit") == 3)
    check("its translated name finds it", nameScore(shown: textEdit.shown, ids: textEdit.ids, "editor de texto") == 3)
    check("app names match without accents or case", nameScore(shown: ["Música"], ids: ["Music"], "MUSICA") == 3)
    check("a whole name beats one that starts with it", nameScore(shown: ["Notes"], ids: [], "notes") > nameScore(shown: ["Notesnook"], ids: [], "notes"))
    check("a bundle id part only matches whole", nameScore(shown: ["Bitwarden"], ids: ["desktop"], "GitHub Desktop") == 0)
    let main = Win(id: 2, pid: 1, app: "CapCut", title: "CapCut", x: 0, y: 39, w: 1800, h: 1066), badge = Win(id: 1, pid: 1, app: "CapCut", title: "", x: 1625, y: 1029, w: 183, h: 88)
    check("a capture that also shows a child window maps over both", shotArea(main, [badge, main], [1568, 935]) == CGRect(x: 0, y: 39, width: 1808, height: 1078))
    check("a capture of the window alone maps over the window", shotArea(main, [badge, main], [1568, 929]) == nil)
    // Regression: CapCut's Scale box is invisible to accessibility, so typing after clicking it was refused every time.
    check("typing after a click in an app that hides its fields", mayType(editable: false, focusRole: "AXWindow", clickedSpot: true))
    check("no typing in such an app without a click first", !mayType(editable: false, focusRole: "AXWindow", clickedSpot: false))
    check("no typing on a web page outside a field, even after a click", !mayType(editable: false, focusRole: "AXWebArea", clickedSpot: true))
    check("typing in a real text field", mayType(editable: true, focusRole: "AXTextField", clickedSpot: false))
    // Regression (v0.2.9, Classic and Live, 2026-11-27): Google Docs types through a focused hidden "Document content"
    // text area that only ever holds zero-width spaces, so "the field still shows \u{200B}\u{200B}" stopped every fill.
    check("typing into a web document's hidden input counts", typingTook(before: "\u{200B}\u{200B}", now: "\u{200B}\u{200B}", text: "Eric Tech"))
    // Regression (v0.2.10, Classic, 2026-11-27): YouTube Studio's empty reply box gave no value to read back, so the
    // check was skipped, "typed text" was reported, Reply was clicked on an empty box and Jarvis said it had replied.
    // str() reads an empty value as nil (see str), so an empty field, before or after typing, is nil here, never "".
    check("a field with no value to read back is unconfirmed, not typed", typeVerdict(before: nil, now: nil, text: "Thank you for watching") == .unconfirmed)
    check("a field that only shows its value after typing is checked from empty", typeVerdict(before: nil, now: "Thank you for watching", text: "Thank you for watching") == .took)
    check("a field that still shows its old text after typing stops", typeVerdict(before: "old search", now: "old search", text: "new") == .dropped)
    check("a label's … matches three typed dots", fold("Add a reply\u{2026}") == fold("Add a reply..."))
    // Same session: click_text "Add a reply..." has to find the words when the page writes "Add a reply…".
    check("click_text \"Add a reply...\" finds \"Add a reply…\"", textFold("Add a reply\u{2026}").contains(textFold("Add a reply...")) && matchScore(textFold("Add a reply\u{2026}"), textFold("Add a reply...")) == 0)
    check("reading the screen tries both spellings of …", dotSpellings("Add a reply...").contains("Add a reply\u{2026}") && dotSpellings("Add a reply\u{2026}").contains("Add a reply...") && dotSpellings("Upload") == ["Upload"])
    check("a field that kept its old text still stops", !typingTook(before: "old search", now: "old search", text: "new"))
    check("a field that shows the typing counts", typingTook(before: "", now: "Eric Tech", text: "Eric Tech"))
    // Review of #33: the pause before keys after a click_at was only for the OCR fallback's click; the model's own
    // click_at on a Google Doc then "key down" lost the key the same way.
    check("keys right after a click_at wait for the page", pauseAfterClick(next: "key") && pauseAfterClick(next: "type"))
    check("other steps after a click_at don't", !pauseAfterClick(next: "click_text") && !pauseAfterClick(next: nil) && !pauseAfterClick(next: "wait"))
    check("a quote inside an error's quoted value is made single", qt("5' 11\" tall") == "5' 11' tall" && qt(nil) == "")
    // Regression: click_text "Speed" (a tab CapCut hides from accessibility) clicked a clip named "MTLSVideoP:speed.mp4".
    check("a word inside a file name isn't a word match", matchScore("mtlsvideop:speed.mp4", "speed") == 2)
    check("so click_text won't click it", !clickMatch(["match": ["exact", "word", "partial"][matchScore("mtlsvideop:speed.mp4", "speed")]]))
    check("inside a longer word isn't clickable", !clickMatch(["match": ["exact", "word", "partial"][matchScore("following", "follow")]]))
    check("the whole label matches", matchScore("speed", "speed") == 0)
    check("a whole word in a label matches", matchScore("save changes", "save") == 1 && matchScore("speed:", "speed") == 1 && matchScore("next \u{2192}", "next") == 1)
    check("an amount with symbols matches", matchScore("total $1,250", "$1,250") == 1)
    // Regression (YouTube Studio's visibility dialog): click_text "Public" never ticked the radio named "Public Everyone
    // can watch your video", and a "Public" cell in the table behind the dialog could win on size.
    check("a radio whose label starts with the word counts", boxLabelMatch("Public Everyone can watch your video", "public"))
    check("the whole label still counts", boxLabelMatch("Remember me", "remember me"))
    check("a label that only starts with the letters doesn't", !boxLabelMatch("Publicity settings", "public"))
    check("nor one with the word later on", !boxLabelMatch("Make it public", "public"))
    let behind = TextRank(score: 0, dialog: false, web: true, area: 400), inDlg = TextRank(score: 1, dialog: true, web: true, area: 9000)
    let dlgBox = CGRect(x: 300, y: 200, width: 600, height: 400)
    check("a hit in the dialog in front beats a closer match behind it", rankTextHits([(rank: behind, frame: CGRect(x: 400, y: 300, width: 40, height: 10), el: "cell"), (rank: inDlg, frame: CGRect(x: 320, y: 220, width: 90, height: 100), el: "radio")], dialogs: [dlgBox]) == ["radio"])
    // A role=dialog that isn't modal (a cookie banner, Gmail's compose pane) only hides what's under it.
    check("an exact match beside a non-modal dialog beats a looser one inside it", rankTextHits([(rank: inDlg, frame: CGRect(x: 320, y: 220, width: 90, height: 20), el: "banner"), (rank: behind, frame: CGRect(x: 10, y: 10, width: 40, height: 10), el: "link")], dialogs: [dlgBox]) == ["link", "banner"])
    check("on equal words, the dialog's hit comes first", rankTextHits([(rank: TextRank(score: 0, dialog: false, web: true, area: 400), frame: CGRect(x: 10, y: 10, width: 40, height: 10), el: "page"), (rank: TextRank(score: 0, dialog: true, web: true, area: 9000), frame: CGRect(x: 320, y: 220, width: 90, height: 100), el: "dialog")], dialogs: [dlgBox]) == ["dialog", "page"])
    let partials = (0..<9).map { (rank: TextRank(score: 2, dialog: true, web: true, area: 100), frame: CGRect(x: 320, y: 220 + $0 * 20, width: 90, height: 10), el: "partial\($0)") }
    check("partial matches in a dialog never crowd out a whole one on the page", rankTextHits(partials + [(rank: behind, frame: CGRect(x: 10, y: 10, width: 40, height: 10), el: "help")], dialogs: [dlgBox]).prefix(8).first == "help")
    // A checkbox or radio whose label only starts with the words: over a found text only when that text is outside the
    // page or dialog the box is in (click_text "Sign up" presses "Sign up free", not "Sign up for our newsletter").
    check("a loose box is taken when nothing was found", takeLooseBox(hit: nil, box: (web: true, dialog: false)))
    check("but not over a button in the same page", !takeLooseBox(hit: (web: true, dialog: false), box: (web: true, dialog: false)))
    check("nor over a text in the same dialog", !takeLooseBox(hit: (web: true, dialog: true), box: (web: true, dialog: true)))
    check("it beats a text behind the dialog it's in", takeLooseBox(hit: (web: true, dialog: false), box: (web: true, dialog: true)))
    check("and the browser's own tabs", takeLooseBox(hit: (web: false, dialog: false), box: (web: true, dialog: false)))
    check("without a dialog, the smaller hit still wins", textHitFirst(TextRank(score: 0, dialog: false, web: true, area: 400), TextRank(score: 0, dialog: false, web: true, area: 9000)))
    check("and a closer match still beats a looser one", textHitFirst(TextRank(score: 0, dialog: true, web: true, area: 9000), TextRank(score: 1, dialog: true, web: true, area: 400)))
    // The whole name decides, not the 80 characters shown; the keys that answer a dialog go by the same list. The rest
    // of these cases, shared with the sidecar and the Windows helper: sidecar/test/dialog-keys.txt and dialog-cases.json.
    let x80 = String(repeating: "x", count: 80), late = nameInfo("label", x80 + " e excluir a conta")
    check("a risky word past the cut asks", !risky(x80) && riskyControl(late) && !riskyControl(late, field: true) && shownName(late) == x80 + "…")
    check("a long harmless name doesn't", !riskyControl(nameInfo("label", x80 + " e mais nada")) && !riskyControl(nameInfo("label", "Salvar")))
    check("a name too long to read whole asks", riskyControl(nameInfo("label", String(repeating: "a", count: NAME_MAX + 1))) && risky(String(repeating: "mover para ", count: 9000)))
    check("characters nobody sees don't hide a risky name", risky("Pa\u{200B}gar") && risky("Fazer\u{200B}Pix") && !risky("👩\u{200D}💻 Sal\u{AD}var"))
    check("paying off, in installments and confirming the amount ask, and so does sending a form", ["Quitar", "Quitar tudo", "Quitar meu saldo", "Quitar R$ 100", "Parcelar", "Parcelar em 3x", "Quitar com desconto", "Quitar à vista", "Parcelar no cartão", "Parcelar sem juros", "Confirmar valor", "Confirmar o valor", "Confirm amount", "Submit form", "Enviar formulário"].allSatisfy(risky))
    check("what only shares a word with them doesn't", !["Quitação", "Como quitar", "Quitar filtro", "Quitar 3 filtros", "Quitar de favoritos", "Quitar todo", "Ver parcelas", "Simular parcelamento", "Valor", "Confirmar valor do filtro", "Baixar formulário", "Formulário enviado"].contains(where: risky))
    check("Empty asks, an empty folder doesn't", risky("Empty") && risky("Empty…") && !risky("Empty folder"))
    let sheet: [String: Any] = ["button": ["label": "Save"], "focus": ["label": "Save as", "field": true], "buttons": [["label": "Don't Save"], ["label": "Save"]]]
    let asks = { (key: String, d: [String: Any]?) -> String in switch dialogVerdict(key, d) { case .go: return "go"; case .unknown: return "unknown"; case .ask(let b): return b["label"] as? String ?? "" } }
    check("Return presses the marked button", asks("return", ["button": ["label": "Delete"]]) == "Delete" && asks("return", sheet) == "go" && asks("return", nil) == "go")
    check("with no marked button to name, it asks", asks("return", ["buttons": [["label": "Delete"]]]) == "unknown" && asks("space", ["button": ["label": "OK"]]) == "unknown")
    check("Cmd+D is Don't Save", asks("cmd+d", sheet) == "Don't Save" && asks("cmd+d", nil) == "go")
    check("a sheet or dialog subrole is a dialog in front", isModal("AXSheet", "") && isModal("AXGroup", "AXApplicationDialog") && isModal("AXWindow", "AXDialog") && !isModal("AXGroup", "AXDocument"))
    // Waits after a click or key end early once the page reacts, wherever they are; others always run in full.
    check("wait after a click, before a screenshot, can end early", reactWaits(["click_at", "wait", "take_screenshot"]) == [1])
    check("wait at the end after a key can end early", reactWaits(["fill", "key", "wait"]) == [2])
    check("a wait first or after typing runs in full", reactWaits(["wait", "type", "wait", "read_window"]).isEmpty)
    check("each wait after a click counts", reactWaits(["click_at", "wait", "click_at", "wait", "take_screenshot"]) == [1, 3])
    // A guess fitted to the pixels: a dark page with a light square at 30,10 (20×20) and a smaller one at 70,40 (6×6).
    func canvas(_ w: Int, _ h: Int, _ rects: [CGRect]) -> [UInt8] {
        var b = [UInt8](repeating: 0, count: w * h * 4)
        for i in 0 ..< w * h { b[i * 4] = 22; b[i * 4 + 1] = 24; b[i * 4 + 2] = 29; b[i * 4 + 3] = 255 }
        for r in rects { for y in Int(r.minY) ..< Int(r.maxY) { for x in Int(r.minX) ..< Int(r.maxX) { let i = (y * w + x) * 4; b[i] = 230; b[i + 1] = 230; b[i + 2] = 230 } } }
        return b
    }
    let img = canvas(100, 60, [CGRect(x: 30, y: 10, width: 20, height: 20), CGRect(x: 70, y: 40, width: 6, height: 6)])
    check("a guess a few pixels off fits the square", fitBox(img, 100, 60, CGRect(x: 25, y: 5, width: 20, height: 20), join: 0) == CGRect(x: 30, y: 10, width: 20, height: 20))
    check("a loose guess round a small dot fits the dot", fitBox(img, 100, 60, CGRect(x: 63, y: 33, width: 20, height: 20), join: 0) == CGRect(x: 70, y: 40, width: 6, height: 6))
    check("a guess on empty space fits nothing", fitBox(canvas(100, 60, [CGRect(x: 2, y: 2, width: 4, height: 4)]), 100, 60, CGRect(x: 60, y: 30, width: 20, height: 20), join: 0) == nil)
    // Two strokes 2 px apart: joined into one icon when the guess is icon-sized, kept apart for a letter-sized guess.
    let strokes = canvas(80, 40, [CGRect(x: 20, y: 10, width: 6, height: 20), CGRect(x: 28, y: 10, width: 6, height: 20)])
    check("an icon's strokes join", fitBox(strokes, 80, 40, CGRect(x: 18, y: 8, width: 18, height: 24), join: 3) == CGRect(x: 20, y: 10, width: 14, height: 20))
    check("a letter-sized guess keeps neighbours apart", fitBox(strokes, 80, 40, CGRect(x: 19, y: 9, width: 8, height: 22), join: 0) == CGRect(x: 20, y: 10, width: 6, height: 20))
    // Regression: Cmd+W to TextEdit behind another app was logged as pressed but did nothing (Close is greyed out there).
    check("an enabled menu item is pressed in place", shortcutRoute(item: .pressed, appInFront: false, trustMenu: true) == .menu)
    check("a greyed-out item behind another app gets the real key", shortcutRoute(item: .greyedOut, appInFront: false, trustMenu: true) == .realKeyboard)
    check("a shortcut with no menu item is sent to the app", shortcutRoute(item: .notFound, appInFront: false, trustMenu: true) == .sendKey)
    check("with the app in front the key is just pressed", shortcutRoute(item: .greyedOut, appInFront: true, trustMenu: true) == .sendKey)
    check("menus not trusted behind: the real key, not the menu", shortcutRoute(item: .pressed, appInFront: false, trustMenu: false) == .realKeyboard)
    // Regression: a borrowed Cmd+W was pressed whether or not its app had come forward, so it could land in another app.
    check("a borrowed key goes ahead with its app in front", borrowVerdict(target: "TextEdit", targetPid: 7, frontPid: 7, frontName: "TextEdit") == nil)
    check("another app in front stops it, by name", borrowVerdict(target: "TextEdit", targetPid: 7, frontPid: 9, frontName: "Ghostty") == "Ghostty is in front instead of TextEdit, so I stopped before pressing keys in the wrong app.")
    check("no app known in front stops it too", borrowVerdict(target: "TextEdit", targetPid: 7, frontPid: nil, frontName: nil) == "another app is in front instead of TextEdit, so I stopped before pressing keys in the wrong app.")
    // Regression: click_text "Delete" searched the window the plan started on, not the document it had opened since.
    let pw = { (id: Int, pid: pid_t) in Win(id: id, pid: pid, app: "App", title: "w\(id)", x: 0, y: 0, w: 600, h: 400) }
    check("a window in front of the plan's window is searched", newerWindows([pw(5, 1), pw(2, 1)], pinned: pw(2, 1)).map { $0.id } == [5])
    check("windows behind the plan's window are not", newerWindows([pw(2, 1), pw(1, 1)], pinned: pw(2, 1)).isEmpty)
    check("another app's window in front is not", newerWindows([pw(9, 7), pw(5, 1), pw(2, 1)], pinned: pw(2, 1)).map { $0.id } == [5])
    check("the plan's window gone: that app's windows", newerWindows([pw(9, 7), pw(5, 1), pw(4, 1)], pinned: pw(2, 1)).map { $0.id } == [5, 4])
    check("at most 3, front first", newerWindows([pw(8, 1), pw(7, 1), pw(6, 1), pw(5, 1), pw(2, 1)], pinned: pw(2, 1)).map { $0.id } == [8, 7, 6])
    // Regression: the plan's window had closed, and click_text "Delete" still looked inside its old rectangle, so it
    // picked the dialog's sentence containing "delete" over the Delete button beside it.
    let moved = Win(id: 2, pid: 1, app: "App", title: "w2", x: 40, y: 60, w: 600, h: 400)
    check("the plan's window still open: as it is now", currentWindow([pw(5, 1), moved], pinned: pw(2, 1)).map { [$0.id, Int($0.x), Int($0.y)] } == [2, 40, 60])
    check("the plan's window gone: that app's front window", currentWindow([pw(9, 7), pw(5, 1), pw(4, 1)], pinned: pw(2, 1))?.id == 5)
    check("the plan's window gone and none left: nothing", currentWindow([], pinned: pw(2, 1)) == nil)
    check("another app's windows are never taken", currentWindow([pw(9, 7), pw(8, 7)], pinned: pw(2, 1)) == nil)
    for (name, ok) in wholeCases() + aroundCases() + lineCases() + focusCases() { check(name, ok) }
    exit(bad == 0 ? 0 : 1)

case "trusted":
    let opts = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: args.contains("--prompt")] as CFDictionary
    out(["ok": true, "trusted": AXIsProcessTrustedWithOptions(opts)])

case "windows":
    let front = NSWorkspace.shared.frontmostApplication?.processIdentifier
    out(["ok": true, "windows": windows().prefix(30).map { var i = winInfo($0); if $0.pid == front { i["frontApp"] = true }; return i }])

// Where the user is right now, for each message's live state: the app in front (never Jarvis), its focused
// window's title, and for a browser the page's address. Accessibility for the title and address; the window list
// (title only with Screen Recording) as a fallback. Fast, read-only, never focuses anything.
case "front":
    var o: [String: Any] = ["ok": true]
    let wins = windows()
    let user = userWindow(wins, frontPid: NSWorkspace.shared.frontmostApplication?.processIdentifier, regular: isRegular)
    guard let pid = user?.pid, let app = NSRunningApplication(processIdentifier: pid) else { out(o) }
    o["app"] = app.localizedName ?? "?"
    if let b = app.bundleIdentifier { o["bundle"] = b }
    let ax = AXUIElementCreateApplication(pid)
    AXUIElementSetMessagingTimeout(ax, 0.25)
    var title = wins.first { $0.pid == pid }?.title ?? ""
    if let w = attr(ax, kAXFocusedWindowAttribute) {
        let win = w as! AXUIElement
        if let t = str(win, kAXTitleAttribute) { title = t }
        // Browsers put the address on the window (Safari) or on the web area inside it (Chromium browsers).
        if BROWSERS.contains(app.localizedName ?? "") {
            var url = str(win, "AXURL") ?? (attr(win, "AXURL") as? URL)?.absoluteString
            if url == nil {
                var queue: [AXUIElement] = [win], seen = 0
                while url == nil, !queue.isEmpty, seen < 400 {
                    let el = queue.removeFirst(); seen += 1
                    if str(el, kAXRoleAttribute) == "AXWebArea" { url = (attr(el, "AXURL") as? URL)?.absoluteString ?? str(el, "AXURL"); if url != nil { break } }
                    if let kids = attr(el, kAXChildrenAttribute) as? [AXUIElement] { queue.append(contentsOf: kids.prefix(40)) }
                }
            }
            if let u = url { o["url"] = u }
        }
    }
    if !title.isEmpty { o["title"] = title }
    out(o)

// The window with the focus and its screen, for looking only: nothing is pressed by this answer, nothing is focused.
// record and read: whether macOS lets it take pictures and read windows, without asking.
case "focus":
    let active = NSWorkspace.shared.frontmostApplication?.processIdentifier, all = panes(), screens = monitors()
    let ours = active.map { isJarvis($0) || Shot.isOurs($0) } ?? false
    var focused: (rect: CGRect, title: String)?
    if let pid = active, !ours {
        let ax = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(ax, 0.25)
        if let w = attr(ax, kAXFocusedWindowAttribute), CFGetTypeID(w) == AXUIElementGetTypeID() {
            let win = w as! AXUIElement
            AXUIElementSetMessagingTimeout(win, 0.25)
            if let r = frame(win) { focused = (r, str(win, kAXTitleAttribute) ?? "") }
        }
    }
    let p = focusPick(all, frontPid: active, frontOurs: ours, focused: focused, monitors: screens)
    let list = screens.enumerated().map { (i, m) -> [String: Any] in ["index": i + 1, "count": screens.count, "id": m.id, "main": m.main, "bounds": rectInts(m.rect)] }
    out(["ok": true, "window": p.window.map { winInfo($0.win) as Any } ?? NSNull(), "layer": p.window?.layer ?? 0, "display": p.monitor < list.count ? list[p.monitor] as Any : NSNull(), "displays": list,
         "own": p.own, "reason": p.reason, "sure": p.sure, "skipped": p.skipped.map { ["app": $0.app, "layer": $0.layer, "why": $0.why] as [String: Any] },
         "record": CGPreflightScreenCaptureAccess(), "read": AXIsProcessTrusted()])

case "locate":
    guard args.count >= 2 else { fail("usage: locate <target>") }
    if args[1] == "screen" { out(["ok": true, "what": "screen"]) }
    guard let w = resolve(args[1]) else { fail("No matching window is open\(args[1].hasPrefix("app:") ? " for \(args[1].dropFirst(4))" : "").") }
    out(["ok": true, "window": winInfo(w)])

case "dialog":
    // The dialog open in the target's window, so the sidecar can ask before a Return, Space or Cmd+D that answers it.
    guard args.count >= 2 else { fail("usage: dialog <target>") }
    guard let w = resolve(args[1]) else { fail("No matching window is open.") }
    out(["ok": true, "dialog": dialogNow(axApp(w), w) ?? NSNull()])

case "capture":
    // capture <out> <target> [max]: with max, the image is shrunk here to at most max px on its long side
    // (in-process, no extra sips runs) and its final pixel size is returned as "pixels".
    // capture <out> <target> [max] [thumb thumbMax]: thumb is a second, smaller copy for the Sidekick to show.
    guard args.count >= 3 else { fail("usage: capture <out> <target> [max] [thumb thumbMax]") }
    let file = args[1], target = args[2], maxPx = args.count >= 4 ? Int(args[3]) : nil
    let thumb = args.count >= 5 ? args[4] : nil, thumbMax = args.count >= 6 ? Int(args[5]) ?? 900 : 900
    func makeThumb() {
        guard let thumb, let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: file) as CFURL, nil) else { return }
        let opts: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceThumbnailMaxPixelSize: thumbMax, kCGImageSourceCreateThumbnailWithTransform: true]
        guard let img = CGImageSourceCreateThumbnailAtIndex(src, 0, opts as CFDictionary),
              let dst = CGImageDestinationCreateWithURL(URL(fileURLWithPath: thumb) as CFURL, UTType.jpeg.identifier as CFString, 1, nil) else { return }
        CGImageDestinationAddImage(dst, img, [kCGImageDestinationLossyCompressionQuality: 0.72] as CFDictionary)
        _ = CGImageDestinationFinalize(dst)
    }
    func shrink() -> [Int]? {
        guard let maxPx, let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: file) as CFURL, nil),
              let props = CGImageSourceCopyPropertiesAtIndex(src, 0, nil) as? [CFString: Any],
              let pw = props[kCGImagePropertyPixelWidth] as? Int, let ph = props[kCGImagePropertyPixelHeight] as? Int else { return nil }
        if max(pw, ph) <= maxPx { return [pw, ph] }
        let opts: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceThumbnailMaxPixelSize: maxPx, kCGImageSourceCreateThumbnailWithTransform: true]
        guard let img = CGImageSourceCreateThumbnailAtIndex(src, 0, opts as CFDictionary),
              let dst = CGImageDestinationCreateWithURL(URL(fileURLWithPath: file) as CFURL, UTType.jpeg.identifier as CFString, 1, nil) else { return nil }
        CGImageDestinationAddImage(dst, img, [kCGImageDestinationLossyCompressionQuality: 0.85] as CFDictionary)
        return CGImageDestinationFinalize(dst) ? [img.width, img.height] : nil
    }
    if target == "screen" {
        // The main display without Jarvis on it (shared/shot.swift); older macOS: screencapture, Jarvis and all.
        let px = Shot.capture(nil, to: file, png: false, maxPx: maxPx)
        if px == nil { guard run("/usr/sbin/screencapture", ["-x", "-t", "jpg", file]) == 0 else { fail("Screen capture failed. \(appName) may need Screen Recording permission.") } }
        // Its bounds (points) let the caller map pixels back.
        let d = CGDisplayBounds(CGMainDisplayID())
        var o: [String: Any] = ["ok": true, "file": file, "what": "screen", "bounds": [Int(d.minX), Int(d.minY), Int(d.width), Int(d.height)]]
        if let px = px ?? shrink() { o["pixels"] = px }
        makeThumb()
        out(o)
    }
    if target.hasPrefix("display:") {
        // One screen, whole (`focus` gives its id), as the main one above.
        guard let m = monitors().first(where: { String($0.id) == target.dropFirst(8) }) else { fail("That screen isn't connected any more.") }
        let b = rectInts(m.rect), px = Shot.capture(m.rect, to: file, png: false, maxPx: maxPx)
        if px == nil { guard run("/usr/sbin/screencapture", ["-x", "-t", "jpg", "-R\(b[0]),\(b[1]),\(b[2]),\(b[3])", file]) == 0 else { fail("Screen capture failed. \(appName) may need Screen Recording permission.") } }
        var o: [String: Any] = ["ok": true, "file": file, "what": "display", "bounds": b]
        if let px = px ?? shrink() { o["pixels"] = px }
        makeThumb()
        out(o)
    }
    // The focused window can be on another layer (a menu bar app's): only its picture is taken, so it's found here.
    let floating = target.hasPrefix("window:") ? panes().first { !$0.ours && $0.layer != 0 && String($0.win.id) == target.dropFirst(7) }?.win : nil
    guard let w = floating ?? resolve(target) else { fail("No matching window is open\(target.hasPrefix("app:") ? " for \(target.dropFirst(4))" : "").") }
    guard run("/usr/sbin/screencapture", ["-x", "-o", "-t", "jpg", "-l", String(w.id), file]) == 0 else { fail("Window capture failed. \(appName) may need Screen Recording permission.") }
    var o: [String: Any] = ["ok": true, "file": file, "window": winInfo(w)]
    if let px = shrink() {
        o["pixels"] = px
        if let r = shotArea(w, windows(), px) { o["area"] = [Int(r.minX), Int(r.minY), Int(r.width), Int(r.height)] }
    }
    makeThumb()
    out(o)

case "select":
    guard args.count >= 2 else { fail("usage: select <out>") }
    // macOS's own crosshair: drag an area, or press Space to pick a window. Esc cancels (no file).
    _ = run("/usr/sbin/screencapture", ["-i", "-s", "-x", "-t", "png", args[1]])
    let ok = FileManager.default.fileExists(atPath: args[1])
    out(ok ? ["ok": true, "file": args[1]] : ["ok": false, "cancelled": true])

case "ui":
    guard AXIsProcessTrusted() else { fail("Balu needs Accessibility permission to read other apps.") }
    guard args.count >= 2, let w = resolve(args[1]) else { fail("No matching window is open.") }
    let uiApp = axApp(w)
    let items = walk(uiApp, w).map { $0.1 }
    // ui <target> controls: just the controls (to re-find ids before acting), without the page's text.
    if args.count >= 3, args[2] == "controls" { out(["ok": true, "window": winInfo(w), "controls": items]) }
    // ui <target> all: every phrase in it, for the lock on a press (sidecar/presslock.mjs), never for the model.
    if args.count >= 3, args[2] == "all" {
        // Before the text: what changes while it's read is then not what act's `expect` finds. (dialogs: null when that couldn't be read.)
        let its = windows().filter { $0.pid == w.pid }, around = aroundPage(uiApp, w), text = wholeWindow(uiApp, w)
        out(["ok": true, "window": winInfo(w), "controls": items, "all": text.all, "bar": text.bar, "url": around?.url ?? "", "whole": text.whole,
             "dialogs": around.map { $0.dialogs as Any } ?? NSNull(), "windows": its.map { ["id": $0.id, "title": $0.title] as [String: Any] }])
    }
    let scan = scanText(uiApp, w)
    out(["ok": true, "window": winInfo(w), "controls": items, "texts": pageText(uiApp, w, cap: 5000, scan: scan), "elsewhere": offscreenText(uiApp, w, cap: 4000, scan: scan), "note": items.isEmpty ? "This app shares no controls. Use a screenshot plus click at coordinates instead." : ""])

case "locate-control":
    guard AXIsProcessTrusted() else { fail("Balu needs Accessibility permission to read other apps.") }
    guard args.count >= 3, let w = resolve(args[1]), let id = Int(args[2]) else { fail("usage: locate-control <target> <id>") }
    let items = walk(axApp(w), w)
    guard id >= 1, id <= items.count else { fail("No control \(id) in \(w.app). Read the window again.") }
    out(["ok": true, "window": winInfo(w), "control": items[id - 1].1])

case "refine":
    // refine '[[x,y,w,h],…]' [window:<id>]: boxes guessed from a screenshot (global points) fitted to what's really
    // drawn there; null where nothing clear is there. With a window: its own pixels, as its screenshot showed them.
    guard args.count >= 2, let data = args[1].data(using: .utf8), let list = (try? JSONSerialization.jsonObject(with: data)) as? [[Double]] else { fail("usage: refine '[[x,y,w,h],...]' [window:<id>]") }
    let shown = args.count >= 3 ? resolve(args[2]).flatMap { pixelsOf($0) } : nil
    let fitted: [Any] = list.map { b -> Any in
        guard b.count == 4, b[2] > 0, b[3] > 0 else { return NSNull() }
        let g = CGRect(x: b[0], y: b[1], width: b[2], height: b[3])
        if let (img, area) = shown { return fitRect(in: img, area: area, guess: g).map { r in [r.minX, r.minY, r.width, r.height].map { ($0 * 10).rounded() / 10 } } ?? NSNull() }
        let pad = max(12, 0.6 * max(g.width, g.height))
        let region = onDisplay(g.insetBy(dx: -pad, dy: -pad))
        guard !region.isEmpty, let img = Shot.image(region), let r = fitRect(in: img, area: region, guess: g) else { return NSNull() }
        return [r.minX, r.minY, r.width, r.height].map { ($0 * 10).rounded() / 10 }
    }
    out(["ok": true, "boxes": fitted])

case "ocr-find":
    // ocr-find <target> <text> [all]: the text read off a window ('screen': the main display), with exact boxes.
    guard args.count >= 3 else { fail("usage: ocr-find <target> <text> [all]") }
    let ocrWin: Win? = args[1] == "screen" ? nil : resolve(args[1])
    if args[1] != "screen" && ocrWin == nil { fail("No matching window is open.") }
    out(["ok": true, "matches": ocrFind(ocrWin, args[2], all: args.count >= 4 && args[3] == "all")])

case "find-text":
    // Looks through every window of the app ("app:X"), or every window on screen ("screen"), front to back,
    // because the text is often in a window that isn't the frontmost one.
    guard AXIsProcessTrusted() else { fail("Balu needs Accessibility permission to read other apps.") }
    guard args.count >= 3 else { fail("usage: find-text <target> <text>") }
    let t = args[1]
    var wins: [Win]
    if t == "screen" { wins = windows().filter { !isJarvis($0.pid) } }
    else if t == "front", let f = resolve("front") { wins = windows().filter { $0.pid == f.pid } }
    else if t.hasPrefix("app:") { let name = String(t.dropFirst(4)); wins = appWindows(windows(), name) }
    else if let w = resolve(t) { wins = [w] } else { wins = [] }
    if wins.isEmpty { fail("No matching window is open.") }
    var all: [[String: Any]] = []
    func search() {
        all = []
        for (z, w) in wins.prefix(12).enumerated() {
            for (i, m) in findText(axApp(w), w, args[2], off: args.count >= 4 && args[3] == "off").enumerated() {
                var m = m; m["window"] = winInfo(w); m["rank"] = z * 100 + i; all.append(m)
            }
        }
    }
    search()
    // "scroll": nothing whole on screen, so bring it into view in the frontmost window that has it, then look again.
    if args.count >= 4, args[3] == "scroll", !all.contains(where: { wholeMatch($0, args[2]) }),
       wins.prefix(12).contains(where: { scrollToText(axApp($0), $0, args[2]) }) { search() }
    // Exact text in any window beats a partial match in the front one.
    let exact = all.filter { (($0["text"] as? String) ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == args[2].trimmingCharacters(in: .whitespacesAndNewlines).lowercased() }
    let ordered = exact + all.filter { m in !exact.contains { ($0["rank"] as? Int) == (m["rank"] as? Int) } }
    // "off": the ones out of view come last, however many.
    out(["ok": true, "matches": Array(ordered.filter { $0["offscreen"] == nil }.prefix(8)) + ordered.filter { $0["offscreen"] != nil }])

case "field-text":
    // field-text <target> <x,y,w,h>: all of the text in the field at that place (`ui` gives its start, find-text up to NAME_MAX).
    guard AXIsProcessTrusted() else { fail("Balu needs Accessibility permission to read other apps.") }
    guard args.count >= 3, let w = resolve(args[1]) else { fail("usage: field-text <target> <x,y,w,h>") }
    let place = args[2].split(separator: ",").compactMap { Int($0) }
    let its = walk(axApp(w), w).filter { textField($0.1) && $0.1["bounds"] as? [Int] == place }
    guard its.count == 1, str(its[0].0, kAXSubroleAttribute) != "AXSecureTextField", its[0].1["unread"] == nil else { fail("No field there that can be read.") }
    let all = str(its[0].0, kAXValueAttribute) ?? ""
    guard all.utf8.count <= 1_000_000 else { fail("That text is too long.") }
    out(["ok": true, "window": winInfo(w), "text": all])

case "act":
    guard AXIsProcessTrusted() else { fail("Balu needs Accessibility permission to control other apps.") }
    guard args.count >= 2, let data = args[1].data(using: .utf8),
          let plan = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
          let steps = plan["steps"] as? [[String: Any]] else { fail("bad plan") }
    let target = (plan["window"] as? Int).map { "window:\($0)" } ?? (plan["app"] as? String).map { "app:\($0)" } ?? "front"
    guard var w = resolve(target) else { fail(target == "front" ? NO_FRONT : "No matching window is open.") }
    var switched = false
    if let name = handsOff(w.pid) {
        fail("Blocked for safety: I can point at things in \(name), but I never type or click in it. Show the user where to click instead.")
    }
    // Bring the target app forward so keystrokes land there, not in Jarvis (in background mode it stays behind).
    let app = axApp(w)
    bgWin = w; bgApp = app; bgPid = w.pid
    // Keys and clicks go to whichever app is in front, so the target must really be there first.
    // activate() alone is only a request since macOS 14 and is often ignored for a background helper.
    if !bringToFront(w, app) {
        out(["ok": false, "error": "Couldn't bring \(w.app) to the front, so nothing was typed or clicked. Ask the user to click its window once, then try again.", "done": []])
    }
    // With several windows of one app, keystrokes go to its main window: make that the one we read.
    if let axw = axWindow(app, w), (attr(axw, kAXMainAttribute) as? Bool) != true {
        if !BG { AXUIElementPerformAction(axw, kAXRaiseAction as CFString) }
        AXUIElementSetAttributeValue(axw, kAXMainAttribute as CFString, kCFBooleanTrue)
        Thread.sleep(forTimeInterval: 0.15)
    }
    // expect: what the user said yes to, looked at once more with nothing in between. Changed: nothing is done.
    var said: Set<String> = []
    if let lines = (plan["expect"] as? [String: Any])?["lines"] as? [String], !lines.isEmpty {
        let scan = scanText(app, w)
        said = Set(scan.on.map { $0.2 } + scan.off.map { $0.1 })
    }
    var controls = walk(app, w)
    if let expect = plan["expect"] as? [String: Any],
       !(asExpected(expect, title: resolve(target)?.title ?? "", lines: said, fields: controls.map { c in (c.1, { str(c.0, kAXValueAttribute) ?? "" }) })
         && sameAround(expect, controls: controls.map { $0.1 }, windows: { windows().filter { $0.pid == w.pid }.map { $0.id } }, around: { aroundPage(app, w) })
         && expect["all"].map { sameLines($0, wholeWindow(app, w).all) } != false) {
        out(["ok": false, "changed": true, "error": "The window changed right before this step, so nothing was done.", "done": []])
    }
    var done: [String] = []
    progress(["ev": "start", "window": winInfo(w), "steps": steps.count])
    // What a step is about to touch (global points) and what it types. Password fields only send dots.
    func emitStep(_ i: Int, _ what: String, _ e: AXUIElement?, at: CGPoint? = nil, label: String = "", text: String? = nil) {
        var d: [String: Any] = ["ev": "step", "i": i, "do": what, "label": String(label.prefix(60))]
        if let e, let f = frame(e) { d["bounds"] = [Int(f.minX), Int(f.minY), Int(f.width), Int(f.height)] }
        else if let p = at { d["bounds"] = [Int(p.x) - 6, Int(p.y) - 6, 12, 12] }
        if let t = text {
            let secure = e.map { axRole($0) == "AXSecureTextField" || str($0, kAXSubroleAttribute) == "AXSecureTextField" } ?? false
            d["text"] = secure ? String(repeating: "•", count: min(t.count, 24)) : String(t.prefix(80))
            if secure { d["secure"] = true }
        }
        progress(d)
    }
    // A step that needs the user's yes and doesn't have it: "stopped" tells the sidecar which, so it can ask and go on.
    func needsYes(_ i: Int, _ error: String, _ c: [String: Any], _ key: String = "label") -> Never {
        var stopped: [String: Any] = ["step": i, "label": c[key] as? String ?? ""]
        if let n = c["name"] { stopped["name"] = n }
        if let cut = c["cut"] { stopped["cut"] = cut }
        if switched { stopped["window"] = w.id }
        out(["ok": false, "error": error, "done": done, "stopped": stopped])
    }
    func el(_ s: [String: Any]) -> (AXUIElement, [String: Any])? {
        guard let id = s["id"] as? Int, id >= 1, id <= controls.count else { return nil }
        return controls[id - 1]
    }
    // A wait right after a click or key ("click Sign in, wait 2, screenshot") is there for the page to react. It ends
    // as soon as the page has changed from how it was before that action and has held still; if nothing changes it
    // waits the full time, as before.
    func pageSig() -> String {
        let cur = resolve(target) ?? w
        return "\(cur.id)|\(cur.title)#" + walk(cur.pid == w.pid ? app : axApp(cur), cur).map { "\($0.1["role"] ?? "")|\($0.1["label"] ?? "")" }.joined(separator: ";")
    }
    let earlyWaits = reactWaits(steps.map { $0["do"] as? String ?? "" })
    var sigBefore: String?
    var clickedSpot = false
    for (i, s) in steps.enumerated() {
        let what = s["do"] as? String ?? ""
        usedRealCursor = false
        userBusy = false
        wrongFront = nil
        defer { if usedRealCursor, !done.isEmpty { done[done.count - 1] += " (needed the real cursor)" } }
        defer {
            if userBusy {
                out(["ok": false, "error": "Step \(i + 1) needs the real mouse, but the user was typing or using the mouse, so I didn't take over (their keys would have gone into \(w.app)). Nothing after it ran. Tell them, and offer to finish when they're free.", "done": done])
            }
        }
        defer { if let why = wrongFront { out(["ok": false, "error": "Step \(i + 1): \(why)", "done": done]) } }
        // Earlier steps may have moved the plan's window, or closed it and opened another (cmd+n over an Open panel).
        // Text was looked for inside the old window's rectangle, so a dialog's sentence won over its Delete button.
        if what != "wait", let cur = currentWindow(windows(), pinned: w) {
            let moved = cur.id != w.id
            w = cur; bgWin = cur
            if moved { switched = true; controls = walk(app, w) }
        }
        if earlyWaits.contains(i + 1) { sigBefore = pageSig() }
        // A click at a spot only vouches for the typing that follows it (keys like cmd+a and waits in between are fine);
        // any step that moves focus elsewhere ends it.
        if !["click_at", "key", "wait", "type"].contains(what) { clickedSpot = false }
        // An earlier step may have switched apps (a click, cmd+tab, Spotlight); check before every action.
        if what != "wait", let front = NSWorkspace.shared.frontmostApplication, let name = handsOff(front.processIdentifier) {
            out(["ok": false, "error": "Blocked for safety: \(name) came to the front, and I never type or click in it.", "done": done])
        }
        // Raw keys and typing land in the front app: if another app took over, stop instead of typing into it.
        if ["key", "type", "click_at"].contains(what), frontPid() != w.pid, !bringToFront(w, app) {
            let other = NSWorkspace.shared.frontmostApplication?.localizedName ?? "another app"
            out(["ok": false, "error": "Step \(i + 1): \(other) is in front instead of \(w.app), so I stopped before typing into the wrong app.", "done": done])
        }
        if what == "click_at", let x = s["x"] as? Double, let y = s["y"] as? Double {
            let gx = (s["global"] as? Bool ?? false) ? x : w.x + x, gy = (s["global"] as? Bool ?? false) ? y : w.y + y
            if let under = windows().first(where: { CGRect(x: $0.x, y: $0.y, width: $0.w, height: $0.h).contains(CGPoint(x: gx, y: gy)) }), let name = handsOff(under.pid) {
                out(["ok": false, "error": "Blocked for safety: that spot is on \(name), and I never click in it.", "done": done])
            }
        }
        switch what {
        case "focus", "click", "set", "press_button":
            guard let (e, info) = el(s) else { out(["ok": false, "error": "Step \(i + 1): no control with id \(s["id"] ?? "?"). Call read_window again.", "done": done]) }
            emitStep(i, what, e, label: (info["label"] as? String) ?? "", text: what == "set" ? s["text"] as? String : nil)
            if (what == "click" || what == "press_button"), (s["confirmed"] as? Bool) != true, riskyControl(info, field: FIELD_ROLES.contains(axRole(e))) {
                needsYes(i, "Stopped before clicking \"\(qt(shownName(info)))\": it could delete, pay, send or sign out, and the user hasn't said yes to that. Tell them, and let them click it themselves.", info)
            }
            if what == "set", let text = s["text"] as? String {
                // Native fields take the value directly; web page fields need real keystrokes or the page never sees it.
                if !typeInto(app, e, text).ok {
                    out(["ok": false, "error": "Step \(i + 1): couldn't put the cursor in \"\(qt(info["label"] ?? "that field"))\", so nothing was typed.", "done": done])
                }
                done.append("set \(info["label"] ?? "field \(info["id"]!)")")
            } else if what == "focus" {
                AXUIElementSetAttributeValue(e, kAXFocusedAttribute as CFString, kCFBooleanTrue)
                if let f = frame(e) { click(CGPoint(x: f.midX, y: f.midY)) }
                done.append("focused \(info["label"] ?? "field")")
            } else if ["AXTextField", "AXTextArea", "AXSearchField", "AXComboBox"].contains(str(e, kAXRoleAttribute) ?? "") {
                // "Pressing" a text box doesn't put the cursor in it; focus and click so typing lands there.
                AXUIElementSetAttributeValue(e, kAXFocusedAttribute as CFString, kCFBooleanTrue)
                if let f = frame(e) { click(CGPoint(x: f.midX, y: f.midY)) }
                done.append("clicked \(info["label"] ?? "field")")
            } else {
                if AXUIElementPerformAction(e, kAXPressAction as CFString) != .success, let f = frame(e) { click(CGPoint(x: f.midX, y: f.midY)) }
                done.append("clicked \(info["label"] ?? "control")")
            }
            Thread.sleep(forTimeInterval: 0.15)
            if what == "click" || what == "press_button" { controls = walk(app, w) }
        case "click_text":
            // Click by the words on screen: no read_window needed first. Exact text wins over partial.
            // A whole label or heading, not words buried in a paragraph.
            let q = s["text"] as? String ?? ""
            var hit: (AXUIElement, [String: Any])?
            var opened = ""
            let asText = { (c: [String: Any]) in c.merging(["text": c["label"] ?? q]) { $1 } }
            // A checkbox or radio by its label: press the control itself; clicking the words doesn't always tick it.
            // Browser tabs are radio buttons too (a tab titled "Sign in"), so a box inside the web page comes first, and
            // one outside it only when the words aren't found in the page.
            let boxes = controls.filter { ["AXCheckBox", "AXRadioButton"].contains(axRole($0.0)) && fold(($0.1["label"] as? String) ?? "") == fold(q) && ($0.1["offscreen"] as? Bool) != true }
            // Labels that only start with the words: taken when no whole-label text was found in the page first.
            let loose = controls.filter { ["AXCheckBox", "AXRadioButton"].contains(axRole($0.0)) && boxLabelMatch(($0.1["label"] as? String) ?? "", q) && ($0.1["offscreen"] as? Bool) != true }
            if let box = boxes.first(where: { inWebPage($0.0) }) {
                hit = (box.0, asText(box.1))
            } else if let near = s["near"] as? String, !near.isEmpty {
                // Many matches (a "Reply" under every post): the one that goes with the near text.
                guard let a = anchorFrame(app, w, near) else {
                    out(["ok": false, "error": "Step \(i + 1): no text \"\(qt(near))\" on this page to find \"\(qt(q))\" near.", "done": done])
                }
                let all = findTextEls(app, w, q, hidden: true, limit: 200).filter { clickMatch($0.1) }
                let best = all.first?.1["match"] as? String
                hit = nearestAfter(a, all.filter { ($0.1["match"] as? String) == best })
                if let (e, _) = hit, let f = frame(e), !CGRect(x: w.x, y: w.y, width: w.w, height: w.h).contains(CGPoint(x: f.midX, y: f.midY)) {
                    AXUIElementPerformAction(e, "AXScrollToVisible" as CFString); Thread.sleep(forTimeInterval: 0.3)
                }
            } else {
                hit = findTextEls(app, w, q).first(where: { clickMatch($0.1) })
                if let box = boxes.first, hit == nil || !inWebPage(hit!.0) { hit = (box.0, asText(box.1)) }
                else if let box = loose.first(where: { inWebPage($0.0) }) ?? loose.first, takeLooseBox(hit: hit.map { (web: inWebPage($0.0), dialog: inDialog($0.0)) }, box: (web: inWebPage(box.0), dialog: inDialog(box.0))) { hit = (box.0, asText(box.1)) }
                if hit == nil, !q.isEmpty, scrollToText(app, w, q) { hit = findTextEls(app, w, q).first(where: { clickMatch($0.1) }) }
                // Not in the plan's window: an earlier step may have opened a new one (cmd+n, a dialog). Look there.
                if hit == nil, !q.isEmpty {
                    for nw in newerWindows(windows(), pinned: w) {
                        guard let h = findTextEls(app, nw, q).first(where: { clickMatch($0.1) }) else { continue }
                        hit = h; w = nw; bgWin = nw; switched = true; opened = nw.title.isEmpty ? " (in the window that opened)" : " (in the window that opened: \(nw.title))"
                        break
                    }
                }
            }
            guard !q.isEmpty, let (e, info) = hit else {
                out(["ok": false, "error": "Step \(i + 1): no visible text \"\(qt(s["text"] ?? ""))\" in \(w.app). Check the exact words with a screenshot or read_window.", "done": done])
            }
            if (s["confirmed"] as? Bool) != true, riskyControl(info, "text", field: FIELD_ROLES.contains(axRole(e))) {
                needsYes(i, "Stopped before clicking \"\(qt(shownName(info, "text")))\": it could delete, pay, send or sign out, and the user hasn't said yes to that. Tell them, and let them click it themselves.", info, "text")
            }
            emitStep(i, "click_text", e, label: (info["text"] as? String) ?? q)
            if !pressText(e) {
                guard let f = frame(e) else { out(["ok": false, "error": "Step \(i + 1): couldn't click \"\(qt(q))\".", "done": done]) }
                let p = CGPoint(x: f.midX, y: f.midY)
                if let under = windows().first(where: { CGRect(x: $0.x, y: $0.y, width: $0.w, height: $0.h).contains(p) }), let name = handsOff(under.pid) {
                    out(["ok": false, "error": "Blocked for safety: that spot is on \(name), and I never click in it.", "done": done])
                }
                click(p)
            }
            done.append("clicked \"\(info["text"] ?? q)\"\(opened)")
            Thread.sleep(forTimeInterval: 0.15)
            controls = walk(app, w)
        case "type":
            // Typing outside a text field fires page shortcuts (YouTube's k pauses, Cmd-less digits switch views).
            let focus = focusedEl(app), hidden = !isEditable(focus)
            guard mayType(editable: !hidden, focusRole: focus.map { axRole($0) }, clickedSpot: clickedSpot) else {
                let opaque = focus.map { ["AXWindow", "AXApplication"].contains(axRole($0)) } ?? true
                let tip = opaque ? "This app doesn't show its fields: click_at the field (from a screenshot) as the step right before typing." : "Use {do:'fill', field, text} to fill a field by its label."
                out(["ok": false, "error": "Step \(i + 1): the cursor isn't in a text field, so typing would go nowhere. \(tip)", "done": done])
            }
            let text = s["text"] as? String ?? "", into = focusedEl(app), before = into.flatMap { str($0, kAXValueAttribute) }
            emitStep(i, "type", into, text: text)
            typeText(text)
            // Typing the app dropped (some ignore keys sent in the background) must stop here: a following
            // Return would submit whatever the field held before. A field with no value to read back can't be
            // checked, so it's reported as unconfirmed instead of typed.
            var unconfirmed = false
            if !hidden, !text.isEmpty, into.map({ axRole($0) != "AXSecureTextField" && str($0, kAXSubroleAttribute) != "AXSecureTextField" }) ?? true {
                Thread.sleep(forTimeInterval: 0.12)
                let now = into.flatMap { str($0, kAXValueAttribute) }
                switch typeVerdict(before: before, now: now, text: text) {
                case .dropped:
                    out(["ok": false, "error": "Step \(i + 1): typed, but the text field still shows \"\(qt((now ?? "").prefix(80)))\", so I stopped before the next step. Use {do:'fill', field, text} instead, or the open tool for a web address or a site's search results page.", "done": done])
                case .unconfirmed: unconfirmed = true
                case .took: break
                }
            }
            let canvas = into.flatMap { str($0, kAXValueAttribute) }.map(onlyInvisible) ?? false
            done.append(hidden ? "typed text (the app doesn't show its fields, so check the result on screen)" : canvas ? "typed text (a page drawn without readable text, so check the result on screen)" : unconfirmed ? TYPED_UNCONFIRMED : "typed text")
        case "fill":
            // A form field by its label, placeholder or id: put the cursor in it, replace its text, check it took.
            let text = s["text"] as? String ?? ""
            var s = s
            if s["id"] == nil, let n = Int((s["field"] as? String ?? "").trimmingCharacters(in: .whitespaces)) { s["id"] = n }
            let name = (s["field"] as? String) ?? ""
            if el(s) == nil, fieldFor(app, w, controls, name, roles: FIELD_ROLES) == nil { Thread.sleep(forTimeInterval: 0.3); controls = walk(app, w) }
            // Same field under every post ("Write a reply…"): the one that goes with the near text.
            var nearField: (AXUIElement, [String: Any])?
            if let near = s["near"] as? String, !near.isEmpty {
                guard let a = anchorFrame(app, w, near) else {
                    out(["ok": false, "error": "Step \(i + 1): no text \"\(qt(near))\" on this page to find the field near.", "done": done])
                }
                let q = fold(name)
                let fields = walk(app, w, limit: 400).filter { c in FIELD_ROLES.contains(axRole(c.0)) && (q.isEmpty || [(c.1["label"] as? String) ?? "", str(c.0, "AXPlaceholderValue") ?? ""].map(fold).contains { $0.contains(q) }) }
                nearField = nearestAfter(a, fields)
            }
            guard let (e, info) = nearField ?? el(s) ?? fieldFor(app, w, controls, name, roles: FIELD_ROLES) else {
                out(["ok": false, "error": "Step \(i + 1): no text field called \"\(qt(name))\" here. Check its label with read_window.", "done": done])
            }
            let label = (info["label"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? name
            emitStep(i, "fill", e, label: label, text: text)
            let isDate = ["AXDateField", "AXTimeField", "AXDateTimeArea"].contains(axRole(e))
            func took(_ r: (ok: Bool, shows: String)) -> Bool {
                guard r.ok else { return false }
                let sh = r.shows.trimmingCharacters(in: .whitespacesAndNewlines)
                if axRole(e) == "AXSecureTextField" || str(e, kAXSubroleAttribute) == "AXSecureTextField" { return sh.isEmpty || sh.count == text.count }
                if ["AXTextField", "AXTextArea", "AXSearchField", "AXComboBox"].contains(axRole(e)) { return (sh.isEmpty && text.isEmpty) || fold(sh).contains(fold(text).prefix(40)) }
                return true
            }
            let busy = (ok: false, shows: "")
            var r = inBackground && isDate ? withRealCursor { typeInto(app, e, text) } ?? busy : typeInto(app, e, text)
            if inBackground, !userBusy, !took(r) { r = withRealCursor { typeInto(app, e, text) } ?? busy }
            if userBusy || wrongFront != nil { break }
            if !r.ok { out(["ok": false, "error": "Step \(i + 1): couldn't put the cursor in \"\(qt(label))\", so nothing was typed.", "done": done]) }
            let shows = r.shows.trimmingCharacters(in: .whitespacesAndNewlines)
            // Password fields show dots: the right number of them is a match. (They're secure fields, so the check
            // below never runs on them; this note is why.)
            let secure = axRole(e) == "AXSecureTextField" || str(e, kAXSubroleAttribute) == "AXSecureTextField"
            if secure, shows.count != text.count, !shows.isEmpty {
                out(["ok": false, "error": "Step \(i + 1): the password field shows \(shows.count) characters, not \(text.count). Fill it again.", "done": done])
            }
            let plain = !secure && ["AXTextField", "AXTextArea", "AXSearchField", "AXComboBox"].contains(axRole(e))
            if plain, !shows.isEmpty || !text.isEmpty, !fold(shows).contains(fold(text).prefix(40)) {
                var settable: DarwinBoolean = true
                AXUIElementIsAttributeSettable(e, kAXValueAttribute as CFString, &settable)
                if shows.isEmpty, !settable.boolValue || ((attr(e, "AXReadOnly") as? Bool) == true) {
                    out(["ok": false, "error": "Step \(i + 1): \"\(qt(label))\" can't be typed in; it opens a picker. Use click_text on it, then on the month arrows (e.g. 'Next Month') and the day (its label reads like 'Choose Monday, November 16th, 2026').", "done": done])
                }
                out(["ok": false, "error": "Step \(i + 1): typed into \"\(qt(label))\" but it shows \"\(qt(shows.prefix(80)))\". If a cookie banner or pop-up covers the page, close it first (click_text its button), then fill again; otherwise check the field with read_window.", "done": done])
            }
            done.append("\(label) = \"\(axRole(e) == "AXSecureTextField" ? "••••" : String(shows.prefix(60)))\"")
            controls = walk(app, w)
        case "choose":
            // A dropdown (native, custom or a picker) by label or id: open it, find the option (scrolling the
            // list if needed) and pick it. Falls back to typing the option and Return, which most dropdowns accept.
            let option = s["option"] as? String ?? s["text"] as? String ?? ""
            var s = s
            if s["id"] == nil, let n = Int((s["field"] as? String ?? "").trimmingCharacters(in: .whitespaces)) { s["id"] = n }
            let name = (s["field"] as? String) ?? ""
            // No usable name and the page has exactly one dropdown in view: that's the one.
            let pageDrops = controls.filter { ["AXPopUpButton", "AXComboBox"].contains(axRole($0.0)) && ($0.1["offscreen"] as? Bool) != true && inWebPage($0.0) }
            let only = pageDrops.count == 1 ? pageDrops.first : nil
            guard !option.isEmpty, let (e, info) = el(s) ?? fieldFor(app, w, controls, name, roles: DROP_ROLES) ?? only else {
                out(["ok": false, "error": "Step \(i + 1): no dropdown called \"\(qt(name))\" here, or no option given. Check with read_window.", "done": done])
            }
            let label = (info["label"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? name
            emitStep(i, "choose", e, label: label, text: option)
            let unasked = (s["confirmed"] as? Bool) != true
            func mustAsk(_ text: String) -> Never {
                let c = nameInfo("label", text)
                needsYes(i, "Stopped before choosing \"\(qt(shownName(c)))\": it could delete, pay, send or sign out, and the user hasn't said yes to that.", c)
            }
            if unasked, risky(option) { mustAsk(option) }
            // The option found can say more than the words asked for ("All" → "All of it, and delete the rest").
            func pick(_ o: AXUIElement) {
                if unasked, let more = [str(o, kAXTitleAttribute), str(o, kAXValueAttribute), str(o, kAXDescriptionAttribute)].compactMap({ $0 }).first(where: risky) {
                    _ = pressKey("escape")
                    mustAsk(more)
                }
                activate(o)
            }
            activate(e)
            Thread.sleep(forTimeInterval: 0.35)
            let typeable = ["AXComboBox", "AXTextField", "AXSearchField"].contains(axRole(e))
            if let o = findOption(app, w, option, excluding: e) {
                pick(o)
            } else if typeable, typeInto(app, e, option).ok, { Thread.sleep(forTimeInterval: 0.5); return true }(),
                      let o = findOption(app, w, option, excluding: e) {
                // Type-to-search: the suggestions appear once there's text in the box.
                pick(o)
            } else if !typeable, let f = frame(e), let list = openList(app, w, near: f), let o = scrollListFor(app, w, list, option) {
                pick(o)
            } else if typeable {
                _ = pressKey("return")
            } else {
                // Typing only goes where focus is a field or the dropdown itself.
                if isEditable(focusedEl(app)) || (focusedEl(app).map { CFEqual($0, e) } ?? false) || axRole(e) == "AXPopUpButton" {
                    typeText(option); Thread.sleep(forTimeInterval: 0.35); _ = pressKey("return")
                } else {
                    _ = pressKey("escape")
                    if let why = wrongFront { out(["ok": false, "error": "Step \(i + 1): \(why)", "done": done]) }
                    out(["ok": false, "error": "Step \(i + 1): opened \"\(qt(label))\" but no option \"\(qt(option))\" showed up. Take a screenshot to see the choices.", "done": done])
                }
            }
            Thread.sleep(forTimeInterval: 0.45)
            let shows = [str(e, kAXValueAttribute), str(e, kAXTitleAttribute)].compactMap { $0 }.first { !$0.isEmpty } ?? ""
            let took = shows.isEmpty || fold(shows).contains(fold(option).prefix(40))
            done.append(took ? "chose \"\(option)\" in \(label)\(shows.isEmpty ? "" : " (shows \"\(shows.prefix(60))\")")" : "tried to choose \"\(option)\" in \(label), but it still shows \"\(shows.prefix(60))\"")
            controls = walk(app, w)
        case "scroll":
            // Scroll the page, or a list/dropdown/panel under a control or text: direction up/down/left/right, amount in steps.
            let dir = (s["direction"] as? String ?? "down").lowercased()
            let n = max(1, min(30, (s["amount"] as? Int) ?? 5))
            var p = CGPoint(x: w.x + w.w / 2, y: w.y + w.h / 2)
            let winRect = CGRect(x: w.x, y: w.y, width: w.w, height: w.h).insetBy(dx: 4, dy: 4)
            let inWin = { (f: CGRect) -> CGPoint? in let c = CGPoint(x: f.midX, y: f.midY); return winRect.contains(c) ? c : nil }
            if let (e, _) = el(s), let f = frame(e), let c = inWin(f) { p = c }
            else if let q = s["text"] as? String, let c = findTextEls(app, w, q).compactMap({ frame($0.0).flatMap(inWin) }).first { p = c }
            let (dy, dx): (Int32, Int32) = dir == "up" ? (3, 0) : dir == "left" ? (0, 3) : dir == "right" ? (0, -3) : (-3, 0)
            emitStep(i, "scroll", nil, at: p, label: (s["to_end"] as? Bool) == true ? "\(dir) to the end" : dir)
            if (s["to_end"] as? Bool) == true, dir == "up" || dir == "down" {
                // To the very end (or top): keep scrolling, giving a feed time to load more, until nothing changes.
                let sign: Int32 = dir == "up" ? 1 : -1, deadline = Date().addingTimeInterval(25)
                var last = "", same = 0, rounds = 0
                // In the background, one quiet try first; if the page didn't move, the rest uses the real cursor.
                if inBackground {
                    let before = pageText(app, w, cap: 4000).joined(separator: "|")
                    for _ in 0..<4 { moveTo(p); if let e = CGEvent(scrollWheelEvent2Source: src, units: .pixel, wheelCount: 1, wheel1: sign * 1500, wheel2: 0, wheel3: 0) { e.flags = []; sendScroll(e) }; Thread.sleep(forTimeInterval: 0.05) }
                    Thread.sleep(forTimeInterval: 0.5)
                    last = pageText(app, w, cap: 4000).joined(separator: "|")
                    if last == before { usedRealCursor = true; fgActive = false }
                }
                if BG, usedRealCursor, !fgActive, withRealCursor({ true }) == nil { usedRealCursor = false }
                while Date() < deadline, same < 2 {
                    for _ in 0..<4 {
                        moveTo(p)
                        if let e = CGEvent(scrollWheelEvent2Source: src, units: .pixel, wheelCount: 1, wheel1: sign * 1500, wheel2: 0, wheel3: 0) { e.flags = []; sendScroll(e) }
                        Thread.sleep(forTimeInterval: 0.05)
                    }
                    Thread.sleep(forTimeInterval: 0.9)
                    let sig = pageText(app, w, cap: 4000).joined(separator: "|")
                    if sig == last { same += 1 } else { same = 0; rounds += 1 }
                    last = sig
                }
                done.append("scrolled to the \(dir == "up" ? "top" : "end")\(rounds > 2 ? " (more loaded \(rounds - 1) times)" : "")")
                controls = walk(app, w)
                continue
            }
            let before = inBackground ? pageText(app, w, cap: 4000).joined(separator: "|") : ""
            for _ in 0..<n { scrollAt(p, dy: dy, dx: dx); Thread.sleep(forTimeInterval: 0.04) }
            Thread.sleep(forTimeInterval: 0.25)
            // Nothing moved in the background: scroll again with the real cursor.
            if inBackground, pageText(app, w, cap: 4000).joined(separator: "|") == before {
                withRealCursor { for _ in 0..<n { scrollAt(p, dy: dy, dx: dx); Thread.sleep(forTimeInterval: 0.04) }; Thread.sleep(forTimeInterval: 0.25) }
            }
            done.append("scrolled \(dir)")
            controls = walk(app, w)
        case "key":
            emitStep(i, "key", nil, label: s["key"] as? String ?? "")
            let combo = (s["key"] as? String ?? "").lowercased().replacingOccurrences(of: " ", with: "")
            // Return, Space or Cmd+D with a dialog open is a click on one of its buttons (the steps before may have opened it).
            if (s["confirmed"] as? Bool) != true, dialogKey(s["key"] as? String ?? "") != .other {
                let tip = "it could delete, pay, send or sign out, and the user hasn't said yes to that. Tell them, and let them press it themselves."
                switch dialogVerdict(s["key"] as? String ?? "", dialogNow(app, w)) {
                case .go: break
                case .unknown: needsYes(i, "Stopped before pressing \(s["key"] ?? ""): a dialog is open and I can't tell which button that presses; \(tip)", [:])
                case .ask(let b): needsYes(i, "Stopped before pressing \(s["key"] ?? ""): in this dialog it presses \"\(qt(shownName(b)))\"; \(tip)", b)
                }
            }
            // Cmd+S in the background: its menu item is greyed out while the app is behind, so ask the app to save
            // its front document directly (no dialog for one that already has a file; a new one still needs the cursor).
            if inBackground, ["cmd+s", "command+s"].contains(combo), saveInBackground(w) { done.append("pressed \(s["key"]!) (saved)"); break }
            if inBackground, ["cmd+s", "command+s"].contains(combo) { if withRealCursor({ pressKey(combo) }) != nil { done.append("pressed \(s["key"]!)") }; break }
            let keyName = s["key"] as? String ?? ""
            let item = inBackground ? pressMenuShortcut(app, keyName, press: MENU_WORKS_BEHIND) : MenuShortcut.notFound
            var sent: Bool? = true
            switch shortcutRoute(item: item, appInFront: !inBackground, trustMenu: MENU_WORKS_BEHIND) {
            case .menu: break
            // Not raising the plan's window: the key goes to the window the app has in front, as it would with the app
            // in front. Raised, Cmd+W after Cmd+N closed the window the plan started on instead of the new document.
            case .realKeyboard: sent = withRealCursor(raise: false) { pressKey(keyName) }
            case .sendKey: sent = pressKey(keyName)
            }
            // nil: the user was busy, so the key was never pressed (the step ends with that error).
            guard let sent else { break }
            guard sent else { out(["ok": false, "error": "Step \(i + 1): unknown key \(s["key"] ?? "")", "done": done]) }
            // Text typed right after Cmd+A waits for the selection, or it lands in the old text (see replaceText).
            if ["cmd+a", "command+a"].contains(combo), i + 1 < steps.count, steps[i + 1]["do"] as? String == "type", let into = focusedEl(app), isEditable(into) {
                let f = typingField(app, into)
                if f.value() != "" { _ = f.waitSelected(10) }
            }
            done.append("pressed \(s["key"]!)")
        case "click_at":
            // Points relative to the window's top-left, or global screen points when "global" is set.
            guard let x = s["x"] as? Double, let y = s["y"] as? Double else { out(["ok": false, "error": "Step \(i + 1): click_at needs x and y", "done": done]) }
            let global = s["global"] as? Bool ?? false
            let p = global ? CGPoint(x: x, y: y) : CGPoint(x: w.x + x, y: w.y + y)
            emitStep(i, "click_at", nil, at: p)
            // "real": that exact spot with the real cursor (words read off a canvas, like a Google Doc's page): a click
            // without it presses the element there, which on a canvas isn't the spot.
            if (s["real"] as? Bool) == true, inBackground { _ = withRealCursor { click(p) } } else { click(p) }
            if pauseAfterClick(next: i + 1 < steps.count ? steps[i + 1]["do"] as? String : nil) { Thread.sleep(forTimeInterval: 0.3) }
            done.append("clicked at \(Int(x)),\(Int(y))")
            clickedSpot = true
        case "wait":
            let secs = min(5, (s["seconds"] as? Double) ?? 0.5)
            if let before = sigBefore, earlyWaits.contains(i) {
                defer { sigBefore = nil }
                let end = Date().addingTimeInterval(secs)
                var last = "", same = 0
                while Date() < end {
                    let now = pageSig()
                    if now != before { same = now == last ? same + 1 : 0; if same >= 2 { break } }
                    last = now
                    Thread.sleep(forTimeInterval: 0.15)
                }
            } else {
                Thread.sleep(forTimeInterval: secs)
            }
            done.append("waited")
        default:
            out(["ok": false, "error": "Step \(i + 1): unknown action \(what)", "done": done])
        }
    }
    // A click or key may have changed the page: hand back what's there now, so no read_window round trip is needed.
    let changing = steps.contains { ["click", "click_text", "press_button", "key", "click_at", "fill", "choose", "scroll", "set"].contains($0["do"] as? String ?? "") }
    if changing {
        // After a switch to a window the plan opened, show that one while it is still open.
        let w2 = (switched ? windows().first { $0.id == w.id } : nil) ?? resolve(target) ?? w
        let app2 = w2.pid == w.pid ? app : axApp(w2)
        let now = settle(app2, w2).map { $0.1 }
        out(["ok": true, "done": done, "window": winInfo(w2), "controls": now, "texts": pageText(app2, w2, cap: 2000)])
    }
    out(["ok": true, "done": done, "window": winInfo(w)])

case "guide":
    runGuide(Array(args.dropFirst()))

case "secret-get":
    var q = secretQuery(secretName(1))
    if args.count > 2 {
        guard args.count == 4, args[2] == "--service", oldSecretServices.contains(args[3]) else { fail("bad secret service") }
        q[kSecAttrService as String] = args[3]
    }
    q[kSecReturnData as String] = true
    q[kSecMatchLimit as String] = kSecMatchLimitOne
    var item: CFTypeRef?
    let st = SecItemCopyMatching(q as CFDictionary, &item)
    if st == errSecItemNotFound { out(["ok": true, "found": false]) }
    guard st == errSecSuccess, let data = item as? Data, let value = String(data: data, encoding: .utf8) else { fail("keychain read failed (\(st))") }
    out(["ok": true, "found": true, "value": value])

case "secret-set":
    let name = secretName(1)
    let raw = FileHandle.standardInput.readDataToEndOfFile()
    guard let text = String(data: raw, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines), !text.isEmpty, text.utf8.count <= 4096 else { fail("no secret on stdin") }
    let data = Data(text.utf8)
    var st = SecItemUpdate(secretQuery(name) as CFDictionary, [kSecValueData as String: data] as CFDictionary)
    if st == errSecItemNotFound {
        var add = secretQuery(name)
        add[kSecValueData as String] = data
        add[kSecAttrLabel as String] = "\(appName) (\(name))"
        st = SecItemAdd(add as CFDictionary, nil)
    }
    guard st == errSecSuccess else { fail("keychain save failed (\(st))") }
    out(["ok": true])

case "secret-delete":
    let st = SecItemDelete(secretQuery(secretName(1)) as CFDictionary)
    guard st == errSecSuccess || st == errSecItemNotFound else { fail("keychain delete failed (\(st))") }
    out(["ok": true])

case "screencheck":
    // Screen Recording can read as allowed and still not work (say, before a relaunch), so take one real screenshot.
    guard CGPreflightScreenCaptureAccess() else { out(["ok": true, "seen": false]) }
    let file = NSTemporaryDirectory() + "jarvis-screencheck-\(me).jpg"
    let code = run("/usr/sbin/screencapture", ["-x", "-t", "jpg", file])
    let size = ((try? FileManager.default.attributesOfItem(atPath: file))?[.size] as? Int) ?? 0
    try? FileManager.default.removeItem(atPath: file)
    out(["ok": true, "seen": code == 0 && size > 0])

default:
    fail("unknown command \(cmd)")
}
