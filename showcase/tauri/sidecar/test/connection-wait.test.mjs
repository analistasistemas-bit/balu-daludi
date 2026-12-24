// The Connections tab's wait (panel, Abilities): "Connecting…" has a limit, then a plain sentence with Try again. One
// that answers later turns to Connected on its own; an old try never undoes the new one's result; one switched off stays
// off. A key that's missing is asked for by the app's name. The real sidecar and the real panel in a real Chrome, in
// Portuguese and English, with programs that answer when the test says so and the limit shortened (BALU_CONNECT_MS).
// Pictures: BALU_SHOTS=<folder>.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { APP_FOLDER } from '../identity.mjs';
import { CONNECT_MS, createAttempts } from '../attempts.mjs';
import { connectionApp } from '../appnames.mjs';
import { SECRET_MARK } from '../mcp.mjs';
import { chrome, panelWindow } from './chromewindow.mjs';
import { killAll, settle, sidecar } from './scriptedmodel.mjs';

assert.equal(CONNECT_MS, 60000, 'about a minute in the app');
for (const [x, app] of [[{ name: 'notion', key: 'TOKEN' }, 'Notion'], [{ name: 'my-google-calendar', key: 'X' }, 'Google Calendar'], [{ name: 'tarefas', key: 'TODOIST_API_KEY' }, 'Todoist'],
  [{ name: 'githubby', key: 'KEY' }, null], [{ name: 'cofre', key: 'VAULT_TOKEN' }, null], [{ name: 'cofre', key: null }, null]]) assert.equal(connectionApp(x), app, JSON.stringify(x));

{ // the tries by themselves, on a made-up client: who gets which answer
  const open = [], closed = [], later = [];
  const attempts = createAttempts({ limit: 40, late: async (name) => { later.push((await attempts.connectAllDetailed([{ name }]))[0]); },
    load: async () => { const id = open.length; let r; open.push((v) => r([v])); return { connectAllDetailed: () => new Promise((q) => { r = q; }), disconnect: async () => {}, dispose: async () => { closed.push(id); } }; } });
  const go = () => attempts.connectAllDetailed([{ name: 'a' }]).then(([r]) => r);
  const first = await go();
  assert.ok(!first.ok && /timed out/.test(first.error), 'the limit');
  const second = go(); await settle(5);
  open[0]({ ok: false, error: 'old' }); await settle(5);
  open[1]({ ok: true, n: 1 });
  assert.equal((await second).n, 1, "the old one's failure is not the new one's answer");
  assert.ok(closed.includes(0) && !closed.includes(1) && !later.length);
  const third = go(), fourth = go(); await settle(5); // the third is still waiting when the fourth starts
  open[3]({ ok: true, n: 3 }); assert.deepEqual([(await third).n, (await fourth).n], [3, 3], 'whoever waited for the old one gets the new answer');
  open[2]({ ok: false, error: 'old' }); await settle(5); assert.deepEqual(later, []);
  await go(); open[4]({ ok: true, n: 4 }); await settle(5);
  assert.deepEqual(later.map((r) => r.n), [4], 'late, on its own');
  await go(); await attempts.disconnect('a'); open[5]({ ok: true, n: 5 }); await settle(5);
  assert.equal(later.length, 1, 'switched off: the late answer is dropped'); assert.ok(closed.includes(5));
}

const browser = await chrome();
if (!browser) process.exit(0);
// Each start of the program leaves try-<n>; it answers once go-<n> is there ("ok"), or stops ("fail").
const PROGRAM = `const fs = require('fs'), dir = process.argv[1]; let n = 1; for (;; n++) try { fs.writeFileSync(dir + '/try-' + n, '', { flag: 'wx' }); break; } catch {}
let held = [], on = false, buf = '';
const say = (m) => { if (m.id === undefined) return; const r = m.method === 'initialize' ? { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'x', version: '1' } } : m.method === 'tools/list' ? { tools: [{ name: 'ping', description: 'Ping', inputSchema: { type: 'object' } }] } : null;
  console.log(JSON.stringify(r ? { jsonrpc: '2.0', id: m.id, result: r } : { jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'no' } })); };
process.stdin.on('data', (d) => { buf += d; const l = buf.split('\\n'); buf = l.pop(); for (const x of l) if (x.trim()) { const m = JSON.parse(x); if (on) say(m); else held.push(m); } });
process.stdin.on('end', () => process.exit(0));
setInterval(() => { if (on) return; let w; try { w = fs.readFileSync(dir + '/go-' + n, 'utf8'); } catch { return; } if (!w) return; if (w === 'fail') process.exit(3); on = true; held.forEach(say); }, 20);`;
const W = { pt: { wait: 'Conectando…', late: 'Demorou demais para responder. Tente de novo.', again: 'Tentar de novo', on: 'Conectado · 1 ferramenta', off: 'Desligado', key: 'Precisa de uma chave' },
  en: { wait: 'Connecting…', late: 'It took too long to answer. Try again.', again: 'Try again', on: 'Connected · 1 tool', off: 'Off', key: 'Needs a key' } };
