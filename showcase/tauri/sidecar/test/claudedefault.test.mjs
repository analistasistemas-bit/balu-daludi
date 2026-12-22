// Claude's plan takes the text model over from a Gemini model the app picked by itself (modelAuto), once Claude signs
// in; a Gemini pick of theirs stays, the live voice stays Gemini, and no Anthropic API key is ever involved.
// sidekick.mjs runs at import, so claudeTakesOver/claudeTakeover are evaluated from its source text with stubs, and the
// real sidecar is spawned (temp HOME, fake Gemini key, no network) for the auto/manual marker. Run: npm test
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { APP_FOLDER, LOGIN_FOLDER } from '../identity.mjs';

const SIDEKICK = fileURLToPath(new URL('../sidekick.mjs', import.meta.url));
const side = fs.readFileSync(SIDEKICK, 'utf8').replace(/\r\n/g, '\n');
const { getModel, getModelsForProvider } = await import('@kenkaiiii/gg-core');
const fn = (name) => side.match(new RegExp(`\\nfunction ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}\\n`))?.[0] ?? assert.fail(`${name} not in sidekick.mjs`);
const between = (a, b) => side.slice(side.indexOf(a), side.indexOf(b, side.indexOf(a)));

// ---- the decision, pure
const claudeTakesOver = new Function(`${fn('claudeTakesOver')}; return claudeTakesOver;`)();
assert.deepEqual(claudeTakesOver({ provider: 'gemini', model: 'gemini-3.8-flash', modelAuto: true }), { swap: true, why: 'auto' }, '(a) auto Gemini gives way');
assert.deepEqual(claudeTakesOver({ provider: 'gemini', model: 'gemini-3.8-flash', modelAuto: false }), { swap: false, why: 'manual' }, '(b) their Gemini pick stays');
assert.deepEqual(claudeTakesOver({ provider: 'gemini', model: 'gemini-3.8-flash' }), { swap: true, why: 'legacy' }, '(c) old settings without the marker count as auto');
for (const c of [{ provider: 'openai', model: 'gpt-6-luna', modelAuto: true }, { provider: 'anthropic', model: 'claude-opus-5-5', modelAuto: false }, { provider: null }, null])
  assert.equal(claudeTakesOver(c).swap, false, 'another provider is never touched');

// ---- claudeTakeover with stubs: what it saves, logs and says
const CLAUDE = side.match(/const FAST = \{ anthropic: '([^']+)'/)[1];
assert.equal(CLAUDE, 'claude-haiku-5-5');
assert.ok(getModel(CLAUDE)?.name, 'claude-haiku-5-5 is in the catalog');
assert.match(side, /const CLAUDE_TEXT = FAST\.anthropic;/);
const takeover = new Function('env', `let { config, routed, defaultPick, agent } = env; const { logLine, oauthOn, canRun, routeBack, saveConfig, modelName, CLAUDE_TEXT } = env;
  const $t = (s, ...v) => s.reduce((o, x, i) => o + x + (i < v.length ? v[i] : ''), '');
  ${fn('claudeTakesOver')}${fn('claudeTakeover')}; return claudeTakeover;`);
function run(cfg, { claude = true } = {}) {
  const logs = [], env = { config: { ...cfg }, routed: null, defaultPick: null, agent: {}, saves: 0 };
  Object.assign(env, { logLine: (k, r) => logs.push([k, r]), oauthOn: new Map([['anthropic', claude]]), canRun: (p, id) => claude && p === 'anthropic' && id === CLAUDE,
    routeBack: () => {}, saveConfig: () => { env.saves++; }, modelName: (id) => getModel(id)?.name ?? id, CLAUDE_TEXT: CLAUDE });
  const said = takeover(env)();
  return { said, logs, config: env.config, saves: env.saves };
}
{
  const r = run({ provider: 'gemini', model: 'gemini-3.8-flash', modelAuto: true, voiceMode: 'live' });
  assert.deepEqual([r.config.provider, r.config.model, r.config.modelAuto, r.config.voiceMode], ['anthropic', CLAUDE, true, 'live'], '(a) switched to Claude, still auto, voice untouched');
  assert.equal(r.saves, 1);
  assert.match(r.said, /Your text and memory now run on .+, from your Claude plan\. Gemini stays for the live voice\./);
  assert.ok(r.logs.some(([k, x]) => k === 'claude_takeover' && x.to === CLAUDE && x.why === 'auto'));
}
{
  const r = run({ provider: 'gemini', model: 'gemini-3.8-flash', modelAuto: false });
  assert.deepEqual([r.config.provider, r.config.model, r.said, r.saves], ['gemini', 'gemini-3.8-flash', '', 0], '(b) manual Gemini stays');
  assert.ok(r.logs.some(([k, x]) => k === 'claude_takeover' && x.why === 'manual'), '(b) and is logged');
}
{
  const r = run({ provider: 'gemini', model: 'gemini-3.8-flash' });
  assert.deepEqual([r.config.provider, r.config.model, r.config.modelAuto], ['anthropic', CLAUDE, true], '(c) legacy settings switch');
  assert.ok(r.logs.some(([k, x]) => k === 'claude_takeover' && x.why === 'legacy' && x.noMarker === true), '(c) and the legacy reading is logged');
}
{
  const r = run({ provider: 'gemini', model: 'gemini-3.8-flash', modelAuto: true }, { claude: false });
  assert.deepEqual([r.config.provider, r.said, r.saves], ['gemini', '', 0], 'Claude not signed in: no silent switch');
  assert.ok(r.logs.some(([, x]) => x.why === 'claude_not_ready'));
  const o = run({ provider: 'openai', model: 'gpt-6-luna', modelAuto: true });
  assert.deepEqual([o.config.provider, o.said, o.logs.length], ['openai', '', 0], 'another provider: untouched, nothing logged');
}

