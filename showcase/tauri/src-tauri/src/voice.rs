// Voice helper (macOS: Apple speech; Windows: Parakeet on the PC) and the global shortcuts.

use super::*;
use std::cell::RefCell;
use std::io::{BufRead, BufReader, Write};
use std::process::Child;
use std::sync::atomic::AtomicU32;

/// Id of the registered show/hide hotkey, read by the hotkey event handler.
static SUMMON_ID: AtomicU32 = AtomicU32::new(0);
/// Id of the registered "ask about an area" hotkey.
static SNAP_ID: AtomicU32 = AtomicU32::new(0);
static LIST_ID: AtomicU32 = AtomicU32::new(0);
/// Id of the "pause the mic" hotkey (0 when there is none).
static PAUSE_ID: AtomicU32 = AtomicU32::new(0);
/// The mic is paused ({type:'mic_pause'} from the sidecar): told again to a voice helper that (re)starts.
static MIC_PAUSED: AtomicBool = AtomicBool::new(false);
/// The agent is working or controlling the Mac ({type:'esc_guard'}): Esc stays held even with Jarvis off screen.
static ESC_GUARD: AtomicBool = AtomicBool::new(false);
/// When Esc was last pressed (a second press soon after stops everything), cleared once it made a pair.
static LAST_ESC: Mutex<Option<Instant>> = Mutex::new(None);
/// How soon a second Esc must follow the first to stop everything.
const DOUBLE_ESC: Duration = Duration::from_millis(700);
/// Id of the Esc hotkey, held only while Jarvis is on screen (0 when it isn't).
static ESC_ID: AtomicU32 = AtomicU32::new(0);
/// Jarvis wants Esc held (hold_esc); it's let go anyway while a screenshot is open.
static ESC_WANTED: AtomicBool = AtomicBool::new(false);
/// A screenshot is open right now (watch_shots), and when there was last a sign of one.
static SHOT_OPEN: AtomicBool = AtomicBool::new(false);
static SHOT_SEEN: Mutex<Option<Instant>> = Mutex::new(None);
/// How long after a screenshot an Esc may still be its own: its windows can be gone by the time the key gets here.
const SHOT_ESC: Duration = Duration::from_millis(1500);

thread_local! {
    // The hotkey manager must live on the main thread; it also owns the current show/hide hotkey.
    static HOTKEYS: RefCell<Option<(global_hotkey::GlobalHotKeyManager, [Option<global_hotkey::hotkey::HotKey>; 4])>> = const { RefCell::new(None) };
    // The overlays that have Jarvis (or its card, or its ask field) on screen right now.
    static ESC_UP: RefCell<std::collections::HashSet<String>> = RefCell::new(std::collections::HashSet::new());
}

pub(crate) fn voice_binary() -> Option<PathBuf> {
    helper_binary("jarvis-voice")
}

/// A helper that dies on its own is started again this many times in a row; then it is given up (voice_gone).
const VOICE_TRIES: usize = 3;
/// Up this long, a helper was fine: the falls before it no longer count.
const VOICE_STEADY: Duration = Duration::from_secs(10 * 60);

/// Falls in a row, with one more after being up this long.
pub(crate) fn voice_falls(before: usize, up: Duration) -> usize {
    if up >= VOICE_STEADY { 1 } else { before + 1 }
}

/// Nothing listens any more: the sidecar stops saying it does, and tells them.
fn voice_gone(app: &AppHandle) {
    eprintln!("voice helper given up");
    to_sidecar(app, &json!({ "type": "voice_gone" }));
}

