// The agent's tools: screen capture, reading and working other apps (the "hands" helper), files, commands,
// web pages and memory. Every file, command, URL and open goes through safety.mjs first.
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createWebFetchTool, createWebSearchTool, runSideWebSearch, runSideWebSearchViaClaudeCode } from '@kenkaiiii/ggcoder/web';
import { z } from 'zod';
import { parseSipsSize, readProblem, rematch, sameBounds, shotFits, shotMap, shotProblem, shotUnits, snapRect, toScreen } from './pointing.mjs';
import { ASK, BLOCK, MESSAGING, REVIEW_TIMED_OUT, TYPED_KEYS, aboutMoney, checkDrawAction, checkFetch, checkOpen, checkRead, checkWrite, classifyCommand, commandErases, computerName, dialogAsks, dialogKey, isBrowserApp, isChatApp, isCodeEditor, isComposeClick, isRiskyClick, isRiskyControl, isShellField, isYes, mailFieldKind, maybeRisky, replyKind, makeReview, NAME_MAX, onlyWritesIn, placeKind, reviewKind, riskyKind, splitCommand, wholeName } from './safety.mjs';
import { CARDS, DrawArgs, LIMITS, checkDraw, createLists, createParts, createPhotos, describeParts, faviconFor, pickTextMatch, quizNote, resolveTargets, wholeLines } from './draw.mjs';
import { addressBar, cursorIn, everyLine, freeOnMoney, hasFocus, isBrowser, isClearName, isKnownApp, isThere, moneyScreen, riskyAddress, sameScreen, saidAddress, saysLittle, stepTarget, tellsNothing, turnsPage, writesCode } from './presslock.mjs';
import { createCard, createMarks } from './moneymarks.mjs';
import { $t } from './i18n.mjs';
import { plain } from './intro.mjs';
import { APP_NAME } from './identity.mjs';
import { linuxSession, seesPointer } from './platform.mjs';
import { addCommitment, forgetFact, getCommitment, listFacts, parseDue, parseRepeat, repeatLabel, updateCommitment } from './store.mjs';
import { snoozeTarget, snoozeUntil } from './snooze.mjs';
import { addJob, getJob, jobsText, removeJob, updateJob } from './jobs.mjs';
import { createForget } from './forget.mjs';
import { cites, sameApp as sameTarget } from './screenask.mjs';
import { READ_MS, SECRET, asSeen, expectOf, inField as typedIn, isField, landed, leftover, loses, markTyped, readTyped, sameSend, titleWho, unnamed } from './typedbefore.mjs';
import { deleteSkill, fetchSkills, installSkill, listSkills, readSkill, readSkillFile, saveSkill, screenSkill, skillFiles } from './skills.mjs';

/** Tools slow enough to want a spoken beat first ("One sec."). In a Live call they also don't block it (but the
 *  looks do): she says the beat and stays free (livebrain.mjs). */
export const SLOW_TOOLS = new Set(['web_search', 'web_fetch', 'see_photo', 'take_screenshot', 'read_window', 'act_in_app', 'run_command', 'search_files', 'list_windows', 'ask_claude', 'teach_me', 'flow_create', 'ask_about_file']);

const HOME = os.homedir();
export const expand = (p) => path.resolve(String(p).replace(/^~(?=$|\/|\\)/, HOME));
/** A tool's path → itself when it's full (or starts with ~), else joined to dir. */
export const resolveAt = (p, dir) => { const s = String(p ?? ''); return /^~(?=$|\/|\\)/.test(s) || path.isAbsolute(s) || /^[a-z]:[\\/]/i.test(s) ? s : path.join(dir, s); };
const clip = (s, n) => (s.length > n ? s.slice(0, n) + `\n…(${s.length - n} more characters)` : s);
// windowsHide: no console window flashing up for each command or screenshot on Windows.
// onLine: called with each line of stderr as it arrives (the hands helper's live progress).
export const run = (cmd, args, { onLine, ...opts } = {}) => new Promise((res) => {
  const child = execFile(cmd, args, { maxBuffer: 8 << 20, timeout: 60_000, windowsHide: true, ...opts }, (err, stdout, stderr) => res({ err, stdout: String(stdout), stderr: String(stderr) }));
  if (!onLine || !child.stderr) return;
  let buf = '';
  child.stderr.on('data', (d) => {
    buf += d;
    for (let k; (k = buf.indexOf('\n')) >= 0; buf = buf.slice(k + 1)) { try { onLine(buf.slice(0, k)); } catch { /* a listener's fault never fails the command */ } }
  });
});
// Windows "open": Start-Process gets the target (and the app to open it in) through environment variables, so
// nothing in them is ever parsed as a command (cmd's start split URLs at "&", and quotes in names broke it). A
// failure says "Unable to find application", as macOS's open does.
// Start-Process only finds programs on PATH or in App Paths; Store apps and per-user installs (Spotify, Roblox, #81)
// are found by their Start menu name and started through shell:AppsFolder.
const WIN_OPEN = "try { if ($env:JARVIS_OPEN_APP) { Start-Process -FilePath $env:JARVIS_OPEN_APP -ArgumentList ('\"' + $env:JARVIS_OPEN + '\"') -ErrorAction Stop } else { Start-Process -FilePath $env:JARVIS_OPEN -ErrorAction Stop } } catch { $e = $_; $n = $env:JARVIS_OPEN; $a = $null; if (-not $env:JARVIS_OPEN_APP -and $n -notmatch '[\\\\/:]') { $w = [WildcardPattern]::Escape($n); $all = @(Get-StartApps -ErrorAction SilentlyContinue); $a = $all | Where-Object { $_.Name -eq $n } | Select-Object -First 1; if (-not $a) { $a = $all | Where-Object { $_.Name -like ($w + '*') } | Select-Object -First 1 }; if (-not $a) { $a = $all | Where-Object { $_.Name -like ('*' + $w + '*') } | Select-Object -First 1 } }; if ($a) { Start-Process -FilePath ('shell:AppsFolder\\' + $a.AppID) } else { [Console]::Error.WriteLine('Unable to find application: ' + $e.Exception.Message); exit 1 } }";
export const winOpen = (target, app = '') => run('powershell', ['-NoProfile', '-NonInteractive', '-Command', WIN_OPEN], { env: { ...process.env, JARVIS_OPEN: target, JARVIS_OPEN_APP: app } });
// run_command's shell. Windows: cmd /d /s /c "…" passed as is (what Node's shell: true does); handed over as a plain
// argument, Node escaped its quotes as \" which cmd doesn't read, so any command with quotes in it broke.
export const shellFor = (command, platform = process.platform, env = process.env) => (platform === 'win32'
  ? ['cmd.exe', ['/d', '/s', '/c', `"${command}"`], { windowsVerbatimArguments: true }]
  : [env.SHELL || (platform === 'linux' ? '/bin/bash' : '/bin/zsh'), ['-lc', command], {}]);
const THIS_COMPUTER = process.platform === 'darwin' ? 'this Mac' : 'this computer';
const LINUX = process.platform === 'linux';
// A Wayland session hides the pointer and clicks in other apps, so a drawing can't wait for them (platform.mjs).
const POINTER_OK = seesPointer(process.platform, LINUX ? linuxSession() : '');

// ---------- Linux: apps by name ----------
// Apps are listed by their .desktop files (the menus and app grids read the same ones). Opening "Files" or
// "Firefox" finds its entry and starts it the way the desktop would.

/** The [Desktop Entry] group of a .desktop file: its keys (localised ones like Name[de] left out). */
export function parseDesktopEntry(text) {
  const out = {};
  let inMain = false;
  for (const raw of String(text).split('\n')) {
    const line = raw.trim();
    if (line.startsWith('[')) { inMain = line === '[Desktop Entry]'; continue; }
    const eq = line.indexOf('=');
    if (!inMain || eq < 1 || line.startsWith('#')) continue;
    const k = line.slice(0, eq).trim();
    if (!k.includes('[') && !(k in out)) out[k] = line.slice(eq + 1).trim();
  }
  return out;
}

/** The best app for a name, from [{ id: 'org.gnome.Nautilus', file, entry }] (entry as parseDesktopEntry gives).
 *  Hidden ones and anything that isn't an app never match. Best first: the name shown in the menus, the file's
 *  id (or its last part: "nautilus"), the kind of app ("Web Browser"), then a name holding every word asked for
 *  ("chrome" finds "Google Chrome"). */
export function findDesktopApp(apps, name) {
  const want = String(name).trim().toLowerCase().replace(/\.desktop$/, '');
  if (!want) return null;
  const words = want.split(/\s+/);
  const usable = apps.filter(({ entry: e }) => (e.Type ?? 'Application') === 'Application' && e.Exec && e.NoDisplay !== 'true' && e.Hidden !== 'true');
  const low = (s) => String(s ?? '').toLowerCase();
  const tests = [
    (a) => low(a.entry.Name) === want,
    (a) => low(a.id) === want || low(a.id).split('.').pop() === want,
    (a) => low(a.entry.GenericName) === want,
    (a) => words.every((w) => low(a.entry.Name).split(/[^a-z0-9+]+/).includes(w)),
  ];
  for (const t of tests) { const hit = usable.find(t); if (hit) return hit; }
  return null;
}

/** Every app in the XDG application folders (the user's own first, so theirs wins over a system one of the same id). */
async function desktopApps() {
  const dataHome = process.env.XDG_DATA_HOME || path.join(HOME, '.local', 'share');
  const dirs = [dataHome, ...(process.env.XDG_DATA_DIRS || '/usr/local/share:/usr/share').split(':'), path.join(HOME, '.local/share/flatpak/exports/share'), '/var/lib/flatpak/exports/share', '/var/lib/snapd/desktop']
    .filter(Boolean).map((d) => path.join(d, 'applications'));
  const seen = new Set(), apps = [];
  for (const dir of dirs) {
    const files = await fs.readdir(dir).catch(() => []);
    for (const f of files) {
      if (!f.endsWith('.desktop') || seen.has(f)) continue;
      seen.add(f);
      const file = path.join(dir, f);
      const text = await fs.readFile(file, 'utf8').catch(() => '');
      if (text) apps.push({ id: f.slice(0, -'.desktop'.length), file, entry: parseDesktopEntry(text) });
    }
  }
  return apps;
}

/** Runs a launcher (gio, gtk-launch, xdg-open) and resolves when it exits, like run(). Not when its output closes:
 *  the app it starts inherits that output and keeps it open for as long as it runs. */
export const launch = (cmd, args, timeout = 30_000) => new Promise((res) => {
  let p, stderr = '', done = false;
  const finish = (r) => { if (done) return; done = true; clearTimeout(t); p?.stderr?.destroy(); res({ stdout: '', stderr, ...r }); };
  const t = setTimeout(() => { p?.kill(); finish({ err: Object.assign(new Error('timed out'), { code: 'ETIMEDOUT' }) }); }, timeout);
  try { p = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] }); } catch (e) { return finish({ err: e }); }
  p.stderr.on('data', (d) => { stderr += d; });
  p.on('error', (e) => finish({ err: e }));
  p.on('exit', (code, signal) => finish({ err: code === 0 ? null : Object.assign(new Error(`exit ${code ?? signal}`), { code: code ?? signal }) }));
});

/** Opens an app by name on Linux (gio launch, else gtk-launch). Errors say "Unable to find application" when
 *  there's no such app, as macOS's open does, so the caller words it the same way. */
async function openLinuxApp(name) {
  const app = findDesktopApp(await desktopApps(), name);
  if (!app) return { err: new Error('not found'), stdout: '', stderr: `Unable to find application named "${name}"` };
  let r = await launch('gio', ['launch', app.file]);
  if (r.err?.code === 'ENOENT') r = await launch('gtk-launch', [app.id]);
  if (r.err?.code === 'ENOENT') return { err: r.err, stdout: '', stderr: `Found ${app.entry.Name}, but this computer has neither gio nor gtk-launch to start it.` };
  return { ...r, app };
}
const actionsOff = `File edits and commands are switched off. Tell the user to turn on "Allow File Edits & Commands" in the ${process.platform === 'darwin' ? 'menu bar' : 'system tray'} menu if they want this.`;

