// Security review B (privacy): F1 (a conversation reopened from the History carries no file or app content to a model
// that isn't Claude on the subscription), U1 (the memory pass never learns from that carry), F2 (the app's folders
// and agent files are private), F3 (the sign-in folder is private), U2 (diagnostics mask Composio and Fish Audio keys),
// and the Skip Allow texts. The real sidekick.mjs over stdin with a fake local model (it records every request).
// No network. Run: JARVIS_LANG=en HOME=$(mktemp -d) node test/secrev-privacy.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EventEmitter } from 'node:events';
import { APP_FOLDER } from '../identity.mjs';
import { KEPT_OFF } from '../livebrain.mjs';
import { CARRY_CLOSE, CARRY_OPEN, carryText, createHistory, swapCarry } from '../history.mjs';
import { buildReport, redact } from '../diagnostics.mjs';
import { openAuth } from '../providers.mjs';
import { createAgents } from '../agents.mjs';
import { checkLink, checkOpen, checkRead, checkWrite } from '../safety.mjs';
import { MODEL } from '../voicemodel.mjs';
import { isDone, killAll, ready } from './scriptedmodel.mjs';

const UNIX = process.platform !== 'win32';
const modeOf = (p) => fs.statSync(p).mode & 0o777;
const until = async (ok, what, ms = 20000) => { for (const t0 = Date.now(); !ok();) { if (Date.now() - t0 > ms) throw new Error(`timed out: ${what}`); await new Promise((r) => setTimeout(r, 50)); } };

// ---------- F1: the carry, per entry ----------
const conv = {
  messages: [
    { role: 'user', text: 'PUB-USER-1 what does my contract say?', private: false },
    { role: 'assistant', text: 'FILE-CANARY the contract ends in May', private: true }, // a reply after ask_about_file
    { role: 'user', text: 'About contrato.pdf: FILEQ-CANARY the fine?', private: true }, // a Files-page question
    { role: 'assistant', text: 'APP-CANARY your last e-mail says hi', private: true }, // Claude's app answer (showAnswer)
    { role: 'assistant', text: 'PUB-REPLY-1 anything else?', private: false },
    { role: 'action', text: 'Opened Safari', action: { what: 'Opened Safari', app: 'Mac', result: 'ok' } },
  ],
};
{
  const off = carryText(conv, { user: 'Ken', assistant: 'Balu', keptOff: KEPT_OFF });
  for (const c of ['FILE-CANARY', 'FILEQ-CANARY', 'APP-CANARY']) assert.ok(!off.includes(c), `not Claude on the subscription: no ${c}`);
  assert.ok(off.includes('Ken: PUB-USER-1') && off.includes('Balu: PUB-REPLY-1') && off.includes('Opened Safari'));
  assert.ok(off.includes(`Balu: ${KEPT_OFF}`), 'a private entry is marked as kept off');
  const all = carryText(conv, { user: 'Ken', assistant: 'Balu', keepPrivate: true, keptOff: KEPT_OFF });
  for (const c of ['FILE-CANARY', 'FILEQ-CANARY', 'APP-CANARY', 'PUB-USER-1']) assert.ok(all.includes(c), `Claude on the subscription: ${c} may go`);
  // Older entries (before the tag): every reply is treated as private, and so is a Files-page question.
  const old = { messages: [{ role: 'user', text: 'OLD-USER-1 hi' }, { role: 'assistant', text: 'OLD-REPLY-CANARY' }, { role: 'user', text: 'About x.pdf: OLD-FILEQ-CANARY' }] };
  const o = carryText(old, { user: 'Ken', assistant: 'Balu', keptOff: KEPT_OFF });
  assert.ok(o.includes('OLD-USER-1') && !o.includes('OLD-REPLY-CANARY') && !o.includes('OLD-FILEQ-CANARY'), o);
}
{ // The carried block can be found again: swapped for the safe one, or taken out (the learner).
  const t = `${CARRY_OPEN}Ken: secret${CARRY_CLOSE}[Mon 10:00] my question`;
  assert.equal(swapCarry(t), '[Mon 10:00] my question');
  assert.equal(swapCarry(t, 'X'), 'X[Mon 10:00] my question');
  assert.equal(swapCarry('no carry here'), 'no carry here');
  // One sent before the close marker existed: up to the last ")\n\n".
  assert.equal(swapCarry(`${CARRY_OPEN}Ken: old secret)\n\n[Mon] q`), '[Mon] q');
}
{ // The History keeps the tag (a boolean only), never on an action card.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'secrev-hist-'));
  const h = createHistory({ dir });
  const id = h.start({});
  assert.equal(h.append(id, { role: 'assistant', text: 'x', private: true }).private, true);
  assert.equal(h.append(id, { role: 'user', text: 'y', private: false }).private, false);
  assert.equal('private' in h.append(id, { role: 'user', text: 'z' }), false);
  assert.equal(createHistory({ dir }).get(id).messages[0].private, true, 'kept on disk');
}

