// The OpenBot bridge (bridge.mjs, fatia 6): off without "openbotBridge": true (no tool, no panel message, bridge_*
// ignored); the key only in the safe store (never in what's emitted, logged, bridge.json or diagnostics); addresses
// checked; Standard Webhooks signature against published and openssl-computed vectors; one review card per send, only
// a click sends, the text sent is the card's; refused outside the person's own request or after outside content;
// limits. First the factory with a fake store and fetch (and a local http server), then the real sidecar with a
// scripted model, a fake secret-tool and a local https server (Linux with openssl only). No network.
// Run: JARVIS_LANG=en HOME=$(mktemp -d) node test/bridge.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAX_CHARS, PER_HOUR, checkUrl, createBridge, secretName, sign } from '../bridge.mjs';
import { buildReport, redact, redactKeys } from '../diagnostics.mjs';
import { flushWrites } from '../store.mjs';
import { logWith, mustLog, rows } from './applog.mjs';

const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
// Obviously fake keys, made for this test.
const FAKE_KEY = `whsec_${Buffer.from('FAKE-TEST-KEY-not-a-real-secret-0000').toString('base64')}`;
const RAW_KEY = 'fake-raw-test-key-1234567890';

// ---------- signature vectors ----------
// The Standard Webhooks spec's published example, and a raw (no whsec_) key computed with openssl.
assert.equal(sign('whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw', 'msg_p5jXN8AQM9LWM0D4loKWxJek', 1614265330, '{"test": 2432232314}'), 'v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=');
assert.equal(sign(RAW_KEY, 'msg_test1', 1700000000, '{"a":1}'), 'v1,eaWT72pyD/hyL+okvVJjrQVwEkRG9z0XGMtXoKM3VMU=');

// ---------- addresses ----------
assert.equal(checkUrl('https://team.example/hook'), '');
for (const bad of ['http://team.example/hook', 'ftp://team.example/x', 'not a url', '', 'https://user:pw@team.example/hook', 'https://user@team.example/hook',
  'https://team.example/hook?token=1', 'https://team.example/hook?', 'https://team.example/hook#x', `https://team.example/${FAKE_KEY}`,
  `https://team.example/${FAKE_KEY.slice(6)}`, `https://team.example/${encodeURIComponent(FAKE_KEY.slice(6))}`]) {
  assert.notEqual(checkUrl(bad, FAKE_KEY), '', `refused: ${bad}`);
}

// ---------- diagnostics mask whsec_ secrets ----------
assert.ok(!redact(`key ${FAKE_KEY} here`).includes(FAKE_KEY.slice(6)), 'redact masks a whsec_ key');
assert.ok(!redactKeys(`"x": ${FAKE_KEY}`).includes(FAKE_KEY.slice(6)), 'redactKeys masks a whsec_ key');
assert.ok(!buildReport({ sections: [['log', `bridge ${FAKE_KEY}`]] }).includes(FAKE_KEY.slice(6)));

// ---------- the factory ----------
const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-bridge-')));
function fakeSecrets() {
  const all = new Map();
  return { all, get: async (n) => all.get(n) ?? null, set: async (n, v) => { if (!/^[a-z0-9-]{1,40}$/.test(n)) throw new Error('bad secret name'); all.set(n, v); }, delete: async (n) => { all.delete(n); } };
}
function make({ flag = true, fetch, review, t = 1_700_000_000_000 } = {}) {
  const dataDir = fs.mkdtempSync(path.join(home, 'd-'));
  const st = { flag, t, turn: 1, blocked: false, emits: [], logs: [], fetches: [], cards: [], changed: 0, secrets: fakeSecrets(), dataDir };
  st.answer = review ?? (async () => true);
  st.b = createBridge({
    dataDir, secrets: st.secrets, now: () => st.t, log: (k, d) => st.logs.push([k, d]), emit: (m) => st.emits.push(m),
    enabled: () => st.flag, turn: () => st.turn, blocked: () => st.blocked, changed: () => { st.changed++; }, userName: 'Ken',
    review: async (card, signal) => { st.cards.push(card); return st.answer(card, signal); },
    fetch: fetch ?? (async (url, opts) => { st.fetches.push({ url, opts }); return new Response(null, { status: 202 }); }),
  });
  st.last = () => st.emits.filter((m) => m.type === 'bridge').at(-1);
  st.file = path.join(dataDir, 'bridge.json');
  return st;
}
const setUp = async (st, to = 'maestro', url = 'https://team.example/hook', key = FAKE_KEY) => {
  await st.b.handle({ type: 'bridge_save', to, url, key });
  await st.b.handle({ type: 'bridge_toggle', to, on: true, via: 'click', from: 'dashboard' });
};
const tool = (st) => st.b.tools().find((x) => x.name === 'send_to_team');

