// The guided tour in the big window (showcase/dashboard): the page loads the shared engine and words, mounts it as the
// 'dashboard' window, picks the tour up from state.tour at a step of its own, lights each step's real place, sends the
// tour's close before Collapse, and Esc closes only the tour. Its real steps, in every state of tourstates.mjs; and a made
// up menu of this window, after them, for what is checked with few steps. And the shell's side: guard.rs lets the
// panel and the big window send 'tour', and main.rs / voice.rs keep Esc the tour's while it's open (TOUR_ACTIVE).
// No browser, no app: the real index.html in linkedom, tutorial.js, tour.js and dashboard.js (its preview) in node:vm.
// Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';
import { ALL_STATES, STATES, stepsIn, unsaid } from './tourstates.mjs';
import { LANG } from './windowlang.mjs';

LANG.JARVIS_I18N.set('en'); // the titles below are the English ones, whatever language this runs in (npm test sets it too)

const SHOW = new URL('../../../', import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, SHOW), 'utf8').replace(/\r\n/g, '\n'); // LF lines, also from a Windows checkout
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const html = read('dashboard/index.html'), js = read('dashboard/dashboard.js');
const guard = read('tauri/src-tauri/src/guard.rs'), main = read('tauri/src-tauri/src/main.rs'), voice = read('tauri/src-tauri/src/voice.rs');
const box = {}; box.globalThis = box;
vm.runInNewContext(`${read('i18n/app-map.js')}\n${read('i18n/tutorial.js')}`, box); // the map first: the places come from it
const CAT = box.BALU_TUTORIAL;
const REAL = CAT.steps.filter((s) => s.window === 'dashboard');
assert.ok(REAL.length > 0 && CAT.steps.some((s) => s.window === 'panel'), 'the real tutorial.js loads, with steps of both windows');
// The made-up menu of this window: its steps are named w-…, on places the big window really has.
const MENU = { id: 'made-up', title: { en: 'Made up', pt: 'Inventado' }, window: 'dashboard', page: 'chat' };
const MINE = [['w-chat', '#nav-chat', 'chat'], ['w-stop', '#stop', 'chat'], ['w-history', '#nav-history', 'history']]
  .map(([id, target, page]) => ({ id, menu: MENU.id, window: 'dashboard', page, rev: 2, target, title: { en: `Title ${id}`, pt: id }, text: { en: 'Some words.', pt: 'Umas palavras.' } }));
const eq = (a, b, msg) => assert.deepEqual(JSON.parse(JSON.stringify(a ?? null)), b, msg); // out of the vm's realm

// ---------- the page loads the tour's pieces ----------
const at = (s) => html.indexOf(s);
for (const s of ['<script src="../i18n/tutorial.js"></script>', '<script src="../panel/tour.js"></script>', '<link rel="stylesheet" href="../panel/tour.css">']) {
  assert.ok(at(s) > 0, `index.html loads ${s}`);
}
assert.ok(at('"../i18n/pt-BR.js"') < at('"../i18n/tutorial.js"'), 'the words after the dictionary');
assert.ok(at('"../i18n/tutorial.js"') < at('"../panel/tour.js"') && at('"../panel/tour.js"') < at('"dashboard.js"'), 'the content, then the engine, then the page');
assert.ok(at('href="dashboard.css"') < at('href="../panel/tour.css"'), "the tour's look over the page's");