pub(crate) fn start_voice(app: &AppHandle) {
    let state = app.state::<Voice>();
    if state.0.lock().unwrap().is_some() {
        return;
    }
    // Given up, until voice is switched off and on (stop_voice) or the app restarts. Told again: the sidecar may be new.
    if state.1.load(Ordering::Relaxed) > VOICE_TRIES {
        return voice_gone(app);
    }
    let Some(bin) = voice_binary() else {
        eprintln!("voice helper not found next to the app binary");
        return;
    };
    let chord = app.state::<TalkChord>().0.lock().unwrap().join(",");
    let mut cmd = Command::new(bin);
    cmd.env("JARVIS_TEXTS", i18n::swift_texts());
    cmd.arg("--chord").arg(chord);
    if cfg!(target_os = "macos") {
        let highlight = app.state::<HighlightChord>().0.lock().unwrap().join(",");
        cmd.arg("--highlight").arg(if highlight.is_empty() { "off".to_owned() } else { highlight });
    }
    if let Some(dir) = app.state::<VoiceModel>().0.lock().unwrap().clone() {
        cmd.arg("--model").arg(dir);
    }
    // Debug builds: JARVIS_TEST_AUDIO=<wav> stands in for the microphone, to test talking with no mic (CI, Docker).
    #[cfg(debug_assertions)]
    if let Some(wav) = std::env::var_os("JARVIS_TEST_AUDIO") {
        cmd.arg("--test-audio").arg(wav);
    }
    let mut child = match hide_console(&mut cmd).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(log_stdio("sidekick-voice.log")).spawn() {
        Ok(c) => c,
        Err(e) => {
            eprintln!("voice helper failed to start: {e}");
            return voice_gone(app);
        }
    };
    let stdout = child.stdout.take().expect("piped stdout");
    let pid = child.id();
    let started = Instant::now();
    *state.0.lock().unwrap() = Some(child);
    // A started (or restarted) helper doesn't know the mic is paused.
    if MIC_PAUSED.load(Ordering::Relaxed) {
        to_voice(app, &json!({ "cmd": "pause", "on": true }));
    }
    let app = app.clone();
    thread::spawn(move || {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            let Ok(msg) = serde_json::from_str::<Value>(&line) else { continue };
            // Live mode: mic frames (25-50 a second) and the call's tap go straight to the sidecar from this thread,
            // not through the main thread or the setup guide.
            if let Some(m) = live_line(&msg) {
                to_sidecar(&app, &m);
                continue;
            }
            let app2 = app.clone();
            let _ = app.run_on_main_thread(move || handle_voice(&app2, msg));
        }
        // Exited: anything it was drawing is gone, so the page draws the sidekick again.
        {
            let app2 = app.clone();
            let _ = app.run_on_main_thread(move || to_sidekick_buddy(&app2, &json!({ "state": "gone" })));
        }
        // If it is still the wanted helper, it died on its own: retry a few times.
        let state = app.state::<Voice>();
        let ours = {
            let mut slot = state.0.lock().unwrap();
            let ours = slot.as_ref().map(Child::id) == Some(pid);
            if ours {
                if let Some(mut c) = slot.take() {
                    let _ = c.wait();
                }
            }
            ours
        };
        if !ours {
            return;
        }
        let falls = voice_falls(state.1.load(Ordering::Relaxed), started.elapsed());
        state.1.store(falls, Ordering::Relaxed);
        if falls > VOICE_TRIES {
            voice_gone(&app);
        } else {
            thread::sleep(Duration::from_secs(1));
            let app2 = app.clone();
            let _ = app.run_on_main_thread(move || start_voice(&app2));
        }
    });
}

pub(crate) fn stop_voice(app: &AppHandle) {
    let state = app.state::<Voice>();
    state.1.store(0, Ordering::Relaxed);
    let child = state.0.lock().unwrap().take();
    if let Some(mut c) = child {
        let _ = c.kill();
        let _ = c.wait();
    }
    to_overlays(app, &json!({ "kind": "voice", "type": "state", "state": "idle" }));
}

pub(crate) fn to_voice(app: &AppHandle, msg: &Value) {
    if let Some(child) = app.state::<Voice>().0.lock().unwrap().as_mut() {
        if let Some(stdin) = child.stdin.as_mut() {
            let _ = writeln!(stdin, "{msg}");
        }
    }
}

/// Tell the voice helper to drop a talk-chord press that turned out to be the show/hide shortcut.
fn cancel_voice(app: &AppHandle) {
    to_voice(app, &json!({ "cmd": "cancel" }));
}

/// {type:'mic_pause', on} from the sidecar: the voice helper stops the wake word and ignores the talk chord and
/// auto-listen while on. Remembered, so a helper that (re)starts is told too (start_voice).
pub(crate) fn set_mic_pause(app: &AppHandle, on: bool) {
    MIC_PAUSED.store(on, Ordering::Relaxed);
    to_voice(app, &json!({ "cmd": "pause", "on": on }));
}

/// Whether this Esc press is the second of a pair: the last one came at most 700 ms before.
pub(crate) fn double_esc(prev: Option<Instant>, now: Instant) -> bool {
    prev.is_some_and(|p| now.checked_duration_since(p).is_some_and(|d| d <= DOUBLE_ESC))
}