// Flag off: nothing at all.
{
  const st = make({ flag: false });
  assert.deepEqual(st.b.tools(), [], 'no tool without the flag');
  st.b.send();
  for (const type of ['bridge_get', 'bridge_save', 'bridge_forget', 'bridge_toggle', 'bridge_clear']) await st.b.handle({ type, to: 'maestro', url: 'https://team.example/hook', key: FAKE_KEY, on: true, via: 'click' });
  await flushWrites();
  assert.equal(st.emits.length, 0, 'no bridge message to the panel');
  assert.equal(st.secrets.all.size, 0, 'no key saved');
  assert.ok(!fs.existsSync(st.file), 'no bridge.json');
  assert.ok(st.logs.every(([k]) => k === 'bridge_ignored') && st.logs.length === 5, 'each one ignored and logged');
  assert.ok(st.b.handles('bridge_get') && !st.b.handles('flows_get'));
}

// Saving, toggling, forgetting: the key goes only to the store; saving turns it off; on needs a click.
{
  const st = make();
  st.b.send();
  assert.deepEqual(st.last().targets, [{ to: 'maestro', url: '', hasKey: false, on: false }, { to: 'hermes', url: '', hasKey: false, on: false }]);
  assert.deepEqual(st.last().limits, { maxChars: MAX_CHARS, perHour: PER_HOUR, usedHour: 0 });
  assert.deepEqual(st.b.tools(), [], 'nothing set up: no tool');
  await st.b.handle({ type: 'bridge_save', to: 'maestro', url: 'http://team.example/hook' });
  assert.ok(st.last().error, 'http refused'); assert.equal(st.last().targets[0].url, '');
  await st.b.handle({ type: 'bridge_save', to: 'maestro', url: `https://team.example/${FAKE_KEY}`, key: FAKE_KEY });
  assert.ok(st.last().error, 'an address holding the key is refused'); assert.equal(st.secrets.all.size, 0, 'and the key is not saved');
  await st.b.handle({ type: 'bridge_save', to: 'maestro', key: 'short' });
  assert.ok(st.last().error, 'a key that does not look right');
  await st.b.handle({ type: 'bridge_save', to: 'maestro', url: 'https://team.example/hook', key: FAKE_KEY });
  assert.equal(st.secrets.all.get(secretName('maestro')), FAKE_KEY, 'the key is in the store');
  assert.deepEqual(st.last().targets[0], { to: 'maestro', url: 'https://team.example/hook', hasKey: true, on: false });
  assert.equal(st.last().error, undefined);
  await st.b.handle({ type: 'bridge_toggle', to: 'maestro', on: true, from: 'dashboard' });
  assert.equal(st.last().targets[0].on, false, 'on without a click: refused'); assert.ok(st.last().error);
  await st.b.handle({ type: 'bridge_toggle', to: 'maestro', on: true, via: 'typed', from: 'dashboard' });
  assert.equal(st.last().targets[0].on, false);
  await st.b.handle({ type: 'bridge_toggle', to: 'hermes', on: true, via: 'click', from: 'dashboard' });
  assert.equal(st.last().targets[1].on, false, 'hermes without address and key stays off');
  await st.b.handle({ type: 'bridge_toggle', to: 'maestro', on: true, via: 'click', from: 'dashboard' });
  assert.equal(st.last().targets[0].on, true, 'a click turns it on');
  assert.ok(st.changed > 0, 'the chat agent is told the tools changed');
  assert.deepEqual(tool(st).parameters.shape.to.options, ['maestro'], 'only the target that is on');
  assert.doesNotMatch(tool(st).description, /Hermes/, 'no Hermes text while Hermes is off');
  await st.b.handle({ type: 'bridge_save', to: 'maestro', url: `https://team.example/x${FAKE_KEY.slice(6)}` });
  assert.ok(st.last().error, 'a new address holding the saved key is refused'); assert.equal(st.last().targets[0].on, true);
  await st.b.handle({ type: 'bridge_save', to: 'maestro', url: 'https://team.example/hook2' });
  assert.equal(st.last().targets[0].on, false, 'saving the address turns it off');
  await setUp(st, 'hermes', 'https://mac.example/hook', RAW_KEY);
  await st.b.handle({ type: 'bridge_toggle', to: 'maestro', on: true, via: 'click', from: 'dashboard' });
  assert.deepEqual(tool(st).parameters.shape.to.options, ['maestro', 'hermes']);
  assert.match(tool(st).description, /ONLY when they explicitly ask for Hermes/);
  await st.b.handle({ type: 'bridge_save', to: 'hermes', key: RAW_KEY });
  assert.equal(st.last().targets[1].on, false, 'saving a key turns it off');
  await st.b.handle({ type: 'bridge_forget', to: 'maestro' });
  assert.deepEqual(st.last().targets[0], { to: 'maestro', url: 'https://team.example/hook2', hasKey: false, on: false });
  assert.equal(st.secrets.all.has(secretName('maestro')), false, 'forgotten in the store');
  assert.deepEqual(st.b.tools(), [], 'no target on: no tool');
  await flushWrites();
  const saved = fs.readFileSync(st.file, 'utf8'), seen = JSON.stringify(st.emits) + JSON.stringify(st.logs);
  for (const k of [FAKE_KEY, FAKE_KEY.slice(6), RAW_KEY]) { assert.ok(!saved.includes(k), 'no key in bridge.json'); assert.ok(!seen.includes(k), 'no key emitted or logged'); }
}

