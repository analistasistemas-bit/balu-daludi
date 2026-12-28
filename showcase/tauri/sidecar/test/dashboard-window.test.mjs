// The big window (v2.0 parts 1 and 2): the panel's Expand opens it (src-tauri/src/dashboard.rs), its Collapse closes it
// and brings the compact panel back, closing it never quits the app, it comes back where it was (kept in the app's
// config folder, kept on a visible screen), it gets every panel message as window.__dashboard (the same state), the
// last state at once when it opens, and the build ships its files. The geometry itself is tested in Rust (cargo test).
// Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (p) => fs.readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8').replace(/\r\n/g, '\n'); // LF lines, also from a Windows checkout
const exists = (p) => fs.existsSync(fileURLToPath(new URL(p, import.meta.url)));
const main = read('../../src-tauri/src/main.rs'), rs = read('../../src-tauri/src/dashboard.rs');
const build = read('../../build.sh'), buildRs = read('../../src-tauri/build.rs');
const html = read('../../../panel/index.html'), js = read('../../../panel/panel.js'), css = read('../../../panel/panel.css');
const dash = read('../../../dashboard/dashboard.js');
const body = (src, sig) => {
  const i = src.indexOf(sig);
  assert.ok(i >= 0, `${sig} found`);
  const j = src.indexOf('\n}\n', i);
  return src.slice(i, j);
};

// ---------- the window ----------
assert.match(main, /^mod dashboard;$/m, 'main.rs has the dashboard module');
assert.match(rs, /const DASHBOARD_LABEL: &str = "dashboard";/);
assert.match(rs, /WebviewWindowBuilder::new\(app, DASHBOARD_LABEL, WebviewUrl::App\("dashboard\/index\.html"\.into\(\)\)\)/, 'it loads dashboard/index.html');
assert.match(rs, /\.min_inner_size\(MIN_W\.min\(w\), MIN_H\.min\(h\)\)/, 'a minimum size');
assert.match(rs, /\.resizable\(true\)/);
assert.match(rs, /\.initialization_script\(app_name_js\(\)\)/, 'the app name and language, like the other windows');
assert.match(rs, /DEFAULT_W: f64 = 1200\.0;[\s\S]*DEFAULT_H: f64 = 760\.0;[\s\S]*MIN_W: f64 = 960\.0;[\s\S]*MIN_H: f64 = 620\.0;/);
// The page calls sidecar_send. No capability file limits the app's own commands to some windows: if one is added, it
// must name the dashboard too.
const caps = '../../src-tauri/capabilities/';
if (exists(caps)) {
  const all = fs.readdirSync(fileURLToPath(new URL(caps, import.meta.url))).map((f) => read(caps + f)).join('\n');
  assert.match(all, /"dashboard"/, 'a capability covers the dashboard window');
} else {
  assert.doesNotMatch(buildRs, /app_manifest|AppManifest/, 'no app manifest restricting commands: every window may invoke sidecar_send');
}
assert.match(main, /generate_handler!\[[^\]]*\bsidecar_send\b/);

