// The guided tour's card in a real browser: the real panel page (its preview), at the panel's real size and on a low
// screen, in Portuguese here and in English in tutorial-layout-en.test.mjs (together they take too long): every step of the
// Speaking menu with each voice provider, with and without its key or its app. The other menus have a test each that checks the
// same (tutorial-layout-<menu>.test.mjs), and the big window too (…-big). The options are found
// on the page here, without asking the tour: the steps must be exactly those, in that order, so a step
// whose place vanished (the tour would pass over it) or an option without a step fails.
// On each step:
//   - the card is whole, at the bottom of the page's column, never over the sidebar or the top, with no text cut;
//   - the option (its name, its description and its control) is in view, ringed, lit and clear of the card, everything
//     else is dark (read from the pixels), and the card's title is the option's name on the screen, letter by letter;
//   - the page open is the menu's, and the thin ring in the sidebar is on it, and another on its tab, if it has tabs; the counter says x of the options there are;
//   - the ring touches no other words, and an option's controls are on one line;
//   - Skip, Back and Next stay where they were; Next has the focus; real presses on the lit option, with the mouse or
//     with Enter, Space and the arrows, change nothing: the card says so, whole, with nothing moved, each time, to a
//     screen reader too, and no longer on the next step. The first card, and no other, says it before.
// Then: from a menu to the next and back, the index, the total changing under a step, closing (nothing left behind on the
// page), opened again at once under the hint a closed tour leaves (no press may land on it), and taken up again in the middle
// and at the longest step of each menu.
// It needs Google Chrome and playwright-core (not a dependency of the app): without either it prints SKIP and passes,
// or fails with BALU_REQUIRE_CHROME=1 (a release check, where a skip would hide that nothing was checked).
// Nothing here waits a fixed time: each step waits for its own card, with every movement off (prefers-reduced-motion).
import { EXPAND, LANGS, LOW, PANEL, PANEL_COLUMN, T, VOICES, bad, cardAfter, clean, click, closed, docked, done, fill, general, menuOf, pressing, push, resumed, runAll, settled, shots, skipTo } from './tourpage.mjs';
import { HERE, walk } from './tourwalk.mjs';