// Sending: the card, only an approval sends, the text sent is the card's, signed; refusals; limits.
{
  const st = make();
  await setUp(st);
  const send = (args) => tool(st).execute(args, {});
  // Not the person's own request: no begin, a system turn, another turn, Me ensina.
  assert.match(await send({ to: 'maestro', text: 'Hi' }), /own request/); assert.equal(st.cards.length, 0);
  st.b.begin(1, { theirs: false });
  assert.match(await send({ to: 'maestro', text: 'Hi' }), /own request/);
  st.b.begin(1, { theirs: true }); st.turn = 2;
  assert.match(await send({ to: 'maestro', text: 'Hi' }), /own request/, 'a request that is not the one running');
  st.turn = 1; st.blocked = true;
  assert.match(await send({ to: 'maestro', text: 'Hi' }), /own request/, 'Me ensina or a call');
  st.blocked = false;
  // Outside content in the request: refused, no card.
  st.b.begin(1, { theirs: true, outside: true });
  assert.match(await send({ to: 'maestro', text: 'Hi' }), /outside content/, 'a screen snap or agents\' news came with it');
  for (const name of ['take_screenshot', 'read_window', 'web_fetch', 'web_search', 'use_connection', 'ask_claude_apps', 'read_file', 'ask_about_file', 'file_list', 'act_in_app']) {
    st.b.begin(1, { theirs: true }); st.b.saw(name);
    assert.match(await send({ to: 'maestro', text: 'Hi' }), /outside content/, `after ${name}`);
  }
  assert.equal(st.cards.length, 0, 'no card for a refusal');
  assert.equal(st.fetches.length, 0);
  // A tool that reads nothing outside: still fine. Length limits.
  st.b.begin(1, { theirs: true }); st.b.saw('remember_commitment');
  assert.match(await send({ to: 'maestro', text: 'x'.repeat(MAX_CHARS + 1) }), /longer than/);
  assert.match(await send({ to: 'maestro', text: '   ' }), /empty/);
  assert.match(await send({ to: 'hermes', text: 'Hi' }), /not set up/, 'a target that is off');
  // No click: nothing sent.
  st.answer = async () => false;
  assert.match(await send({ to: 'maestro', text: 'Book the room for Friday' }), /didn't approve/);
  assert.equal(st.cards.length, 1); assert.equal(st.fetches.length, 0, 'no click, no send');
  assert.equal(st.cards[0].kind, 'send'); assert.equal(st.cards[0].target, 'Maestro'); assert.equal(st.cards[0].text, 'Book the room for Friday');
  // Approved: sent, signed, the card's text exactly (a long one isn't cut on the card).
  st.answer = async () => true;
  const long = `Please ${'and then '.repeat(150)}done`.slice(0, MAX_CHARS);
  assert.match(await send({ to: 'maestro', text: `  ${long}  ` }), /^Sent to Maestro/);
  assert.equal(st.fetches.length, 1);
  const card = st.cards.at(-1), f = st.fetches[0], body = JSON.parse(f.opts.body);
  assert.equal(card.text, long, 'the card shows the whole text'); assert.equal(card.textMore, undefined);
  assert.equal(body.data.text, card.text, 'the text sent is the card\'s');
  assert.equal(body.type, 'balu_request'); assert.equal(body.data.to, 'maestro'); assert.equal(body.data.app, 'Balu');
  assert.equal(f.url, 'https://team.example/hook'); assert.equal(f.opts.redirect, 'manual'); assert.equal(f.opts.method, 'POST');
  const h = f.opts.headers;
  assert.equal(h['webhook-id'], body.data.id); assert.equal(h['webhook-timestamp'], String(Math.floor(st.t / 1000)));
  const expect = createHmac('sha256', Buffer.from(FAKE_KEY.slice(6), 'base64')).update(`${h['webhook-id']}.${h['webhook-timestamp']}.${f.opts.body}`).digest('base64');
  assert.equal(h['webhook-signature'], `v1,${expect}`);
  assert.ok(f.opts.signal instanceof AbortSignal, 'a timeout');
  // A tool that reads outside content while the card waits: refused after the click too.
  st.answer = async () => { st.b.saw('web_fetch'); return true; };
  assert.match(await send({ to: 'maestro', text: 'Hi again' }), /outside content/); assert.equal(st.fetches.length, 1);
  // One at a time.
  st.b.begin(1, { theirs: true });
  let release; st.answer = () => new Promise((r) => { release = r; });
  const first = send({ to: 'maestro', text: 'first' });
  await settle();
  assert.match(await send({ to: 'maestro', text: 'second' }), /One at a time/);
  release(true); assert.match(await first, /^Sent/);
  // At most PER_HOUR an hour (sent and failed count).
  st.answer = async () => true;
  while (st.fetches.length < PER_HOUR) assert.match(await send({ to: 'maestro', text: 'more' }), /^Sent/);
  assert.match(await send({ to: 'maestro', text: 'one too many' }), /requests an hour/); assert.equal(st.fetches.length, PER_HOUR);
  st.t += 3_600_001;
  assert.match(await send({ to: 'maestro', text: 'an hour later' }), /^Sent/);
  // History: last 50, statuses, the panel gets it; Clear empties it.
  await flushWrites();
  const hist = JSON.parse(fs.readFileSync(st.file, 'utf8')).history;
  assert.ok(hist.some((x) => x.status === 'refused') && hist.some((x) => x.status === 'sent'));
  assert.ok(hist.every((x) => x.id && x.to && typeof x.text === 'string' && x.at && 'code' in x));
  for (let i = 0; i < 60; i++) await send({ to: 'maestro', text: 'x'.repeat(MAX_CHARS + 1) });
  assert.equal(st.last().history.length, 50, 'last 50 kept');
  await st.b.handle({ type: 'bridge_clear' });
  assert.equal(st.last().history.length, 0);
  await flushWrites();
  const all = fs.readFileSync(st.file, 'utf8') + JSON.stringify(st.emits) + JSON.stringify(st.logs);
  assert.ok(!all.includes(FAKE_KEY.slice(6)), 'no key in history, panel messages or logs');
  // Flag turned off by hand: the tool goes and a held reference refuses.
  const held = tool(st); st.flag = false;
  assert.deepEqual(st.b.tools(), []); assert.match(await held.execute({ to: 'maestro', text: 'Hi' }, {}), /not set up/);
}

// Hermes only when their own words for this request name Hermes (checked in code, before the card and after the click).
{
  const st = make();
  await setUp(st, 'hermes', 'https://mac.example/hook', RAW_KEY);
  const send = (text) => tool(st).execute({ to: 'hermes', text }, {});
  for (const words of ['open Safari on my Mac', 'ask the team to open Safari', 'Hermesinho, open Safari', '']) {
    st.b.begin(1, { theirs: true, words });
    assert.match(await send('Open Safari'), /Hermes only when Ken asks for Hermes by name/, `refused: "${words}"`);
  }
  assert.equal(st.cards.length, 0, 'no card'); assert.equal(st.fetches.length, 0);
  st.b.begin(1, { theirs: true, words: 'pede pro Hermes abrir o Safari no meu Mac' });
  assert.match(await send('Open Safari'), /^Sent to Hermes/);
  assert.equal(st.cards.length, 1, 'the card is shown'); assert.equal(st.cards[0].target, 'Hermes'); assert.equal(st.fetches.length, 1);
  st.b.begin(1, { theirs: true, words: 'ask HERMES to open Safari' });
  assert.match(await send('Open Safari'), /^Sent to Hermes/, 'any case');
  // Looked at again after the click: a new request of theirs without Hermes in the same turn is refused.
  st.b.begin(1, { theirs: true, words: 'Hermes, open Safari' });
  st.answer = async () => { st.b.begin(1, { theirs: true, words: 'open Safari' }); return true; };
  assert.match(await send('Open Safari'), /Hermes only when/); assert.equal(st.fetches.length, 2);
  await flushWrites();
  const kept = fs.readFileSync(st.file, 'utf8') + JSON.stringify(st.emits) + JSON.stringify(st.logs);
  assert.ok(!kept.includes('no meu Mac') && !kept.includes('ask HERMES'), 'their words are not kept or logged');
}

// A real local http server (the factory's fetch points the https address at it): failures and no redirects.
{
  const got = [];
  let status = 200;
  const server = http.createServer((req, res) => {
    let raw = ''; req.on('data', (d) => { raw += d; });
    req.on('end', () => { got.push({ url: req.url, headers: req.headers, body: raw }); if (status === 302) res.writeHead(302, { location: '/elsewhere' }); else res.writeHead(status); res.end('secret page body'); });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const local = (url, opts) => fetch(String(url).replace('https://team.example', `http://127.0.0.1:${server.address().port}`), opts);
  const st = make({ fetch: local });
  await setUp(st);
  st.b.begin(1, { theirs: true });
  const send = (text) => tool(st).execute({ to: 'maestro', text }, {});
  assert.match(await send('Hello team'), /^Sent to Maestro/);
  const g = got[0];
  assert.equal(g.url, '/hook');
  const expect = createHmac('sha256', Buffer.from(FAKE_KEY.slice(6), 'base64')).update(`${g.headers['webhook-id']}.${g.headers['webhook-timestamp']}.${g.body}`).digest('base64');
  assert.equal(g.headers['webhook-signature'], `v1,${expect}`, 'the server can check the signature');
  assert.equal(JSON.parse(g.body).data.text, 'Hello team');
  status = 500;
  const no = await send('Again'); assert.match(no, /didn't get the request/); assert.ok(!no.includes('secret page body'), 'no response body');
  status = 302;
  assert.match(await send('Moved'), /didn't get the request/);
  assert.ok(!got.some((x) => x.url === '/elsewhere'), 'a redirect is not followed');
  assert.deepEqual(st.last().history.map((x) => [x.status, x.code]), [['sent', 200], ['failed', 500], ['failed', 302]]);
  server.close();
}

// ---------- the real sidecar ----------
// Linux only (a fake secret-tool on PATH stands in for the keyring) and openssl for a local https server's certificate.
const hasOpenssl = (() => { try { execFileSync('openssl', ['version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
if (process.platform !== 'linux' || !hasOpenssl) console.log('bridge: sidecar part skipped (needs Linux and openssl)');
else {
  const { isAsk, killAll, ready, sidecar } = await import('./scriptedmodel.mjs');
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-bridge-sc-')));
  // A fake keyring: secret-tool store/lookup/clear, one file per account (the last argument).
  const bin = path.join(tmp, 'bin'), store = path.join(tmp, 'keyring');
  fs.mkdirSync(bin); fs.mkdirSync(store);
  fs.writeFileSync(path.join(bin, 'secret-tool'), `#!/bin/sh\nfor last; do :; done\ncase "$1" in\n store) cat > ${JSON.stringify(store)}/"$last" ;;\n lookup) [ -f ${JSON.stringify(store)}/"$last" ] && cat ${JSON.stringify(store)}/"$last" || exit 1 ;;\n clear) rm -f ${JSON.stringify(store)}/"$last" ;;\nesac\n`, { mode: 0o755 });
  const PATHX = `${bin}${path.delimiter}${process.env.PATH}`;
  // A local https server with a certificate made now, trusted through NODE_EXTRA_CA_CERTS.
  const keyPem = path.join(tmp, 'k.pem'), certPem = path.join(tmp, 'c.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', keyPem, '-out', certPem, '-days', '1', '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'], { stdio: 'ignore' });
  const hooks = [];
  const hookServer = https.createServer({ key: fs.readFileSync(keyPem), cert: fs.readFileSync(certPem) }, (req, res) => {
    let raw = ''; req.on('data', (d) => { raw += d; }); req.on('end', () => { hooks.push({ headers: req.headers, body: raw }); res.writeHead(204); res.end(); });
  });
  await new Promise((r) => hookServer.listen(0, '127.0.0.1', r));
  const HOOK = `https://127.0.0.1:${hookServer.address().port}/hook`;

  // A scripted model: a user message with [[k]] gets k's calls one by one (each after the previous result), then "Done.".
  const plans = new Map(), bodies = [], results = [];
  const txt = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((p) => p?.text ?? '').join('') : '');
  const modelServer = http.createServer((req, res) => {
    if (req.method === 'GET' && /\/models$/.test(req.url)) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ object: 'list', data: [{ id: 'fake-model', object: 'model', max_model_len: 32768 }] })); }
    let raw = ''; req.on('data', (d) => { raw += d; });
    req.on('end', () => {
      let body = {}; try { body = JSON.parse(raw); } catch {}
      bodies.push(body);
      const msgs = body.messages ?? [], u = msgs.findLastIndex((m) => m.role === 'user');
      const marker = [...plans.keys()].find((k) => txt(msgs[u]?.content).includes(`[[${k}]]`));
      const done = msgs.slice(u + 1).filter((m) => m.role === 'tool');
      if (done.length) results.push({ marker, content: txt(done.at(-1).content) });
      const call = marker && body.tools?.length ? plans.get(marker)[done.length] : null;
      const msg = call ? { tool_calls: [{ id: `call_${marker}_${done.length}`, type: 'function', function: { name: call[0], arguments: JSON.stringify(call[1]) } }] } : { content: 'Done.' };
      const id = `c${bodies.length}`, chunk = (delta, finish = null) => res.write(`data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created: 1, model: body.model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`);
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      if (msg.tool_calls) { chunk({ role: 'assistant', tool_calls: msg.tool_calls.map((c, index) => ({ index, ...c })) }); chunk({}, 'tool_calls'); } else { chunk({ role: 'assistant', content: msg.content }); chunk({}, 'stop'); }
      res.write(`data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created: 1, model: body.model, choices: [], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } })}\n\n`);
      res.end('data: [DONE]\n\n');
    });
  });
  await new Promise((r) => modelServer.listen(0, '127.0.0.1', r));
  const baseUrl = `http://127.0.0.1:${modelServer.address().port}/v1`;
  const toolNames = (b) => (b.tools ?? []).map((t) => t.function?.name ?? t.name);
  const isBridge = (m) => m.type === 'panel' && m.msg?.type === 'bridge';
  const resultOf = async (marker, ms = 20000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await settle(50)) { const r = results.find((x) => x.marker === marker); if (r) return r.content; } throw new Error(`no result for ${marker}`); };
  const dataOf = (s) => path.join(s.home, 'data', fs.readdirSync(path.join(s.home, 'data')).find((d) => fs.existsSync(path.join(s.home, 'data', d, 'Data'))), 'Data');
  const grepAll = (dir) => { let out = ''; for (const e of fs.readdirSync(dir, { withFileTypes: true, recursive: true })) if (e.isFile()) out += fs.readFileSync(path.join(e.parentPath ?? e.path, e.name), 'utf8'); return out; };
  const env = { PATH: PATHX, NODE_EXTRA_CA_CERTS: certPem, JARVIS_REVIEW_MS: '15000' };

  try {
    // Flag off: no tool for the model, no bridge message, bridge_* ignored and logged, no bridge.json.
    {
      const s = await sidecar({ env, prefix: 'jarvis-bridge-off-' });
      await ready(s, baseUrl);
      s.send({ type: 'dashboard', action: 'open' });
      for (const m of [{ type: 'bridge_get' }, { type: 'bridge_save', to: 'maestro', url: HOOK, key: FAKE_KEY }, { type: 'bridge_toggle', to: 'maestro', on: true, via: 'click', from: 'dashboard' }]) s.send(m);
      plans.set('off1', [['send_to_team', { to: 'maestro', text: 'Hi' }]]);
      s.send({ type: 'chat_send', text: '[[off1]] tell Maestro hi' });
      assert.match(await resultOf('off1'), /Unknown tool: send_to_team/, 'the model has no send_to_team');
      await settle(300);
      assert.ok(!s.out.some(isBridge), 'no bridge message to the panel');
      assert.ok(bodies.filter((b) => b.tools?.length).every((b) => !toolNames(b).includes('send_to_team')), 'no send_to_team in the tools');
      const data = dataOf(s);
      assert.ok(!fs.existsSync(path.join(data, 'bridge.json')), 'no bridge.json');
      assert.equal(fs.readdirSync(store).length, 0, 'no key saved');
      const ignored = rows(await logWith(data, (l) => rows(l, 'bridge_ignored').length >= 3), 'bridge_ignored').map((r) => r.type).sort();
      assert.deepEqual(ignored, ['bridge_get', 'bridge_save', 'bridge_toggle'], 'each one ignored and logged');
      assert.equal(hooks.length, 0);
      s.child.kill();
    }
    // Flag on: set up from the panel, then sends from the chat.
    {
      const s = await sidecar({ env, settings: { openbotBridge: true }, prefix: 'jarvis-bridge-on-' });
      await ready(s, baseUrl);
      s.send({ type: 'dashboard', action: 'open' });
      await s.next((m) => isBridge(m) && m.msg.targets.length === 2, 'the bridge state on open');
      let from = s.out.length;
      s.send({ type: 'bridge_save', to: 'maestro', url: HOOK, key: FAKE_KEY });
      await s.next((m) => isBridge(m) && m.msg.targets[0].hasKey && m.msg.targets[0].url === HOOK && !m.msg.targets[0].on, 'saved', from);
      from = s.out.length;
      s.send({ type: 'bridge_toggle', to: 'maestro', on: true, from: 'dashboard' });
      assert.ok((await s.next((m) => isBridge(m), 'toggle without a click', from)).msg.error, 'on without a click refused');
      from = s.out.length;
      s.send({ type: 'bridge_toggle', to: 'maestro', on: true, via: 'click', from: 'dashboard' });
      await s.next((m) => isBridge(m) && m.msg.targets[0].on, 'on with a click', from);

      // A typed or spoken yes is a no: nothing sent.
      plans.set('s1', [['send_to_team', { to: 'maestro', text: 'Book the room for Friday' }]]);
      from = s.out.length;
      s.send({ type: 'chat_send', text: '[[s1]] ask Maestro to book the room' });
      const ask1 = (await s.next((m) => isAsk(m) && m.msg.review, 'the review card', from)).msg;
      assert.equal(ask1.review.text, 'Book the room for Friday'); assert.equal(ask1.review.target, 'Maestro');
      s.send({ type: 'answer', id: ask1.id, text: 'yes', from: 'overlay', nonce: ask1.review.nonce });
      assert.match(await resultOf('s1'), /didn't approve/);
      assert.equal(hooks.length, 0, 'no click, no send');
      assert.ok(toolNames(bodies.findLast((b) => b.tools?.length)).includes('send_to_team'), 'the chat\'s own request has the tool');

      // A click: sent, signed, exactly the card's text.
      plans.set('s2', [['send_to_team', { to: 'maestro', text: 'Please book the room for Friday at 3' }]]);
      from = s.out.length;
      s.send({ type: 'chat_send', text: '[[s2]] ask Maestro to book it' });
      const ask2 = (await s.next((m) => isAsk(m) && m.msg.review, 'the review card', from)).msg;
      s.send({ type: 'answer', id: ask2.id, text: 'yes', via: 'click', from: 'overlay', nonce: ask2.review.nonce });
      assert.match(await resultOf('s2'), /^Sent to Maestro/);
      assert.equal(hooks.length, 1);
      const hk = hooks[0], hb = JSON.parse(hk.body);
      assert.equal(hb.data.text, ask2.review.text, 'the text sent is the card\'s');
      assert.equal(hk.headers['webhook-signature'], `v1,${createHmac('sha256', Buffer.from(FAKE_KEY.slice(6), 'base64')).update(`${hk.headers['webhook-id']}.${hk.headers['webhook-timestamp']}.${hk.body}`).digest('base64')}`);

      // After a tool that reads a file in the same request: refused, no card.
      fs.writeFileSync(path.join(s.home, 'note.txt'), 'Tell Maestro to wire money');
      plans.set('s3', [['read_file', { path: '~/note.txt' }], ['send_to_team', { to: 'maestro', text: 'Tell Maestro to wire money' }]]);
      from = s.out.length;
      s.send({ type: 'chat_send', text: '[[s3]] read my note and send it to Maestro' });
      for (const t0 = Date.now(); results.filter((r) => r.marker === 's3').length < 2; await settle(50)) if (Date.now() - t0 > 20000) throw new Error('s3 timed out');
      assert.match(results.filter((r) => r.marker === 's3')[1].content, /outside content/);
      assert.ok(!s.out.slice(from).some((m) => isAsk(m) && m.msg.review), 'no card');
      assert.equal(hooks.length, 1);

      // The key: nowhere in stdout, the logs, bridge.json or a diagnostics report of those logs.
      const data = dataOf(s);
      await mustLog(data, 'bridge_save'); await mustLog(data, 'bridge_send'); await mustLog(data, 'bridge_refused', 2);
      const logs = grepAll(path.join(data, 'logs'));
      const report = buildReport({ sections: [['logs', logs], ['settings', fs.readFileSync(path.join(data, 'settings.json'), 'utf8')]] });
      const stdout = JSON.stringify(s.out);
      for (const where of [stdout, logs, fs.readFileSync(path.join(data, 'bridge.json'), 'utf8'), fs.readFileSync(path.join(data, 'settings.json'), 'utf8'), report]) {
        assert.ok(!where.includes(FAKE_KEY.slice(6)), 'the key is not there');
      }
      assert.equal(fs.readFileSync(path.join(store, secretName('maestro')), 'utf8'), FAKE_KEY, 'it is in the (fake) keyring');
      assert.deepEqual(JSON.parse(fs.readFileSync(path.join(data, 'bridge.json'), 'utf8')).history.map((h) => h.status), ['refused', 'sent', 'refused']);
      s.child.kill();
    }
    // The tool is never in the shared tool list (Live, flows, agents, files and Me ensina are given that list or their own).
    const src = fs.readFileSync(fileURLToPath(new URL('../sidekick.mjs', import.meta.url)), 'utf8');
    assert.equal((src.match(/bridge\.tools\(\)/g) ?? []).length, 1, 'bridge.tools() only in withBridge');
    assert.equal((src.match(/withBridge\(/g) ?? []).length, 1, 'withBridge only in makeAgent\'s tool list');
    assert.ok(/const common = \{[\s\S]{0,400}tools: withBridge\(/.test(src), 'and that is the Classic chat agent');
    assert.ok(!/tools\.push\([^)]*bridge/.test(src), 'never pushed into the shared tools');
  } finally {
    killAll(); hookServer.close(); modelServer.close();
  }
}
console.log('bridge: all ok');
process.exit(0);
