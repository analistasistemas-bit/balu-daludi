// For tests of a Live call through the whole sidecar (not a test itself): `--import` this and the call's connection
// (@google/genai) is a stand-in on two files in BALU_FAKE_LIVE, never the network: every line added to in.jsonl is a message
// from "Google", and what the app sends back (tool results) goes to out.jsonl. Nothing in the app reads this file.
import { registerHooks } from 'node:module';

const FAKE = `import fs from 'node:fs'; import path from 'node:path';
const dir = process.env.BALU_FAKE_LIVE, inn = path.join(dir, 'in.jsonl'), out = path.join(dir, 'out.jsonl');
const note = (o) => fs.appendFileSync(out, JSON.stringify(o) + '\\n');
export class GoogleGenAI { live = { connect: async ({ config, callbacks }) => {
  let at = fs.existsSync(inn) ? fs.readFileSync(inn, 'utf8').split('\\n').filter(Boolean).length : 0;
  note({ open: true, tools: (config.tools ?? []).flatMap((t) => (t.functionDeclarations ?? []).map((f) => f.name)) });
  const timer = setInterval(() => { const l = fs.existsSync(inn) ? fs.readFileSync(inn, 'utf8').split('\\n').filter(Boolean) : []; for (; at < l.length; at++) callbacks.onmessage(JSON.parse(l[at])); }, 10);
  return { sendRealtimeInput() {}, sendClientContent() {}, sendToolResponse: (r) => note(r), close: () => clearInterval(timer) };
} }; }`;
registerHooks({
  resolve: (spec, ctx, next) => (spec === '@google/genai' ? { url: `data:text/javascript,${encodeURIComponent(FAKE)}`, shortCircuit: true } : next(spec, ctx)),
});
const real = globalThis.fetch; // nor does anything else leave this computer
globalThis.fetch = (url, o) => (/^http:\/\/127\.0\.0\.1:/.test(String(url?.url ?? url)) ? real(url, o) : Promise.reject(new Error('livefake: no network')));
