// The guided tour's card in the big window, in a real browser: the walk its menus' tests share
// (tutorial-layout-big-<menu>.test.mjs, one per menu, and …-big for all of them in a row), through the states of
// tourstates.mjs, at the window's smallest size and at its own. The steps, their order and their words are those written
// there, not what the tour says. On each step:
//   - the card is whole, at the bottom of the page's column (at its top for the message field and its buttons, which are always
//     at the bottom), with no text cut, and says that menu, "x of y", that title, that text and that example;
//   - one ring, clear of the card, around the whole option; or, when the option is taller than the room over the card, from
//     its top down to the card. Its words are lit, the others dark (read from the pixels), and no other step's place is in it;
//   - the page open is the step's, with a thin ring on its name in the menu; a step of the Live column stays on the page there was;
//   - Back and Next stay where they were, Next has the focus and names the menu after on the last step;
//   - a press on the option, with the mouse or with Enter, changes nothing and sends nothing: the card says why.
// Then: on to the menu after and back, Skip this menu, Finish at the very end, the menu told as seen; closed and taken up
// again in the middle and at the longest step.
// Nothing here waits a fixed time: each step waits for its own card and for the window to hear of it.
import { BIG, LANGS, T, WIDE, bad, brightness, click, closed, docked, done, fill, meets, menuOf, mid, open, pressing, runAll, say, settled, within } from './tourpage.mjs';
import { BIG_MENUS, STATES, stepsIn } from './tourstates.mjs';

const FIRST = BIG_MENUS[0].id, LAST = BIG_MENUS.at(-1).id;
const UP = new Set(['grande-falar', 'grande-escrever', 'grande-enviar']); // the card is at the top for these
const COLUMN = { side: 36, most: 588 };
const ASKS = /_(get|list)$/; // what a page asks for to draw itself: it changes nothing
const OPENING = (menu) => T.steps.find((s) => s.menu === menu && s.open).open; // what a menu's first card says of it
const near = (a, b, by = 1) => Math.abs(a - b) <= by;
const same = (a, b) => ['left', 'top', 'right', 'bottom'].every((k) => near(a[k], b[k], 0.1));
const over = (a, b) => ({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) });

