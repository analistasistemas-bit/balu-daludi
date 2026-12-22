// Two checks of the connected accounts that end out of order: only the newest one's result counts, whoever waited for
// the older one goes on with the newest, and the AI the person picked is never swapped because of a stale result.
// The real sidecar runs, with a small file loaded before it that keeps chosen checks waiting (what each one read stays
// what it read when it started). Temp HOME, fake keys, no network. Run: node test/auth-order.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { apiKeyStorageKeys } from '@kenkaiiii/gg-core';
import { APP_FOLDER, LOGIN_FOLDER } from '../identity.mjs';
import { killAll, settle, sidecar } from './scriptedmodel.mjs';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'balu-auth-order-')));
process.on('exit', () => { killAll(); fs.rmSync(tmp, { recursive: true, force: true }); });
// Each check starts by asking for the first provider, and asks for all the rest in the same tick: that's one round.
// Rounds that start while <gate>/hold exists end only once <gate>/go-<round> does.
const preload = path.join(tmp, 'gate.mjs');
fs.writeFileSync(preload, `import fs from 'node:fs';
import net from 'node:net';
import { AuthStorage } from ${JSON.stringify(import.meta.resolve('@kenkaiiii/gg-core'))};
delete process.env.NODE_OPTIONS; // the sidecar only, not what it starts
const gate = process.env.AUTH_GATE;
if (process.env.AUTH_SAVED) { // accounts connected in an earlier run
  const dir = process.env.HOME + '/${LOGIN_FOLDER}';
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(dir + '/auth.json', process.env.AUTH_SAVED, { mode: 0o600 });
}
// Nothing leaves this computer (a fake key would be refused anyway).
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...a) {
  const o = [a[0]].flat()[0];
  if (!o || typeof o !== 'object' || o.path || /^(localhost|127\\.|::1)/.test(o.host ?? 'localhost')) return connect.apply(this, a);
  fs.appendFileSync(gate + '/net', o.host + '\\n');
  process.nextTick(() => this.destroy(Object.assign(new Error('no network in this test'), { code: 'ENOTFOUND' })));
  return this;
};
let round = 0, now = null;
for (const name of ['hasProviderAuth', 'hasCredentials', 'hasApiKey', 'hasClaudeCodeLogin']) {
  const real = AuthStorage.prototype[name];
  AuthStorage.prototype[name] = function (...a) {
    if (name === 'hasProviderAuth' && a[0] === 'anthropic') {
      now = { n: ++round, held: fs.existsSync(gate + '/hold') };
      fs.writeFileSync(gate + '/round-' + round, '');
      queueMicrotask(() => { now = null; });
    }
    const own = now, found = real.apply(this, a);
    if (!own?.held) return found;
    return (async () => {
      const ok = await found;
      while (!fs.existsSync(gate + '/go-' + own.n)) await new Promise((r) => setTimeout(r, 10));
      return ok;
    })();
  };
}
`);

