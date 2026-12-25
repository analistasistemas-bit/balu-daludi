// The same as tutorial-layout-listening.test.mjs off a Mac. On Windows: the voice model to download, on its way, failed and
// ready, and set to Live, which works as Classic there. On Linux: with no global keys, and with no wake word.
// In Portuguese here, in English in tutorial-layout-listening-pc-en.test.mjs (together they take too long).
import { LANGS, LOW, PANEL, WIDE, resumed, runAll, shots } from './tourpage.mjs';
import { HEARS, walk } from './tourlistening.mjs';

const all = Object.keys(HEARS).filter((k) => HEARS[k][0].os !== 'mac');
await runAll(LANGS.flatMap((lang) => [
  () => walk(lang, LOW, all, { enter: lang === 'en', first: true }),
  () => walk(lang, PANEL, all, { keys: ['winmissing'], quick: false, shoot: !!shots }),
  () => walk(lang, WIDE, ['winerror']),
  () => resumed(lang, LOW, [['escuta', 9]], HEARS.winmissing[0]),
]));
