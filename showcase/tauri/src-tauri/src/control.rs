// Watching for the user taking the Mac back while the agent controls it ({type:'control_watch'} from the sidecar).
// While on, real input (a mouse move, click or scroll, or a key down) sends {type:'user_took_over'} once, and the
// watch stops by itself. The sidecar switches it off during steps that move the real cursor, so ours don't count.

use super::*;

/// Counts watches: each on or off starts a new one, so an older watcher thread sees it's stale and ends.
static WATCH_GEN: AtomicUsize = AtomicUsize::new(0);
/// How often the idle times are read.
const POLL: Duration = Duration::from_millis(150);
/// Timing slack when comparing an idle time with the time since the watch started.
const SLACK_SECS: f64 = 0.05;

/// Seconds since the last hardware input: (any mouse move, click, drag or scroll, or key down; key down only).
/// None where it can't be read (Linux: the watch is a no-op there).
#[cfg(target_os = "macos")]
fn idle_secs() -> Option<(f64, Option<f64>)> {
    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGEventSourceSecondsSinceLastEventType(state: i32, event_type: u32) -> f64;
    }
    // kCGEventSourceStateHIDSystemState: what the hardware did. Event types: mouse moved (5), left/right/other down
    // (1, 3, 25), left/right/other dragged (6, 7, 27), scroll wheel (22) and key down (10). Not flags changed (12), so
    // holding the talk chord to speak to Balu isn't taking over.
    const HID: i32 = 1;
    const KEY_DOWN: u32 = 10;
    let key = unsafe { CGEventSourceSecondsSinceLastEventType(HID, KEY_DOWN) };
    let any = [5u32, 1, 3, 25, 6, 7, 27, 22]
        .iter()
        .map(|t| unsafe { CGEventSourceSecondsSinceLastEventType(HID, *t) })
        .fold(key, f64::min);
    Some((any, Some(key)))
}
/// Windows: the last input of any kind (it can't tell keyboard from mouse, so a take-over reads as the mouse).
#[cfg(target_os = "windows")]
fn idle_secs() -> Option<(f64, Option<f64>)> {
    #[repr(C)]
    struct LastInputInfo {
        cb_size: u32,
        dw_time: u32,
    }
    #[link(name = "user32")]
    extern "system" {
        fn GetLastInputInfo(plii: *mut LastInputInfo) -> i32;
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn GetTickCount() -> u32;
    }
    let mut info = LastInputInfo { cb_size: std::mem::size_of::<LastInputInfo>() as u32, dw_time: 0 };
    if unsafe { GetLastInputInfo(&mut info) } == 0 {
        return None;
    }
    let ms = unsafe { GetTickCount() }.wrapping_sub(info.dw_time);
    Some((f64::from(ms) / 1000.0, None))
}
/// Linux (and anything else): no portable way to read it, so the watch does nothing.
#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn idle_secs() -> Option<(f64, Option<f64>)> {
    None
}

/// Whether new input came since the watch started `elapsed` seconds ago, and which kind. With no input since, an idle
/// time is at least `elapsed` (it was already counting when the watch started); input since makes it smaller.
pub(crate) fn took_over(elapsed: f64, any_idle: f64, key_idle: Option<f64>) -> Option<&'static str> {
    let fresh = |idle: f64| idle + SLACK_SECS < elapsed;
    if !fresh(any_idle) {
        return None;
    }
    Some(if key_idle.is_some_and(fresh) { "keyboard" } else { "mouse" })
}

/// {type:'control_watch', on}: starts (or restarts) the watch, or stops it.
pub(crate) fn set_control_watch(app: &AppHandle, on: bool) {
    let gen = WATCH_GEN.fetch_add(1, Ordering::SeqCst) + 1;
    if !on || idle_secs().is_none() {
        return;
    }
    let app = app.clone();
    thread::spawn(move || {
        let start = Instant::now();
        while WATCH_GEN.load(Ordering::SeqCst) == gen {
            thread::sleep(POLL);
            let Some((any, key)) = idle_secs() else { return };
            let Some(input) = took_over(start.elapsed().as_secs_f64(), any, key) else { continue };
            // Only if this watch is still the current one: one message per watch, and the watch is then off.
            if WATCH_GEN.compare_exchange(gen, gen + 1, Ordering::SeqCst, Ordering::SeqCst).is_ok() {
                to_sidecar(&app, &json!({ "type": "user_took_over", "input": input }));
            }
            return;
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn no_input_since_the_watch_started_is_no_take_over() {
        // Last input 3 s before the watch; 0.6 s later the idle time is 3.6 s.
        assert_eq!(took_over(0.6, 3.6, Some(10.0)), None);
        // Just started: nothing can be newer yet.
        assert_eq!(took_over(0.0, 0.0, Some(0.0)), None);
    }

    #[test]
    fn a_mouse_move_after_the_watch_started_is_a_take_over() {
        assert_eq!(took_over(0.6, 0.1, Some(10.6)), Some("mouse"));
    }

    #[test]
    fn a_key_down_after_the_watch_started_reads_as_the_keyboard() {
        assert_eq!(took_over(0.9, 0.2, Some(0.2)), Some("keyboard"));
    }

    #[test]
    fn with_no_keyboard_reading_it_is_the_mouse() {
        assert_eq!(took_over(2.0, 0.5, None), Some("mouse"));
    }

    #[test]
    fn input_right_at_the_start_is_within_the_slack() {
        assert_eq!(took_over(0.15, 0.12, Some(5.0)), None);
    }
}
