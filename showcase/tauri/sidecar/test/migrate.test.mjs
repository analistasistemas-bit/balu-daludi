// The folders from before the rename (~/Jarvis-Daludi, ~/.jarvis-daludi) are copied once to the new ones, never moved,
// and a crash halfway doesn't get in the next try's way. Run: HOME=$(mktemp -d) node test/migrate.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { APP_FOLDER, LOGIN_FOLDER } from '../identity.mjs';
import { OLD, copyOnce, migrateFolders } from '../migrate.mjs';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-migrate-'));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
let n = 0;
const newHome = () => { const h = path.join(TMP, `home${n++}`); fs.mkdirSync(h); return h; };
const put = (file, text, mode) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); if (mode != null) fs.chmodSync(file, mode); };
// Every entry under dir: its kind, mode, mtime and bytes (or a link's target).
const snap = (dir) => fs.readdirSync(dir, { recursive: true }).sort().map((f) => {
  const p = path.join(dir, f), st = fs.lstatSync(p);
  const what = st.isSymbolicLink() ? `-> ${fs.readlinkSync(p)}` : st.isFile() ? fs.readFileSync(p, 'utf8') : 'dir';
  return `${f} ${(st.mode & 0o777).toString(8)} ${st.isSymbolicLink() ? '' : Math.round(st.mtimeMs)} ${what}`;
});
const quiet = { log: () => {} };

assert.notEqual(OLD.folder, APP_FOLDER); assert.notEqual(OLD.login, LOGIN_FOLDER);

// Only the old ones there: both copied, files, modes, times and links as they were, and the old ones untouched.
{
  const home = newHome(), old = path.join(home, OLD.folder), oldLogin = path.join(home, OLD.login);
  put(path.join(old, 'Data', 'settings.json'), '{"onboarded":true}');
  put(path.join(old, 'Data', 'memory.json'), '{"facts":[]}', 0o600);
  put(path.join(old, 'Agents', 'a1', 'run.sh'), '#!/bin/sh\n', 0o755);
  put(path.join(oldLogin, 'auth.json'), '{"x":{}}', 0o600);
  const past = new Date('2025-03-04T05:06:07Z');
  fs.utimesSync(path.join(old, 'Data', 'settings.json'), past, past);
  fs.symlinkSync('Data/settings.json', path.join(old, 'settings-link'));
  fs.symlinkSync(path.join(home, 'elsewhere'), path.join(old, 'dangling')); // a link to nothing is still copied as a link
  fs.utimesSync(path.join(old, 'Agents'), past, past);
  const before = { data: snap(old), login: snap(oldLogin) };
  const logged = [];
  const done = migrateFolders({ base: home, home, log: (s) => logged.push(s) });
  assert.deepEqual(done, { 'data folder': 'copied', 'sign-in folder': 'copied' });
  assert.deepEqual(snap(path.join(home, APP_FOLDER)), before.data, 'the copy is the same, modes, times and links included');
  assert.deepEqual(snap(path.join(home, LOGIN_FOLDER)), before.login);
  // As it was written: on Windows Node turns a link target's / into \ (Data\settings.json), and the copy keeps that.
  assert.equal(fs.readlinkSync(path.join(home, APP_FOLDER, 'settings-link')), path.join('Data', 'settings.json'), 'a link stays a link, as it was written');
  assert.deepEqual({ data: snap(old), login: snap(oldLogin) }, before, 'the old ones keep every file, byte and time');
  assert.deepEqual(logged, ['migrate: copied data folder', 'migrate: copied sign-in folder']);
  assert.ok(logged.every((l) => !l.includes(home) && !l.includes(os.homedir())), 'no paths in the log');
  assert.deepEqual(fs.readdirSync(home).sort(), [OLD.login, LOGIN_FOLDER, OLD.folder, APP_FOLDER].sort(), 'no temporary copy left');
  // Once only: later changes in the new folder stay, and the old one isn't read again.
  fs.writeFileSync(path.join(home, APP_FOLDER, 'Data', 'settings.json'), '{"onboarded":false}');
  assert.deepEqual(migrateFolders({ base: home, home, ...quiet }), { 'data folder': 'exists', 'sign-in folder': 'exists' });
  assert.equal(fs.readFileSync(path.join(home, APP_FOLDER, 'Data', 'settings.json'), 'utf8'), '{"onboarded":false}');
}

// The new one already there: nothing copied into it or changed in either.
{
  const home = newHome();
  put(path.join(home, OLD.folder, 'Data', 'settings.json'), '{"old":true}');
  put(path.join(home, APP_FOLDER, 'Data', 'settings.json'), '{"new":true}');
  const before = snap(home);
  assert.deepEqual(migrateFolders({ base: home, home, ...quiet }), { 'data folder': 'exists', 'sign-in folder': 'none' });
  assert.deepEqual(snap(home), before);
  // Even an empty one (or a file of that name): it's never replaced.
  const h2 = newHome();
  put(path.join(h2, OLD.login, 'auth.json'), '{}');
  fs.writeFileSync(path.join(h2, LOGIN_FOLDER), '');
  assert.equal(copyOnce(path.join(h2, OLD.login), path.join(h2, LOGIN_FOLDER)), 'exists');
  assert.ok(fs.statSync(path.join(h2, LOGIN_FOLDER)).isFile());
}

