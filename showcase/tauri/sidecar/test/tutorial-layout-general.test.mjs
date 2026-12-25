// The same as tutorial-layout.test.mjs, on General: with the options that come and go off and on (14, 15, 16
// and 17 steps). What each state adds is drawn at the panel's own size; the low screen, where there's the least room, has them
// all and, with Allow off, the longest text; and the size of the big window at its smallest.
// In Portuguese here, in English in tutorial-layout-general-en.test.mjs (together they take too long).
import { CASES, LANGS, LOW, PANEL, WIDE, resumed, runAll, shots } from './tourpage.mjs';
import { walk } from './tourwalk.mjs';

await runAll(LANGS.flatMap((lang) => [
  ...CASES.map(([n]) => () => walk(lang, PANEL, n, { enter: lang === 'en', name: shots && n === 17 ? `${lang}-all` : null, keys: n === 17 })).reverse(),
  () => walk(lang, WIDE, 17, { quick: true }),
  ...[17, 14].map((n) => () => walk(lang, LOW, n, { quick: true })),
  () => resumed(lang, LOW, [['geral', 14]]),
]));