// ---------- in the page ----------
function inBig() {
  const PRESS = 'button, a[href], select, input, textarea, summary';
  const plain = (n) => { const { left, top, right, bottom } = n.getBoundingClientRect(); return { left, top, right, bottom }; };
  const shown = (n) => n.getClientRects().length > 0 && n.checkVisibility(); // what a closed list holds has a box, but isn't drawn
  const inside = (q, b) => q.left >= b.left - 1 && q.top >= b.top - 1 && q.right <= b.right + 1 && q.bottom <= b.bottom + 1;
  // The lines of its text that can be read: not those cut or scrolled away by a box around them.
  const lines = (n) => {
    const out = [], w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode(); t; t = w.nextNode()) {
      if (!t.data.trim() || t.parentElement.closest('.sr-only')) continue;
      const boxes = [{ left: 0, top: 0, right: innerWidth, bottom: innerHeight }];
      for (let a = t.parentElement; a; a = a.parentElement) if (getComputedStyle(a).overflow !== 'visible') boxes.push(plain(a));
      const r = document.createRange(); r.selectNodeContents(t);
      for (const { left, top, right, bottom } of r.getClientRects()) if (right - left > 2 && bottom - top > 2 && boxes.every((b) => inside({ left, top, right, bottom }, b))) out.push({ left, top, right, bottom, text: t.data.trim().slice(0, 30) });
    }
    return out;
  };
  const hears = new WeakSet();
  window.__heard = 0; // how many times a screen reader was told something by the card
  window.__big = (sel, others) => {
    const card = document.querySelector('.bt-root:not([hidden]) .bt-card'), on = document.querySelector(sel);
    if (!card || !on || !shown(on)) return { card: !!card };
    const live = card.querySelector('[aria-live]');
    if (!hears.has(live)) { hears.add(live); new MutationObserver(() => { if (live.textContent) window.__heard++; }).observe(live, { childList: true, characterData: true, subtree: true }); }
    const text = (q) => card.querySelector(q)?.textContent ?? null, b = (k) => { const n = card.querySelector(`[data-tour="${k}"]`); return n && { ...plain(n), text: n.textContent, off: n.disabled }; };
    const rings = [...document.querySelectorAll('.bt-hole:not([hidden])')], open = document.querySelector('.navi[aria-current="page"]');
    const aside = [...document.querySelectorAll('.navi:not([aria-current="page"]), #center :is(h1, h2, h3, label, legend, button, p), #live :is(h2, h3, button, p)')].filter((n) => shown(n) && !on.contains(n) && !n.contains(on));
    return {
      card: plain(card), view: plain(document.querySelector('#center')), win: { width: innerWidth, height: innerHeight }, words: card.innerText,
      cut: [card, ...card.querySelectorAll('p, button, b, span')].filter((n) => (n.scrollHeight > n.clientHeight + 1 && n.clientHeight) || (n.scrollWidth > n.clientWidth + 1 && n.clientWidth)).map((n) => n.className || n.tagName),
      menu: text('.bt-count b'), count: text('.bt-count span'), title: text('.bt-title'), text: text('.bt-text'), example: text('.bt-say'), opening: text('.bt-open'), intro: text('.bt-intro'),
      noted: !!card.querySelector('.bt-line.noted .bt-note'), says: live.textContent, focus: document.activeElement?.dataset?.tour ?? null,
      back: b('back'), next: b('next'), skip: b('skippart'), catalog: b('catalog'),
      option: plain(on), lines: lines(on), aside: aside.map((n) => lines(n)[0]).filter(Boolean),
      rings: rings.filter((r) => !r.classList.contains('thin')).map(plain), thin: rings.filter((r) => r.classList.contains('thin')).map(plain),
      page: open?.dataset.page, nav: open && plain(open),
      // The places of the other steps on this page: the first of each, as the tour takes it.
      others: others.flatMap(([id, q]) => { const n = document.querySelector(q); return n && shown(n) && !n.contains(on) && !on.contains(n) ? [{ id, ...plain(n) }] : []; }),
    };
  };
  // The focus on the option's own control: whether it took it (one that is off can't).
  window.__focusIn = (sel) => { const n = document.querySelector(sel), c = n.matches(PRESS) ? n : [...n.querySelectorAll(PRESS)].find(shown); c?.focus({ preventScroll: true }); return !!c && document.activeElement === c; };
}
// The big window with the tour on at that step, as the panel hands it over: { page, sent }. An empty one always gets its
// letters late: the ring once stayed under a card placed before them.
export async function bigAt(lang, size, id, query) {
  const o = await open('dashboard/index.html', `lang=${lang}&page=home&tour=${id}&${query}`, size, /\bempty\b/.test(query)); o.page.lang = lang;
  await o.page.evaluate(inBig);
  return o;
}

// ---------- which step ----------
// Those menus' steps in that state at that height, each with what its card has to say besides its words.
export const stepsOf = (menus, query, lang, height) => menus.flatMap((id) => stepsIn(id, query, lang, height).map((s, i, all) => ({ ...s, menu: id, of: all, at: i, count: fill(T.ui.stepOf[lang], i + 1, all.length), last: i === all.length - 1 })));
// The tour is on that step, drawn, its page with what it has, and the window has heard of it (which answers a moment later:
// gone on before, that answer would bring the step back). False when it never gets there: what is there goes in the list.
export async function reach(page, s, label) {
  const want = [menuOf(s.menu).title[page.lang], s.count, s.id];
  try {
    await page.waitForFunction(([menu, count, id]) => {
      const n = document.querySelector('.bt-root:not([hidden]) .bt-step .bt-count');
      return n?.querySelector('b').textContent === menu && n.querySelector('span').textContent === count && window.__last.tour.stepId === id
        && ![...document.querySelectorAll('#center .hist-note')].some((x) => /^(Loading|Carregando)/.test(x.textContent));
    }, want, { timeout: 30000 });
    await settled(page);
    return true;
  } catch {
    bad.push(`${label}: not on ${want.join(', ')}, but on ${await page.evaluate(() => `${document.querySelector('.bt-root:not([hidden]) .bt-count')?.innerText ?? 'no card'} (told ${window.__last.tour.stepId})`)}`);
    return false;
  }
}