/// One Esc press: whether it makes a pair (Stop everything), and the time kept for the next press. While the guided tour
/// is open (TOUR_ACTIVE) Esc only closes the tour: it never pairs and leaves nothing for the next press to pair with.
pub(crate) fn esc_press(tour: bool, prev: Option<Instant>, now: Instant) -> (bool, Option<Instant>) {
    if tour {
        return (false, None);
    }
    let pair = double_esc(prev, now);
    (pair, if pair { None } else { Some(now) })
}

/// Whether an Esc is a screenshot's own (it cancels one, or macOS sends it as one ends), so Jarvis does nothing with it:
/// any press while one is open; just after one (seen), a single press. A pair then still stops everything, so the
/// emergency stop never waits.
pub(crate) fn esc_is_shots(open: bool, seen: Option<Instant>, pair: bool, now: Instant) -> bool {
    open || (!pair && seen.is_some_and(|s| now.saturating_duration_since(s) <= SHOT_ESC))
}

/// Whether a window belongs to a screenshot being taken. macOS's `screencapture` has windows only then; the toolbar's
/// process (`screencaptureui`) also shows the small thumbnail left afterwards, when Esc is Jarvis's again.
#[cfg(any(target_os = "macos", test))]
pub(crate) fn is_shot(owner: &str, width: f64, height: f64) -> bool {
    owner == "screencapture" || (owner == "screencaptureui" && width.max(height) >= 400.0)
}

/// Open screenshots, read from the window list (owners and sizes need no permission) and the keys held.
#[cfg(target_os = "macos")]
mod shots {
    use super::*;
    use crate::snapshot::ns_string;
    use objc2::rc::autoreleasepool;
    use objc2::runtime::AnyObject;
    use objc2::msg_send;
    use std::ffi::{c_char, c_void, CStr};

    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGWindowListCopyWindowInfo(option: u32, relative_to_window: u32) -> *const c_void;
        fn CGEventSourceFlagsState(state: i32) -> u64;
    }
    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFRelease(cf: *const c_void);
    }

    /// The first screenshot window on screen, as "owner WxH" for the log.
    pub(super) fn open() -> Option<String> {
        autoreleasepool(|_| unsafe {
            let list = CGWindowListCopyWindowInfo(1 | 1 << 4, 0); // on screen, without the desktop
            if list.is_null() {
                return None;
            }
            let windows = list as *mut AnyObject; // toll-free bridged to NSArray of NSDictionary
            let (owner_key, bounds_key) = (ns_string(c"kCGWindowOwnerName"), ns_string(c"kCGWindowBounds"));
            let count: usize = msg_send![windows, count];
            let found = (0..count).find_map(|i| {
                let w: *mut AnyObject = msg_send![windows, objectAtIndex: i];
                let owner: *mut AnyObject = msg_send![w, objectForKey: owner_key];
                if owner.is_null() {
                    return None;
                }
                let utf8: *const c_char = msg_send![owner, UTF8String];
                if utf8.is_null() {
                    return None;
                }
                let owner = CStr::from_ptr(utf8).to_string_lossy();
                if !owner.starts_with("screencapture") {
                    return None;
                }
                let bounds: *mut AnyObject = msg_send![w, objectForKey: bounds_key];
                let size = |key: &CStr| -> f64 {
                    let n: *mut AnyObject = msg_send![bounds, objectForKey: ns_string(key)];
                    msg_send![n, doubleValue]
                };
                let (width, height) = (size(c"Width"), size(c"Height"));
                is_shot(&owner, width, height).then(|| format!("{owner} {width}x{height}"))
            });
            CFRelease(list);
            found
        })
    }

    /// Cmd+Shift held: the start of every screenshot shortcut (Cmd+Shift+3 shows no window at all).
    fn shortcut_keys() -> bool {
        const CMD_SHIFT: u64 = 1 << 20 | 1 << 17;
        unsafe { CGEventSourceFlagsState(0) & CMD_SHIFT == CMD_SHIFT }
    }

    /// While Jarvis wants Esc: notes screenshots, and lets go of the hotkey while one is open, so Esc reaches it.
    pub(super) fn watch(app: AppHandle) {
        thread::spawn(move || loop {
            thread::sleep(Duration::from_millis(100));
            let open = ESC_WANTED.load(Ordering::Relaxed) && open().is_some();
            // Not while the agent works: it presses shortcuts too, and one Esc must stop it.
            if open || (shortcut_keys() && !ESC_GUARD.load(Ordering::Relaxed)) {
                *SHOT_SEEN.lock().unwrap() = Some(Instant::now());
            }
            if SHOT_OPEN.swap(open, Ordering::Relaxed) != open {
                let _ = app.run_on_main_thread(|| hold_esc(ESC_WANTED.load(Ordering::Relaxed)));
            }
        });
    }
}
#[cfg(not(target_os = "macos"))]
mod shots {
    pub(super) fn open() -> Option<String> {
        None
    }
}

