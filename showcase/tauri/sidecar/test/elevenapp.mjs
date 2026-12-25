// Shared by eleven-login, eleven-app and eleven-panel (not a test itself): the real sidecar in a fresh home with ElevenLabs
// picked and the made-up service of elevenfake.mjs, in classic mode, and what each refusal must say. No network.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { liveApp, until } from './liveapp.mjs';
import { settle } from './scriptedmodel.mjs';
import { THEIRS, elevenServer } from './elevenfake.mjs';

export const KEY = 'made-up-eleven-key-0123456789';
export const SAYS = {
  key: "That key didn't work. Copy it again from elevenlabs.io and retry.",
  permission: 'The key is valid but is not allowed to speak. On the ElevenLabs site, turn on Text to Speech for this key and try again.',
  hidden: 'The key works but does not let me see your voices. I will use a default voice.',
  empty: 'No voices in your account. Add one on the ElevenLabs site.',
  paid: 'This voice needs a paid ElevenLabs plan. Pick another.',
  standard: 'ElevenLabs does not let your account use my default voice, so I keep answering in writing. On their site, turn on Voices for this key, then pick one of your voices here.',
  credit: 'Your ElevenLabs credit ran out. I keep answering in writing.',
  busy: 'ElevenLabs got too many requests just now. Try again in a moment.',
  network: 'With no internet, I have no voice. I keep answering in writing.',
  unusual: 'ElevenLabs blocked the free plan on this network. Turn off your VPN, try another internet connection or use a paid plan. I keep answering in writing.',
  refused: 'ElevenLabs refused just now. Try again in a little while. I keep answering in writing.',
  other: "My voice isn't working right now, so replies are text for now.",
};
export const SAYS_PT = {
  key: 'Essa chave não funcionou. Copie de novo em elevenlabs.io e tente outra vez.',
  permission: 'A chave é válida, mas não tem permissão para falar. No site do ElevenLabs, ligue Text to Speech nessa chave e tente de novo.',
  hidden: 'A chave funciona, mas não me deixa ver as suas vozes. Vou usar uma voz padrão.',
  empty: 'Nenhuma voz na sua conta. Adicione uma no site do ElevenLabs.',
  paid: 'Esta voz pede plano pago no ElevenLabs. Escolha outra.',
  standard: 'O ElevenLabs não libera a voz padrão na sua conta, então continuo respondendo por escrito. No site deles, ligue Voices nessa chave e escolha aqui uma das suas vozes.',
  credit: 'Acabou o crédito do ElevenLabs. Continuo respondendo por escrito.',
  busy: 'O ElevenLabs recebeu pedidos demais agora. Tente de novo daqui a pouco.',
  unusual: 'O ElevenLabs bloqueou o plano grátis nesta rede. Desligue a VPN, tente outra internet ou use um plano pago. Continuo respondendo por escrito.',
  refused: 'O ElevenLabs recusou agora. Tente de novo daqui a pouco. Continuo respondendo por escrito.',
  network: 'Sem internet, eu fico sem voz. Continuo respondendo por escrito.',
};
export const ON = 'Voice on. This is how I sound.';
const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-eleven-bin-')); process.on('exit', () => fs.rmSync(bin, { recursive: true, force: true }));
for (const name of ['xdg-open', 'open']) fs.writeFileSync(path.join(bin, name), `#!/bin/sh\necho "$1" >> ${JSON.stringify(path.join(bin, 'opened'))}\n`, { mode: 0o755 });
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`; // nothing opens: the address or folder is kept

export let f = null;
export const app = async (o = {}, settings = {}) => {
  f?.close(); f = Object.assign(await elevenServer({ key: KEY }), o);
  const a = await liveApp({ ai: false, ...(o.app ?? {}), settings: { voiceMode: 'classic', geminiKeySaved: false, tts: 'elevenlabs', replies: 'text', ...settings }, env: f.env });
  a.s.send({ type: 'panel_open' }); return a;
};
export const states = (a, from = 0) => a.s.out.slice(from).filter((m) => m.type === 'panel' && m.msg?.kind === 'state').map((m) => m.msg.state), state = (a) => states(a).at(-1);
export const says = (text) => (m) => m.type === 'ui' && m.msg?.kind === 'say' && m.msg.text === text, notes = (text) => (m) => m.type === 'panel' && m.msg?.kind === 'note' && m.msg.text === text;
/** The settings, once written. */
export const kept = (a, want) => until(() => Object.entries(want).every(([k, v]) => a.settings()[k] === v), JSON.stringify(want));
export const spoken = (m) => m.type === 'ui' && m.msg?.kind === 'speech' && !!m.msg.pcm, isDone = (m) => m.type === 'ui' && m.msg?.kind === 'agent' && m.msg.e?.type === 'done';
/** The key is nowhere but in the store, and not one word or number of the service's was shown. */
export const clean = (a) => { const shown = JSON.stringify(a.s.out); assert.doesNotMatch(shown + a.logs() + JSON.stringify(a.settings()), new RegExp(KEY)); assert.doesNotMatch(shown.replace(/"(pcm|at|id|ts|time|x|y)":("[^"]*"|\d+)/g, ''), THEIRS); assert.deepEqual(f.errors, []); };
export const paste = (a, key = KEY) => { const from = a.mark(); a.s.send({ type: 'panel_elevenlabskey', key }); return from; };
/** The key saved and the voice heard. */
export const ready = async (o, settings) => { const a = await app({ app: { ai: true }, ...o }, settings), from = paste(a); await until(() => f.spoken.some((s) => s.text === ON), 'the voice on'); await a.next((m) => m.type === 'ui' && m.msg?.kind === 'speech' && m.msg.end, 'said', from, 20000); await settle(100); f.spoken = []; return a; };
/** A request: its answer is in writing whatever the voice does. */
export const reply = async (a, text = 'oi') => { const from = a.mark(); a.say(text); await a.next(isDone, 'the reply', from, 20000); assert.match(a.s.out.slice(from).filter((m) => m.msg?.kind === 'agent' && m.msg.e?.type === 'text').map((m) => m.msg.e.text).join(''), /Okay\./, 'its text'); return from; };
/** What the computer was asked to open. */
export const opened = () => { try { return fs.readFileSync(path.join(bin, 'opened'), 'utf8').trim().split('\n'); } catch { return []; } };
