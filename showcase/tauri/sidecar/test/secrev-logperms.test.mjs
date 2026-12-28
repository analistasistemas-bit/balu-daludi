// Logs are this user's only, the old ones too: Rust owns Data/logs (main.rs log_path/log_stdio). A new helper log is
// made 0600 and an existing one opened is set to it; log_path, run at startup when the agent starts, also sets every
// regular file already in logs (say an old sidekick-guide.log left 0644) to 0600, skipping symlinks (lstat) and never
// moving or removing anything. The modes themselves are tested in Rust (cargo test). Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const main = fs.readFileSync(fileURLToPath(new URL('../../src-tauri/src/main.rs', import.meta.url)), 'utf8').replace(/\r\n/g, '\n'); // LF lines, also from a Windows checkout
const sidecar = fs.readFileSync(fileURLToPath(new URL('../../src-tauri/src/sidecar.rs', import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const body = (name) => {
  const i = main.indexOf(`fn ${name}(`);
  assert.ok(i >= 0, `main.rs has fn ${name}`);
  return main.slice(i, main.indexOf('\n}\n', i));
};

// The guide's log goes through log_stdio, which opens with 0600 and sets an existing file to 0600.
assert.match(main, /\.stderr\(log_stdio\("sidekick-guide\.log"\)\)/, 'sidekick-guide.log is opened by log_stdio');
const stdio = body('log_stdio');
assert.match(stdio, /OpenOptionsExt::mode\(&mut o, 0o600\)/, 'a new log is made 0600');
assert.match(stdio, /f\.set_permissions\([^)]*from_mode\(0o600\)/, 'an existing log opened is set to 0600');

// log_path tightens what is already in logs: unix only, lstat, regular files only, errors ignored.
const lp = body('log_path');
const unix = lp.slice(lp.indexOf('#[cfg(unix)]'), lp.indexOf('#[cfg(not(unix))]'));
assert.match(unix, /read_dir\(&logs\)/, 'the files already in logs are gone through');
assert.match(unix, /symlink_metadata\(\)/, 'with lstat, so a symlink is not followed');
assert.match(unix, /file_type\(\)\.is_file\(\)/, 'only regular files');
assert.match(unix, /let _ = std::fs::set_permissions\(e\.path\(\), std::fs::Permissions::from_mode\(0o600\)\)/, 'set to 0600, an error skipped');
assert.match(unix, /set_permissions\(d, std::fs::Permissions::from_mode\(0o700\)\)/, 'the folder, Data and logs set to 0700');
assert.ok(!/remove_file|remove_dir|fs::rename/.test(unix), 'nothing removed or moved');
assert.ok(!/\.unwrap\(\)|\?;/.test(unix.slice(unix.indexOf('read_dir'))), 'never fails startup');
// It runs at startup: the agent's own log is opened through log_stdio when it starts.
assert.match(sidecar, /log_stdio\("sidekick\.log"\)/, 'the agent start goes through log_path');
assert.match(stdio, /log_path\(/);
// And the Rust test for it is there.
assert.match(main, /fn logs_made_before_the_fix_are_set_to_this_users_only_and_symlinks_are_left_alone\(\)/);

console.log('ok - secrev-logperms');
