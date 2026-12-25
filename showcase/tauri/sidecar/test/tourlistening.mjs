// The states of the Listening menu of the guided tour, for the tests that check its card in a real browser: on a Mac on
// Classic (tutorial-layout-listening.test.mjs) and on Live (…-listening-live), and on Windows and Linux (…-listening-pc).
// Its options are on two tabs. The walk through them is tourmenu.mjs.
import { walker } from './tourmenu.mjs';

// ---------- the states ----------
// The computer, how I talk there, and what the panel says of the voice; every state says all of it, so none is left over.
export const CONDS = { snap: true, circle: true, wake: true, hands: true, notLite: true, bridge: false, updater: false, claude: true };
const VOICE = { on: true, paused: false, autoPause: 10, ready: true, mac: true, lang: 'app', langOnline: null, mute: true, autoListen: false, listenEvery: false, snoozeListen: false, wake: true, wakeWord: false, wakeName: 'Balu',
  mics: [{ id: 'BuiltIn', name: 'MacBook Pro Microphone' }, { id: 'airpods', name: 'AirPods Pro' }], mic: '', micAuto: 'MacBook Pro Microphone', download: null };
const COMPUTERS = {
  mac: { os: 'mac', keys: { talk: 'Control + Option', pause: 'Control + Option + M' } },
  windows: { os: 'win', keys: { talk: 'Ctrl + Alt', pause: 'Ctrl + Alt + M' } },
  linux: { os: 'linux', keys: {} },
};
// What the Shortcuts page has where no app may hold any key: the commands to bind. The menu after this one needs them.
const COMMANDS = Object.fromEntries(['talk', 'summon', 'ask', 'list', 'panel'].map((k) => [k, `/opt/Balu/balu --${k}`]));
export const on = (computer, voice = {}, voiceMode = 'classic') => {
  const { os, keys } = COMPUTERS[computer], mac = os === 'mac';
  const v = { ...VOICE, mac, keys: keys.talk ?? null, pauseKeys: keys.pause ?? null, ...voice };
  // The status beside my name says what the switches do, as the app sends it (controlSync in sidekick.mjs).
  return { os, voiceMode, geminiKey: true, bind: keys.talk ? null : COMMANDS, voice: v, status: { state: !(mac && voiceMode === 'live') && !(v.on && v.ready) ? 'off' : v.paused ? 'paused' : 'listening', since: 0 }, tour: { platform: computer, keys, conds: { ...CONDS, circle: mac, hotkeys: !!keys.talk } } };
};
export const model = (status) => ({ ready: false, download: { status, pct: 40, size: '640 MB' } });
const TALKING = ['controle', 'pausar', 'pausar-sozinho', 'microfone'], ON_MAC = [...TALKING, 'silenciar', 'idioma'], GET = ['controle', 'baixar', 'pausar', 'pausar-sozinho', 'microfone'];
const FREE = ['sozinho', 'lembretes', 'palavra', 'nome'], MORE = ['sozinho', 'cada-resposta', 'espera', 'lembretes', 'palavra', 'nome'];
const HANDSFREE = { autoListen: true, wakeWord: true, snoozeListen: true };
export const HEARS = {
  mac: [on('mac'), ON_MAC, FREE],
  off: [on('mac', { on: false }), TALKING.concat('silenciar'), FREE],
  offon: [on('mac', { on: false, ...HANDSFREE }), TALKING.concat('silenciar'), MORE],
  paused: [on('mac', { paused: true, ...HANDSFREE, listenEvery: true, lang: 'ar-SA' }), ON_MAC, MORE],
  pausednokey: [on('mac', { paused: true, pauseKeys: null }), ON_MAC, FREE],
  handsfree: [on('mac', HANDSFREE), ON_MAC, MORE],
  live: [on('mac', {}, 'live'), ON_MAC, FREE],
  liveon: [on('mac', { ...HANDSFREE, pauseKeys: null }, 'live'), ON_MAC, MORE],
  livenokey: [{ ...on('mac', {}, 'live'), geminiKey: false }, ON_MAC, FREE],
  livepaused: [on('mac', { paused: true, ...HANDSFREE, lang: 'ar-SA' }, 'live'), ON_MAC, MORE],
  liveoff: [on('mac', { on: false, wakeWord: true }, 'live'), TALKING.concat('silenciar'), FREE],
  nomics: [on('mac', { mics: [] }), ON_MAC.filter((x) => x !== 'microfone'), FREE],
  winmissing: [on('windows', model('missing')), GET, FREE],
  windownloading: [on('windows', { ...model('downloading'), ...HANDSFREE }), TALKING, MORE],
  winerror: [on('windows', model('error')), GET, FREE],
  win: [on('windows'), TALKING, FREE],
  winoff: [on('windows', { on: false, ...HANDSFREE }), TALKING, MORE],
  winlive: [on('windows', {}, 'live'), TALKING, FREE],
  linux: [on('linux'), TALKING, FREE],
  linuxmissing: [on('linux', { ...model('missing'), wake: false }), GET, ['sozinho', 'lembretes']],
};
export const walk = walker('escuta', Object.fromEntries(Object.entries(HEARS).map(([k, [state, talking, free]]) => [k, [state, [...talking, ...free].map((x) => `escuta-${x}`)]])));
