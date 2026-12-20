// The app was called "Jarvis - Daludi" (br.daludi.jarvis) before it became the name in tauri.conf.json. Its folders
// are copied, once, to the new ones: never moved or deleted, so the old copy stays as it was. The copy goes into a
// temporary sibling and is renamed into place at the end, so a crash halfway leaves no half folder that would look
// done next time. main.rs does the same before anything else (it writes logs and reads settings before the sidecar
// starts); this one covers the sidecar run on its own (dev, tests). The old names are spelled out only here.
import fs from 'node:fs';
import path from 'node:path';
import { APP_FOLDER, LOGIN_FOLDER } from './identity.mjs';

/** The old identity: its keychain/keyring service, visible folder and sign-in folder. */
export const OLD = Object.freeze({ id: 'br.daludi.jarvis', folder: 'Jarvis-Daludi', login: '.jarvis-daludi' });

const TMP = '.migrating-';
const there = (p) => { try { fs.lstatSync(p); return true; } catch { return false; } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/** Copies the folder `from` to `to` if `to` isn't there and `from` is. Returns 'copied', 'exists' or 'none'; throws if
 *  the copy fails (and leaves nothing behind). Symlinks are copied as symlinks, files keep their modes and times. */
export function copyOnce(from, to) {
  if (there(to)) return 'exists';
  let src;
  try { src = fs.realpathSync(from); if (!fs.statSync(src).isDirectory()) return 'none'; } catch { return 'none'; }
  // A copy a crash left behind: not ours, and its process is gone.
  const dir = path.dirname(to), prefix = `${path.basename(to)}${TMP}`;
  for (const n of fs.readdirSync(dir)) {
    const pid = n.startsWith(prefix) ? Number(n.slice(prefix.length)) : 0;
    if (pid && pid !== process.pid && !alive(pid)) fs.rmSync(path.join(dir, n), { recursive: true, force: true });
  }
  const tmp = path.join(dir, `${prefix}${process.pid}`);
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.cpSync(src, tmp, {
      recursive: true, preserveTimestamps: true, verbatimSymlinks: true, dereference: false, errorOnExist: true, force: false,
      // Sockets and pipes can't be copied (and mean nothing in a copy).
      filter: (p) => { const st = fs.lstatSync(p); return st.isFile() || st.isDirectory() || st.isSymbolicLink(); },
    });
    // cpSync keeps the files' times; the folders' too, once nothing more is written in them.
    const times = (s, d) => {
      for (const e of fs.readdirSync(s, { withFileTypes: true })) if (e.isDirectory()) times(path.join(s, e.name), path.join(d, e.name));
      const st = fs.statSync(s); fs.utimesSync(d, st.atime, st.mtime);
    };
    times(src, tmp);
    if (there(to)) { fs.rmSync(tmp, { recursive: true, force: true }); return 'exists'; }
    fs.renameSync(tmp, to);
    return 'copied';
  } catch (e) {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
    throw e;
  }
}

/** Copies the old data folder (in `base`, the home folder or JARVIS_DATA_DIR) and sign-in folder (in `home`) to the
 *  new ones. Never throws: a failed copy is logged and the app goes on with an empty new folder. */
export function migrateFolders({ base, home, log = (s) => console.error(s) }) {
  const pairs = [
    ['data folder', path.join(base, OLD.folder), path.join(base, APP_FOLDER)],
    ['sign-in folder', path.join(home, OLD.login), path.join(home, LOGIN_FOLDER)],
  ];
  const done = {};
  for (const [what, from, to] of pairs) {
    // The same folder (the name went back, or a file system that ignores case): nothing to do.
    if (path.basename(from).toLowerCase() === path.basename(to).toLowerCase()) { done[what] = 'same'; continue; }
    try {
      done[what] = copyOnce(from, to);
      if (done[what] === 'copied') log(`migrate: copied ${what}`);
    } catch (e) {
      done[what] = 'failed';
      log(`migrate: couldn't copy ${what} (${e.code || e.name}); starting with an empty one`);
    }
  }
  return done;
}