const GUARD = 60000; // only so a broken app doesn't hang the test
const homes = [];
for (const lang of ['pt', 'en']) {
  const t = W[lang], data = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-wait-')), dir = path.join(data, APP_FOLDER, 'Data');
  homes.push(data); fs.mkdirSync(dir, { recursive: true });
  const at = (name) => path.join(data, name), app = (name) => { fs.mkdirSync(at(name)); return { command: process.execPath, args: ['-e', PROGRAM, at(name)] }; };
  const key = (k) => ({ command: process.execPath, args: ['-e', ''], env: { [k]: SECRET_MARK } });
  const go = (name, n, what = 'ok') => fs.writeFileSync(path.join(at(name), `go-${n}`), what);
    fs.writeFileSync(path.join(dir, 'mcp.json'), JSON.stringify({ mcpServers: { linear: { ...app('linear'), enabled: false }, slack: app('slack'), todoist: { ...app('todoist'), enabled: false }, notion: key('NOTION_TOKEN'), cofre: key('VAULT_TOKEN') } }));
  go('slack', 1);
  const s = await sidecar({ settings: { appLang: lang === 'pt' ? 'pt-BR' : 'en' }, prefix: 'balu-wait-', env: { JARVIS_DATA_DIR: data, BALU_CONNECT_MS: '4000' } });
  homes.push(s.home); s.send({ type: 'ui_ready' });
  const w = await panelWindow(browser, s, { lang }), { page } = w;
  await w.show(); await page.waitForSelector('#home-strip', { timeout: GUARD }); // the first state, with no account yet
  await page.setViewportSize({ width: 960, height: 620 });
  await page.click('#nav-abilities'); await page.click('#tab-connections');
  const small = (name) => `#lbl-mcp-${name} small`;
  // Every line a row showed, as it changed.
  await page.evaluate(() => { window.said = {}; const look = () => document.querySelectorAll('[id^="lbl-mcp-"] small').forEach((n) => { const k = n.parentNode.id.slice(8), l = (window.said[k] ??= []); if (l.at(-1) !== n.textContent) l.push(n.textContent); }); look(); new MutationObserver(look).observe(document.body, { subtree: true, childList: true, characterData: true }); });
  const said = (name) => page.evaluate((n) => window.said[n] ?? [], name);
  const shows = async (name, text) => {
    for (const q of ['prev', 'next']) if (!await page.locator(small(name)).count()) { const b = page.locator(`[data-k="connections:${q}"]`); if (await b.count() && await b.isEnabled()) await b.click(); await settle(150); }
    await page.waitForFunction(([q, want]) => document.querySelector(q)?.textContent === want, [small(name), text], { timeout: GUARD, polling: 20 }).catch(async () => { throw new Error(`${lang} ${name}: "${text}" never came; it showed ${JSON.stringify(await said(name))}`); });
  };
  // It said this at some moment after the first `n` lines (it may be gone already on a slow machine).
  const passed = (name, text, n) => page.waitForFunction(([k, want, i]) => (window.said[k] ?? []).slice(i).includes(want), [name, text, n], { timeout: GUARD, polling: 20 });
  const lines = async (name) => (await said(name)).length;
  const shot = async (n) => { if (process.env.BALU_SHOTS) { await settle(400); await page.screenshot({ path: path.join(process.env.BALU_SHOTS, `${n}-${lang}.png`) }); } };
  const row = (name) => page.locator('li.acct').filter({ has: page.locator(`#lbl-mcp-${name}`) });
  const again = (name) => row(name).getByText(t.again, { exact: true });
  const tried = async (name, n) => { for (const end = Date.now() + GUARD; !fs.existsSync(path.join(at(name), `try-${n}`)); await settle(20)) assert.ok(Date.now() < end, `${lang} ${name}: try ${n}`); };

  const sw = (name) => row(name).locator(`[data-k="mcp:sw:${name}"]`); // Connect while it's off, the switch once connected

  // Waiting; then the limit, in plain words, with Try again.
  await shows('slack', t.on); await shows('linear', t.off);
  await sw('linear').click(); await passed('linear', t.wait, 0); await shot('d1-esperando');
  await shows('linear', t.late); await again('linear').waitFor({ timeout: GUARD }); await shot('d2-depois-do-limite');
  // It answers at last: Connected, with no click.
  const from = w.sent.length;
  await tried('linear', 1); go('linear', 1); await shows('linear', t.on); await shot('d3-conectado-sozinho');
  assert.deepEqual(w.sent.slice(from).filter((m) => m.type === 'menu'), [], 'nobody clicked');
  // Try again, and only then the old try fails: the new one's wait and result stay.
  await sw('todoist').click(); await shows('todoist', t.late); await tried('todoist', 1);
  let n = await lines('todoist');
  await again('todoist').click(); await passed('todoist', t.wait, n); await tried('todoist', 2);
  go('todoist', 1, 'fail'); await settle(1000); go('todoist', 2); await shows('todoist', t.on); await settle(500);
  const rest = (await said('todoist')).slice(n);
  assert.ok(rest.every((x) => [t.wait, t.late, t.on].includes(x)) && rest.at(-1) === t.on, `${lang}: after Try again ${JSON.stringify(rest)}`);
  // Switched off while it waits: a late answer doesn't switch it on.
  await sw('todoist').click(); await shows('todoist', t.off); n = await lines('todoist');
  await sw('todoist').click(); await passed('todoist', t.wait, n); await tried('todoist', 3);
  await row('todoist').locator('[data-k="mcp:off:todoist"]').click(); await shows('todoist', t.off); go('todoist', 3); await settle(1000); await shows('todoist', t.off);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'mcp.json'), 'utf8')).mcpServers.todoist.enabled, false);
  // A missing key: the app's name, never the key's; with no name known, just the sentence.
  await shows('notion', `${t.key} (Notion)`);
  await shows('cofre', t.key); await shot('e-chave-nome-do-app');
  assert.doesNotMatch(await page.locator('body').innerText(), /_TOKEN/);
  assert.deepEqual(w.errors, []);
  await w.close();
}
await browser.close(); killAll();
await settle(300);
for (const h of homes) fs.rmSync(h, { recursive: true, force: true });
console.log('connection-wait.test.mjs passed');
process.exit(0);
