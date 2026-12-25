// The same as tutorial-layout.test.mjs on the top of the panel, in sight on every page: in each of its states (tourhome.mjs), at the panel's own size and on the
// low screen; then closed and taken up again in the middle and at the longest step. And an update found right on the status step: the
// mascot's word for it, which takes the status line's place, waits for the tour.
// In Portuguese here, in English in tutorial-layout-top-en.test.mjs (together they take too long).
import { LANGS, LOW, T, bad, cardAfter, click, done, general, push, resumed, runAll } from './tourpage.mjs';
import { menuJobs } from './tourhome.mjs';

async function updateFound(lang) {
  const { page } = await general(lang, LOW, 14, 'fish', { query: '&updates=on', more: { update: { on: true, available: null } } });
  await click(page, 'menus'); await page.click('.bt-card [data-tour="menu:topo"]');
  await cardAfter(page, await cardAfter(page, null).then(async (n) => { await click(page, 'next'); return n; }));
  await push(page, '__panel', { update: { on: true, available: '9.9.9' } });
  const seen = await page.evaluate(() => ['saying', 'head-live'].map((id) => { const n = document.getElementById(id); return [n.classList.contains('on'), n.checkVisibility({ visibilityProperty: true })]; }));
  const title = await page.textContent('.bt-title'), want = T.steps.find((x) => x.id === 'topo-estado').title[lang];
  if (title !== want || JSON.stringify(seen) !== '[[true,false],[false,true]]') bad.push(`${lang}, an update found on "${title}": the mascot's word and the status, on and shown: ${JSON.stringify(seen)}`);
  await done(page);
}
await runAll(LANGS.flatMap((lang) => [...menuJobs(lang, 'topo'), () => resumed(lang, LOW, [['topo', 5]]), () => updateFound(lang)]));
