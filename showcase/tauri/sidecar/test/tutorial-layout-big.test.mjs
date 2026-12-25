// The guided tour's card in the big window, in a real browser: all its menus in one run, from the first step to Finish, at the
// window's default and smallest size, with something on the pages and with nothing yet; two options made up here; then closed and
// opened again under the hint a closed tour leaves. Each menu on its own, in all its states: tutorial-layout-big-<menu>.test.mjs.
// In English: tutorial-layout-big-en.test.mjs. What a card has to be is written in tourbig.mjs.
import { BIG, LANGS, T, WIDE, bad, cardAfter, click, docked, done, fill, meets, mid, open, pressing, runAll, say, within } from './tourpage.mjs';
import { through } from './tourbig.mjs';
import { BIG_MENUS } from './tourstates.mjs';

// The big window's menu for the rest, made up here: two options of Assistant show the card in its column.
async function assistant(lang, size) {
  const o = await open('dashboard/index.html', `lang=${lang}&page=assistant`, size);
  await o.page.evaluate(() => {
    const words = { en: 'Words. '.repeat(20), pt: 'Palavras. '.repeat(20) }, like = BALU_TUTORIAL.steps.find((s) => s.id === 'geral-idioma');
    BALU_TUTORIAL.menus.push({ id: 'made-up', title: { en: 'Assistant', pt: 'Assistente' }, window: 'dashboard', page: 'assistant' });
    for (const t of ['#as-lang', '#as-greet']) BALU_TUTORIAL.steps.push({ ...like, id: t, menu: 'made-up', window: 'dashboard', page: 'assistant', target: t, open: null, text: words });
  });
  return o;
}
// The tour goes on (stepId) or off there, in the preview's own tour state: it sends that again by itself.
const tourOn = (page, stepId) => page.evaluate((id) => { Object.assign(window.__last.tour, { active: !!id, stepId: id }); window.__dashboard({ kind: 'state', state: window.__last }); }, stepId);
// The same in the big window, which the sidecar sends to a step.
async function bigReopened(lang, size) {
  const label = `big window ${size.width}x${size.height} ${lang}, opened again`, { page } = await assistant(lang, size), { press, shut, up, on } = pressing(page, label);
  // The preview answers the X a moment later (its own push): opened again before that, it would close again.
  const again = async () => { await page.waitForFunction(() => !window.__last.tour.active, null, { timeout: 4000 }); await tourOn(page, '#as-lang'); await up('.bt-step', 'at the first step'); };
  await tourOn(page, '#as-lang'); await on(lang, 1, 'opened');
  await shut(); await again(); await press('next'); await on(lang, 2, 'Next');
  await shut(); await again(); await press('skippart'); await up('.bt-menus', 'Skip this menu');
  await press('resume'); await on(lang, 1, 'Continue');
  await done(page);
}
async function big(lang, size) {
  const label = `big window ${size.width}x${size.height} ${lang}`, { page } = await assistant(lang, size);
  await tourOn(page, '#as-lang');
  for (const [i, sel] of ['#as-lang', '#as-greet'].entries()) {
    const count = await cardAfter(page, i ? fill(T.ui.stepOf[lang], 1, 2) : null);
    const c = await page.evaluate((s) => {
      const q = (n) => { const { left, top, right, bottom } = n.getBoundingClientRect(); return { left, top, right, bottom }; }, card = document.querySelector('.bt-root:not([hidden]) .bt-card');
      return { card: q(card), view: q(document.querySelector('.center')), win: { width: innerWidth, height: innerHeight }, words: card.innerText, cut: [card, ...card.querySelectorAll('p')].filter((n) => n.scrollHeight > n.clientHeight + 1 || n.scrollWidth > n.clientWidth + 1).map((n) => n.className),
        option: q(document.querySelector(s)), ring: q(document.querySelector('.bt-hole')), thin: document.querySelector('.bt-hole.thin') && q(document.querySelector('.bt-hole.thin')), nav: q(document.querySelector('#nav-assistant')) };
    }, sel);
    const p = docked(c, { side: 36, most: 588 });
    if (count !== fill(T.ui.stepOf[lang], i + 1, 2)) p.push(`the counter says "${count}"`);
    if (!within(c.option, c.ring) || !within(c.option, c.view) || meets(c.option, c.card)) p.push(`${sel} (${say(c.option)}) isn't in the ring (${say(c.ring)}), clear of the card (${say(c.card)})`);
    if (!c.thin || !within(c.nav, c.thin)) p.push('no thin ring on the open page in the menu');
    if (p.length) bad.push(`${label}, ${sel}: ${p.join('; ')}`);
    // A press on it, as in the panel.
    await page.mouse.click(mid(c.option).x, mid(c.option).y);
    try { await page.waitForFunction((x) => document.querySelector('.bt-card [aria-live]').textContent === x && document.querySelector('.bt-line.noted .bt-note'), T.ui.litPress[lang], { timeout: 5000 }); } catch { bad.push(`${label}, ${sel}: a press on it says nothing`); }
    if (!i) await click(page, 'next');
  }
  await done(page);
}

await runAll(LANGS.flatMap((lang) => [
  // Its real steps. What is lit and dark is read from the pixels in each menu's own test.
  ...BIG.flatMap((size) => ['', 'empty'].map((query) => () => through(lang, size, BIG_MENUS.map((m) => m.id), query || 'used', query, { pixels: false }))),
  () => bigReopened(lang, WIDE),
  ...BIG.map((size) => () => big(lang, size)),
]));
