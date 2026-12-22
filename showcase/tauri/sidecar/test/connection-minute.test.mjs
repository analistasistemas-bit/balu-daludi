// Connecting an app, in real time and with nothing shortened (connection-wait.test.mjs shortens the limit, so it never
// meets gg's own 30 seconds): an app that answers at 40 s connects and never shows "It took too long"; one that answers
// at 75 s shows it at about a minute and then connects on its own; apps switched on together each have their own
// minute; one that never answers holds nobody, is stopped by Off, and doesn't hold quitting. The real sidecar, programs
// on this computer and addresses on 127.0.0.1. Everything runs at once: about 80 s.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { MCPClientManager } from '@kenkaiiii/ggcoder/mcp';
import { createAttempts } from '../attempts.mjs';
import { APP_FOLDER } from '../identity.mjs';
import { createMcp } from '../mcp.mjs';
import { killAll, settle, sidecar } from './scriptedmodel.mjs';

const NEVER = 1e6, TOO_LONG = 'It took too long to answer. Try again.';
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-minute-')), dir = path.join(data, APP_FOLDER, 'Data');
fs.mkdirSync(dir, { recursive: true });
const answer = (m) => (m.method === 'initialize' ? { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'x', version: '1' } } : { tools: [{ name: 'ping', description: 'Ping', inputSchema: { type: 'object' } }] });
// A program that answers `after` seconds from its start; each start adds its pid to the app's file.
fs.writeFileSync(path.join(data, 'app.cjs'), `require('fs').appendFileSync(process.argv[2], process.pid + '\\n'); const answer = ${answer}; let on = false, held = [], buf = '';
const say = (m) => m.id !== undefined && console.log(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: answer(m) }));
process.stdin.on('data', (d) => { buf += d; const l = buf.split('\\n'); buf = l.pop(); for (const x of l) if (x.trim()) { const m = JSON.parse(x); if (on) say(m); else held.push(m); } });
process.stdin.on('end', () => process.exit(0));
setTimeout(() => { on = true; held.forEach(say); }, process.argv[3] * 1000);`);
const pids = (name) => { try { return fs.readFileSync(path.join(data, name), 'utf8').trim().split('\n').map(Number); } catch { return []; } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const program = (name, after) => ({ command: process.execPath, args: [path.join(data, 'app.cjs'), path.join(data, name), String(after)] });
// An address that answers `after` seconds from the hello of each try (gg tries a 127.0.0.1 one twice).
const servers = [];
async function address(after) {
  let from = 0;
  const s = http.createServer((req, res) => {
    if (req.method !== 'POST') return res.writeHead(405).end();
    let body = '';
    req.on('data', (d) => { body += d; }).on('end', () => {
      const m = JSON.parse(body); if (m.method === 'initialize') from = Date.now();
      setTimeout(() => (m.id === undefined ? res.writeHead(202).end() : res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: answer(m) }))), Math.max(0, from + after * 1000 - Date.now())).unref();
    });
  });
  servers.push(s);
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${s.address().port}/mcp` };
}
const until = async (what, test, ms) => { for (const end = Date.now() + ms; !(await test()); await settle(50)) assert.ok(Date.now() < end, what()); };
const wrong = []; // every case is told, not only the first that fails
const check = (ok, what) => { if (!ok) wrong.push(what); };

// The app: rows of the Connections tab, as they change.
async function app() {
  const off = { enabled: false };
  fs.writeFileSync(path.join(dir, 'mcp.json'), JSON.stringify({ mcpServers: {
    saved40: await address(40), savednever: program('savednever', NEVER), // on since before: connected as the app opens
    first75: { ...program('first75', 75), ...off }, second75: { ...(await address(75)), ...off }, late40: { ...program('late40', 40), ...off }, never: { ...program('never', NEVER), ...off }, quit: { ...program('quit', NEVER), ...off },
  } }));
  const s = await sidecar({ prefix: 'balu-minute-', env: { JARVIS_DATA_DIR: data } });
  const rows = {}, from = {};
  s.child.stdout.on('data', () => setImmediate(() => { // after sidecar() read it
    for (const c of s.out.findLast((m) => m.type === 'panel' && m.msg?.kind === 'state')?.msg.state.connections ?? []) {
      const l = (rows[c.name] ??= []), now = c.state === 'error' ? c.error : c.state;
      if (l.at(-1)?.now !== now) l.push({ now, at: Date.now() });
    }
  }));
  const showed = (name) => (rows[name] ?? []).filter((x) => x.at >= from[name]).map((x) => `${x.now} at ${Math.round((x.at - from[name]) / 1000)} s`).join(', ');
  const at = (name, now) => { const x = (rows[name] ?? []).find((r) => r.at >= from[name] && r.now === now); return x ? (x.at - from[name]) / 1000 : null; };
  const on = (name) => { from[name] = Date.now(); s.send({ type: 'menu', id: `mcp:on:${name}` }); };
  s.send({ type: 'ui_ready' }); s.send({ type: 'panel_open' });
  await until(() => 'the Connections tab', () => rows.first75, 30000);
  from.saved40 = from.savednever = Date.now();
  on('first75'); await settle(2000); on('second75'); await settle(1000); on('late40'); on('never');
  // Off while it waits: its program stops too.
  await until(() => 'the program starts', () => pids('never').length, 90000);
  await settle(5000); s.send({ type: 'menu', id: 'mcp:off:never' });
  const offAt = Date.now();
  await until(() => 'Off stops the program', () => !pids('never').some(alive), 40000).catch((e) => check(false, e.message));
  check(Date.now() - offAt < 10000, `Off: its program was still running ${Math.round((Date.now() - offAt) / 1000)} s later`);
  await settle(Math.max(0, from.first75 + 83000 - Date.now()));

  for (const name of ['saved40', 'late40']) {
    const c = at(name, 'connected');
    check(c >= 38 && c < 55 && at(name, TOO_LONG) === null, `${name}: connected at about 40 s, never too long; it showed ${showed(name)}`);
  }
  for (const name of ['first75', 'second75']) {
    const l = at(name, TOO_LONG), c = at(name, 'connected');
    check(l >= 58 && l < 68 && c >= 72 && c < 82, `${name}: too long at about 60 s, then connected at about 75 s; it showed ${showed(name)}`);
  }
  check(at('savednever', TOO_LONG) >= 58 && rows.savednever.at(-1).now === TOO_LONG, `savednever: too long, and stays so; it showed ${showed('savednever')}`);
  check(rows.never.at(-1).now === 'off', `never: stays off; it showed ${showed('never')}`);
  for (const name of ['first75', 'late40', 'savednever', 'never']) check(pids(name).length === 1, `${name}: started once, not ${pids(name).length} times`);

  // Quitting while one is still connecting.
  on('quit'); await until(() => 'the program starts', () => pids('quit').length, 20000);
  const gone = new Promise((r) => s.child.on('exit', r)), t = Date.now();
  s.child.stdin.end(); await Promise.race([gone, settle(20000)]);
  check(Date.now() - t < 6000, `quitting took ${Math.round((Date.now() - t) / 1000)} s`);
  await until(() => 'its programs stop with it', () => !['quit', 'savednever', 'first75'].some((n) => pids(n).some(alive)), 5000).catch((e) => check(false, e.message));
  fs.rmSync(s.home, { recursive: true, force: true });
}

// What the chat uses, with gg's real client: another app's wait never holds a tool; a call's own window stays gg's.
async function chat() {
  const file = path.join(data, 'chat.json');
  fs.writeFileSync(file, JSON.stringify({ mcpServers: { never: await address(NEVER), quick: program('quick', 0) } }));
  const attempts = createAttempts({ load: async () => new MCPClientManager() }), mcp = createMcp({ file, secrets: { get: async () => null }, manager: attempts });
  const t = Date.now();
  check((await mcp.tools('quick')).length === 1 && Date.now() - t < 15000, `quick's tools came after ${Math.round((Date.now() - t) / 1000)} s`);
  // gg's: 30 minutes in all, plus one minute without a word.
  const { timeoutMs } = await mcp.tool('quick', 'ping');
  check(timeoutMs === 31 * 60000, `each tool's own time changed: ${timeoutMs}`);
  const p = await mcp.probe({ name: 'new40', ...(await address(40)) }); // add_connection checks an app first
  check(p.ok, `add_connection, an app that answers at 40 s: ${p.error}`);
  await mcp.dispose();
}

await Promise.all([app(), chat()]);
killAll(); for (const s of servers) { s.closeAllConnections(); s.close(); }
await settle(300); fs.rmSync(data, { recursive: true, force: true });
assert.deepEqual(wrong, []);
console.log('connection-minute.test.mjs passed');
process.exit(0);
