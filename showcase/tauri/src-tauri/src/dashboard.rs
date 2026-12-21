//! The big window (v2.0 dashboard): opened by the panel's Expand, closed by its own Collapse (back to the compact
//! panel) or its close button. Closing it never quits the app or stops listening.
//!
//! It shares the panel's state: the sidecar sends the panel's messages ({type:'panel', msg}) only while it thinks the
//! panel is open, so while this window is up the sidecar is told the panel is open (panel_open) and isn't told it
//! closed (main.rs hide_panel asks dashboard_up first). Every panel message also goes here as window.__dashboard(msg),
//! and so does the live status chip ({kind:'status'}, a 'ui' message). The last state is kept, so a window that just
//! opened (or reloaded) gets it at once when its page says {type:'dashboard', action:'open'}.
//!
//! Its size and place are kept in the app's config folder (dashboard-window.json, in points) and brought back on a
//! visible screen.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

use super::{activate_window, app_name_js, hide_panel, panel_up, set_dock, show_panel, to_sidecar, ONBOARDING};

pub(crate) const DASHBOARD_LABEL: &str = "dashboard";
const GEOMETRY_FILE: &str = "dashboard-window.json";
pub(crate) const DEFAULT_W: f64 = 1200.0;
pub(crate) const DEFAULT_H: f64 = 760.0;
pub(crate) const MIN_W: f64 = 960.0;
pub(crate) const MIN_H: f64 = 620.0;

/// The big window is open (from the moment it's asked for, so a panel hiding meanwhile keeps the state coming).
static DASHBOARD_OPEN: AtomicBool = AtomicBool::new(false);
/// The sidecar's last {kind:'state'} panel message, with the latest status in it: replayed to a window that opens.
static LAST_STATE: Mutex<Option<Value>> = Mutex::new(None);

/// Collapse opened the panel: when (moved on when the big window is gone) and whether the panel has had focus since.
/// Collapse closes the key window and (in closed) drops the Dock icon, which on macOS can briefly take focus from the
/// panel that was just shown and focused: seen as panel_open then panel_closed why=blur 254 ms later. Such a blur
/// isn't the user clicking elsewhere, so main.rs ignores it (see blur_in_grace) and gives the panel focus back.
static PANEL_GRACE: Mutex<Option<(Instant, bool)>> = Mutex::new(None);
const PANEL_GRACE_MS: u64 = 600;

/// A blur this long after the collapse's open (or the big window's close) and with focus had (or not) since: ignored
/// while it's within the grace, or before the panel ever got focus (it can't be the user's click elsewhere then).
fn blur_in_grace(since: Duration, focused: bool) -> bool {
    since < Duration::from_millis(PANEL_GRACE_MS) || !focused
}

/// The panel's focus changed (main.rs). True for a blur to ignore (see PANEL_GRACE); false otherwise, as for any
/// panel that wasn't opened by Collapse, so a later click elsewhere still hides it.
pub(crate) fn panel_focus(focused: bool) -> bool {
    let mut g = PANEL_GRACE.lock().unwrap();
    match g.as_mut() {
        Some(g) if focused => {
            g.1 = true;
            false
        }
        Some(&mut (at, had)) => blur_in_grace(at.elapsed(), had),
        None => false,
    }
}

/// The panel is going away (main.rs hide_panel): its next open starts with no grace.
pub(crate) fn end_panel_grace() {
    *PANEL_GRACE.lock().unwrap() = None;
}

pub(crate) fn dashboard_up() -> bool {
    DASHBOARD_OPEN.load(Ordering::SeqCst)
}

fn eval(app: &AppHandle, msg: &Value) {
    if let Some(w) = app.get_webview_window(DASHBOARD_LABEL) {
        let _ = w.eval(format!("window.__dashboard&&__dashboard({msg})"));
    }
}

/// A panel message from the sidecar (state, note…): kept when it's the state, and passed on to the big window.
pub(crate) fn on_panel_msg(app: &AppHandle, msg: &Value) {
    if msg.get("kind").and_then(Value::as_str) == Some("state") {
        let mut kept = msg.clone();
        // The panel's one-time page (opened for a reason) isn't for a replay.
        if let Some(s) = kept.get_mut("state").and_then(Value::as_object_mut) {
            s.remove("tab");
        }
        *LAST_STATE.lock().unwrap() = Some(kept);
    }
    eval(app, msg);
}