// The index, the total changing under a step, and Esc: from the middle of the tour.
async function around(lang) {
  const label = `${lang}, around`, { page, sent } = await general(lang, PANEL, 16), last = () => page.evaluate(() => ({ count: document.querySelector('.bt-count span')?.textContent, title: document.querySelector('.bt-title')?.textContent, focus: document.activeElement?.dataset?.tour }));
  let count = await skipTo(page, 'geral');
  for (let i = 0; i < 8; i++) { await click(page, 'next'); count = await cardAfter(page, count); }
  const step = T.steps.find((s) => s.id === 'geral-sincronizar'), here = async (of, why) => {
    const x = await last();
    if (x.count !== fill(T.ui.stepOf[lang], 9, of) || x.title !== step.title[lang] || x.focus !== 'next') bad.push(`${label}: ${why}: ${JSON.stringify(x)}`);
    const p = docked(await page.evaluate(() => window.__look(8)), PANEL_COLUMN);
    if (p.length) bad.push(`${label}: ${why}: ${p.join('; ')}`);
  };
  await here(16, 'at the ninth');
  // An error comes, and goes: a step more, a step less, the same step on.
  await push(page, '__panel', { problem: { code: 'E30', at: 0 } }); await settled(page);
  await here(17, 'an error came');
  await push(page, '__panel', { problem: null }); await settled(page);
  await here(16, 'the error went');
  // The index (by Skip on the last menu too, in the big window): every menu with its steps, the page let go, the step kept,
  // nothing seen (the menus passed over by Skip neither).
  const want = T.menus.map((m) => [m.title[lang], { ...HERE, geral: 16 }[m.id]]).map(([m, k]) => [m, k === 1 ? { en: '1 step', pt: '1 passo' }[lang] : fill(T.ui.menuSteps[lang], k)]);
  for (const k of ['menus']) {
    await click(page, k); await page.waitForSelector('.bt-menus'); await settled(page); await clean(page, `${label}, index`);
    const x = await page.evaluate(() => ({ ...window.__look(0), rows: [...document.querySelectorAll('.bt-menu')].map((n) => [...n.children].map((c) => c.textContent)), on: document.querySelector('.bt-menus [data-tour="resume"]')?.textContent }));
    const p = docked(x, PANEL_COLUMN);
    if (JSON.stringify(x.rows) !== JSON.stringify(want)) p.push(`menus ${JSON.stringify(x.rows)}`);
    if (x.on !== fill(T.ui.resume[lang], 9, 16, menuOf('geral').title[lang])) p.push(`"${x.on}"`);
    if (p.length) bad.push(`${label}, index by ${k}: ${p.join('; ')}`);
    await click(page, 'resume'); await cardAfter(page, null);
    await here(16, 'back from the index');
  }
  if (sent.some((m) => m.action === 'seen')) bad.push(`${label}: a menu told as seen half way`);
  // A menu gone through to its last step is marked in the index, and only that one.
  await click(page, 'menus'); await page.click('.bt-card [data-tour="menu:fala"]'); count = await cardAfter(page, null);
  for (let i = 1; i < HERE.fala; i++) { await click(page, 'next'); count = await cardAfter(page, count); }
  await click(page, 'menus'); await page.waitForSelector('.bt-menus');
  const rows = await page.evaluate(() => [...document.querySelectorAll('.bt-menu')].map((n) => !!n.querySelector('.bt-seen')));
  if (JSON.stringify(rows) !== JSON.stringify(T.menus.map((m) => m.id === 'fala'))) bad.push(`${label}: seen in the index: ${JSON.stringify(rows)}`);
  await click(page, 'resume'); await cardAfter(page, null);
  await page.keyboard.press('Escape'); await closed(page); await clean(page, `${label}, Esc`);
  if (JSON.stringify(sent.at(-1)) !== JSON.stringify({ type: 'tour', action: 'close', reason: 'esc' })) bad.push(`${label}: Esc told ${JSON.stringify(sent.at(-1))}`);
  await done(page);
}
async function reopened(lang, size) {
  const label = `${size.width}x${size.height} ${lang}, opened again`, { page, sent } = await general(lang, size, 14, 'gemini'), { press, shut, up, on } = pressing(page, label);
  // The link is in General; the closed tour may have left another page open.
  const again = async () => { try { await page.click('#nav-general', { timeout: 4000 }); await page.click('#pane-general [data-k="tour"]', { timeout: 4000 }); } catch { bad.push(`${label}: the hint is over the link it names`); } };
  const [topo, inicio, memoria, recursos, modelo, aparencia, fala, escuta, atalhos, geral, cerebro, novidades] = T.menus.filter((m) => m.window === 'panel').map((m) => m.title[lang]);
  const skip = async (menu) => { await press('skippart'); await on(lang, 1, 'Skip this menu', menu); };
  // Back over a menu's start is the last step of the one before, and Next is there again.
  const turn = async (n, before, menu) => { await press('back'); await on(lang, n, 'Back', before); await press('next'); await on(lang, 1, 'Next', menu); };
  await on(lang, 1, 'opened', topo);
  await shut(); await again(); await up('.bt-step', 'at the first step');
  await press('next'); await on(lang, 2, 'Next', topo);
  await skip(inicio); await skip(memoria);
  await press('next'); await on(lang, 2, 'Next', memoria);
  await shut(); await again(); await up('.bt-offer', 'in the middle');
  await press('resume'); await on(lang, 2, 'Continue', memoria);
  await shut(); await again(); await up('.bt-offer', 'in the middle');
  await press('restart'); await on(lang, 1, 'From the beginning', topo);
  await shut(); await again(); await up('.bt-step', 'at the first step');
  await skip(inicio); await turn(HERE.topo, topo, inicio);
  for (const m of [memoria, recursos, modelo, aparencia]) await skip(m);
  await turn(HERE.modelo, modelo, aparencia);
  await skip(fala); await turn(HERE.aparencia, aparencia, fala);
  await skip(escuta); await turn(6, fala, escuta);
  await skip(atalhos); await turn(HERE.escuta, escuta, atalhos);
  await skip(geral); await turn(HERE.atalhos, atalhos, geral);
  await skip(cerebro); await turn(14, geral, cerebro);
  await skip(novidades);
  await press('skippart'); await closed(page); // on to Home, in the big window
  if (JSON.stringify(sent.at(-1)) !== JSON.stringify(EXPAND)) bad.push(`${label}: Skip What's new told ${JSON.stringify(sent.at(-1))}`);
  await done(page);
}
// Three pages at a time: each voice at the panel's own size; on the low screen, where there's the least room, those with the
// most steps and the longest words.
await runAll(LANGS.flatMap((lang) => [
  ...Object.keys(VOICES).map((v) => () => walk(lang, PANEL, v, { enter: lang === 'en', name: shots ? `${lang}-${v}` : null, keys: v === 'gemini', quick: v !== 'gemini' })),
  ...['gemini', 'eleven', 'elevennokey', 'studio', 'fishfree'].map((v) => () => walk(lang, LOW, v, { quick: true })),
  () => resumed(lang, LOW, [['fala', 6]]),
  () => around(lang),
  ...[PANEL, LOW].map((size) => () => reopened(lang, size)),
]));
