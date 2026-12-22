// Remove on the Composio key (the big window's Connections page) asks first, as the app's other keys do. The real page in a
// real Chrome with the mouse and the keyboard (chromewindow.mjs says what's bridged), the real sidecar on a temp data
// folder, a fake Composio on 127.0.0.1 and a made-up key; every check reads the keyring, a file behind a fake secret-tool.
// So Linux only: elsewhere the key would go to the real Keychain. No Chrome: skipped, or fails with
// BALU_REQUIRE_CHROME=1. BALU_SHOTS=folder keeps pictures of the question. Run: npm test (or node test/composio-remove.test.mjs)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { bigWindow, chrome } from './chromewindow.mjs';
import { killAll, settle, sidecar } from './scriptedmodel.mjs';

if (process.platform !== 'linux') { console.log('composio-remove: SKIP (Linux only: a fake keyring)'); process.exit(0); }
const browser = await chrome();
if (!browser) { console.log('composio-remove: SKIP (no real Chrome)'); process.exit(0); }

const KEY = 'fake-composio-key-not-real-7Qz9';
const temps = [], temp = (name) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), name)); temps.push(d); return d; };
const until = async (f, what, ms = 20000) => {
  for (const end = Date.now() + ms; Date.now() < end; await settle(20)) if (await f()) return;
  assert.fail(`timed out: ${what}`);
};
const bin = temp('balu-bin-');
fs.writeFileSync(path.join(bin, 'secret-tool'), `#!${process.execPath}
const fs = require('fs'); const f = process.env.JARVIS_DATA_DIR + '/keyring.json'; const a = process.argv.slice(2);
const all = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {}, id = a.slice(a.indexOf('service')).join(' ');
if (a[0] === 'lookup') { if (id in all) process.stdout.write(all[id]); else process.exit(1); }
else { if (a[0] === 'store') all[id] = fs.readFileSync(0, 'utf8'); else delete all[id]; fs.writeFileSync(f, JSON.stringify(all)); }
`, { mode: 0o755 });

// Composio: takes the key, has no tools (so the apps' state can't be read, which is fine here).
const fake = http.createServer((req, res) => {
  if (req.method !== 'POST') { res.writeHead(req.method === 'DELETE' ? 200 : 405).end(); return; }
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const m = JSON.parse(body);
    if (m.id === undefined) { res.writeHead(202).end(); return; }
    const result = m.method === 'initialize' ? { protocolVersion: m.params?.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'fake-composio', version: '1.0.0' } } : m.method === 'tools/list' ? { tools: [] } : {};
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: m.id, result }));
  });
});
await new Promise((r) => fake.listen(0, '127.0.0.1', r));

/** The real sidecar with the key saved. */
async function app(lang) {
  const s = await sidecar({ settings: { appLang: lang }, prefix: 'balu-composio-', env: { PATH: `${bin}${path.delimiter}${process.env.PATH}`, JARVIS_COMPOSIO_URL: `http://127.0.0.1:${fake.address().port}/mcp` } });
  temps.push(s.home);
  const conn = (also) => (m) => m.type === 'panel' && m.msg?.type === 'connections' && also(m.msg);
  s.send({ type: 'composio_key_set', key: KEY });
  await s.next(conn((m) => m.key.set && !m.busy), 'the key saved', 0, 60000); // slow to start on a busy computer
  return {
    s,
    saved: () => Object.values(JSON.parse(fs.readFileSync(path.join(s.home, 'data', 'keyring.json'), 'utf8'))).includes(KEY),
    /** The state again, as after any change in the sidecar: the page draws itself again. */
    again: async () => { const at = s.out.length; s.send({ type: 'connections_get' }); await s.next(conn(() => true), 'connections', at); },
    stop: () => new Promise((done) => { s.child.once('exit', done); s.child.kill(); }),
  };
}

const focus = (w) => w.page.evaluate(() => document.activeElement?.id);
// Measured in one go: a new state may draw the page again at any time.
const box = (w, q) => w.page.evaluate((x) => { const b = document.querySelector(x).getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }, q);
const click = async (w, q) => w.page.mouse.click(...await box(w, q));
const there = (w, q) => w.page.locator(q).count().then((n) => n > 0);
const asked = (w) => until(() => there(w, '#key-del-yes'), 'the question', 8000);
/** Nothing asked to remove it, and it's still in the keyring. */
const kept = async (a, w, what) => {
  await settle(300);
  assert.deepEqual(w.sent.filter((m) => m.type === 'composio_key_remove'), [], `${what}: nothing sent`);
  assert.equal(a.saved(), true, `${what}: the key is still saved`);
};
const back = async (w) => { assert.equal(await there(w, '#key-del-yes'), false, 'the question is gone'); assert.equal(await there(w, '#key-mask'), true, 'the key is there'); };