// ---- at launch: the same rules, once, only with Claude's sign-in, never during a sign-in; the sentence only on a switch
const launch = new Function('env', `let { config, routed, defaultPick, agent, launchNote, uiUp } = env; const { logLine, oauthOn, canRun, routeBack, saveConfig, modelName, CLAUDE_TEXT, loggingIn, onboarding, menu, panelNote, say } = env;
  const $t = (s, ...v) => s.reduce((o, x, i) => o + x + (i < v.length ? v[i] : ''), '');
  ${fn('claudeTakesOver')}${fn('claudeTakeover')}${fn('launchTakeover')}; launchTakeover(); return { config, launchNote };`);
function boot(cfg, { claude = true, loggingIn = null, uiUp = false } = {}) {
  const logs = [], said = [], notes = [];
  const env = { config: { ...cfg }, routed: null, defaultPick: null, agent: {}, launchNote: '', uiUp, loggingIn, onboarding: false,
    logLine: (k, r) => logs.push([k, r]), oauthOn: new Map([['anthropic', claude]]), canRun: (p, id) => claude && p === 'anthropic' && id === CLAUDE,
    routeBack: () => {}, saveConfig: () => {}, modelName: (id) => id, CLAUDE_TEXT: CLAUDE, menu: () => {}, panelNote: (t) => notes.push(t), say: (t) => said.push(t) };
  return { ...launch(env), logs, said, notes };
}
{
  const g = { provider: 'gemini', model: 'gemini-3.8-flash', modelAuto: true };
  const a = boot(g);
  assert.deepEqual([a.config.provider, a.config.model], ['anthropic', CLAUDE], 'launch: Claude signed in + auto Gemini switches');
  assert.ok(a.launchNote && !a.said.length && a.notes.length === 1, 'launch: the sentence waits for the UI');
  assert.equal(boot(g, { uiUp: true }).said.length, 1, 'launch: said at once when the UI is up');
  assert.equal(boot({ provider: 'gemini', model: 'gemini-3.8-flash' }).config.provider, 'anthropic', 'launch: old settings switch too');
  const m = boot({ ...g, modelAuto: false });
  assert.deepEqual([m.config.provider, m.launchNote, m.said.length, m.notes.length], ['gemini', '', 0, 0], 'launch: manual Gemini stays, nothing said');
  const n = boot(g, { claude: false });
  assert.deepEqual([n.config.provider, n.launchNote, n.logs.length, n.notes.length], ['gemini', '', 0, 0], 'launch: no Claude, nothing changes or is logged');
  assert.equal(boot(g, { loggingIn: 'anthropic' }).config.provider, 'gemini', 'launch: a sign-in in progress is left to oauthLogin');
  const after = boot(a.config); // the next launch: already Claude, nothing said again
  assert.deepEqual([after.launchNote, after.said.length, after.logs.length], ['', 0, 0], 'launch: no repeat on the next launch');
}
assert.match(side, /\nawait refreshAuth\(\);[\s\S]{0,400}\nensureModel\(\);\nsetImmediate\(launchTakeover\);/, 'once per launch, after the sign-in check, not awaited');
assert.match(side, /m\.type === 'ui_ready'\) \{\n    uiUp = true; if \(launchNote\) \{ say\(launchNote, 'happy'\); launchNote = ''; \}/, 'the held sentence is said when the UI is up');
assert.equal(side.match(/launchTakeover/g).length, 2, 'defined once, run once (setImmediate)');