let failed = 0, n = 0;
async function scenario(name, f, { accounts = null, settings: own = {} } = {}) {
  const gate = path.join(tmp, `gate-${++n}`); fs.mkdirSync(gate);
  if (accounts) fs.writeFileSync(path.join(gate, 'hold'), ''); // launched with its first check waiting
  const s = await sidecar({ prefix: 'balu-auth-order-', settings: own, env: { NODE_OPTIONS: `--import ${pathToFileURL(preload)}`, AUTH_GATE: gate, ...(accounts ? { AUTH_SAVED: JSON.stringify(Object.fromEntries(accounts.map((p) => [apiKeyStorageKeys(p)[0], { accessToken: `FAKE-${p}-0123456789abcdef`, refreshToken: '', expiresAt: Date.now() + 1e12 }]))) } : {}) } });
  const settings = () => { try { return JSON.parse(fs.readFileSync(path.join(s.home, 'data', APP_FOLDER, 'Data', 'settings.json'), 'utf8')); } catch { return {}; } };
  const until = async (pred, what, ms = 10000) => {
    for (const end = Date.now() + ms; Date.now() < end; await settle(20)) if (pred()) return;
    assert.fail(`timed out: ${what}`);
  };
  const rounds = () => fs.readdirSync(gate).filter((x) => x.startsWith('round-')).length;
  const isState = (m) => m.type === 'panel' && m.msg?.kind === 'state';
  const a = {
    s, gate, settings, until, rounds, mark: () => s.out.length,
    /** Does something that starts a check, which then waits for go(its number). */
    held: async (what) => {
      const before = rounds();
      fs.writeFileSync(path.join(gate, 'hold'), '');
      what();
      await until(() => rounds() > before, 'a check to start');
      fs.rmSync(path.join(gate, 'hold'));
      assert.equal(rounds(), before + 1, 'one check started');
      return before + 1;
    },
    go: (r) => fs.writeFileSync(path.join(gate, `go-${r}`), ''),
    open: () => s.send({ type: 'panel_open' }),
    key: (provider) => s.send({ type: 'panel_key', provider, key: `FAKE-${provider}-0123456789abcdef` }),
    pick: (provider, model) => s.send({ type: 'menu', id: `model:${provider}:${model}` }),
    note: (re, from, ms) => s.next((m) => m.type === 'panel' && m.msg?.kind !== 'state' && re.test(JSON.stringify(m.msg)), `the note ${re}`, from, ms),
    noted: (re, from) => s.out.slice(from).some((m) => m.type === 'panel' && m.msg?.kind !== 'state' && re.test(JSON.stringify(m.msg))),
    state: (from, ms) => s.next(isState, 'the panel', from, ms),
    states: (from) => s.out.slice(from).filter(isState),
    /** The accounts the panel shows as connected, in what it was sent last. */
    on: () => s.out.filter(isState).at(-1)?.msg.state.providers.filter((p) => p.on).map((p) => p.id).sort(),
  };
  try {
    s.send({ type: 'ui_ready' });
    if (accounts) await until(() => rounds() === 1, 'the launch check'); else { await s.next((m) => m.type === 'mic_pause' && m.on === false, 'the start', 0); a.open(); await a.state(0); await settle(300); }
    await f(a);
    assert.ok(!fs.existsSync(path.join(gate, 'net')), 'nothing tried the network');
    console.log(`ok   ${name}`);
  } catch (e) { failed++; console.log(`FAIL ${name}\n     ${String(e?.message ?? e).split('\n').slice(0, 14).join('\n     ')}`); } finally {
    s.child.kill(); await new Promise((r) => (s.child.exitCode != null || s.child.signalCode ? r() : s.child.once('exit', r)));
    fs.rmSync(s.home, { recursive: true, force: true });
  }
}
/** Gemini connected, with a model that isn't the one the app picks by itself. */
const PICK = 'gemini-3.1-flash-lite';
async function gemini(a) {
  const from = a.mark();
  a.key('gemini'); await a.note(/Gemini is connected/, from);
  a.pick('gemini', PICK);
  await a.until(() => a.settings().model === PICK, 'the pick saved');
}

