// What the app itself does for the setup guide (1.3.0): the permissions still missing are in the panel's state, for who put
// them off (nothing is asked of macOS to know it); Claude Code's download is named from start to end and says so when it
// stops; and the step to come back to is kept by its name, or by the number an older guide gave it.
// The real sidecar taking itself for a Mac, with the shell's answers and Claude's sign-in made up. No network.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { APP_FOLDER } from '../identity.mjs';
import { killAll, settle, sidecar } from './scriptedmodel.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-guide-app-'));
process.on('exit', () => { killAll(); fs.rmSync(tmp, { recursive: true, force: true }); });
const hook = path.join(tmp, 'mac.mjs');
// Claude's sign-in: the lines of BALU_FAKE_CLAUDE, one each 150 ms, then the browser never comes back.
fs.writeFileSync(hook, `import { registerHooks } from 'node:module';
Object.defineProperty(process, 'platform', { value: 'darwin' });
delete process.env.NODE_OPTIONS;
globalThis.fakeClaude = async (cb) => { for (const m of JSON.parse(process.env.BALU_FAKE_CLAUDE)) { cb.onStatus(m); await new Promise((r) => setTimeout(r, 150)); } throw new Error('fetch failed'); };
registerHooks({ load(url, context, next) {
  const out = next(url, context);
  if (!url.endsWith('/sidecar/sidekick.mjs')) return out;
  const was = 'signInWithClaudeCode(auth, cb, { signal })', source = String(out.source);
  if (!source.includes(was)) throw new Error('the sign-in to stand in for is gone');
  return { ...out, source: source.replace(was, 'globalThis.fakeClaude(cb)') };
} });
`);
const failed = [];
async function check(name, { settings = {}, lang = 'en', status = [], perms = null }, f) {
  const s = await sidecar({ prefix: 'balu-guide-app-home-', settings: { setupVersion: 2, voice: true, appLang: lang, ...settings }, env: { JARVIS_LANG: lang, BALU_FAKE_CLAUDE: JSON.stringify(status), NODE_OPTIONS: `--import=${pathToFileURL(hook).href}` } });
  let told = 0;
  const shell = setInterval(() => { for (; told < s.out.length; told++) if (s.out[told].type === 'diagnostics' && perms) s.send({ type: 'diagnostics', permissions: { ...perms } }); }, 10);
  try {
    await s.next((m) => m.type === 'keybinds', 'the start', 0);
    await f({
      s,
      config: () => JSON.parse(fs.readFileSync(path.join(s.home, 'data', APP_FOLDER, 'Data', 'settings.json'), 'utf8')),
      /** The panel opened (again): its first state that fits. */
      panel: async (fits, what) => { const from = s.out.length; s.send({ type: 'panel_open', from: 'panel' }); return (await s.next((m) => m.type === 'panel' && m.msg?.kind === 'state' && fits(m.msg.state), what, from)).msg.state; },
    });
    console.log(`ok   ${name}`);
  } catch (e) { failed.push(name); console.error(`FAIL ${name}\n     ${String(e.stack).split('\n').slice(0, 10).join('\n     ')}`); }
  clearInterval(shell); s.child.kill(); await new Promise((r) => (s.child.exitCode != null || s.child.signalCode ? r() : s.child.once('exit', r)));
  fs.rmSync(s.home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
const list = (want) => (st) => JSON.stringify(st.permsMissing) === JSON.stringify(want);
const YES = { mic: 'granted', speech: 'granted', speechNeeded: false, screen: 'granted', accessibility: 'granted' };

// ---------- what is missing ----------
const some = { ...YES, mic: 'denied', screen: 'unknown' };
await check('put off in the guide: each one is in the panel state, and gone once allowed', { settings: { filesAsked: true }, perms: some }, async ({ s, panel }) => {
  await panel(list(['mic', 'screen']), 'the two that are missing');
  some.mic = 'granted';
  await panel(list(['screen']), 'the microphone allowed');
  some.screen = 'granted';
  await panel(list([]), 'nothing missing');
  assert.ok(!s.out.some((m) => /perm_request|ob_files/.test(m.type)), 'macOS is never asked');
});
await check('speech only on a Mac that needs it, and the folders nobody has allowed yet', { perms: { ...YES, speech: 'unknown', speechNeeded: true } }, async ({ panel, config }) => {
  await panel(list(['speech', 'files']), 'both');
  assert.ok(!config().filesAsked, 'looking does not count as asking for the folders');
});
await check('no word from the computer: none is said to be missing', { perms: {} }, async ({ panel }) => {
  await panel(list([]), 'nothing named'); await settle(400); await panel(list([]), 'nor later');
});

// ---------- the download, by its name ----------
const STATUS = ['Checking Claude Code…', 'Downloading Claude Code…', 'Downloading Claude Code… 40%', 'Downloading Claude Code… 41% (57 of 140 MB)'];
const WORDS = {
  en: ['Downloading Claude Code…', 'Downloading Claude Code, the program that links me to your Claude account: 40%', 'Downloading Claude Code, the program that links me to your Claude account: 41% (57 of 140 MB)', 'I could not download it. Check the internet.'],
  'pt-BR': ['Baixando o Claude Code…', 'Baixando o Claude Code, o programa que me liga à sua conta do Claude: 40%', 'Baixando o Claude Code, o programa que me liga à sua conta do Claude: 41% (57 de 140 MB)', 'Não consegui baixar. Confira a internet.'],
};
for (const [lang, w] of Object.entries(WORDS)) {
  await check(`${lang}: the panel names Claude Code all through its download, and says when it stopped`, { lang, status: STATUS, perms: YES }, async ({ s, panel }) => {
    await panel(() => true, 'the panel');
    const from = s.out.length;
    s.send({ type: 'menu', id: 'login:anthropic', from: 'panel' });
    await s.next((m) => m.type === 'ui' && m.msg?.kind === 'say' && m.msg.text === w[3], 'what stopped', from);
    const seen = [...new Set(s.out.slice(from).filter((m) => m.type === 'panel' && m.msg?.kind === 'state').map((m) => m.msg.state.work.text).filter((x) => x.includes('Claude Code')))];
    assert.deepEqual(seen, w.slice(0, 3));
  });
  await check(`${lang}: the guide is told the same, the download as it came`, { lang, status: STATUS, perms: YES }, async ({ s }) => {
    s.send({ type: 'ob_hello', from: 'onboarding' });
    const from = s.out.length;
    s.send({ type: 'ob_login', provider: 'anthropic', id: 'g1', from: 'onboarding' });
    const logins = () => s.out.slice(from).filter((m) => m.type === 'onboard' && m.msg?.kind === 'login').map((m) => m.msg);
    await s.next((m) => m.type === 'onboard' && m.msg?.phase === 'error', 'the error', from);
    assert.deepEqual(logins().filter((m) => m.phase === 'status').map((m) => m.text), STATUS);
    assert.equal(logins().at(-1).error, w[3]);
  });
  await check(`${lang}: stopped after the download, it is the sign-in that failed`, { lang, status: [...STATUS, 'Opening Claude sign-in…'], perms: YES }, async ({ s }) => {
    s.send({ type: 'ob_hello', from: 'onboarding' });
    const from = s.out.length;
    s.send({ type: 'ob_login', provider: 'anthropic', id: 'g1', from: 'onboarding' });
    assert.notEqual((await s.next((m) => m.type === 'onboard' && m.msg?.phase === 'error', 'the error', from)).msg.error, w[3]);
  });
}

// ---------- the step to come back to ----------
await check('a step is kept by name, or by an older guide\'s number; anything else is the start', { settings: { onboarded: false }, perms: YES }, async ({ s, config }) => {
  const names = ['welcome', 'perms', 'ai', 'voice', 'chat', 'find', 'personalize', 'looks', 'keys', 'secondbrain', 'demo'];
  for (const [step, want] of [...names.map((n) => [n, n]), [6, 6], [99, 9], [-4, 0], ['keys', 'keys'], ['drop table', 0], ['keys', 'keys'], [{ a: 1 }, 0]]) {
    s.send({ type: 'ob_step', step, from: 'onboarding' });
    for (let i = 0; i < 200 && config().onboardStep !== want; i++) await settle(25);
    assert.equal(config().onboardStep, want, JSON.stringify(step));
    const from = s.out.length; s.send({ type: 'ob_hello', from: 'onboarding' });
    assert.equal((await s.next((m) => m.type === 'onboard' && m.msg?.kind === 'state', 'the state', from)).msg.step, want);
  }
});
await check('opened again by who gave me another name: the guide is told it', { settings: { wakeName: 'Assistente' } }, async ({ s }) => {
  const from = s.out.length; s.send({ type: 'ob_hello', from: 'onboarding' });
  assert.equal((await s.next((m) => m.type === 'onboard' && m.msg?.kind === 'state', 'the state', from)).msg.wakeName, 'Assistente');
});
await check('no name given: mine', {}, async ({ s }) => {
  const from = s.out.length; s.send({ type: 'ob_hello', from: 'onboarding' });
  assert.equal((await s.next((m) => m.type === 'onboard' && m.msg?.kind === 'state', 'the state', from)).msg.wakeName, 'Balu');
});
assert.deepEqual(failed, []);
console.log('guide-app.test.mjs passed');
process.exit(0);