/// Where a single Esc goes while the global Esc is held (the key never reaches the focused window on its own).
#[derive(Debug, PartialEq, Eq)]
pub(crate) enum EscTo {
    /// The panel has the keyboard: Esc closes it, as it would without the hotkey.
    HidePanel,
    /// The guided tour is open and this window (panel or big window) has the keyboard: its page closes the tour.
    Tour(&'static str),
    /// Jarvis's answer stops, or Jarvis goes away (overlay host.js).
    Overlays,
}

pub(crate) fn esc_to(tour: bool, panel_focused: bool, dashboard_focused: bool) -> EscTo {
    match (tour, panel_focused, dashboard_focused) {
        (true, true, _) => EscTo::Tour(PANEL_LABEL),
        (true, false, true) => EscTo::Tour(dashboard::DASHBOARD_LABEL),
        (false, true, _) => EscTo::HidePanel,
        _ => EscTo::Overlays,
    }
}

/// The Esc the global hotkey took, given to the page as a keydown on its window: tour.js listens there (capturing) and
/// closes the tour. Dispatched on the window, not the document, so the page's own Esc (the panel hides itself) never
/// hears it.
fn tour_esc(app: &AppHandle, label: &str) {
    if let Some(w) = app.get_webview_window(label) {
        let _ = w.eval("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true,cancelable:true}))");
    }
}

/// Show/hide shortcut (default ⌃⌥S): brings the sidekick forward, or sends it away if it's out.
/// Must run on the main thread.
pub(crate) fn init_hotkeys(app: &AppHandle) {
    use global_hotkey::{GlobalHotKeyEvent, GlobalHotKeyManager, HotKeyState};
    match GlobalHotKeyManager::new() {
        Ok(m) => HOTKEYS.with(|h| *h.borrow_mut() = Some((m, [None, None, None, None]))),
        Err(e) => return eprintln!("hotkeys unavailable: {e}"),
    }
    #[cfg(target_os = "macos")]
    shots::watch(app.clone());
    let app = app.clone();
    GlobalHotKeyEvent::set_event_handler(Some(move |e: GlobalHotKeyEvent| {
        if e.state() != HotKeyState::Pressed {
            return;
        }
        let summon = e.id() == SUMMON_ID.load(Ordering::Relaxed);
        let snap = e.id() == SNAP_ID.load(Ordering::Relaxed);
        let list = e.id() == LIST_ID.load(Ordering::Relaxed);
        let pause = e.id() != 0 && e.id() == PAUSE_ID.load(Ordering::Relaxed);
        let esc = e.id() != 0 && e.id() == ESC_ID.load(Ordering::Relaxed);
        if esc {
            // A second Esc soon after the first also stops everything (the agent, speech, control of the Mac); not while
            // the guided tour is open, when Esc only closes the tour.
            let tour = TOUR_ACTIVE.load(Ordering::Relaxed);
            let shot = shots::open();
            let pair = {
                let mut last = LAST_ESC.lock().unwrap();
                let (pair, next) = esc_press(tour, *last, Instant::now());
                // One pressed into an open screenshot doesn't pair with the next either.
                *last = if shot.is_some() { None } else { next };
                pair
            };
            let seen = {
                let mut seen = SHOT_SEEN.lock().unwrap();
                if shot.is_some() {
                    *seen = Some(Instant::now());
                }
                *seen
            };
            if esc_is_shots(shot.is_some(), seen, pair, Instant::now()) {
                return eprintln!("esc: left to a screenshot ({})", shot.as_deref().unwrap_or("just taken"));
            }
            let app2 = app.clone();
            let _ = app.run_on_main_thread(move || {
                let focused = |label: &str| app2.get_webview_window(label).is_some_and(|w| w.is_visible().unwrap_or(false) && w.is_focused().unwrap_or(false));
                match esc_to(tour, focused(PANEL_LABEL), tour && focused(dashboard::DASHBOARD_LABEL)) {
                    EscTo::HidePanel => hide_panel(&app2, "esc"),
                    EscTo::Tour(label) => tour_esc(&app2, label),
                    EscTo::Overlays => to_overlays(&app2, &json!({ "kind": "esc" })),
                }
                if pair {
                    to_sidecar(&app2, &json!({ "type": "stop_all", "via": "esc2" }));
                }
            });
            return;
        }
        if !summon && !snap && !list && !pause {
            return;
        }
        let app2 = app.clone();
        let _ = app.run_on_main_thread(move || {
            // The shortcuts share modifiers with the talk chord (⌃⌥M pauses); that press wasn't a request to talk.
            cancel_voice(&app2);
            if pause {
                to_sidecar(&app2, &json!({ "type": "mic_pause_toggle", "via": "hotkey" }));
            } else if summon {
                to_overlays(&app2, &json!({ "kind": "summon" }));
            } else if list {
                to_sidecar(&app2, &json!({ "type": "show_list" }));
            } else {
                to_sidecar(&app2, &json!({ "type": "snap" }));
            }
        });
    }));
}

/// Swaps one global shortcut (0 = show/hide, 1 = ask about an area, 2 = show the list, 3 = pause the mic). On failure
/// (bad format, or another app owns it) the old one stays. An empty one removes the shortcut.
pub(crate) fn set_hotkey(slot: usize, accel: &str) -> Result<(), String> {
    use global_hotkey::hotkey::HotKey;
    let id_slot = [&SUMMON_ID, &SNAP_ID, &LIST_ID, &PAUSE_ID][slot];
    if accel.trim().is_empty() {
        HOTKEYS.with(|h| {
            if let Some((manager, keys)) = h.borrow_mut().as_mut() {
                if let Some(old) = keys[slot].take() {
                    let _ = manager.unregister(old);
                }
            }
        });
        id_slot.store(0, Ordering::Relaxed);
        return Ok(());
    }
    let new: HotKey = accel.parse().map_err(|e| format!("{e}"))?;
    HOTKEYS.with(|h| {
        let mut h = h.borrow_mut();
        let Some((manager, keys)) = h.as_mut() else { return Err("hotkeys unavailable".to_string()) };
        let current = keys[slot];
        if current.map(|c| c.id()) == Some(new.id()) {
            return Ok(());
        }
        if keys.iter().enumerate().any(|(i, k)| i != slot && k.map(|c| c.id()) == Some(new.id())) {
            return Err("already used by the other Balu shortcut".to_string());
        }
        if let Some(old) = current {
            let _ = manager.unregister(old);
        }
        match manager.register(new) {
            Ok(()) => {
                keys[slot] = Some(new);
                id_slot.store(new.id(), Ordering::Relaxed);
                Ok(())
            }
            Err(e) => {
                if let Some(old) = current {
                    let _ = manager.register(old);
                }
                Err(format!("{e}"))
            }
        }
    })
}

/// Esc stops Jarvis's answer, or sends it away when it's idle (overlay host.js decides which). Global, so it
/// works without clicking Jarvis first; that means other apps don't get Esc meanwhile, so it's held only
/// while some overlay has Jarvis on screen, or while the agent works (esc_guard). Must run on the main thread.
pub(crate) fn set_esc(app: &AppHandle, label: &str, on: bool) {
    let up = ESC_UP.with(|up| {
        let mut up = up.borrow_mut();
        if on {
            up.insert(label.to_owned());
        } else {
            up.remove(label);
        }
        // An overlay that closed (its screen went away) can't say it's done.
        up.retain(|l| app.get_webview_window(l).is_some());
        !up.is_empty()
    });
    hold_esc(up || ESC_GUARD.load(Ordering::Relaxed));
}

/// {type:'esc_guard', on}: while the agent is working or controlling the Mac, Esc stays held even with Jarvis off
/// screen, so it can always be stopped. Off: held again only while an overlay has Jarvis on screen. Main thread.
pub(crate) fn set_esc_guard(app: &AppHandle, on: bool) {
    ESC_GUARD.store(on, Ordering::Relaxed);
    let up = ESC_UP.with(|up| {
        let mut up = up.borrow_mut();
        up.retain(|l| app.get_webview_window(l).is_some());
        !up.is_empty()
    });
    hold_esc(up || on);
}

/// Registers the global Esc (any) or lets it go (also while a screenshot is open: watch registers it again after).
fn hold_esc(any: bool) {
    use global_hotkey::hotkey::{Code, HotKey};
    ESC_WANTED.store(any, Ordering::Relaxed);
    let any = any && !SHOT_OPEN.load(Ordering::Relaxed);
    HOTKEYS.with(|h| {
        let mut h = h.borrow_mut();
        let Some((manager, _)) = h.as_mut() else { return };
        let key = HotKey::new(None, Code::Escape);
        let held = ESC_ID.load(Ordering::Relaxed) != 0;
        if any && !held {
            match manager.register(key) {
                Ok(()) => ESC_ID.store(key.id(), Ordering::Relaxed),
                Err(e) => eprintln!("esc hotkey: {e}"),
            }
        } else if !any && held {
            let _ = manager.unregister(key);
            ESC_ID.store(0, Ordering::Relaxed);
            // global-hotkey's X11 backend queues the ungrab without sending it, so Esc stayed grabbed from every app
            // until the next registration grabbed it again (#67). Registering anything sends the queue: a combo no one
            // presses (it stays registered, so later calls only send the queue and report it's already there).
            #[cfg(target_os = "linux")]
            {
                use global_hotkey::hotkey::Modifiers;
                let _ = manager.register(HotKey::new(Some(Modifiers::CONTROL | Modifiers::ALT | Modifiers::SHIFT | Modifiers::SUPER), Code::F12));
            }
        }
    });
}

/// Helper lines that go straight to the sidecar: `pcm` (16 kHz 16-bit mono, base64) becomes `live_pcm`;
/// `live_toggle` (a tap of the talk chord: open or hang up the call), `live_wake` (the wake word: open one),
/// `live_open` (the highlight keys held in Live: open the call so it listens), `live_cancel` (that hold was a shortcut:
/// hang up the call it opened), `live_look` (a circle drawn with the
/// highlight keys in Live, with the circled area) and `highlight` (a Classic circle with no words yet, with its area)
/// pass as is; `sleep` (the Mac is going to sleep) becomes `system_sleep`; and `paused_press` (the talk chord
/// pressed while listening is paused) becomes `voice_paused_press`.
fn live_line(msg: &Value) -> Option<Value> {
    match msg.get("type").and_then(Value::as_str) {
        Some("pcm") => Some(json!({ "type": "live_pcm", "data": msg.get("data") })),
        Some("live_toggle") => Some(json!({ "type": "live_toggle" })),
        // The wake word heard in Live mode with no call open: the sidecar opens one.
        Some("live_wake") => Some(json!({ "type": "live_wake" })),
        Some("live_open") => Some(json!({ "type": "live_open" })),
        // That hold was a shortcut after all: the sidecar hangs up the call it opened.
        Some("live_cancel") => Some(json!({ "type": "live_cancel" })),
        // A circle drawn with the highlight keys in a call: the circled shot goes in as a look.
        Some("live_look") => Some(json!({ "type": "live_look", "area": msg.get("area") })),
        // Classic: a circle with nothing said yet; the sidecar listens for the question about it.
        Some("highlight") => Some(json!({ "type": "highlight", "area": msg.get("area") })),
        // The Mac is going to sleep: the sidecar hangs up an open Live call.
        Some("sleep") => Some(json!({ "type": "system_sleep" })),
        // The talk chord pressed while listening is paused: the sidecar says how to resume.
        Some("paused_press") => Some(json!({ "type": "voice_paused_press" })),
        _ => None,
    }
}

/// The sidecar's keybinds: the highlight pair for the voice helper (macOS), or none when it is off or missing.
pub(crate) fn highlight_mods(msg: &Value) -> Vec<String> {
    let mods: Vec<String> = msg.get("highlight").and_then(Value::as_array).map(|m| m.iter().filter_map(|v| v.as_str().map(str::to_owned)).collect()).unwrap_or_default();
    if mods.len() == 2 { mods } else { Vec::new() }
}

fn handle_voice(app: &AppHandle, msg: Value) {
    let mut ui = msg.clone();
    ui["kind"] = json!("voice");
    if msg.get("type").and_then(Value::as_str) == Some("buddy") {
        to_sidekick_buddy(app, &msg);
        return;
    }
    // A click in another app while a drawing is up (see watch_clicks); not one on Jarvis' own cards.
    if msg.get("type").and_then(Value::as_str) == Some("click") {
        if !crate::OVERLAY_HOT.load(Ordering::Relaxed) {
            to_sidecar(app, &json!({ "type": "user_click", "x": msg.get("x"), "y": msg.get("y"), "role": msg.get("role"), "app": msg.get("app"), "acts": msg.get("acts") }));
        }
        return;
    }
    if msg.get("type").and_then(Value::as_str) == Some("ready") {
        // A started (or restarted) helper doesn't know the picked mic yet: the sidecar sends it again.
        to_sidecar(app, &json!({ "type": "voice_ready" }));
        return;
    }
    // Windows: the pen trail while circling something (voice-win/src/ink.rs); the overlays draw it, also during setup.
    if msg.get("type").and_then(Value::as_str) == Some("ink") {
        to_overlays(app, &ui);
        return;
    }
    // While the setup guide is open, talking is just the "try it" test: it never reaches the agent.
    if ONBOARDING.load(Ordering::Relaxed) {
        // Nothing answers here, so the listening pill goes as soon as the words are in.
        if msg.get("type").and_then(Value::as_str) == Some("final") {
            to_voice(app, &json!({ "cmd": "handoff" }));
        }
        to_onboarding(app, &ui);
        return;
    }
    match msg.get("type").and_then(Value::as_str) {
        Some("state") => {
            to_overlays(app, &ui);
            to_sidecar(app, &json!({ "type": "voice_state", "state": msg.get("state") }));
        }
        Some("partial") | Some("level") => to_overlays(app, &ui),
        Some("final") => {
            to_overlays(app, &ui);
            // area: the part of the screen marked with the pen while talking (a PNG, its rect and the strokes).
            to_sidecar(app, &json!({ "type": "voice", "text": msg.get("text"), "area": msg.get("area"), "ms": msg.get("ms"), "via": msg.get("via") }));
        }
        Some("error") => {
            let mut m = msg.clone();
            m["type"] = json!("voice_error");
            to_sidecar(app, &m);
        }
        // The speech language the helper settled on: its engine, and whether Apple's servers do the recognising.
        Some("lang") => {
            let mut m = msg.clone();
            m["type"] = json!("voice_lang");
            to_sidecar(app, &m);
        }
        // The mic list, for the panel's picker.
        Some("mics") => {
            let mut m = msg.clone();
            m["type"] = json!("voice_mics");
            to_sidecar(app, &m);
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_voice_helper_that_keeps_dying_is_given_up() {
        let after = |ups: &[u64]| ups.iter().fold(0, |n, s| voice_falls(n, Duration::from_secs(*s)));
        assert!(after(&[1, 1, 1]) <= VOICE_TRIES);
        assert!(after(&[1, 1, 1, 1]) > VOICE_TRIES);
        // Falls days apart never add up; a good while up starts the count again.
        assert_eq!(after(&[86_400; 9]), 1);
        assert_eq!(after(&[1, 1, 1, 600, 1]), 2);
        assert!(after(&[1, 1, 1, 599]) > VOICE_TRIES);
    }

    #[test]
    fn live_mic_frames_go_to_the_sidecar_as_live_pcm() {
        let msg = json!({ "type": "pcm", "data": "AQACAA==" });
        assert_eq!(live_line(&msg), Some(json!({ "type": "live_pcm", "data": "AQACAA==" })));
    }

    #[test]
    fn sleep_goes_to_the_sidecar_as_system_sleep() {
        assert_eq!(live_line(&json!({ "type": "sleep" })), Some(json!({ "type": "system_sleep" })));
    }

    #[test]
    fn a_paused_chord_press_goes_to_the_sidecar() {
        assert_eq!(live_line(&json!({ "type": "paused_press" })), Some(json!({ "type": "voice_paused_press" })));
    }

    #[test]
    fn a_live_tap_goes_to_the_sidecar() {
        assert_eq!(live_line(&json!({ "type": "live_toggle" })), Some(json!({ "type": "live_toggle" })));
    }

    #[test]
    fn a_live_wake_goes_to_the_sidecar() {
        assert_eq!(live_line(&json!({ "type": "live_wake" })), Some(json!({ "type": "live_wake" })));
    }

    #[test]
    fn a_live_circle_goes_to_the_sidecar_with_its_area() {
        let area = json!({ "file": "/tmp/sidekick-marked-1.png", "rect": [0, 0, 320, 220], "strokes": [[[1, 2]]] });
        assert_eq!(live_line(&json!({ "type": "live_look", "area": area })), Some(json!({ "type": "live_look", "area": area })));
    }

    #[test]
    fn a_highlight_hold_in_live_opens_the_call() {
        assert_eq!(live_line(&json!({ "type": "live_open" })), Some(json!({ "type": "live_open" })));
    }

    #[test]
    fn a_highlight_hold_that_was_a_shortcut_cancels_the_call_it_opened() {
        assert_eq!(live_line(&json!({ "type": "live_cancel" })), Some(json!({ "type": "live_cancel" })));
    }

    #[test]
    fn a_classic_highlight_with_no_words_goes_to_the_sidecar_with_its_area() {
        let area = json!({ "file": "/tmp/sidekick-marked-2.png", "rect": [0, 0, 320, 220], "strokes": [[[1, 2]]] });
        assert_eq!(live_line(&json!({ "type": "highlight", "area": area })), Some(json!({ "type": "highlight", "area": area })));
    }

    #[test]
    fn the_keybinds_highlight_pair_goes_to_the_helper() {
        let on = json!({ "type": "keybinds", "talk": ["control", "option"], "highlight": ["control", "command"] });
        assert_eq!(highlight_mods(&on), vec!["control".to_owned(), "command".to_owned()]);
        // Off (both fallbacks taken), missing (not a Mac) or not a pair: no highlight keys.
        for off in [json!({ "highlight": null }), json!({}), json!({ "highlight": ["control"] }), json!({ "highlight": "control+command" })] {
            assert!(highlight_mods(&off).is_empty(), "{off}");
        }
    }

    #[test]
    fn a_second_esc_within_700_ms_stops_everything() {
        let t = Instant::now();
        assert!(double_esc(Some(t), t + Duration::from_millis(300)));
        assert!(double_esc(Some(t), t + Duration::from_millis(700)));
        assert!(!double_esc(Some(t), t + Duration::from_millis(701)));
        assert!(!double_esc(Some(t), t + Duration::from_secs(2)));
        // The first press, or one after a pair (which clears it), is a single Esc.
        assert!(!double_esc(None, t));
    }

    #[test]
    fn the_esc_of_a_screenshot_is_left_to_it() {
        let t = Instant::now();
        let ms = |n| t + Duration::from_millis(n);
        // No screenshot, now or lately: Jarvis's, as always.
        assert!(!esc_is_shots(false, None, false, t));
        assert!(!esc_is_shots(false, Some(t), false, ms(1501)));
        // One open: the screenshot's, pressed once or twice.
        assert!(esc_is_shots(true, Some(t), false, t));
        assert!(esc_is_shots(true, Some(t), true, ms(300)));
        // Just closed (the Esc that cancelled it gets here late, or macOS sends one): a single press isn't for Jarvis...
        assert!(esc_is_shots(false, Some(t), false, ms(200)));
        assert!(esc_is_shots(false, Some(t), false, ms(1500)));
        // ...but pressed twice, it still stops everything.
        assert!(!esc_is_shots(false, Some(t), true, ms(500)));
    }

    #[test]
    fn only_a_screenshot_being_taken_counts() {
        assert!(is_shot("screencapture", 1512.0, 982.0));
        assert!(is_shot("screencapture", 80.0, 40.0));
        assert!(is_shot("screencaptureui", 640.0, 60.0));
        assert!(!is_shot("screencaptureui", 180.0, 120.0), "the thumbnail left after one");
        assert!(!is_shot("Preview", 1512.0, 982.0));
    }

    #[test]
    fn during_the_tour_esc_never_pairs_and_closes_only_the_tour() {
        let t = Instant::now();
        let soon = t + Duration::from_millis(300);
        // Without the tour: the usual pair.
        assert_eq!(esc_press(false, None, t), (false, Some(t)));
        assert_eq!(esc_press(false, Some(t), soon), (true, None));
        // With it: no pair, even right after an Esc, and nothing kept for the next press.
        assert_eq!(esc_press(true, Some(t), soon), (false, None));
        assert_eq!(esc_press(true, None, t), (false, None));
        // So the first Esc after the tour closes is a single one again.
        let (_, kept) = esc_press(true, Some(t), soon);
        assert!(!esc_press(false, kept, soon + Duration::from_millis(100)).0);
        // Where it goes: the focused panel or big window closes the tour; the panel is never hidden meanwhile.
        assert_eq!(esc_to(true, true, false), EscTo::Tour(PANEL_LABEL));
        assert_eq!(esc_to(true, false, true), EscTo::Tour(dashboard::DASHBOARD_LABEL));
        assert_eq!(esc_to(true, false, false), EscTo::Overlays);
        assert_eq!(esc_to(false, true, false), EscTo::HidePanel);
        assert_eq!(esc_to(false, false, true), EscTo::Overlays, "without the tour the big window's Esc is unchanged");
        assert_eq!(esc_to(false, false, false), EscTo::Overlays);
    }

    #[test]
    fn other_helper_lines_take_the_usual_path() {
        assert_eq!(live_line(&json!({ "type": "final", "text": "hi" })), None);
    }
}
