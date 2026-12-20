// A short real call to Gemini Live in Brazilian Portuguese (it uses the key's quota; npm test never runs it):
//   GEMINI_API_KEY=... node bench/live-ptbr.mjs [voice] [--save reply.wav]   one spoken reply: transcript, delay, length
//   GEMINI_API_KEY=... node bench/live-ptbr.mjs --claude                     the same, with a question she passes to Claude
//                                                                            (this app's own Claude sign-in, so sign in there first)
//   GEMINI_API_KEY=... node bench/live-ptbr.mjs --voices                     the prebuilt voices made for pt-BR
// The key comes from the environment only: it is never written or printed. Put a voice you like in settings.json as liveVoice.
import fs from 'node:fs';
import os from 'node:os';
import { claudeCodeAuthStatus, claudeCodeEnv, resolveClaudeCodeBinary } from '@kenkaiiii/gg-core';
import { z } from 'zod';
import { createLiveBrain } from '../livebrain.mjs';
import { CLAUDE_GUIDANCE, createLiveClaude } from '../liveclaude.mjs';
import { LIVE_OUT_RATE } from '../live.mjs';
import { DEFAULT_LIVE_MODEL, DEFAULT_SPEECH_LANG } from '../voicemode.mjs';

const key = process.env.GEMINI_API_KEY;
if (!key) { console.error('Set GEMINI_API_KEY first.'); process.exit(2); }
const args = process.argv.slice(2);
const save = args.includes('--save') ? args.splice(args.indexOf('--save'), 2)[1] : null;

if (args.includes('--voices')) {
  const { GoogleGenAI } = await import('@google/genai');
  const ai = new GoogleGenAI({ apiKey: key, httpOptions: { apiVersion: 'v1beta' } });
  const { voices = [] } = await ai.voices.list({ language_code: [DEFAULT_SPEECH_LANG], type: ['prebuilt'], page_size: 50 });
  for (const v of voices) console.log([v.id, v.display_name, v.gender, v.pitch, v.accent, v.description].filter(Boolean).join(' · '));
  console.log(`${voices.length} voices`);
  process.exit(0);
}

const withClaude = args.includes('--claude') && !!args.splice(args.indexOf('--claude'), 1);
const claude = createLiveClaude({
  cwd: os.tmpdir(), log: (r) => console.log('claude:', JSON.stringify(r)),
  route: async () => ((await claudeCodeAuthStatus()).loggedIn ? { executable: resolveClaudeCodeBinary(), env: claudeCodeEnv() } : null),
});
let thought = !withClaude; // Claude's part is over (or there is none)
const voice = args[0] ?? 'Charon', pcm = [];
// One quick tool, so the call also proves a BLOCKING tool round trip.
const clock = { name: 'get_time', description: 'The time right now.', parameters: z.object({}), execute: async () => new Date().toLocaleTimeString('pt-BR') };
let asked = 0, first = 0, text = '';
const finish = (code) => { clearTimeout(timer); brain.stop(); process.exitCode = code; };
const brain = createLiveBrain({
  key, voice, tools: withClaude ? claude.tools : [clock], speechLang: DEFAULT_SPEECH_LANG, system: withClaude ? CLAUDE_GUIDANCE : 'You are a voice assistant.',
  emit: (e) => {
    if (e.type === 'state' && e.state === 'listening' && !asked) {
      asked = Date.now();
      brain.news(withClaude ? 'Peça ao Claude uma análise: para quem vai ficar dois anos numa cidade, vale mais alugar ou comprar?' : 'Apresente-se em uma frase curta e diga que horas são agora.');
    } else if (e.type === 'toolEnd') thought ||= e.name === 'ask_claude';
    else if (e.type === 'audio') { first ||= Date.now(); pcm.push(Buffer.from(e.pcm, 'base64')); }
    else if (e.type === 'caption' && e.who === 'jarvis') {
      text = e.text;
      if (!e.done || !thought) return;
      const sound = Buffer.concat(pcm);
      console.log(`${DEFAULT_LIVE_MODEL}, ${voice}, ${DEFAULT_SPEECH_LANG}: ok\nsaid: ${text}\nfirst sound after ${first - asked} ms, ${(sound.length / 2 / LIVE_OUT_RATE).toFixed(1)} s of voice`);
      if (save) { fs.writeFileSync(save, wav(sound)); console.log(`saved ${save}`); }
      finish(sound.length ? 0 : 1);
    } else if (e.type === 'error') { console.error(`failed (${e.reason}): ${e.message}`); finish(1); }
  },
});
const timer = setTimeout(() => { console.error('No reply in time.'); finish(1); }, withClaude ? 120_000 : 30_000);
await brain.start();

function wav(data) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(LIVE_OUT_RATE, 24); h.writeUInt32LE(LIVE_OUT_RATE * 2, 28);
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}
