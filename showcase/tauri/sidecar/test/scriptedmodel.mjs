// Shared by review.test.mjs and controlling.test.mjs (not a test itself): the real sidecar (sidekick.mjs) spawned
// with a temp HOME and driven over stdin like the shell, talking to a scripted "model": a fake OpenAI-style server on
// localhost that answers a user message carrying a marker like [[c1]] with the tool call queued for it, and any tool
// result with a short line (the result is kept for the test to read). No network.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_FOLDER } from '../identity.mjs';
import { MODEL } from '../voicemodel.mjs';
import { wholeRead } from './wholeread.mjs';

const SIDEKICK = fileURLToPath(new URL('../sidekick.mjs', import.meta.url));
export const settle = (ms) => new Promise((r) => setTimeout(r, ms));

const text = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((p) => p?.text ?? '').join('') : '');

/** The scripted model. calls: marker → {name, args, words?} (one tool call answers that marker, or a message with those
 *  words, once; args can be a list: several calls in one answer, the second one's id ends in ".2"); results: tool
 *  results seen. heard: the last message of every request without a tool result. */
export async function scriptedModel() {
  const calls = new Map(), results = [], used = new Set(), slow = new Map(), heard = [];
  let n = 0, facts = [];
  const reply = (res, body, msg) => {
    const id = `chatcmpl-${++n}`;
    if (!body.stream) {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ id, object: 'chat.completion', created: 1, model: body.model, choices: [{ index: 0, message: { role: 'assistant', content: msg.content ?? null, ...(msg.tool_calls ? { tool_calls: msg.tool_calls } : {}) }, finish_reason: msg.tool_calls ? 'tool_calls' : 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } }));
    }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const chunk = (delta, finish = null) => res.write(`data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created: 1, model: body.model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`);
    if (msg.tool_calls) {
      chunk({ role: 'assistant', tool_calls: msg.tool_calls.map((c, index) => ({ index, ...c })) });
      chunk({}, 'tool_calls');
    } else {
      chunk({ role: 'assistant', content: msg.content });
      chunk({}, 'stop');
    }
    res.write(`data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created: 1, model: body.model, choices: [], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } })}\n\n`);
    res.end('data: [DONE]\n\n');
  };
  // A reply written in two parts, the second one only when the test lets it go.
  const slowly = async (res, body, w) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const chunk = (delta, finish = null) => res.write(`data: ${JSON.stringify({ id: `chatcmpl-${++n}`, object: 'chat.completion.chunk', created: 1, model: body.model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`);
    chunk({ role: 'assistant', content: w.parts[0] }); await w.gate; chunk({ content: w.parts[1] }); chunk({}, 'stop');
    res.end('data: [DONE]\n\n');
  };
  const server = http.createServer((req, res) => {
    if (req.method === 'GET' && /\/models$/.test(req.url)) {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ object: 'list', data: [{ id: 'fake-model', object: 'model', max_model_len: 32768 }] }));
    }
    if (req.method === 'POST' && /chat\/completions$/.test(req.url)) {
      let raw = '';
      req.on('data', (d) => { raw += d; });
      req.on('end', () => {
        let body = {};
        try { body = JSON.parse(raw); } catch {}
        const msgs = body.messages ?? [], last = msgs[msgs.length - 1] ?? {};
        const call = (marker) => { const c = calls.get(marker); used.add(marker); return reply(res, body, { tool_calls: [c.args].flat().map((args, i) => ({ id: `call_${marker}${i ? `.${i + 1}` : ''}`, type: 'function', function: { name: c.name, arguments: JSON.stringify(args) } })) }); };
        if (last.role === 'tool') {
          for (const m of msgs.slice(msgs.findLastIndex((x) => x.role !== 'tool') + 1)) results.push({ id: m.tool_call_id, content: text(m.content) });
          const next = `${String(last.tool_call_id).slice('call_'.length)}>`; // "c1>": the call right after c1's result
          return calls.has(next) && !used.has(next) ? call(next) : reply(res, body, { content: 'Done.' });
        }
        const said = text(last.content);
        if (msgs.some((m) => /pick out what to remember about/.test(text(m.content)))) return reply(res, body, { content: JSON.stringify({ facts: facts.shift() ?? [] }) }); // the memory pass (brain.mjs)
        heard.push(said);
        const s = [...slow.keys()].find((k) => said.includes(`[[${k}]]`));
        if (s) return slowly(res, body, slow.get(s));
        const marker = [...calls.keys()].find((k) => !used.has(k) && said.includes(calls.get(k).words ?? `[[${k}]]`));
        if (marker && body.tools?.length) return call(marker);
        return reply(res, body, { content: 'Okay.' });
      });
      return;
    }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    baseUrl: `http://127.0.0.1:${server.address().port}/v1`, results, heard,
    /** What the next memory pass learns: [{ text, replaces? }]. */
    learns: (list) => facts.push(list),
    /** The answer to a message with that marker comes in two parts; → lets the second one go. */
    slow: (marker, ...parts) => { let go; slow.set(marker, { parts, gate: new Promise((r) => { go = r; }) }); return go; },
    queue: (marker, name, args, words) => calls.set(marker, { name, args, words }),
    resultFor: (marker) => results.find((r) => r.id === `call_${marker}`)?.content,
    close: () => { server.closeAllConnections?.(); server.close(); },
  };
}

/** A fake hands helper (.mjs, runs on this Node): logs each call; 'act' answers for one WhatsApp window, and hangs while
 *  the plan types the word "hang" (so a test can stop it mid-step; hungPid() is that helper's process). */
