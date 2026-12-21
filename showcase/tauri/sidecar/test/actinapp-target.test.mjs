// Which window act_in_app (and read_window, screenshots, the live "where the user is") uses on macOS, in the hands
// helper (src-tauri/hands/main.swift). Regressions from a pt-BR Mac (2026-12):
// 1. "press Enter" with no app named acted in Cua Driver, a background automation helper, not the app the user was
//    in: "front" fell back to the first window on screen of any app when Jarvis' own panel was in front.
// 2. "in TextEdit press Enter" said "No matching window is open": the app's name there is "Editor de Texto", and
//    only that shown name was compared.
// Swift can't be built here (Linux), so this reads the source; on a Mac with swiftc, handshelper.test.mjs runs the
// helper's --self-test, which holds the same cases with made-up windows. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

// LF lines even from a Windows checkout (CRLF), so a slice ends where its function does.
const src = fs.readFileSync(fileURLToPath(new URL('../../src-tauri/hands/main.swift', import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const body = (start, end) => {
  const i = src.indexOf(start);
  assert.ok(i >= 0, `found ${start}`);
  const j = src.indexOf(end, i + start.length);
  return src.slice(i, j < 0 ? undefined : j);
};

// (a) "front": the app the user is in, never a background helper, never just the first window on screen.
const userWindow = body('func userWindow(', '\n}\n');
assert.match(src, /func isRegular\(_ pid: pid_t\) -> Bool \{ NSRunningApplication\(processIdentifier: pid\)\?\.activationPolicy == \.regular \}/, 'a regular app is one with the regular activation policy');
assert.match(userWindow, /all\.filter \{ regular\(\$0\.pid\) \}/, 'only regular apps\' windows are candidates');
assert.doesNotMatch(userWindow, /\ball\.first\b/, 'never the first window of any app');
const resolveFront = body('func resolveWin(', 'if target.hasPrefix("window:")');
assert.match(resolveFront, /userWindow\(all, frontPid: NSWorkspace\.shared\.frontmostApplication\?\.processIdentifier, regular: isRegular\)/, '"front" goes through userWindow');
assert.doesNotMatch(resolveFront, /return all\.first/, '"front" has no fallback to any window on screen');
const frontCmd = body('case "front":', '\ncase "');
assert.doesNotMatch(frontCmd, /wins\.first\?\.pid/, 'the live "where the user is" never falls back to any window either');
assert.match(frontCmd, /userWindow\(/, 'the live "where the user is" uses the same choice');
assert.match(body('case "act":', 'var switched'), /target == "front" \? NO_FRONT/, 'no app to act in: a plain message instead of a guess');
assert.match(src, /let NO_FRONT = "No matching window is open: [^"]*name the app/, 'that message asks for the app (and keeps the loop guard\'s no_window wording)');

// (b) App names: shown, localized, bundle id's last part, program file name; no case or accents; exact first.
const score = body('func nameScore(', '\n}\n');
assert.match(src, /func nameFold\(_ s: String\) -> String \{\n\s+s\.folding\(options: \[\.caseInsensitive, \.diacriticInsensitive/, 'names fold case and accents');
assert.ok(score.indexOf('return 3') < score.indexOf('return 2') && score.indexOf('return 2') < score.indexOf('return 1'), 'exact before prefix before contains');
const appScore = body('func appScore(', '\n}\n');
for (const part of ['localizedName', 'bundleIdentifier?.split(separator: ".").last', 'executableURL?.lastPathComponent']) assert.ok(appScore.includes(part), `an app is matched by its ${part}`);
assert.doesNotMatch(src, /func appMatches\(_ app: String/, 'the old match on the shown name alone is gone');
assert.match(body('func resolveWin(', '\nfunc '), /mainWindow\(appWindows\(all, name\)\)/, 'app:<name> takes the best-fitting app\'s windows');
assert.match(body('func resolveWin(', '\nfunc '), /appScore\(\$0\.processIdentifier, owner: "", name\)/, 'a hidden app is found by the same names');

// The helper's own self-test (run on a Mac by handshelper.test.mjs) holds both regressions.
for (const name of ["a background helper's window is never the user's app", 'a background helper in front is passed over too',
  'only background helpers on screen: no guess', "an app's English name finds it on a Portuguese Mac", 'its translated name finds it',
  'app names match without accents or case', 'a whole name beats one that starts with it']) {
  assert.ok(src.includes(`check("${name}"`), `the self-test checks: ${name}`);
}

// Safety is untouched: the hands-off apps are still refused before anything is typed or clicked.
for (const id of ['com.apple.Terminal', 'com.googlecode.iterm2', 'com.apple.keychainaccess', 'com.1password.1password', 'com.bitwarden.desktop']) assert.ok(body('let HANDS_OFF', '\n]\n').includes(`"${id}"`), `${id} stays hands-off`);
assert.match(body('case "act":', 'let app = axApp(w)'), /if let name = handsOff\(w\.pid\) \{\n\s+fail\("Blocked for safety/, 'act refuses hands-off apps');
console.log('act_in_app target: source checked');
