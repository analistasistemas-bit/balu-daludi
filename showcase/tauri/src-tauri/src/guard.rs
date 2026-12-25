// Plain checks on what a webview may ask of the shell (sidecar_send, navigation) and on update versions. No Tauri or
// serde types, so the tests also run on their own: rustc --edition 2021 --test src/guard.rs -o /tmp/guard && /tmp/guard

/// The kind of one of our windows, from its label (main.rs PANEL_LABEL and ONBOARDING_LABEL, dashboard.rs
/// DASHBOARD_LABEL, and "overlay-{gen}-{i}" for every desktop.html overlay). None: not ours, so nothing it sends goes on.
pub(crate) fn window_kind(label: &str) -> Option<&'static str> {
    match label {
        "dashboard" => Some("dashboard"),
        "panel" => Some("panel"),
        "onboarding" => Some("onboarding"),
        l if l.starts_with("overlay-") => Some("overlay"),
        _ => None,
    }
}

// What each page really sends through sidecar_send today. The shell's and the voice helper's own messages (voice,
// user_click, user_took_over, update_status, highlight, live_look, snap, voice_state, screenshot_done, clipboard_done,
// diagnostics, login_item_status, keybind_error...) are in none of them. Kept on purpose, as the page sends them:
// live_hangup (overlay, Esc during a live call), stop_all and mic_pause_toggle (the dashboard's Stop and Pause buttons).
// tour (panel/tour.js, in the panel and the big window): the guided tour's start, step, close, try and catalog.

/// desktop.html: jarvis/host.js, and through it ink.js, agent-home.js and voice-out.js (player).
const OVERLAY: &[&str] = &[
    "agent_answer", "agent_dismiss", "agent_folder", "agent_open", "agent_stop", "answer", "auto_listen", "card_image",
    "draw_done", "draw_started", "draw_wait_done", "forget_undo", "ink_action", "ink_cleared", "ink_closed", "ink_pinned",
    "list_card", "list_toggle", "listen_cancel", "live_hangup", "menu", "open_link", "player", "quiz_done", "reply_said",
    "see_memory", "ui_ready",
];

/// panel/panel.js (panel_fishkey, panel_geminikey and panel_elevenlabskey: `panel_${tts}key`).
const PANEL: &[&str] = &[
    "copy_bind", "copy_problem", "dashboard", "menu", "open_link", "panel_elevenlabskey", "panel_fishkey",
    "panel_geminikey", "panel_key", "panel_local_add", "panel_open", "secondbrain", "tour",
];

/// dashboard/dashboard.js (its review cards answer through it too).
const DASHBOARD: &[&str] = &[
    "answer", "assistant_get", "assistant_preview", "assistant_save", "bridge_clear", "bridge_forget", "bridge_get",
    "bridge_save", "bridge_toggle", "chat_send", "composio_key_remove", "composio_key_set", "connection_connect",
    "connection_refresh", "connection_toggle", "connections_get", "dashboard", "file_ask", "file_cancel", "file_chunk",
    "file_delete", "file_done", "files_get", "fix", "flow_approve", "flow_delete", "flow_edit", "flow_pause",
    "flow_plan", "flow_resume", "flow_run", "flows_get", "forget_undo", "history_list", "history_open",
    "history_remove", "history_retention", "home_get", "mic_pause_toggle", "open_link", "see_memory", "stats_reset",
    "stop_all", "talk", "tour",
];

/// onboarding/onboarding.js (ob_autolisten, ob_wake and ob_lite from its switches, ob_fishkey and ob_geminikey from TTS).
const ONBOARDING: &[&str] = &[
    "answer", "chat_answer", "chat_forget", "chat_skip", "chat_start", "cli", "copy_bind", "copy_problem", "ob_apikey",
    "ob_autolisten", "ob_brain", "ob_done", "ob_files", "ob_fishkey", "ob_geminikey", "ob_geminivoice", "ob_hello",
    "ob_lang", "ob_lite", "ob_livevoice", "ob_login", "ob_login_cancel", "ob_look", "ob_replies", "ob_showcase",
    "ob_showcase_stop", "ob_showcase_warm", "ob_size", "ob_step", "ob_studiocheck", "ob_studiovoice", "ob_tts",
    "ob_voice_model", "ob_voicemode", "ob_wake", "open_link", "set_actions", "set_keys", "set_login",
];

fn allowlist(kind: &str) -> &'static [&'static str] {
    match kind {
        "overlay" => OVERLAY,
        "panel" => PANEL,
        "dashboard" => DASHBOARD,
        "onboarding" => ONBOARDING,
        _ => &[],
    }
}

