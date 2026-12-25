import assert from 'node:assert/strict';
import { aboutJarvis } from '../about.mjs';
import { plain } from '../appmap.mjs';

// What about_jarvis says of the app: what things are, in each system's own way, and only the features this copy has.
const base = { name: 'Balu', looks: ['Balu', 'GlayOS', 'Sarah'], mac: false, linux: false, snap: false, pointer: false, voice: false, hotkeys: false };
const mac = aboutJarvis({ ...base, mac: true, snap: true, pointer: true, voice: true, hotkeys: true, wake: true });
const win = aboutJarvis(base);
const linux = aboutJarvis({ ...base, linux: true, voice: true, wake: true });
const updating = aboutJarvis({ ...base, updates: true });
assert.match(mac, /lives in the menu bar at the top of the screen/);
assert.match(mac, /Look: Balu, GlayOS or Sarah/);
assert.match(mac, /they say "Hey Balu", or "Ei Balu" in Portuguese/);
assert.match(mac, /the mic stays open while it is on[^\n]*pause by itself after a quiet while, but only with the wake word off\./, 'silence takes the wake word from nobody');
assert.match(win, /bottom right of the taskbar/);
assert.ok(!/wake word|talk keys|arrow pointer/i.test(win), 'features this copy lacks are left out');
assert.match(linux, /AppIndicator extension/);
assert.match(linux, /updates are off in this build/);
assert.match(linux, /"Hey Balu"/, 'the wake word on Windows and Linux too (#97)');
assert.match(mac, /kept in the Keychain/);
assert.match(win, /kept in the Windows key store/);
assert.match(linux, /kept in their keyring/);
assert.match(updating, /only their click downloads it, checks its signature, installs it and restarts; nothing installs on its own/);
assert.ok(!/automatic updates|every 6 hours|updates are off/.test(updating));
for (const t of [mac, win, linux, updating]) {
  // The four services that read aloud (ElevenLabs was missing), and what each one costs them.
  assert.match(t, /Four services[^\n]*Fish Audio[^\n]*Gemini[^\n]*ElevenLabs[^\n]*VoiceStudio/);
  // Help is Save diagnostics and the file sent to whoever is helping; no issue tracker or downloads of the original,
  // whose credit stays.
  assert.match(t, /use Save diagnostics[^]*send to whoever is helping them/);
  assert.ok(!/github\.com|issues/.test(t), 'no links to the original project for help or downloads');
  assert.match(t, /based on Jarvis v0\.2\.12 by EricTechPro \(AGPL-3\.0\)/);
  assert.match(t, /schedule_job/);
  assert.ok(!/\$\{|undefined/.test(t), 'every part is filled in');

  // Nothing about WHERE: the hand-written manual had 25 wrong names and places. No page, tab, button or path in it; the
  // places come from the map read off the screens (i18n/app-map.js).
  const own = t.replace(/skills\.sh page/g, '');
  assert.doesNotMatch(own, / > |→|›|\b(pages?|tabs?|sidebar|header|footer|buttons?|switch|settings pages?|on the right|at the end|below|under it)\b/i, 'no place written by hand');
  assert.match(t, /never where they are[^\n]*looked up[^\n]*never name a place from memory/);
  const said = plain(own);
  for (const p of globalThis.BALU_APP_MAP.places) for (const path of [p.en, p.pt]) if (path.includes(' > ')) assert.ok(!said.includes(plain(path)), `the path of ${p.key}`);
  for (const old of ['New Conversation', 'Subagents', 'Hybrid models', 'If a limit is reached', 'Use backup models', 'Set all jobs to one model', 'Allow File Edits & Commands', 'Show Logs', 'Raw evidence', 'Context (wiki)']) assert.ok(!t.includes(old), `${old}: not a name of the app any more`);
  assert.doesNotMatch(t, /\bin (General|Speaking|Listening|Abilities|Model|Appearance|Shortcuts|Home|Settings)\b/);
}
console.log('about tests: passed');