const failed = [];
async function scenario(name, f, lang = 'en') {
  let a, w;
  try {
    a = await app(lang); w = await bigWindow(browser, a.s, { lang });
    await click(w, '#nav-connections');
    await until(() => there(w, '#key-remove'), 'the saved key on the page');
    await f(a, w);
    assert.deepEqual(w.errors, [], 'no error on the page');
    console.log(`ok   ${name}`);
  } catch (e) { failed.push(name); console.error(`FAIL ${name}\n     ${String(e.message).split('\n').slice(0, 6).join('\n     ')}`); } finally { await w?.close(); await a?.stop(); }
}

await scenario('one click only asks; Cancel, Enter and Esc keep the key', async (a, w) => {
  await click(w, '#key-remove'); await kept(a, w, 'one click');
  await asked(w); assert.equal(await focus(w), 'key-del-no', 'the focus starts on Cancel');
  assert.equal(await w.page.getByRole('group', { name: 'Delete the key for Composio?' }).count(), 1, 'a group named by the question');
  await click(w, '#key-del-no'); await kept(a, w, 'Cancel'); await back(w);
  assert.equal(await focus(w), 'key-remove', 'the focus goes back');
  await w.page.keyboard.press('Enter'); await asked(w); // opened with the keyboard, and Enter again is Cancel
  await w.page.keyboard.press('Enter'); await kept(a, w, 'Enter'); await back(w);
  await click(w, '#key-remove'); await asked(w);
  await w.page.keyboard.press('Tab'); assert.equal(await focus(w), 'key-del-yes');
  await w.page.keyboard.press('Escape'); await kept(a, w, 'Esc'); await back(w);
  assert.equal(await focus(w), 'key-remove');
});
await scenario('a double click never confirms, wherever Delete shows up', async (a, w) => {
  await w.page.mouse.dblclick(...await box(w, '#key-remove'), { delay: 40 });
  await kept(a, w, 'a double click on Remove');
  if (!await there(w, '#key-del-yes')) await click(w, '#key-remove');
  await asked(w);
  // The worst place: Delete drawn right under the pointer.
  await click(w, '#key-del-no'); await back(w);
  await w.page.addStyleTag({ content: '#key-remove, #key-del-yes { position: fixed !important; left: 600px; top: 300px; width: 200px; height: 60px; z-index: 99; }' });
  await w.page.mouse.dblclick(...await box(w, '#key-remove'), { delay: 40 });
  await asked(w); await kept(a, w, 'a double click that lands on Delete');
  assert.equal(await focus(w), 'key-del-no', 'Cancel focused again');
});
await scenario('news from the app keeps the question and the focus; leaving the page is a no', async (a, w) => {
  await click(w, '#key-remove'); await asked(w); await w.page.keyboard.press('Tab');
  for (let i = 0; i < 3; i++) await a.again();
  await settle(200); assert.equal(await there(w, '#key-del-yes'), true); assert.equal(await focus(w), 'key-del-yes');
  await click(w, '#nav-home'); await kept(a, w, 'another page');
  await click(w, '#nav-connections'); await until(() => there(w, '#key-remove'), 'the key again'); await back(w);
  await click(w, '#key-remove'); await asked(w); await click(w, '#nav-connections'); await kept(a, w, 'Connections again'); await back(w);
});
await scenario('Delete removes the key', async (a, w) => {
  await click(w, '#key-remove'); await kept(a, w, 'the question'); await asked(w);
  await click(w, '#key-del-yes');
  await until(() => !a.saved(), 'gone from the keyring');
  await until(() => there(w, '#key-input'), 'a place to paste a key'); await settle(300);
  assert.equal(await there(w, '#key-mask'), false); assert.equal(await there(w, '#key-del-yes'), false);
  assert.equal(await w.page.locator('#conn-note').innerText(), 'Key removed.');
  assert.equal(w.sent.filter((m) => m.type === 'composio_key_remove').length, 1, 'asked for once');
});
for (const [lang, name, want] of [
  ['pt-BR', 'composio-remover-pt.png', 'Apagar a chave do Composio?|Cancelar|Apagar'],
  ['en', 'composio-remover-en.png', 'Delete the key for Composio?|Cancel|Delete'],
]) await scenario(`the words, ${lang}`, async (a, w) => {
  await click(w, '#key-remove'); await asked(w);
  assert.equal([await w.page.locator('#key-del-q').innerText(), ...await w.page.locator('#conn-key button').allTextContents()].join('|'), want);
  assert.ok(await w.page.evaluate(() => { const [i, o] = ['#key-del-yes', '#conn-key'].map((q) => document.querySelector(q).getBoundingClientRect()); return i.right <= o.right && i.bottom <= o.bottom; }), 'inside its card');
  if (process.env.BALU_SHOTS) { await settle(1200); await w.page.screenshot({ path: path.join(process.env.BALU_SHOTS, name) }); }
}, lang);

await browser.close();
killAll();
fake.closeAllConnections(); fake.close();
await settle(200);
for (const d of temps) fs.rmSync(d, { recursive: true, force: true });
if (failed.length) { console.error(`\n${failed.length} failed:\n${failed.map((f) => `  ${f}`).join('\n')}`); process.exit(1); }
console.log('composio-remove: all passed');
process.exit(0);
