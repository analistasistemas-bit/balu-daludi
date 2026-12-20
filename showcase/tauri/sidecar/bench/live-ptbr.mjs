// A short real call to Gemini Live in Brazilian Portuguese (it uses the key's quota; npm test never runs it):
//   GEMINI_API_KEY=... node bench/live-ptbr.mjs [voice] [--save reply.wav]   one spoken reply: transcript, delay, length
//   GEMINI_API_KEY=... node bench/live-ptbr.mjs --voices                     the prebuilt voices made for pt-BR
// The key comes from the environment only: it is never written or printed. Put a voice you like in settings.json as liveVoice.
import fs from 'node:fs';
import { z } from 'zod';
import { createLiveBrain } from '../livebrain.mjs';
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

const voice = args[0] ?? 'Charon', pcm = [];
// One quick tool, so the call also proves a BLOCKING tool round trip.
const clock = { name: 'get_time', description: 'The time right now.', parameters: z.object({}), execute: async () => new Date().toLocaleTimeString('pt-BR') };
let asked = 0, first = 0, text = '';
const finish = (code) => { clearTimeout(timer); brain.stop(); process.exitCode = code; };
const brain = createLiveBrain({
  key, voice, tools: [clock], speechLang: DEFAULT_SPEECH_LANG, system: 'You are a voice assistant.',
  emit: (e) => {
    if (e.type === 'state' && e.state === 'listening' && !asked) {
      asked = Date.now();
      brain.news('Apresente-se em uma frase curta e diga que horas são agora.');
    } else if (e.type === 'audio') { first ||= Date.now(); pcm.push(Buffer.from(e.pcm, 'base64')); }
    else if (e.type === 'caption' && e.who === 'jarvis') {
      text = e.text;
      if (!e.done) return;
      const sound = Buffer.concat(pcm);
      console.log(`${DEFAULT_LIVE_MODEL}, ${voice}, ${DEFAULT_SPEECH_LANG}: ok\nsaid: ${text}\nfirst sound after ${first - asked} ms, ${(sound.length / 2 / LIVE_OUT_RATE).toFixed(1)} s of voice`);
      if (save) { fs.writeFileSync(save, wav(sound)); console.log(`saved ${save}`); }
      finish(sound.length ? 0 : 1);
    } else if (e.type === 'error') { console.error(`failed (${e.reason}): ${e.message}`); finish(1); }
  },
});
const timer = setTimeout(() => { console.error('No reply in 30 s.'); finish(1); }, 30_000);
await brain.start();

function wav(data) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(LIVE_OUT_RATE, 24); h.writeUInt32LE(LIVE_OUT_RATE * 2, 28);
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}