// ---------- one step ----------
// Everything wrong with that step's card. held: where the buttons were; first: the first card of this run, which says too that
// nothing changes; on: the page that was open; pixels: read what is lit and what is dark; keys: Enter on it too.
async function wrong(page, lang, s, { held, first, on, sent, pixels, keys }) {
  const others = T.steps.filter((x) => x.window === 'dashboard' && x.id !== s.id && (x.page ?? on) === (s.page ?? on)).map((x) => [x.id, x.target]);
  const look = () => page.evaluate(([q, o]) => window.__big(q, o), [s.target, others]);
  // What a page has can come while it is measured: looked at again until it is the same before and after.
  let c, dark = [], places = [], lit = [];
  for (let k = 0; k < 6; k++) {
    c = await look();
    if (!c.option) return [`no ${s.target} on the screen`];
    if (!c.rings.length) break;
    const seen = over(c.option, c.rings[0]);
    places = c.lines.filter((q) => within(q, c.rings[0], 1)); if (!places.length) places = [{ ...seen, text: 'its place' }]; // a field, a drawing: no text of its own
    dark = c.aside.filter((q) => !meets(q, c.card) && ![...c.rings, ...c.thin].some((r) => meets(r, q)) && within(q, { left: 0, top: 0, right: c.win.width, bottom: c.win.height })).slice(0, 14);
    lit = pixels ? await brightness(page, [...places, ...dark]) : [];
    const now = await look();
    if (now.option && now.rings.length === c.rings.length && same(now.option, c.option) && same(now.card, c.card) && now.rings.every((r, i) => same(r, c.rings[i])) && now.lines.length === c.lines.length) break;
  }
  const up = UP.has(s.id), out = docked(c, { ...COLUMN, up }), [ring] = c.rings, menu = menuOf(s.menu);
  // Its words.
  for (const [k, got, want] of [['menu', c.menu, menu.title[lang]], ['counter', c.count, s.count], ['title', c.title, s.title], ['text', c.text, s.text], ['example', c.example, s.example], ['opening line', c.opening, s.at ? null : OPENING(s.menu)[lang]], ['first words', c.intro, first ? T.ui.onlyShowing[lang] : null]]) if (got !== want) out.push(`the ${k} says "${got}", not "${want}"`);
  if (c.noted || c.says) out.push('says the option was pressed, and it was not');
  // Its place.
  if (c.rings.length !== 1) return [...out, `${c.rings.length} rings`];
  if (meets(ring, c.card)) out.push(`the ring (${say(ring)}) is under the card (${say(c.card)})`);
  if (!within(ring, { left: 0, top: 0, right: c.win.width, bottom: c.win.height }, 6)) out.push(`the ring (${say(ring)}) goes out of the window`);
  const tall = !up && meets({ ...c.option, top: 0, bottom: 1 }, { ...c.card, top: 0, bottom: 1 }) && c.option.bottom - c.option.top > c.card.top - Math.max(0, c.view.top) - 13; // what it takes with its ring and a little air
  if (!within(tall ? { ...c.option, bottom: Math.min(c.option.bottom, ring.bottom) } : c.option, ring)) out.push(`its place (${say(c.option)}) isn't ${tall ? 'at the top of' : 'in'} the ring (${say(ring)})`);
  if (tall && ring.bottom < c.card.top - 14) out.push(`the ring (${say(ring)}) stops before the card (${say(c.card)})`);
  if (c.lines.length && (tall ? !within(c.lines[0], ring, 1) && !c.lines.some((q) => within(q, ring, 1)) : !c.lines.every((q) => within(q, ring, 1)))) out.push(`words of it out of the ring: ${c.lines.filter((q) => !within(q, ring, 1)).map((q) => q.text).join(', ')}`);
  for (const o of c.others) if (within({ left: mid(o).x, right: mid(o).x, top: mid(o).y, bottom: mid(o).y }, ring)) out.push(`the ring has ${o.id} in it too`);
  if (pixels && dark.length < 5) out.push(`only ${dark.length} dark places to compare with`);
  lit.forEach((v, i) => { const q = places[i] ?? dark[i - places.length]; if (i < places.length ? v < 0.95 : v > 0.6) out.push(`"${q.text}" is ${i < places.length ? 'dark' : "lit and isn't this step's"} (${v.toFixed(2)})`); });
  // Its page.
  if (c.page !== on) out.push(`page ${c.page} open, not ${on}`);
  if (s.page ? c.thin.length !== 1 || !within(c.nav, c.thin[0]) : c.thin.length) out.push(`${c.thin.length} thin rings${s.page ? `, none on ${s.page} in the menu` : ''}`);
  // The buttons. The last step's says the name of the menu after, which may take it more room, to the left.
  const end = s.last && !menu.after, words = { skip: end ? null : T.ui.skipPart[lang], back: T.ui.back[lang], next: end ? T.ui.finish[lang] : s.last ? fill(T.ui.nextMenu[lang], menu.after.title[lang]) : T.ui.next[lang], catalog: end ? T.ui.openCatalog[lang] : null };
  for (const [k, want] of Object.entries(words)) {
    const q = c[k];
    if ((q?.text ?? null) !== want) out.push(`${k} says ${q?.text}, not ${want}`);
    if (!q) continue;
    if (!within(q, c.card)) out.push(`${k} is out of the card`);
    if (q.off) out.push(`${k} is off`);
    if (Object.keys(words).some((x) => x !== k && c[x] && meets(q, c[x]))) out.push(`${k} is over another button`);
    const was = held[`${k} ${up}`] ??= q;
    if (!near(q.top, was.top) || !near(q.bottom, was.bottom) || (k === 'next' && !near(q.right, was.right)) || (!s.last && !same(q, was) && !near(q.left, was.left))) out.push(`${k} moved: ${say(q)}, it was at ${say(was)}`);
  }
  if (c.focus !== 'next') out.push(`the focus is on ${c.focus}, not on Next`);
  // Real presses on it: nothing goes out and nothing moves; the card says why.
  const went = () => sent.filter((m) => !ASKS.test(m.type)), before = went().length, at = mid(over(c.option, ring));
  const presses = [['a press on it', async () => { await page.mouse.click(at.x, at.y); return true; }]];
  if (keys) presses.push(['Enter on it', async () => { const took = await page.evaluate((q) => window.__focusIn(q), s.target); if (took) await page.keyboard.press('Enter'); return took; }]);
  for (const [what, press] of presses) {
    const n = await page.evaluate(() => window.__heard);
    if (!await press()) continue;
    try { await page.waitForFunction((x) => window.__heard > x, n, { timeout: 10000 }); } catch { out.push(`${what}: nothing said to a screen reader`); }
    const a = await look();
    if (!a.option) { out.push(`${what} took it away`); break; }
    if (!a.noted || a.says !== T.ui.litPress[lang]) out.push(`${what}: the card doesn't say why nothing changed`);
    if (a.cut.length) out.push(`${what}: its words are cut`);
    if (!same(a.card, c.card) || !a.rings[0] || !same(a.rings[0], ring) || !same(a.next, c.next) || a.count !== c.count || a.title !== c.title || a.page !== c.page) out.push(`${what} changed something`);
    if (went().length !== before) { out.push(`${what} sent ${JSON.stringify(went().slice(before))}`); break; }
  }
  if (keys) await page.focus('.bt-card [data-tour="next"]');
  return out;
}

