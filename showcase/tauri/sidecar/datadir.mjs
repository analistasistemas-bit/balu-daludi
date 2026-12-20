// Where this app keeps everything: one visible folder in the home folder, named after the app (identity.mjs; ~/Balu-Daludi),
// with Agents/, Skills/ and Data/ (settings, memory, chats, logs, usage, jobs, MCP servers, sync state, catalogs).
// Sign-ins are in their own folder beside it (LOGIN_FOLDER). Nothing is read, copied or moved from the original Jarvis
// (~/Jarvis), its older folders (~/Roamies, ~/.gg/sidekick) or GG Coder (~/.gg): the original may be installed too.
// JARVIS_DATA_DIR (tests and benchmarks) stands in for the home folder.
// The app's own folders from before its rename (~/Jarvis-Daludi, ~/.jarvis-daludi) are copied over once (migrate.mjs),
// here, when this module loads: it's the sidecar's first import, so that's before anything reads or makes the folders.
import os from 'node:os';
import path from 'node:path';
import { APP_FOLDER } from './identity.mjs';
import { OLD, migrateFolders } from './migrate.mjs';

export const baseDir = (env = process.env) => env.JARVIS_DATA_DIR || os.homedir();

/** Paths for the current home (or JARVIS_DATA_DIR). Nothing is created until something is saved. */
export function dataPaths(env = process.env) {
  const root = path.join(baseDir(env), APP_FOLDER), dir = path.join(root, 'Data');
  return { root, dir, config: path.join(dir, 'settings.json') };
}
export const jarvisDir = (env = process.env) => dataPaths(env).root;

migrateFolders({ base: baseDir(), home: os.homedir() });
/** The data folder from before the rename, for keys the safe store kept in a file there (secrets.mjs, Windows). */
export const OLD_DATA_DIR = path.join(baseDir(), OLD.folder, 'Data');

const here = dataPaths();
export const JARVIS_DIR = here.root;
export const DATA_DIR = here.dir;
export const CONFIG_PATH = here.config;