/// The live status chip changed ({kind:'status', status}, sent to the overlays): the big window shows it too.
pub(crate) fn on_status(app: &AppHandle, msg: &Value) {
    if let (Some(status), Some(kept)) = (msg.get("status"), LAST_STATE.lock().unwrap().as_mut()) {
        if let Some(s) = kept.get_mut("state").and_then(Value::as_object_mut) {
            s.insert("status".into(), status.clone());
        }
    }
    eval(app, msg);
}

/// {type:'dashboard', action}: expand (the panel's button), open (the big window's page loaded), collapse (its button).
/// The shell's to handle; nothing goes on to the sidecar.
pub(crate) fn on_message(app: &AppHandle, msg: &Value) {
    match msg.get("action").and_then(Value::as_str) {
        Some("expand") => {
            show_dashboard(app);
            hide_panel(app, "expand");
        }
        Some("open") => {
            let kept = LAST_STATE.lock().unwrap().clone();
            match kept {
                Some(m) => eval(app, &m),
                None => to_sidecar(app, &json!({ "type": "panel_open" })),
            }
        }
        Some("collapse") => {
            // The panel first, so it's up (and the sidecar keeps sending) when this window's close is handled.
            // Armed before it's shown, so the focus it's given is counted (see PANEL_GRACE).
            *PANEL_GRACE.lock().unwrap() = Some((Instant::now(), false));
            show_panel(app, None, false);
            if let Some(w) = app.get_webview_window(DASHBOARD_LABEL) {
                save_geometry(app);
                let _ = w.close();
            }
        }
        _ => {}
    }
}

/// Opens the big window where it was last (or brings it to the front), and has the sidecar send the state.
pub(crate) fn show_dashboard(app: &AppHandle) {
    DASHBOARD_OPEN.store(true, Ordering::SeqCst);
    set_dock(app, true);
    if let Some(w) = app.get_webview_window(DASHBOARD_LABEL) {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        activate_window(app, DASHBOARD_LABEL);
        to_sidecar(app, &json!({ "type": "panel_open" }));
        return;
    }
    let (w, h, at) = place(load_geometry(app), &screens(app));
    let mut b = WebviewWindowBuilder::new(app, DASHBOARD_LABEL, WebviewUrl::App("dashboard/index.html".into()))
        .initialization_script(app_name_js())
        .on_navigation(super::nav_guard(app))
        .title(env!("APP_NAME"))
        .inner_size(w, h)
        .min_inner_size(MIN_W.min(w), MIN_H.min(h))
        .resizable(true)
        .focused(true)
        // The page's own background (#050505), so it doesn't flash white while it loads.
        .background_color(tauri::window::Color(5, 5, 5, 255));
    b = match at {
        Some((x, y)) => b.position(x, y),
        None => b.center(),
    };
    match b.build() {
        Ok(w) => {
            #[cfg(target_os = "windows")]
            super::exclude_from_capture(&w);
            let app2 = app.clone();
            w.on_window_event(move |e| match e {
                tauri::WindowEvent::CloseRequested { .. } => save_geometry(&app2),
                tauri::WindowEvent::Destroyed => closed(&app2),
                _ => {}
            });
            activate_window(app, DASHBOARD_LABEL);
            to_sidecar(app, &json!({ "type": "panel_open" }));
        }
        Err(e) => {
            DASHBOARD_OPEN.store(false, Ordering::SeqCst);
            set_dock(app, ONBOARDING.load(Ordering::Relaxed));
            eprintln!("dashboard failed to open: {e}");
        }
    }
}

/// The big window is gone: the app keeps running (main.rs keeps it up with no window), listening untouched. The
/// sidecar stops sending the state only when the compact panel isn't up either.
fn closed(app: &AppHandle) {
    DASHBOARD_OPEN.store(false, Ordering::SeqCst);
    set_dock(app, ONBOARDING.load(Ordering::Relaxed));
    // The Dock icon going can take focus from a panel Collapse just opened: its grace runs from now.
    if let Some(g) = PANEL_GRACE.lock().unwrap().as_mut() {
        g.0 = Instant::now();
    }
    if !panel_up(app) {
        to_sidecar(app, &json!({ "type": "panel_closed", "why": "dashboard" }));
    }
}