// ---------- U2: diagnostics ----------
{
  assert.equal(redact('composio said ak_9f8e7d6c5b4a3928170 bad', { home: '', user: '' }), 'composio said <key> bad');
  const fish = 'f1sh0a8b9c7d6e5f4a3b2c1d0e9f8a7b';
  assert.equal(redact(`fish failed for ${fish}`, { home: '', user: '', known: [fish] }), 'fish failed for <key>');
  assert.ok(!buildReport({ sections: [['Log', `x ${fish} y`]] }, { home: '', user: '', known: [fish, null, ''] }).includes(fish));
}

// ---------- F3: the sign-in folder ----------
if (UNIX) {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'secrev-auth-')), '.balu-daludi');
  fs.mkdirSync(dir, { mode: 0o755 }); fs.chmodSync(dir, 0o755);
  openAuth(path.join(dir, 'auth.json'));
  assert.equal(modeOf(dir), 0o700, 'an existing sign-in folder is made private');
  const fresh = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'secrev-auth-')), 'new', '.balu-daludi');
  openAuth(path.join(fresh, 'auth.json'));
  assert.equal(modeOf(fresh), 0o700, 'a new one too');
}

// ---------- F2: agent files ----------
if (UNIX) {
  const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'secrev-agents-')));
  const root = path.join(home, 'Balu');
  const children = [];
  const fork = () => { const c = new EventEmitter(); Object.assign(c, { sent: [], connected: true, send(m) { c.sent.push(m); }, kill() {} }); children.push(c); return c; };
  const config = { model: async () => ({ provider: 'anthropic', model: 'm1', route: 'api' }), creds: async () => ({}), allowActions: () => true, image: () => ({ type: 'image', mediaType: 'image/png', data: Buffer.from('png').toString('base64') }), open: async () => {}, reveal: async () => {} };
  fs.writeFileSync(path.join(home, 'logo.png'), 'img'); fs.chmodSync(path.join(home, 'logo.png'), 0o644);
  const openRule = (p, h, o) => checkOpen(String(p).replace(home, '/Users/ken'), '/Users/ken', o);
  const mgr = createAgents({ fork, ui: () => {}, config, root, userName: 'Ken', runner: '/x/agentrun.mjs', safety: { checkRead, checkWrite, checkOpen: openRule, checkLink }, home, now: () => 1 });
  const a = await mgr.start({ type: 'maker', title: 'Private', brief: 'Make it.', inputs: ['snap', '~/logo.png'] });
  for (const d of [path.join(root, 'Agents'), a.dir, ...['files', 'work', 'inputs'].map((s) => path.join(a.dir, s))]) assert.equal(modeOf(d), 0o700, d);
  const snap = fs.readdirSync(path.join(a.dir, 'inputs')).find((n) => n.startsWith('snap-'));
  assert.equal(modeOf(path.join(a.dir, 'inputs', snap)), 0o600, 'the screenshot');
  assert.equal(modeOf(path.join(a.dir, 'inputs', 'logo.png')), 0o600, 'a copied input');
  assert.equal(modeOf(path.join(a.dir, '.agent.json')), 0o600, 'the task');
  children[0].emit('close', 1, null);
  await until(() => fs.existsSync(path.join(a.dir, 'history.md')) && fs.existsSync(path.join(root, 'Agents', 'index.md')), 'the record');
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(modeOf(path.join(a.dir, 'history.md')), 0o600);
  assert.equal(modeOf(path.join(root, 'Agents', 'index.md')), 0o600);
}

