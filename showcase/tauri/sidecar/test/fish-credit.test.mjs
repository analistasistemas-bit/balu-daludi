// Fish Audio on its free model for lack of credit: opening the Speaking page asks the account again, once a minute at
// most, and the pick comes back by itself. The real sidecar tied to the real panel in Chrome, with a fake Fish account on
// localhost that counts who asks. The minute and stale answers are in speaker.test.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { mustLog } from './applog.mjs';
import { chrome, panelWindow } from './chromewindow.mjs';
import { APP_FOLDER } from '../identity.mjs';
import { createSecrets } from '../secrets.mjs';
import { killAll, settle, sidecar } from './scriptedmodel.mjs';

const KEY = 'fake-fish-key-0123456789abcdef', homes = [], servers = [];
const browser = await chrome();
process.on('exit', () => { killAll(); for (const h of homes) fs.rmSync(h, { recursive: true, force: true }); });
// Linux: a fake secret-tool that has the key, never the real keyring. Elsewhere the key goes in each sidecar's own folder.
if (process.platform === 'linux') {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-fish-credit-'));
  homes.push(bin);
  fs.writeFileSync(path.join(bin, 'secret-tool'), `#!/bin/sh\nfor last; do :; done\n[ "$1 $last" = 'lookup fish-audio' ] && printf %s '${KEY}' && exit 0\nexit 1\n`, { mode: 0o755 });
  process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;
}

/** A sidecar with a Fish key saved, on an account that says `answer` (a credit, 'key' or 'network'), and its panel. */
async function start(lang, answer, settings = {}) {
  const fish = { answer, asked: 0 };
  const server = http.createServer((req, res) => {
    if (req.url !== '/wallet/self/api-credit') return res.writeHead(404).end();
    fish.asked++;
    assert.equal(req.headers.authorization, `Bearer ${KEY}`);
    if (fish.answer === 'network') return req.socket.destroy();
    if (fish.answer === 'key') return res.writeHead(401).end();
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ credit: String(fish.answer) }));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  servers.push(server);
  const data = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'balu-fish-credit-')));
  homes.push(data);
  process.env.JARVIS_DATA_DIR = data; // macOS: a file there (secrets.mjs), not the keychain
  if (process.platform !== 'linux') await createSecrets({ dataDir: path.join(data, APP_FOLDER, 'Data') }).set('fish-audio', KEY);
  const s = await sidecar({ prefix: 'balu-fish-credit-', settings: { appLang: lang, replies: 'voice', fishKeySaved: true, tour: { seenRev: 99 }, ...settings },
    env: { JARVIS_SESSION: 'x11', JARVIS_LANG: lang, JARVIS_DATA_DIR: data, BALU_FISH_FAKE: `http://127.0.0.1:${server.address().port}`, NODE_OPTIONS: `--import=${new URL('./fishfake.mjs', import.meta.url)}` } });
  homes.push(s.home);
  let err = '';
  s.child.stderr.on('data', (d) => { err += d; });
  const states = () => s.out.filter((m) => m.type === 'panel' && m.msg?.kind === 'state').map((m) => m.msg.state);
  const until = async (ok, what) => { for (let i = 0; i < 800; i++) { if (await ok()) return; await settle(25); } assert.fail(`timed out: ${what}\n${err.slice(-1500)}`); };
  s.send({ type: 'ui_ready' });
  const w = await panelWindow(browser, s, { lang }), p = w.page;
  const free = () => p.locator('#pane-speaking .why.late').count(); // "No credit left, so it's on Fish's free tier"
  const on = (page) => p.click(`#nav-${page}`);
  const notes = () => s.out.filter((m) => m.type === 'panel' && m.msg?.kind === 'note').length;
  const spoke = () => s.out.filter((m) => m.type === 'ui' && m.msg?.kind === 'say').length;
  /** Nothing went wrong, and the key is nowhere but in the store: not in the logs, the settings, the messages or the terminal. */
  const end = async () => {
    assert.deepEqual(w.errors, []);
    assert.doesNotMatch(err + JSON.stringify(s.out), new RegExp(KEY), 'the key is not in what it says');
    await mustLog(s.data, 'fish_account');
    const files = fs.readdirSync(data, { recursive: true }).map((f) => path.join(data, f)).filter((f) => fs.statSync(f).isFile() && fs.statSync(f).size < 5e6);
    const has = files.filter((f) => fs.readFileSync(f, 'utf8').includes(KEY)).map((f) => path.basename(f));
    assert.deepEqual(has.filter((f) => f !== 'test-secrets.json'), [], 'nor in the logs');
    assert.ok(files.some((f) => /[\\/]logs[\\/]/.test(f)), 'the logs were read');
    await w.close(); s.child.kill();
  };
  return { fish, s, w, p, states, until, free, on, notes, spoke, end };
}

