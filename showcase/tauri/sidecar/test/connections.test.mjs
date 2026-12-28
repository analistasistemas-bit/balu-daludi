// Connections, part A (v2.0 dashboard, composio.mjs): the user's own Composio key and apps, with fakes only (a fake key,
// a fake Composio MCP server on 127.0.0.1 that checks the x-api-key header, a fake keyring and browser; no network).
// The adapter (Composio's connections tool, both argument shapes, its answer read loosely); switched-off apps' tools
// hidden and their calls refused, direct or through Composio's meta tools; every acting Composio call asks, even with
// Allow prompts skipped; then the real sidekick.mjs driven like the dashboard (connections_get, composio_key_set,
// connection_refresh, connection_toggle, connection_connect, composio_key_remove) and the fake key looked for in every
// file it wrote and every message it sent. Run: npm test (or JARVIS_LANG=en node test/connections.test.mjs)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-conn-test-')));
process.env.HOME = TMP; process.env.USERPROFILE = TMP; delete process.env.JARVIS_DATA_DIR;
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));

const { COMPOSIO, FEATURED, MANAGE, cleanKey, createConnections, manageArgs, maskKey, offHit, readConnections } = await import('../composio.mjs');
const { createMcp, createMcpTools } = await import('../mcp.mjs');
const { checkMcpCall, isYes } = await import('../safety.mjs');
const { mustLog } = await import('./applog.mjs');
const { killAll, settle, sidecar } = await import('./scriptedmodel.mjs');

const FAKE_KEY = 'fake-composio-key-not-real-7Qz9';
const WRONG_KEY = 'fake-wrong-key-not-real-0000';

// ---------- the adapter and the switched-off check ----------
assert.equal(maskKey(FAKE_KEY), '••••••••7Qz9');
assert.equal(maskKey(null), null);
assert.equal(cleanKey(`  ${FAKE_KEY}\n`), FAKE_KEY);
assert.equal(cleanKey('short'), null);
assert.equal(cleanKey('has a space in it'), null);
const OBJ = { type: 'object', properties: { toolkits: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, action: { type: 'string' } } } } } };
const STR = { type: 'object', properties: { toolkits: { type: 'array', items: { type: 'string' } }, reinitiate_all: { type: 'boolean' } } };
assert.deepEqual(manageArgs(OBJ, ['gmail', 'github'], 'list'), { toolkits: [{ name: 'gmail', action: 'list' }, { name: 'github', action: 'list' }] });
assert.deepEqual(manageArgs(STR, ['gmail'], 'add'), { toolkits: ['gmail'], reinitiate_all: false });
{
  const byKey = readConnections(JSON.stringify({ successful: true, data: { results: { gmail: { status: 'ACTIVE' }, github: { status: 'INITIATED', redirect_url: 'https://connect.example.test/gh' }, youtube: { status: 'FAILED' }, slack: { status: 'ACTIVE' } } } }), ['gmail', 'github', 'youtube']);
  assert.deepEqual(byKey, { gmail: { state: 'connected', url: null }, github: { state: 'not_connected', url: 'https://connect.example.test/gh' }, youtube: { state: 'error', url: null, error: 'failed' } }, 'an answer by toolkit, only the apps asked about');
  const list = readConnections({ content: [{ type: 'text', text: JSON.stringify({ data: { results: [{ toolkit: 'gmail', has_active_connection: true }, { toolkit: 'github', connection: { redirectUrl: 'https://connect.example.test/x' } }] } }) }] }, ['gmail', 'github']);
  assert.equal(list.gmail.state, 'connected');
  assert.equal(list.github.url, 'https://connect.example.test/x', 'an answer as a list, in gg\'s content shape');
  assert.equal(readConnections('{"data":{"results":{"gmail":{"redirect_url":"http://plain.example.test"}}}}', ['gmail']).gmail.url, null, 'only an https link');
  assert.throws(() => readConnections('{"successful":false,"error":"bad"}', ['gmail']), /bad/);
  assert.deepEqual(readConnections('not json', ['gmail']), {});
}
{
  const off = ['gmail'];
  assert.equal(offHit('GMAIL_SEND_EMAIL', {}, off), 'gmail', 'a direct tool');
  assert.equal(offHit('COMPOSIO_MULTI_EXECUTE_TOOL', { tools: [{ tool_slug: 'GITHUB_STAR_A_REPO', arguments: {} }, { tool_slug: 'GMAIL_SEND_EMAIL', arguments: { to: 'x' } }] }, off), 'gmail', 'multi-execute');
  assert.equal(offHit('COMPOSIO_REMOTE_WORKBENCH', { code_to_execute: 'run_composio_tool("GMAIL_FETCH_EMAILS", {})' }, off), 'gmail', 'the workbench');
  assert.equal(offHit('COMPOSIO_PROXY_EXECUTE', { toolkit_slug: 'gmail', endpoint: '/x' }, off), 'gmail', 'the proxy, by toolkit');
  assert.equal(offHit('COMPOSIO_MANAGE_CONNECTIONS', { toolkits: [{ name: 'gmail', action: 'add' }] }, off), 'gmail', 'connections, object shape');
  assert.equal(offHit('COMPOSIO_SEARCH_TOOLS', { queries: [{ use_case: 'send an email with Gmail' }] }, off), 'gmail', 'a search naming it');
  assert.equal(offHit('COMPOSIO_MULTI_EXECUTE_TOOL', { tools: [{ tool_slug: 'GITHUB_STAR_A_REPO', arguments: { note: 'gmail is nice' } }] }, off), null, 'another app, the word only in free text');
  assert.equal(offHit('GOOGLECALENDAR_LIST', {}, ['googledocs']), null);
  assert.equal(offHit('GMAIL_SEND_EMAIL', {}, []), null);
}

