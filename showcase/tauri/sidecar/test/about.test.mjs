import assert from 'node:assert/strict';
import { aboutJarvis } from '../about.mjs';

// The app's manual for about_jarvis: each platform's own wording, and only the features this copy has.
const base = { name: 'Balu', looks: ['Balu', 'GlayOS', 'Sarah'], mac: false, linux: false, snap: false, pointer: false, voice: false, hotkeys: false };
const mac = aboutJarvis({ ...base, mac: true, snap: true, pointer: true, voice: true, hotkeys: true, wake: true });
const win = aboutJarvis(base);
const linux = aboutJarvis({ ...base, linux: true, voice: true, wake: true });
assert.match(mac, /lives in the menu bar at the top of the screen/);
assert.match(mac, /Show Balu, Ask Balu…, Ask About an Area…, Stop, Quit Balu - Daludi\)/);
assert.match(mac, /Look: Balu, GlayOS or Sarah/);
assert.match(mac, /Wake word \(say "Hey Balu", or "Ei Balu" in Portuguese/);
assert.match(mac, /Voice Provider: Fish Audio, Gemini or VoiceStudio/);
assert.match(win, /bottom right of the taskbar/);
assert.ok(!/Ask About an Area|Wake word|Voice Control|Cursor, a little arrow/.test(win), 'features this copy lacks are left out');
assert.match(linux, /AppIndicator extension/);
assert.match(linux, /In-app updates are off in this build/);
assert.match(linux, /Wake word \(say "Hey Balu"/, 'the wake word on Windows and Linux too (#97)');
// The settings pages as the panel names them (Speaking, Listening, Shortcuts, General since the split; Routines is an Abilities tab).
assert.match(mac, /Speaking \(Replies:.*Listening \(Voice Control.*Shortcuts \(.*General \(Sound Effects/);
assert.match(linux, /Shortcuts \(the commands to bind/, 'no global keys there: the commands to bind');
for (const t of [mac, win, linux]) assert.ok(!/Behavior \(|, Voice \(/.test(t), 'no old page names');
// The Model page's local servers (#63, #66): Ollama, LM Studio and any other server, as the panel names them.
assert.match(win, /Model \(.*Ollama and LM Studio, each with Connect or Disconnect.*Another server with Add server.*Its models can see images/);
for (const t of [mac, win, linux]) {
  assert.match(t, /Save Diagnostics/);
  // Help is Save diagnostics (the panel's own button name) and the file sent to whoever is helping; no issue tracker or
  // downloads of the original, whose credit stays.
  assert.match(t, /use Save diagnostics \(in General's Help[^]*send to whoever is helping them/);
  assert.ok(!/github\.com|issues/.test(t), 'no links to the original project for help or downloads');
  assert.match(t, /based on Jarvis v0\.2\.12 by EricTechPro \(AGPL-3\.0\)/);
  assert.match(t, /sidebar of pages, with the Balu version and how updates come \(manual updates\)/);
  assert.ok(!/Updates off|update button/.test(t), 'no update button in the header any more');
  assert.ok(!/\$\{|undefined/.test(t), 'every part is filled in');
}
// Signed in-app updates on (main.rs UPDATES_ENABLED): Balu looks when it opens and with the sidebar's
// Check for updates, and the Update button that takes its place installs only when clicked.
const updating = aboutJarvis({ ...base, updates: true });
assert.match(updating, /sidebar of pages, with the Balu version and the Check for updates button at its bottom/);
assert.match(updating, /In-app updates are on: .*that button becomes Update, with the new version above it/);
assert.match(updating, /looks for a new signed version when it opens and when they click Check for updates \(the button at the bottom of the sidebar, below the pages, or General's Help\)/);
assert.match(updating, /only clicking it downloads it, checks its signature, installs it and restarts; nothing installs on its own/);
assert.ok(!/(checks|looks) for a new signed version on its own/.test(updating), 'no checking on its own');
assert.ok(!/automatic updates|every 6 hours/.test(updating), 'no automatic updates nor a 6-hour schedule');
assert.ok(!/manual updates|updates are off/.test(updating), 'nothing says updates are off');
console.log('about tests: passed');
// Scheduled jobs, skills and connections: one Abilities page with a tab each, and that they're made by asking.
for (const t of [mac, win, linux]) {
  assert.match(t, /Memory: two tabs, What I Remember[^]*and Commitments \(/);
  assert.match(t, /Abilities: three tabs, Skills \(how-tos you learned, each with View[^]*Learn Skills on the General page[^]*Connections \([^]*and Routines \(Morning Briefing/);
  assert.ok(!/, (Routines|Connections) \(/.test(t.slice(t.indexOf('Then the settings pages'))), 'not settings pages any more');
  assert.match(t, /Scheduled Jobs: work a background agent does at set times, made by asking you \(schedule_job\)[^]*Run Now, Pause or Resume, and Remove/);
  assert.match(t, /Connections \(apps and services you use through their MCP servers[^]*only added by asking you[^]*the button Connect an App/);
}
assert.match(mac, /kept in the Keychain\) and Routines/);
assert.match(win, /kept in the Windows key store\) and Routines/);
console.log('about (jobs, skills, connections) tests: passed');