// ---------- the walks ----------
// Through those menus in that state, one step after the other, on with the mouse or with Enter; then on to the menu after and
// back to the last step, or, at the very end, Finish. shoot: called on each step, for the pictures.
export async function through(lang, size, menus, name, query, { pixels = true, enter = false, keys = false, shoot = null } = {}) {
  const label = `big window ${size.width}x${size.height} ${lang}, ${name}`, steps = stepsOf(menus, query, lang, size.height);
  const { page, sent } = await bigAt(lang, size, steps[0].id, query), held = {};
  let on = 'home', ok = true;
  const go = async () => { if (enter) await page.keyboard.press('Enter'); else await click(page, 'next'); };
  for (const [i, s] of steps.entries()) {
    if (i) await go();
    ok = await reach(page, s, label);
    if (!ok) break;
    on = s.page ?? on;
    if (shoot) { await shoot(page, s); continue; }
    const p = await wrong(page, lang, s, { held, first: !i, on, sent, pixels, keys });
    if (p.length) bad.push(`${label}, ${s.id}: ${p.join('; ')}`);
  }
  if (ok && !shoot) {
    const last = steps.at(-1), after = menuOf(last.menu).after;
    await go();
    const told = steps.slice(1).map((s) => s.id);
    if (after) {
      const [next] = stepsOf([after.id], query, lang, size.height);
      if (await reach(page, next, `${label}, the menu after`)) { await click(page, 'back'); await reach(page, last, `${label}, and back`); }
      told.push(next.id, last.id);
      await click(page, 'x');
    }
    await closed(page);
    const tours = sent.filter((m) => m.type === 'tour'), did = tours.filter((m) => m.action === 'step').map((m) => m.stepId), seen = tours.filter((m) => m.action === 'seen').map((m) => m.menu);
    if (JSON.stringify(did) !== JSON.stringify(told)) bad.push(`${label}: told ${did.join(', ')}`);
    if (JSON.stringify(seen) !== JSON.stringify([...new Set([...menus, ...(after && stepsOf([after.id], query, lang, size.height).length === 1 ? [after.id] : [])])])) bad.push(`${label}: seen ${seen.join(', ')}`);
    if (tours.at(-1)?.action !== 'close' || tours.at(-1).reason !== (after ? 'x' : 'done')) bad.push(`${label}: closed with ${JSON.stringify(tours.at(-1))}`);
    const more = sent.filter((m) => !['tour', 'dashboard'].includes(m.type) && !ASKS.test(m.type));
    if (more.length || sent.some((m) => m.type === 'dashboard' && m.action !== 'open')) bad.push(`${label}: sent ${JSON.stringify(sent.filter((m) => m.type !== 'tour'))}`);
    await clean(page, label);
  }
  await done(page);
}
// Nothing of the tour is left on the page: no room made at the end of a list.
async function clean(page, label) {
  const left = await page.evaluate(() => [...document.querySelectorAll('.bt-room, [style*="--bt-room"]')].map((n) => n.id || n.className));
  if (left.length) bad.push(`${label}: left on the page: ${left.join(', ')}`);
}

