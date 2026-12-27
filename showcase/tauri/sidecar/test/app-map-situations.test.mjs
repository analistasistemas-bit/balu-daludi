// Where something is, for the person who asks: opens the app's screens in a real Chrome as different people have them (no
// Composio key, a fresh install, extras off, signed out…) and asks where everything is. A place that isn't on that screen
// must never come out as a path without saying so, nor a greyed button without what it asks for, nor a way to turn it on
// that isn't there either; and what is on the screen must still be found. Run: node test/app-map-situations.test.mjs
import assert from 'node:assert/strict';
import '../../../panel/tour.js';
import { saved } from '../../scripts/app-map.mjs';
import { findInApp, rank } from '../appmap.mjs';
import { createAppAsk } from '../appask.mjs';
import { placeNote } from '../findapp.mjs';
import { chrome } from './chromewindow.mjs';
import { build } from './mapwalk.mjs';

const c0 = await chrome(); if (!c0) process.exit(0); await c0.close(); // no Chrome here: chrome() said so
const t0 = Date.now(), MAP = saved(), BY = new Map(MAP.places.map((p) => [p.key, p]));

// The same person in both windows: [who, the panel, its patch, the big window, its patch].
const LIVE = 'tts=gemini&live=1&paused=1&allow=1&capsule=1&updates=on';
const PEOPLE = [
  ['Live with a Gemini voice, paused, no Composio key', LIVE, 'wake', 'nokey=1&paused=1&live=1'],
  ['a fresh install', 'noai=1&empty=1&extrasoff=1&tts=gemini', 'nofish', 'nobrain=1&nokey=1&nogemini=1&empty=1'],
  ['the usual, with the key', '', '', ''],
  ['extras off', 'extrasoff=1', '', ''],
  ['signed out of the account in use', 'signedout=1', '', 'signedout=1'],
  ['empty lists', 'empty=1', '', 'empty=1'],
  ['replies in text, no key', '', 'textonly,nomics', 'nokey=1', ''],
  ['Fish Audio with no key, voice off', 'voiceoff=1', 'nofish', 'voiceoff=1&reviews=0'],
  ['ElevenLabs, local models, a folder', 'eleven=1&local=1&problem=1&updates=on&update=1', 'crew,folder,sync,focus', 'nokey=1&flowpaused=1&bridge=1'],
  ['Lite, no Claude, updates on', 'teach=lite&listen=1&updates=on', 'geminiout,briefoff', '', 'nomore'],
];
const seen = await build(undefined, { launch: chrome, only: PEOPLE.flatMap(([sit, p, pp, d, dp]) => [{ win: 'panel', sit, params: p, patch: pp || undefined }, { win: 'dash', sit, params: d, patch: dp || undefined }]) });

// The conditions as the app would have them (placeConds in sidekick.mjs), out of what each page was drawn from.
const DASH = ['composioKey', 'moreApps', 'waiting', 'logged', 'showsOff', 'aiLimit', 'bridge', 'homeUse', 'homeNumbers', 'history', 'files', 'chats', 'actionCard', 'flows', 'flowResult', 'flowDraft', 'flowOn', 'flowHeld'];
function conditions(panel, dash) {
  const s = panel.state.state, d = dash.state.state, b = d.tour.conds, apps = (dash.connections?.apps ?? []).filter((a) => !a.featured).map((a) => a.id), fl = dash.flows?.flows ?? [], links = s.connections ?? [], sb = s.secondBrain?.saved ?? {};
  const c = { problem: false, limit: false, teachPerm: false, ...b, ...globalThis.BaluTour.ctxOf(s).conds, ...Object.fromEntries(DASH.map((k) => [k, b[k]])), moreApps: apps.length > 0 };
  for (const k of ['account', 'signedOut']) assert.equal(!!b[k], !!c[k], `both windows are the same person's: ${k}`);
  const levels = s.providers.flatMap((p) => p.models ?? []).find((m) => m.id === s.model?.id)?.levels; // the sample keeps the models of an account that is out; the app doesn't
  return { ...c, effort: !!levels?.length, codex: !!s.subagents?.codex?.ready, noMic: !!s.permsMissing?.some((x) => x === 'mic' || x === 'speech'),
    connLogin: links.some((x) => x.state === 'needs-login'), connStuck: links.some((x) => x.enabled && !['connected', 'off', 'idle'].includes(x.state)),
    flowStopped: fl.some((f) => f.state === 'paused'), flowRuns: fl.some((f) => f.state === 'active'),
    on: [...s.providers.filter((p) => p.on).map((p) => p.id), ...(s.localServers ?? []).filter((x) => x.on).map((x) => x.id), ...apps, ...(apps.length ? ['more-sum'] : []),
      ...Object.keys(sb).filter((k) => k !== 'root' && sb[k]), ...(s.subagents?.crew ?? []).map((x) => `crew_${x.id}`)] };
}

