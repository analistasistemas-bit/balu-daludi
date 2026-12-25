// A walk through one menu of the guided tour in every state it has, in a real browser, for the tests that check a menu's card
// (tourlistening.mjs, tourshortcuts.mjs…). It checks what tutorial-layout.test.mjs checks on every step (written at the top
// of it), on this menu's options: the steps must be exactly those of the page, or of each of its tabs, in its order, with the
// tab open, named on the card and with its own thin ring. One window goes through all the states, as the panel does when
// something changes.
import { PANEL_COLUMN, T, VOICES, bad, cardAfter, clean, click, closed, docked, done, fill, general, meets, menuOf, named, picture, pressing, push, settled, tabOf, under, within, wrong } from './tourpage.mjs';

const STEPS = new Map(T.steps.map((s) => [s.id, s]));
const bar = (page) => page.evaluate(() => `${document.querySelector('.bt-count b')?.textContent} ${document.querySelector('.bt-count span')?.textContent}`);
// states: { name: [what the panel says there, the ids of the steps it has] }.
export function walker(menuId, states) {
  const MENU = menuOf(menuId), TITLE = MENU.title.en;
  // The menu in each of those states, one after the other in one window: opened by the index, every step checked, on with
  // the mouse or with Enter, then on to the next menu and back to its last step. With first: closed and taken up again at its first.
  async function walk(lang, size, names, { enter = false, keys = [], quick = true, shoot = false, first = false } = {}) {
    const { page, sent } = await general(lang, size, 14, 'fish', states[names[0]][0]);
    await cardAfter(page, null);
    const opened = sent.findIndex((m) => m.type === 'tour'), other = () => sent.slice(opened).filter((m) => m.type !== 'tour'); // before it, the panel's own words on loading
    for (const name of names) {
      const [state, ids] = states[name], n = ids.length, label = `${size.width}x${size.height} ${lang}, ${TITLE}, ${name}`, from = sent.length;
      // The state first: with the index open, a step that goes away in it takes the tour on to the nearest one.
      await push(page, '__panel', { ...VOICES.fish[0], ...state }); await settled(page); await click(page, 'menus');
      await page.click(`.bt-card [data-tour="menu:${menuId}"]`);
      let count = null, tab, at = 0; // tab: none yet, unlike null, a page without tabs
      const held = {};
      for (const [i, id] of ids.entries()) {
        count = await cardAfter(page, count);
        if (count == null) { bad.push(`${label}: no card for ${id} (${i + 1})`); break; }
        const step = STEPS.get(id);
        at = tabOf(step) === tab ? at + 1 : 0;
        // The options of the tab just opened: as many as there are steps on it.
        if (!at) {
          tab = tabOf(step);
          const there = await page.evaluate(() => window.__names()), want = ids.filter((x) => tabOf(STEPS.get(x)) === tab).length;
          if (there.length !== want) bad.push(`${label}: ${there.length} options on ${tab}, not ${want}: ${there.join(', ')}`);
        }
        if (shoot) await picture(page, `${lang}-${name}-${String(i + 1).padStart(2, '0')}-${id}`);
        const p = await wrong(page, lang, MENU, i, n, held, sent, step, { keys: keys.includes(name), quick, at, intro: first && !i && name !== names[0] }); // reopened there, that run's first card
        if (p.length) bad.push(`${label}, step ${i + 1} (${id}): ${p.join('; ')}`);
        if (enter) await page.keyboard.press('Enter'); else await click(page, 'next');
      }
      count = await cardAfter(page, count);
      if (await page.textContent('.bt-count b') !== MENU.after.title[lang]) bad.push(`${label}: the next menu: "${await bar(page)}"`);
      await click(page, 'back'); await cardAfter(page, count);
      const now = await bar(page), want = `${named(MENU, STEPS.get(ids.at(-1)), lang)} ${fill(T.ui.stepOf[lang], n, n)}`;
      if (now !== want) bad.push(`${label}: and back: "${now}", not "${want}"`);
      const told = sent.slice(from).filter((m) => m.type === 'tour' && m.action === 'step').map((m) => m.stepId), after = told.at(-2), steps = [...ids, after, ids.at(-1)];
      if (JSON.stringify(told.slice(-steps.length)) !== JSON.stringify(steps) || STEPS.get(after)?.menu !== MENU.after.id) bad.push(`${label}: told ${told.join(', ')}`);
      if (first) await reopened(page, lang, label, ids[0]);
    }
    if (opened < 0 || other().length) bad.push(`${size.width}x${size.height} ${lang}, ${TITLE}: sent ${JSON.stringify(other())}`);
    if (!sent.some((m) => m.action === 'seen' && m.menu === menuId)) bad.push(`${size.width}x${size.height} ${lang}, ${TITLE}: gone through, and not told as seen`);
    await click(page, 'x'); await closed(page); await clean(page, `${size.width}x${size.height} ${lang}, ${TITLE}`); await settled(page);
    await done(page);
  }

  // Closed on the menu's first step and taken up again there: the longest card a run can open on, with what it says of itself
  // on top of the step's own words, still under its option.
  async function reopened(page, lang, label, id) {
    const { press, shut, up, on } = pressing(page, `${label}, taken up again`), name = MENU.title[lang];
    await click(page, 'menus'); await page.click(`.bt-card [data-tour="menu:${menuId}"]`); await on(lang, 1, 'by the index', name);
    await shut(); await page.click('#nav-general'); await page.click('#pane-general [data-k="tour"]'); await up('.bt-offer', id);
    await press('resume'); await on(lang, 1, 'Continue', name);
    const title = await page.textContent('.bt-card .bt-title'), c = await page.evaluate((t) => window.__look(window.__names().indexOf(t)), title), p = docked(c, PANEL_COLUMN);
    if (c.title !== c.name) p.push(`"${c.title}" (on the screen: "${c.name}")`);
    under(id, c);
    if (!c.text.every((q) => c.rings.length === 1 && within(q, c.rings[0], 1) && !meets(q, c.card))) p.push('its option is not in the ring, clear of the card');
    if (c.intro !== T.ui.onlyShowing[lang]) p.push('the first card of a run says nothing changes');
    if (p.length) bad.push(`${label}, taken up again at ${id}: ${p.join('; ')}`);
  }
  return walk;
}
