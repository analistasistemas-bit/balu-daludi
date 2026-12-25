// The guided tour's card on the Listening menu of a Mac on Classic, in a real browser, in every state that adds a step, takes
// one away or changes its words: voice control on and off, listening paused, the hands-free ones off and on, no microphone to
// pick. What is checked is in tourlistening.mjs. Then: closed and taken up again in the middle and at the longest step. Live
// and the other systems: tutorial-layout-listening-live.test.mjs and tutorial-layout-listening-pc.test.mjs.
// It needs Google Chrome and playwright-core, as tutorial-layout does.
// In Portuguese here, in English in tutorial-layout-listening-en.test.mjs (together they take too long).
import { LANGS, LOW, PANEL, WIDE, resumed, runAll, shots } from './tourpage.mjs';
import { HEARS, walk } from './tourlistening.mjs';

// Every state is on the low screen, where there's the least room, and at the panel's own size; the size of the big window at
// its smallest has the one with the most steps and the longest words. Three pages at a time.
const all = Object.keys(HEARS).filter((k) => HEARS[k][0].os === 'mac' && HEARS[k][0].voiceMode === 'classic');
await runAll(LANGS.flatMap((lang) => [
  () => walk(lang, LOW, all, { enter: lang === 'en', first: true }),
  () => walk(lang, PANEL, all, { keys: ['handsfree'], quick: false, shoot: !!shots }),
  () => walk(lang, WIDE, ['paused']),
  () => resumed(lang, LOW, [['escuta', 12]], HEARS.handsfree[0]),
]));
