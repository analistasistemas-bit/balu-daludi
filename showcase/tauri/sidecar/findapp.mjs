// Where something is in Balu itself, as the models are told: the find_in_app tool, and the note the app puts on a request
// that asks for it (appask.mjs), so the right path never depends on a model calling a tool. Paths come from appmap.mjs, in
// the app's language, as they read on the screen.
import { z } from 'zod';
import { findInApp, pathOf } from './appmap.mjs';
import { I18N } from './i18n.mjs';
import { DEFAULT_WAKE_NAME } from './wakename.mjs';

/** What appmap.mjs and appask.mjs go by on this computer. conds and wake: what is on this person's screen and the wake word's
 * name, which only the app knows (sidekick.mjs fills them in; a background agent goes without, and says each condition). */
export const appHere = { lang: () => I18N.lang, os: process.platform === 'darwin' ? 'mac' : process.platform === 'win32' ? 'win' : 'linux', conds: () => undefined, wake: () => DEFAULT_WAKE_NAME };

/** A place by its key, for what the models are told to say; and where the AI accounts are signed in. */
export const appPath = (key) => pathOf(key, appHere.lang());
export const signInPath = () => appPath('panel|model|tab-accounts|');

// What a control does, in the tutorial's words: the first sentence of the item named after it (an item can also only point there).
function does(p) {
  const l = I18N.lang === 'en' ? 'en' : 'pt', name = p.path.split(' > ').at(-1);
  const it = globalThis.BALU_TUTORIAL.items.find((i) => !i.at?.and && [i.at ?? []].flat()[0] === p.key && i.title?.[l] === name);
  const said = (it?.text[l].split(/(?<=[.!?])\s/)[0] ?? '').replaceAll('{wake}', () => appHere.wake());
  return said.includes('{') ? '' : said; // a key it names is filled in only on the screen
}
const line = (p, more = []) => `${p.path} (${[p.kind, p.name && `“${p.name}”`, p.state, p.condition, p.fix && `that is done in ${p.fix}`,
  p.missing && `what they asked for, “${p.missing.name}”, is not on their screen now: ${p.missing.condition}; this path is ${p.missing.page ? 'the page it would be in' : p.missing.instead ? 'itself where to ask for an app to be connected, that one or any other, with nothing to do first' : 'where to do that first'}`, ...more].filter(Boolean).join('; ')})`;

/** The note for a request that asks where something is (createAppAsk's check): the same words in Classic, typed, Lite and a call. */
export function placeNote(hit) {
  if (!hit?.results.found) return '';
  const { places } = hit.results, [first, ...rest] = places.map((p) => line(p)), asks = places[0].missing ? !places[0].missing.instead : places[0].condition;
  return `Exact place in Balu: ${first}${rest.length ? ` [or, only if they mean this instead: ${rest.join(' / ')}]` : ''}${asks ? '; say what it asks for too' : ''}; answer only with this, the path as written and no other step`;
}
/** A message without that note: it's the app's, so the memory never reads it as theirs. */
export const stripPlace = (text) => String(text ?? '').replace(/\n\(Exact place in Balu: [^\n]*/g, '');

/** Reads the map only: nothing on the screen, no internet, nothing to allow. */
export const findInAppTool = {
  name: 'find_in_app',
  description: 'Where something is in Balu itself (this app) and how to turn it on or change it there: gives the exact path. Only for Balu\'s own pages and settings, never another app or the computer.',
  parameters: z.object({ question: z.string().min(1).describe('What they want to find, in their own words.') }),
  execute: async ({ question }) => {
    const { places, say } = findInApp(question, { lang: appHere.lang(), os: appHere.os, conds: appHere.conds() });
    return [...places.map((p) => { const d = does(p); return `- ${line(p, d ? [`what it does: ${d}`] : [])}`; }), say].join('\n');
  },
};