// The ways out of the menu: Back from its first step and Skip this menu, or at the very end the index and the list of all there is.
async function around(lang, size, id) {
  const label = `big window ${size.width}x${size.height} ${lang}, around ${id}`, menu = menuOf(id), [first] = stepsOf([id], '', lang, size.height), at = () => bigAt(lang, size, first.id, '');
  {
    const { page, sent } = await at();
    if (await reach(page, first, label)) {
      if (id === FIRST) {
        // Its Back is the panel's last step: this window steps aside, with the tour still on.
        await click(page, 'back'); await closed(page);
        const [step, then, ...more] = sent.filter((m) => m.type === 'tour' || (m.type === 'dashboard' && m.action !== 'open')), panel = T.steps.findLast((s) => s.menu === menu.before.id);
        if (step?.stepId !== panel.id || then?.action !== 'collapse' || more.length) bad.push(`${label}: Back sent ${JSON.stringify([step, then, ...more])}`);
      } else {
        const before = stepsOf([menu.before.id], '', lang, size.height).at(-1);
        await click(page, 'back'); await reach(page, before, `${label}, Back`);
      }
    }
    await done(page);
  }
  const { page, sent } = await at();
  if (await reach(page, first, label)) {
    if (id !== LAST) {
      await click(page, 'skippart');
      await reach(page, stepsOf([menu.after.id], '', lang, size.height)[0], `${label}, Skip`);
      if (first.of.length > 1 && sent.some((m) => m.action === 'seen' && m.menu === id)) bad.push(`${label}: skipped, and told as seen`);
    } else {
      // The index: every menu with how many steps it has here, all of them within reach in the card, and Continue under them.
      await click(page, 'menus'); await page.waitForSelector('.bt-root:not([hidden]) .bt-menus'); await settled(page);
      const x = await page.evaluate(() => {
        const q = (n) => { const { left, top, right, bottom } = n.getBoundingClientRect(); return { left, top, right, bottom }; }, card = document.querySelector('.bt-card'), list = card.querySelector('.bt-index'), rows = [...card.querySelectorAll('.bt-menu')];
        const reached = rows.map((n) => { n.scrollIntoView({ block: 'nearest' }); return [n.dataset.tour.slice(5), n.lastElementChild.textContent, q(n), q(list)]; });
        return { card: q(card), view: q(document.querySelector('#center')), win: { width: innerWidth, height: innerHeight }, words: card.innerText, cut: card.scrollHeight > card.clientHeight + 1 ? ['the index'] : [], rows: reached, title: q(card.querySelector('.bt-title')), go: q(card.querySelector('[data-tour="resume"]')) };
      }), p = docked(x, COLUMN);
      for (const [k, q] of [['its title', x.title], ['Continue', x.go]]) if (!within(q, x.card) || x.rows.some(([, , r, l]) => meets(over(r, l), q))) p.push(`${k} is under the list or out of the card`);
      for (const [m, , q, l] of x.rows) if (!within(q, l) || !within(q, x.card)) p.push(`${m} is out of reach`);
      const want = BIG_MENUS.map((m) => [m.id, stepsIn(m.id, '', lang, size.height).length]).map(([m, n]) => [m, n === 1 ? T.ui.menuOneStep[lang] : fill(T.ui.menuSteps[lang], n)]), got = x.rows.filter(([m]) => want.some(([w]) => w === m)).map(([m, n]) => [m, n]);
      if (JSON.stringify(got) !== JSON.stringify(want)) p.push(`the index says ${JSON.stringify(got)}`);
      if (p.length) bad.push(`${label}, the index: ${p.join('; ')}`);
      await click(page, 'resume'); await reach(page, first, `${label}, Continue`);
      await click(page, 'catalog'); await closed(page);
      const out = sent.filter((m) => m.type === 'tour').slice(-2);
      if (out[0]?.action !== 'close' || out[0].reason !== 'done' || out[1]?.action !== 'catalog') bad.push(`${label}: "${T.ui.openCatalog[lang]}" sent ${JSON.stringify(out)}`);
    }
  }
  await done(page);
}

