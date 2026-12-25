// Where something is in Balu itself, as the models are told: the find_in_app tool, and the note the app puts on a request
// that asks for it (appask.mjs), so the right path never depends on a model calling a tool. Paths come from appmap.mjs, in
// the app's language, as they read on the screen.
import { z } from 'zod';
import { findInApp, pathOf } from './appmap.mjs';
import { I18N } from './i18n.mjs';

/** What appmap.mjs and appask.mjs go by on this computer. */
export const appHere = { lang: () => I18N.lang, os: process.platform === 'darwin' ? 'mac' : process.platform === 'win32' ? 'win' : 'linux' };

/** A place by its key, for what the models are told to say; and where the AI accounts are signed in. */
export const appPath = (key) => pathOf(key, appHere.lang());
export const signInPath = () => appPath('panel|model|tab-accounts|');

// What a control does, in the tutorial's words: the first sentence of the item named after it (an item can also only point there).
function does(p) {
  const l = I18N.lang === 'en' ? 'en' : 'pt', name = p.path.split(' > ').at(-1);
  const it = globalThis.BALU_TUTORIAL.items.find((i) => !i.at?.and && [i.at ?? []].flat()[0] === p.key && i.title?.[l] === name);
  const said = it?.text[l].split(/(?<=[.!?])\s/)[0] ?? '';
  return said.includes('{') ? '' : said; // a key it names is filled in only on the screen
}
const line = (p, more = []) => `${p.path} (${[p.kind, p.name && `“${p.name}”`, p.state, p.condition, ...more].filter(Boolean).join('; ')})`;

/** The note for a request that asks where something is (createAppAsk's check): the same words in Classic, typed, Lite and a call. */
export function placeNote(hit) {
  if (!hit?.results.found) return '';
  const [first, ...rest] = hit.results.places.map((p) => line(p));
  return `Exact place in Balu: ${first}${rest.length ? ` [or, only if they mean this instead: ${rest.join(' / ')}]` : ''}; answer only with this, the path as written and no other step`;
}
/** A message without that note: it's the app's, so the memory never reads it as theirs. */
export const stripPlace = (text) => String(text ?? '').replace(/\n\(Exact place in Balu: [^\n]*/g, '');

/** Reads the map only: nothing on the screen, no internet, nothing to allow. */
export const findInAppTool = {
  name: 'find_in_app',
  description: 'Where something is in Balu itself (this app) and how to turn it on or change it there: gives the exact path. Only for Balu\'s own pages and settings, never another app or the computer.',
  parameters: z.object({ question: z.string().min(1).describe('What they want to find, in their own words.') }),
  execute: async ({ question }) => {
    const { places, say } = findInApp(question, { lang: appHere.lang(), os: appHere.os });
    return [...places.map((p) => { const d = does(p); return `- ${line(p, d ? [`what it does: ${d}`] : [])}`; }), say].join('\n');
  },
};