// ---------- item 6: the Skip Allow texts say what it does now ----------
{
  const side = fs.readFileSync(new URL('../sidekick.mjs', import.meta.url), 'utf8');
  assert.ok(!/go ahead automatically/.test(side), 'the prompt line');
  assert.ok(!/go ahead without asking/.test(side), 'the menu line');
  const panel = fs.readFileSync(new URL('../../../panel/panel.js', import.meta.url), 'utf8');
  assert.match(panel, /toggle\(\$t\('Skip Allow prompts'\), \$t\('I do simple steps without asking\. Sending, paying and deleting still need your click\.'\)/, 'the option says what still asks');
}

// ---------- the real sidecar: F1 end to end, U1, F2 at startup ----------
const bodies = [], kids = [];
const server = http.createServer((req, res) => {
  if (req.method === 'GET' && /\/models$/.test(req.url)) {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ object: 'list', data: [{ id: 'fake-model', object: 'model', max_model_len: 32768 }] }));
  }
  let raw = '';
  req.on('data', (d) => { raw += d; });
  req.on('end', () => {
    let body = {}; try { body = JSON.parse(raw); } catch {}
    bodies.push(raw);
    const id = `c${bodies.length}`;
    if (!body.stream) {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ id, object: 'chat.completion', created: 1, model: body.model, choices: [{ index: 0, message: { role: 'assistant', content: '{"facts": []}' }, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }));
    }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const chunk = (delta, finish = null) => res.write(`data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created: 1, model: body.model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`);
    chunk({ role: 'assistant', content: /memory|remember/i.test(raw) && !/NEWQ-/.test(body.messages?.at(-1)?.content ?? '') ? '{"facts": []}' : 'Okay.' });
    chunk({}, 'stop');
    res.write(`data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created: 1, model: body.model, choices: [], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } })}\n\n`);
    res.end('data: [DONE]\n\n');
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
try {
  // The History before it starts: one tagged conversation, one from before the tag; neither's model session is on disk.
  const pre = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'secrev-pre-')));
  const histDir = path.join(pre, 'history');
  const h = createHistory({ dir: histDir });
  const tagged = h.start({ sessionId: '20240101-000000-aaaaaa' });
  for (const m of conv.messages) h.append(tagged, m);
  const old = h.start({ sessionId: '20240101-000000-bbbbbb' });
  for (const m of [{ role: 'user', text: 'OLD-USER-1 hi' }, { role: 'assistant', text: 'OLD-REPLY-CANARY' }, { role: 'user', text: 'About x.pdf: OLD-FILEQ-CANARY' }]) h.append(old, m);
  // Strip the tag from the old one's file, as an older app wrote it.
  { const f = path.join(histDir, `${old}.json`), c = JSON.parse(fs.readFileSync(f, 'utf8')); for (const m of c.messages) delete m.private; fs.writeFileSync(f, JSON.stringify(c)); }

  // The home as the shell leaves it before the sidecar is up (folders world-readable: F2), with that History in it.
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'secrev-privacy-')));
  const r2 = path.join(home, 'data', APP_FOLDER), data2 = path.join(r2, 'Data');
  fs.mkdirSync(data2, { recursive: true });
  fs.writeFileSync(path.join(data2, 'settings.json'), JSON.stringify({ onboarded: true, setupVersion: 99, introDone: true, appLang: 'en' }));
  const mdir = path.join(data2, 'models', MODEL.id);
  fs.mkdirSync(mdir, { recursive: true });
  for (const f of MODEL.files) { const fd = fs.openSync(path.join(mdir, f.name), 'w'); fs.ftruncateSync(fd, f.size); fs.closeSync(fd); }
  fs.writeFileSync(path.join(mdir, 'ready.json'), JSON.stringify({ id: MODEL.id }));
  fs.cpSync(histDir, path.join(data2, 'history'), { recursive: true });
  fs.mkdirSync(path.join(r2, 'Agents'), { recursive: true });
  fs.mkdirSync(path.join(home, '.balu-daludi'), { recursive: true });
  if (UNIX) for (const d of [r2, data2, path.join(r2, 'Agents'), path.join(home, '.balu-daludi')]) fs.chmodSync(d, 0o755);
  const s2 = { home };
  const run = await sidecarIn(home);
  await ready(run, `http://127.0.0.1:${server.address().port}/v1`);
  if (UNIX) {
    for (const d of [r2, path.join(r2, 'Data'), path.join(r2, 'Agents')]) assert.equal(modeOf(d), 0o700, `startup: ${d}`);
    assert.equal(modeOf(path.join(s2.home, '.balu-daludi')), 0o700, 'startup: the sign-in folder');
  }

  // F1: the tagged conversation reopened, then a question, on a model that isn't Claude on the subscription.
  run.send({ type: 'history_open', id: tagged });
  await run.next((m) => m.type === 'panel' && m.msg?.kind === 'history_open', 'history_open');
  let from = run.out.length;
  run.send({ type: 'chat_send', text: 'NEWQ-1 and then?' });
  await run.next(isDone, 'the reply', from);
  const asked = bodies.find((b) => b.includes('NEWQ-1'));
  assert.ok(asked, 'the request went out');
  assert.ok(asked.includes('PUB-USER-1') && asked.includes('PUB-REPLY-1'), 'the earlier conversation went along');
  for (const c of ['FILE-CANARY', 'FILEQ-CANARY', 'APP-CANARY']) assert.ok(!asked.includes(c), `no ${c} in the request`);

  // U1: leaving it (another conversation opened) runs its memory pass: what they said now, never the carried block.
  const n = bodies.length;
  run.send({ type: 'history_open', id: old });
  await until(() => bodies.slice(n).some((b) => b.includes('NEWQ-1')), 'the memory pass');
  const learned = bodies.slice(n).find((b) => b.includes('NEWQ-1'));
  assert.ok(!learned.includes('PUB-USER-1') && !learned.includes('PUB-REPLY-1'), 'nothing of the carry reaches the learner');
  for (const c of ['FILE-CANARY', 'FILEQ-CANARY', 'APP-CANARY']) assert.ok(!learned.includes(c));

  // The old conversation: its replies and its Files question stay off.
  from = run.out.length;
  run.send({ type: 'chat_send', text: 'NEWQ-2 go on' });
  await run.next(isDone, 'the second reply', from);
  const asked2 = bodies.find((b) => b.includes('NEWQ-2'));
  assert.ok(asked2.includes('OLD-USER-1'));
  assert.ok(!asked2.includes('OLD-REPLY-CANARY') && !asked2.includes('OLD-FILEQ-CANARY'), 'an untagged reply and Files question stay off');

  // New replies are tagged in the History.
  const c1 = JSON.parse(fs.readFileSync(path.join(r2, 'Data', 'history', `${tagged}.json`), 'utf8'));
  const reply = c1.messages.at(-1);
  assert.equal(reply.role, 'assistant'); assert.equal(reply.private, false, 'a reply with no file or app tool');
  console.log('secrev-privacy: ok');
} finally {
  killAll(); for (const c of kids) { try { c.kill(); } catch {} } server.closeAllConnections?.(); server.close();
}