// ---------- the engine, mounted as the big window ----------
assert.match(js, /window\.BaluTour\?\.create\(\{\s*win: 'dashboard', send, state: \(\) => state,/, "created with win 'dashboard', the page's send and its state");
assert.match(js, /goPage: \(p\) => \{[^\n]*show\(id\)/, "goPage is the page switch (show)");
const onState = js.slice(js.indexOf('window.__dashboard = (m) => {'), js.indexOf("} else if (m?.kind === 'status')"));
assert.match(onState, /tourUpdate\(\);/, 'every state goes to the tour');
assert.ok(js.indexOf('const tour = window.BaluTour') < js.indexOf('  drawAll();\n  send({ type: \'dashboard\', action: \'open\' });'), 'mounted before the first draw');

// ---------- Collapse: the tour's close first ----------
assert.ok(js.indexOf("tour.close('collapse')") > 0 && js.indexOf("tour.close('collapse')") < js.indexOf("$('collapse').addEventListener('click', () => send(COLLAPSE));"),
  "the tour's close listener is added before Collapse's own");

// ---------- the page, in a DOM ----------
function open(search, made = true) { // tour=<step's name> in it: the tour is on at that step; made: with the made-up menu
  const w = parseHTML(html.replace(/<script[\s\S]*?<\/script>/g, ''));
  const listeners = [];
  // The window tour.js listens on (document.defaultView): its keydown, resize and scroll listeners are kept here.
  const view = { innerWidth: 1200, innerHeight: 760, requestAnimationFrame: (f) => setTimeout(f, 0), addEventListener: (type, f, cap) => listeners.push({ type, f, cap }), removeEventListener() {} };
  Object.defineProperty(w.document, 'defaultView', { configurable: true, get: () => view });
  w.window.HTMLElement.prototype.getBoundingClientRect = function () { return { left: 20, top: 20, right: 140, bottom: 52, width: 120, height: 32 }; };
  w.window.HTMLElement.prototype.focus = function () { w.document.__focus = this; };
  Object.defineProperty(w.document, 'activeElement', { configurable: true, get() { return this.__focus ?? null; } });
  const page = {
    ...LANG,
    matchMedia: () => ({ matches: true, addEventListener() {} }), innerWidth: 1200, innerHeight: 760, devicePixelRatio: 1,
    requestAnimationFrame: () => 0, cancelAnimationFrame() {}, performance, Date, Math, JSON, Promise, Map, Set, setTimeout, clearTimeout, setInterval, clearInterval, URLSearchParams,
    btoa, URL, location: { search }, console: { log() {}, info() {}, warn() {}, error() {}, debug() {} },
    CSS: { escape: (s) => String(s).replace(/["\\]/g, '\\$&') }, document: w.document,
  };
  for (const k of ['Event', 'Node', 'HTMLElement']) page[k] = w.window[k];
  page.window = page; page.self = page; page.globalThis = page;
  page.addEventListener = () => {}; page.removeEventListener = () => {};
  const c = vm.createContext(page);
  for (const f of ['i18n/app-map.js', 'i18n/tutorial.js']) vm.runInContext(read(f), c, { filename: f });
  if (made) { page.BALU_TUTORIAL.menus.push(MENU); page.BALU_TUTORIAL.steps.push(...MINE); }
  for (const f of ['jarvis/markdown.js', 'jarvis/live-status.js', 'jarvis/review-card.js', 'panel/tour.js', 'dashboard/dashboard.js']) vm.runInContext(read(f), c, { filename: f });
  // The step of the tour in the last state the preview sent, once the page has drawn it.
  const told = {}, draw = page.__dashboard;
  page.__dashboard = (m) => { draw(m); if (m.kind === 'state') told.step = m.state.tour.stepId; };
  const $ = (q) => w.document.querySelector(q);
  const click = (q) => $(q).dispatchEvent(new page.Event('click', { bubbles: true, cancelable: true }));
  const tours = () => JSON.parse(JSON.stringify(page.__sent.filter((m) => m.type === 'tour' || (m.type === 'dashboard' && m.action !== 'open'))));
  const esc = () => listeners.find((l) => l.type === 'keydown' && l.cap === true);
  return { page, w, $, $$: (q) => [...w.document.querySelectorAll(q)], click, tours, esc, told };
}
const title = (id) => MINE.find((s) => s.id === id).title.en;
const current = (d) => d.$('.navi[aria-current="page"]')?.dataset.page;
const up = (d) => { const r = d.$('.bt-root'); return !!r && !r.hidden; };

// Picked up at its step from the state (as the panel's Expand leaves it), then on through every step of this window.
{
  const d = open('?page=home&tour=w-chat');
  await tick(120);
  assert.ok(up(d), 'the tour goes on here');
  assert.equal(d.$('.bt-title').textContent, title('w-chat'));
  assert.equal(d.$('.bt-count b').textContent + ' ' + d.$('.bt-count span').textContent, 'Made up 1 of 3', 'counted within its menu');
  assert.equal(current(d), 'chat', 'its page, Conversation, is open');
  assert.ok(!d.$('.bt-hole').hidden, '#nav-chat is lit');
  eq(d.tours(), [], 'following the state, nothing is sent back');
  for (const s of MINE.slice(1)) {
    d.click('[data-tour="next"]');
    await tick(120);
    assert.ok(up(d), `${s.id} is shown here`);
    assert.equal(d.$('.bt-title').textContent, title(s.id), `${s.id}'s card`);
    assert.equal(current(d), s.page, `${s.id} opens ${s.page}`);
    assert.ok(!d.$('.bt-hole').hidden, `${s.id}: ${s.target} is lit`);
  }
  eq(d.tours(), [...MINE.slice(1).map((s) => ({ type: 'tour', action: 'step', stepId: s.id })), { type: 'tour', action: 'seen', menu: MENU.id }], 'each step is told to the sidecar, by name, and the menu once through');
  d.page.__sent.length = 0;
  d.click('[data-tour="next"]'); // the last one: Finish
  await tick(120);
  assert.ok(!up(d));
  eq(d.tours(), [{ type: 'tour', action: 'close', reason: 'done' }]);
}

// The real steps of this window in every state that adds one, takes one away or changes its words (tourstates.mjs): each on
// its page, its place there and lit, in its menu's order, with the words of that state. Nothing it says is left unread.
eq(unsaid(), [], 'every text of every step is said in one of the states');
eq([...new Set(ALL_STATES.map(([menu]) => menu))], [...CAT.menus.filter((m) => m.window === 'dashboard').map((m) => m.id)], 'every menu of this window, in the order of the tour');
const card = (d) => `${d.$('.bt-count b').textContent} ${d.$('.bt-count span').textContent}`;
// It is on that step, and so is the preview, which hears of it a moment later, as the app does; or it never is, and the
// check after this says what is there instead.
const until = async (ok) => { for (let i = 0; i < 1000 && !ok(); i++) await tick(10); };
const reach = (d, id, want) => until(() => up(d) && card(d) === want && d.told.step === id);
// Through those menus from the first one's first step, checking each; it ends on the last one's last step.
async function through(menus, query) {
  const shown = menus.flatMap((m) => stepsIn(m, query, 'en').map((s, i, all) => ({ ...s, menu: CAT.menus.find((x) => x.id === m), count: `${i + 1} of ${all.length}`, last: i === all.length - 1 })));
  const d = open(`?page=home&tour=${shown[0].id}&${query}`, false);
  let page = 'home';
  for (const [i, s] of shown.entries()) {
    const label = `${s.id} (${query || 'as used'})`;
    if (i) d.click('[data-tour="next"]');
    await reach(d, s.id, `${s.menu.title.en} ${s.count}`);
    page = s.page ?? page;
    assert.ok(up(d), `${label} is shown here`);
    assert.equal(card(d), `${s.menu.title.en} ${s.count}`, label);
    assert.equal(d.$('.bt-title').textContent, s.title, `${label}: its card`);
    assert.equal(d.$('.bt-text').textContent, s.text, `${label}: its words there`);
    if (!d.$('.bt-intro')) assert.equal(d.$('.bt-say')?.textContent, s.example, `${label}: its example there`); // a run's first card says instead that nothing changes
    assert.equal(current(d), page, `${label} is on ${page}`);
    assert.ok(d.$(s.target) && !d.$('.bt-hole').hidden, `${label}: ${s.target} is there and lit`);
    assert.ok(!d.$(s.target).closest('[hidden]'), `${label}: and on the screen, not a hidden one`);
    const next = CAT.menus[CAT.menus.indexOf(s.menu) + 1];
    assert.equal(d.$('[data-tour="next"]').textContent, !s.last ? 'Next' : next ? `Next: ${next.title.en}` : 'Finish', `${label}: its button`);
  }
  return { d, shown };
}
// The whole of it, with something on every page and on the first day; then Finish.
await Promise.all(['', 'empty'].map(async (query) => {
  const { d, shown } = await through(Object.keys(STATES), query);
  d.click('[data-tour="next"]');
  await until(() => !up(d));
  assert.ok(!up(d), 'Finish');
  eq(d.tours(), [...shown.flatMap((s, i) => [...(i ? [{ type: 'tour', action: 'step', stepId: s.id }] : []), ...(s.last ? [{ type: 'tour', action: 'seen', menu: s.menu.id }] : [])]), { type: 'tour', action: 'close', reason: 'done' }]);
  eq([...new Set(d.page.__sent.map((m) => m.type))].filter((t) => !['tour', 'dashboard'].includes(t) && !/_(get|list)$/.test(t)), [], 'and nothing else than what each page asks for to draw itself');
}));
// Each menu alone in its other states, and on to the next one and back: each in a window of its own, all at once.
await Promise.all(ALL_STATES.filter(([, , q]) => q && q !== 'empty').map(async ([menu, , query]) => {
  const { d, shown } = await through([menu], query), after = CAT.menus[CAT.menus.findIndex((m) => m.id === menu) + 1];
  d.click('[data-tour="next"]');
  const first = stepsIn(after.id, query, 'en');
  await reach(d, first[0].id, `${after.title.en} 1 of ${first.length}`);
  assert.equal(d.$('.bt-title').textContent, first[0].title, `${menu} (${query}): and on to ${after.id}`);
  d.click('[data-tour="back"]');
  await reach(d, shown.at(-1).id, `${shown.at(-1).menu.title.en} ${shown.at(-1).count}`);
  assert.equal(d.$('.bt-title').textContent, shown.at(-1).title, `${menu} (${query}): and back to its last one`);
}));
// What was done under the tour's eyes changes what it says at once: a list emptied, a flow turned on, as the app tells it.
{
  const d = open('?page=home&tour=grande-pausar', false), [was, now] = ['', 'paused'].map((q) => stepsIn('live', q, 'en').find((s) => s.id === 'grande-pausar'));
  await reach(d, 'grande-pausar', 'Live 2 of 6');
  assert.equal(d.$('.bt-title').textContent, was.title);
  d.click(was.target); // the page's own press: the engine's catch is on the window, which this one has none of
  await until(() => d.$('.bt-title').textContent === now.title);
  assert.equal(d.$('.bt-title').textContent, now.title, 'paused meanwhile: the button and its card say Resume listening');
  assert.equal(d.$('.bt-text').textContent, now.text);
}
// A low window with a request waiting has no room for Now and the log in the Live column (dashboard.css, whose styles only a
// browser reads: made up here): they have no step, and are back in the count when the request goes.
{
  const d = open('?page=home&tour=grande-estado', false), low = stepsIn('live', '', 'en', 620), all = stepsIn('live', '', 'en');
  let waits = true;
  d.page.getComputedStyle = (n) => ({ display: waits && ['box-now', 'box-log'].includes(n.id) ? 'none' : '' });
  eq(all.map((s) => s.id).filter((id) => !low.some((s) => s.id === id)), ['grande-agora', 'grande-log']);
  await until(() => d.$('.bt-count span')?.textContent === '1 of 4');
  for (const [i, s] of low.entries()) {
    if (i) d.click('[data-tour="next"]');
    await reach(d, s.id, `Live ${i + 1} of 4`);
    assert.equal(`${card(d)}: ${d.$('.bt-title').textContent}`, `Live ${i + 1} of 4: ${s.title}`);
  }
  waits = false; d.page.__dashboard({ kind: 'reviews', items: [] });
  assert.equal(card(d), 'Live 6 of 6', 'the request went: the two boxes are there again, and so are their steps');
}

// Messages, before anything is said: the examples only when they're there. With no AI, the button that is there instead.
{
  const words = async (more) => {
    const d = open(`?page=chat&empty&tour=grande-mensagens${more}`, false);
    await tick(200);
    const shown = (q) => d.$$(q).filter((b) => !b.closest('[hidden]')).map((b) => b.textContent);
    return { says: `${d.$('.bt-text').textContent} ${d.$('.bt-say')?.textContent ?? ''}`, asks: shown('.start-ask').length, go: shown('#chat-none button') };
  };
  for (const [lang, go, example] of [['en', 'Connect', /example on|click one/i], ['pt-BR', 'Conectar', /num exemplo|clique em um/i]]) {
    const none = await words(`&nobrain&lang=${lang}`), on = await words(`&lang=${lang}`);
    eq([none.asks, none.go], [0, [go]], 'no AI: no examples, the button');
    assert.ok(!example.test(none.says) && none.says.includes(go), `no AI (${lang}): ${none.says}`);
    eq([on.asks, on.go], [2, []], 'with one: the examples');
    assert.match(on.says, lang === 'en' ? /click on an example/ : /clique num exemplo/);
  }
  const step = CAT.steps.find((s) => s.id === 'grande-mensagens'), out = step.variants.find((v) => v.when.includes('signedOut'));
  assert.ok(out && /Sign in/.test(out.text.en) && /Entrar/.test(out.text.pt) && !/example puts|num exemplo/.test(out.text.en + out.text.pt), 'signed out: the Sign in button');
  assert.ok(step.variants.indexOf(out) < step.variants.findIndex((v) => v.when.length === 1), 'before the one with the examples');
  assert.ok(step.variants.indexOf(out) < step.variants.findIndex((v) => v.when.includes('!account')), 'and before Connect: the page asks for the sign in first');
  // And the field below and its Send: signing in first too, and no word of Enter sending what stays there.
  for (const id of ['grande-escrever', 'grande-enviar']) {
    const field = CAT.steps.find((s) => s.id === id).variants, first = field.findIndex((v) => v.when.includes('signedOut')), none = field.findIndex((v) => v.when.includes('!account'));
    eq([first, none], [0, 1], `${id}: Sign in, then Connect, before any other`);
    for (const [v, en, pt] of [[field[first], /Sign in button/, /botão Entrar/], [field[none], /Connect button/, /botão Conectar/]]) {
      assert.match(v.text.en, en); assert.match(v.text.pt, pt); assert.match(v.text.en, /stays in the field/); assert.match(v.text.pt, /fica guardado no campo/);
      assert.ok(!/Enter (sends|envia)/.test(v.text.en + v.text.pt), 'with no AI, Enter sends nothing');
    }
  }
  // Its microphone listens all the same: the card says when it gets an answer. Live has a key of its own, and goes before.
  const talk = CAT.steps.find((s) => s.id === 'grande-falar').variants, [liveAt, outAt, noneAt] = ['live', 'signedOut', '!account'].map((k) => talk.findIndex((v) => v.when.includes(k)));
  assert.ok(liveAt >= 0 && liveAt < outAt && outAt < noneAt, 'Talk: Live, then Sign in, then Connect');
  for (const [v, en, pt] of [[talk[outAt], /only answer after.*Sign in button/, /só respondo depois.*botão Entrar/], [talk[noneAt], /only answer after.*Connect button/, /só respondo depois.*botão Conectar/]]) { assert.match(v.text.en, en); assert.match(v.text.pt, pt); }
  LANG.JARVIS_I18N.set('en');
}

// Esc: the tour's capture listener closes only the tour (no collapse, no stop).
{
  const d = open('?page=chat&tour=w-chat');
  await tick(120);
  assert.ok(up(d) && d.$('.bt-title').textContent === title('w-chat'));
  const l = d.esc();
  assert.ok(l, 'Esc is caught on the window, capturing, before the page hears it');
  let stopped = 0;
  l.f({ key: 'Escape', preventDefault() {}, stopPropagation: () => stopped++, stopImmediatePropagation: () => stopped++ });
  await tick(120);
  assert.ok(stopped > 0, 'and goes no further');
  assert.ok(!up(d));
  eq(d.tours(), [{ type: 'tour', action: 'close', reason: 'esc' }], 'only the tour closes');
  eq(d.page.__sent.filter((m) => m.type === 'stop_all'), []);
}

// Collapse mid-tour: the close ('collapse', so it can be taken up again), then the collapse as always.
{
  const d = open('?page=chat&tour=w-stop');
  await tick(120);
  assert.ok(up(d) && d.$('.bt-title').textContent === title('w-stop'));
  d.click('#collapse');
  eq(d.tours(), [{ type: 'tour', action: 'close', reason: 'collapse' }, { type: 'dashboard', action: 'collapse' }]);
  await tick(120);
  assert.ok(!up(d), 'the card goes');
}
// Collapse with no tour: just the collapse.
{
  const d = open('?page=chat');
  await tick(120);
  d.click('#collapse');
  eq(d.tours(), [{ type: 'dashboard', action: 'collapse' }]);
}

// Back from the first one here to the panel's last: told, then the big window collapses back to the panel (tour.js).
{
  const d = open(`?page=home&tour=${REAL[0].id}`);
  await tick(120);
  d.click('[data-tour="back"]');
  const [told, then, ...more] = d.tours().filter((m) => m.action !== 'seen'); // its menu has one step: seen at once
  assert.ok(told.action === 'step' && CAT.steps.some((s) => s.id === told.stepId && s.window === 'panel'), `a step of the panel's: ${JSON.stringify(told)}`);
  eq([then, ...more], [{ type: 'dashboard', action: 'collapse' }]);
  assert.ok(!up(d), 'this window steps aside');
  await tick(120);
  eq(d.tours().filter((m) => m.action === 'close'), [], 'the tour stays open (in the panel)');
}

// ---------- the shell: 'tour' passes the guard; Esc is the tour's while it's open ----------
const list = (name) => [...(guard.match(new RegExp(`const ${name}: &\\[&str\\] = &\\[([\\s\\S]*?)\\];`))?.[1] ?? '').matchAll(/"(\w+)"/g)].map((m) => m[1]);
assert.ok(list('PANEL').includes('tour') && list('DASHBOARD').includes('tour'), "guard.rs: the panel and the big window may send 'tour'");
assert.ok(!list('OVERLAY').includes('tour') && !list('ONBOARDING').includes('tour'), 'and no other page');
assert.match(guard, /fn the_guided_tour_speaks_from_the_panel_and_the_big_window_only\(\)/, 'with its Rust test');
assert.match(main, /pub\(crate\) static TOUR_ACTIVE: AtomicBool = AtomicBool::new\(false\);/, 'main.rs keeps TOUR_ACTIVE');
assert.match(main, /Some\("tour_active"\) => TOUR_ACTIVE\.store\(msg\.get\("on"\)\.and_then\(Value::as_bool\) == Some\(true\), Ordering::Relaxed\),/, "set by the sidecar's tour_active {on}");
assert.match(voice, /fn esc_press\(tour: bool, prev: Option<Instant>, now: Instant\) -> \(bool, Option<Instant>\) \{\s*if tour \{\s*return \(false, None\);/, 'during the tour an Esc never pairs (no Stop everything)');
const handler = voice.slice(voice.indexOf('if esc {'), voice.indexOf('if !summon && !snap'));
assert.match(handler, /let tour = TOUR_ACTIVE\.load\(Ordering::Relaxed\);[\s\S]*esc_press\(tour, \*last, Instant::now\(\)\)/, 'the global Esc asks esc_press');
assert.match(handler, /esc_to\(tour, focused\(PANEL_LABEL\), tour && focused\(dashboard::DASHBOARD_LABEL\)\)/, 'and esc_to where it goes');
assert.match(handler, /EscTo::Tour\(label\) => tour_esc\(&app2, label\)/, 'the focused window closes the tour');
assert.ok(!/double_esc\(/.test(handler), 'no pairing around esc_press');
assert.match(voice, /\(true, true, _\) => EscTo::Tour\(PANEL_LABEL\),[\s\S]*\(true, false, true\) => EscTo::Tour\(dashboard::DASHBOARD_LABEL\),[\s\S]*\(false, true, _\) => EscTo::HidePanel,/, 'the panel is hidden by Esc only without the tour');
assert.match(voice, /window\.dispatchEvent\(new KeyboardEvent\('keydown',\{key:'Escape'/, "the page gets it on its window (tour.js's listener, not the panel's hide)");
assert.match(voice, /fn during_the_tour_esc_never_pairs_and_closes_only_the_tour\(\)/, 'with its Rust test');

console.log('tutorial-dashboard: ok');