await scenario('the older check ends last: the account just connected stays, and so does the AI they picked', async (a) => {
  const from = a.mark();
  const old = await a.held(() => a.key('deepseek')); // read before Gemini's key was there
  await gemini(a);
  const saved = a.settings();
  assert.deepEqual([saved.provider, saved.model, saved.modelAuto], ['gemini', PICK, false]);
  assert.ok(!a.noted(/DeepSeek/, from), 'still waiting');
  a.go(old);
  await a.note(/DeepSeek is connected/, from); await settle(400);
  assert.deepEqual(a.settings(), saved, 'the settings file is the same');
  assert.deepEqual(a.on(), ['deepseek', 'gemini']);
});
await scenario('the older check ends first: whoever waited for it goes on only with the newest, and sees it', async (a) => {
  await gemini(a);
  const from = a.mark(), saved = a.settings();
  const old = await a.held(a.open);
  const fresh = await a.held(() => a.key('deepseek'));
  a.go(old); await settle(700);
  assert.equal(a.states(from).length, 0, 'the older one\'s caller waits');
  a.go(fresh);
  const first = await a.state(from);
  assert.deepEqual(first.msg.state.providers.filter((p) => p.on).map((p) => p.id).sort(), ['deepseek', 'gemini'], 'the first it shows is the new state');
  await a.note(/DeepSeek is connected/, from); await settle(300);
  assert.deepEqual(a.settings(), saved);
});
await scenario('an account removed in the middle doesn\'t come back', async (a) => {
  let from = a.mark();
  a.key('deepseek'); await a.note(/DeepSeek is connected/, from);
  await gemini(a);
  from = a.mark();
  const old = await a.held(a.open); // read while Gemini was still connected
  a.s.send({ type: 'menu', id: 'signout:gemini' });
  await a.note(/Gemini is removed/, from); await settle(300);
  assert.deepEqual(a.on(), ['deepseek']);
  const saved = a.settings();
  assert.equal(saved.provider, 'deepseek', 'on to the account that is left');
  from = a.mark();
  a.go(old); await a.state(from); await settle(400);
  assert.deepEqual(a.on(), ['deepseek'], 'still removed');
  assert.deepEqual(a.settings(), saved);
});
await scenario('several in a row, ending in any order: all go on, with the last one\'s state', async (a) => {
  const from = a.mark(), held = [];
  for (const what of [a.open, () => a.key('deepseek'), a.open, () => a.key('xai'), a.open]) held.push(await a.held(what));
  await gemini(a);
  const saved = a.settings();
  for (const i of [3, 0, 4, 2, 1]) { a.go(held[i]); await settle(80); }
  await a.note(/DeepSeek is connected/, from); await a.note(/Grok[^"]* is connected/, from); await settle(400);
  assert.deepEqual(a.on(), ['deepseek', 'gemini', 'xai']);
  assert.deepEqual(a.settings(), saved);
});
await scenario('a newest check that never ends holds nobody for good', async (a) => {
  await gemini(a);
  const from = a.mark(), saved = a.settings(), t = Date.now();
  const old = await a.held(a.open);
  await a.held(a.open); // never let go
  a.go(old);
  await a.state(from, 9000);
  assert.ok(Date.now() - t > 4000, 'it waited for the newest first');
  assert.deepEqual(a.on(), ['gemini'], 'with what was known');
  const later = a.mark();
  a.key('deepseek'); await a.note(/DeepSeek is connected/, later); await settle(300); // and the next check works
  assert.deepEqual(a.on(), ['deepseek', 'gemini']);
  assert.deepEqual(a.settings(), saved);
});
await scenario('an account removed while the newest check never ends: gone, and the AI moves on to one that is left', async (a) => {
  let from = a.mark();
  a.key('deepseek'); await a.note(/DeepSeek is connected/, from);
  await gemini(a);
  from = a.mark();
  const removal = await a.held(() => a.s.send({ type: 'menu', id: 'signout:gemini' }));
  await a.held(a.open); // never let go
  a.go(removal);
  await a.note(/Gemini is removed/, from, 9000); await settle(400);
  assert.deepEqual(a.on(), ['deepseek']);
  assert.equal(a.settings().provider, 'deepseek');
});
const SAVED = { accounts: ['deepseek', 'gemini'], settings: { provider: 'gemini', model: PICK, modelAuto: false } };
await scenario('at launch, nothing known yet and the newest check never ends: the first one\'s accounts count', async (a) => {
  await a.held(a.open); // never let go
  fs.writeFileSync(path.join(a.gate, 'hold'), ''); // nor any after it
  a.go(1); await settle(6500);
  assert.deepEqual([a.settings().provider, a.settings().model], ['gemini', PICK], 'the AI they picked');
  a.pick('gemini', 'gemini-3.8-flash'); // only a connected account's model can be picked
  await a.until(() => a.settings().model === 'gemini-3.8-flash', 'a pick saved', 3000);
}, SAVED);
await scenario('at launch, one of two accounts removed with the newest check stuck: the AI they picked stays', async (a) => {
  const from = a.mark();
  const removal = await a.held(() => a.s.send({ type: 'menu', id: 'signout:deepseek' }));
  await a.held(a.open); // never let go
  fs.writeFileSync(path.join(a.gate, 'hold'), '');
  a.go(removal);
  await a.note(/DeepSeek is removed/, from, 9000).catch(() => {}); await settle(400);
  const c = a.settings();
  assert.deepEqual([c.provider, c.model, c.modelAuto], ['gemini', PICK, false]);
  a.pick('gemini', 'gemini-3.8-flash');
  await a.until(() => a.settings().model === 'gemini-3.8-flash', 'a pick saved', 3000);
}, SAVED);
await scenario('at launch, the newest check still writes over the first', async (a) => {
  const from = a.mark(), open = await a.held(a.open), fresh = await a.held(() => a.key('xai'));
  a.go(1); await settle(6500); // the first one's accounts by now
  a.go(open); a.go(fresh); await a.note(/Grok[^"]* is connected/, from); await settle(300);
  assert.deepEqual(a.on(), ['deepseek', 'gemini', 'xai']);
  assert.deepEqual([a.settings().provider, a.settings().model], ['gemini', PICK]);
}, SAVED);
await scenario('checks asked for by requests right after another still reuse it', async (a) => {
  const from = a.mark(); a.key('deepseek'); await a.note(/DeepSeek is connected/, from);
  await settle(2200); // past the last one
  const before = a.rounds(), talk = () => a.s.send({ type: 'voice_state', state: 'listening' });
  talk(); await a.until(() => a.rounds() > before, 'the first check');
  talk(); talk(); await settle(500);
  assert.equal(a.rounds(), before + 1);
  await settle(2000); talk(); await a.until(() => a.rounds() === before + 2, 'a new check once that one is old');
});
console.log(failed ? `\n${failed} failed` : '\nauth order ok');
process.exit(failed ? 1 : 0);
