// The same as tutorial-layout-listening.test.mjs with a Mac on Live: with the hands-free ones off and on, voice control off,
// listening paused, and no Gemini key.
// In Portuguese here, in English in tutorial-layout-listening-live-en.test.mjs (together they take too long).
import { LANGS, LOW, PANEL, WIDE, resumed, runAll, shots } from './tourpage.mjs';
import { HEARS, walk } from './tourlistening.mjs';

// Every state is on the low screen, where there's the least room, and at the panel's own size; the size of the big window at
// its smallest has the one with the most steps and the longest words. Three pages at a time.
const all = Object.keys(HEARS).filter((k) => HEARS[k][0].voiceMode === 'live' && HEARS[k][0].os === 'mac');
await runAll(LANGS.flatMap((lang) => [
  () => walk(lang, LOW, all, { enter: lang === 'en', first: true }),
  () => walk(lang, PANEL, all, { keys: ['liveon'], quick: false, shoot: !!shots }),
  () => walk(lang, WIDE, ['liveon']),
  () => resumed(lang, LOW, [['escuta', 12]], HEARS.liveon[0]),
]));