const cases = {
  // No credit still: one question for the visit, and none for the next one in the same minute.
  async empty() {
    const c = await start('pt', 0);
    await c.until(() => c.fish.asked === 1, 'asked at the start, as always');
    await c.on('speaking'); await c.until(() => c.fish.asked === 2, 'asked when the page opens');
    await c.until(c.free, 'the page says it is on the free model');
    for (let i = 0; i < 3; i++) { await c.on('general'); await c.on('speaking'); }
    await c.p.evaluate(() => window.__panelShut()); await c.w.show(); await settle(700);
    assert.equal(c.fish.asked, 2, 'opened again in the same minute: not asked');
    assert.equal(await c.free(), 1, 'and still free');
    await c.end();
  },
  // Credit is in: the page goes back to the pick with nothing pressed, and from then on it isn't asked again.
  async added() {
    const c = await start('en', 0, { fishModel: 's2.1-pro' });
    await c.until(() => c.fish.asked === 1, 'asked at the start');
    c.fish.answer = 5;
    await c.on('speaking'); await c.until(() => c.fish.asked === 2, 'asked when the page opens');
    await c.until(async () => !c.states().at(-1).fishFree && !await c.free(), 'the page changed by itself');
    assert.equal(await c.p.getAttribute('[data-k="fishmodel:s2.1-pro"]', 'aria-pressed') ?? await c.p.getAttribute('[data-k="fishmodel:s2.1-pro"]', 'aria-checked'), 'true', 'on the pick');
    await c.on('general'); await c.on('speaking'); await settle(500);
    assert.equal(c.fish.asked, 2, 'with credit: not asked');
    await c.end();
  },
  // The panel opened again on the page it was left on; and with another service in use, no question at all.
  async reopened() {
    const c = await start('pt', 5);
    await c.until(() => c.fish.asked === 1, 'asked at the start');
    await c.on('speaking'); await settle(500);
    assert.equal(c.fish.asked, 1, 'with credit: not asked');
    c.fish.answer = 0;
    c.s.send({ type: 'menu', id: 'tts:gemini' }); await c.until(() => c.states().at(-1).tts === 'gemini', 'Gemini');
    await c.on('general'); await c.on('speaking'); await settle(500);
    assert.equal(c.fish.asked, 1, 'on Gemini: not asked');
    c.s.send({ type: 'menu', id: 'tts:fish' }); await c.until(() => c.states().at(-1).fishFree, 'its key set again, and no credit left');
    let n; do { n = c.fish.asked; await settle(1500); } while (n !== c.fish.asked); // the line it says then fails here, and asks too
    await c.p.evaluate(() => window.__panelShut()); c.s.send({ type: 'panel_closed', why: 'test' });
    c.fish.answer = 5;
    await settle(500);
    assert.equal(c.fish.asked, n, 'closed: not asked');
    await c.w.show(); await c.until(() => c.fish.asked === n + 1, 'asked when the panel opens on the page');
    await c.until(async () => !c.states().at(-1).fishFree && !await c.free(), 'the pick is back');
    await c.end();
  },
  // No network, or a key turned down: all as it was, and not a word about it.
  async failed(answer, lang) {
    const c = await start(lang, 0);
    await c.until(() => c.fish.asked === 1, 'asked at the start');
    await settle(300);
    const notes = c.notes(), said = c.spoke();
    c.fish.answer = answer;
    await c.on('speaking'); await c.until(() => c.fish.asked === 2, 'asked when the page opens');
    await settle(900);
    assert.deepEqual([await c.free(), c.states().at(-1).fishFree, c.states().at(-1).fishKey, c.states().at(-1).replies], [1, true, true, 'voice'], `${answer}: as it was`);
    assert.deepEqual([c.notes(), c.spoke()], [notes, said], `${answer}: nothing said`);
    await c.end();
  },
};
if (browser) {
  await Promise.all([cases.empty(), cases.added()]);
  await Promise.all([cases.reopened(), cases.failed('network', 'en')]);
  await cases.failed('key', 'pt');
  await browser.close();
}
for (const x of servers) x.closeAllConnections();
for (const x of servers) x.close();
killAll();
console.log('fish-credit tests: passed');
