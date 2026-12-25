// The states of the big window for its menus of the guided tour: which switches of its preview (dashboard.js, preview())
// put it there, what is true there, and so which steps each menu has and with which words. Written here on their own, not
// read from the engine or from the preview, which is what they check. Nothing here needs a browser: tutorial-dashboard.test.mjs
// goes through them all in a page made of plain HTML, tourbig.mjs measures them in a real one, and the same walk takes
// the pictures (tourphotos.mjs).
import { readFileSync } from 'node:fs';

const CAT = (() => { const g = {}; new Function('globalThis', readFileSync(new URL('../../../i18n/tutorial.js', import.meta.url), 'utf8'))(g); return g.BALU_TUTORIAL; })();
export const BIG_MENUS = CAT.menus.filter((m) => m.window === 'dashboard');
const STEPS = CAT.steps.filter((s) => s.window === 'dashboard');

// ---------- what is true ----------
// The preview with nothing said: a Mac in use, with voice control on, an AI in, its two keys, and something on every page.
const USED = ['mac', 'voiceOn', 'account', 'claude', 'geminiKey', 'composioKey', 'moreApps', 'homeUse', 'homeNumbers', 'actionCard', 'chats', 'history', 'flows', 'flowResult', 'flowDraft', 'flowOn', 'files', 'busy', 'waiting', 'logged'];
// What each of its switches makes true, and what it ends.
const SWITCHES = {
  empty: [[], ['homeUse', 'homeNumbers', 'actionCard', 'chats', 'history', 'flows', 'flowResult', 'flowDraft', 'flowOn', 'files', 'busy', 'waiting', 'logged']],
  nobrain: [[], ['account', 'claude']], signedout: [['signedOut'], ['claude']], limit: [['aiLimit'], []],
  nokey: [[], ['composioKey', 'moreApps']], nogemini: [[], ['geminiKey']], bridge: [['bridge'], []], flowpaused: [['flowHeld'], []],
  paused: [['paused'], []], voiceoff: [['showsOff'], ['voiceOn']], 'noperm=mic': [['showsOff'], []], controlling: [['statusWorking'], []], teaching: [['statusTeaching'], []],
  live: [['live'], []], 'download=missing': [['voiceWait'], []], 'download=downloading': [['voiceWait', 'voiceLoading'], []],
  'os=windows': [[], ['mac']], 'os=linux': [[], ['mac']], 'reviews=0': [[], ['waiting']], 'reviews=1': [[], []],
};
export function factsOf(query) {
  const on = new Set(USED), off = new Set();
  for (const k of query.split('&').filter(Boolean)) {
    if (!SWITCHES[k]) throw new Error(`no such switch: ${k}`);
    SWITCHES[k][0].forEach((x) => on.add(x)); SWITCHES[k][1].forEach((x) => off.add(x));
  }
  return new Set([...on].filter((x) => !off.has(x)));
}
const KNOWN = new Set([...USED, 'nowHidden', 'logHidden', ...Object.values(SWITCHES).flat(2)]);
const holds = (when, facts) => (when ?? []).every((c) => { const k = c.replace(/^!/, ''); if (!KNOWN.has(k)) throw new Error(`no such fact: ${k}`); return facts.has(k) !== c.startsWith('!'); });

// ---------- the steps there ----------
// Each with its words: those of the first variant that holds. One with no page of its own stays on the page that is open.
const said = (x, lang) => x[lang].replaceAll('{size}', '640 MB');
// height: the window's, when it is laid out: with a request waiting, a low one has no room for two boxes of the Live column
// (dashboard.css), and what isn't there has no step.
export function stepsIn(menu, query, lang, height = Infinity) {
  const facts = factsOf(query), many = !query.split('&').includes('reviews=1');
  if (facts.has('waiting') && height <= 920) { facts.add('logHidden'); if (many || height <= 740) facts.add('nowHidden'); }
  return STEPS.filter((s) => s.menu === menu && holds(s.when, facts)).map((s) => {
    const v = s.variants.find((x) => holds(x.when, facts)) ?? {}, words = (k) => said(v[k] ?? s[k], lang);
    return { id: s.id, target: s.target, page: s.page, title: words('title'), text: words('text'), example: words('example') };
  });
}

// ---------- the states of each menu ----------
// Every one that adds a step, takes one away or changes its words, the longest walk first: name → the preview's switches.
export const STATES = {
  'g-inicio': { used: '', empty: 'empty' },
  'g-conversa': { used: '', empty: 'empty', noai: 'nobrain', emptynoai: 'empty&nobrain', emptyout: 'empty&signedout', limit: 'limit', paused: 'paused', voiceoff: 'voiceoff', nomic: 'noperm=mic', nomodel: 'download=missing', coming: 'download=downloading', live: 'live' },
  'g-historico': { used: '', empty: 'empty' },
  'g-fluxos': { used: '', paused: 'flowpaused', noai: 'nobrain', empty: 'empty' },
  'g-arquivos': { used: '', noai: 'nobrain', empty: 'empty' },
  'g-conexoes': { team: 'bridge', used: '', nokey: 'nokey', windows: 'os=windows' },
  'g-assistente': { used: '', nokey: 'nogemini', windows: 'os=windows' },
  live: { used: '', busy: 'reviews=0', empty: 'empty', one: 'reviews=1', paused: 'paused', live: 'live', livepaused: 'live&paused', nomodel: 'download=missing', pausednomodel: 'download=missing&paused', voiceoff: 'voiceoff', nomic: 'noperm=mic', controlling: 'controlling&empty', teaching: 'teaching' },
  'g-fim': { used: '' },
};
// The same in the order of the tour, as [menu, name, switches].
export const ALL_STATES = BIG_MENUS.flatMap((m) => Object.entries(STATES[m.id] ?? {}).map(([name, query]) => [m.id, name, query]));

// What no state here says: a text of a step that would never be read, or a menu left out. Empty when there is none.
export function unsaid() {
  const out = BIG_MENUS.filter((m) => !STATES[m.id]).map((m) => `${m.id} has no states`), read = new Set();
  for (const [menu, , query] of ALL_STATES) for (const s of stepsIn(menu, query, 'en')) read.add(`${s.id}: ${s.text}`);
  for (const s of STEPS) for (const v of [s, ...s.variants]) if (!read.has(`${s.id}: ${said(v.text ?? s.text, 'en')}`)) out.push(`${s.id} never says "${said(v.text ?? s.text, 'en').slice(0, 60)}…"`);
  return out;
}