// Neither there: nothing made.
{
  const home = newHome();
  assert.deepEqual(migrateFolders({ base: home, home, ...quiet }), { 'data folder': 'none', 'sign-in folder': 'none' });
  assert.deepEqual(fs.readdirSync(home), []);
  // An old name that's a file, not a folder: nothing to copy.
  fs.writeFileSync(path.join(home, OLD.folder), 'x');
  assert.equal(copyOnce(path.join(home, OLD.folder), path.join(home, APP_FOLDER)), 'none');
  assert.ok(!fs.existsSync(path.join(home, APP_FOLDER)));
}

// JARVIS_DATA_DIR: the data folder is copied there, the sign-in folder still in the home folder.
{
  const home = newHome(), base = path.join(home, 'data');
  put(path.join(base, OLD.folder, 'Data', 'settings.json'), '{}');
  put(path.join(home, OLD.login, 'auth.json'), '{}');
  assert.deepEqual(migrateFolders({ base, home, ...quiet }), { 'data folder': 'copied', 'sign-in folder': 'copied' });
  assert.ok(fs.existsSync(path.join(base, APP_FOLDER, 'Data', 'settings.json')) && fs.existsSync(path.join(home, LOGIN_FOLDER, 'auth.json')));
}

// The old folder is a link to the real one: its contents are copied, so the new one never writes into the old one.
{
  const home = newHome(), real = path.join(home, 'real');
  put(path.join(real, 'Data', 'settings.json'), '{}');
  fs.symlinkSync(real, path.join(home, OLD.folder));
  assert.equal(copyOnce(path.join(home, OLD.folder), path.join(home, APP_FOLDER)), 'copied');
  assert.ok(!fs.lstatSync(path.join(home, APP_FOLDER)).isSymbolicLink() && fs.existsSync(path.join(home, APP_FOLDER, 'Data', 'settings.json')));
}

// A crash halfway: the temporary copy it left (its process gone) doesn't stop the next run, and is cleared.
{
  const home = newHome();
  put(path.join(home, OLD.folder, 'Data', 'settings.json'), '{"onboarded":true}');
  const dead = 2 ** 22 + 12345; // above any pid_max: never a live process
  put(path.join(home, `${APP_FOLDER}.migrating-${dead}`, 'Data', 'half.json'), '{');
  put(path.join(home, `${APP_FOLDER}.migrating-${process.pid}`, 'stale'), 'x'); // even one with this process' number
  assert.equal(migrateFolders({ base: home, home, ...quiet })['data folder'], 'copied');
  assert.deepEqual(fs.readdirSync(path.join(home, APP_FOLDER), { recursive: true }).sort(), ['Data', path.join('Data', 'settings.json')]);
  assert.deepEqual(fs.readdirSync(home).sort(), [OLD.folder, APP_FOLDER].sort(), 'the leftovers are gone');
}

// A copy that fails (a file it can't read): logged without paths, nothing half made, the old one kept, and no crash.
// Not on Windows: it has no POSIX read bit (chmod only toggles read-only), so the file stays readable. Nor as root.
if (process.platform !== 'win32' && process.getuid?.() !== 0) {
  const home = newHome(), old = path.join(home, OLD.folder);
  put(path.join(old, 'Data', 'settings.json'), '{}');
  put(path.join(old, 'Data', 'locked.json'), '{}', 0o000);
  const logged = [];
  assert.equal(migrateFolders({ base: home, home, log: (s) => logged.push(s) })['data folder'], 'failed');
  assert.match(logged[0], /^migrate: couldn't copy data folder \(EACCES\); starting with an empty one$/);
  assert.deepEqual(fs.readdirSync(home), [OLD.folder], 'no half copy, no temporary one');
  assert.ok(fs.existsSync(path.join(old, 'Data', 'settings.json')));
  fs.chmodSync(path.join(old, 'Data', 'locked.json'), 0o600); // once it can be read, the next run copies it
  assert.equal(migrateFolders({ base: home, home, ...quiet })['data folder'], 'copied');
}

// The real sidecar's first import (datadir.mjs) copies them, before anything else reads or makes the folders.
{
  const home = newHome();
  put(path.join(home, OLD.folder, 'Data', 'settings.json'), '{"onboarded":true}');
  put(path.join(home, OLD.login, 'auth.json'), '{}');
  const { spawnSync } = await import('node:child_process');
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  delete env.JARVIS_DATA_DIR;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `const d = await import(${JSON.stringify(new URL('../datadir.mjs', import.meta.url).href)}); console.log(d.CONFIG_PATH)`], { env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), path.join(home, APP_FOLDER, 'Data', 'settings.json'));
  assert.equal(fs.readFileSync(r.stdout.trim(), 'utf8'), '{"onboarded":true}');
  assert.ok(fs.existsSync(path.join(home, LOGIN_FOLDER, 'auth.json')));
  assert.match(r.stderr, /migrate: copied data folder\nmigrate: copied sign-in folder/);
}
console.log('migrate tests: passed');
