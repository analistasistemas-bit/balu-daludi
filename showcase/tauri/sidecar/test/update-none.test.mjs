// No release published yet is "no update", never a failure: main.rs maps tauri-plugin-updater's ReleaseNotFound
// (no latest.json at the feed) to update_status "none" with a log line, and the real sidekick.mjs, spawned with a
// temp HOME and driven over stdin, says "You're up to date" on a manual check and nothing on a background one.
// Real errors keep their path: shown on a manual check, silent in the background. No network. Run: npm test
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// ---- main.rs: ReleaseNotFound goes the Ok(None) way
const rs = fs.readFileSync(fileURLToPath(new URL('../../src-tauri/src/main.rs', import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const start = rs.indexOf('fn update(app: &AppHandle, install: bool)');
assert.ok(start >= 0, 'main.rs has update()');
const body = rs.slice(start, rs.indexOf('\nfn ', start + 1));
const arm = body.match(/Err\(tauri_plugin_updater::Error::ReleaseNotFound\)\s*=>\s*\{([^}]*)\}/);
assert.ok(arm, 'update() has an arm for Error::ReleaseNotFound');
assert.match(arm[1], /status\("none",/, 'ReleaseNotFound sends state "none"');
assert.doesNotMatch(arm[1], /"error"/, 'and not "error"');
assert.match(arm[1], /eprintln!\("update check: no release published yet"\)/, 'with a log line');
assert.ok(body.indexOf('ReleaseNotFound') < body.lastIndexOf('Err(e) => status("error"'), 'it comes before the catch-all error arm');
assert.match(body, /Ok\(None\) => status\("none", json!\(\{\}\)\)/, 'Ok(None) is still "none"');
assert.match(body, /Err\(e\) => status\("error", json!\(\{ "error": e\.to_string\(\) \}\)\)/, 'other errors still send "error"');
// The variant name is the one in the locked plugin version (src/error.rs of tauri-plugin-updater 2.14.1).
const lock = fs.readFileSync(fileURLToPath(new URL('../../src-tauri/Cargo.lock', import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
assert.match(lock, /name = "tauri-plugin-updater"\nversion = "2\.14\.1"/, 'tauri-plugin-updater 2.14.1 is the one locked');

// ---- sidekick.mjs: what "none" and "error" look like
const SIDEKICK = fileURLToPath(new URL('../sidekick.mjs', import.meta.url));
const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-update-none-')));
const env = { ...process.env, HOME: home, USERPROFILE: home, JARVIS_DATA_DIR: path.join(home, 'data'), JARVIS_LANG: 'en' };
for (const k of Object.keys(env)) if (/_API_KEY$|^JARVIS_HANDS$|^JARVIS_AGENT$|^JARVIS_UPDATES$/.test(k)) delete env[k];
const child = spawn(process.execPath, [SIDEKICK], { env, stdio: ['pipe', 'pipe', 'pipe'] });
const out = [], waiters = [];
let buf = '', err = '';
child.stderr.on('data', (d) => { err += d; });
child.stdout.on('data', (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i); buf = buf.slice(i + 1);
    let m; try { m = JSON.parse(line); } catch { continue; }
    out.push(m);
    for (const w of [...waiters]) if (w.pred(m)) { waiters.splice(waiters.indexOf(w), 1); w.res(m); }
  }
});
const next = (pred, what, from = out.length, ms = 15000) => {
  const seen = out.slice(from).find(pred);
  if (seen) return Promise.resolve(seen);
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error(`timed out waiting for ${what}\nstderr:\n${err.slice(-2000)}`)), ms);
    waiters.push({ pred, res: (m) => { clearTimeout(t); res(m); } });
  });
};
const send = (m) => child.stdin.write(`${JSON.stringify(m)}\n`);
const settle = (ms) => new Promise((r) => setTimeout(r, ms));
const isSay = (m) => m.type === 'ui' && m.msg?.kind === 'say';
const ERROR_TEXT = /grab it from github\.com|couldn't|could not|failed|error/i;
// One manual check ("Check for updates" in the menu): the app is asked, answers with `status`.
async function manual(status) {
  const from = out.length;
  send({ type: 'menu', id: 'update' });
  await next((m) => m.type === 'update' && m.install === false, 'the update request', from);
  const after = out.length;
  send({ type: 'update_status', ...status });
  return next(isSay, 'what Balu says', after);
}

try {
  await settle(500);

  // Manual check, no release published yet (main.rs sends "none"): up to date, no error words.
  const said = await manual({ state: 'none' });
  assert.match(said.msg.text, /^You're up to date \(.+\)\.$/, `manual "none" says up to date (${said.msg.text})`);
  assert.doesNotMatch(said.msg.text, ERROR_TEXT, 'and nothing that reads as a failure');
  assert.equal(said.msg.mood, 'happy');

  // Background check, "none": silent.
  {
    const from = out.length;
    send({ type: 'update_status', state: 'none' });
    await settle(400);
    assert.equal(out.slice(from).filter(isSay).length, 0, 'a background "none" says nothing');
  }

  // Background check, a real error: still silent (logged only).
  {
    const from = out.length, errFrom = err.length;
    send({ type: 'update_status', state: 'error', error: 'error sending request for url (https://example.invalid/latest.json)' });
    await settle(400);
    assert.equal(out.slice(from).filter(isSay).length, 0, 'a background error says nothing');
    assert.match(err.slice(errFrom), /update check/, 'it is logged instead');
  }

  // Manual check, a real error: shown, as before.
  {
    const s = await manual({ state: 'error', error: 'error sending request for url (https://example.invalid/latest.json)' });
    assert.doesNotMatch(s.msg.text, /up to date/i, 'a manual error is not "up to date"');
    assert.match(s.msg.text, /github\.com\/.+\/releases/, `a manual error points at the releases page (${s.msg.text})`);
    assert.equal(s.msg.mood, 'concerned');
  }

  // And a manual "none" after that is clean again.
  const again = await manual({ state: 'none' });
  assert.match(again.msg.text, /^You're up to date/);
} finally {
  child.stdin.end(); child.kill();
  await new Promise((r) => (child.exitCode != null ? r() : child.once('exit', r)));
  fs.rmSync(home, { recursive: true, force: true });
}

console.log('update-none tests: passed');
