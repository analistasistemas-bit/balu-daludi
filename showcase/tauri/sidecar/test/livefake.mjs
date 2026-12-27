// For tests of a Live call through the whole sidecar (not a test itself): `--import` this and the call's connection
// (@google/genai) is a stand-in on two files in BALU_FAKE_LIVE, never the network: every line added to in.jsonl is a message
// from "Google", and what the app sends back (tool results) goes to out.jsonl. Nothing in the app reads this file.
// A line {"$close":{code,reason}} is Google closing the call; a file refuse.txt there, the words a call is refused with.
// Gemini's voice speaks too (a short silence); with tts.json there, { status, body, headers }, that is its answer.
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';

const FAKE = `import fs from 'node:fs'; import path from 'node:path';
const dir = process.env.BALU_FAKE_LIVE, inn = path.join(dir, 'in.jsonl'), out = path.join(dir, 'out.jsonl');
// Whole lines only: a long one still being written has no line end yet, and waits for the next look.
const lines = () => (fs.existsSync(inn) ? fs.readFileSync(inn, 'utf8').split('\\n').slice(0, -1).filter(Boolean) : []);
const note = (o) => fs.appendFileSync(out, JSON.stringify(o) + '\\n');
export class GoogleGenAI { live = { connect: async ({ config, callbacks }) => {
  const no = path.join(dir, 'refuse.txt');
  if (fs.existsSync(no)) { note({ refused: true }); throw new Error(fs.readFileSync(no, 'utf8')); }
  let at = lines().length;
  note({ open: true, tools: (config.tools ?? []).flatMap((t) => (t.functionDeclarations ?? []).map((f) => f.name)) });
  const timer = setInterval(() => { const l = lines(); for (; at < l.length; at++) { const m = JSON.parse(l[at]); if (m.$close) { clearInterval(timer); callbacks.onclose(m.$close); } else callbacks.onmessage(m); } }, 10);
  return { sendRealtimeInput() {}, sendClientContent() {}, sendToolResponse: (r) => note(r), close: () => clearInterval(timer) };
} }; }`;
registerHooks({
  resolve: (spec, ctx, next) => (spec === '@google/genai' ? { url: `data:text/javascript,${encodeURIComponent(FAKE)}`, shortCircuit: true } : next(spec, ctx)),
});
const real = globalThis.fetch; // nor does anything else leave this computer
const speak = () => {
  const dir = process.env.BALU_FAKE_LIVE, no = path.join(dir, 'tts.json'), a = fs.existsSync(no) ? JSON.parse(fs.readFileSync(no, 'utf8')) : null;
  fs.appendFileSync(path.join(dir, 'spoken.jsonl'), `${JSON.stringify({ ok: !a })}\n`);
  if (a) return new Response(a.body, { status: a.status, headers: a.headers });
  return new Response(`data: ${JSON.stringify({ delta: { type: 'audio', data: Buffer.alloc(4800).toString('base64') } })}\n\ndata: [DONE]\n\n`, { status: 200 });
};
globalThis.fetch = async (url, o) => {
  const u = String(url?.url ?? url);
  if (/^http:\/\/127\.0\.0\.1:/.test(u)) return real(url, o);
  if (u.startsWith('https://generativelanguage.googleapis.com/') && /\/interactions$/.test(u)) return speak();
  if (u.startsWith('https://generativelanguage.googleapis.com/') && /\/models\?pageSize=1$/.test(u)) return new Response('{"models":[]}', { status: 200 });
  throw new Error('livefake: no network');
};
