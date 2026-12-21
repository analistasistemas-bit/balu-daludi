// This app beside the original Jarvis on one computer: a different name, identifier, data folder, sign-in folder and
// key store, all from tauri.conf.json, and a real run of the sidecar in a home folder that already has the original's
// files, which must come out untouched. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { getAppPaths } from '@kenkaiiii/gg-core';
import { APP_FOLDER, APP_ID, APP_NAME, LOGIN_FOLDER, folderOf } from '../identity.mjs';
import { setLoginDir } from '../logindir.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), side = path.join(here, '..'), shell = path.join(side, '..', 'src-tauri');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-identity-'));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));

// One place: what tauri.conf.json says.
const conf = JSON.parse(fs.readFileSync(path.join(shell, 'tauri.conf.json'), 'utf8'));
assert.equal(APP_NAME, conf.productName); assert.equal(APP_ID, conf.identifier);
assert.equal(folderOf('Jarvis - Daludi'), 'Jarvis-Daludi'); assert.equal(folderOf('Zé & Cia: v2'), 'ZCiav2');
assert.equal(LOGIN_FOLDER, `.${APP_FOLDER.toLowerCase()}`);
// Our own version line (1.0.0 and on, not the original's 0.2.x): tauri.conf.json is what the app shows (the sidecar
// gets it as JARVIS_VERSION); Cargo.toml and its Cargo.lock entry say the same, so `cargo --locked` builds.
{
  const v = conf.version;
  assert.match(v, /^\d+\.\d+\.\d+$/); assert.ok(Number(v.split('.')[0]) >= 1, `our own version line: ${v}`);
  assert.equal(fs.readFileSync(path.join(shell, 'Cargo.toml'), 'utf8').match(/^\[package\][^[]*?^version = "([^"]+)"/m)?.[1], v, 'Cargo.toml');
  assert.equal(fs.readFileSync(path.join(shell, 'Cargo.lock'), 'utf8').replace(/\r\n/g, '\n').match(/^name = "jarvis"\nversion = "([^"]+)"/m)?.[1], v, 'Cargo.lock');
  const news = JSON.parse(fs.readFileSync(path.join(side, '..', '..', 'panel', 'whatsnew.json'), 'utf8'));
  assert.equal(news.updates[0].version, v, "What's new starts at this version");
}
// And never the original's (or GG Coder's), whatever name is picked later. File systems on the Mac ignore case.
assert.ok(!['', 'jarvis', 'roamies'].includes(APP_FOLDER.toLowerCase()), `the name ${APP_NAME} gives a folder of its own`);
assert.notEqual(LOGIN_FOLDER, '.gg');
assert.notEqual(APP_ID.toLowerCase(), 'com.erictech.jarvis');
assert.match(APP_ID, /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/, 'a bundle identifier: letters, digits, - and dots');
// Nothing else spells the original's identifier out, so changing the one place changes everything.
for (const f of ['hands/main.swift', 'shared/shot.swift', 'build.rs']) assert.ok(!fs.readFileSync(path.join(shell, f), 'utf8').includes('com.erictech.jarvis'), f);
// What macOS shows the user names the app as its lists do. Info.plist can't take the name from anywhere, so it's checked.
{
  const says = [...fs.readFileSync(path.join(shell, 'Info.plist'), 'utf8').matchAll(/UsageDescription<\/key>\s*<string>([^<]*)</g)].map((m) => m[1]);
  assert.equal(says.length, 6);
  for (const s of says) assert.ok(s.startsWith(`${APP_NAME} `), `Info.plist names the app: ${s}`);
  for (const f of ['src/main.rs', 'src/sidecar.rs', '../sidecar/sidekick.mjs', '../../panel/panel.js']) {
    assert.doesNotMatch(fs.readFileSync(path.join(shell, f), 'utf8'), /\.title\("Jarvis|Quit Jarvis|[Ss]witch (on )?Jarvis|Turn on Jarvis|"Jarvis (is missing|stopped|failed)/, f);
  }
}
assert.ok(!fs.readFileSync(path.join(side, 'secrets.mjs'), 'utf8').includes('com.erictech.jarvis'), 'secrets.mjs');

// The library's sign-ins: auth.json, the connections' tokens, and Claude Code with its config, all in our folder.
const P = getAppPaths();
for (const k of ['authFile', 'mcpAuthFile', 'claudeCodeDir', 'claudeCodeConfigDir']) {
  assert.ok(P[k].startsWith(path.join(os.homedir(), LOGIN_FOLDER) + path.sep), `${k} is in ~/${LOGIN_FOLDER} (run: node logindir.mjs)`);
}
// Changing the name later points an already changed library at the new folder; a library without the line fails.
{
  const dir = path.join(TMP, 'lib'); fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'chunk-A.js'), 'function getAppPaths() {\n  const agentDir = path.join(os.homedir(), ".gg");\n}\nconst other = path.join(cwd, ".gg", "x");');
  assert.equal(setLoginDir(dir, '.one'), 1); assert.equal(setLoginDir(dir, '.two'), 1); assert.equal(setLoginDir(dir, '.two'), 1);
  const text = fs.readFileSync(path.join(dir, 'chunk-A.js'), 'utf8');
  assert.match(text, /agentDir = path\.join\(os\.homedir\(\), "\.two"\);/); assert.match(text, /path\.join\(cwd, "\.gg", "x"\)/, 'only that line');
  fs.writeFileSync(path.join(dir, 'chunk-A.js'), 'const agentDir = elsewhere();');
  assert.throws(() => setLoginDir(dir, '.two'), /logindir: .*library changed/);
}

