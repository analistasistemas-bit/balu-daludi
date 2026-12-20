// Who this app is: its name, identifier and folders, so it can live beside the original Jarvis on the same computer
// without sharing anything with it. The ONE place to change them is src-tauri/tauri.conf.json (productName and
// identifier). Everything else follows: this module for the sidecar, build.rs for the Rust shell and the Swift helpers.
// esbuild copies the values into the bundle, so the shipped app doesn't need the file. The names from before the
// rename to "Balu - Daludi" are only in migrate.mjs (and migrate.rs, hands/main.swift), which copy their folders and keys.
import conf from '../src-tauri/tauri.conf.json' with { type: 'json' };

/** The folder name an app name gives: its letters, digits, - and _ ("Balu - Daludi" is Balu-Daludi). build.rs does the same. */
export const folderOf = (name) => String(name).replace(/[^A-Za-z0-9_-]/g, '');

export const APP_NAME = conf.productName;
/** The bundle identifier, which is also the Keychain (or keyring) service its keys are kept under. */
export const APP_ID = conf.identifier;
/** The visible folder in the home folder: ~/Balu-Daludi, with Agents/, Skills/ and Data/. */
export const APP_FOLDER = folderOf(APP_NAME);
/** Where its sign-ins are, in the home folder: ~/.balu-daludi (the original's is ~/.gg, shared with GG Coder). */
export const LOGIN_FOLDER = `.${APP_FOLDER.toLowerCase()}`;