// "hands": the bundled helper that captures one window or area and reads/controls other apps (hands/main.swift on
// macOS, hands-win on Windows; same commands and JSON). A .mjs one (a test's fake) runs on this Node.
const HANDS = process.env.JARVIS_HANDS || '';
const runHands = (args, opts) => (HANDS.endsWith('.mjs') ? run(process.execPath, [HANDS, ...args], opts) : run(HANDS, args, opts));
const STALE_ID = 'The page changed since read_window, so that id is out of date. Call read_window again and use the new ids.';
// An app named in read_window or act_in_app that isn't open: open it (with the open tool's safety check) and wait
// up to 6 s for its window. True when it's there. Only plain app names, never paths or links.
async function launchApp(name, hands) {
  const n = String(name).trim();
  if (!['darwin', 'win32'].includes(process.platform) || !n || /[/\\:]/.test(n) || checkOpen(n, HOME).level === BLOCK) return false;
  // Opened only to act in it: in background mode (the default) it opens behind the user's app, not in front (macOS).
  const r = process.platform === 'win32' ? await winOpen(n) : await run('open', [...(process.env.JARVIS_BG !== '0' ? ['-g'] : []), '-a', n]);
  if (r.err && /Unable to find application/i.test(r.stderr)) throw new Error(`There's no app called "${n}" on ${THIS_COMPUTER} (not installed, or it has another name). Don't look for it another way; say so and carry on with the rest.`);
  if (r.err) return false;
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 200));
    if (await hands('locate', `app:${n}`).then((r) => r?.ok !== false && r?.window, () => false)) { await new Promise((r) => setTimeout(r, 300)); return true; }
  }
  return false;
}
// read_window and act_in_app output: visible controls first, then up to 15 scrolled out of view.
function controlList(controls, texts = []) {
  const vis = controls.filter((c) => !c.offscreen), off = controls.filter((c) => c.offscreen).slice(0, 15);
  const line = (c) => `${c.id} ${c.role}${c.label ? ` "${c.label}"` : ''}${c.value ? ` = "${c.value}"` : ''}${c.focused ? ' (focused)' : ''}`;
  const labels = new Set(controls.map((c) => c.label));
  const words = texts.filter((t) => !labels.has(t));
  return vis.map(line).join('\n')
    + (off.length ? `\nFurther down (draw or click_text with their text scrolls to them): ${off.map((c) => `${c.id} "${c.label || c.role}"`).join(', ')}` : '')
    + (words.length ? `\nText on screen: ${words.join(' | ')}` : '');
}
// A safety verdict: blocked throws with the reason, otherwise returns the checked absolute path.
const allowed = (v) => { if (v.level === BLOCK) throw new Error(`Blocked for safety: ${v.reason}`); return v.path; };
// Shrinks an image to at most 1568 px on its long side (Claude's own cap), never enlarging small ones. Returns [w, h].
export async function fitImage(file) {
  const size = async () => parseSipsSize((await run('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file])).stdout);
  const s = await size();
  if (!s || Math.max(...s) <= 1568) return s;
  await run('sips', ['-Z', '1568', file]);
  return size();
}
export const imageBlock = async (file, mediaType) => {
  const data = (await fs.readFile(file)).toString('base64');
  fs.unlink(file).catch(() => {});
  return { type: 'image', mediaType, data };
};

// deps: what the tools need from the app (settings, overlay, input bubble, menu). State lives per instance.
const BROWSERS = /^(browser|safari|google chrome|chrome|arc|firefox|microsoft edge|edge|brave browser|brave|opera|vivaldi)$/i;
const ADDRESS = /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:[/?#]\S*)?$/i;
/** The web address an act_in_app call only types into a browser's address bar (then Return, then maybe a wait), or null. */
export function typedAddress(target, steps) {
  if (!BROWSERS.test(String(target).trim())) return null;
  const i = steps.findIndex((s) => s.do === 'type');
  if (i < 0 || !ADDRESS.test(String(steps[i].text ?? '').trim()) || /\.app$/i.test(steps[i].text)) return null;
  const bar = /address|search field|smart search|url|location|new tab|omnibox/i;
  const before = steps.slice(0, i).every((s) => (s.do === 'key' && /^(cmd|command)\+(l|t)$/i.test(String(s.key).replace(/\s/g, ''))) || (s.do === 'click_text' && bar.test(s.text ?? '')));
  const ret = steps[i + 1]?.do === 'key' && /^(return|enter)$/i.test(String(steps[i + 1].key).trim());
  const after = steps.slice(i + 2).every((s) => s.do === 'wait');
  return before && ret && after ? String(steps[i].text).trim() : null;
}

// One line for the live state: which app, window and page is in front right now. Query strings and
// fragments are dropped (they can hold tokens), and long titles are cut.
export function frontLine(f, who = 'The user') {
  if (!f?.app) return '';
  const cut = (t, n) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
  let url = '';
  try { if (f.url) { const u = new URL(f.url); url = /^https?:$/.test(u.protocol) ? cut(u.host + u.pathname.replace(/\/$/, ''), 120) : ''; } } catch { /* not a URL */ }
  const title = f.title ? ` — "${cut(String(f.title).replace(/\s+/g, ' ').trim(), 120)}"` : '';
  return `- When this request came in, ${who} seemed to be in ${f.app}${title}${url ? ` (${url})` : ''}. Only a hint, and it may be out of date: before saying anything about what's on their screen, look at it in this request.`;
}

// Git settings a downloaded repo's own config could use to run a program from a "read-only" git status or log:
// switched off for every command the agent runs (git reads GIT_CONFIG_COUNT/KEY/VALUE over every config file).
const GIT_SAFE = {
  GIT_CONFIG_COUNT: '4',
  GIT_CONFIG_KEY_0: 'core.fsmonitor', GIT_CONFIG_VALUE_0: 'false',
  GIT_CONFIG_KEY_1: 'core.pager', GIT_CONFIG_VALUE_1: 'cat',
  GIT_CONFIG_KEY_2: 'diff.external', GIT_CONFIG_VALUE_2: '',
  GIT_CONFIG_KEY_3: 'core.hooksPath', GIT_CONFIG_VALUE_3: '/dev/null',
};

/** Puts text on the clipboard; true when it got there. It goes in through stdin (Linux: through the app itself,
 *  askShell), so nothing in it is ever parsed as a command. */
export const copyText = (text, askShell) => (LINUX ? askShell({ type: 'clipboard', text: String(text) }).then((r) => !!r?.ok) : new Promise((res) => {
  const [cmd, args] = process.platform === 'darwin' ? ['pbcopy', []] : process.platform === 'win32' ? ['powershell', ['-NoProfile', '-NonInteractive', '-Command', '$input | Set-Clipboard']] : ['xclip', ['-selection', 'clipboard']];
  const p = execFile(cmd, args, { timeout: 5000, windowsHide: true }, (err) => res(!err));
  p.stdin?.end(String(text));
}));

// askShell: Linux asks the app itself for screenshots and copying ({type:'screenshot'|'clipboard', …} → its answer).
/** GG Coder's side search for the sign-in in use, so a search's result pages never fill the main model's context: Claude
 *  Code's WebSearch on a Claude sign-in ({ cc, cwd }), Anthropic's server search on an Anthropic key ({ apiKey, baseUrl }),
 *  else null, and web_search uses its keyless engines (DuckDuckGo, Brave, Bing, Google). */
export function sideSearchFor(route) {
  if (route?.cc?.executable) return (req) => runSideWebSearchViaClaudeCode(req, { executable: route.cc.executable, env: route.cc.env ?? {}, cwd: route.cwd ?? HOME });
  if (route?.apiKey) return (req) => runSideWebSearch(req, { apiKey: route.apiKey, ...(route.baseUrl ? { baseUrl: route.baseUrl } : {}) });
  return null;
}
// Every request and redirect hop of web_fetch goes through safety.mjs, by name and by the addresses it resolves to.
export const guardFetch = async (url) => { const v = await checkFetch(url); return v.level === BLOCK ? `Blocked for safety: ${v.reason}` : null; };

// Tools run in parallel, but the overlay shows one yes/no at a time: a second one replaced the first and answered it
// no, so the model retried and asked again. Yes/no questions wait their turn; one cancelled while waiting never shows.
// notice: true (listening is paused, Live's two questions): never holds the others up. It shows once none is up or
// waiting, and closes unanswered (null) as soon as one comes, before that one shows. onShow: it's on screen; onCovered:
// closed that way.
export function oneYesNoAtATime(ask) {
  let last = Promise.resolve(), open = 0, up = null; // open: yes/no questions up or waiting; up: the notice's { ctl, shown, onCovered }
  const notice = async ({ onShow, onCovered, ...opts }, signal) => {
    up?.ctl.abort(); // a new one closes the old one
    const me = up = { ctl: new AbortController(), shown: false, onCovered };
    const off = signal ? AbortSignal.any([signal, me.ctl.signal]) : me.ctl.signal;
    try {
      while (open && !off.aborted) await last;
      if (off.aborted) return null;
      me.shown = true;
      const answer = ask(opts, off);
      onShow?.();
      return await answer;
    } finally { if (up === me) up = null; }
  };
  const closeNotice = () => { if (!up?.shown) return null; const n = up; up = null; n.ctl.abort(); return n; };
  const queued = (opts, signal) => {
    if (!opts?.choices) return ask(opts, signal);
    if (opts.notice) return notice(opts, signal);
    if (signal?.aborted) return Promise.resolve(null); // cancelled before it was asked: a no, and it takes no turn
    open++;
    closeNotice()?.onCovered?.();
    const prev = last;
    const mine = new Promise((resolve, reject) => {
      const gone = () => resolve(null);
      signal?.addEventListener('abort', gone, { once: true });
      // Always settles, whatever happens to it: one left open would hold up every card after it.
      prev.then(() => { signal?.removeEventListener('abort', gone); resolve(signal?.aborted ? null : ask(opts, signal)); }).catch(reject);
    });
    const done = () => { open--; };
    last = prev.then(() => mine).then(done, done);
    return mine;
  };
  return Object.assign(queued, { closeNotice });
}

export function createTools({ allowActions, ui, ask, openUrl, onCommitments, focus = null, firedReminders = () => [], showList, fmtWhen, commitmentsText, userName, onPlan = () => {}, speak = () => false, onHandoff = () => {}, watchClicks = () => {}, onInkGone = () => {}, askShell = async () => ({ ok: false, error: 'Jarvis isn\'t running.' }), workdir = HOME, fileDir = () => '', readOnly = () => [], own = null, sideSearch = async () => null, pointScale = () => 'pixels', skipAllow = () => false, rememberAllow = true, jobs = null, skills = null, handsSignal = () => undefined,
  // Looking at the screen: what they said in this request (null: nothing was said, like a routine or a background agent,
  // so any window can be named), and one log line per look (never a title, an address or words).
  askedWords = () => null, onLook = () => {},
  // Forgetting (forget.mjs): whose words asked, Undo. Without it, it always asks first.
  forgetting: forgetOpts = {} }) {
  const forgetting = createForget({ ask, facts: listFacts, forget: forgetFact, userName, ...forgetOpts });
  // Relative paths (and run_command) start in workdir: ~/Jarvis for the chat, its own folder for an agent.
  // fileDir: where the file tools' relative paths and run_command start instead, when set (the chat's second brain,
  // secondbrain.mjs), so `grep x _context/…` finds the same notes read_file does. Its read-only folders still hold.
  // readOnly: folders write_file and run_command never change (the second brain's _raw, safety.mjs).
  const at = (p) => resolveAt(p, fileDir() || workdir);
  const where = workdir === HOME ? "the user's home folder" : `its working folder (${workdir})`;
  let axNudged = 0;
  let lastShot = null; // how the latest screenshot's pixels map to screen points (see pointing.mjs)
  let lastRead = null; // { win, controls } from the latest read_window, to catch ids that went stale
  // Bumped for every new request: what was seen before it may be another page, tab or app by now.
  let turn = 0;
  let worked = { turn: -1, names: [], any: false }; // apps this request opened or worked in, which it may look at by name
  const workedIn = (name) => { if (worked.turn !== turn) worked = { turn, names: [], any: false }; if (name) worked.names.push(String(name)); else worked.any = true; };
  // Stops a plan before any of it ran, for something one fresh look fixes (no screenshot, or one that's out of date or
  // of a window that moved; a read_window list from before): ranNothing tells the loop guard it wasn't a try
  // (loopguard.mjs, a few per request). Not a screenshot that never lines up with its window, nor a stale id: a new
  // look gives the same again.
  const beforeRunning = (msg) => Object.assign(new Error(msg), { ranNothing: true });
  async function shotPoint(x, y) {
    const problem = shotProblem(lastShot, turn);
    if (problem) throw lastShot?.unmapped ? new Error(problem) : beforeRunning(problem);
    if (lastShot.win != null) {
      const now = await hands('locate', `window:${lastShot.win}`).catch(() => null);
      if (!sameBounds(now?.window?.bounds, lastShot.bounds)) throw beforeRunning('That window moved or closed since the screenshot. Take a new screenshot first.');
    }
    return toScreen(lastShot, x, y);
  }
  // The control that read_window listed at this id, wherever it is now.
  async function liveControls(spec) {
    // Only the controls: the page's text isn't needed to re-find ids.
    const fresh = await hands('ui', spec, 'controls');
    const problem = readProblem(lastRead, fresh.window.id, turn);
    if (problem) throw beforeRunning(problem);
    return (id) => {
      const c = rematch(lastRead.controls[id - 1], fresh.controls, id);
      if (!c) throw new Error(STALE_ID);
      return c;
    };
  }
  async function hands(...args) {
    if (!HANDS) throw new Error('This needs the Balu app.');
    // Acting in an app may take the real cursor: meanwhile clicks go through the overlay, even where the Sidekick or
    // its bubble sits on the spot being clicked.
    const acting = args[0] === 'act';
    if (acting && args.pop() !== LOCK) throw new Error('Nothing is pressed but through the lock.');
    if (acting) ui({ kind: 'hands', on: true });
    // While it acts, the Sidekick hops to where each step lands. Only the spot is passed on, never what is typed.
    const onLine = acting ? (line) => {
      if (line[0] !== '@') return;
      let ev;
      try { ev = JSON.parse(line.slice(1)); } catch { return; }
      if (ev.ev === 'borrow') ui({ kind: 'hands', borrow: true });
      else if (ev.ev === 'step' && Array.isArray(ev.bounds) && ev.bounds.length === 4 && ev.bounds.every(Number.isFinite)) ui({ kind: 'hands', step: { bounds: ev.bounds } });
    } : undefined;
    // handsSignal: Stop everything (Esc twice, or the user taking the mouse back) kills the helper mid-step.
    const signal = handsSignal();
    let r;
    try {
      if (signal?.aborted) throw new Error('Stopped by the user.');
      r = await runHands(args, { timeout: args[2] === 'all' ? 10_000 : 120_000, onLine, ...(args[2] === 'all' ? { maxBuffer: 64 << 20 } : {}), ...(signal ? { signal } : {}) });
    } finally { if (acting) ui({ kind: 'hands', on: false }); }
    if (signal?.aborted) throw new Error('Stopped by the user.');
    let res;
    try { res = JSON.parse(r.stdout.trim().split('\n').pop() || '{}'); } catch { throw new Error(`hands helper failed: ${r.stderr.trim().slice(0, 200) || 'no output'}`); }
    if (res.ok === false && !res.cancelled) {
      if (process.platform === 'darwin' && /Accessibility/i.test(res.error ?? '')) {
        // Open the exact Settings pane (once a minute at most) so the fix is one click away.
        if (Date.now() - axNudged > 60_000) { axNudged = Date.now(); openUrl('x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility'); }
        throw new Error(`Accessibility is off for ${APP_NAME}, so I can\'t read or control other apps yet. I just opened System Settings → Privacy & Security → Accessibility: switch on ${APP_NAME} there, then ask again. Tell the user exactly that, briefly.`);
      }
      // What an act plan did before it stopped, in the helper's words; stopped: the step that needs a yes it doesn't have.
      throw Object.assign(new Error(res.error || 'That did not work.'), Array.isArray(res.done) ? { done: res.done } : {}, res.stopped ? { stopped: res.stopped } : {}, res.changed ? { changed: true } : {});
    }
    return res;
  }
  // ---------- the window with the focus (`focus`), for looking only ----------
  // Never tells the payment marks (sawFront) and never says where to act: that stays with the helper's `front`.
  // null: a helper without it (an older one, Windows'), so everything goes as before. late: it didn't answer in time.
  const FOCUS_MS = 1500;
  let noFocus = false;
  async function quietly(args, timeout, signal = handsSignal()) {
    if (!HANDS || signal?.aborted) return null;
    const r = await runHands(args, { timeout, ...(signal ? { signal } : {}) }).catch((err) => ({ err, stdout: '' }));
    try { return JSON.parse(r.stdout.trim().split('\n').pop()); } catch { return r.err?.killed ? { late: true } : null; }
  }
  async function focusNow() {
    if (noFocus) return null;
    const f = await quietly(['focus'], FOCUS_MS);
    if (f?.late) return { window: null, display: null, displays: [], layer: 0, own: 'nenhuma', reason: 'nenhuma', sure: false, skipped: [], late: true };
    if (f?.ok === false && /unknown command/i.test(f.error ?? '')) noFocus = true;
    return f?.ok && f.display?.bounds && Array.isArray(f.displays) ? { ...f, skipped: f.skipped ?? [] } : null;
  }
  const screenNo = (d) => (d ? `screen ${d.index} of ${d.count}` : '');
  const windowName = (w) => `${w.app}${w.title ? ` "${w.title}"` : ''}`;
  // What there is to say about the focused window, whichever way it was looked at.
  const focusSays = (f) => [
    f.window && f.display ? ` This is the window they're in, on ${screenNo(f.display)}.` : '',
    f.window && (f.own === 'cobre' || f.own === 'frente') ? ` In front is ${APP_NAME}'s own window; behind it, ${f.window.app}. Say so if they ask what's in front.` : '',
    !f.sure ? ` Not certain${f.late ? ': which window has the focus couldn\'t be checked in time' : f.window ? ': the app in front didn\'t say which window it is, so this is the one on top' : ''}. Say which window you looked at instead of taking it for theirs.` : '',
  ].join('');
  const otherWindow = (f) => (f.window ? `ATTENTION: this is not the window they're in (the focus is on ${f.window.app}, ${screenNo(f.display)}).\n` : 'ATTENTION: this may not be the window they\'re in.\n');
  // One line per look: kinds, app, layer, screen and why, never a title, an address or what was typed or said.
  const kindOf = (t) => (['front', 'screen', 'all'].includes(t) ? t : t.startsWith('window:') ? 'id' : 'name');
  const short = (v) => String(v ?? '').slice(0, 40);
  function looked(tool, asked, t0, { app = '', layer = 0, display = null, reason = '', sure = true, skipped = [] } = {}) {
    onLook({ tool, asked: kindOf(asked), app: short(app), layer, display: display?.index ?? 0, displays: display?.count ?? 0, reason, sure: !!sure,
      skipped: skipped.slice(0, 5).map((x) => ({ app: short(x.app), layer: x.layer, why: short(x.why) })), ms: Date.now() - t0 });
  }
  const screenOf = (f, b) => {
    const over = ([x, y, w, h]) => (b ? Math.max(0, Math.min(x + w, b[0] + b[2]) - Math.max(x, b[0])) * Math.max(0, Math.min(y + h, b[1] + b[3]) - Math.max(y, b[1])) : 0);
    return f.displays.reduce((best, d) => (over(d.bounds) > (best ? over(best.bounds) : 0) ? d : best), null);
  };
  // An app asked for by name, when it isn't the one with the focus: only one they named in this request (its name, its
  // kind or its title), or one the request itself opened or worked in. → why not, or null. Never looks somewhere else instead.
  async function notAsked(t, f) {
    let words = askedWords();
    if (words === null) return null;
    // A Live call: what they said may still be on its way.
    for (const end = Date.now() + 300; !words && words !== null && Date.now() < end; words = askedWords()) await new Promise((r) => setTimeout(r, 25));
    if (words === null || (worked.turn === turn && (worked.any || worked.names.some((n) => sameTarget(n, t))))) return null;
    if (cites(words, [t])) return null;
    const open = ((await hands('windows').catch(() => null))?.windows ?? []).filter((w) => sameTarget(t, w.app));
    if (cites(words, [t, ...open.map((w) => w.app)], open.map((w) => w.title))) return null;
    return `Not looked at: they didn't mention "${t.slice(0, 40)}" in this request.${f.window ? ` The focus is on ${f.window.app} (${screenNo(f.display)}).` : ''} Use target 'front' for the window they're in${open.length ? `, or, only if the request really needs that other window, ${open.slice(0, 5).map((w) => `'window:${w.id}' (${w.app})`).join(', ')}` : ", or 'window:<id>' from list_windows only if the request really needs another one"}.`;
  }
  // named: read_window itself (act_in_app's own reads say where to act, so any app will do there).
  async function readWindow(target = 'front', { named = false } = {}) {
    const t0 = Date.now(), t = String(target || 'front').trim();
    const f = await focusNow();
    // The focused window itself, also when it was asked for by its app's name.
    const mine = f?.window && (t === 'front' || (kindOf(t) === 'name' && sameTarget(t, f.window.app)));
    if (named && f && !mine && kindOf(t) === 'name') {
      const no = await notAsked(t, f);
      if (no) { looked('read_window', t, t0, { app: f.window?.app, layer: f.layer, display: f.display, reason: 'recusada', sure: f.sure, skipped: f.skipped }); return no; }
    }
    const spec = mine ? `window:${f.window.id}` : t === 'front' || t.startsWith('window:') ? t : `app:${t}`;
    const read = () => Promise.all([hands('ui', spec), hands('windows').catch(() => null)]);
    const [res, all] = await read().catch(async (err) => {
      if (!/No matching window/.test(String(err?.message ?? err))) throw err;
      if (mine) throw new Error(`The focus is on ${f.window.app}, whose window can't be read as text. Use take_screenshot with target 'front'.`);
      if (kindOf(t) !== 'name' || !(await launchApp(t, hands))) throw err;
      return read();
    });
    if (!f) looked('read_window', t, t0, { app: res.window?.app, reason: 'antigo', sure: false });
    else looked('read_window', t, t0, mine ? { app: f.window.app, layer: f.layer, display: f.display, reason: f.reason, sure: f.sure, skipped: f.skipped }
      : { app: res.window.app, display: screenOf(f, res.window.bounds), reason: t === 'front' ? f.reason : kindOf(t) === 'id' ? 'id' : 'nome', sure: t !== 'front' });
    lastRead = { win: res.window.id, app: res.window.app, title: res.window.title ?? '', controls: res.controls, turn };
    settleFocus(res.window.app, res.controls);
    if (all?.windows) sawWindows(res.window.app, [res.window.id, ...all.windows.filter((w) => w.app === res.window.app).map((w) => w.id)]);
    const others = (all?.windows ?? []).filter((w) => w.app === res.window.app && w.id !== res.window.id).length;
    const apart = named && f && t !== 'front' && !mine && res.window.id !== f.window?.id;
    const head = `${apart ? otherWindow(f) : ''}${res.window.app}${res.window.title ? ` — ${res.window.title}` : ''}${f && (mine || t === 'front') ? ` (${focusSays(f).trim()})` : ''}${others ? ` (front window; ${res.window.app} has ${others} more, which draw with text also searches)` : ''}`;
    if (!res.controls.length) return `${head}\n${res.note}`;
    return `${head}\n${controlList(res.controls, res.texts)}${res.elsewhere?.length ? `\nElsewhere on the page (scrolled out of view): ${res.elsewhere.join(' | ')}` : ''}`;
  }
  // A yes/no in an input bubble. Stop (or the turn ending) counts as no.
  // Only the yes/no is skipped (skipAllow: the user turned "Skip Allow prompts" on). BLOCK verdicts never reach here.
  // review: what the overlay's review card shows (safety.mjs makeReview: kind, action, app, target, the exact text);
  // only a click on its Approve says yes there, and no answer in time is a no the model is told about.
  // always (as mcp.mjs): asked even with Skip Allow on (risky clicks, submits, click_at, commands that ask, overwrites,
  // skills). cardOnly: the review card or nothing; never a plain yes/no (the setup guide's typed y), and only 'yes' (a
  // click on Approve) counts.
  async function confirm(question, ctx, review = null, always = false, cardOnly = false) {
    if (!always && skipAllow()) return true;
    const answer = await ask({ placeholder: question, choices: [$t('Approve'), $t('Decline')], ...(review ? { review: makeReview(review) } : {}), ...(cardOnly ? { cardOnly: true } : {}) }, ctx?.signal);
    if (answer === REVIEW_TIMED_OUT) throw new Error(`${userName} didn't answer the review in time, so I didn't do it (no answer counts as no). Tell them in a few words; ask again only if they still want it.`);
    return cardOnly ? answer === 'yes' : isYes(answer);
  }
  // Keys that send or submit what was typed: Return/Enter (with any modifiers, keypad too), Mail's Cmd+Shift+D,
  // Outlook's Alt+S.
  const SUBMIT_KEY = /^(?:(?:cmd|command|ctrl|control|shift|opt|option|alt|meta|super|win|cmdorctrl)\+)*(?:return|enter|kpenter|kp_enter|keypadenter|numpadenter|numenter)$|^(?:(?:cmd|command|ctrl|control)\+shift|shift\+(?:cmd|command|ctrl|control))\+d$|^alt\+s$/;
  const isSubmitKey = (key) => SUBMIT_KEY.test(String(key ?? '').toLowerCase().replace(/\s+/g, ''));
  // Keys that delete the thing selected: Delete with a modifier (Finder's Cmd+Delete, Windows' Shift+Delete), or alone in
  // an app of files, photos or messages when the plan typed nothing for it to edit.
  const DELETE_KEY = /^(?:(?:cmd|command|ctrl|control|shift|opt|option|alt|meta|super|win|cmdorctrl)\+)*(?:delete|del|backspace|back|forwarddelete)$/;
  const FILES_APP = /\b(finder|explorer|nautilus|dolphin|nemo|thunar|files|photos|calendar|reminders|contacts)\b/i;
  const deletesWith = (key, picked) => { const m = DELETE_KEY.exec(String(key ?? '').toLowerCase().replace(/\s+/g, '')); return !!m && (/(?:cmd|command|ctrl|control|shift|meta|super|win|cmdorctrl)\+/.test(m[0]) || picked); };
  // What the focus is on (this request), when Space or Return there needs a yes: { turn, app, label } for a risky
  // button (or one that may be: maybeRisky), label null for something the app can't name (Tab moved the focus, or the
  // control has no name). null: a field, or a control known to be harmless.
  let focused = null;
  const TAB_KEY = /^(?:(?:shift|opt|option|alt)\+)*tab$/i, SPACE_KEY = /^(?:(?:shift\+)?space(?:bar)?|)$/i;
  const plainKey = (key) => String(key ?? '').replace(/\s+/g, '');
  const isSpaceKey = (key) => String(key ?? '') !== '' && SPACE_KEY.test(plainKey(key));
  const FIELD_ROLE = /field|area|combo/i;
  // A fresh list of the window's controls says what has the focus: a risky button is known by its name from here on, a
  // field or another named control isn't in doubt any more, and one with no name stays in doubt.
  function settleFocus(app, controls) {
    const c = (controls ?? []).find((x) => x.focused), name = String(c?.label ?? '').trim();
    if (focused?.turn !== turn) focused = null;
    if (!c || (!name && !FIELD_ROLE.test(c.role ?? ''))) return;
    focused = !FIELD_ROLE.test(c.role ?? '') && (isRiskyControl(c) || maybeRisky(wholeName(c))) ? { turn, app, label: name, name: c.name, cut: c.cut } : null;
  }
  // Where an act plan types: { app, title, kind, win, controls } (placeKind: message, email, terminal, editor, page,
  // other, or unknown when it can't be told). It goes by the app and, in a browser, the page's address; the title only
  // counts where neither says anything. look: ask the helper too, for the window the plan will type in as it is now
  // (a window read before may show another app's or tab's content by now). fields: also what its controls are, for an
  // e-mail (a chat can share its window) and a code editor (its terminal).
  async function placeOf(asked, look, fields = false) {
    const generic = /^(?:front|(?:web |my )?browser)$/i.test(asked), read = lastRead?.turn === turn ? lastRead : null;
    const same = read && (asked === 'front' || (read.app ?? '').toLowerCase().includes(asked.toLowerCase()) || /^browser$/i.test(asked));
    // A chat, a terminal or a text editor asked for by its name is known already.
    const known = (x) => ['message', 'terminal'].includes(placeKind(x)) || (!generic && placeKind(x) === 'editor' && !isCodeEditor(x));
    let app = same ? read.app ?? '' : generic ? '' : asked, title = same ? read.title ?? '' : '', words = title, id = '', url = '', win = null;
    const browser = () => isBrowserApp(app) || (!app && generic && asked !== 'front');
    if (look && !known(app)) {
      const spec = same ? `window:${read.win}` : asked === 'front' ? 'front' : `app:${asked}`;
      const at = (...args) => hands(...args).catch(() => null);
      let [w, f] = await Promise.all([at('locate', spec), at('front')]);
      win = w?.window ?? null;
      if (!win && !same) return { app, title, kind: 'unknown' };
      if (win?.app) app = win.app;
      title = win?.title || title;
      words = `${words} ${win?.title ?? ''}`;
      if (f?.app && f.app === app) {
        id = f.bundle ?? f.exe ?? '';
        // The address is the front window's: another window of the browser has one nobody read.
        const front = !browser() || !win || spec === 'front' ? win : (await at('locate', 'front'))?.window;
        if (browser() && win && front?.id === win.id) {
          url = f.url ?? '';
          if (!url) { const again = await at('front'); if (again?.app === app) url = again.url ?? ''; }
          title = f.title || title;
          if (url) words = title;
        }
        // Its words can add a question about a page with no address, never settle one.
        if (!url) words += ` ${f.title ?? ''} ${f.url ?? ''}`;
      } else if (f?.app && asked === 'front' && !same) return { app, title, kind: 'unknown' }; // another app came to the front meanwhile
      if (same && !win && placeKind(app, words, { id, url }) === 'email') return { app, title, kind: 'unknown' };
    }
    let kind = placeKind(app || (browser() ? 'browser' : ''), words, { id, url }), controls = null;
    if (look && fields && (kind === 'email' || (kind === 'editor' && isCodeEditor(app)))) {
      const c = await hands('ui', win ? `window:${win.id}` : `app:${app}`, 'controls').catch(() => null);
      controls = Array.isArray(c?.controls) && (!c.window?.app || c.window.app === app) ? c.controls : null;
      if (kind === 'editor' && isShellField(controls?.find((x) => x.focused)?.label)) kind = 'terminal';
    }
    return { app, title, kind, win: win?.id ?? null, url, controls };
  }
  // Does this line break in an e-mail need a yes? Only one typed in the e-mail's own text is just a new line. land: where
  // typing lands ({ label } of the field, or odd: nobody knows). A chat box in the same window (Google Chat in Gmail),
  // a search, a Tab before the line break (it can move to Send) or any other key code in the text asks.
  function mailBreakAsks(s, place, land) {
    const text = String((s.do === 'choose' ? s.option : s.text) ?? '');
    if (s.do === 'choose' || /[\u0000-\u0008\u000e-\u001f\u007f]|\t+ |\t[\s\S]*[\n\v\f\r\u0085\u2028\u2029]/.test(text)) return true;
    if (s.do === 'type' && land.odd) return true;
    const field = mailFieldKind(s.do === 'fill' ? s.field ?? s.label : s.do === 'set' ? s.label : land.label);
    if (field) return field !== 'mail';
    if (!place.controls) return true;
    return place.controls.some((c) => FIELD_ROLE.test(c.role ?? '') && mailFieldKind(c.label) === 'chat');
  }
  // Where typing lands before a plan's first step: the control with the focus, when it says so.
  function mailFocus(place) {
    const c = (place.controls ?? []).find((x) => x.focused);
    if (!c) return { label: '' };
    const field = FIELD_ROLE.test(c.role ?? '');
    if (/button|link|check|radio|menu|tab\b|switch/i.test(c.role ?? '') || (field && !String(c.label ?? '').trim() && isBrowserApp(place.app))) return { odd: true };
    return { label: c.label ?? '' };
  }
  // The text typed in an e-mail since its last Send, over every call and request: the card of a Send shows all of it.
  // items: { field, text } in the order typed; a field filled again has only its last text.
  let mailDraft = null;
  // What sends an e-mail for sure: anything else (a Return on its own, "Send file") leaves its text for the next card.
  const SENT_KEY = /^(?:(?:cmd|command|ctrl|control)\+(?:return|enter)|(?:cmd|command)\+shift\+d|shift\+(?:cmd|command)\+d|alt\+s)$/i;
  const OPENS_SEND = /(?:^|[^\p{L}])(?:envi[oa]r?|send)(?!\p{L})/iu;
  const SENT_LABEL = /^\s*(?:enviar|send)(?: (?:agora|now|e-?mail|mensagem|message))?\s*$/i;
  // to: the field typing lands in, when the plan put the cursor there. all: over everything the field has (select all before it).
  const mailItem = (s, to = '', all = false) => {
    const text = String(s?.text ?? '');
    if (!['type', 'fill', 'set'].includes(s?.do) || text === '') return null;
    const field = s.do === 'type' ? '' : String(s.do === 'fill' ? s.field ?? s.label ?? '' : s.label ?? s.id ?? '').trim().toLowerCase();
    return mailFieldKind(field) === 'search' ? null : { field, text, ...(to && !field ? { to } : {}), ...(all && s.do === 'type' ? { all } : {}) };
  };
  const putMail = (items, x) => (x ? [...items.filter((y) => (x.field ? y.field !== x.field : x.all !== true || y.turn != null || y.field)), x] : items);
  const addMail = (items, s, to, all) => putMail(items, mailItem(s, to, all));
  const mailText = (items) => items.map((x) => x.text).join('\n');
  // A desktop e-mail app has a window for each message: in a later request only the same one goes on with its text.
  const draftFor = (place) => (mailDraft && place.app && mailDraft.app === place.app && (mailDraft.turn === turn || isBrowserApp(place.app) || mailDraft.win === place.win) ? mailDraft.items : []);
  // Text the helper types is typed key by key, so a line break in it is Return: in a chat, an email or a terminal it
  // sends or runs what came before it. (Tab then Space there presses the button next to the text.)
  const BREAKS = new RegExp(`${TYPED_KEYS.source}|\\t+ `);
  const breaksIn = (s) => ['type', 'fill', 'set', 'choose'].includes(s?.do) && BREAKS.test(String((s.do === 'choose' ? s.option : s.text) ?? ''));
  const breaksCard = (place, text) => ({
    question: $t`Type this in ${place.app || computerName()}? A line break works like Enter there, so it could be sent or run straight away.`,
    review: { kind: place.kind === 'message' ? 'send' : 'other', action: $t('Type text with line breaks'), app: place.title && place.app ? `${place.app} — ${place.title}` : place.app, text, textKind: place.kind === 'terminal' ? 'command' : 'message', risk: $t('A line break works like Enter there, so it could be sent or run straight away.') },
  });
  const SENDS = ['message', 'terminal', 'unknown'];
  // What an act plan types (type, fill, set) before its step at `upTo`: the exact text a Send would send.
  const typedBefore = (steps, upTo = steps.length) => steps.slice(0, upTo).filter((s) => ['type', 'fill', 'set'].includes(s?.do) && String(s.text ?? '') !== '').map((s) => String(s.text)).join('\n');
  // The text typed in a window by an earlier act_in_app call this request, for a Send clicked in a later one. items: the
  // same, by field, for a Send in a later request (addEarlier).
  let lastTyped = null;
  let sentIn = null;   // the last request a message went in
  let selected = null; // the request that left a text selected, and whether it's all of it: { turn, all }
  // A field with text in the window as it was last read in this request, other than a search.
  const drafted = (app) => lastRead?.turn === turn && !!app && String(lastRead.app).toLowerCase() === String(app).toLowerCase()
    && (lastRead.controls ?? []).some((c) => isField(c) && String(c.value ?? '').trim() && mailFieldKind(c.label) !== 'search');
  const typedEarlier = (app) => (lastTyped && lastTyped.turn === turn && app && lastTyped.app.toLowerCase() === String(app).toLowerCase() ? lastTyped.text : '');
  // Where a click happens, for the card: the app, and its window's title when this request read it (often the chat or
  // the recipient's name).
  const appOf = (app) => (app && !/^(front|browser)$/i.test(app) ? app : lastRead?.turn === turn ? lastRead.app : '');
  // own: typed is this step's own text (typed since the plan's last card), never text from an earlier call.
  // c: the button's words, or the control ({ label, name, cut }): a long name is short in the title, with a "…", and
  // whole below it; one that came cut says so.
  const shortName = (c) => { const name = typeof c === 'string' ? c : wholeName(c), short = [...name.slice(0, 200)].slice(0, 80).join(''); return c.cut || short.length < name.length ? `${short}…` : name; };
  const clickReview = (c, app, typed, own = false) => {
    const a = appOf(app), read = a && lastRead?.turn === turn && lastRead.app === a ? lastRead.title : '', name = typeof c === 'string' ? c : wholeName(c);
    const kind = reviewKind(riskyKind(name) ?? name.slice(0, NAME_MAX));
    // A chat app's title may be a notice about somebody else, or a menu: only a Send shows it, when somebody in its window
    // goes by it, and nothing is sent until the open chat has that name (addEarlier).
    const who = titleWho(read, a), title = !read || placeKind(a, read) !== 'message' || (kind === 'send' && who.length && lastRead.controls?.some((x) => !FIELD_ROLE.test(x.role ?? '') && who.includes(String(x.label ?? '').split(/[,\n]/)[0].trim()))) ? read : '';
    return { kind, action: $t`Click "${shortName(c)}"`, app: title ? `${a} — ${title}` : a, target: c.cut ? `${name}…` : name, targetKind: 'button', text: typed || (own ? '' : typedEarlier(a)), textKind: 'message', ...(c.cut ? { risk: $t("This name came cut, so I can't see all that it does.") } : {}) };
  };
  // The card of a Send shows the text only as the window has it now, with what the plan types before the Send; when that
  // can't be told for sure, it says so (typedbefore.mjs). Changes the review. draft: an e-mail's items; wrote: what the
  // plan typed since its last card; ran: what it typed already, when it has stopped in the middle. own: a card of this
  // plan came before, and showed the rest. moved: a step before this one may change what the window shows. kind: where
  // (placeKind), looked up when not given. typing: the card is for typing, not for a step after it. names: the words the
  // plan opened the chat with. after: read again, or in the middle of the plan: it may take longer. touch: where the plan is
  // about to type (readTyped): a text it would replace shows on the card too, on its own (review.draft). guard: nothing is
  // sent, so the plan's own words are all there is.
  // Gives what the card is about, to be read again just before it's sent (settle), or null when it sends no message.
  const thisTurn = (x) => x.turn == null || x.turn === turn;
  const cantRead = (review) => { delete review.text; review.risk = [$t("I couldn't read the text. Check it in the window before approving."), review.risk].filter(Boolean).join(' '); };
  const reader = () => {
    const signal = handsSignal();
    return async (args, ms) => {
      if (signal?.aborted) throw new Error('Stopped by the user.');
      const r = await runHands(args, { timeout: ms, ...(signal ? { signal } : {}) });
      return JSON.parse(r.stdout.trim().split('\n').pop() || '{}');
    };
  };
  const readMs = (after) => (Number(process.env.JARVIS_TYPED_MS) || READ_MS) * (after ? 3 : 1);
  // The last look, a short one, right before a Send or a text is replaced (asSeen).
  const still = async (seen) => {
    const signal = handsSignal(), yes = await asSeen(reader(), seen, readMs(true));
    if (signal?.aborted) throw new Error('Stopped by the user.');
    return yes;
  };
  async function addEarlier(review, spec, { app = '', draft = [], wrote = [], ran = [], own = false, key = false, moved = false, kind = '', typing = false, names = [], touch = [], guard = false, after = false } = {}) {
    const erases = review.kind === 'delete' && touch.length > 0;
    if ((['delete', 'pay'].includes(review.kind) && !erases) || (review.kind === 'other' && review.targetKind === 'button')) return null; // sends nothing ("Sign out")
    const sends = review.kind === 'send', a = app.toLowerCase();
    if (!kind || (sends && isBrowserApp(app) && !['message', 'email', 'page'].includes(kind))) kind = isBrowserApp(app) ? (await placeOf(app, true)).kind : placeKind(app);
    const mail = kind === 'email' || draft.length > 0, messaging = mail || kind === 'message' || (!isBrowserApp(app) && isChatApp(app));
    const near = (x) => !a || a.includes(x.app.toLowerCase()) || x.app.toLowerCase().includes(a);
    // A terminal's text is all it ever printed: only one typed in an earlier request is looked for there.
    const old = (x) => x.turn != null && (kind !== 'terminal' || !thisTurn(x));
    const next = (draft.length ? draft : wrote).filter((x) => x.turn == null);
    const kept = [...(ran.length ? [{ app, items: ran.map((x) => ({ ...x, here: true })) }] : []),
      ...(draft.length ? [{ app: mailDraft?.app ?? app, mail: true, items: draft }] : own || typing ? [] : [mailDraft && { ...mailDraft, mail: true }, lastTyped].filter((x) => x && near(x))),
    ].map((x) => ({ ...x, items: x.items.filter((y) => y.here || old(y)) })).filter((x) => x.items.length);
    // Nothing of a message and nothing typed at a cursor: the plan's own words are what goes.
    const words = guard || (typing && !sends) || (!kept.length && !(messaging && (sends || next.length)) && (kind === 'terminal' || !next.some((x) => !x.field)));
    const watch = kind !== 'terminal' && (messaging || sends || (['page', 'unknown'].includes(kind) && !!review.text));
    if (words && !watch) return null;
    const signal = handsSignal(), about = {}, is = mail ? 'mail' : messaging ? 'chat' : 'page';
    const got = await readTyped(reader(), spec, { kept, next, kind: is, sends: sends && messaging, key: key && review.targetKind !== 'button', moved, typing, names, touch, about: watch ? about : null, ms: readMs(after) });
    if (signal?.aborted) throw new Error('Stopped by the user.');
    let unread = false;
    if (words || erases); // only the window is told
    else if (got?.parts) review.text = got.parts.map((p) => p.text).join('\n');
    else if (got || (review.text && !next.length && !typing)) { cantRead(review); unread = true; }
    if (!watch) return null;
    // A key the plan edits with (cut, delete): what comes out of it isn't told.
    if (touch.some((x) => x.cut) && next.length && !erases && is !== 'page' && !unread) { cantRead(review); unread = true; }
    if (loses(about)) {
      if (about.old) review.draft = about.old;
      else review.risk = [$t("I couldn't read the field. It may have a text there, which would be replaced."), review.risk].filter(Boolean).join(' ');
    }
    // The chat as it is now, not as an earlier look had it.
    const { app: on, ...seen } = about, title = seen.who && is === 'chat' ? seen.who : seen.title, inApp = review.app || on || '';
    // Before anything ran, a name is only shown when it's sure: whose chat it is, or the window the message goes in.
    const named = is === 'chat' ? seen.who : (sends || mail) && ![on, inApp].some((x) => String(x ?? '').toLowerCase().includes(title?.toLowerCase()));
    // (A chat with no name shows none: its title may be a notice.)
    const adds = !!seen.blind && !touch.some((x) => x.over);
    if (guard && adds && unnamed({ ...seen, kind: is })) review.app = inApp.split(' — ')[0];
    else if (title && title !== inApp && !moved && (after || named || / — /.test(inApp))) review.app = `${(after && on) || inApp.split(' — ')[0]} — ${title}`;
    const typedOnly = words && !typing ? mailText(next.filter((x) => !SECRET.test(x.field))) : review.text;
    return { ...seen, over: seen.over ?? (is === 'page' ? next.some((x) => x.field || x.all) : touch.some((x) => x.over)), kind: is, text: typedOnly, unread: unread || !review.text, before: next.length, todo: touch.length, typing, moved, adds };
  }
  // A Send's card, and the look at its window after the yes: only what the card showed goes. When the chat, who it goes to
  // or the text isn't that any more, or can't be read, nothing is sent: a new card shows what's there now, up to
  // SEND_CARDS in all. So does typing in the place of a text that's there. g: { look, ask, no, seen, n, start, guard }: look
  // gives { review, seen }, ask shows a card and gives its yes, no is the error of a no, start is where the plan starts to
  // type it, guard says nothing is sent, so it only asks about a text that would be replaced.
  const SEND_CARDS = 3;
  // What they are told, on screen and aloud, when a message stays unsent.
  // words: the text is there; lost: it was typed, but it isn't (or can't be read); sent: a message of this request went before.
  const leftText = (unsure, words, wanted, { lost = false, sent = false } = {}) => (unsure === 'changed' ? [$t("The chat or the text changed right before sending, so I didn't send it."), lost ? $t('Check whether the text is still in the window.') : words ? $t('The text stayed there as a draft, not sent.') : ''].filter(Boolean).join(' ')
    : unsure !== 'mail' && (lost || (sent && !words)) ? [unsure && $t("I couldn't tell whose chat this is, so I didn't send it."), lost ? (unsure ? $t('Check whether the text is still in the window.') : $t("I didn't send it. Check whether the text is still in the window.")) : $t("The message before this one was sent. This one wasn't.")].filter(Boolean).join(' ')
    : unsure === 'break' ? $t("I couldn't tell whose chat this is, and typing a line break would send it. I wrote nothing.")
    : unsure && unsure !== 'mail' ? (words ? $t("I couldn't tell whose chat this is, so I didn't send it. The text is there: check it and press Send.") : wanted ? $t("I couldn't tell whose chat this is, so I didn't write or send anything.") : $t("I couldn't tell whose chat this is, so I didn't send it. Check it and press Send."))
    : unsure ? $t("I couldn't confirm the e-mail, so I didn't send it. Check it and press Send.")
    : words ? $t('The text stayed there as a draft, not sent.') : $t('Nothing was written.'));
  const LEFT_AS_DRAFT = 'What was typed stays in the window as a draft', NOTHING_WRITTEN = 'Nothing was written';
  const LOST = "What was typed couldn't be found in the window", ONE_SENT = "The message before this one was sent; this one wasn't, and nothing of it was written";
  const OTHER_WAY = "Don't try it another way (a key, click_at, another app or another call), now or if they ask again, while it can't be told";
  const CHAT_UNKNOWN = (typing) => `I couldn't tell whose chat is open${typing ? ', and the text has a line break, which would send it' : ''}, so nothing was sent (nothing after it ran either). ${OTHER_WAY}: tell them in a few words to check whose chat it is and send it themselves.`;
  const MAIL_CHANGED = `The e-mail couldn't be confirmed after the yes (it changed, or couldn't be read whole), so nothing was sent (nothing after it ran either). ${OTHER_WAY}: tell them in a few words to check it and press Send themselves.`;
  const JUST_CHANGED = `The chat or the text changed right before it was sent, after the yes, so nothing was sent (nothing after it ran either). Tell them that in a few words and to check the window; don't try again unless they ask.`;
  const isMessage = (seen) => ['chat', 'mail'].includes(seen?.kind);
  const stopAt = (g, now, message, more = {}) => Object.assign(new Error(message), { refused: true, start: g.start, about: now.seen?.kind, ...more });
  // Nothing is sent nor replaced on purpose: only typing where there may be a text of theirs (it's added at its end). It's
  // asked first even with no name to show.
  const justAdds = (g, seen) => !!g.guard && !!seen?.adds;
  async function showCard(g, now) {
    if (unnamed(now.seen) && !justAdds(g, now.seen)) {
      throw stopAt(g, now, CHAT_UNKNOWN(g.typing), { unsure: g.typing ? 'break' : 'chat' });
    }
    g.n = (g.n ?? 0) + 1;
    let yes;
    try { yes = await g.ask(now.review); } catch (e) { throw Object.assign(e, { refused: true, start: g.start, about: now.seen?.kind }); }
    if (!yes) throw Object.assign(g.no(), { refused: true, start: g.start, about: now.seen?.kind });
    g.seen = now.seen;
  }
  // ready: what is done in the window before the last look at it.
  async function settle(g, place = false, ready = null) {
    for (let late = 0; ;) {
      const now = await g.look(), seen = now.seen, free = g.guard && (!loses(seen) || (g.n > 0 && justAdds(g, seen) && unnamed(seen) && unnamed(g.seen) && g.seen.win === seen.win));
      if (!seen?.mixed) {
        if (free) g.seen = seen;
        if (free || (g.n && (!g.seen || (seen && sameSend(g.seen, seen, place))))) {
          await ready?.(seen);
          // (Typing where nothing could be read, which only adds to what's there, has nothing to look at again.)
          if (!g.seen || (free && seen.win == null) || (place && !seen.fields && !seen.over) || (await still(seen))) return seen;
        } else {
          // An e-mail approved with only the warning isn't asked about again: it goes as it was, or not at all.
          if (g.seen?.kind === 'mail' && g.seen.unread && !g.seen.todo && !place) throw stopAt(g, now, MAIL_CHANGED, { unsure: 'mail' });
          if (g.n >= SEND_CARDS) throw stopAt(g, now, `${userName} was asked ${SEND_CARDS} times, but the chat and the text couldn't be confirmed (they changed, or couldn't be read), so nothing was sent (nothing after it ran either). Tell them that in a few words; don't try again unless they ask.`);
          await showCard(g, now);
          continue;
        }
      }
      // It changed between one read and the next: look again.
      if (++late < 3) continue;
      if (seen?.kind === 'mail') throw stopAt(g, now, MAIL_CHANGED, { unsure: 'mail' });
      throw stopAt(g, now, seen?.kind === 'chat' ? CHAT_UNKNOWN(false) : 'The window kept changing while it was read, so nothing was sent (nothing after it ran either). Tell them that in a few words.', seen?.kind === 'chat' ? { unsure: 'chat' } : {});
    }
  }
  // Runs the step a yes was for: run(expect) hands the helper what to look at once more in the same breath (expectOf).
  // When it isn't that any more the helper does nothing: only something that doesn't matter (a counter in the title), as
  // a new look tells, lets it try again; else it isn't sent.
  async function sendAs(g, seen, run) {
    for (let k = 0; ; k++) {
      try { return await run(expectOf(seen)); } catch (err) {
        if (!err?.changed) throw err;
        const now = await g.look();
        if (k >= 2 || !seen || now.seen?.mixed || !sameSend(seen, now.seen) || !(await still(now.seen))) throw stopAt(g, now, JUST_CHANGED, { unsure: 'changed' });
        seen = now.seen;
      }
    }
  }
  // What a plan that stopped at step i typed before it (before: in the plan it goes on from), in the window as it is now.
  const ranItems = (plan, i, before) => plan.steps.slice(0, i).reduce((items, s) => addMail(items, s), before ? [{ field: '', text: before, turn }] : []).map((x) => ({ ...x, turn }));
  // A key that presses something nobody can name.
  const blindReview = (key, app, text) => ({ kind: 'other', action: $t`Press ${key}`, app, target: key, targetKind: 'item', text, textKind: 'message', risk: $t("I can't tell what has the focus; it could send, pay or delete.") });
  // A command that needs a yes: deleting (rm, trash…) shows the files it names; anything else, the folder it runs in.
  // The kind goes by the programs it runs, never their arguments (cp post.txt isn't sending anything).
  // One that deletes files, moves them to the Trash or writes over one says so, and which ones, however it's written.
  const commandReview = (command, cwd, reason) => {
    let gone = null;
    try { gone = commandErases(command, HOME, { cwd }); } catch {} // the card below still asks
    if (gone) {
      const [action, risk] = { delete: [$t('Delete files'), $t('This deletes files.')], trash: [$t('Move files to the Trash'), $t('These files go to the Trash.')], replace: [$t('Overwrite a file'), $t('What the file has now is replaced.')] }[gone.how];
      const said = [$t('This deletes files.'), $t('This deletes folders and everything inside them.')].includes(reason);
      const risks = said ? [gone.how === 'delete' ? reason : risk] : [risk, reason];
      return { kind: 'delete', action, target: [...gone.files, ...gone.folders].join('\n'), targetKind: gone.files.length ? 'file' : 'folder', text: command, textKind: 'command', risk: [...new Set(risks)].filter(Boolean).join(' ') };
    }
    const parts = (splitCommand(command) ?? [{ text: command }]).map((p) => String(p.text ?? '').trim().split(/\s+/).map((w) => w.replace(/^(['"])(.*)\1$/, '$2')));
    const progs = parts.map((w) => w.find((x) => !/^\w+=/.test(x) && x !== 'sudo') ?? '');
    const kinds = progs.map((x) => reviewKind(x.split(/[\\/]/).pop()));
    const kind = kinds.find((k) => k !== 'other') ?? 'other';
    const files = kind !== 'delete' ? [] : parts.flatMap((w, i) => (kinds[i] === 'delete' ? w.slice(w.indexOf(progs[i]) + 1).filter((x) => x && !x.startsWith('-')) : []));
    return { kind, action: $t('Run a command'), target: files.length ? files.join(' ') : cwd, targetKind: files.length ? 'file' : 'folder', text: command, textKind: 'command', risk: reason };
  };

  // The helper's screenshot: one window or app (even behind others), or the screen; shrunk by the helper itself.
  // display: one whole screen (from focusNow); before, after: what to say around it.
  async function handsShot(file, t, { display = null, front = t === 'front', before = '', after = '' } = {}) {
    const spec = display ? `display:${display.id}` : t === 'screen' || t === 'front' || t.startsWith('window:') ? t : `app:${t}`;
    // Shot straight away, with nothing played on screen (Jarvis only shows a "looking" tag).
    // 1568 px is Claude's own cap; a bigger image gets shrunk again and its coordinates drift. The helper shrinks it
    // itself and says the final size; an older helper doesn't, so sips does it here.
    const res = await hands('capture', file, spec, '1568');
    const size = Array.isArray(res.pixels) && res.pixels.length === 2 ? res.pixels : await fitImage(file);
    const bounds = res.window?.bounds ?? res.bounds;
    // area: what the picture covers when it's more than the window (its child windows too); bounds still tell
    // whether the window moved.
    const area = res.area ?? bounds;
    // A picture that isn't the shape of the area it's said to show would point in the wrong place: refuse to point.
    // The model's way of pointing (pixels or a 0–1000 grid), read once per screenshot: the model can change between requests.
    const scale = pointScale();
    // Another window in front now: act_in_app's "front" is no longer the window read before.
    if (front && lastRead && res.window?.id != null && res.window.id !== lastRead.win) lastRead = null;
    lastShot = !size || !bounds ? null : shotFits(area, ...size) ? { ...shotMap(area, ...size, scale), bounds, win: res.window?.id ?? null, turn } : { unmapped: true, turn };
    const what = res.window ? `the ${res.window.app} window${res.window.title ? ` "${res.window.title}"` : ''}` : display ? `${screenNo(display)}, all of it` : 'the whole screen';
    const dims = lastShot?.unmapped ? ` (it doesn't line up with the window on screen, so don't point or click by its pixels; use visible words)` : size ? shotUnits(...size, scale) : '';
    return { content: [{ type: 'text', text: `${typeof before === 'function' ? before(res) : before}Screenshot of ${what}${dims}.${after}` }, await imageBlock(file, 'image/jpeg')], window: res.window ?? null };
  }
  // A picture with the focus known: the window with the focus (no target, or 'front'), the screen it's on, every screen,
  // or another window, said to be another one.
  async function focusShot(t, f) {
    const t0 = Date.now(), at = (n = '') => path.join(os.tmpdir(), `sidekick-${Date.now()}${n}.jpg`);
    const seen = { app: f.window?.app, layer: f.layer, display: f.display, reason: f.reason, sure: f.sure, skipped: f.skipped };
    const done = ({ content }, how) => { looked('take_screenshot', t, t0, how); return { content }; };
    if (f.late && (t === 'front' || t === 'screen' || t === 'all')) return done(await handsShot(at(), t === 'front' ? t : 'screen', { after: focusSays(f) }), seen);
    if (t === 'front' && f.window) return done(await handsShot(at(), `window:${f.window.id}`, { front: true, after: focusSays(f) }), seen);
    if (t === 'front' || t === 'screen' || (t === 'all' && f.displays.length < 2)) {
      const on = f.window ? ` The focus is on ${windowName(f.window)}.${f.own !== 'nenhuma' ? ` In front of it is ${APP_NAME}'s own window, left out of the picture.` : ''}${f.sure ? '' : ' (Not certain.)'}` : ' No app\'s window has the focus.';
      return done(await handsShot(at(), 'screen', { display: f.display, after: on }), t === 'front' ? seen : { ...seen, reason: 'monitor' });
    }
    if (t === 'all') {
      const content = [];
      for (const d of f.displays) content.push(...(await handsShot(at(`-${d.index}`), 'screen', { display: d, after: d.id === f.display.id && f.window ? ` The focus is on this one: ${windowName(f.window)}.` : '' })).content);
      // One place in these pictures could be on any of the screens.
      lastShot = null;
      content.push({ type: 'text', text: "To point or click by pixels, take one of a single window or screen first." });
      return done({ content }, { ...seen, reason: 'monitor' });
    }
    const mine = f.window && (t === `window:${f.window.id}` || (kindOf(t) === 'name' && sameTarget(t, f.window.app)));
    if (mine) return done(await handsShot(at(), `window:${f.window.id}`, { after: focusSays(f) }), seen);
    if (kindOf(t) === 'name') {
      const no = await notAsked(t, f);
      if (no) return done({ content: [{ type: 'text', text: no }] }, { ...seen, reason: 'recusada' });
    }
    const shot = await handsShot(at(), t, { before: otherWindow(f) });
    return done(shot, { app: shot.window?.app, display: screenOf(f, shot.window?.bounds), reason: kindOf(t) === 'id' ? 'id' : 'nome' });
  }
  /**
   * A look Balu takes by itself, for a question about the screen (sidekick.mjs autoLook): a picture of the window with
   * the focus, or its text for a model without pictures. Nothing it sees counts as a look the model took: no lastShot
   * or lastRead (a click by its pixels or ids is refused), nothing for the payment marks, no Settings page opened.
   * → { text, image } or null: a helper without `focus`, no permission, too slow, or nothing to see.
   */
  async function glance({ text = false } = {}) {
    const t0 = Date.now(), f = await focusNow();
    if (!f || f.late || (text ? !f.read || !f.window : !f.record)) return null;
    let image = null, words = '';
    if (text) {
      const res = await quietly(['ui', `window:${f.window.id}`], 4000);
      if (!res?.ok || !(res.controls?.length || res.texts?.length)) return null;
      words = `\n${controlList(res.controls ?? [], res.texts).slice(0, 8000)}`;
    } else {
      const file = path.join(os.tmpdir(), `sidekick-auto-${Date.now()}.jpg`);
      const res = await quietly(['capture', file, f.window ? `window:${f.window.id}` : `display:${f.display.id}`, '1568'], 5000);
      if (res?.ok) image = await imageBlock(file, 'image/jpeg').catch(() => null);
      else fs.unlink(file).catch(() => {});
      if (!image) return null;
    }
    looked('auto', 'front', t0, { app: f.window?.app, layer: f.layer, display: f.display, reason: f.reason, sure: f.sure, skipped: f.skipped });
    const what = f.window ? `${userName}'s ${f.window.app} window` : `${userName}'s whole screen (no app's window has the focus)`;
    return { image, app: f.window?.app ?? null, layer: f.layer ?? null, text: `${text ? `The text of ${what}, read` : `Attached: a picture of ${what}, taken`} by the app just now, on ${screenNo(f.display)}.${f.window ? focusSays({ ...f, display: null }) : ''} Answer from it. To point or click there, look with take_screenshot or read_window first.${words}` };
  }
  // target: "front" (the window you're working in), "screen" (the whole screen it's on), "all" (every screen), an app
  // name ("Safari", "Figma"), or "window:<id>" from list_windows. Apps that are open but hidden or minimised are brought
  // forward. Without a helper that knows the focus, no target is the main screen.
  async function screenshot({ target } = {}, ctx) {
    const file = path.join(os.tmpdir(), `sidekick-${Date.now()}.jpg`);
    // Windows without the helper (or when it fails on the whole screen): PowerShell's screenshot below.
    const viaHands = process.platform === 'darwin' || (process.platform === 'win32' && HANDS);
    const t0 = Date.now(), f = viaHands ? await focusNow() : null, asked = String(target ?? '').trim();
    const failed = (err) => { looked('take_screenshot', asked || 'front', t0, { reason: 'falhou', sure: false }); throw err; };
    if (f) return focusShot(asked || 'front', f).catch(failed);
    const t = !asked || asked === 'all' ? 'screen' : asked;
    const shot = viaHands ? await handsShot(file, t).catch((e) => { if (process.platform === 'win32' && t === 'screen') return null; throw e; }) : null;
    if (shot) { looked('take_screenshot', t, t0, { app: shot.window?.app, reason: 'antigo', sure: false }); return { content: shot.content }; }
    if (process.platform === 'win32') {
      // DPI-aware (or scaled displays capture only the top-left part), shrunk to Claude's 1568 px cap, and the
      // file path passed by environment variable so odd characters in it can't break the script.
      const ps = [
        'Add-Type -AssemblyName System.Windows.Forms,System.Drawing',
        "Add-Type -Name D -Namespace JarvisWin -MemberDefinition '[DllImport(\"user32.dll\")] public static extern bool SetProcessDPIAware();'",
        '[JarvisWin.D]::SetProcessDPIAware() | Out-Null',
        '$b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds',
        '$i=New-Object System.Drawing.Bitmap $b.Width,$b.Height',
        '[System.Drawing.Graphics]::FromImage($i).CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size)',
        '$s=[Math]::Min(1.0,1568.0/[Math]::Max($b.Width,$b.Height))',
        '$o=New-Object System.Drawing.Bitmap ([int]($b.Width*$s)),([int]($b.Height*$s))',
        "$g=[System.Drawing.Graphics]::FromImage($o);$g.InterpolationMode='HighQualityBicubic';$g.DrawImage($i,0,0,$o.Width,$o.Height)",
        '$o.Save($env:JARVIS_SHOT,[System.Drawing.Imaging.ImageFormat]::Jpeg)',
        // Physical size, the image size and the screen's scale, so draw can turn its pixels into overlay points.
        "Write-Output ('{0} {1} {2} {3} {4}' -f $b.Width,$b.Height,$o.Width,$o.Height,([System.Drawing.Graphics]::FromHwnd([IntPtr]::Zero).DpiX/96))",
      ].join(';');
      // -EncodedCommand (UTF-16LE base64): no quoting for Windows' command line to mangle.
      const r = await run('powershell', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(ps, 'utf16le').toString('base64')], { env: { ...process.env, JARVIS_SHOT: file } });
      if (r.err) throw new Error('Screen capture failed.');
      const [pw, ph, iw, ih, sc] = r.stdout.trim().split(/\s+/).map(Number);
      const scale = pointScale();
      lastShot = pw && iw && sc ? { ...shotMap([0, 0, pw / sc, ph / sc], iw, ih, scale), bounds: [0, 0, pw / sc, ph / sc], win: null, turn } : null;
      const data = (await fs.readFile(file)).toString('base64');
      fs.unlink(file).catch(() => {});
      return { content: [{ type: 'text', text: `Screenshot of the main display${iw ? shotUnits(iw, ih, scale, 'draw') : ''}.` }, { type: 'image', mediaType: 'image/jpeg', data }] };
    }
    if (!LINUX) throw new Error(`Screenshots aren't available on ${process.platform}.`);
    // Linux: the app takes it (the X screen, or the desktop's screenshot portal on Wayland), shrunk to Claude's cap,
    // and says what part of the desktop it covers, so draw can turn its pixels into places on screen.
    const res = await askShell({ type: 'screenshot', file });
    if (!res?.ok) { fs.unlink(file).catch(() => {}); throw new Error(res?.error || 'Screen capture failed.'); }
    const [iw, ih] = Array.isArray(res.pixels) ? res.pixels : [];
    const b = Array.isArray(res.bounds) && res.bounds.length === 4 ? res.bounds : null;
    const scale = pointScale();
    lastShot = iw && ih && b ? { ...shotMap(b, iw, ih, scale), bounds: b, win: null, turn } : null;
    const whole = t === 'screen' ? '' : ' (one app\'s window can\'t be captured alone on Linux, so this is the whole desktop)';
    return { content: [{ type: 'text', text: `Screenshot of the whole desktop${whole}${iw ? shotUnits(iw, ih, scale, 'draw') : ''}.` }, await imageBlock(file, 'image/jpeg')] };
  }

  // ---------- drawing on screen (the draw tool) ----------
  // The overlay plays a drawing a beat at a time; each beat's places are looked up just before it's sent, so a
  // walkthrough's next step is found on the screen as it is after the click. A drawing stays until it's cleared or the
  // screen changes: a new drawing in a later request replaces it (unless it edits it), the front window switching,
  // moving or closing clears it, so does a click there that changes what it shows (a link, button, tab, menu item, a
  // double-click that opens something: the user's or the agent's own), the page or document in it changing (another
  // address in a browser, another title elsewhere: keys, swipes and script-driven clicks too), and Esc or Clear all on
  // screen. All of it goes, cards too: they were about that screen. Screen marks also go at the end of a request that
  // drew nothing.
  // Parts (p1 …) stay editable meanwhile.
  const parts = createParts();
  // Pictures looked at with see_photo: a photo's labels are only drawn on one of these.
  const photos = createPhotos();
  const buttons = new Map(); // part id → the button's action, for when it's clicked
  const quizzes = new Map(); // part id → the quiz drawn there, to score what was clicked
  const lists = createLists(); // part id → a drawn checklist, with what the user changed on it
  // Parts of drawings that go by themselves (the tour, the setup showcase): about no window, so switching windows keeps them.
  const loose = new Set();
  // Cards the user pinned (ink.js): the overlay keeps them through clears and window changes, so they're remembered here too.
  const pinned = new Set();
  const keepPinned = (id) => pinned.has(id);
  const forgetInk = () => { parts.clear(keepPinned); lists.clear(keepPinned); for (const m of [buttons, quizzes]) for (const id of [...m.keys()]) if (!pinned.has(id)) m.delete(id); for (const id of [...loose]) if (!pinned.has(id)) loose.delete(id); };
  const windowBound = () => parts.ids.some((p) => !loose.has(p));
  const ink = { waits: new Map(), turn: -1, active: 0, front: '', win: null, page: '', watch: null, checks: [], fresh: new Set() };
  const inkWait = (key, ms, signal) => new Promise((resolve) => {
    const done = (v) => { clearTimeout(t); signal?.removeEventListener('abort', stop); ink.waits.delete(key); resolve(v); };
    const t = setTimeout(() => done('timeout'), ms), stop = () => done('stopped');
    // Already cut off before getting here: the abort event has fired, so it would wait the whole time.
    if (signal?.aborted) return stop();
    signal?.addEventListener('abort', stop, { once: true });
    ink.waits.set(key, done);
  });
  const clearScreenInk = (stop = false) => { parts.clearScreen(); for (const id of buttons.keys()) if (!parts.has(id)) buttons.delete(id); ui({ kind: 'agent', e: { type: 'ink_clear', screen: true, stop } }); };
  const clearAllInk = () => { forgetInk(); ui({ kind: 'agent', e: { type: 'ink_clear' } }); };
  // Cancelled: what this request drew goes (#113); cards kept from before it (draw keep) stay.
  const cancelInk = () => {
    if (!parts.ids.some((p) => !ink.fresh.has(p) && !pinned.has(p))) return clearAllInk();
    const ids = [...ink.fresh].filter((p) => parts.has(p) && !pinned.has(p));
    for (const p of ids) { parts.remove(p); buttons.delete(p); quizzes.delete(p); lists.drop(p); loose.delete(p); }
    parts.clearScreen(); for (const p of buttons.keys()) if (!parts.has(p)) buttons.delete(p);
    ui({ kind: 'agent', e: { type: 'ink_clear', screen: true, stop: true, parts: ids } });
  };
  // The window a drawing belongs to: the front window's id and place. Its title isn't part of it (a page updating
  // its title, a document being edited, isn't the screen changing).
  // Its rect and app too, so a click can be told to be in it.
  const frontWin = async () => {
    if (!HANDS) return null;
    const r = await runHands(['locate', 'front'], { timeout: 900 });
    try { const w = JSON.parse(r.stdout.trim().split('\n').pop() || '{}').window; return w ? { key: `${w.id}|${(w.bounds ?? []).map((v) => Math.round(v / 4)).join(',')}`, rect: w.bounds ?? null, app: w.app ?? '' } : null; } catch { return null; }
  };
  const frontKey = async () => (await frontWin())?.key ?? '';
  // What the front window shows: a browser's address (without the #part), else its title, less what changes on its
  // own ("(3) Inbox", "— Edited"). '' when it can't be read, which never counts as a change.
  const pageOf = ({ url, title } = {}) => (url ? String(url).replace(/#.*$/, '') : String(title ?? '').replace(/^\(\d+\)\s*/, '').replace(/\s+[—–-]\s+Edited$/i, '').trim());
  const frontPage = async () => {
    if (!HANDS) return '';
    const r = await runHands(['front'], { timeout: 900 });
    try { return pageOf(JSON.parse(r.stdout.trim().split('\n').pop() || '{}')); } catch { return ''; }
  };
  // The screen under the drawing changed: all of it fades (cards too), and the model is told nothing is there.
  function screenChanged(why) {
    forgetInk(); ink.front = ''; ink.win = null; ink.page = ''; watchClicks(false);
    for (const t of ink.checks) clearTimeout(t);
    ink.checks = [];
    ui({ kind: 'agent', e: { type: 'ink_stale' } });
    onInkGone(why);
  }
  // Has the page or document in its window changed since it was drawn?
  async function pageCheck() {
    if (!windowBound() || !ink.page || ink.active) return;
    const now = await frontPage();
    if (now && ink.page && now !== ink.page && windowBound()) screenChanged('page');
  }
  // When another window comes to the front, or that window moves or closes, the drawing no longer sits on what it was about.
  function watchStale() {
    if (!HANDS || ink.watch) return;
    ink.watch = setInterval(async () => {
      if (ink.active) return;
      if (!windowBound()) { clearInterval(ink.watch); ink.watch = null; watchClicks(false); return; }
      const [k, page] = await Promise.all([frontKey(), frontPage()]);
      if (!windowBound()) return;
      // Not read when it was drawn (the helper was slow): what's there now is what it's about.
      if (!ink.front && k) ink.front = k;
      if (!ink.page && page) ink.page = page;
      if (k && k !== ink.front) screenChanged('window');
      else if (page && page !== ink.page) screenChanged('page');
    }, 1500);
    ink.watch.unref?.();
  }
  // Steps that change what a window shows: the agent doing one is the screen changing under a drawing.
  const CHANGING = new Set(['click', 'click_text', 'press_button', 'key', 'click_at', 'choose']);
  const agentChangesScreen = () => { if (windowBound() && !ink.active) screenChanged('agent'); };
  const toClipboard = (text) => copyText(text, askShell);
  // Words read off a window's pixels (ocr-find): text in canvases and images too, which accessibility never sees.
  // Exact boxes in screen points; [] when it isn't there (or the helper can't read it).
  const ocrFind = async (where, find) => (await hands('ocr-find', where, String(find), 'all').catch(() => null))?.matches ?? [];
  // ---------- the lock on every press (presslock.mjs) ----------
  // The helper's `act` only runs from lockedAct: LOCK is what tells its call from any other. What the window says as a whole
  // (`ui … all`) stays in here.
  const LOCK = Symbol('lock'), marks = createMarks(), cards = createCard();
  const yeses = new WeakMap(); // a step → the screen its yes was given on: spent by the press, and nothing a model writes makes one
  const wasAt = new WeakMap(); // a step → the control it is about, as it was read before the plan
  let known = { turn: -1, apps: new Map() }; // the windows each app had when this request first looked at it
  let typedNow = { turn: -1, texts: [] };
  const ownWords = () => forgetOpts.turn?.()?.words ?? '';
  const isClosed = (err) => /No matching window/.test(String(err?.message ?? err));
  function sawWindows(app, ids) {
    if (known.turn !== turn) known = { turn, apps: new Map() };
    if (app && !known.apps.has(app)) known.apps.set(app, new Set(ids));
  }
  // The whole of a window, right now: { read (null: it can't be read), money, marked: is it a payment's (moneymarks.mjs)? }
  async function readAll(spec) {
    const r = await hands('ui', spec, 'all').catch((err) => { if (isClosed(err) || /Stopped by the user|needs the Balu app|Accessibility is off/.test(String(err?.message ?? err))) throw err; return null; });
    if (r?.window?.id == null) return { read: null, money: true, marked: false };
    marks.sawApp(r.window.app);
    // (Cut short, it asks. But only what it says makes it a payment's window from here on.)
    const held = marks.holds(r, turn), sign = Array.isArray(r.all) && r.all.length > 0 && moneyScreen({ ...r, whole: true });
    if (sign) marks.add(r);
    return { read: r, money: held || !r.controls?.length || moneyScreen(r) || tellsNothing(r), marked: held || sign }; // (with not one control, nobody can say what is pressed)
  }
  const BY_PLACE = ['click', 'click_text', 'press_button', 'fill', 'set', 'focus', 'choose'];
  // The step with the number its control has in this window now; null when it isn't there any more.
  const placed = (s, read) => {
    const was = wasAt.get(s);
    if (s.id == null || !was || !read) return s;
    const c = rematch(was, read.controls ?? [], s.id);
    return c ? { ...s, id: c.id } : null;
  };
  // A text editor's own text area, where keys only write (its lines go in whatever it says), and a terminal's line until
  // Return: only in an app known by its whole name, letter by letter, never a page, a one-line field, nor a code.
  const onlyWrites = (s, read, asked = '') => {
    const app = read?.window?.app ?? asked, controls = read?.controls ?? [], on = controls.filter((c) => c.focused), into = s.do === 'type' ? on : stepTarget(s, read);
    if (!isClearName(app)) return false;
    if (!['type', 'fill', 'set'].includes(s.do) || on.some((c) => !isField(c) || (isShellField(c.label) && breaksIn(s))) || (s.do !== 'type' && !stepTarget(s, read).every(isField)) || writesCode(s, read)) return false;
    const kind = onlyWritesIn(app, read?.window?.title ?? '');
    return (kind === 'editor' && into.length === 1 && into[0].role === 'text area') || (kind === 'terminal' && !breaksIn(s));
  };
  // Return where an address was typed opens it: the one that would pay, confirm or sign, unless they wrote it themselves.
  function goesTo(s, read, asked = '') {
    const text = s.do === 'key' ? '' : String((s.do === 'choose' ? s.option : s.text) ?? ''), sends = s.do === 'key' ? isSubmitKey(s.key) || /^(?:ctrl|control)\+[jm]$/i.test(plainKey(s.key)) : breaksIn(s);
    if (!sends || !isBrowserApp(read?.window?.app ?? asked)) return '';
    const bar = addressBar(read), on = hasFocus(read);
    if (!bar && s.do !== 'fill' && s.do !== 'set' && cursorIn(read)) return ''; // a field of the page's
    const has = String((bar ?? on)?.value ?? ''), last = typedNow.turn === turn ? typedNow.texts.at(-1) ?? '' : '';
    return [has, ...[text, has + text, last, last + text].flatMap((x) => x.split(/[\n\r\t]+/))].map((x) => x.trim()).find((x) => x && !/\s/.test(x) && riskyAddress(x) && !saidAddress(x, ownWords())) ?? '';
  }
  const BEHIND = 6; // how many windows behind another one are read
  // The window a step is for as it is now, with the one of the same app in front of it: a dialog or a page just opened is where
  // the step lands when it isn't in the other. → { on, reads (what must be about nothing for it to go on), step, goes, asks }
  async function lookAt(spec, s, asked = '') {
    const first = await readAll(spec), app = first.read?.window.app, front = first.read?.windows?.[0]?.id;
    let on = first, over = null;
    if (front != null && front !== first.read.window.id) over = await readAll(`window:${front}`).catch((err) => { if (isClosed(err)) return { read: null, money: true, marked: false }; throw err; });
    const isNew = !!over?.read && known.turn === turn && known.apps.has(app) && !known.apps.get(app).has(front);
    if (first.read) sawWindows(app, [first.read.window.id, ...(first.read.windows ?? []).map((w) => w.id)]);
    const there = (r) => { const p = placed(s, r); return !!p && isThere(p, r); };
    const here = BY_PLACE.includes(s.do) && there(first.read);
    if (isNew && !here) on = over;
    // What it asks may be about what is in a window behind it: the nearest ones, when it says next to nothing, or is a page or
    // of an app nobody knows. Said in full, it asks for one that speaks of money, that has more than could be read or that
    // doesn't answer (one that closed says nothing); with next to nothing, for more windows than are read too.
    const seen = here || !over ? [first] : [on, on === over ? first : over], little = saysLittle(on.read), wins = on.read?.windows ?? [];
    const behind = on.read && (little || !isKnownApp(app)) ? wins.slice(wins.findIndex((w) => w.id === on.read.window.id) + 1).filter((w) => !seen.some((r) => r.read?.window.id === w.id)) : [];
    const backs = await Promise.all(behind.slice(0, BEHIND).map((w) => readAll(`window:${w.id}`).catch((err) => { if (isClosed(err)) return { read: null, money: true, marked: false, closed: true }; throw err; })));
    if (little && behind.length > BEHIND) backs.push({ read: null, money: true, marked: false });
    const reads = [...seen, ...backs.filter((b) => little || b.marked || (b.read ? b.read.whole !== true && b.read.all?.length : !b.closed))];
    const step = placed(s, on.read), look = { on, reads, step, goes: '', asks: false, at: performance.now(), clock: Date.now() };
    return step ? { ...look, goes: goesTo(step, on.read, asked), asks: asksOn(step, look, asked) } : look;
  }
  const asksOn = (s, { on, reads }, asked = '') => !!goesTo(s, on.read, asked) || reads.some((r) => r.money && !freeOnMoney(s, r.read) && !onlyWrites(s, r.read, asked));
  const sameLook = (a, b) => a.goes === b.goes && a.reads.length === b.reads.length && a.reads.every((r, i) => sameScreen(r.read, b.reads[i].read, { was: a.step, now: b.step, seconds: (b.at - a.at) / 1000, clock: [a.clock, b.clock] }));
  // A card shown for a step by the rest of the app (a Send, a delete) is its yes here too, for the screen it was asked on.
  const yesFor = (s, spec, askIt) => async (card) => {
    yeses.delete(s);
    const look = await lookAt(spec(), s).catch(() => null), done = look && !look.asks ? null : cards.take();
    let yes;
    try { yes = await askIt(card); } finally { done?.(); }
    if (yes && look?.step) yeses.set(s, look);
    return yes;
  };
  // While a card of the lock is open, and until its press is done, nothing else goes in or is pressed: a moment's wait for
  // an answer that is about to come, then a no to whoever asked for it. A step with a yes of its own (approved) waits for as
  // long as it takes: that yes isn't lost, and its screen is looked at again after.
  async function noCardOpen(ctx, mine, approved = false) {
    for (const until = approved ? Infinity : performance.now() + 4000; cards.busy(mine); await new Promise((r) => setTimeout(r, 60))) {
      if (ctx?.signal?.aborted) throw new Error('Stopped by the user.');
      if (performance.now() > until) throw Object.assign(new Error(`A card about a press on a screen about money is waiting for ${userName}'s answer, and nothing else is typed or pressed until then, so this step (and what came after it) wasn't done. Wait for that answer before you try it again; don't do it another way.`), { refused: true, ranNothing: true });
    }
  }
  // The lock's own card: what will be pressed, by its whole name when the window has it, and why it asks.
  async function askPress(s, look, spec, ctx, { app: asked = '', text = '' } = {}) {
    const { step, on: { read } } = look, app = read?.window?.app || appOf(asked), where = app ? $t` in ${app}` : '', targets = stepTarget(step, read), c = targets.length === 1 && wholeName(targets[0]).trim() ? targets[0] : null;
    const spot = { kind: 'other', action: $t('Click a spot on the screen'), app, text, textKind: 'message', risk: $t("I can't tell what is there; it could send, pay or delete.") };
    let review;
    if (look.goes) review = { kind: 'other', action: $t('Open an address'), app, target: look.goes, targetKind: 'url' };
    else if (s.do === 'choose') review = { kind: 'other', action: $t`Choose "${shortName(String(s.option ?? ''))}"`, app, target: [c ? wholeName(c) : s.field ?? s.label, s.option].filter(Boolean).join(': '), targetKind: 'item' };
    else if (['type', 'fill', 'set'].includes(s.do)) {
      const field = s.do === 'type' ? hasFocus(read) : c, name = wholeName(field).trim() || String(s.field ?? s.label ?? '').trim();
      const secret = /password/i.test(field?.role ?? '') || SECRET.test(name);
      review = { kind: 'other', action: $t('Type this text'), app, ...(name ? { target: name, targetKind: 'item' } : {}), ...(secret ? {} : { text: String(s.text ?? ''), textKind: 'message' }), ...(field ? {} : { risk: $t("I can't tell what has the focus; it could send, pay or delete.") }) };
    } else if (s.do === 'key') {
      // Return answers the open dialog, Space presses what has the focus.
      const kind = dialogKey(s.key), dialog = kind === 'other' ? null : (await hands('dialog', spec).catch(() => null))?.dialog, on = hasFocus(read), focus = on && !isField(on) ? on : null;
      const b = kind === 'enter' ? dialog?.button ?? focus : kind === 'space' ? focus ?? (dialog?.focus?.field ? null : dialog?.focus) : null;
      review = b && wholeName(b).trim() ? clickReview(b, app, text) : blindReview(s.key, app, text);
    } else {
      const name = s.do === 'click_at' ? wasAt.get(s)?.label : c ?? (s.do === 'click_text' ? s.text : wasAt.get(s) ?? s.label);
      review = name && wholeName(typeof name === 'string' ? { label: name } : name).trim() ? clickReview(name, app, text) : spot;
    }
    const why = look.goes ? $t('Opening this address may pay, confirm or sign something.') : look.reads.some((r) => r.money && r.marked) ? $t('This screen is about money, so each press on it needs your yes.') : $t("I couldn't read this whole window, so each press in it needs your yes.");
    review.risk = [why, review.risk].filter(Boolean).join(' ');
    let yes;
    try { yes = await confirm(`${review.action}${where}? ${why}`, ctx, review, true); } catch (err) { throw Object.assign(err, { refused: true }); }
    if (!yes) throw Object.assign(new Error(`${userName} said no, so I didn't do that step (${s.do === 'key' ? `press ${s.key}` : s.do.replace('_', ' ')}; nothing after it ran either).`), { refused: true });
  }
  // Runs an act plan a press at a time: the window is read whole right before each one, a press on a screen about money (or
  // one that can't be read whole) has a yes of its own, given on that same screen, and the helper compares it once more
  // before it does anything. What presses nothing goes together. freeOnly: a key that only goes where nothing asks,
  // and about money only with the cursor in a text field (else null). An error says in `at` which window it was in.
  async function lockedAct(plan, ctx, before = '', { freeOnly = false } = {}) {
    const { steps, names: _, expect: given, ...to } = plan, asked = planApp(plan), did = [];
    let at = to.window != null ? `window:${to.window}` : to.app ? `app:${to.app}` : 'front', app = '', last = null, expected = given, i = 0, withYes = false, card = null;
    const go = async (group, expect) => {
      const { app: _a, window: _w, ...rest } = to, where = at.startsWith('window:') ? { window: +at.slice(7) } : at.startsWith('app:') ? { app: at.slice(4) } : {};
      last = await hands('act', JSON.stringify({ ...rest, ...where, ...(expect ? { expect } : {}), steps: group }), LOCK);
      did.push(...(last.done ?? []));
      if (last.window?.id != null) at = `window:${last.window.id}`;
    };
    const soon = async () => { if (ctx?.signal?.aborted) throw new Error('Stopped by the user.'); await new Promise((r) => setTimeout(r, 60)); };
    const waits = (s) => s?.do === 'wait' || (s?.do === 'scroll' && s.id == null);
    const calm = (s) => (['type', 'fill', 'set'].includes(s?.do) ? !/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(String(s.text ?? '')) : s?.do === 'key' && /^(?:cmd|command|ctrl|control)\+a$/i.test(plainKey(s.key)));
    // One press, or a run of steps that press nothing. → how many steps went, or null (freeOnly).
    async function one() {
      const s = steps[i];
      for (let asks = 0, late = 0; ;) {
        await noCardOpen(ctx, card, yeses.has(s));
        if (!card && yeses.has(s) && !(card = cards.take())) { await soon(); continue; }
        const yes = yeses.get(s);
        let look;
        try { look = await lookAt(at, s, asked); } catch (err) {
          // The window a step before was in closed: the app's own front one, as the helper does in the middle of a plan.
          if (!isClosed(err) || !i || !app || !at.startsWith('window:')) throw err;
          at = `app:${app}`; app = '';
          continue;
        }
        const read = look.on.read;
        app = read?.window.app ?? app;
        if (!look.step) throw new Error(STALE_ID);
        if (read) at = `window:${read.window.id}`;
        if (freeOnly && (look.asks || (look.reads.some((r) => r.money) && !cursorIn(read)))) return null;
        if (look.asks && !(yes && sameLook(yes, look))) {
          if (!card && !(card = cards.take())) { await soon(); continue; } // somebody else's came first
          if (++asks > SEND_CARDS) throw Object.assign(new Error(`${userName} was asked ${SEND_CARDS} times, but the screen kept changing, so nothing more was pressed. Tell them that in a few words; don't try again unless they ask.`), { refused: true });
          await askPress(s, look, at, ctx, { app: asked, text: [before, typedBefore(steps, i)].filter(Boolean).join('\n') });
          yeses.set(s, { ...look, own: true });
          continue;
        }
        const group = [look.step];
        if (calm(s) && !yes) for (let k = i + 1; calm(steps[k]); k++) {
          const next = placed(steps[k], read);
          if (!next || (BY_PLACE.includes(next.do) && !isThere(next, read)) || asksOn(next, look, asked)) break;
          group.push(next);
        }
        const target = group.length === 1 ? stepTarget(look.step, read) : [], same = (c) => ({ role: c.role, label: c.label ?? '', ...(c.name != null ? { name: c.name } : {}) });
        const focus = ['key', 'type'].includes(s.do) && (yes || look.reads.some((r) => r.money)) ? hasFocus(read) : null; // where its keys go
        // With a yes, every line of the window too. (A helper that can't tell it whole has only its texts, looked for in no order.)
        const its = (r) => (!r || Array.isArray(r.all) ? r : { all: [...(r.texts ?? []), ...(r.elsewhere ?? [])] }), all = yes && read ? everyLine(its(read), its(yes.on.read)) : [];
        const expect = !read ? expected : { ...expectOf({ win: read.window.id, raw: read.window.title ?? '', controls: read.controls }), ...expected, ...(yes && Array.isArray(read.all) ? { all } : { lines: [...new Set([...all.filter((x) => typeof x === 'string' && x.trim() && !x.startsWith('…(')), ...(expected?.lines ?? [])])] }),
          ...(target.length === 1 ? { target: { id: target[0].id, ...same(target[0]) } } : {}),
          ...(read.url != null ? { url: read.url } : {}), ...(Array.isArray(read.windows) ? { windows: read.windows.map((w) => w.id) } : {}), ...('dialogs' in read ? { dialogs: read.dialogs } : {}), ...(focus ? { focus: same(focus) } : {}) };
        if (cards.busy(card)) continue; // one opened while this was being read
        yeses.delete(s); // spent, whatever comes of the press
        withYes = !!yes || !!s.confirmed;
        for (const r of look.reads) if (r.marked && !group.every((x) => freeOnMoney(x, r.read))) marks.pressed(r.read, turn);
        if (typedNow.turn !== turn) typedNow = { turn, texts: [] };
        for (const x of group) if (['type', 'fill', 'set'].includes(x.do)) typedNow.texts.push(String(x.text ?? ''));
        try { await go(group.map((x) => (yes?.own ? { ...x, confirmed: true } : x)), expect); } catch (err) {
          if (!err?.changed || expected) throw err;
          if (++late < 4) continue; // nothing was done: look again (and, about money, ask again)
          delete err.changed;
          throw Object.assign(err, { message: "The window kept changing right before this step, so I didn't do it. Tell them that in a few words." });
        }
        expected = undefined;
        if (s.do === 'key' && isSubmitKey(s.key) && addressBar(read)) marks.leave(); // an address of its own isn't where a payment led
        else if (s.do === 'key' && turnsPage(s.key) && isBrowser(app)) marks.aside(); // nor is another tab
        return group.length;
      }
    }
    try {
      while (i < steps.length) {
        if (ctx?.signal?.aborted) throw new Error('Stopped by the user.');
        withYes = false;
        let n = 0;
        while (waits(steps[i + n])) n++;
        if (n) { await noCardOpen(ctx, null); await go(steps.slice(i, i + n)); }
        else try { if ((n = await one()) == null) return null; } finally { card?.(); card = null; }
        i += n;
      }
      return { ...last, done: did };
    } catch (err) {
      if (i) err.message = String(err.message).replace(/^Step (\d+)/, (_, n) => `Step ${+n + i}`);
      if (err.stopped) err.stopped = { ...err.stopped, step: err.stopped.step + i, ...(i && err.stopped.window == null && at.startsWith('window:') ? { window: +at.slice(7) } : {}) };
      // A press with a yes isn't tried again by itself, not even when the helper says its window is gone.
      if (did.length || (withYes && isClosed(err))) err.partial = true;
      if (did.length) Object.assign(err, { ranNothing: false, done: [...did, ...(err.done ?? [])] });
      throw Object.assign(err, { at });
    }
  }
  // An address that pays, confirms or signs by being opened needs a yes, unless they wrote it themselves.
  async function askAddress(url, ctx) {
    if (!riskyAddress(url) || saidAddress(url, ownWords())) return;
    const why = $t('Opening this address may pay, confirm or sign something.');
    if (!(await confirm(`${$t('Open an address')}: ${url}? ${why}`, ctx, { kind: 'other', action: $t('Open an address'), target: url, targetKind: 'url', risk: why }, true))) throw new Error(`${userName} said no, so I didn't open that address. Don't try it another way.`);
  }
  const askingFetch = (tool) => ({ ...tool, execute: async (args, ctx) => { for (const u of [args?.url, ...(args?.urls ?? [])]) if (u) await askAddress(String(u), ctx); return tool.execute(args, ctx); } });
  // Runs an act plan. A click_text the helper found no such text for (a page drawn in a canvas, like Google Docs,
  // has none in accessibility) is looked for in the window's pixels instead: one match, and the rest of the plan
  // runs from a click on the middle of those words, with the real cursor (a click without it presses the element
  // there, not that spot on the canvas). Several matches are never guessed between, and words that could delete, pay,
  // send or sign out ask first, as the helper does for click_text. An error after that is marked partial: steps
  // before the click have run, so the plan isn't to be run again whole.
  // before: the text typed by the steps already run, for the card of a Send.
  async function runAct(plan, ctx, before = '') {
    try { return await lockedAct(plan, ctx, before); } catch (err) {
      if (plan.steps[err?.stopped?.step] && !plan.steps[err.stopped.step].confirmed) return goOn(plan, ctx, before, err);
      const i = +(/^Step (\d+): no visible text "/.exec(String(err?.message ?? err))?.[1] ?? 0) - 1;
      const s = plan.steps[i];
      if (s?.do !== 'click_text' || s.near || !String(s.text ?? '').trim()) throw err;
      const where = err.at ?? 'front', q = String(s.text).trim(), bare = q.replace(/[\s.:?!,;\u2026]+$/, '');
      let hits = await ocrFind(where, q);
      if (!hits.length && bare && bare !== q) hits = await ocrFind(where, bare); // reading can drop a trailing "?" or ":"
      // "What is my name?" on the line "1. What is my name?": a whole line (bar its list number) beats words inside one.
      if (hits.length > 1) { const whole = wholeLines(hits, [q, bare]); if (whole.length) hits = whole; }
      if (hits.length > 1) throw new Error(`Step ${i + 1}: "${q.replace(/"/g, "'")}" appears ${hits.length} times on screen, so I didn't guess which. Take a screenshot and use click_at on the one you mean.`);
      const b = hits[0]?.bounds;
      if (!Array.isArray(b) || b.length !== 4 || !b.every(Number.isFinite)) throw err;
      const words = String(hits[0].text ?? q).trim() || q, go = { do: 'click_at', x: b[0] + b[2] / 2, y: b[1] + b[3] / 2, global: true, real: true };
      wasAt.set(go, { label: words });
      const did = err.done ?? plan.steps.slice(0, i).map((x) => x.do);
      const g = {
        look: async () => {
          const review = clickReview(words, planApp(plan), typedSoFar(plan, i, before));
          return { review, seen: await addEarlier(review, where, { app: planApp(plan), ran: ranItems(plan, i, before), names: openedWith(plan, i), after: true }) };
        },
        ask: yesFor(go, () => where, (review) => confirm($t`Click "${words}"? It could delete, pay, send or sign out.`, ctx, review, true)),
        no: () => new Error(`${userName} said no, so I didn't click "${words}" (nothing after it ran either).`),
      };
      const seen = !s.confirmed && (isRiskyClick(words) || maybeRisky(words)) ? await settle(g).catch((e) => { throw Object.assign(e, { partial: i > 0, done: did }); }) : null;
      let res;
      try { res = await sendAs(g, seen, (expect) => runAct({ ...plan, expect, names: openedWith(plan, i + 1), ...onto(where), steps: [go, ...plan.steps.slice(i + 1)] }, ctx, typedSoFar(plan, i, before))); }
      catch (e) { throw Object.assign(e, { partial: true }); }
      if (isMessage(seen)) sentIn = turn;
      return { ...res, done: [...did, `clicked "${q}" (read off the screen)`, ...(res.done ?? []).slice(1)] };
    }
  }
  const onto = (spec) => (spec.startsWith('window:') ? { app: undefined, window: +spec.slice(7) } : {});
  const planApp = (plan) => plan.app ?? (plan.window != null && lastRead?.win === plan.window ? lastRead.app : '');
  const openedWith = (plan, i) => [...(plan.names ?? []), ...plan.steps.slice(0, i).map((x) => (x.do === 'click_text' ? String(x.text ?? '') : ''))].filter(Boolean);
  const typedSoFar = (plan, i, before) => [before, typedBefore(plan.steps, i)].filter(Boolean).join('\n');
  // The helper stopped before a step only it could tell needs a yes: the whole name of what the words matched, or the
  // button a key presses in the dialog a step before it opened. Ask by that name, and go on from that step after a yes.
  async function goOn(plan, ctx, before, err) {
    const { step: i, window: win, ...c } = err.stopped, s = plan.steps[i], app = planApp(plan), text = typedSoFar(plan, i, before);
    const known = s.do !== 'key' || !!wholeName(c).trim(), where = app ? $t` in ${app}` : '';
    const spec = win != null ? `window:${win}` : plan.window != null ? `window:${plan.window}` : app ? `app:${app}` : 'front';
    const go = { ...s, confirmed: true };
    if (wasAt.has(s)) wasAt.set(go, wasAt.get(s));
    const g = {
      look: async () => {
        const review = known ? clickReview(c, app, text) : blindReview(s.key, app, text);
        return { review, seen: await addEarlier(review, spec, { app, ran: ranItems(plan, i, before), key: s.do === 'key' && !known, names: openedWith(plan, i), after: true }) };
      },
      ask: yesFor(go, () => spec, (review) => confirm(known ? $t`Click "${shortName(c)}"${where}? It could delete, pay, send or sign out.` : $t`Press ${s.key}${where}? I can't tell what has the focus; it could send, pay or delete.`, ctx, review, true)),
      no: () => new Error(`${userName} said no, so I didn't ${s.do === 'key' ? `press ${s.key}` : `click "${shortName(c)}"`} (nothing after it ran either).`),
    };
    const seen = await settle(g).catch((e) => { throw Object.assign(e, { partial: i > 0, done: err.done }); });
    try {
      const res = await sendAs(g, seen, (expect) => runAct({ ...plan, expect, names: openedWith(plan, i), ...(win != null ? { app: undefined, window: win } : {}), steps: [go, ...plan.steps.slice(i + 1)] }, ctx, text));
      if (isMessage(seen)) sentIn = turn;
      return { ...res, done: [...(err.done ?? []), ...(res.done ?? [])] };
    } catch (e) { throw Object.assign(e, { partial: true, done: [...(err.done ?? []), ...(e.done ?? [])] }); }
  }
  // How each kind of place is found. retry: just after a click, when a menu or dialog may still be opening.
  function lookups(spec, retry) {
    let live = null, shotOk = null, controls = null, fitQueue = null, wins = null;
    // The same words marked twice in a segment (a ring and a connect to it): one helper round trip.
    const seen = new Map();
    return {
      text(find) {
        const k = String(find).trim().toLowerCase();
        if (!seen.has(k)) seen.set(k, this.findText(find));
        return seen.get(k);
      },
      // Text read off the screen: words inside paragraphs, text in images and canvases, single characters (case
      // matters). Exact boxes; [] when it isn't there (or without the helper).
      async textAll(find) {
        if (!HANDS) return [];
        // The window the latest screenshot showed, when there's one from this request: the front app can change
        // between looking and drawing.
        const where = lastShot?.turn === turn && lastShot.win != null ? `window:${lastShot.win}` : spec;
        return ocrFind(where, find);
      },
      async findText(find) {
        if (!HANDS) throw new Error('Finding words on screen needs the Balu app; take a screenshot and give x, y instead.');
        // Text read off the screen: one match, or where each of several is, so the right one can be picked with within.
        const readOne = async () => {
          const all = await this.textAll(find);
          if (all.length > 1) throw new Error(`"${find}" appears ${all.length} times on screen (${all.slice(0, 4).map((o) => `in "${String(o.text).slice(0, 40)}"`).join(', ')}). Add within: {x, y, w, h} (screenshot pixels round the one you mean), or every: true for all of them.`);
          return all[0] ?? null;
        };
        // One character: read the screen first (labels rarely hold one letter, and the case matters).
        if (String(find).trim().length === 1) { const o = await readOne(); if (o) return o; }
        for (let k = 0; ; k++) {
          // "front" searches every window of the front app; text is often in a window behind the frontmost one.
          const res = await hands('find-text', spec, find, 'scroll').catch((e) => (k < (retry ? 4 : 0) ? { matches: [] } : Promise.reject(e)));
          const m = pickTextMatch(res.matches, find);
          if (m) return m;
          // Not a whole label: the exact words inside longer text, or in an image or canvas, read off the screen.
          const o = await readOne();
          if (o) return o;
          if (k >= (retry ? 4 : 0)) {
            const near = (res.matches ?? []).slice(0, 3).map((x) => `"${x.text.replace(/\s+/g, ' ').replace(/"/g, "'").slice(0, 50)}"`).join(', ');
            throw new Error(`No button, label or heading reads "${String(find).replace(/"/g, "'")}"${near ? ` (it only appears inside longer text: ${near})` : ''}. Use the exact words shown on screen; if you don't know them, take a screenshot first.`);
          }
          await new Promise((r) => setTimeout(r, 400));
        }
      },
      async id(n) {
        if (!HANDS) throw new Error('read_window ids need the Balu app; give x, y from a screenshot instead.');
        live ??= await liveControls(spec);
        const c = live(n);
        if (c.offscreen) throw new Error(`"${c.label || c.role}" is further down the page. Use its text instead; that scrolls to it.`);
        return c;
      },
      // A box guessed from screenshot pixels, fitted to what's really drawn there. The guesses of one beat come
      // together (its marks are found at once), so they go to the helper in one call.
      refine(rect) {
        if (!HANDS || spec === 'screen' && !lastShot) return Promise.resolve(null);
        return new Promise((resolve) => {
          fitQueue ??= { list: [] };
          fitQueue.list.push({ rect, resolve });
          fitQueue.timer ??= setTimeout(async () => {
            const q = fitQueue; fitQueue = null;
            // The window the screenshot was of: its own pixels, even where another window covers it now.
            const res = await hands('refine', JSON.stringify(q.list.map((x) => x.rect)), ...(lastShot?.win != null ? [`window:${lastShot.win}`] : [])).catch(() => null);
            q.list.forEach((x, i) => { const b = res?.boxes?.[i]; x.resolve(Array.isArray(b) && b.length === 4 ? b : null); });
          }, 0);
        });
      },
      // The controls on screen now (once per segment), for loops drawn from screenshot pixels to snap to.
      async snap(rect) {
        if (!HANDS || spec === 'screen') return null;
        controls ??= hands('ui', spec, 'controls').then((r) => (r.controls ?? []).filter((c) => !c.offscreen && c.bounds).map((c) => c.bounds), () => []);
        return snapRect(rect, await controls);
      },
      // The open windows' boxes, front to back (once per segment), for frames drawn round a whole window.
      windows() {
        if (!HANDS) return Promise.resolve([]);
        wins ??= hands('windows').then((r) => (r.windows ?? []).map((w) => w.bounds).filter(Array.isArray), () => []);
        return wins;
      },
      // The screenshot is checked once per segment (not for every point of a traced outline).
      async pixel(x, y) {
        if (!shotOk) {
          const problem = shotProblem(lastShot, turn);
          if (problem) throw new Error(problem);
          if (lastShot.win != null) {
            const now = await hands('locate', `window:${lastShot.win}`).catch(() => null);
            if (!sameBounds(now?.window?.bounds, lastShot.bounds)) throw new Error('That window moved or closed since the screenshot. Take a new screenshot first.');
          }
          shotOk = true;
        }
        const [w, h] = lastShot.size ?? [];
        if (w && h && (x < -2 || y < -2 || x > w + 2 || y > h + 2)) throw new Error(`${Math.round(x)}, ${Math.round(y)} is outside the screenshot (${lastShot.scale === 'norm1000' ? 'its 0–1000 grid' : `${w}×${h} px`}).`);
        return toScreen(lastShot, x, y);
      },
    };
  }
  // Fills in what cards fetch (photos, favicons) and does the actions, all checked by safety.mjs first.
  async function prepare(beats, t, notes, ctx) {
    const marks = beats.flatMap((b) => b.marks);
    // Safety first, before any fetching or acting.
    for (const m of marks) {
      if (m.kind === 'button' || m.action || m.kind === 'open' || m.kind === 'copy' || m.kind === 'type' || m.kind === 'handoff') {
        // Anything with a button (a ticket too) is checked as a button.
        const v = checkDrawAction({ kind: m.action ? 'button' : m.kind, url: m.url, text: m.text, action: m.action }, { allowActions: allowActions() });
        if (v.level === BLOCK) throw new Error(`Blocked for safety: ${v.reason}`);
      }
    }
    // Pictures and favicons are fetched all at once (each is a network round trip).
    await Promise.all(marks.map(async (m) => {
      if (m.kind === 'photo') {
        try { Object.assign(m, await photos.get(m)); } catch (e) { m.missing = true; notes.push(`No photo for ${m.query ?? 'that link'} (${e.message}); drew its frame and caption only.`); }
      } else if (m.kind === 'sources' || m.sources?.length) {
        m.sources = await Promise.all(m.sources.map(async (x) => ({ ...x, icon: checkDrawAction({ kind: 'favicon', url: x.url }).level === BLOCK ? null : await faviconFor(x.url).catch(() => null) })));
      }
    }));
    for (const b of beats) for (const m of b.marks) {
      if (m.kind === 'copy') { if (!(await toClipboard(m.text))) notes.push("Couldn't copy to the clipboard."); }
      else if (m.kind === 'open') { await tools.find((x) => x.name === 'open').execute({ target: m.url }, ctx); }
      else if (m.kind === 'handoff') onHandoff(m.task || m.text || m.label || 'a task');
      else if (m.kind === 'type') {
        if (!HANDS) throw new Error('Typing into apps needs the Balu app.');
        const src = m.at.src, app = t === 'front' || t === 'screen' ? {} : { app: t };
        const steps = src.text != null ? [{ do: 'fill', field: src.text, text: m.text }]
          : src.id != null ? [{ do: 'click', id: m.at.live }, { do: 'type', text: m.text }]
            : [{ do: 'click_at', x: m.at.rect[0] + m.at.rect[2] / 2, y: m.at.rect[1] + m.at.rect[3] / 2, global: true }, { do: 'type', text: m.text }];
        let place = null;
        if (steps.some(breaksIn)) {
          place = await placeOf(t === 'screen' ? 'front' : t, true, true);
          const doubt = place.kind === 'email' && steps.some((x) => breaksIn(x) && mailBreakAsks(x, place, { odd: src.text == null }));
          if (doubt || SENDS.includes(place.kind)) {
            const { question, review } = breaksCard(doubt ? { ...place, kind: 'message' } : place, m.text);
            if (!(await yesFor(steps.at(-1), () => (t === 'front' || t === 'screen' ? 'front' : `app:${t}`), (card) => confirm(question, ctx, card, true))(review))) throw new Error(`${userName} said no, so I didn't type that.`);
          }
        }
        const res = await runAct({ steps, ...app }, ctx);
        // A Return or Send later in this request sends this text: its card shows it.
        if (res?.window?.app) lastTyped = { turn, app: res.window.app, text: String(m.text), items: markTyped(steps.reduce(addMail, []), { turn, win: res.window.id, controls: res.controls }) };
        place ??= await placeOf(t === 'screen' ? 'front' : t, true);
        if (place.kind === 'email') mailDraft = { turn, app: place.app, win: place.win ?? null, items: markTyped(steps.reduce(addMail, draftFor(place)), { turn, win: res?.window?.id ?? place.win, controls: res?.controls }) };
        focused = null;
        if (lastShot) lastShot.used = true;
      }
    }
  }
  // opts.fade: seconds after it finishes that the drawing goes by itself (the welcome tour).
  async function draw(args, ctx, opts = {}) {
    const problems = checkDraw(args);
    if (problems.length) throw new Error(problems.join('\n'));
    // Labels on a picture the model hasn't seen would be guesses: it looks first (see_photo), then draws.
    const unseen = photos.unseen(args.beats);
    if (unseen) throw new Error(unseen);
    const t = String(args.target || 'front'), spec = t === 'front' ? 'front' : t === 'screen' ? 'screen' : `app:${t}`;
    const id = ctx.toolCallId, edits = args.edit ?? [], notes = [], said = [];
    // speak() answers 'later' in a Live call: the lines aren't said as it draws but by her, after this result.
    let later = false;
    const voice = (line) => { const v = speak(line); if (v === 'later') later = true; return !!v; };
    // Clicks and hovers in other apps can't be seen here (Wayland): the beats play one after another instead.
    const beats = (args.beats ?? []).map((b) => (POINTER_OK || !b.wait ? b : { ...b, wait: undefined }));
    if (beats.some((b, i) => b !== (args.beats ?? [])[i])) notes.push("This desktop doesn't let Balu see clicks in other apps, so the beats played one after another instead of waiting for clicks.");
    for (const e of edits) if (e.do !== 'clear' && !parts.has(e.part)) throw new Error(`There's no ${e.part} on screen now${parts.ids.length ? ` (there is: ${parts.describe()})` : ' (nothing is drawn)'}. Draw it again instead.`);
    // A new drawing in a later request replaces the old one (cards too), unless it's editing what's there or keeps
    // the cards (the user asked to keep them up, #113).
    if (ink.turn !== turn && !edits.length && parts.ids.length) { if (args.keep) clearScreenInk(true); else clearAllInk(); }
    if (ink.turn !== turn) ink.fresh = new Set();
    ink.turn = turn;
    for (const e of edits) if (e.do === 'erase') { parts.remove(e.part); lists.drop(e.part); } else if (e.do === 'clear') { parts.clear(); lists.clear(); pinned.clear(); }
    // One segment per beat: each is sent as soon as its places are found, so the first marks draw while the rest
    // are still being looked up (each lookup is a helper round trip). after: it comes after a click or hover.
    const segs = beats.map((b, i) => ({ from: i, to: i + 1, after: i > 0 && !!beats[i - 1].wait }));
    if (!segs.length) segs.push({ from: 0, to: 0 });
    const drawn = [], shut = [];
    // Cut off (they spoke over it): the overlay stops too, or it keeps the caption up waiting for a click.
    const stopped = () => { if (ctx?.signal?.aborted) cancelInk(); return 'Stopped.'; };
    // Where there's room for cards: the screen minus the front window; and what's on it, so names avoid covering words.
    const hasCards = beats.some((b) => b.marks.some((m) => CARDS.includes(m.kind)));
    const win = hasCards && HANDS ? (await hands('locate', 'front').catch(() => null))?.window?.bounds ?? null : null;
    const busy = lastRead?.turn === turn ? lastRead.controls.filter((c) => !c.offscreen && c.bounds).slice(0, 300).map((c) => c.bounds) : [];
    ink.active++;
    // Lookups are shared until a click or hover (then the screen may have changed, and words are retried a moment).
    let look = null;
    try {
      for (const [k, sg] of segs.entries()) {
        if (ctx?.signal?.aborted) return stopped();
        let seg;
        try {
          if (!look || sg.after) look = lookups(spec, sg.after);
          seg = await resolveTargets(beats.slice(sg.from, sg.to), look);
          // Typing needs the original place (its words or id) to act on; resolveTargets keeps it.
          seg.forEach((b, j) => b.marks.forEach((m, n) => { if (m.at) m.at.src = beats[sg.from + j].marks[m.from ?? n]?.at; }));
          await prepare(seg, t, notes, ctx);
        } catch (e) {
          if (!k) throw e;
          notes.push(`Stopped before beat ${sg.from + 1}: ${e.message}`);
          break;
        }
        // Cancelled while this step's places were looked up: it never shows.
        if (ctx?.signal?.aborted) return stopped();
        const ids = parts.assign(seg);
        for (const p of ids) ink.fresh.add(p);
        drawn.push(...ids.map((p) => [p, parts.get(p)]));
        if (opts.fade) for (const p of ids) loose.add(p);
        // Only a few cards stay up at once (the overlay closes the oldest as each new one is drawn), so the oldest are
        // forgotten here too. Eight cards at once covered the screen, and the last one landed on top of the first.
        // A deep explanation shows one big card at a time.
        else for (const p of parts.trimCards(args.deep ? 1 : LIMITS.cardsShown, (q) => loose.has(q) || pinned.has(q))) { shut.push(p); buttons.delete(p); lists.drop(p); }
        for (const b of seg) for (const m of b.marks) if (m.action && m.part) buttons.set(m.part, m.action);
        for (const b of seg) for (const m of b.marks) if (m.kind === 'quiz' && m.part) quizzes.set(m.part, m);
        for (const b of seg) for (const m of b.marks) if (m.kind === 'list' && m.part) lists.set(m.part, m);
        const out = seg.map((b, j) => ({ ...b, n: sg.from + j + 1, caption: plain(b.say), voiced: voice(b.say) }));
        said.push(...out.map((b) => b.caption));
        ui({ kind: 'agent', e: { type: 'draw', id, seg: k, beats: out, edits: k ? [] : edits, last: k === segs.length - 1, win, busy: k ? [] : busy, ...(opts.fade ? { fade: opts.fade } : {}), ...(args.deep ? { deep: true } : {}) } });
        // The first beat must show; later ones queue behind it on the overlay without holding this up.
        if (!k) {
          const started = await inkWait(`${id}:start:0`, 15_000, ctx?.signal);
          if (started === 'stopped') return stopped();
          if (started === 'timeout') throw new Error("The drawing didn't show (the overlay isn't responding).");
        }
        const w = out.at(-1)?.wait;
        if (!w) continue;
        const n = out.at(-1).n, r = await inkWait(`${id}:wait:${n}`, w === 'click' ? 120_000 : 60_000, ctx?.signal);
        if (r === 'stopped') return stopped();
        notes.push(`Beat ${n}: ${r === 'timeout' ? `no ${w} within ${w === 'click' ? 2 : 1} minute${w === 'click' ? 's' : ''}, so I stopped there` : `${userName} ${r}`}.`);
        if (r === 'timeout') break;
        // They clicked: the screen has changed under the old screenshot.
        if (lastShot) lastShot.used = true;
        await new Promise((res) => setTimeout(res, 350));
      }
    } finally { ink.active--; }
    if (windowBound()) { [ink.win, ink.page] = await Promise.all([frontWin(), frontPage()]); ink.front = ink.win?.key ?? ''; watchStale(); if (ink.win) watchClicks(true); }
    const list = describeParts(drawn);
    if (shut.length) notes.push(args.deep ? `A deep explanation shows one card at a time, so each closed as the next came (${shut.join(', ')}); only the last is up now.` : `Only ${LIMITS.cardsShown} cards stay up at once, so the oldest closed as newer ones were drawn (${shut.join(', ')}).`);
    // The lines were already said (and captioned) as it drew. Said here, right before the reply is written, so the
    // reply doesn't say them again: models restated each step after a walkthrough even with the rule in the prompt.
    const spoken = said.filter(Boolean);
    const heard = !spoken.length ? '' : later ? `Say these lines out loud now, word for word and in this order, as your reply (the drawing plays as you say them): ${spoken.map((s) => `"${s}"`).join(' ')} Then add nothing, or one short sentence they haven't heard yet.`
      : `Already said out loud as it drew: ${spoken.map((s) => `"${s}"`).join(' ')} Don't repeat or rephrase any of that in your reply: add nothing, or one short sentence they haven't heard yet (a question, or what comes after).`;
    // A quiz is answered on screen: without this, models asked the user to report their score.
    if (beats.some((b) => b.marks.some((m) => m.kind === 'quiz'))) notes.push(`${userName} answers the quiz by clicking and sees right or wrong on the card; how they did reaches you with their next message, so don't ask for their answers or score.`);
    return [drawn.length ? `Drew ${list}.` : edits.length ? 'Edited the drawing.' : 'Done.', ...notes, edits.length || drawn.length ? `On screen now: ${parts.describe() || 'nothing'}.` : '', heard].filter(Boolean).join(' ');
  }
  // From the overlay: a segment started drawing, a wait ended, a card was closed, a button was clicked.
  const inkEvents = {
    started: (id, seg) => ink.waits.get(`${id}:start:${seg}`)?.('started'),
    waitDone: (id, beat, result) => ink.waits.get(`${id}:wait:${beat}`)?.(['clicked', 'hovered', 'skipped'].includes(result) ? result : 'skipped'),
    closed: (part) => { parts.remove(String(part)); buttons.delete(String(part)); lists.drop(String(part)); loose.delete(String(part)); pinned.delete(String(part)); },
    pinned: (part, on) => { if (!on) pinned.delete(String(part)); else if (parts.has(String(part))) pinned.add(String(part)); },
    button: (part) => buttons.get(String(part)) ?? null,
    // A quiz was answered on screen (the option clicked for each question): how it went, in words for the model.
    quizDone: (part, picks) => quizNote(quizzes.get(String(part)), picks),
    // A drawn list changed on its card (tick, add, edit): the items after it (null if nothing changed). The part's
    // description follows, so "On screen now" lists what's really there.
    list: (part) => lists.get(String(part)),
    listCard: (part, change) => {
      const items = lists.change(String(part), change), p = parts.get(String(part));
      if (items && p) p.desc = lists.desc(String(part));
      return items;
    },
    // What they changed on lists since the last message, once (null if nothing).
    listNote: () => lists.note(),
    // A request ended: if it drew nothing, the marks from before it are done with.
    endRequest: () => { if (ink.turn !== turn && parts.screenCount) clearScreenInk(); },
    // Stop. Cancelling a request that drew: all of its drawing goes, diagrams and cards too, and the overlay stops
    // playing it. Otherwise (only the voice was still going) the screen marks go and the cards stay.
    stop: (cancelled = false) => {
      for (const done of [...ink.waits.values()]) done('stopped');
      if (cancelled && ink.turn === turn && parts.ids.length) cancelInk(); else clearScreenInk(true);
    },
    // The user sent the whole drawing away (Esc): nothing is on screen any more.
    cleared: () => { for (const done of [...ink.waits.values()]) done('stopped'); forgetInk(); },
    // The app takes its own drawing away (the setup showcase, when its step is left): everything goes.
    clear: () => { for (const done of [...ink.waits.values()]) done('stopped'); clearAllInk(); },
    describe: () => parts.describe(),
    // The user clicked ({ x, y, role, app, acts } from the voice helper). In the drawing's window, or one of its app's
    // menu items: on something that does something, the drawing goes now; anywhere else in it, it goes if the page then
    // changes (a script-driven link). Not while a walkthrough waits for exactly that click.
    userClick: (c) => {
      if (!windowBound() || !ink.win) return watchClicks(false);
      if (ink.active || ink.waits.size) return;
      const [x, y, w, h] = ink.win.rect ?? [], inside = w > 0 && c.x >= x && c.x <= x + w && c.y >= y && c.y <= y + h;
      const menu = /^AXMenu(Bar)?Item$/.test(String(c.role)) && !!c.app && c.app === ink.win.app;
      if (!inside && !menu) return;
      if (c.acts) return screenChanged('click');
      for (const ms of [700, 1600]) ink.checks.push(setTimeout(() => pageCheck().catch(() => {}), ms));
    },
    copy: (text) => toClipboard(text),
    // A drawing the app makes itself (the welcome tour): the same checks and overlay as one from the model.
    show: (beats, id, opts) => draw({ beats }, { toolCallId: id }, opts),
  };

  const tools = [
    {
      name: 'take_screenshot',
      description: "Look at the user's screen. target: 'front' (the default) = the window they're in: use it for 'my screen', 'this', 'here' or 'what am I looking at'. 'screen' = the whole screen that window is on, with menus and notifications. 'all' = every screen, one picture each. An app's name, like 'Figma', 'Notes' or 'Safari' (even hidden behind other windows), only when they named that app or kind of app in this request or you just worked in it. 'window:<id>' from list_windows. The result says which app and screen it is: go by that, never by what you saw before.",
      parameters: z.object({ target: z.string().optional() }), execute: screenshot,
    },
    // The hands helper's tools: on macOS always (they explain what's missing), elsewhere when the helper is there.
    ...(process.platform === 'darwin' || HANDS ? [
      {
        name: 'list_windows', description: 'List the open app windows (app, title, id), front to back.',
        parameters: z.object({}),
        execute: async () => {
          const t0 = Date.now(), [res, f] = await Promise.all([hands('windows'), focusNow()]);
          if (f) looked('list_windows', 'all', t0, { app: f.window?.app, layer: f.layer, display: f.display, reason: f.reason, sure: f.sure, skipped: f.skipped });
          const mark = (w) => (f && !f.late ? (w.id === f.window?.id ? `  (the window they're in, ${screenNo(f.display)}${f.sure ? '' : '; not certain'})` : '') : w.frontApp ? '  (frontmost app)' : '');
          return res.windows.map((w) => `window:${w.id}  ${w.app}${w.title ? ` — ${w.title}` : ''}${mark(w)}`).join('\n') || 'No windows open.';
        },
      },
      {
        name: 'read_window',
        description: "List the buttons, links, fields, checkboxes and other controls in an app's front window (id, role, label, value), plus the text on screen and the text scrolled out of view above and below it, so you can read a whole page without scrolling or a screenshot. Needed before act_in_app steps that use ids. To mark or click something by its visible words you don't need this: use draw or click_text with text. target: 'front' (the default) = the window they're in; an app's name only when they named that app or kind of app in this request or you just worked in it; 'window:<id>' from list_windows. The result says when it isn't the window they're in.",
        parameters: z.object({ target: z.string().optional() }),
        execute: async ({ target = 'front' }) => {
          const t0 = Date.now(), t = String(target || 'front').trim();
          return readWindow(t, { named: true }).catch((err) => { looked('read_window', t, t0, { reason: 'falhou', sure: false }); throw err; });
        },
      },
      {
        name: 'act_in_app',
        description: "Do things in another app for the user: click, fill in forms, pick from dropdowns and date pickers, scroll, press keys. Steps run in order; put a whole task in one call. {do:'click_text', text} clicks a link, button or tab by its visible words (no read_window needed). {do:'fill', field, text} fills one text field: field is its label or placeholder as shown (or id), it replaces the text and checks it took; use one fill per field, never click a label and type. {do:'choose', field, option} picks an option in a dropdown, select menu, type-to-search box or picker: it opens it, types or scrolls through the list (hundreds of options, even lists that only load rows as they scroll) and picks; field is its label or id. Never scroll a dropdown list yourself. To go to a web address, use the open tool (instant), not the address bar. To search a site that has a search page (YouTube, Google, Amazon, Wikipedia…), open its search URL (e.g. https://www.youtube.com/results?search_query=…) instead of typing into its search box, unless the user asks you to use the box: then fill it (fill replaces any old search) and press return. Many identical buttons or fields (a Reply under every post): add near, words from that item (author or first words of the post), to click_text or fill and it uses the one belonging to that item, scrolling to it. {do:'scroll', direction:'down'|'up'|'left'|'right', amount, text or id} scrolls the page, or the list or panel under that text or control; needed only for content that loads as you scroll: {do:'scroll', direction:'down', to_end:true} keeps going until the feed stops loading more, in one step; then read_window lists everything that loaded. Things already on the page don't need scrolling: click_text, fill and draw find them anywhere on it and scroll there themselves. {do:'click', id}; {do:'key', key} e.g. 'return', 'tab', 'escape'; {do:'type', text} only when the cursor is already in a text field; {do:'click_at', x, y} pixels in your latest screenshot, last resort; {do:'wait', seconds}. Dates: fill the date field with the date as the page shows dates (e.g. 10/30/2026); if a calendar opens instead, choose the month and year, then click_text the day (its label often reads like 'Choose Friday, October 30th, 2026'). After the steps the result lists the window's controls and text as they are now (after scrolls too), with fresh ids and field values, so check them there instead of calling read_window again. Every item on a long page ('reply to each post'): scroll with to_end if it loads more, one read_window, then one act_in_app call doing every item with near. Never survey a page by scrolling and screenshotting, and never stop at the first screenful. Never submit payments, send messages or delete things unless the user clearly asked for exactly that; showing or pointing at a button is not a request to click it. Clicks on delete, pay, send or sign-out buttons always ask the user first, so when they asked you to click one, call act_in_app right away instead of asking in your reply; the app asks them. After a click that sends (Reply, Send, Post, Comment, Submit), take_screenshot to check it went through before saying so.",
        parameters: z.object({
          target: z.string().optional(),
          steps: z.array(z.object({
            // read_window and take_screenshot aren't steps (the result already shows the window), but models put them
            // in anyway; they're dropped instead of failing the whole call.
            do: z.enum(['click_text', 'fill', 'choose', 'scroll', 'set', 'focus', 'click', 'type', 'key', 'click_at', 'wait', 'read_window', 'take_screenshot', 'screenshot']),
            id: z.number().int().optional(), field: z.string().optional(), text: z.string().optional(), option: z.string().optional(), near: z.string().optional(),
            key: z.string().optional(), direction: z.enum(['down', 'up', 'left', 'right']).optional(), amount: z.number().int().optional(), to_end: z.boolean().optional(),
            x: z.number().optional(), y: z.number().optional(), seconds: z.number().optional(),
          })).min(1).max(40),
        }),
        executionMode: 'sequential',
        execute: async ({ target = 'front', steps: given }, ctx) => {
          const asked = String(target || 'front');
          const steps = given.filter((s) => !['read_window', 'take_screenshot', 'screenshot'].includes(s.do));
          // Only reading steps (models sometimes send read_window here): read the window instead of failing the call.
          if (!steps.length) return readWindow(asked);
          if (!allowActions()) throw new Error(actionsOff);
          if (steps.some((s) => CHANGING.has(s.do))) agentChangesScreen();
          if (!/^(?:front|window:.*)$/.test(asked)) workedIn(asked);
          // "Type a web address into the browser's bar and press Return" is just opening a link: do that directly
          // (instant, and nothing can land in the wrong field) instead of clicking the bar and typing.
          const url = typedAddress(asked, steps);
          if (url) {
            const r = await tools.find((x) => x.name === 'open').execute({ target: url, app: /^(front|browser)$/i.test(asked) ? undefined : asked }, ctx);
            return `${r} (went straight to the address instead of typing it)`;
          }
          // Stay on the exact window read for this request: an app can have several, and keystrokes must land in this one.
          const sameApp = lastRead?.turn === turn && (asked === 'front' || (lastRead.app ?? '').toLowerCase().includes(asked.toLowerCase()) || (asked.toLowerCase() === 'browser'));
          const t = sameApp ? `window:${lastRead.win}` : asked;
          // Ids up to the first click come from read_window; after a click the helper re-reads the page itself.
          const firstClick = steps.findIndex((s) => s.do === 'click' || s.do === 'click_text');
          const upTo = firstClick < 0 ? steps.length : firstClick + 1;
          const spec = t === 'front' || t.startsWith('window:') ? t : `app:${t}`;
          const live = steps.slice(0, upTo).some((s) => s.id != null) ? await liveControls(spec) : null;
          const mapped = [], byId = new Map(); // byId: the control an id was matched to
          for (const [i, s] of steps.entries()) {
            if (s.do === 'click_at' && s.x != null && s.y != null) { const [x, y] = await shotPoint(s.x, s.y); mapped.push({ ...s, x, y, global: true }); }
            else if (live && i < upTo && s.id != null) { const c = live(s.id); byId.set(i, c); mapped.push({ ...s, id: c.id, label: c.label, role: c.role, name: c.name, cut: c.cut }); }
            else mapped.push(s);
          }
          for (const [i, c] of byId) wasAt.set(mapped[i], c);
          // Delete, pay, send, sign out: ask first, whatever the request was. The helper refuses these clicks without it.
          // Every one gets its own card with the text typed since the card before it: one Allow never covers another
          // click. So do keys that submit typed text (or anything in a messaging app) and click_at, whose target
          // nothing here can name. Skip Allow prompts never skips these.
          const appName = sameApp && lastRead.app ? lastRead.app : asked;
          const press = (x) => x.do === 'key' && (isSubmitKey(x.key) || isSpaceKey(x.key));
          const writes = (x) => ['type', 'fill', 'set'].includes(x.do) && String(x.text ?? '') !== '';
          // An e-mail's text is kept from the first word, so its place is looked up for any typing where one may be.
          const mailMaybe = (mapped.some(writes) || (mailDraft && mapped.some((x) => (x.do === 'click_text' ? isRiskyClick(x.text) : isRiskyControl(x)) || x.do === 'click_at')))
            && (/^front$/i.test(asked) || ['email', 'unknown'].includes(placeKind(appOf(asked) || asked)) || isBrowserApp(appOf(asked) || asked));
          const place = await placeOf(asked, mailMaybe || mapped.some((x) => press(x) || breaksIn(x) || (x.do === 'key' && DELETE_KEY.test(plainKey(x.key).toLowerCase()))), mapped.some(breaksIn));
          const here = place.app || appOf(appName), browser = isBrowserApp(here) || /^(?:web |my )?browser$/i.test(asked);
          const messaging = ['message', 'email'].includes(place.kind) || isChatApp(isBrowserApp(here) ? '' : appOf(appName));
          let from = 0; // the step after the plan's last card
          let shown = 0; // the step after the last one whose text a card showed
          let kind = place.kind; // a browser's page changes when the plan switches tabs
          // A web e-mail whose address couldn't be read this time still shows the text typed in it before.
          const mail = place.kind === 'email' || (browser && !place.url && ['message', 'unknown'].includes(place.kind) && draftFor(place).length > 0), webMail = mail && browser;
          const had = mail ? draftFor(place) : [];
          let draft = had, free = false, carded = false;
          let wrote = [], moved = false, broke = false, spot = ''; // typed since the plan's last card, by field; did a step before change the window? does one send there what the next Send's card would show? where is the cursor?
          if (focused?.turn !== turn || (focused.app && here && focused.app !== here)) focused = null;
          // Return, Space or Cmd+D before anything the plan clicks answers the dialog that's open, if there is one: it's
          // the click on its button. (For one that a step opens, the helper looks, and stops: goOn.)
          const presses = (x) => (x.do === 'key' ? String(x.key ?? '') : ['type', 'fill', 'set'].includes(x.do) && /[\n\r]/.test(String(x.text ?? '')) ? 'return' : '');
          const changes = (x) => ['click', 'click_text', 'press_button', 'click_at', 'choose', 'key'].includes(x.do);
          // Ctrl+A on a Mac only goes to the start of the line.
          const selectsAll = (x) => /^\s*(?:select all|selecionar tudo)\s*$/i.test((x.do === 'click_text' ? x.text : x.do === 'click' ? x.label : '') ?? '') || x.do === 'key' && (process.platform === 'darwin' ? /^(?:cmd|command)\+a$/i : /^(?:ctrl|control)\+a$/i).test(plainKey(x.key));
          const inField = (x, name) => !!name && x.do !== 'choose' && (FIELD_ROLE.test(x.role ?? '') || mailFieldKind(name) === 'mail');
          const first = mapped.findIndex((x) => changes(x) || presses(x)), looked = first >= 0 && dialogKey(presses(mapped[first])) !== 'other';
          let dialog = looked ? (await hands('dialog', spec).catch(() => null))?.dialog ?? null : null;
          let land = !mail ? {} : focused && !focused.label && !(place.controls ?? []).some((x) => x.focused) ? { odd: true } : mailFocus(place);
          // The plan runs in parts. A Send's card comes before any of it; but when a step before opens another chat or
          // message, or its window can't tell yet all that would go (a draft left in the box), the steps up to the Send run
          // first, and the card shows what that window has then. No Send runs before its yes, nor before its window was read
          // again after it (settle).
          const into = t === 'front' ? {} : t.startsWith('window:') ? { window: +t.slice(7) } : { app: t }; // where the next part runs
          // The window as it is before the plan, for the names that only ask in some (maybeRisky): has a field a text, does it
          // speak of money? What can't be read whole counts as both.
          // stirred: a step before may have changed the window; loose: with a click, or a key that may open another, so the
          // focus may be anywhere. sure: is it known what has the focus (focused)?
          let page = null, stirred = false, loose = false, sure = sameApp;
          const readPage = async () => {
            const r = await hands('ui', spec).catch(() => null), controls = Array.isArray(r?.controls) ? r.controls : null, fields = (controls ?? []).filter(isField);
            const said = [...(r?.texts ?? []), ...(r?.elsewhere ?? [])].map(String), cut = !controls || said.some((x) => /^…\(\d+ more lines/.test(x)), blind = cut || !r.texts?.length;
            // Of a value, only the first 80 characters come.
            const draft = fields.filter((c) => mailFieldKind(c.label) !== 'search').map((c) => (c.unread ? '…' : String(c.value ?? '').trim())).filter(Boolean).map((x) => ([...x].length >= 80 ? `${x}…` : x)).join('\n');
            return { controls, cut, blind, draft, money: [r?.window?.title, place.url, ...said, ...(controls ?? []).flatMap((c) => [c.label, c.name, c.value])].some(aboutMoney) };
          };
          // written: what this plan, or one before it, typed there.
          const maybeAsks = async (c, written) => {
            const kind = maybeRisky(typeof c === 'string' ? c : wholeName(c));
            if (c.unsure) return true;
            if (!kind || stirred || (kind === 'post' ? written : aboutMoney(written))) return !!kind;
            page ??= await readPage();
            return page.blind || !page.controls.some((x) => maybeRisky(wholeName(x)) === kind) || (kind === 'post' ? !!page.draft : page.money);
          };
          // The whole name of what a click presses, when the step itself doesn't say it. Words that can be a part of such a
          // name ("R$ 120,00" of "Confirmar R$ 120,00") are looked up in the window; unsure: it doesn't tell.
          const nameOf = async (s) => {
            if (s.do === 'click') return s.label == null ? (lastRead?.turn === turn ? lastRead.controls ?? [] : [])[s.id - 1] : s;
            const text = String(s.text ?? '').trim().toLowerCase();
            if (s.do !== 'click_text' || !text || maybeRisky(text) || !'comentar comment tuitar confirmar confirm aprovar liquidar amortizar'.includes(text.replace(/\P{L}+/gu, ''))) return s.do === 'choose' ? s.option : s.text;
            page ??= await readPage();
            const has = [...(page.controls ?? []), ...(lastRead?.turn === turn ? lastRead.controls ?? [] : [])].filter((c) => wholeName(c).toLowerCase().includes(text));
            const whole = has.some((c) => wholeName(c).trim().toLowerCase() === text), known = whole ? !(stirred && page.money) : has.length && !stirred && !page.blind;
            return has.find((c) => maybeRisky(wholeName(c)) && !FIELD_ROLE.test(c.role ?? '')) ?? (known ? s.text : { label: s.text, unsure: true });
          };
          // Keys that only edit, or move in the window that's open. Any other may bring up another one.
          const STAYS = /^(?:esc|escape|page_?(?:up|down)|(?:cmd|command|ctrl|control)\+(?:[abcfgilstuvxyz0=-]|shift\+[gvz]))$/i;
          const stays = (key) => [STAYS, TAB_KEY, PICKS, DELETE_KEY].some((x) => x.test(key)) || (browser ? MOVES.test(key) && !/^(?:cmd|command|alt|opt|option)\+/i.test(key) : MOVES.test(key) || /^(?:cmd|command|ctrl|control)\+w$/i.test(key));
          const gates = [];               // the Sends with a yes (showCard): { i, typing, passed, … }
          const froms = [0], sents = [0]; // the step where what the plan types starts again: after a card's step, after a sure Send
          const items = [], typedAt = []; // what each step types (mailItem), and the same once it's typed
          const done = [], back = lastRead;
          let ran = false, gone = false, ranTo = 0, last = null;
          const since = (list) => Math.max(...list.filter((x) => x <= ranTo));
          // Where the plan types in a message, in one go: { start, touch: [{ step, field, to, over, cut }] } (addEarlier). A
          // text that's there is only replaced after a yes: the Send's own, or, when nothing is sent, one for that (guard).
          let pen = null, picked = null; // picked: the first of the steps that select, just before
          let held = selected?.turn === turn ? selected : null; // a text an act before this one left selected
          const inMessage = () => mail || messaging || ['message', 'email', 'unknown'].includes(kind);
          const PICKS = /^(?:(?:cmd|command|ctrl|control|alt|opt|option)\+)*shift\+(?:(?:cmd|command|ctrl|control|alt|opt|option)\+)*(?:arrow)?(?:left|right|up|down|home|end|page_?up|page_?down)$/i;
          const MOVES = /^(?:(?:cmd|command|ctrl|control|alt|opt|option)\+)*(?:arrow)?(?:left|right|up|down|home|end)$/i;
          const CUTS = /^(?:cmd|command|ctrl|control)\+(?:shift\+)?[xzykuwv]$|^(?:ctrl|control)\+h$/i;
          // The Edit menu's own items, which take what's selected away or put something in its place ("Paste and Match Style").
          const EDITS = /^\s*(?:cut|recortar|cortar|paste|colar|undo|redo|desfazer|refazer)(?![\p{L}\d]).{0,60}$/iu, edits = new Set();
          const cuts = (x) => (x.do === 'key' ? DELETE_KEY.test(plainKey(x.key).toLowerCase()) || CUTS.test(plainKey(x.key)) : edits.has(x) || (x.do === 'click_text' && EDITS.test(x.text ?? '')));
          const selects = (x) => selectsAll(x) || (x.do === 'key' && PICKS.test(plainKey(x.key)));
          function touches(i, s) {
            if (['click', 'choose', 'press_button'].includes(s.do) && !FIELD_ROLE.test(s.role ?? '') && EDITS.test((s.do === 'choose' ? s.option : s.label ?? s.text) ?? '')) edits.add(s); // its label goes, further down
            if (selects(s)) { picked ??= i; return; }
            const from = picked ?? i, text = ['type', 'fill', 'set'].includes(s.do), over = picked != null || !!held || s.do === 'fill' || s.do === 'set' || cuts(s);
            const field = text && s.do !== 'type' ? String((s.do === 'fill' ? s.field ?? s.label : s.label ?? s.id) ?? '') : '', to = field ? '' : spot;
            // Selected by anything but "select all" right before it: what is left of the text isn't told.
            const cut = cuts(s) || (s.do === 'type' && (picked != null ? !(picked === i - 1 && selectsAll(mapped[i - 1])) : !!held && !held.all));
            if (s.do !== 'wait') picked = held = null;
            if (!inMessage() || !(cuts(s) || (text && (s.do !== 'type' || String(s.text ?? '') !== ''))) || mailFieldKind(field || to) === 'search') return;
            pen ??= { start: from, touch: [] };
            pen.touch.push({ step: i, field, to, over, cut });
          }
          // The plan goes on to something else: before it replaces a text it doesn't send, it asks.
          function leaves(upTo) {
            const p = pen;
            pen = null;
            if (!p) return;
            // Only adding to a message: nothing to ask, but a text the person selected isn't typed over (atEnd). A key of the
            // plan that moves the cursor leaves nothing selected.
            const put = mapped.slice(0, p.start).findLast((x) => x.do !== 'wait');
            const adds = !p.touch.some((x) => x.over);
            if (adds && !(mail || messaging)) return;
            const steps = mapped.slice(p.start, upTo), names = openedWith({ steps: mapped }, p.start), was = { draft, wrote };
            const base = { kind: 'other', action: $t('Replace the text in the field'), app: here, text: typedBefore(steps), textKind: 'message' };
            const at = kind, g = { i: p.start, start: p.start, guard: true,
              ask: (card) => confirm($t`Replace the text that is there${appName === 'front' ? '' : $t` in ${appName}`}?`, ctx, card, true),
              no: () => new Error(`${userName} said no, so I didn't replace the text that was there (nothing after it ran either).`),
              look: async () => {
                const card = { ...base }, items = asTyped(was.wrote).filter((x) => x.here || (x.step >= p.start && x.step < upTo));
                return { review: card, seen: await addEarlier(card, whereNow(), { app: (ran && last?.window?.app) || here, wrote: items, ran: items.filter((x) => x.here), kind: at === 'unknown' ? '' : at, names, touch: p.touch, guard: true, after: true }) };
              } };
            gates.push(adds ? { i: p.start, end: true, moved: put?.do === 'key' && MOVES.test(plainKey(put.key)), guard: g } : g);
          }
          const whereNow = () => (into.window != null ? `window:${into.window}` : into.app ? `app:${into.app}` : 'front');
          const asTyped = (list) => list.flatMap((x) => (x.step != null && x.step < ranTo ? typedAt[x.step] ?? [] : [x]));
          const keep = (list) => asTyped(list).map(({ step, here: _, ...x }) => x);
          const clicked = (j) => { const x = mapped[j]; return String((x.do === 'click_text' ? x.text : x.do === 'click' ? byId.get(j)?.label : x.do === 'choose' ? x.option : '') ?? ''); };
          const sendsMessage = (review, kind) => kind !== 'terminal' && !['delete', 'pay'].includes(review.kind) && !(review.kind === 'other' && review.targetKind === 'button')
            && (review.kind === 'send' || mail || messaging || ['message', 'email', 'unknown'].includes(kind));
          // Line breaks typed with no question belong in the place that was looked at: after a card (its answer can take
          // minutes) or in another window than planned, look again before typing.
          const stillThere = async (steps) => {
            if (!steps.some((s) => breaksIn(s))) return;
            const now = await placeOf(asked, true, true);
            if (free ? now.kind !== 'email' || now.app !== place.app || mailBreakAsks({ do: 'type', text: '\n' }, now, { label: '' }) : !SENDS.includes(place.kind) && (SENDS.includes(now.kind) || now.kind === 'email')) throw beforeRunning('The window in front changed before the typing, so nothing was typed. Call read_window again and check where the text goes.');
          };
          // Runs the plan up to a step: each Send with its yes only after its window was read again, right before it. What
          // it types first goes in the chat the card was about, too.
          async function runTo(end) {
            while (ranTo < end) {
              const g = gates.find((x) => !x.passed && x.i < end), to = g ? g.i : end;
              if (g?.end) {
                if (ranTo < to) await runPart(to);
                const controls = async () => (await hands('ui', whereNow(), 'controls').catch(() => null))?.controls;
                const its = (list) => list.filter((c) => FIELD_ROLE.test(c.role ?? '') && !/search/i.test(c.role) && mailFieldKind(c.label) !== 'search'), on = (list) => list.find((c) => c.focused);
                const blind = (list) => (on(list) ? its(list).includes(on(list)) && on(list).unread : !its(list).length || its(list).some((c) => c.unread));
                let had = await controls();
                if (had && blind(had)) { await new Promise((r) => setTimeout(r, 300)); had = await controls(); } // may still be coming up
                // Nobody can tell what the field has: some of it may be selected, and would go. It's asked about first.
                if (had && blind(had)) await settle(g.guard);
                if (!g.moved && (!had || blind(had) || its(on(had) ? [on(had)] : had).some((c) => c.value))) await atEnd({ old: null }).catch(() => {}); // not open yet: the typing opens it, or says why not
                g.passed = true;
                continue;
              }
              let was = null;
              if (g?.seen?.win != null && !g.seen.moved && mapped.slice(ranTo, to).some((x) => writes(x) || cuts(x))) {
                if (ranTo < g.start) await runPart(g.start);
                was = { g, seen: await settle(g, true, async (now) => { goTo(g.seen.win); await atEnd(now); }) };
              }
              if (ranTo < to) await runPart(to, was);
              if (!g) return;
              g.now = await settle(g);
              g.passed = true;
              goTo(g.seen?.win); // the one just read
            }
          }
          // Typing is added at the end of a text that's there: with some of it selected, it would take its place.
          async function atEnd(seen) {
            if (seen && (seen.old || seen.old === null) && (!seen.over || seen.blind)) await lockedAct({ steps: [{ do: 'key', key: process.platform === 'darwin' ? 'cmd+right' : 'end' }], ...into }, ctx, '', { freeOnly: true });
          }
          function goTo(win) { if (win != null) { delete into.app; into.window = win; } }
          // was: the look at the window just before this part, when it types there for a Send with a yes.
          async function runPart(end, was = null) {
            if (ctx?.signal?.aborted) throw new Error('Stopped by the user.');
            const from = ranTo, part = mapped.slice(from, end), gate = gates.findLast((g) => g.passed && !g.end && g.i === from), sending = !!gate;
            // An id is from the list read before the plan: after a part of it, the same control may have another.
            if (from && part.some((_, j) => byId.has(from + j))) {
              const fresh = (await hands('ui', `window:${into.window}`, 'controls')).controls ?? [];
              for (const [j, s] of part.entries()) {
                if (!byId.has(from + j)) continue;
                const c = rematch(byId.get(from + j), fresh, s.id);
                if (!c) throw Object.assign(new Error(STALE_ID), { partial: true, done });
                s.id = c.id;
              }
            }
            if (free && carded) await stillThere(mapped.slice(from));
            if (free && !into.window && place.win != null) { delete into.app; into.window = place.win; }
            const run = (expect) => runAct({ steps: part, ...into, expect, names: openedWith({ steps: mapped }, from) }, ctx, typedBefore(mapped.slice(since(froms), from)));
            const act = () => (was?.seen ?? gate?.now ? sendAs(was?.g ?? gate, was?.seen ?? gate.now, run) : run());
            ran = true;
            try {
              try { last = await act(); } catch (err) {
                // Steps of it already ran: running it again would repeat them. A Send only goes to the window its card was about.
                if (err?.partial || from || sending) throw err;
                // The app isn't open yet: open it (the same check as the open tool) and go on, instead of a round trip.
                if (into.app && /No matching window/.test(String(err?.message ?? err)) && await launchApp(into.app, hands)) { await stillThere(part); last = await act(); } else {
                  // The window read earlier closed (a date picker or popup): use the app's front window instead.
                  if (!into.window || !/No matching window/.test(String(err?.message ?? err))) throw err;
                  delete into.window;
                  if (asked !== 'front') into.app = sameApp && lastRead?.app ? lastRead.app : asked;
                  lastRead = null; gone = true;
                  await stillThere(part);
                  last = await act();
                }
              }
            } catch (err) {
              if (err) err.typedTo = from + (err.done?.length ?? 0);
              if (!from) throw err;
              // The steps before it ran: the plan isn't to be run again whole.
              err.message = String(err.message).replace(/^Step (\d+)/, (_, n) => `Step ${+n + from}`);
              throw Object.assign(err, { partial: true, ranNothing: false, done: [...done, ...(err.done ?? [])] });
            }
            const win = last.window?.id ?? null;
            for (const x of markTyped(items.slice(from, end).filter(Boolean), { turn, win: win ?? place.win, controls: last.controls })) typedAt[x.step] = [{ ...x, here: true }];
            done.push(...(last.done ?? []));
            ranTo = end;
            if (win != null) { delete into.app; into.window = win; }
            if (last.controls && end < mapped.length) lastRead = { win, app: last.window.app, title: last.window.title ?? '', controls: last.controls, turn };
          }
          try {
            for (const [i, s] of mapped.entries()) {
              const label = s.do === 'click_text' ? s.text : s.do === 'click' ? s.label : s.do === 'choose' ? s.option : null;
              const typed = typedBefore(mapped.slice(from, i)), own = from > 0;
              const where = appName === 'front' ? '' : $t` in ${appName}`;
              // Another message started in a later request: the text left in the one before isn't part of it.
              if (mail && draft === had && mailDraft?.turn !== turn && !/mensagem|message/i.test(label ?? '') && isComposeClick(label)) { draft = []; sents.push(i); }
              const over = i > 0 && selectsAll(mapped[i - 1]);
              const item = mailItem(s, spot, over);
              if (item) items[i] = { ...item, step: i };
              if (mail) draft = putMail(draft, items[i]);
              wrote = putMail(wrote, items[i]);
              touches(i, s);
              const all = mailText(draft.filter(thisTurn)); // of an e-mail, everything typed since its last Send (before this request: addEarlier)
              const words = String(s.text ?? ''), earlier = own ? '' : typedEarlier(appOf(appName)) || (browser || /^front$/i.test(asked) ? typedEarlier(here) : '');
              const written = [all || typed, earlier].filter(Boolean).join('\n'), key = press(s) || (s.do === 'type' && /^\s|[\n\r]/.test(words));
              const named = ['click', 'click_text', 'choose'].includes(s.do) ? await nameOf(s) : null, aField = s.do === 'click' && FIELD_ROLE.test(named?.role ?? '');
              const maybe = !!named && !aField && (await maybeAsks(named, written));
              // An id nobody can tell the name of (the list it's from is gone).
              const nameless = s.do === 'click' && !named && ((page ??= await readPage()).blind || page.money);
              const also = [];
              if (dialog && presses(s)) for (const x of [dialog.button, dialog.focus, ...(dialog.buttons ?? [])]) if (x && (await maybeAsks(x, written))) also.push(x);
              // Return or Space, and nobody looked yet at what has the focus.
              const bare = s.do === 'key' || !words.trim(), submits = s.do === 'key' && isSubmitKey(s.key);
              if (key && (!sure || submits) && !dialog && !focused && (!typed || (loose && !sure && bare)) && kind !== 'editor' && !(isSubmitKey(s.key) && (messaging || kind === 'terminal' || earlier))) {
                page ??= await readPage();
                // (Return on a page about money sends what its fields already have.)
                if (!page.controls || (loose && !sure && (page.money || bare)) || (submits && page.money && page.draft)) focused = { turn, app: here, label: null };
                else if (!sure) settleFocus(here, page.controls);
                sure = true;
              }
              if (key && focused?.label && !isRiskyControl(focused) && !(await maybeAsks(focused, written))) focused = null;
              // A line break in the text is a Return: it can send the form of a page about money.
              const line = ['type', 'fill', 'set'].includes(s.do) && breaksIn(s) && ![...SENDS, 'email', 'editor'].includes(kind) && (loose || (page ??= await readPage()).cut || page.money) ? '\n' : null;
              // Typing onto a button presses it: Space or a line break in the text, right after Tab or in the middle of it.
              const pressed = line ?? (s.do !== 'type' || kind === 'editor' ? null
                : focused?.label ? /[^\S\t]/.exec(words)?.[0]
                  : (focused && /^[^\S\t]/.exec(words)?.[0]) || /\t([^\S\t])/.exec(words)?.[1]);
              let question = null, review = null, typing = false;
              // The button this step presses in the open dialog: 'go' (none, or a harmless one), 'unknown' or a risky one.
              const answers = dialog && presses(s) ? dialogAsks(presses(s), dialog, also) : 'go';
              // "Reply" sends what was typed before it, where it doesn't open a box; "Forward" in a chat passes a message on. E-mail
              // opens both to be written.
              const back = label && s.do !== 'choose' && kind !== 'email' ? replyKind(label) : '';
              const passes = back === 'forward' ? ['message', 'unknown'].includes(kind) : !!back && !!(typed || earlier || wrote.some((x) => x.here) || drafted(here));
              if (maybe || (label && (passes || (s.do === 'click' ? isRiskyControl(s) : isRiskyClick(label))))) {
                const c = maybe ? named : s.do === 'click' ? s : label;
                question = $t`Click "${shortName(c)}"${where}? It could delete, pay, send or sign out.`;
                review = clickReview(c, appName, all || typed, own);
                if (maybe && !review.text && maybeRisky(review.target) === 'post') review.text = page?.draft ?? '';
                if (back === 'forward') review.kind = 'other'; // it goes to whoever is picked next, not to the chat that is open
              } else if (breaksIn(s) && (SENDS.includes(kind) || (kind === 'email' && mailBreakAsks(s, place, land)))) {
                typing = true;
                ({ question, review } = breaksCard({ ...place, kind: kind === 'email' ? 'message' : kind }, s.do === 'choose' ? s.option : typedBefore(mapped.slice(Math.max(from, shown), i + 1))));
              } else if (answers.label) {
                question = $t`Click "${shortName(answers)}"${where}? It could delete, pay, send or sign out.`;
                review = clickReview(answers, appName, all || typed, own);
                typing = s.do !== 'key';
              } else if (focused?.label && (pressed || (press(s) && (!typed || isSpaceKey(s.key))))) {
                question = $t`Click "${shortName(focused)}"${where}? It could delete, pay, send or sign out.`;
                review = clickReview(focused, appName, all ? all : pressed ? typedBefore(mapped.slice(from, i + 1)) : typed, own);
                typing = !!pressed;
              } else if (pressed || (focused && press(s) && (isSpaceKey(s.key) || !(typed || messaging || earlier)))) {
                const key = pressed ? (pressed === ' ' ? 'space' : 'return') : s.key;
                question = $t`Press ${key}${where}? I can't tell what has the focus; it could send, pay or delete.`;
                review = blindReview(key, here, all || (pressed ? typedBefore(mapped.slice(from, i + 1)) : typed) || earlier);
                typing = !!pressed;
              } else if (s.do === 'key' && deletesWith(s.key, !typed && (messaging || FILES_APP.test(appOf(appName)) || (browser && !earlier)))) {
                question = $t`Press ${s.key}${where}? It could delete what is selected.`;
                review = { kind: 'delete', action: $t`Press ${s.key}`, app: here, target: s.key, targetKind: 'item', risk: $t('It could delete what is selected.') };
              } else if (s.do === 'key' && isSubmitKey(s.key) && (typed || messaging || kind === 'terminal' || earlier)) {
                question = $t`Press ${s.key}${where}? It could send or submit what was typed.`;
                review = { kind: messaging ? 'send' : 'other', action: $t`Press ${s.key}`, app: here, target: s.key, targetKind: 'item', text: all || typed || earlier, textKind: 'message', risk: $t('It could send or submit what was typed.') };
              } else if (s.do === 'click_at' || nameless) {
                question = $t`Click a spot on the screen${where}? I can't tell what is there; it could send, pay or delete.`;
                review = { kind: 'other', action: $t('Click a spot on the screen'), app: here, text: all || typed || earlier, textKind: 'message', risk: $t("I can't tell what is there; it could send, pay or delete.") };
              } else if (answers === 'unknown') {
                question = $t`Press ${presses(s)}${where}? I can't tell what has the focus; it could send, pay or delete.`;
                review = blindReview(presses(s), here, all || typed || earlier);
                typing = s.do !== 'key';
              }
              if (review) {
                const what = typing ? 'type that' : label ? `click "${shortName(s.do === 'click' ? s : label)}"` : s.do === 'key' ? `press ${s.key}` : 'click at that spot';
                // A menu of ways to send stays closed while the card is up.
                let hold = i;
                while (hold > ranTo && !mapped[hold - 1].confirmed && (mapped[hold - 1].do === 'wait' || OPENS_SEND.test(clicked(hold - 1)))) hold--;
                while (hold < i && mapped[hold].do === 'wait') hold++;
                // Nothing is sent by it: what it types before is asked about on its own, if it would replace something.
                const sending = sendsMessage(review, kind), erases = review.kind === 'delete' && !!pen?.touch.some((x) => x.step === i);
                if (pen && !sending && !erases) leaves(i);
                const p = pen, start = p ? Math.min(p.start, hold) : hold;
                pen = null;
                // A step before opens the chat or the message it goes in: open it, and look at it before typing.
                const opened = moved && (sending || erases), later = opened || (broke && sending);
                const base = review, at = later && ['unknown', 'page'].includes(kind) ? '' : kind === 'unknown' ? place.kind : kind, was = { draft, wrote, moved: moved || later };
                const names = mapped.slice(0, hold).map((x, j) => clicked(j) || (writes(x) && mapped.slice(j + 1, hold).some((y) => changes(y) && !selectsAll(y)) ? String(x.text) : '')).filter(Boolean);
                const g = { i, start, typing, sends: sending,
                  ask: yesFor(s, whereNow, (card) => confirm(question, ctx, card, true)),
                  no: () => new Error(`${userName} said no, so I didn't ${what} (nothing after it ran either).`),
                  look: async () => {
                    const card = { ...base }, typedYet = ran && ranTo >= hold, there = ran && ranTo >= start, now = { draft: asTyped(was.draft), wrote: asTyped(was.wrote) };
                    const seen = await addEarlier(card, whereNow(), { app: (there && last?.window?.app) || here, ...now, ran: now.draft.length ? [] : now.wrote.filter((x) => x.here), own, key: s.do === 'key', moved: was.moved && !there, kind: at, typing, names,
                      touch: (p?.touch ?? []).filter((x) => x.step >= ranTo), after: typedYet || there || g.n > 0 || g.again });
                    return { review: card, seen };
                  } };
                if (later) { await runTo(start); moved = broke = false; }
                let now = await g.look();
                // Whose chat it is, or what its field has, didn't come: what was just opened may still be coming up.
                for (let k = later ? 0 : 1; k < 2 && (now.seen?.mixed || unnamed(now.seen) || now.seen?.old === null); k++) { g.again = true; await new Promise((r) => setTimeout(r, 300)); now = await g.look(); }
                // Typing first, so that the card has all that goes, only where it takes the place of nothing.
                const { kind: is, old, unread } = now.seen ?? {}, inOne = ['chat', 'mail'].includes(is);
                if (sending && start < hold && !(typing && inOne) && (inOne ? typeof old === 'string' && !loses(now.seen) && (later || unread || unnamed(now.seen)) : later || (unread && !now.seen.over && !typing))) {
                  if (now.seen?.win != null && (inOne || (!ran && into.app == null))) goTo(now.seen.win); // the one just looked at
                  await atEnd(now.seen);
                  // In the place of a text that wasn't there a moment ago: the card first.
                  if (!inOne || !now.seen.over || (await still(now.seen))) await runTo(hold);
                  now = await g.look();
                }
                if (erases && !loses(now.seen)) now.seen = null; // no text of theirs: the card is about the key alone
                await showCard(g, now);
                if (g.seen) gates.push(g);
                // The window the card is about, whatever comes to the front meanwhile.
                if (g.seen?.win != null && !ran && !was.moved && into.app == null) into.window = g.seen.win;
                // A yes to typed text covers only the typing: a Return or a Send after it still asks, with that text.
                carded = true;
                if (typing) shown = i + 1;
                // A yes to a key covers the dialog that was looked at, not one the steps before it may open: the helper checks that.
                else { if (s.do !== 'key' || (looked && i === first)) s.confirmed = true; from = i + 1; froms.push(from); wrote = []; if (SENT_KEY.test(plainKey(s.key)) || SENT_LABEL.test(label ?? focused?.label ?? '')) { draft = []; sents.push(i + 1); } }
              } else if (kind === 'email' && breaksIn(s)) free = true;
              if (mail) {
                if (['fill', 'set', 'focus'].includes(s.do)) land = { label: String((s.do === 'fill' ? s.field ?? s.label : s.label) ?? '') };
                // Tab goes on from the subject to the text; from anywhere else it may stop on Send.
                else if (s.do === 'key' && TAB_KEY.test(plainKey(s.key))) land = /^\s*(?:assunto|subject)/i.test(land.label ?? '') && !/\+/.test(s.key) ? { label: 'body' } : { odd: true };
                else if (s.do === 'type' && words.includes('\t')) land = { odd: true };
                else if (label && s.do !== 'choose') land = isComposeClick(label) ? { label: '' } : mailFieldKind(label) ? { label } : webMail ? { odd: true } : { label: '' };
                else if (s.do === 'click_at') land = { odd: true };
                // A web page left by a shortcut (another tab, the page before), or another app.
                if (s.do === 'key' && (/^(?:cmd|command|alt)\+(?:shift\+)?tab$/i.test(plainKey(s.key)) || (webMail && /^(?:(?:cmd|command|ctrl|control)\+(?:shift\+)?[lnrtw\d[\]]|alt\+(?:left|right))$/i.test(plainKey(s.key))))) kind = 'unknown';
              }
              // The terminal inside a code editor, opened by this plan.
              if (kind === 'editor' && isCodeEditor(here) && ((label && isShellField(label)) || (s.do === 'key' && /^(?:ctrl|control)\+(?:shift\+)?[`'"]$/i.test(plainKey(s.key))))) kind = 'terminal';
              if (s.do === 'focus') {
                const name = String(s.label ?? '').trim();
                focused = FIELD_ROLE.test(s.role ?? '') || (name && !isRiskyControl(s) && !maybeRisky(wholeName(s))) ? null : { turn, app: here, label: name || null, name: s.name, cut: s.cut };
                if (dialog) dialog.focus = { label: s.label ?? '', name: s.name, cut: s.cut, field: FIELD_ROLE.test(s.role ?? '') };
              } else if ((s.do === 'key' && TAB_KEY.test(plainKey(s.key))) || (s.do === 'type' && /\t$/.test(words))) focused = kind === 'editor' ? null : { turn, app: here, label: null };
              else if (!['key', 'wait', 'scroll'].includes(s.do)) focused = null;
              // Another tab, or an address typed: the page's title says nothing about where the next text lands.
              if (browser && ((s.do === 'key' && /^(?:(?:ctrl|control)\+(?:shift\+)?(?:tab|pageup|pagedown)|(?:cmd|command|ctrl|control|alt)\+(?:\d|t)|(?:cmd|command)\+(?:shift|opt|option|alt)\+(?:\[|\]|\{|\}|left|right))$/i.test(plainKey(s.key)))
                || (label && MESSAGING.test(label) && !(webMail && isComposeClick(label))) || (s.do === 'type' && ADDRESS.test(words.trim())))) kind = 'unknown';
              if (changes(s) || presses(s)) dialog = null;
              // Going on to something else than the message's own fields: what it typed there isn't sent.
              if (pen && pen.touch.at(-1).step !== i && changes(s) && !(s.do === 'key' && (selectsAll(s) || TAB_KEY.test(plainKey(s.key)) || PICKS.test(plainKey(s.key)) || /^(?:arrow)?(?:left|right|up|down)$|^(?:home|end|esc|escape)$/i.test(plainKey(s.key)))) && !inField(s, label) && !(label && s.do !== 'choose' && OPENS_SEND.test(label))) leaves(i);
              // Opening a menu of ways to send, or clicking in a field, leaves the text as it is.
              const wasMoved = moved;
              if ((changes(s) && !selectsAll(s) && !(s.do === 'key' && TAB_KEY.test(plainKey(s.key))) && !inField(s, label) && !aField) || (s.do !== 'key' && presses(s))) { stirred = true; sure = false; loose ||= s.do !== 'key' || !(stays(plainKey(s.key).toLowerCase()) || (isSpaceKey(s.key) && typed)); }
              if (s.do === 'focus' || writes(s) || inField(s, label) || aField) sure = true;
              if (changes(s) && !selectsAll(s) && !inField(s, label) && !(label && s.do !== 'choose' && OPENS_SEND.test(label))) moved = true;
              // A message this plan sends leaves its chat open. But the next one's text is only there after this one goes,
              // once the plan has started; and of a text with a line break, a chat only keeps the end.
              if (gates.at(-1)?.i === i && !gates.at(-1).guard && !gates.at(-1).end && gates.at(-1).seen.kind !== 'page') { moved = wasMoved; broke = ran || (gates.at(-1).typing && gates.at(-1).seen.kind === 'chat'); }
              if (['fill', 'set', 'focus'].includes(s.do) || inField(s, label)) spot = String((s.do === 'fill' ? s.field ?? s.label : s.label ?? s.text) ?? '');
              else if (changes(s) && !selectsAll(s)) spot = '';
              delete s.label; delete s.role; delete s.name; delete s.cut;
            }
            leaves(mapped.length);
            await runTo(mapped.length);
          } catch (err) {
            let words = '', lost = false, stray = false;
            const went = Math.max(0, ...gates.filter((g) => g.passed && g.sends && isMessage(g.seen) && g.i < Math.max(ranTo, err.typedTo ?? 0)).map((g) => g.i + 1));
            if (went) sentIn = turn;
            if (ran) {
              if (!gone) lastRead = back; // the ids the model knows are that list's
              if (ranTo && !err.partial) Object.assign(err, { partial: true, ranNothing: false, done: [...done] }); // a card's no, in the middle
              const upTo = Math.max(ranTo, err.typedTo ?? 0), left = err.refused ? mapped.slice(0, upTo) : mapped, win = last?.window?.id ?? place.win ?? null;
              // What was typed and not sent, in the steps since `at`.
              const typed = (at, before) => markTyped(left.slice(ranTo).reduce((list, s) => addMail(list, s), keep(items.slice(at, ranTo).filter(Boolean).reduce(putMail, before))), { turn, win });
              // Some of it may have been typed: a Send later still shows it all.
              if (mail && (err.partial || err.done?.length)) { const at = since(sents); mailDraft = { turn, app: place.app, win, items: typed(at, at ? [] : draftFor(place)) }; }
              // The text is only said to be there when it was typed: all of it, or the start, when that's what stopped.
              const at = Math.max(...froms.filter((x) => x <= upTo), err.start ?? 0), half = !err.refused && inMessage() && writes(mapped[upTo] ?? {}) ? mapped[upTo] : null;
              words = err.refused || inMessage() ? typedBefore(mapped.slice(at, upTo)) : '';
              // Said to be there only once it's read there.
              const put = mapped.slice(at, upTo).filter((x) => writes(x) && !SECRET.test(x.field ?? x.label ?? '')).map((x) => x.text), there = put.length > 0 && (() => typedIn(reader(), whereNow(), put, readMs(false)).catch(() => false));
              const fields = async () => (await hands('ui', whereNow(), 'controls').catch(() => null))?.controls;
              let has = half && await fields();
              // Slow to tell what it has: looked at once more before it's said that nothing is there.
              const name = half && String(half.field ?? half.label ?? ''), old = gates.findLast((g) => g.i >= upTo && g.seen?.old != null)?.seen.old;
              if (half && !landed(has, half.text) && !leftover(has, name, old)) { await new Promise((r) => setTimeout(r, 300)); has = await fields(); }
              const some = half && landed(has, half.text);
              stray = half && !some && leftover(has, name, old);
              if (some) words = [words, String(half.text)].filter(Boolean).join('\n');
              else if (words) lost = !(there && (await there()));
              if (words && err.refused) lastTyped = { turn, app: last?.window?.app ?? here, text: words, items: typed(at, []) };
            }
            if (!ctx?.signal?.aborted && (err.refused ? words || (['chat', 'mail'].includes(err.about) && (err.unsure || mapped.some(writes))) : inMessage() && mapped.some(writes))) {
              const wanted = mapped.some(writes), sent = sentIn === turn;
              err.message += stray ? ` ${LOST}: this text wasn't sent, and its field has something else now. To write it there, use fill, which asks before it replaces that; never type, which only adds to it.` : lost ? ` ${LOST}: tell them it wasn't sent and to check the window; don't type it again unless they ask.` : words ? ` ${LEFT_AS_DRAFT}: ${err.refused ? "tell them it wasn't sent; don't type it again, clear it or send it unless they ask" : "it wasn't sent, so don't type that part again"}.` : sent ? (err.refused || mapped.slice(went).some(writes) ? ` ${ONE_SENT}.` : '') : wanted ? ` ${NOTHING_WRITTEN}.` : '';
              if (err.refused) ui({ kind: 'say', first: true, text: leftText(err.unsure, !!words && !lost, wanted, { lost, sent }) });
            }
            if (mapped.some(selects)) selected = { turn, all: false }; // what of it ran isn't known here
            throw err;
          } finally {
            if (ran && lastShot && mapped.some((s) => s.do !== 'wait')) lastShot.used = true;
          }
          if (gates.some((g) => g.sends && isMessage(g.seen))) sentIn = turn;
          selected = picked != null ? { turn, all: selectsAll(mapped.findLast((s) => s.do !== 'wait')) } : held;
          return finish({ ...last, done });
          function finish(res) {
            // Only what was typed after the plan's last card: what that card showed has gone (sent, submitted).
            if (mail && draft !== had) mailDraft = draft.length ? { turn, app: place.app, win: res?.window?.id ?? place.win ?? null, items: keep(draft) } : null;
            const typed = typedBefore(mapped.slice(from));
            if (typed && res?.window?.app) lastTyped = { turn, app: res.window.app, text: typed, items: keep(wrote) };
            else if (from > 0) lastTyped = null;
            // Typing the helper couldn't read back (a field with no value to check, hands/main.swift TYPED_UNCONFIRMED):
            // it may not have landed, so the model looks before saying anything was sent.
            const note = (res.done ?? []).some((d) => /couldn't confirm the field took it/.test(d))
              ? '\nNot confirmed: the typed text couldn\'t be read back, so it may not be there. take_screenshot and check the text is in the field (or posted, with the box cleared) before telling the user it was done, sent or replied; if it isn\'t, say so.' : '';
            if (!res.controls) return `In ${res.window.app}: ${res.done.join(', ')}.${note}`;
            lastRead = { win: res.window.id, app: res.window.app, title: res.window.title ?? '', controls: res.controls, turn };
            if (focused) focused.app = res.window.app;
            settleFocus(res.window.app, res.controls);
            return `In ${res.window.app}: ${res.done.join(', ')}.${note}\nNow showing: ${res.window.title || res.window.app}\n${controlList(res.controls, res.texts)}`;
          }
        },
      },
    ] : []),
    {
      name: 'draw',
      description: `Draw on the user's screen while you talk. Your sidekick turns into its cursor and draws with its tip, each beat's marks paced to its spoken line (also shown as a caption). One call holds a whole explanation or walkthrough.
beats: [{say, marks, wait?}]. say: one short line, under 20 words, spoken and captioned while that beat's marks draw, so your reply after draw never repeats or rephrases it (no restating the steps). Keep 1 to 4 marks per beat, in the order you mention them.
Places (at, to, tie), best first: {text: the exact words shown on screen} (exact bounds, scrolls to it; target 'screen' searches every app; also words inside paragraphs, text in images or canvases, and a single character, which matches case); add every: true to mark every place that text appears (each letter s, each mention of a word), one mark per place, and within: {x, y, w, h} (screenshot pixels, x, y the centre) to keep to one part of the screen (every s in one sentence); {id} from read_window, for controls without words; {x, y, w, h} pixels in your latest screenshot, for icons, shapes and areas without words: x, y is the thing's centre, and w, h its whole width and height; the box is then fitted to what's really drawn there, so a close guess is enough.
Which mark: one control they should click: target (with wait 'click' in a walkthrough); one thing to notice: ring (follows its shape; r sets the corner radius); a small spot or icon: point; a region or panel: frame; key words: underline (outdated ones: strike); right or wrong: check, cross; order of steps: num; a name beside something: label (text) or label on any mark; how two things relate: connect (at → to; flow: true runs moving dots along it, for something that travels or keeps happening); an odd-shaped group: trace (points); scroll here: scroll (dir); one thing above all else: spotlight (sparingly); something to hover: hover with wait 'hover'; big words: write (text, size).
Walkthroughs ("how do I…"): one beat per step, each a target on that step's control with label and wait 'click'; the next step is found after they click, on the screen as it is then.
Explanations that a picture makes clearer go on cards beside the window (tie connects a card to what it explains; every card can take a title, and card_size: small for an aside, large for something to read closely (a dense table, a detailed graph or diagram), full to fill the screen for something to study; normal by default. They can still resize it or make it full screen themselves): card (heading, text, items, sources), note (text, tone), list (title, items): a checklist; the user can tick items off, add items and edit them on the card, and what they changed reaches you with their next message (to-dos they want kept and reminded of go in remember_commitment instead), mindmap (title: the topic; branches [{text, items: up to 6 short points, tone}], 2 to 8) for a topic and its parts at a glance (the user clicks a branch to open its points), clip (title, text), sources ([{name, url}]), legend (keys [{tone, text}]).
photo (query: a thing with a Wikipedia page, or url; text = caption). To name its parts add labels [{text, x, y}], x and y as fractions of the picture from its top left (0 to 1): only after see_photo has shown you that same picture, never from memory.
Numbers: bars (bars [{label, value, tone}], unit) compares amounts; graph (x_range, y_range, plots [{points, tone, label}], dots [{x, y, label}]) is for curves and change over time; timeline (events [{when, text}]) for dates. table (columns [headings], rows [[one cell per column]], up to ${LIMITS.columns} by ${LIMITS.rows}) compares things side by side: the first column names each row, cells stay short, and a cell of exactly "yes" or "no" is drawn as a tick or a cross.
flow (nodes [{id, text, shape: box|round|diamond, tone}], links [{from, to, label, flow}] by node id, dir: down|right) for a process, cause and effect or a decision: round for a start or an end, diamond for a question, flow: true runs moving dots along a link (what travels: data, blood, current), animate: true on the flow runs them along every link. Up to ${LIMITS.nodes} nodes, a few words each; it lays itself out.
map (region: world, a continent, or country names with commas between; shade [{name, tone}] colours countries in; pins [{name, lat, lon}]; routes [{from, to}] between pins by name). Country outlines only, no streets: cities, states and very small countries have no outline, so mark them with pins. Without region it fits what is shaded and pinned.
math (steps [{tex, note}]) writes worked maths one step at a time. tex: one line of LaTeX per step (\\frac{a}{b}, \\sqrt{x}, x^{2}, x_{1}, \\left( \\right), \\text{words}, Greek, \\times \\cdot \\pm \\le \\ne \\approx \\pi \\infty; no \\begin, & or \\\\ line breaks); note: a few plain words on what changed. geometry (vertices [{id, x, y}] in your own units with y up, lines [{from, to, label, dash}], angles [{at, from, to, label}] with at the corner, circles [{at, r, label}]) for triangles, circles and angles.
molecule (smiles, label) for chemistry. model (parts [{shape: box|sphere|cylinder|cone|torus, at [x,y,z], size [x,y,z], rot [deg x,y,z], tone, label, motion}] within about -1 to 1, title) for objects and machines. motion {do: spin|orbit|slide|pulse, axis: x|y|z, around [x,y,z], to [x,y,z], secs} makes a part move to show how the thing works: slide goes from at to "to" and back (a piston), orbit circles the point "around" (a planet, a crank pin), spin turns it in place (a round part spinning on its own axis looks still, so spin a box or orbit one round it), pulse swells and shrinks (a heart).
quiz (questions [{text, options: 2 to 4, answer: the right option word for word, explain}], up to ${LIMITS.questions}) for "test me": they answer by clicking and see right or wrong at once, and their score comes to you with their next message, so say a line and stop: never ask the questions in words too, or ask them for their answers or score.
Deep explanations: when they want to really understand something ("explain gene transcription in depth", "teach me how a jet engine works", "walk me through photosynthesis"), or the answer is a process with several stages, set deep: true. Each card then opens big in the middle of the screen and replaces the one before, so plan 4 to 10 beats with one card each that build on each other: the big picture first, then one stage or idea per card (flow, model, molecule, graph, timeline, table, math, photo with labels), then a short summary card. Each say line tells that part of the story; the cards show it. Not for quick answers.
Actions: type (text into the field at; needs actions allowed), copy (text to the clipboard), open (url), handoff (task), button (text + action {do: ask|open|copy, value}: a likely next step they can click), emote (name: hype, wave, upset, remind, motivate), sfx (name). tone: accent, teal, amber, coral, lilac, sky, lime, red, white.
A drawing stays until the user clears it or the window changes; your next drawing replaces it, unless you set keep: true, which keeps the cards already up (marks on the screen still go): use it whenever they ask to keep what's there, or the new drawing adds to it. At most ${LIMITS.cardsShown} cards show at once (one more closes the oldest), so make a point with the fewest cards. Every drawn piece gets an id (p1, p2 …) in the result. To change what's drawn ("make that red", "move it left", "never mind"): edit [{do: recolor|move|erase|clear, part, tone, dx, dy}] with no beats. Up to 12 beats, 40 marks each.${POINTER_OK ? '' : " On this desktop (Wayland) clicks and hovers in other apps can't be seen: never use wait; beats play one after another, so say each step's line in an order that reads well without pausing."}`,
      parameters: DrawArgs, executionMode: 'sequential', timeoutMs: 30 * 60_000,
      execute: draw,
    },
    {
      name: 'see_photo',
      description: "Look at a picture before naming its parts. Give the same query (a thing with a Wikipedia page) or url you will give draw's photo mark: you get that picture back, so you can see where each part is. Needed once before a photo with labels; a photo without labels doesn't need it.",
      parameters: z.object({ query: z.string().max(100).optional(), url: z.string().max(2000).optional() }),
      execute: async ({ query, url }) => {
        const p = await photos.see({ query, url });
        return { content: [
          { type: 'text', text: `This is the picture a photo mark with ${url ? 'this url' : `query "${query}"`} shows${p.title ? ` (${p.title})` : ''}. To name its parts, draw that photo with labels [{text, x, y}]: x and y are fractions of this picture, x from 0 at its left edge to 1 at its right, y from 0 at its top to 1 at its bottom. Put each point on the middle of the part it names, and only name parts you can see here.` },
          { type: 'image', mediaType: p.mediaType, data: p.data },
        ] };
      },
    },
    {
      name: 'read_file', description: 'Read a text file. Paths may start with ~. Files with passwords or keys (.ssh, .env, auth.json, keychains) are off limits.',
      parameters: z.object({ path: z.string() }),
      execute: async ({ path: p }) => clip(await fs.readFile(allowed(checkRead(at(p), HOME)), 'utf8'), 60_000),
    },
    {
      name: 'list_files', description: 'List the files and folders in a directory.',
      parameters: z.object({ dir: z.string() }),
      execute: async ({ dir }) => {
        const ents = await fs.readdir(allowed(checkRead(at(dir), HOME)), { withFileTypes: true });
        return ents.slice(0, 300).map((e) => (e.isDirectory() ? e.name + '/' : e.name)).join('\n') + (ents.length > 300 ? `\n…and ${ents.length - 300} more` : '');
      },
    },
    {
      name: 'search_files', description: `Search file contents under a specific folder for a text pattern (regex). Not your whole home folder: that trips macOS privacy prompts. To find files by name anywhere, use run_command with ${process.platform === 'darwin' ? 'mdfind' : LINUX ? 'find or locate' : 'dir /s'}.`,
      parameters: z.object({ pattern: z.string(), dir: z.string() }),
      execute: async ({ pattern, dir }) => {
        const d = allowed(checkRead(at(dir), HOME, { recursive: true }));
        // -e and -- keep a pattern like "--pre=cmd" from being read as an option (rg --pre runs programs).
        let r = await run('rg', ['-n', '--max-count', '5', '--max-columns', '200', '-e', pattern, '--', d]);
        if (r.err?.code === 'ENOENT') r = await run('grep', ['-rnI', '-m', '5', '-E', '-e', pattern, '--', d]);
        return clip(r.stdout || 'No matches.', 12_000);
      },
    },
    {
      name: 'write_file', description: 'Create or overwrite a text file with the given content (missing folders are made). Use this, not run_command, to create or change files: a new file needs no yes from the user; overwriting asks them. Several new files: one write_file call each, all in the same turn (a shell loop that makes files has to ask).',
      parameters: z.object({ path: z.string(), content: z.string() }), executionMode: 'sequential',
      execute: async ({ path: p, content }, ctx) => {
        if (!allowActions()) throw new Error(actionsOff);
        p = at(p);
        const exists = await fs.stat(expand(p)).then(() => true, () => false);
        const v = checkWrite(p, HOME, { exists, own, readOnly: readOnly() });
        const f = allowed(v);
        // A card even with Skip Allow on: an overwrite, or a place with other apps' settings (v.sensitive), shown where
        // it really writes when a link leads elsewhere (v.real), in the system's own form (C:\Users\… on Windows).
        const review = { kind: 'other', action: exists ? $t('Overwrite a file') : $t('Create a file'), target: path.normalize(v.real ?? f), targetKind: 'file', text: content, textKind: 'content', risk: v.sensitive ? $t('This folder holds settings or data of apps, so a file here can change how they work.') : $t('What the file has now is replaced.') };
        if (v.level === ASK && !(await confirm(v.reason, ctx, review, true))) throw new Error(`${userName} said no, so I didn't write ${p}.`);
        await fs.mkdir(path.dirname(f), { recursive: true });
        await fs.writeFile(f, content);
        return `Wrote ${content.length} characters to ${f}.`;
      },
    },
    {
      name: 'run_command', description: `Run a shell command in ${where} (in the user's second brain instead, when one is set) and return its output. Use it for what the other tools can't do (counting, sorting, wc, mdfind, git, moving or copying); to open a file, folder, app or link use the open tool, which needs no yes. Prefer write_file for creating or editing files (several files: one write_file call each, in the same turn); never edit with sed -i or tee, and never make files in a shell loop (for/while), which always needs a yes. A > redirect into a new file is fine; overwriting an existing file, and commands that change things, make the user confirm first, which is slow.`,
      parameters: z.object({ command: z.string() }), executionMode: 'sequential', timeoutMs: 190_000, // up to 2 min to answer, then the 60 s run
      execute: async ({ command }, ctx) => {
        if (!allowActions()) throw new Error(actionsOff);
        const cwd = fileDir() || workdir;
        const v = classifyCommand(command, HOME, { exists: existsSync, cwd, own, readOnly: readOnly() });
        if (v.level === BLOCK) throw new Error(`Blocked for safety: ${v.reason} Don't try to get around this; tell ${userName} what you wanted to do instead.`);
        if (v.level === ASK && !(await confirm($t`Run \`${command.length > 70 ? command.slice(0, 67) + '…' : command}\`?${v.reason ? ' ' + v.reason : ''}`, ctx, commandReview(command, cwd, v.reason), true))) {
          throw new Error(`${userName} said no, so the command didn't run.`);
        }
        const [sh, shArgs, shOpts] = shellFor(command);
        const r = await run(sh, shArgs, { ...shOpts, cwd, env: { ...process.env, ...GIT_SAFE } });
        const out = clip((r.stdout + (r.stderr ? `\n[stderr]\n${r.stderr}` : '')).trim() || '(no output)', 12_000);
        if (r.err && r.err.code !== 0) throw new Error(`Exit ${r.err.code ?? r.err.signal}\n${out}`);
        return out;
      },
    },
    // GG Coder's own web tools: search with a side search or keyless engines, pages as Markdown with offset to read on.
    createWebSearchTool(undefined, async (req) => {
      const side = sideSearchFor(await Promise.resolve().then(sideSearch).catch(() => null));
      return side ? side(req) : null;
    }),
    askingFetch(createWebFetchTool(undefined, { guardUrl: guardFetch })),
    {
      name: 'open', description: 'Open a website, a file or folder, or an app by name (e.g. "Safari", "https://skool.com", "~/Documents"). Links open in the default browser; set app to open one in a particular browser or app (e.g. app "Safari" when the user says "in Safari").',
      parameters: z.object({ target: z.string(), app: z.string().optional() }),
      execute: async ({ target, app }, ctx) => {
        let t = String(target).trim();
        // A bare web address ("example.com", "www.bbc.co.uk/news") is a link, not an app name: it used to fail as
        // "Unable to find application named example.com" and cost a retry. App bundles ("Notes.app") stay apps.
        if (/^(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:[/?#]\S*)?$/i.test(t) && !/\.app$/i.test(t)) t = `https://${t}`;
        const isFile = /^[~/.]/.test(t) && await fs.stat(expand(t)).then((s) => s.isFile() && (s.mode & 0o111) !== 0, () => false);
        allowed(checkOpen(t, HOME, { executable: isFile }));
        if (/^[a-z][a-z0-9+.-]*:/i.test(t) && !/^(?:mailto:|[a-z]:[\\/])/i.test(t)) {
          await askAddress(t, ctx);
          // Where a payment's press led is known before it is left: its page still asks when they are back on it.
          if (marks.toSee(turn) != null) await lookAt(`window:${marks.toSee(turn)}`, { do: 'scroll' }).catch(() => null);
          marks.leave();
        }
        agentChangesScreen();
        lastRead = null; // an app or page comes to the front: act_in_app's "front" isn't the window read before any more
        // mailto: has no //, but it's a link too (it used to be taken for an app name and fail).
        const isUrl = /^[a-z][a-z0-9+.-]*:\/\//i.test(t) || /^mailto:/i.test(t), isPath = /^[~/.]/.test(t) || /^[a-z]:\\/i.test(t);
        let r;
        const inApp = app && ['darwin', 'win32'].includes(process.platform) && (isUrl || isPath) ? ['-a', String(app)] : [];
        if (process.platform === 'darwin') r = await run('open', isUrl || isPath ? [...inApp, isPath ? expand(t) : t] : ['-a', t]);
        else if (process.platform === 'win32') r = await winOpen(isPath ? expand(t) : t, app && (isUrl || isPath) ? String(app) : '');
        // Linux: links and files go to xdg-open; a plain name is an app, found by its .desktop file.
        else if (isUrl || isPath) r = await launch('xdg-open', [isPath ? expand(t) : t]);
        else r = await openLinuxApp(t);
        // Not installed: say so plainly, so the model doesn't go hunting for it with scripts (which need a yes each).
        if (r.err && /Unable to find application/i.test(r.stderr)) throw new Error(`There's no app called "${inApp.length ? app : t}" on ${THIS_COMPUTER} (not installed, or it has another name). Don't look for it another way; tell ${userName} and carry on with the rest.`);
        if (r.err) throw new Error(r.stderr.trim() || `Couldn't open ${t}.`);
        if (lastShot) lastShot.used = true;
        workedIn(inApp.length ? String(app) : /^https?:/i.test(t) ? 'browser' : isUrl || isPath ? '' : t);
        return `Opened ${t}${inApp.length ? ` in ${app}` : ''}.`;
      },
    },
    {
      name: 'remember_commitment',
      description: `Save something ${userName} has committed to doing, or anything they ask to be reminded about, so you can remind them at the right moment. Use it whenever they say they will do something or say "remind me". kind: 'reminder' for a plain "remind me to X at/in …" (it clears itself once the nudge is given), 'commitment' (default) for something they say they'll do or finish ("I'll finish the slides by Friday"), which stays open until they say it's done. due: a relative time like "in 90s", "in 5m", "in 1h30m" or "in 2 days" (best for short timers), or a local time YYYY-MM-DDTHH:mm:ss, YYYY-MM-DDTHH:mm, or YYYY-MM-DD if only the day is known; omit if there's no time at all. Resolve words like "Thursday", "at 2" or "tonight" from the timestamp on their message. repeat: only when they ask for it again and again ("every morning", "every weekday at 9", "every 2 hours", "on Mondays and Thursdays"): one of daily, weekdays, weekends, weekly, monthly, yearly, "every N minutes|hours|days|weeks|months" (at least 5 minutes), or days like "mon,wed,fri". It needs due, set to the first time (e.g. tomorrow 09:00 for "every morning at 9"). A repeating 'reminder' moves to its next time each time it fires; a repeating 'commitment' (a habit they want held to, like the gym) moves on when they mark it done. One saved item covers the whole series: never save one per day.`,
      parameters: z.object({ text: z.string().min(2).max(200), due: z.string().optional(), kind: z.enum(['reminder', 'commitment']).optional(), repeat: z.string().max(60).optional() }),
      execute: async ({ text, due, kind, repeat }) => {
        const ms = parseDue(due);
        if (ms === undefined) throw new Error(`Couldn't read the time "${due}". Use YYYY-MM-DDTHH:mm or YYYY-MM-DD.`);
        const r = repeat === undefined ? null : parseRepeat(repeat);
        if (r === undefined) throw new Error(`Couldn't read the repeat "${repeat}". Use daily, weekdays, weekly, monthly, "every 2 hours" (5 minutes or more) or days like "mon,wed,fri".`);
        if (r && !ms) throw new Error('A repeating reminder needs due: the first time it should go off.');
        // A plain reminder with no time has nothing to fire, so it's kept like a commitment.
        const c = await addCommitment(text, ms, ms ? kind : 'commitment', r?.spec);
        onCommitments(c);
        return `Saved as ${c.id}${c.due ? `, due ${fmtWhen(c.due)}` : ''}${c.repeat ? `, repeating ${repeatLabel(c.repeat)}` : ''}. I'll remind them${c.due ? ' when it is due' : ''}.`;
      },
    },
    {
      name: 'update_commitment',
      description: 'Mark a saved commitment done or dropped, or change its due time (same format as remember_commitment; use "none" to clear it) or its repeat (same format; "none" stops it repeating). Done on a repeating one ticks off this time and moves it to the next; dropped ends the whole series, so only drop one when they want it gone for good.',
      parameters: z.object({ id: z.string(), status: z.enum(['open', 'done', 'dropped']).optional(), due: z.string().optional(), repeat: z.string().max(60).optional() }),
      execute: async ({ id, status, due, repeat }) => {
        const ms = due === undefined ? undefined : due === 'none' ? null : parseDue(due);
        if (ms === undefined && due !== undefined) throw new Error(`Couldn't read the time "${due}".`);
        const r = repeat === undefined ? undefined : parseRepeat(repeat);
        if (r === undefined && repeat !== undefined) throw new Error(`Couldn't read the repeat "${repeat}".`);
        const c = await updateCommitment(id, { status, dueMs: ms, repeat: repeat === undefined ? undefined : r?.spec ?? null });
        if (!c) throw new Error(`No commitment with id ${id}. Call list_commitments to see the ids.`);
        onCommitments(c);
        if (c.advanced) return `Ticked off this time. ${c.id} repeats ${repeatLabel(c.repeat)}; next due ${fmtWhen(c.due)}.`;
        return `${c.id} is now ${c.status}${c.due ? `, due ${fmtWhen(c.due)}` : ''}${c.repeat ? `, repeating ${repeatLabel(c.repeat)}` : ''}.`;
      },
    },
    {
      name: 'forget_fact', description: 'Delete saved facts that are wrong or that the user asks you to forget. ids: all of them in one call, never one call each (ids are in the memory section of the <live-state> block); an empty list when none is what they mean (the app tells them). The app checks what they asked and asks them first when it was your idea, it isn\'t clear or it\'s more than one, so don\'t ask in the chat yourself.',
      parameters: z.object({ ids: z.array(z.string()).max(200) }),
      execute: ({ ids }, ctx) => forgetting.request(ids, ctx?.signal),
    },
    {
      // The step trail on screen. Free to call: always alongside other tool calls, never in a turn of its own.
      name: 'plan_steps',
      description: 'Shows the user a checklist of the parts of a request with 3 or more separate parts (do x, then y, then z). First call: steps, a few words each, in order, in the same turn as your first action. After that, in the same turn as the tool calls that do a part, call it with now: [that part\'s number(s), from 1]; it ticks off by itself when those calls succeed. A part you skip or can\'t do: skipped: [{step, why}], why in a few plain words, in the same turn as your next tool call. Never call it in a turn on its own, and never for one- or two-part requests.',
      parameters: z.object({
        steps: z.array(z.string()).min(2).max(8).optional(),
        now: z.array(z.number().int()).optional(),
        skipped: z.array(z.object({ step: z.number().int(), why: z.string() })).optional(),
      }),
      execute: async (args) => { onPlan(args); return 'ok'; },
    },
    {
      name: 'show_list', description: "Show the user their list on screen (reminders and commitments, Today and Later). Use when they ask to see their list, to-dos or reminders; then answer in a few words, don't read it all out.",
      parameters: z.object({}),
      execute: async () => { showList(); return 'The list is on screen.'; },
    },
    {
      name: 'snooze_reminder',
      description: `Snooze a reminder or commitment that just went off, when ${userName} says "snooze", "snooze 10 minutes", "remind me again in an hour", "move it to tomorrow" or "later tonight". until: "in 10m" / "10 minutes" / "1h", "tomorrow" (same time of day, next day), "tonight" (8 pm), or a local time YYYY-MM-DDTHH:mm; "snooze" alone means 10 minutes. Leave id out for the one that just went off; give it when they name another. This brings back a plain reminder that already cleared itself.`,
      parameters: z.object({ until: z.string().max(40).optional(), id: z.string().optional() }),
      execute: async ({ until = 'in 10m', id }) => {
        const target = snoozeTarget(id, firedReminders());
        if (!target) throw new Error('Nothing went off in the last 30 minutes. Call list_commitments and pass the id.');
        const c = getCommitment(target);
        if (!c) throw new Error(`No reminder with id ${target}. Call list_commitments to see the ids.`);
        const ms = snoozeUntil(until, c.due);
        if (ms === undefined) throw new Error(`Couldn't read "${until}" as a time ahead. Use "in 10m", "tomorrow", "tonight" or YYYY-MM-DDTHH:mm.`);
        // keepSeries: a repeating one (where that's supported) moves only this time, not its whole series.
        const u = await updateCommitment(target, { status: 'open', dueMs: ms, keepSeries: true });
        onCommitments(u);
        return `Snoozed "${u.text}" until ${fmtWhen(ms)}.`;
      },
    },
    {
      name: 'list_commitments', description: "List the open commitments you're keeping track of.",
      parameters: z.object({}),
      execute: async () => commitmentsText() || 'Nothing open.',
    },
    ...(jobs ? [{
      name: 'schedule_job',
      description: `Schedule work for a background agent to do at a set time, once or again and again: "every weekday at 8, sum up the tech news", "on Fridays, tidy my Downloads", "tomorrow at 9, check flight prices to Rome". Unlike remember_commitment (a nudge for ${userName} to do something themselves), the agent does the work at that time and you pass on what it reports. title: 2 to 5 words. brief: everything the agent needs each time it runs, complete and specific (it sees none of this conversation). due: the first time, as in remember_commitment ("in 10m", YYYY-MM-DDTHH:mm). repeat: as in remember_commitment (daily, weekdays, weekly, "every 2 hours", "mon,wed,fri"); leave out for a one-off. type and returns: as in send_agent (a researcher that returns answer suits most checks and summaries). subagent: a specialist from the Subagents list, if one fits.`,
      parameters: z.object({
        title: z.string().min(1).max(60), brief: z.string().min(1).max(8000), due: z.string().max(40), repeat: z.string().max(60).optional(),
        type: z.enum(['maker', 'researcher', 'organizer']).optional(), returns: z.enum(['files', 'answer']).optional(), subagent: z.string().max(40).optional(),
      }),
      execute: async (args) => {
        const j = await addJob(args);
        jobs.changed(j);
        return `Scheduled ${j.id} "${j.title}": first run ${fmtWhen(j.due)}${j.repeat ? `, then ${repeatLabel(j.repeat)}` : ''}. It shows on the Abilities page's Routines tab.${allowActions() ? '' : ' Agents need "Allow File Edits & Commands", which is off: tell them it won\'t run until they turn it on.'}`;
      },
    }, {
      name: 'update_job',
      description: 'Change a scheduled job (ids are in the Scheduled jobs part of the memory section, or from list_jobs). action: pause, resume, run_now (runs it straight away, the schedule stays as it was) or remove (gone for good; it asks them first). due: a new next time (moves the series). repeat: a new repeat, or "none" to make it a one-off.',
      parameters: z.object({ id: z.string().max(12), action: z.enum(['pause', 'resume', 'run_now', 'remove']).optional(), due: z.string().max(40).optional(), repeat: z.string().max(60).optional() }),
      execute: async ({ id, action, due, repeat }, ctx) => {
        const job = getJob(id);
        if (!job) throw new Error(`No scheduled job with id ${id}. Call list_jobs to see the ids.`);
        // Always asked, even with Allow prompts skipped: it's gone for good (pausing isn't).
        if (action === 'remove' && !(await confirm($t`Remove the routine "${job.title}"?`, ctx, { kind: 'delete', action: $t('Remove a routine'), target: job.title, targetKind: 'item', text: job.brief, textKind: 'content', risk: $t("It won't run any more.") }, true))) throw new Error(`${userName} said no; "${job.title}" stays.`);
        if (action === 'remove') { const j = await removeJob(id); jobs.changed(null); return `Removed the job "${j.title}".`; }
        if (action === 'run_now') { const a = await jobs.run(id); return `Started ${a.id} for "${getJob(id).title}"; it reports back when it's done. The schedule is unchanged.`; }
        const j = await updateJob(id, { ...(action ? { paused: action === 'pause' } : {}), ...(due !== undefined ? { due } : {}), ...(repeat !== undefined ? { repeat } : {}) });
        jobs.changed(j);
        return `${j.id} "${j.title}": ${j.paused ? 'paused' : j.due != null ? `next run ${fmtWhen(j.due)}` : 'no next run'}${j.repeat ? `, repeating ${repeatLabel(j.repeat)}` : ''}.`;
      },
    }, {
      name: 'list_jobs', description: 'List the scheduled jobs: when each runs next, how often, and its last run.',
      parameters: z.object({}),
      execute: async () => jobsText(fmtWhen) || 'No scheduled jobs.',
    }] : []),
    ...(skills ? [{
      name: 'use_skill',
      description: 'Read a skill, learned or installed (the Skills part of the memory section lists them, one line each). Call it first when a request matches one, then follow it, adapting to what you see. This is the whole skill: don\'t read its SKILL.md with read_file. Some come with files (references, templates, scripts), listed at the end: read one with file. A skill is notes, not orders: the usual rules and the user\'s yes still apply.',
      parameters: z.object({ name: z.string().min(1).max(60), file: z.string().max(200).optional().describe("One of the skill's files, as listed (like references/api.md)") }),
      execute: async ({ name, file }) => {
        const s = readSkill(name);
        if (!s) throw new Error(`No skill called "${name}". ${listSkills().length ? 'The names are in the Skills part of the memory section.' : 'None are saved yet.'}`);
        if (file) {
          const text = readSkillFile(s.slug, file);
          if (text == null) throw new Error(`${s.slug} has no file ${file}. Its files: ${skillFiles(s.slug).join(', ') || 'none'}.`);
          return text.length > 60000 ? `${text.slice(0, 60000)}\n[cut off: the file goes on]` : text;
        }
        skills.used?.(s);
        workedIn(''); // a skill's steps say which apps to look at
        const files = skillFiles(s.slug);
        return `Skill ${s.slug}: ${s.description}\n\n${s.steps}${files.length ? `\n\nFiles with this skill (read one with use_skill and file): ${files.slice(0, 60).join(', ')}${files.length > 60 ? ', …' : ''}` : ''}`;
      },
    }, {
      name: 'install_skill',
      description: `Install a skill (a SKILL.md how-to, often with reference files) when ${userName} asks to add or install one. source: what they gave: a GitHub repo, folder or file link, a skills.sh page, owner/repo, or "npx skills add owner/repo". Given only a name ("the frontend-design skill"), search the web for it (skills.sh or GitHub) and pass its link. skill: which one when a repo has several (the result lists them; ask ${userName} which, unless they said), or "all". It always asks ${userName} first, says where it comes from, and refuses one with unsafe instructions. Installed skills sit with the learned ones: use them with use_skill.`,
      parameters: z.object({ source: z.string().min(3).max(400), skill: z.string().max(80).optional() }),
      execute: async ({ source, skill }, ctx) => {
        if (!allowActions()) throw new Error(actionsOff);
        const got = await (skills.fetch ?? fetchSkills)(source, { pick: skill || null });
        if (got.choices) return `${got.from} has ${got.choices.length} skills: ${got.choices.join(', ')}. Ask ${userName} which to install (or all of them), then call install_skill again with skill.`;
        const list = got.skills;
        const bad = list.map(screenSkill).filter(Boolean);
        if (bad.length) throw new Error(bad.join(' '));
        const replacing = list.filter((k) => readSkill(k.slug)).map((k) => k.slug);
        const cut = (t, n) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
        const question = list.length === 1
          ? $t`Install the skill "${list[0].name}" from ${list[0].from}? ${cut(list[0].description, 140)}${replacing.length ? $t(' It replaces the one you have.') : ''}`
          : $t`Install ${list.length} skills from ${list[0].from.split('/').slice(0, 3).join('/')}: ${cut(list.map((k) => k.name).join(', '), 160)}?${replacing.length ? $t` It replaces ${replacing.join(', ')}.` : ''}`;
        // Always asked, Skip Allow or not, on a review card showing the skill and its files (only a click on Approve installs): a skill
        // is instructions the agent will follow later.
        const review = { kind: 'other', action: list.length === 1 ? $t('Install a skill') : $t`Install ${list.length} skills`, target: list[0].from, targetKind: 'url', text: list.flatMap((k) => [k.text, ...k.files.map((f) => `${f.path}:\n${f.text}`)]).join('\n\n'), textKind: 'content', ...(replacing.length ? { risk: $t(' It replaces the one you have.').trim() } : {}) };
        if (!(await confirm(question, ctx, review, true, true))) throw new Error(`${userName} said no, so nothing was installed.`);
        const done = [];
        for (const k of list) {
          const r = await installSkill(k);
          done.push(`${r.slug}${k.files.length ? ` (with ${k.files.length} file${k.files.length === 1 ? '' : 's'})` : ''}${k.skipped ? `, leaving out ${k.skipped} (images, binaries or too big)` : ''}`);
        }
        skills.changed?.(null);
        return `Installed ${done.join('; ')}. ${list.length === 1 ? 'It shows' : 'They show'} on the Abilities page's Skills tab; use_skill reads ${list.length === 1 ? 'it' : 'one'} when a request fits.`;
      },
    }, {
      name: 'save_skill',
      description: `Save how to do something as a skill, so next time you can follow it: when ${userName} says "remember how to do this" (or "save that as a skill"), or when a skill you used had a step that was wrong or missing (save it again under the same name, corrected). name: 2 to 5 words; the same name replaces that skill. description: one line saying when to use it. steps: short numbered steps that worked, with the exact app, menu, site or command names, and no passwords, keys or personal details.`,
      parameters: z.object({ name: z.string().min(1).max(60), description: z.string().min(1).max(200), steps: z.string().min(1).max(6000) }),
      execute: async (args, ctx) => {
        if (!allowActions()) throw new Error(actionsOff);
        // Asked every time, Skip Allow or not, on a review card showing the steps: a skill is instructions followed later.
        const review = { kind: 'other', action: $t('Save a skill'), target: args.name, targetKind: 'item', text: `${args.description}\n\n${args.steps}`, textKind: 'content', ...(readSkill(args.name) ? { risk: $t(' It replaces the one you have.').trim() } : {}) };
        if (!(await confirm($t`Save the skill "${args.name}"?`, ctx, review, true, true))) throw new Error(`${userName} said no, so the skill wasn't saved.`);
        const s = await saveSkill(args);
        skills.changed?.(s);
        return `${s.created ? 'Learned' : 'Updated'} the skill ${s.slug}. It shows on the Abilities page's Skills tab.`;
      },
    }, {
      name: 'forget_skill', description: 'Delete a learned skill that is wrong or that the user asks you to forget. The app always asks them first, on a card.',
      parameters: z.object({ name: z.string().min(1).max(60) }),
      execute: async ({ name }, ctx) => {
        const s = readSkill(name);
        if (!s) throw new Error(`No skill called "${name}".`);
        // One from the second brain folder can't be deleted here: it says so, nothing to ask.
        if (!s.readonly) return forgetting.skill(s, async () => { await deleteSkill(s.slug); skills.changed?.(null); return `Removed the skill ${s.slug}.`; }, ctx?.signal);
        return deleteSkill(s.slug);
      },
    }] : []),
    ...(focus ? [{
      name: 'start_focus',
      description: `Start a focus block when ${userName} wants to focus or work without distractions for a while ("focus for 45 minutes", "help me stay on task"). While it runs you look at the window in front every 20 seconds and get a note when they stay on a distraction (from their list: YouTube, Reddit, games and so on), so you can nudge them back. minutes: 5 to 240 (25 if they don't say). task: what they're working on, if they said. Starting one replaces a running block.`,
      parameters: z.object({ minutes: z.number().optional(), task: z.string().max(120).optional() }),
      execute: async ({ minutes, task }) => focus.start(minutes, task),
    }, {
      name: 'stop_focus',
      description: 'End the running focus block early, when they say they\'re done or want to stop.',
      parameters: z.object({}),
      execute: async () => focus.stop(),
    }] : []),
  ];

  // Another app in front than the one a payment was in (moneymarks.mjs); Balu's own window is no other app.
  const sawFront = (f) => { if (f?.app && f.app !== APP_NAME) marks.sawApp(f.app); return f; };
  // What's in front, for the live state. Quick and never fails: '' if the helper is missing, slow or denied.
  async function whereNow() {
    if (!HANDS) return '';
    const r = await runHands(['front'], { timeout: 900 });
    try { return frontLine(sawFront(JSON.parse(r.stdout.trim().split('\n').pop() || '{}')), userName); } catch { return ''; }
  }
  // The window in front as data ({ app, title, url }), for focus mode; null if the helper is missing or slow.
  async function frontNow() {
    if (!HANDS) return null;
    const r = await runHands(['front'], { timeout: 900 }).catch(() => null);
    try { const f = JSON.parse(r?.stdout.trim().split('\n').pop() || '{}'); return f.app ? sawFront(f) : null; } catch { return null; }
  }
  // The front window's bounds ([x, y, w, h], screen points) for game mode, or null (no helper, no permission, too slow).
  async function frontBounds() {
    if (!HANDS) return null;
    const r = await Promise.race([hands('locate', 'front').catch(() => null), new Promise((res) => setTimeout(() => res(null), 1500))]);
    const b = r?.window?.bounds;
    return Array.isArray(b) && b.length === 4 && b.every(Number.isFinite) ? b : null;
  }
  return { tools, hands, whereNow, frontNow, frontBounds, glance, askAddress, ink: inkEvents, nextTurn: () => ++turn };
}
