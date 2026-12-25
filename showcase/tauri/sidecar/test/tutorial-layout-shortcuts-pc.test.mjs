// The same as tutorial-layout.test.mjs, on the Shortcuts menu off the Mac: on Windows with and without circling, with the voice
// off, paused and not ready; on Linux; and on Linux where no app may hold a key of its own (the commands to bind instead).
// In Portuguese here, in English in tutorial-layout-shortcuts-pc-en.test.mjs (together they take too long).
import { LANGS, LOW, PANEL, WIDE, resumed, runAll, shots } from './tourpage.mjs';
import { KEYBOARD, walk } from './tourshortcuts.mjs';

// A computer has one page or the other, never first one and then the other.
const off = Object.keys(KEYBOARD).filter((k) => KEYBOARD[k][0].os !== 'mac'), pages = [off.filter((k) => !KEYBOARD[k][0].bind), off.filter((k) => KEYBOARD[k][0].bind)];
await runAll(LANGS.flatMap((lang) => [
  ...pages.flatMap((names) => [
    () => walk(lang, LOW, names, { enter: lang === 'en', first: true }),
    () => walk(lang, PANEL, names, { keys: [names[0]], quick: false, shoot: !!shots }),
    () => walk(lang, WIDE, [names[0]]),
  ]),
  () => resumed(lang, LOW, [['atalhos', 5]], KEYBOARD.wayland[0]),
]));