export function fakeHands(dir) {
  const log = path.join(dir, 'hands.jsonl'), file = path.join(dir, 'hands.mjs');
  fs.writeFileSync(file, `import fs from 'node:fs'; const a = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(a) + '\\n');
const win = { id: 7, app: 'WhatsApp', title: 'Ana', bounds: [0, 0, 800, 600] };
let value = ''; // what the message box has, after the acts so far
for (const c of fs.readFileSync(${JSON.stringify(log)}, 'utf8').trim().split('\\n').map((l) => JSON.parse(l)).filter((c) => c[0] === 'act')) for (const s of JSON.parse(c[1]).steps) value = s.field === 'Search' ? value : s.do === 'fill' ? s.text : s.do === 'type' ? value + s.text : s.do === 'click_text' && s.text === 'Send' ? '' : value;
const controls = [{ id: 1, role: 'button', label: 'Send', bounds: [730, 540, 60, 24] }, { id: 2, role: 'text area', label: 'Message', ...(value ? { value } : {}), bounds: [220, 540, 500, 40], focused: true }, { id: 3, role: 'button', label: 'Ana', bounds: [10, 200, 180, 24] }, { id: 4, role: 'button', label: 'Ana', bounds: [230, 12, 80, 20] }]; // Ana's row in the list of chats, and her name at the open chat's top
let o = { ok: true, window: win };
if (a[0] === 'act') {
  const p = JSON.parse(a[1]);
  if (p.steps.some((s) => /hang/.test(s.text ?? ''))) { fs.writeFileSync(${JSON.stringify(log)} + '.hung', String(process.pid)); process.stderr.write('@' + JSON.stringify({ ev: 'step', bounds: [10, 10, 50, 20] }) + '\\n'); await new Promise((r) => setTimeout(r, 60000)); }
  o = { ok: true, done: p.steps.map((s) => s.do), window: win, controls, texts: ['Ana'] };
}
if (a[0] === 'ui') o = { ok: true, window: win, controls, texts: ['Ana'] };
if (a[0] === 'windows') o = { ok: true, windows: [{ id: 7, app: 'WhatsApp', title: 'Ana', frontApp: true }] };
if (a[0] === 'front') o = { ok: true, app: win.app, title: win.title };
const wholeRead = ${wholeRead};
console.log(JSON.stringify(wholeRead(a, o)));
`);
  return { file, hungPid: () => (fs.existsSync(`${log}.hung`) ? +fs.readFileSync(`${log}.hung`, 'utf8') : 0), calls: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []) };
}

const procs = [];
export const killAll = () => { for (const p of procs) { try { p.kill(); } catch {} } };

/** The real sidecar, in a fresh home: its messages (out), a waiter (next), stdin (send), and its home folder. */
export async function sidecar({ settings = {}, env: more = {}, prefix = 'jarvis-review-' } = {}) {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  const env = { ...process.env, HOME: home, USERPROFILE: home, JARVIS_DATA_DIR: path.join(home, 'data'), JARVIS_LANG: 'en', JARVIS_TYPED_MS: '15000' }; // a loaded machine doesn't change what a card says
  for (const k of Object.keys(env)) if (/_API_KEY$|^JARVIS_HANDS$|^JARVIS_AGENT$|^JARVIS_UPDATES$|^JARVIS_REVIEW_MS$|^LOCALAPPDATA$/.test(k)) delete env[k];
  Object.assign(env, more);
  const dir = path.join(env.JARVIS_DATA_DIR, APP_FOLDER, 'Data'), config = path.join(dir, 'settings.json');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(config, JSON.stringify({ onboarded: true, setupVersion: 99, introDone: true, appLang: 'en', ...settings }));
  // Voice on (Windows and Linux hear through an on-device model): a stand-in that looks downloaded.
  const mdir = path.join(dir, 'models', MODEL.id);
  fs.mkdirSync(mdir, { recursive: true });
  for (const f of MODEL.files) { const fd = fs.openSync(path.join(mdir, f.name), 'w'); fs.ftruncateSync(fd, f.size); fs.closeSync(fd); }
  fs.writeFileSync(path.join(mdir, 'ready.json'), JSON.stringify({ id: MODEL.id }));
  const child = spawn(process.execPath, [SIDEKICK], { env, stdio: ['pipe', 'pipe', 'pipe'] });
  procs.push(child);
  const out = [], waiters = [];
  let buf = '', err = '';
  child.stderr.on('data', (d) => { err += d; });
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      let m; try { m = JSON.parse(line); } catch { continue; }
      out.push(m);
      for (const w of [...waiters]) if (w.pred(m)) { waiters.splice(waiters.indexOf(w), 1); w.res(m); }
    }
  });
  const next = (pred, what, from = out.length, ms = 20000) => {
    const seen = out.slice(from).find(pred);
    if (seen) return Promise.resolve(seen);
    return new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error(`timed out waiting for ${what}\nstderr:\n${err.slice(-2000)}`)), ms);
      waiters.push({ pred, res: (m) => { clearTimeout(t); res(m); } });
    });
  };
  const send = (m) => child.stdin.write(`${JSON.stringify(m)}\n`);
  return { out, next, send, child, home };
}

/** Starts the sidecar, picks the scripted model (a local server), and waits until it's ready for a request. */
export async function ready(s, baseUrl) {
  s.send({ type: 'ui_ready' });
  await s.next((m) => m.type === 'mic_pause' && m.on === false, 'mic_pause off at startup');
  s.send({ type: 'panel_local_add', label: 'Fake box', baseUrl, images: true });
  await s.next((m) => m.type === 'menu' && /fake-model/i.test(m.items?.[0]?.label ?? ''), 'the fake model picked', 0, 30000);
}

export const isAsk = (m) => m.type === 'ui' && m.msg?.kind === 'ask';
export const isDone = (m) => m.type === 'ui' && m.msg?.kind === 'agent' && m.msg.e?.type === 'done';