const MORE = ['Notion', 'Slack', 'Linear', 'Trello', 'Dropbox', 'Outlook', 'Todoist', 'HubSpot'], FIRST = ['Gmail', 'Google Agenda', 'Google Drive', 'Google Docs', 'Google Sheets', 'YouTube', 'GitHub'];
const ASKED = [...MORE, ...FIRST].flatMap((a) => [`Onde conecto o ${a}?`, `Onde fica o ${a}?`, `Como ligo o ${a} no Balu?`]).concat(`Onde fica Mais apps?|Onde vejo mais apps para conectar?|Onde conecto um app?|Onde ficam as conexões?|Onde desligo um app conectado?|Onde atualizo a lista de apps?
Onde coloco a chave do Composio?|Onde removo a chave do Composio?|Onde apago a chave do Composio?|Onde troco a chave do Fish Audio?|Onde coloco a chave do Fish Audio?|Onde removo a chave do Fish Audio?|Onde mudo o modelo de voz?
Onde escolho o modelo de voz do Fish Audio?|Onde escolho o Fish Audio?|Onde mudo a voz?|Onde troco a chave do Gemini?|Onde removo a chave do Gemini?|Onde coloco a chave da ElevenLabs?|Onde coloco a chave da OpenAI?
Onde saio da conta da Anthropic?|Onde entro na minha conta?|Onde aprovo um pedido?|Onde escolho a IA de cada tarefa?|Onde ligo a IA reserva?|Onde ligo os ajudantes?|Onde ligo o segundo cérebro?|Onde conecto o Obsidian?|Onde coloco a chave do Jev?
Onde conecto o Telegram?|Onde ligo a sincronização?|Onde faço backup?|Onde libero a tela para o Balu?|Onde libero o microfone?|Onde pauso a escuta?|Onde retomo a escuta?|Onde busco atualização?|Onde escolho o modelo da ElevenLabs?`.split(/[|\n]/));
const name = (p, i) => p.name?.[i] ?? [p.en, p.pt][i].split(' > ').at(-1);
const NAMED = MAP.places.flatMap((p) => [[`Onde fica ${name(p, 1)}?`, 'pt-BR'], [`Where is ${name(p, 0)}?`, 'en']]);
const QUESTIONS = [...ASKED.map((q) => [q, 'pt-BR']), ...NAMED];

const failures = [], bad = (who, why, q, r) => failures.push(`${who} | ${why} | ${q} → ${r.places.map((x) => `${x.path}${x.condition ? ` [${x.condition}]` : ''}${x.missing ? ` {${x.missing.name}: ${x.missing.condition}}` : ''}`).join(' || ') || 'nothing'}`);
let asked = 0, warned = 0; const extra = new Map(), people = [];
for (const [who] of PEOPLE) {
  const [panel, dash] = ['panel', 'dash'].map((win) => seen.find((x) => x.sit === who && x.win === win)), conds = conditions(panel.said, dash.said), mains = dash.said.connections.apps.filter((a) => a.featured).map((a) => a.id); people.push(conds);
  const on = new Map([...panel.on, ...dash.on]), out = [];
  for (const p of MAP.places) if (p.key.startsWith('menu|') && (!p.when || (conds.updater && !conds.updateIdle))) on.set(p.key, false); // the icon's menu isn't drawn here
  // What reads the same is one place to the person: there when one of them is, greyed out when all that are there are.
  const paths = (l) => { const m = new Map(); for (const p of MAP.places) if (on.has(p.key)) m.set(p[l], (m.get(p[l]) ?? true) && on.get(p.key)); return m; }, HERE = { pt: paths('pt'), en: paths('en') };
  for (const [q, lang] of QUESTIONS) {
    const l = lang === 'en' ? 'en' : 'pt', r = findInApp(q, { lang, os: 'mac', conds }), here = HERE[l]; asked++;
    for (const c of r.places) {
      if (!here.has(c.path) && !(c.missing?.page && !BY.has(c.key.replace(/[^|]*$/, '')))) { if (c.missing || !c.condition) bad(who, c.missing ? 'the way to turn it on is not there' : 'a path that is not on this screen', q, r); else out.push(c.key); }
      else if (here.get(c.path) && !c.condition) bad(who, 'greyed out, and it does not say so', q, r);
      else if (c.missing && !c.missing.page && on.get(c.key)) bad(who, 'the way to turn it on is greyed out', q, r);
      else if (c.condition && here.has(c.path) && !on.get(c.key)) { warned++; extra.set(c.key, `${who}: ${c.condition}`); }
      // Only the main apps come with the key: any other is asked for where any app is, and the key is never what it waits for.
      if (/\|\|(app:|more-sum$)/.test(c.missing?.key) && !mains.includes(c.missing.key.split(':')[1]) && (c.key !== 'panel|abilities|tab-connections|askconnect' || /Composio/.test(c.missing.condition))) bad(who, 'sent to save a key that does not bring that app', q, r);
      if (c.missing && here.has(BY.get(c.missing.key)[l]) && on.has(c.missing.key)) bad(who, 'it says it is missing, and it is there', q, r);
    }
    const best = rank(q, { os: 'mac' })[0]?.p; if (best && on.has(best.key) && r.places[0]?.path !== best[l]) bad(who, 'the best answer is on the screen and does not come first', q, r);
  }
  console.log(`${who}: ${on.size} controls, ${new Set(out).size} places it can't be sure of${out.length ? ` (${[...new Set(out)].join(', ')})` : ''}`);
}
// What the app has no way to know (which app's row, which line of a list): it says the condition and the place may be there.
console.log(`warned about ${extra.size} places that are there:\n${[...extra].map((x) => `  ${x.join(' — ')}`).join('\n')}`);
if (process.env.BALU_MAP_PROOFS) for (const q of process.env.BALU_MAP_PROOFS.split('|')) for (const lang of ['pt-BR', 'en']) console.log(`\n[${lang}] ${q}\n${placeNote(createAppAsk({ lang, os: 'mac', conds: () => people[0] }).check(q)) || '(no note)'}`);
if (process.env.BALU_MAP_CONDS) (await import('node:fs')).writeFileSync(process.env.BALU_MAP_CONDS, JSON.stringify(Object.fromEntries(PEOPLE.map(([w], i) => [w, people[i]]))));
assert.equal(failures.length, 0, `${failures.length} answers that don't match the screen:\n${failures.slice(0, 60).join('\n')}`);
console.log(`app-map situations tests: passed (${PEOPLE.length} people, ${asked} questions, ${Math.round((Date.now() - t0) / 1000)} s)`);
process.exit(0);