/// May a window of this kind send this message type?
pub(crate) fn may_send(kind: &str, ty: &str) -> bool {
    allowlist(kind).contains(&ty)
}

/// The shell's own `dashboard` message (dashboard.rs on_message): the panel's expand, the big window's open and collapse.
pub(crate) fn dashboard_action_ok(kind: &str, action: Option<&str>) -> bool {
    matches!((kind, action), ("panel", Some("expand")) | ("dashboard", Some("open" | "collapse")))
}

/// A page of the app itself: tauri://localhost (macOS, Linux) or http(s)://tauri.localhost (Windows).
pub(crate) fn app_origin(scheme: &str, host: Option<&str>) -> bool {
    matches!((scheme, host), ("tauri", Some("localhost")) | ("http" | "https", Some("tauri.localhost")))
}

/// MAJOR.MINOR.PATCH, an optional leading v, an optional -pre-release and +build. None: not a plain version.
fn core_version(v: &str) -> Option<([u64; 3], bool)> {
    let v = v.trim().trim_start_matches('v');
    let v = v.split('+').next()?;
    let (core, pre) = match v.split_once('-') {
        Some((c, p)) if !p.is_empty() => (c, true),
        Some(_) => return None,
        None => (v, false),
    };
    let mut n = [0u64; 3];
    let mut parts = core.split('.');
    for slot in &mut n {
        let p = parts.next()?;
        if p.is_empty() || !p.bytes().all(|b| b.is_ascii_digit()) || (p.len() > 1 && p.starts_with('0')) {
            return None;
        }
        *slot = p.parse().ok()?;
    }
    parts.next().is_none().then_some((n, pre))
}