// ---------- size and place ----------

/// A window's place and size, or a screen's usable area, in points (logical px).
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Geom {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

pub(crate) fn parse_geometry(text: &str) -> Option<Geom> {
    let v: Value = serde_json::from_str(text).ok()?;
    let n = |k: &str| v.get(k).and_then(Value::as_f64).filter(|n| n.is_finite());
    let g = Geom { x: n("x")?, y: n("y")?, w: n("w")?, h: n("h")? };
    (g.w > 0.0 && g.h > 0.0).then_some(g)
}

pub(crate) fn geometry_json(g: Geom) -> String {
    json!({ "x": g.x.round(), "y": g.y.round(), "w": g.w.round(), "h": g.h.round() }).to_string()
}

fn overlap(a: &Geom, b: &Geom) -> f64 {
    let w = (a.x + a.w).min(b.x + b.w) - a.x.max(b.x);
    let h = (a.y + a.h).min(b.y + b.h) - a.y.max(b.y);
    if w > 0.0 && h > 0.0 { w * h } else { 0.0 }
}

/// Where the window opens: its saved size (else 1200×760, never under 960×620 unless the screen is smaller) on the
/// screen it overlaps most, moved so all of it is on that screen; with no saved place, or one on a screen that's gone,
/// centred on the main screen (the first). screens: the usable areas. Size and Some((x, y)), or None to centre.
pub(crate) fn place(saved: Option<Geom>, screens: &[Geom]) -> (f64, f64, Option<(f64, f64)>) {
    let (w0, h0) = saved.map_or((DEFAULT_W, DEFAULT_H), |g| (g.w, g.h));
    let (w0, h0) = (w0.max(MIN_W), h0.max(MIN_H));
    let on = saved.and_then(|g| {
        screens.iter().map(|s| (overlap(&g, s), s)).filter(|(a, _)| *a > 0.0).max_by(|a, b| a.0.total_cmp(&b.0)).map(|(_, s)| (g, *s))
    });
    let Some(s) = on.map(|(_, s)| s).or_else(|| screens.first().copied()) else { return (w0, h0, None) };
    let (w, h) = (w0.min(s.w), h0.min(s.h));
    let (x, y) = match on {
        Some((g, _)) => (g.x.clamp(s.x, s.x + s.w - w), g.y.clamp(s.y, s.y + s.h - h)),
        None => (s.x + (s.w - w) / 2.0, s.y + (s.h - h) / 2.0),
    };
    (w, h, Some((x, y)))
}

/// The screens' usable areas in points, the main one first.
fn screens(app: &AppHandle) -> Vec<Geom> {
    let area = |m: &tauri::Monitor| {
        let (wa, s) = (m.work_area(), m.scale_factor());
        Geom { x: wa.position.x as f64 / s, y: wa.position.y as f64 / s, w: wa.size.width as f64 / s, h: wa.size.height as f64 / s }
    };
    let mut out: Vec<Geom> = app.primary_monitor().ok().flatten().iter().map(area).collect();
    for m in app.available_monitors().unwrap_or_default() {
        let g = area(&m);
        if !out.contains(&g) {
            out.push(g);
        }
    }
    out
}

fn geometry_path(app: &AppHandle) -> Option<std::path::PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join(GEOMETRY_FILE))
}

fn load_geometry(app: &AppHandle) -> Option<Geom> {
    parse_geometry(&std::fs::read_to_string(geometry_path(app)?).ok()?)
}