// ---------- open, collapse, close ----------
const send = body(main, 'fn sidecar_send(');
assert.match(send, /ty == "dashboard"[\s\S]*guard::dashboard_action_ok\([\s\S]*dashboard::on_message\(&app, &msg\)[\s\S]*return;/, "the 'dashboard' messages stay in the shell, only the actions that window may ask for");
assert.match(send, /guard::may_send\(kind, ty\)/, 'each window sends only its own message types');
const onMsg = body(rs, 'pub(crate) fn on_message(');
assert.match(onMsg, /Some\("expand"\) => \{\s*show_dashboard\(app\);\s*hide_panel\(app, "expand"\);/, 'Expand opens it and the panel steps aside');
assert.match(onMsg, /Some\("collapse"\) => \{[\s\S]*show_panel\(app, None, false\);[\s\S]*save_geometry\(app\);[\s\S]*w\.close\(\)/, 'Collapse: the panel, then the window closes');
assert.ok(onMsg.indexOf('show_panel(') < onMsg.indexOf('w.close()'), 'the panel is up before the close is handled');
assert.match(onMsg, /Some\("open"\) => \{[\s\S]*LAST_STATE[\s\S]*Some\(m\) => eval\(app, &m\)[\s\S]*None => to_sidecar\(app, &json!\(\{ "type": "panel_open" \}\)\)/, 'the page loaded: the last state at once, else ask for it');
assert.match(dash, /const COLLAPSE = \{ type: 'dashboard', action: 'collapse' \};/);
assert.match(dash, /send\(\{ type: 'dashboard', action: 'open' \}\);/);
// Closing it: the app runs on (the last window closing doesn't exit) and the sidecar stops sending only with the panel
// down too. Its place is kept on the way out.
assert.match(main, /RunEvent::ExitRequested \{ code: None, api, \.\. \} = &e \{\s*api\.prevent_exit\(\);/, 'no window left is not a quit');
const closed = body(rs, 'fn closed(');
assert.match(closed, /DASHBOARD_OPEN\.store\(false/);
assert.match(closed, /if !panel_up\(app\) \{\s*to_sidecar\(app, &json!\(\{ "type": "panel_closed", "why": "dashboard" \}\)\);/);
assert.doesNotMatch(rs, /\.exit\(|stop_voice|micpause|"quit"/, 'nothing here quits or stops listening');
assert.match(rs, /WindowEvent::CloseRequested \{ \.\. \} => save_geometry\(&app2\)/);
assert.match(rs, /WindowEvent::Destroyed => closed\(&app2\)/);
assert.match(main, /dashboard::save_geometry\(app\);/, 'kept when the app quits with it open');
// The panel closing while it's open doesn't stop the state.
assert.match(body(main, 'pub(crate) fn hide_panel('), /if !dashboard::dashboard_up\(\) \{\s*to_sidecar\(&app, &json!\(\{ "type": "panel_closed", "why": why \}\)\);/);
// The pause hotkey stays native and untouched.
assert.match(main, /set_hotkey\(3, "Control\+Alt\+KeyM"\)/);

// ---------- the same state in both ----------
const toPanel = body(main, 'fn to_panel(');
assert.match(toPanel, /window\.__panel&&__panel\(\{msg\}\)/);
assert.match(toPanel, /dashboard::on_panel_msg\(app, msg\);/, 'every panel message goes to the big window too');
assert.match(rs, /window\.__dashboard&&__dashboard\(\{msg\}\)/);
assert.match(body(rs, 'pub(crate) fn on_panel_msg('), /Some\("state"\)[\s\S]*\*LAST_STATE\.lock\(\)\.unwrap\(\) = Some\(kept\);/, 'the last state is kept for a replay');
assert.match(main, /Some\("status"\) \{\s*dashboard::on_status\(app, m\);/, 'the live status chip too');
assert.match(body(rs, 'pub(crate) fn show_dashboard('), /to_sidecar\(app, &json!\(\{ "type": "panel_open" \}\)\)/, 'opening it has the sidecar send the state');
assert.match(dash, /window\.__dashboard = \(m\) => \{[\s\S]*m\?\.kind === 'state' && m\.state[\s\S]*m\?\.kind === 'status'/, 'the page reads the same shapes');

// ---------- size and place, kept and on a visible screen ----------
assert.match(rs, /app_config_dir\(\)\.ok\(\)\.map\(\|d\| d\.join\(GEOMETRY_FILE\)\)/, 'kept in the app config folder');
assert.match(rs, /const GEOMETRY_FILE: &str = "dashboard-window\.json";/);
assert.match(rs, /let \(w, h, at\) = place\(load_geometry\(app\), &screens\(app\)\);/);
assert.match(rs, /\.clamp\(s\.x, s\.x \+ s\.w - w\)[\s\S]*\.clamp\(s\.y, s\.y \+ s\.h - h\)/, 'moved fully onto its screen');
assert.match(rs, /m\.work_area\(\)/, 'the usable area (no menu bar, no Dock)');
assert.match(rs, /#\[test\]\s*fn a_saved_place_comes_back_kept_on_a_visible_screen/, 'Rust tests the clamping');

// ---------- the Expand button ----------
assert.match(html, /<button class="px btn ghost mini" type="button" id="head-expand" aria-label="Open the big window" title="Open the big window">[\s\S]*?<span>Expand<\/span><\/button>/);
assert.ok(html.indexOf('id="title"') < html.indexOf('id="head-expand"') && html.indexOf('id="head-expand"') < html.indexOf('id="brand"'), 'after the name, before the logo and Quit');
assert.match(js, /\$\('head-expand'\)\.addEventListener\('click', \(\) => send\(\{ type: 'dashboard', action: 'expand' \}\)\);/);
assert.match(css, /#head-expand \{ flex: none; margin-inline-start: auto;[^}]*\}/, "it doesn't shrink, and goes to the end with the logo");
assert.match(css, /#head-expand \+ \.brand \{ margin-inline-start: 0; \}/);
assert.doesNotMatch(css, /#head-expand span \{ display: none; \}/, 'its word always shows, an update or not (side-update.test.mjs measures the row)');

// ---------- Pause / Resume listening ----------
// The big window's button sends the same toggle as the pause shortcut (voice.rs). The shell passes the types each
// window may send (guard.rs) on to the sidecar, tagged with the window they came from.
assert.match(dash, /const MIC_PAUSE = \{ type: 'mic_pause_toggle', via: 'dashboard' \};/);
assert.match(read('../../src-tauri/src/guard.rs'), /"mic_pause_toggle"/, 'the dashboard may send the pause toggle');
assert.match(body(main, 'fn sidecar_send('), /m\.insert\("from"\.into\(\), json!\(kind\)\);\s*to_sidecar\(&app, &msg\);/, 'the allowed rest goes to the sidecar, tagged with its window');

// ---------- packaging ----------
assert.match(build, /^cp -R \.\.\/jarvis \.\.\/i18n \.\.\/onboarding \.\.\/panel \.\.\/brand \.\.\/dashboard dist\/$/m, 'the build copies the dashboard');
for (const f of ['index.html', 'dashboard.js', 'dashboard.css']) assert.ok(exists(`../../../dashboard/${f}`), `dashboard/${f}`);

console.log('dashboard-window: ok');
