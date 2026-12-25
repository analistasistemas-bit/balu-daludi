// The same as tutorial-layout.test.mjs, on the Shortcuts menu on a Mac: on Classic and on Live, with the voice off and paused,
// and with no keys left for circling, for writing or for pausing. The other computers: tutorial-layout-shortcuts-pc.test.mjs.
// In Portuguese here, in English in tutorial-layout-shortcuts-en.test.mjs (together they take too long).
import { LANGS, LOW, PANEL, WIDE, resumed, runAll, shots } from './tourpage.mjs';
import { KEYBOARD, walk } from './tourshortcuts.mjs';

const all = Object.keys(KEYBOARD).filter((k) => KEYBOARD[k][0].os === 'mac');
await runAll(LANGS.flatMap((lang) => [
  () => walk(lang, LOW, all, { enter: lang === 'en', first: true }),
  () => walk(lang, PANEL, all, { keys: ['mac'], quick: false, shoot: !!shots }),
  () => walk(lang, WIDE, ['mac']),
  () => resumed(lang, LOW, [['atalhos', 7]], KEYBOARD.mac[0]),
]));
