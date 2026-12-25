// The same as tutorial-layout.test.mjs on What's new, up to the big window: in each of its states (tourhome.mjs), at the panel's own size and on the
// low screen; then closed and taken up again in the middle and at the longest step.
// In Portuguese here, in English in tutorial-layout-news-en.test.mjs (together they take too long).
import { LANGS, LOW, resumed, runAll } from './tourpage.mjs';
import { menuJobs } from './tourhome.mjs';

await runAll(LANGS.flatMap((lang) => [...menuJobs(lang, 'novidades'), () => resumed(lang, LOW, [['novidades', 3]])]));