// Closed with its × in the middle and at the longest step, and taken up again there, as the panel's Continue does: the step the
// app is told to keep, then the same card, whole, first of its run.
async function resumed(lang, size, id) {
  const label = `big window ${size.width}x${size.height} ${lang}, ${id} taken up again`, steps = stepsOf([id], '', lang, size.height), long = steps.map((s) => s.text.length);
  const { page, sent } = await bigAt(lang, size, steps[0].id, ''), { shut } = pressing(page, label);
  // The preview answers the × a moment later: opened again before that, it would close again.
  const again = async (s) => {
    try { await page.waitForFunction((x) => !window.__last.tour.active && window.__last.tour.resumeStep === x, s.id, { timeout: 10000 }); } catch { bad.push(`${label}: closed at ${s.id}, and Continue would go to ${await page.evaluate(() => window.__last.tour.resumeStep)}`); }
    await page.evaluate((x) => { Object.assign(window.__last.tour, { active: true, stepId: x }); window.__dashboard({ kind: 'state', state: window.__last }); }, s.id);
  };
  let on = 'home', at = 0;
  for (const x of [...new Set([Math.ceil(steps.length / 2) - 1, long.indexOf(Math.max(...long))])].sort((a, b) => a - b)) {
    for (; at < x; at++) { if (!await reach(page, steps[at], label)) return done(page); on = steps[at].page ?? on; await click(page, 'next'); }
    const s = steps[x]; on = s.page ?? on;
    if (!await reach(page, s, label)) return done(page);
    await shut(); await clean(page, label);
    const [close] = sent.slice(-1); if (close?.action !== 'close' || close.reason !== 'x') bad.push(`${label}: the × at ${s.id} sent ${JSON.stringify(close)}`);
    await again(s);
    if (!await reach(page, s, label)) return done(page);
    const p = await wrong(page, lang, s, { held: {}, first: true, on, sent, pixels: true, keys: false });
    if (await page.evaluate(() => { const n = document.querySelector('.bt-hint'); return !!n && !n.hidden; })) p.push('the hint is over the card');
    if (p.length) bad.push(`${label}, ${s.id}: ${p.join('; ')}`);
  }
  await done(page);
}

// A menu's whole test: every state at the smallest size, where there is the least room; the first two at the window's own;
// the ways out; and taken up again.
export const menuTest = (id) => runAll(LANGS.flatMap((lang) => {
  const all = Object.entries(STATES[id]);
  return [
    ...all.map(([name, query], i) => () => through(lang, WIDE, [id], `${id}, ${name}`, query, { keys: !i, enter: i % 2 === 1 })),
    ...all.slice(0, 2).map(([name, query]) => () => through(lang, BIG[0], [id], `${id}, ${name}`, query)),
    () => around(lang, WIDE, id), () => resumed(lang, WIDE, id),
  ];
}));