// The real sidecar, started in a home folder where the original has been used: it saves its own settings,
// and the original's files keep their bytes, their times and their number.
{
  const home = path.join(TMP, 'home');
  const theirs = {
    'Jarvis/Data/settings.json': '{"onboarded":true,"userName":"Original"}', 'Jarvis/Data/memory.json': '{"version":1,"commitments":[],"facts":[{"id":"f1","text":"from the original"}]}',
    'Roamies/Data/settings.json': '{"old":true}', '.gg/auth.json': '{"gemini":{"accessToken":"original-key","refreshToken":"","expiresAt":9999999999999}}',
    '.gg/sidekick.json': '{"onboarded":true}', '.gg/sidekick/memory.json': '{"version":1}', '.gg/claude-code/config/settings.json': '{}',
  };
  for (const [f, text] of Object.entries(theirs)) { fs.mkdirSync(path.dirname(path.join(home, f)), { recursive: true }); fs.writeFileSync(path.join(home, f), text); }
  const list = () => ['Jarvis', 'Roamies', '.gg'].flatMap((d) => fs.readdirSync(path.join(home, d), { recursive: true }).map((f) => {
    const file = path.join(home, d, f), st = fs.statSync(file); return `${d}/${f} ${st.mtimeMs} ${st.isFile() ? fs.readFileSync(file, 'utf8') : ''}`;
  })).sort();
  const before = list();
  // This app's own folders from before its rename (migrate.mjs): copied before the run uses them, and kept.
  const { OLD } = await import('../migrate.mjs');
  const ours = { [`${OLD.folder}/Data/old-marker.txt`]: 'data from before', [`${OLD.login}/old-marker.txt`]: 'sign-in from before' };
  for (const [f, text] of Object.entries(ours)) { fs.mkdirSync(path.dirname(path.join(home, f)), { recursive: true }); fs.writeFileSync(path.join(home, f), text); }
  const env = { ...process.env, HOME: home, USERPROFILE: home, JARVIS_HANDS: '' };
  for (const k of Object.keys(env)) if (/^(JARVIS_DATA_DIR|LOCALAPPDATA)$|_API_KEY$|^(ANTHROPIC|GEMINI|GOOGLE|OPENAI)_/.test(k)) delete env[k];
  // IDENTITY_SIDECAR: the bundle instead of the source (node test/identity.test.mjs after npm run build).
  const script = process.env.IDENTITY_SIDECAR ? path.resolve(process.env.IDENTITY_SIDECAR) : path.join(side, 'sidekick.mjs');
  const child = spawn(process.execPath, [script], { env, cwd: path.dirname(script), stdio: ['pipe', 'pipe', 'pipe'] });
  let out = '', err = '';
  child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { err += d; });
  const until = async (what, ok) => {
    for (let i = 0; i < 300; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, 100)); }
    child.kill(); assert.fail(`${what}\n${err.slice(-1500)}`);
  };
  const mine = (...p) => path.join(home, ...p);
  await until('it starts', () => out.includes('\n'));
  child.stdin.write(`${JSON.stringify({ type: 'ob_hello', from: 'onboarding' })}\n${JSON.stringify({ type: 'ob_step', step: 3 })}\n`);
  await until('its sign-in folder is its own', () => fs.existsSync(mine(LOGIN_FOLDER)));
  const settings = mine(APP_FOLDER, 'Data', 'settings.json');
  await until('its settings are saved in its own folder', () => fs.existsSync(settings));
  await new Promise((r) => setTimeout(r, 1500));
  child.stdin.end();
  await Promise.race([new Promise((r) => child.once('exit', r)), new Promise((r) => setTimeout(r, 5000).unref())]);
  child.kill('SIGKILL');
  assert.deepEqual(list(), before, 'the original Jarvis and GG Coder files are untouched');
  assert.ok(!out.includes('original-key') && !out.includes('from the original') && !/"userName":"Original"/.test(out), 'and nothing of theirs was read in');
  assert.ok(!/Original/.test(fs.readFileSync(settings, 'utf8')));
  const made = fs.readdirSync(home).filter((n) => !['Jarvis', 'Roamies', '.gg'].includes(n)).sort();
  for (const n of [APP_FOLDER, LOGIN_FOLDER]) assert.ok(made.includes(n), `${n} in ${made}`);
  for (const [f, text] of Object.entries(ours)) assert.equal(fs.readFileSync(path.join(home, f), 'utf8'), text, `${f} kept`);
  assert.equal(fs.readFileSync(path.join(home, APP_FOLDER, 'Data', 'old-marker.txt'), 'utf8'), 'data from before', 'the old data folder copied in');
  assert.equal(fs.readFileSync(path.join(home, LOGIN_FOLDER, 'old-marker.txt'), 'utf8'), 'sign-in from before', 'the old sign-in folder copied in');
  console.log(`identity: a real run made ${made.join(', ')} and left the original's alone`);
}
console.log('identity tests: passed');