// The sidecar on an existing home (sidecar() always makes a new one): the same spawn, pointed at `home`.
async function sidecarIn(home) {
  const { spawn } = await import('node:child_process');
  const env = { ...process.env, HOME: home, USERPROFILE: home, JARVIS_DATA_DIR: path.join(home, 'data'), JARVIS_LANG: 'en' };
  for (const k of Object.keys(env)) if (/_API_KEY$|^JARVIS_HANDS$|^JARVIS_AGENT$|^JARVIS_UPDATES$|^JARVIS_REVIEW_MS$|^LOCALAPPDATA$/.test(k)) delete env[k];
  const child = spawn(process.execPath, [fileURLToPath(new URL('../sidekick.mjs', import.meta.url))], { env, stdio: ['pipe', 'pipe', 'pipe'] });
  const out = [], waiters = [];
  let buf = '', err = '';
  child.stderr.on('data', (d) => { err += d; });
  child.stdout.on('data', (d) => {
    buf += d;
    for (let i; (i = buf.indexOf('\n')) >= 0;) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      let m; try { m = JSON.parse(line); } catch { continue; }
      out.push(m);
      for (const w of [...waiters]) if (w.pred(m)) { waiters.splice(waiters.indexOf(w), 1); w.res(m); }
    }
  });
  kids.push(child);
  const next = (pred, what, f = out.length, ms = 30000) => {
    const seen = out.slice(f).find(pred);
    if (seen) return Promise.resolve(seen);
    return new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error(`timed out waiting for ${what}\nstderr:\n${err.slice(-2000)}`)), ms);
      waiters.push({ pred, res: (m) => { clearTimeout(t); res(m); } });
    });
  };
  return { out, next, send: (m) => child.stdin.write(`${JSON.stringify(m)}\n`), child, home };
}