/// Keeps the big window's place and size (not while minimised, maximised or full screen: those aren't its own).
pub(crate) fn save_geometry(app: &AppHandle) {
    let Some(w) = app.get_webview_window(DASHBOARD_LABEL) else { return };
    if w.is_minimized().unwrap_or(false) || w.is_maximized().unwrap_or(false) || w.is_fullscreen().unwrap_or(false) {
        return;
    }
    let (Ok(p), Ok(z), Ok(s), Some(path)) = (w.outer_position(), w.inner_size(), w.scale_factor(), geometry_path(app)) else { return };
    let g = Geom { x: p.x as f64 / s, y: p.y as f64 / s, w: z.width as f64 / s, h: z.height as f64 / s };
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    if let Err(e) = std::fs::write(&path, geometry_json(g)) {
        eprintln!("dashboard size and place not kept: {e}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MAIN: Geom = Geom { x: 0.0, y: 25.0, w: 1512.0, h: 920.0 };
    const RIGHT: Geom = Geom { x: 1512.0, y: 0.0, w: 2560.0, h: 1415.0 };

    #[test]
    fn the_saved_geometry_reads_back_and_bad_files_are_ignored() {
        let g = Geom { x: 100.4, y: 80.0, w: 1300.0, h: 800.6 };
        assert_eq!(parse_geometry(&geometry_json(g)), Some(Geom { x: 100.0, y: 80.0, w: 1300.0, h: 801.0 }));
        assert_eq!(parse_geometry(r#"{"x":-1600,"y":10,"w":1000,"h":700}"#), Some(Geom { x: -1600.0, y: 10.0, w: 1000.0, h: 700.0 }));
        for bad in ["", "{", "null", "[]", r#"{"x":1,"y":2,"w":3}"#, r#"{"x":"1","y":2,"w":3,"h":4}"#, r#"{"x":1,"y":2,"w":0,"h":4}"#, r#"{"x":1,"y":2,"w":-5,"h":4}"#] {
            assert_eq!(parse_geometry(bad), None, "{bad}");
        }
    }

    #[test]
    fn a_first_open_is_1200_by_760_centred_on_the_main_screen() {
        assert_eq!(place(None, &[MAIN, RIGHT]), (1200.0, 760.0, Some((156.0, 105.0))));
        assert_eq!(place(None, &[]), (1200.0, 760.0, None), "no screens known: the window centres itself");
    }

    #[test]
    fn a_saved_place_comes_back_kept_on_a_visible_screen_and_never_under_the_minimum() {
        let g = Geom { x: 1700.0, y: 200.0, w: 1400.0, h: 900.0 };
        assert_eq!(place(Some(g), &[MAIN, RIGHT]), (1400.0, 900.0, Some((1700.0, 200.0))), "where it was, on the second screen");
        let half_off = Geom { x: 3500.0, y: 1000.0, w: 1200.0, h: 760.0 };
        assert_eq!(place(Some(half_off), &[MAIN, RIGHT]), (1200.0, 760.0, Some((2872.0, 655.0))), "pulled fully onto its screen");
        let gone = Geom { x: 5000.0, y: 0.0, w: 1200.0, h: 760.0 };
        assert_eq!(place(Some(gone), &[MAIN]), (1200.0, 760.0, Some((156.0, 105.0))), "its screen was unplugged: centred on the main one");
        let tiny = Geom { x: 10.0, y: 30.0, w: 300.0, h: 200.0 };
        assert_eq!(place(Some(tiny), &[MAIN]), (960.0, 620.0, Some((10.0, 30.0))), "never under 960×620");
        let huge = Geom { x: -50.0, y: 0.0, w: 3000.0, h: 2000.0 };
        assert_eq!(place(Some(huge), &[MAIN]), (1512.0, 920.0, Some((0.0, 25.0))), "never bigger than its screen");
        let small = Geom { x: 0.0, y: 0.0, w: 800.0, h: 600.0 };
        assert_eq!(place(None, &[small]), (800.0, 600.0, Some((0.0, 0.0))), "a screen under the minimum: the whole of it");
    }

    #[test]
    fn after_collapse_an_early_blur_is_ignored_but_a_later_one_hides_the_panel() {
        let ms = Duration::from_millis;
        assert!(blur_in_grace(ms(254), true), "the blur seen on a Mac, 254 ms after the open");
        assert!(blur_in_grace(ms(0), false));
        assert!(blur_in_grace(ms(5000), false), "no focus yet: not the user's click elsewhere");
        assert!(!blur_in_grace(ms(600), true), "past the grace, with focus had: a click elsewhere hides it");
        assert!(!blur_in_grace(ms(30_000), true));
    }
}