/// An update is only ever to a newer version than the installed one: an equal, older or unreadable one is refused.
/// Same order as semver, except that two pre-releases of the same version are never taken (refused, to be safe).
pub(crate) fn is_newer(installed: &str, offered: &str) -> bool {
    let (Some((cur, cur_pre)), Some((new, new_pre))) = (core_version(installed), core_version(offered)) else {
        return false;
    };
    match new.cmp(&cur) {
        std::cmp::Ordering::Greater => true,
        std::cmp::Ordering::Less => false,
        // 1.2.0 is newer than 1.2.0-beta; the same plain version is not.
        std::cmp::Ordering::Equal => cur_pre && !new_pre,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn labels_map_to_their_window_kind_and_anything_else_to_none() {
        assert_eq!(window_kind("dashboard"), Some("dashboard"));
        assert_eq!(window_kind("panel"), Some("panel"));
        assert_eq!(window_kind("onboarding"), Some("onboarding"));
        assert_eq!(window_kind("overlay-3-0"), Some("overlay"));
        for other in ["", "main", "Panel", "overlay", "xoverlay-1-0", "dashboard2"] {
            assert_eq!(window_kind(other), None, "{other}");
        }
    }

    #[test]
    fn each_kind_sends_only_its_own_types() {
        assert!(may_send("overlay", "answer") && may_send("overlay", "ink_closed") && may_send("overlay", "live_hangup"));
        assert!(may_send("dashboard", "flow_approve") && may_send("dashboard", "stop_all") && may_send("dashboard", "dashboard"));
        assert!(may_send("panel", "panel_elevenlabskey") && !may_send("overlay", "panel_elevenlabskey"));
        assert!(may_send("panel", "panel_geminikey") && may_send("panel", "dashboard"));
        assert!(may_send("onboarding", "ob_hello") && may_send("onboarding", "set_actions"));
        assert!(!may_send("overlay", "flow_approve") && !may_send("panel", "flow_run") && !may_send("onboarding", "bridge_toggle"));
        assert!(!may_send("overlay", "ob_hello") && !may_send("dashboard", "ob_hello") && !may_send("panel", "set_actions"));
        assert!(!may_send("panel", "answer"), "the panel shows no review card");
        assert!(!may_send("nobody", "answer") && !may_send("", "menu"));
        for ty in ["forget_undo", "see_memory"] {
            assert!(may_send("overlay", ty) && may_send("dashboard", ty) && !may_send("panel", ty), "{ty}");
        }
    }

    #[test]
    fn a_link_opens_from_every_page_that_shows_one() {
        // The big window's: in a reply or a flow's result, on a click. The sidecar opens only http and https from there.
        for kind in ["overlay", "panel", "dashboard", "onboarding"] {
            assert!(may_send(kind, "open_link"), "{kind}");
        }
        assert!(!may_send("nobody", "open_link") && !may_send("dashboard", "open_url") && !may_send("dashboard", "menu"));
    }

    #[test]
    fn the_guided_tour_speaks_from_the_panel_and_the_big_window_only() {
        assert!(may_send("panel", "tour") && may_send("dashboard", "tour"));
        assert!(!may_send("overlay", "tour") && !may_send("onboarding", "tour") && !may_send("nobody", "tour"));
        // The sidecar's word to the shell, never a page's.
        for kind in ["overlay", "panel", "dashboard", "onboarding"] {
            assert!(!may_send(kind, "tour_active"), "{kind}");
        }
    }

    #[test]
    fn shell_and_voice_types_are_never_sent_from_a_page() {
        let shell_only = [
            "voice", "user_click", "user_took_over", "update_status", "highlight", "live_look", "live_open", "live_pcm",
            "live_toggle", "live_cancel", "live_wake", "snap", "voice_state", "voice_ready", "voice_error", "voice_lang",
            "voice_gone", "voice_mics", "screenshot_done", "clipboard_done", "diagnostics", "login_item_status", "keybind_error",
            "panel_closed", "ob_closed", "notch_screen", "system_sleep", "write_tap", "show_list", "update", "quit",
        ];
        for kind in ["overlay", "panel", "dashboard", "onboarding"] {
            for ty in shell_only {
                assert!(!may_send(kind, ty), "{kind} {ty}");
            }
        }
        // Only the dashboard's own buttons.
        for kind in ["overlay", "panel", "onboarding"] {
            assert!(!may_send(kind, "stop_all") && !may_send(kind, "mic_pause_toggle"), "{kind}");
        }
    }

    #[test]
    fn lists_have_no_duplicates() {
        for kind in ["overlay", "panel", "dashboard", "onboarding"] {
            let l = allowlist(kind);
            let mut s = l.to_vec();
            s.sort_unstable();
            s.dedup();
            assert_eq!(s.len(), l.len(), "{kind}");
        }
    }

    #[test]
    fn dashboard_actions_by_kind() {
        assert!(dashboard_action_ok("panel", Some("expand")));
        assert!(dashboard_action_ok("dashboard", Some("open")) && dashboard_action_ok("dashboard", Some("collapse")));
        assert!(!dashboard_action_ok("panel", Some("collapse")) && !dashboard_action_ok("dashboard", Some("expand")));
        assert!(!dashboard_action_ok("overlay", Some("expand")) && !dashboard_action_ok("onboarding", Some("open")));
        assert!(!dashboard_action_ok("dashboard", None));
    }

    #[test]
    fn only_the_apps_own_origin_is_navigable() {
        assert!(app_origin("tauri", Some("localhost")));
        assert!(app_origin("http", Some("tauri.localhost")) && app_origin("https", Some("tauri.localhost")));
        assert!(!app_origin("https", Some("example.com")) && !app_origin("http", Some("localhost")));
        assert!(!app_origin("tauri", Some("evil")) && !app_origin("file", None) && !app_origin("data", None));
        assert!(!app_origin("https", Some("tauri.localhost.evil.com")) && !app_origin("about", None));
    }

    #[test]
    fn updates_go_only_to_a_newer_version() {
        assert!(is_newer("1.0.0", "1.0.1") && is_newer("1.0.0", "1.1.0") && is_newer("1.9.9", "2.0.0"));
        assert!(is_newer("1.0.0", "v1.0.1") && is_newer("1.2.0", "1.10.0"), "numeric, not text order");
        assert!(is_newer("1.0.0-beta.1", "1.0.0") && is_newer("1.0.0", "1.1.0-rc.1"));
        assert!(!is_newer("1.0.0", "1.0.0") && !is_newer("1.0.0", "v1.0.0") && !is_newer("1.0.0", "1.0.0+build.7"));
        assert!(!is_newer("1.2.0", "1.1.9") && !is_newer("2.0.0", "1.99.99") && !is_newer("1.0.0", "1.0.0-rc.1"));
        assert!(!is_newer("1.0.0-beta.1", "1.0.0-beta.2"), "pre-releases of one version: refused");
        for bad in ["", "1", "1.0", "1.0.0.0", "1.x.0", "01.0.0", "1.0.0-", "-1.0.0", "1..0", " ", "latest"] {
            assert!(!is_newer("1.0.0", bad), "{bad}");
        }
        assert!(!is_newer("garbage", "9.9.9"), "unknown installed version: refused");
    }
}
