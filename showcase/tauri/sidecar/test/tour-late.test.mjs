// The guided tour closed right after Next, while the sidecar's answer to Next is still on its way: that answer says the tour
// is open, and must not bring the card back nor take away the hint of where to find it again. Nor may the page go deaf: what
// the sidecar says after it (closed; opened again by the other window, or by a sidecar started anew) is followed, and so is
// an opening when it never says closed. The real panel and big window in a real Chrome, in both languages, on a clock that
// only this test moves; the sidecar's states are told here, in the order each case is about. Run: npm test.
import assert from 'node:assert/strict';
import { chrome } from './chromewindow.mjs';

const UI = new URL('../../../', import.meta.url), WAIT = 5000; // tour.js: how long an old state is told apart
const WINDOWS = { panel: { file: 'panel/index.html', bridge: '__panel', size: { width: 560, height: 560 } }, dashboard: { file: 'dashboard/index.html', bridge: '__dashboard', size: { width: 1200, height: 760 } } };
const GONE = { card: null, hint: false }, HINT = { card: null, hint: true };

const browser = await chrome();
for (const [win, { file, bridge, size }] of browser ? Object.entries(WINDOWS) : []) for (const lang of ['pt', 'en']) {
  const page = await browser.newPage({ viewport: size, reducedMotion: 'reduce' }), errors = [];
  page.setDefaultTimeout(60000); // only ends a test that hangs
  page.on('pageerror', (e) => errors.push(e.message));
  await page.clock.install({ time: new Date(2026, 10, 10, 15, 30) });
  // The page's own preview says its state once; from then on only this test does (window.tell).
  await page.addInitScript((name) => { let f; Object.defineProperty(window, name, { configurable: true, get: () => f && ((m) => { if (window.first) return; if (m.kind === 'state') window.first = structuredClone(m.state); f(m); }), set: (g) => { f = window.tell = g; } }); }, bridge);
  await page.goto(`${new URL(file, UI).href}?lang=${lang}`);
  await page.waitForFunction(() => window.first);
  await page.evaluate(() => document.fonts.ready);
  await page.clock.pauseAt(new Date(2026, 10, 10, 16, 30));
  const settle = () => page.clock.runFor(200);
  // Only the steps of this window, so the last one, with Finish, is here too.
  const steps = await page.evaluate((w) => { const own = BaluTour.runSteps(BALU_TUTORIAL, BaluTour.ctxOf(window.first), 'all').filter((s) => s.window === w).map((s) => s.id); BALU_TUTORIAL.steps = BALU_TUTORIAL.steps.filter((s) => own.includes(s.id)); return own; }, win);
  const [one, two, three] = steps, [before, last] = steps.slice(-2);
  assert.ok(steps.length > 5, `${win}: its steps`);

  // What the sidecar says of the tour, and what the page shows then: the step on its card, and whether the hint is up.
  const told = async (tour) => { await page.evaluate((t) => window.tell({ kind: 'state', state: { ...window.first, tour: { ...window.first.tour, ...t } } }), tour); await settle(); };
  const open = (stepId, more) => told({ active: true, stepId, ...more }), closed = (more) => told({ active: false, stepId: null, resumeStep: two, ...more });
  const shows = () => page.evaluate(() => {
    const card = document.querySelector('.bt-root:not([hidden]) .bt-card'), hint = document.querySelector('.bt-hint'), words = (n) => card.querySelector(n)?.textContent;
    return { card: card ? BALU_TUTORIAL.steps.find((s) => { const t = BaluTour.stepText(s, BaluTour.ctxOf(window.first)); return t.title === words('.bt-title') && t.text === words('.bt-text'); })?.id ?? words('.bt-title') : null, hint: !!hint && !hint.hidden };
  });
  const press = async (k) => { await page.click(`.bt-root:not([hidden]) .bt-card [data-tour="${k}"]`); await settle(); };
  // Every time a card comes up from here on, however briefly.
  const watch = () => page.evaluate(() => { window.ups = 0; window.eye?.disconnect(); const root = document.querySelector('.bt-root'); (window.eye = new MutationObserver((l) => { if (l.some((m) => m.oldValue != null) && !root.hidden) window.ups++; })).observe(root, { attributes: true, attributeFilter: ['hidden'], attributeOldValue: true }); });
  const is = async (want, what) => assert.deepEqual(await shows(), want, `${win}, ${lang}: ${what}`);
  const never = async (what) => assert.equal(await page.evaluate(() => window.ups), 0, `${win}, ${lang}: ${what}: the card never comes back`);
  // As at first: closed, and the hint's 12 seconds over.
  const anew = async () => { await closed({ resumeStep: null }); await page.clock.fastForward(13000); await settle(); await is(GONE, 'nothing up'); };
  // Next pressed on a step, not answered yet.
  const next = async (from, to) => { await anew(); await open(from); await is({ card: from, hint: false }, 'opened'); await press('next'); await is({ card: to, hint: false }, 'Next'); };

  // Next, then closed in each way a step's card has, then the answer to Next, then the answer to that.
  for (const [how, from, to, close, want] of [
    ['the X', one, two, () => press('x'), HINT],
    ['Esc', one, two, async () => { await page.keyboard.press('Escape'); await settle(); }, HINT],
    ['Finish', before, last, () => press('next'), GONE],
  ]) {
    await next(from, to); await close(); await is(want, `Next, ${how}`); await watch();
    await open(to); await is(want, `Next, ${how}, the answer to Next`);
    await closed(how === 'Finish' ? { resumeStep: null } : {}); await is(want, `Next, ${how}, both answers`);
    await never(`Next, ${how}`);
  }
  // The opening card, only on the panel: its other ways to close.
  for (const [offer, k] of win === 'panel' ? [['update', 'later'], ['update', 'skip'], ['welcome', 'notnow'], ['update', 'x']] : []) {
    await anew(); await closed({ offer, resumeStep: null }); await press(k); await is(HINT, `${offer}, ${k}`); await watch();
    await open(one); await is(HINT, `${offer}, ${k}, an old state`);
    await closed(); await is(HINT, `${offer}, ${k}, closed`);
    await never(`${offer}, ${k}`);
  }

  // Not deaf: opened again, at the step it was closed at or at another, right after the sidecar says it is closed.
  for (const step of [two, three]) {
    await next(one, two); await press('x'); await open(two); await closed();
    await open(step); await is({ card: step, hint: false }, `closed, then opened at ${step}`);
    // And without a word from the sidecar, once an old state can't be told from a new one any more.
    await next(one, two); await open(two); await press('x'); await page.clock.fastForward(WAIT); await settle(); await is(HINT, 'the X, no answer');
    await open(step); await is({ card: step, hint: false }, `the X, no answer, then opened at ${step}`);
  }
  // A sidecar started anew with the tour open: closed, then open at a step.
  await next(one, two); await open(two); await closed(); await is(GONE, 'closed by the sidecar');
  await open(two); await is({ card: two, hint: false }, 'open again by the sidecar');
  // Started again right here after the X, before any answer, by this window's own link (the panel's): it goes on, and what the
  // sidecar says next is followed at once, also with both answers joined into the last one.
  for (const joined of win === 'panel' ? [false, true] : []) {
    const how = `started again, ${joined ? 'the answers joined' : 'both answers'}`;
    await next(one, two); await press('x'); await page.click('#nav-general'); await page.click('#pane-general [data-k="tour"]'); await settle();
    await is({ card: one, hint: false }, 'started again');
    if (!joined) await closed({ resumeStep: one });
    await open(one); await is({ card: one, hint: false }, how);
    await open(three); await is({ card: three, hint: false }, `${how}, moved on from the other window`);
  }
  assert.deepEqual(errors, [], `${win}, ${lang}: no errors on the page`);
  await page.close();
  console.log(`ok   ${win}, ${lang}`);
}
await browser?.close();
console.log('tour-late.test.mjs passed');