// ---------- a fake Composio MCP server (Streamable HTTP, plain JSON) ----------
const DIRECT = { name: 'GMAIL_SEND_EMAIL', description: 'Send an email', inputSchema: { type: 'object', properties: { to: { type: 'string' } } } };
const COMPOSIO_TOOLS = [
  { name: 'COMPOSIO_SEARCH_TOOLS', description: 'Find tools', inputSchema: { type: 'object', properties: { queries: { type: 'array' } } }, annotations: { readOnlyHint: true } },
  { name: 'COMPOSIO_MANAGE_CONNECTIONS', description: 'Manage connections', inputSchema: OBJ },
  // Marked read-only on purpose: it still asks, it can act in any app.
  { name: 'COMPOSIO_MULTI_EXECUTE_TOOL', description: 'Run tools', inputSchema: { type: 'object', properties: { tools: { type: 'array' } } }, annotations: { readOnlyHint: true } },
  DIRECT,
];
function startFakeComposio() {
  const calls = [];
  const server = http.createServer((req, res) => {
    if (req.method !== 'POST') { res.writeHead(req.method === 'DELETE' ? 200 : 405).end(); return; }
    if (req.headers['x-api-key'] !== FAKE_KEY) { res.writeHead(401, { 'content-type': 'application/json' }).end('{"error":"invalid api key"}'); return; }
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const msgs = [].concat(JSON.parse(body)), out = [];
      for (const m of msgs) {
        if (m.id === undefined) continue;
        let result;
        if (m.method === 'initialize') result = { protocolVersion: m.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'fake-composio', version: '1.0.0' } };
        else if (m.method === 'tools/list') result = { tools: COMPOSIO_TOOLS };
        else if (m.method === 'ping') result = {};
        else if (m.method === 'tools/call') {
          calls.push({ name: m.params?.name, args: m.params?.arguments ?? {} });
          let text = `ran ${m.params?.name}`;
          if (m.params?.name === 'COMPOSIO_MANAGE_CONNECTIONS') {
            const results = {};
            for (const t of m.params.arguments.toolkits ?? []) {
              const name = typeof t === 'string' ? t : t.name, action = typeof t === 'string' ? 'add' : t.action;
              results[name] = name === 'gmail' ? { status: 'ACTIVE' } : name === 'youtube' ? { status: 'EXPIRED' } : action === 'add' ? { status: 'INITIATED', redirect_url: `https://connect.example.test/link/${name}` } : { status: 'NOT_CONNECTED' };
            }
            text = JSON.stringify({ successful: true, error: null, data: { message: 'ok', results } });
          }
          result = { content: [{ type: 'text', text }] };
        }
        out.push(result ? { jsonrpc: '2.0', id: m.id, result } : { jsonrpc: '2.0', id: m.id, error: { code: -32601, message: `no method ${m.method}` } });
      }
      if (!out.length) { res.writeHead(202).end(); return; }
      res.writeHead(200, { 'content-type': 'application/json', 'mcp-session-id': 'fake-composio-1' }).end(JSON.stringify(Array.isArray(JSON.parse(body)) ? out : out[0]));
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}/mcp`, calls, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(() => r()); }) })));
}
const fake = await startFakeComposio();

// ---------- in this process: the page's messages, and the model's tools gated ----------
{
  const kept = new Map();
  const secrets = { get: async (k) => kept.get(k) ?? null, set: async (k, v) => { kept.set(k, v); }, delete: async (k) => { kept.delete(k); } };
  const paths = { gg: path.join(TMP, 'none-gg.json'), 'claude-desktop': path.join(TMP, 'none-claude.json') };
  const mcp = createMcp({ secrets, paths });
  const config = { composioOff: [], composioMore: [] };
  let saved = 0;
  const sent = [], opened = [];
  const c = createConnections({ mcp, config: () => config, save: async () => { saved++; }, emit: (m) => sent.push(m), openUrl: (u) => opened.push(u), url: fake.url });
  const last = () => sent[sent.length - 1];

  await c.handle({ type: 'connections_get' });
  assert.deepEqual(last(), { type: 'connections', key: { set: false, masked: null }, apps: FEATURED.map(([id, name]) => ({ id, name, featured: true, on: true, state: 'not_connected' })), askBeforeChange: true }, 'no key: the 7 featured apps, not connected');
  await c.handle({ type: 'connection_refresh' });
  assert.match(last().error, /Paste your Composio key first/);
  await c.handle({ type: 'composio_key_set', key: 'x' });
  assert.match(last().error, /doesn't look like a Composio key/);

  await c.handle({ type: 'composio_key_set', key: WRONG_KEY });
  assert.ok(last().error, 'a wrong key says so');
  assert.equal(last().busy, undefined);

  sent.length = 0;
  await c.handle({ type: 'composio_key_set', key: ` ${FAKE_KEY} ` });
  assert.equal(sent[0].busy, true, 'busy while it works');
  assert.equal(last().error, undefined, JSON.stringify(last()));
  assert.deepEqual(last().key, { set: true, masked: '••••••••7Qz9' });
  assert.equal([...kept.values()].filter((v) => v === FAKE_KEY).length, 1, 'the key in the secret store');
  const byId = Object.fromEntries(last().apps.map((a) => [a.id, a]));
  assert.equal(byId.gmail.state, 'connected', 'Refresh after the key: gmail connected');
  assert.equal(byId.github.state, 'not_connected');
  assert.equal(byId.youtube.state, 'error');
  assert.equal(byId.youtube.error, 'Composio says: expired');
  assert.equal(opened.length, 0, 'nothing opened on refresh');
  assert.deepEqual(fake.calls.at(-1), { name: MANAGE, args: { toolkits: FEATURED.map(([name]) => ({ name, action: 'list' })) } }, 'one call, the object shape from the tool\'s schema');

  // Connect: a sign-in link from Composio, opened in the browser.
  await c.handle({ type: 'connection_connect', app: 'github' });
  assert.deepEqual(opened, ['https://connect.example.test/link/github']);
  assert.deepEqual(fake.calls.at(-1).args, { toolkits: [{ name: 'github', action: 'add' }] });
  // An app from "More apps" joins the list.
  await c.handle({ type: 'connection_connect', app: 'notion' });
  assert.deepEqual(config.composioMore, ['notion']);
  assert.deepEqual(last().apps.at(-1), { id: 'notion', name: 'Notion', featured: false, on: true, state: 'not_connected' });
  await c.handle({ type: 'connection_connect', app: '../etc' });
  assert.equal(opened.length, 2, 'a bad app id does nothing');

  // Switched off: shown off, its tools hidden, its calls refused however they're made.
  const calls = fake.calls.length;
  await c.handle({ type: 'connection_toggle', app: 'gmail', on: false });
  assert.deepEqual(config.composioOff, ['gmail']);
  assert.ok(saved >= 2);
  assert.equal(last().apps.find((a) => a.id === 'gmail').state, 'off');
  assert.match(c.liveText(), /switched off .*Gmail/);
  let asked = [];
  const answers = [];
  const T = Object.fromEntries(createMcpTools({ mcp, ask: async (o) => { asked.push(o); return answers.shift() ?? null; }, isYes, userName: 'Ken', checkCall: checkMcpCall, skipAllow: () => true, gate: c.gate }).map((t) => [t.name, t]));
  const listed = await T.connection_tools.execute({ server: COMPOSIO });
  assert.doesNotMatch(listed, /GMAIL_SEND_EMAIL/, 'its direct tools hidden');
  assert.match(listed, /COMPOSIO_MULTI_EXECUTE_TOOL/);
  await assert.rejects(T.use_connection.execute({ server: COMPOSIO, tool: 'GMAIL_SEND_EMAIL', args: '{"to":"someone"}' }), /Gmail is switched off/);
  await assert.rejects(T.use_connection.execute({ server: COMPOSIO, tool: 'COMPOSIO_MULTI_EXECUTE_TOOL', args: JSON.stringify({ tools: [{ tool_slug: 'GMAIL_SEND_EMAIL', arguments: {} }] }) }), /Gmail is switched off/);
  assert.equal(fake.calls.length, calls, 'nothing sent to Composio');
  assert.equal(asked.length, 0, 'refused before any card');

  // Another app through multi-execute: asked (a review card) even marked read-only and with Allow prompts skipped.
  asked = []; answers.push(null);
  await assert.rejects(T.use_connection.execute({ server: COMPOSIO, tool: 'COMPOSIO_MULTI_EXECUTE_TOOL', args: JSON.stringify({ tools: [{ tool_slug: 'GITHUB_STAR_A_REPO', arguments: {} }] }) }), /said no/);
  assert.equal(asked.length, 1, 'asked once');
  assert.ok(asked[0].review, 'with a review card');
  assert.equal(fake.calls.length, calls, 'a no sends nothing');
  answers.push('Allow');
  assert.match(await T.use_connection.execute({ server: COMPOSIO, tool: 'COMPOSIO_MULTI_EXECUTE_TOOL', args: JSON.stringify({ tools: [{ tool_slug: 'GITHUB_STAR_A_REPO', arguments: {} }] }) }), /ran COMPOSIO_MULTI_EXECUTE_TOOL/);
  asked = [];
  assert.match(await T.use_connection.execute({ server: COMPOSIO, tool: 'COMPOSIO_SEARCH_TOOLS', args: '{"queries":[{"use_case":"star a repo on GitHub"}]}' }), /ran COMPOSIO_SEARCH_TOOLS/, 'a search runs');
  assert.equal(asked.length, 0, 'a read-only search doesn\'t ask');

  // Back on.
  await c.handle({ type: 'connection_toggle', app: 'gmail', on: true });
  assert.deepEqual(config.composioOff, []);
  assert.match(await T.connection_tools.execute({ server: COMPOSIO }), /GMAIL_SEND_EMAIL/);
  // Part B (test/composio-classify.test.mjs): a batch that only reads runs with no card; a send still asks, the card naming Gmail.
  asked = [];
  assert.match(await T.use_connection.execute({ server: COMPOSIO, tool: 'COMPOSIO_MULTI_EXECUTE_TOOL', args: JSON.stringify({ tools: [{ tool_slug: 'GMAIL_FETCH_EMAILS', arguments: {} }] }) }), /ran COMPOSIO_MULTI_EXECUTE_TOOL/);
  assert.equal(asked.length, 0, 'a read: no card');
  const sentBefore = fake.calls.length;
  answers.push(null);
  await assert.rejects(T.use_connection.execute({ server: COMPOSIO, tool: 'GMAIL_SEND_EMAIL', args: '{"to":"someone"}' }), /said no/);
  assert.deepEqual([asked[0].review.kind, asked[0].review.app, asked[0].review.action], ['send', 'Gmail', 'Send an email in Gmail']);
  assert.equal(fake.calls.length, sentBefore, 'a no sends nothing');

  // Remove: one click, the key gone from the store.
  await c.handle({ type: 'composio_key_remove' });
  assert.deepEqual(last().key, { set: false, masked: null });
  assert.equal([...kept.values()].includes(FAKE_KEY), false, 'the key deleted');
  assert.equal(mcp.has(COMPOSIO), false);
  assert.ok(sent.every((m) => !JSON.stringify(m).includes(FAKE_KEY)), 'the key never sent');
  await mcp.dispose();
}

// ---------- the real sidecar, like the dashboard: and the key nowhere but the keyring ----------
const bin = path.join(TMP, 'bin'), keyring = path.join(TMP, 'keyring.json'), openLog = path.join(TMP, 'opened.txt');
fs.mkdirSync(bin);
// A fake secret-tool (Linux's keyring) on a JSON file outside the app's home, and a fake browser opener.
fs.writeFileSync(path.join(bin, 'secret-tool'), `#!${process.execPath}
const fs = require('fs'); const f = ${JSON.stringify(keyring)}; const a = process.argv.slice(2);
const all = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
const id = a.slice(a.indexOf('service')).join(' ');
if (a[0] === 'lookup') { if (id in all) process.stdout.write(all[id]); else process.exit(1); }
else if (a[0] === 'store') { all[a.slice(a.indexOf('service')).join(' ')] = fs.readFileSync(0, 'utf8'); fs.writeFileSync(f, JSON.stringify(all)); }
else if (a[0] === 'clear') { delete all[id]; fs.writeFileSync(f, JSON.stringify(all)); }
`);
for (const n of ['secret-tool', 'xdg-open', 'open']) {
  if (n !== 'secret-tool') fs.writeFileSync(path.join(bin, n), `#!/bin/sh\necho "$@" >> '${openLog}'\n`);
  fs.chmodSync(path.join(bin, n), 0o755);
}
const isConn = (also = () => true) => (m) => m.type === 'panel' && m.msg?.type === 'connections' && also(m.msg);
try {
  const s = await sidecar({ prefix: 'jarvis-conn-', env: { PATH: `${bin}${path.delimiter}${process.env.PATH}`, JARVIS_COMPOSIO_URL: fake.url } });
  let from = s.out.length;
  s.send({ type: 'dashboard', action: 'open' });
  let m = (await s.next(isConn(), 'connections with the dashboard\'s first state', from)).msg;
  assert.equal(m.key.set, false);
  assert.deepEqual(m.apps.map((a) => a.id), FEATURED.map(([id]) => id));
  assert.ok(m.apps.every((a) => a.state === 'not_connected' && a.on));
  assert.equal(m.askBeforeChange, true);

  if (process.platform === 'linux') {
    from = s.out.length;
    s.send({ type: 'composio_key_set', key: FAKE_KEY });
    m = (await s.next(isConn((x) => x.key.set && !x.busy), 'the key set', from, 30000)).msg;
    assert.equal(m.key.masked, '••••••••7Qz9');
    assert.equal(m.error, undefined, JSON.stringify(m));
    assert.equal(m.apps.find((a) => a.id === 'gmail').state, 'connected');
    assert.ok(Object.values(JSON.parse(fs.readFileSync(keyring, 'utf8'))).includes(FAKE_KEY), 'the key in the keyring');

    from = s.out.length;
    s.send({ type: 'connection_toggle', app: 'youtube', on: false });
    m = (await s.next(isConn(), 'toggled', from)).msg;
    assert.equal(m.apps.find((a) => a.id === 'youtube').state, 'off');
    from = s.out.length;
    s.send({ type: 'connection_refresh' });
    m = (await s.next(isConn((x) => !x.busy), 'refreshed', from, 30000)).msg;
    assert.equal(m.apps.find((a) => a.id === 'youtube').state, 'off', 'still off');
    assert.deepEqual(fake.calls.at(-1).args.toolkits.map((t) => t.name).includes('youtube'), false, 'a switched-off app isn\'t asked about');

    from = s.out.length;
    s.send({ type: 'connection_connect', app: 'googledrive' });
    await s.next(isConn((x) => !x.busy), 'connected', from, 30000);
    for (let i = 0; i < 40 && !(fs.existsSync(openLog) && fs.readFileSync(openLog, 'utf8').includes('/link/googledrive')); i++) await settle(50); // the file is there before the link is
    assert.match(fs.readFileSync(openLog, 'utf8'), /https:\/\/connect\.example\.test\/link\/googledrive/, 'the sign-in link opened');

    from = s.out.length;
    s.send({ type: 'connections_get' });
    m = (await s.next(isConn(), 'connections_get', from)).msg;
    assert.equal(m.key.set, true);

    from = s.out.length;
    s.send({ type: 'composio_key_remove' });
    m = (await s.next(isConn((x) => !x.busy), 'removed', from, 30000)).msg;
    assert.deepEqual(m.key, { set: false, masked: null });
    assert.equal(Object.values(JSON.parse(fs.readFileSync(keyring, 'utf8'))).includes(FAKE_KEY), false, 'gone from the keyring');
    const settings = JSON.parse(fs.readFileSync(path.join(s.home, 'data', (await import('../identity.mjs')).APP_FOLDER, 'Data', 'settings.json'), 'utf8'));
    assert.deepEqual(settings.composioOff, ['youtube'], 'switched-off apps kept');
    await mustLog(s.data, 'composio_key', 2); // set, then removed
  }

  // The fake key: in no file the app wrote (mcp.json, settings, logs, history…) and in no message it sent.
  await settle(500);
  const leaks = [];
  const scan = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) scan(p); else if (e.isFile() && fs.readFileSync(p).includes(FAKE_KEY)) leaks.push(p); } };
  scan(s.home);
  assert.deepEqual(leaks, [], 'the key in no file');
  assert.ok(s.out.length > 0 && s.out.every((x) => !JSON.stringify(x).includes(FAKE_KEY)), 'the key in no message');
  if (process.platform === 'linux') {
    const mcpJson = fs.readdirSync(s.home, { recursive: true }).filter((p) => p.endsWith('mcp.json'));
    assert.ok(mcpJson.length, 'mcp.json was written (and scanned)');
  }
  console.log('connections ok');
} finally {
  killAll();
  await fake.close();
}
process.exit(0);
