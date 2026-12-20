// Where this app keeps everything: one visible folder in the home folder, named after the app (identity.mjs; ~/Jarvis-Daludi),
// with Agents/, Skills/ and Data/ (settings, memory, chats, logs, usage, jobs, MCP servers, sync state, catalogs).
// Sign-ins are in their own folder beside it (LOGIN_FOLDER). Nothing is read, copied or moved from the original Jarvis
// (~/Jarvis), its older folders (~/Roamies, ~/.gg/sidekick) or GG Coder (~/.gg): the original may be installed too.
// JARVIS_DATA_DIR (tests and benchmarks) stands in for the home folder.
import os from 'node:os';
import path from 'node:path';
import { APP_FOLDER } from './identity.mjs';

export const baseDir = (env = process.env) => env.JARVIS_DATA_DIR || os.homedir();

/** Paths for the current home (or JARVIS_DATA_DIR). Nothing is created until something is saved. */
export function dataPaths(env = process.env) {
  const root = path.join(baseDir(env), APP_FOLDER), dir = path.join(root, 'Data');
  return { root, dir, config: path.join(dir, 'settings.json') };
}
export const jarvisDir = (env = process.env) => dataPaths(env).root;

const here = dataPaths();
export const JARVIS_DIR = here.root;
export const DATA_DIR = here.dir;
export const CONFIG_PATH = here.config;
