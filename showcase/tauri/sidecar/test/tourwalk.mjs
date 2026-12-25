// The Speaking and General menus of the guided tour in a real browser, for the tests that check their card
// (tutorial-layout.test.mjs says what is checked on every step): each state in a window of its own, from the menu before
// it to the one after. The others are in tourhome.mjs, those in between in tourmenu.mjs.
import assert from 'node:assert/strict';
import { T, bad, cardAfter, clean, click, closed, done, fill, general, inMenu, menuOf, named, picture, speakingSteps, wrong } from './tourpage.mjs';

// The steps of each menu here, in the preview's own state: a Mac, voice control on, nothing hands-free on (General: 14 to 17).
export const HERE = { topo: 5, inicio: 8, memoria: 5, recursos: 7, modelo: 23, aparencia: 4, fala: 5, escuta: 10, atalhos: 7, 'segundo-cerebro': 9, novidades: 3,
  'g-inicio': 3, 'g-conversa': 4, 'g-historico': 3, 'g-fluxos': 7, 'g-arquivos': 4, 'g-conexoes': 5, 'g-assistente': 7, live: 6, 'g-fim': 1 }; // the big window's, as the panel's preview tells of it: flows with a result, no draft and nothing else yet
const firstOf = (menu) => T.steps.find((s) => s.menu === menu.id && !s.when?.includes('strip')).id; // Home's first one is only for a strip, and there is none here
const bar = (page) => page.evaluate(() => `${document.querySelector('.bt-count b')?.textContent} ${document.querySelector('.bt-count span')?.textContent}`);
// Every step of a menu in one state, checked, on with the mouse or with Enter. There by the index to the menu
// before it and Skip this menu. The last button names the next menu and goes there, and Back comes back to it.
export async function walk(lang, size, state, { enter = false, name = null, keys = false, quick = false } = {}) {
  const talk = typeof state === 'string', menu = menuOf(talk ? 'fala' : 'geral'), n = talk ? speakingSteps(state).length : state;
  const label = `${size.width}x${size.height} ${lang}, ${menu.id}, ${talk ? state : `${n} options`}`, { page, sent } = await (talk ? general(lang, size, 14, state) : general(lang, size, n));
  const step = (stepId) => ({ action: 'step', stepId });
  const is = async (m, x, of, why) => { const now = await bar(page), want = `${named(m, T.steps.find((s) => s.menu === m.id), lang)} ${fill(T.ui.stepOf[lang], x, of)}`; if (now !== want) bad.push(`${label}: ${why}: "${now}", not "${want}"`); };
  const { before, after } = menu, way = [];
  let count = await cardAfter(page, null);
  await click(page, 'menus'); await page.click(`.bt-card [data-tour="menu:${before.id}"]`); await inMenu(page, before, lang); way.push(firstOf(before));
  await is(before, 1, HERE[before.id], 'the menu before'); await click(page, 'skippart'); await inMenu(page, menu, lang);
  count = null;
  const names = await page.evaluate(() => window.__names()), held = {};
  if (names.length !== n) bad.push(`${label}: ${names.length} options on the page: ${names.join(', ')}`);
  const steps = T.steps.filter((s) => s.menu === menu.id), at = [];
  for (let i = 0; i < names.length; i++) {
    count = await cardAfter(page, count);
    if (count == null) { bad.push(`${label}: no card for ${names[i]} (${i + 1})`); break; }
    const title = await page.textContent('.bt-step .bt-title'), step = steps.find((s) => (talk ? s.id === speakingSteps(state)[i] : s.title[lang] === title));
    if (name) await picture(page, `${name}-${String(i + 1).padStart(2, '0')}-${step?.id}`);
    at.push(step?.id);
    const p = await wrong(page, lang, menu, i, names.length, held, sent, step, { keys, quick });
    if (p.length) bad.push(`${label}, step ${i + 1} (${step?.id}): ${p.join('; ')}`);
    if (enter) await page.keyboard.press('Enter'); else await click(page, 'next');
  }
  await inMenu(page, after, lang); await is(after, 1, HERE[after.id], 'the next menu');
  await click(page, 'back'); await inMenu(page, menu, lang); await is(menu, n, n, 'and back');
  await click(page, 'x'); await closed(page); await clean(page, label);
  const told = sent.filter((m) => m.type === 'tour');
  try {
    assert.deepEqual(told.map(({ type, ...m }) => m), [{ action: 'start', mode: 'all', stepId: firstOf(T.menus[0]) }, ...[...way, ...at].map(step), { action: 'seen', menu: menu.id }, step(firstOf(after)), step(at.at(-1)), { action: 'close', reason: 'x' }]);
  } catch { bad.push(`${label}: told ${JSON.stringify(told)}`); }
  await done(page);
}
