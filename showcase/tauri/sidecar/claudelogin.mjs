// Claude's sign-in after the rename to "Balu - Daludi". Claude Code (the user's subscription, never an API key) keeps
// its token in the macOS Keychain under a name made from its config folder: "Claude Code-credentials-" and the first 8
// hex of sha256 of CLAUDE_CONFIG_DIR (NFC), as h5() in @anthropic-ai/claude-agent-sdk/sdk.mjs (OAUTH_FILE_SUFFIX is
// "" in production, "-custom-oauth" with CLAUDE_CODE_CUSTOM_OAUTH_URL). gg-core's claudeCodeEnv() points
// CLAUDE_CONFIG_DIR at ~/<LOGIN_FOLDER>/claude-code/config, so the new folder gives a new name with no token in it,
// while auth.json (copied by migrate.mjs) still says "signed in". Claude Code reads CLAUDE_SECURESTORAGE_CONFIG_DIR
// in place of that folder for the name only: set to the old folder, every Claude Code run (chat, Live, flows, teach,
// files, sign-in and sign-out; claudeCodeEnv copies process.env) keeps using the old item. Nothing is read, moved or
// deleted: `security find-generic-password` without -w or -g only says whether the item is there.
// Also: telling "Claude Code says it isn't signed in" apart (CLAUDE_SIGNED_OUT), and remembering it for this run.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { getAppPaths } from '@kenkaiiii/gg-core/paths';
import { OLD } from './migrate.mjs';

/** Claude Code's own words when it has no usable sign-in: "Not logged in · Please run /login" (and the like). */
export const CLAUDE_SIGNED_OUT = /please run \/login\b|\bnot logged in\b/i;
/** Only Claude Code says "/login" (Codex says "codex login"): for errors that may come from any provider. */
export const CLAUDE_LOGIN_HINT = /please run \/login\b/i;

/** The Keychain service Claude Code uses for the config folder `dir`, as the CLI names it. */
export function keychainService(dir, env = process.env) {
  const suffix = env.CLAUDE_CODE_CUSTOM_OAUTH_URL ? '-custom-oauth' : '';
  const hash = createHash('sha256').update(String(dir).normalize('NFC')).digest('hex').substring(0, 8);
  return `Claude Code${suffix}-credentials-${hash}`;
}

/** Is there a Keychain item with this service name? Only asks whether it exists: never its secret (no -w, no -g). */
export function keychainHas(service) {
  try {
    execFileSync('/usr/bin/security', ['find-generic-password', '-s', service], { stdio: 'ignore', timeout: 5000, windowsHide: true });
    return true;
  } catch { return false; }
}

/**
 * Picks the Keychain item Claude Code signs in with, before any Claude Code process starts. macOS only. If the new
 * folder's item isn't there and the old folder's is, sets env.CLAUDE_SECURESTORAGE_CONFIG_DIR to the old folder.
 * Returns { used: 'old' | 'new' | 'none' } (to log), or null when there's nothing to decide (not a Mac, or the variable
 * was set already). has(service) is injectable for tests.
 */
export function pickClaudeKeychain({
  platform = process.platform, env = process.env, home = os.homedir(), has = keychainHas,
  newDir = getAppPaths().claudeCodeConfigDir, oldDir = path.join(home, OLD.login, 'claude-code', 'config'),
} = {}) {
  if (platform !== 'darwin' || env.CLAUDE_SECURESTORAGE_CONFIG_DIR !== undefined) return null;
  if (has(keychainService(newDir, env))) return { used: 'new' };
  if (oldDir !== newDir && has(keychainService(oldDir, env))) {
    env.CLAUDE_SECURESTORAGE_CONFIG_DIR = oldDir;
    return { used: 'old' };
  }
  return { used: 'none' };
}

// Claude Code said it isn't signed in, though auth.json has the marker: the marker is stale for this run. Kept in
// memory only (clearing auth.json would make the app pick another model by itself at the next start); a sign-in
// clears it. Listeners hear the first time it's set.
let stale = false;
const listeners = new Set();
export const claudeLogin = {
  get stale() { return stale; },
  /** Marks Claude as signed out if `err` is Claude Code saying so. Returns whether it was that. */
  check(err) {
    const text = typeof err === 'string' ? err : String(err?.message ?? err ?? '');
    if (!CLAUDE_SIGNED_OUT.test(text)) return false;
    if (!stale) { stale = true; for (const fn of listeners) { try { fn(); } catch {} } }
    return true;
  },
  clear() { stale = false; },
  onStale(fn) { listeners.add(fn); return () => listeners.delete(fn); },
};