const login = between('async function oauthLogin(', '\n}\n');
assert.match(login, /const took = provider === 'anthropic' \? claudeTakeover\(\) : '';/, 'oauthLogin hands over only after a Claude sign-in');
assert.ok(login.indexOf('claudeTakeover()') > login.indexOf('await refreshAuth();'), 'after the sign-in is checked');
assert.match(login, /panelNote\(took\)/); assert.match(login, /say\(took, 'happy'\)/); assert.match(login, /\(took \? ` \$\{took\}` : ''\)/);
assert.match(fn('ensureModel'), /config\.modelAuto = true;/, 'the app\'s own pick is marked auto');
assert.match(side, /else if \(id\.startsWith\('model:'\)\) \{[\s\S]{0,300}config\.modelAuto = false;/, 'a menu or Model page pick is marked manual');
// Memory and fold follow the text model (Claude Code's route when it's Claude); a Live call's end goes through it too.
assert.match(between('async function sideRoute(', '\n}\n'), /provider: config\.provider, model: config\.model, cc: await claudeCodeRoute\(\)/);
assert.match(side, /async function memoryPassNow[\s\S]{0,400}await sideRoute\(\)/);
assert.match(side, /onEnd: \(messages, why\) => memoryPass\(\{ id: 'live', messages \}, `live_\$\{why\}`\)/);
// (e) no Anthropic API key: Claude's sign-in stores nothing, the takeover needs Claude Code's sign-in, its route checks it.
assert.match(login, /if \(provider !== 'anthropic'\) await auth\.setCredentials/);
assert.doesNotMatch(fn('claudeTakeover'), /setCredentials|apiKey|getCredentials|ANTHROPIC_API_KEY/);
assert.match(fn('claudeTakeover'), /!oauthOn\.get\('anthropic'\) \|\| !canRun\('anthropic', CLAUDE_TEXT\)/);
assert.match(side, /if \(provider !== 'anthropic' \|\| !\(await auth\.hasClaudeCodeLogin\(\)\.catch\(\(\) => false\)\)\) return null;/);
// The live voice keeps its own Gemini model and key.
assert.match(side, /createLiveBrain\(\{ emit, key, model: config\.liveModel \|\| DEFAULT_LIVE_MODEL/);

// ---- the real sidecar: a Gemini key alone → auto pick (modelAuto true); a pick from the menu → modelAuto false (d)
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-claudedefault-')), data = path.join(home, 'data');
const settingsFile = path.join(data, APP_FOLDER, 'Data', 'settings.json');
const settings = () => JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
async function saved(pred, what) {
  for (let i = 0; i < 200; i++) { try { if (pred(settings())) return settings(); } catch {} await new Promise((r) => setTimeout(r, 50)); }
  assert.fail(`${what}: ${fs.existsSync(settingsFile) ? fs.readFileSync(settingsFile, 'utf8') : 'no settings'}`);
}
const env = { ...process.env, HOME: home, USERPROFILE: home, JARVIS_DATA_DIR: data };
for (const k of Object.keys(env)) if (/_API_KEY$|^JARVIS_HANDS$|^JARVIS_AGENT$/.test(k)) delete env[k];
const child = spawn(process.execPath, [SIDEKICK], { env, stdio: ['pipe', 'pipe', 'pipe'] });
let err = ''; child.stderr.on('data', (d) => { err += d; });
// Its answer to the key: opening takes most of the time on a busy machine, so saved()'s limit only starts after it.
const keyed = new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error('no answer to the Gemini key in 30 s')), 30000); // as in scriptedmodel.mjs ready()
  const end = (why) => { clearTimeout(t); if (why) rej(new Error(why)); else res(); };
  child.once('error', (e) => end(`the app didn't start: ${e.message}`));
  child.once('exit', (code, sig) => end(`the app closed (${sig ?? code}) before answering the Gemini key`));
  createInterface({ input: child.stdout }).on('line', (line) => {
    let m; try { m = JSON.parse(line).msg; } catch { return; }
    if (m?.kind !== 'login' || m.provider !== 'gemini') return;
    if (m.phase === 'done') end(); else if (m.phase === 'error') end(`the Gemini key was refused: ${m.error}`);
  });
});
const send = (m) => child.stdin.write(`${JSON.stringify(m)}\n`);
try {
  send({ type: 'ob_hello', from: 'onboarding' });
  send({ type: 'ob_apikey', provider: 'gemini', key: 'AIzaFAKE-claudedefault-0123456789abcdef' });
  await keyed;
  const auto = await saved((c) => c.provider === 'gemini', 'a Gemini key makes the app pick Gemini');
  assert.equal(auto.modelAuto, true, 'ensureModel marks its pick auto');
  const other = getModelsForProvider('gemini').find((m) => m.id !== auto.model && m.supportsImages && String(m.authStorageKeys) === String(getModel(auto.model)?.authStorageKeys))?.id; // same key
  assert.ok(other, 'another Gemini model to pick');
  send({ type: 'menu', id: `model:gemini:${other}` });
  const manual = await saved((c) => c.model === other, '(d) the menu pick is saved');
  assert.equal(manual.modelAuto, false, '(d) a pick from the menu is marked manual');
  // (e) the Anthropic side holds no API key: nothing under anthropic in the sign-in store.
  const authFile = path.join(home, LOGIN_FOLDER, 'auth.json');
  const store = fs.existsSync(authFile) ? JSON.parse(fs.readFileSync(authFile, 'utf8')) : {};
  assert.ok(!Object.keys(store).some((k) => /anthropic/i.test(k)), '(e) no Anthropic key saved');
} catch (e) { console.error(err.slice(-2000)); throw e; } finally {
  child.stdin.end(); child.kill(); await new Promise((r) => (child.exitCode != null ? r() : child.once('exit', r)));
  fs.rmSync(home, { recursive: true, force: true });
}
console.log('claudedefault: Claude takes over an auto-picked Gemini text model, manual picks stay ok');
