// The guided tour and "What Balu does" on the panel's side (panel/tour.js, panel.js, index.html), with the real
// i18n/tutorial.js and, where a test needs steps of a fixed shape, a small made-up catalog that uses the real words (ui):
// which steps and items show on each computer, the step counter, the keys in the text, the search, "Skip this part",
// Esc, the hand-over to the big window at Expand, the panel's page and links, and that every word the tour shows is in
// the content file in English and Portuguese.
// No browser, no app: tour.js runs in node:vm (with a linkedom page where it draws). Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';
import { LANG } from './windowlang.mjs';

const PANEL = new URL('../../../panel/', import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, PANEL), 'utf8');
const tourJs = read('tour.js'), panelJs = read('panel.js'), html = read('index.html');
const tutorialJs = fs.readFileSync(new URL('../../../i18n/tutorial.js', import.meta.url), 'utf8');
const realBox = {}; realBox.globalThis = realBox;
vm.runInNewContext(tutorialJs, realBox);
const REAL = realBox.BALU_TUTORIAL;
assert.ok(REAL?.steps?.length === 23 && REAL.ui, 'the real tutorial.js loads');
// What comes out of the vm is from another realm: compared as plain data.
const eq = (a, b, msg) => assert.deepEqual(JSON.parse(JSON.stringify(a ?? null)), b, msg);
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

// ---------- a made-up catalog in the shape of i18n/tutorial.js ----------
const L = (en, pt = `${en} (pt)`) => ({ en, pt });
const ALL = ['mac', 'windows', 'linux'];
const step = (n, part, extra = {}) => ({ id: `s${n}`, n, part, window: 'panel', page: null, target: null, title: L(`Step title ${n}`), text: L(`Step text ${n}.`), say: null, variants: {}, when: [], items: [], ...extra });
const steps = [
  step(1, 'p1', { window: 'none' }), step(2, 'p1', { window: 'none' }),
  step(3, 'p1', { text: L('Hold {key:talk}, speak and let go.', 'Segure {key:talk}, fale e solte.'), say: L('What is 15% of 230?'), items: ['ask'],
    variants: { live: L('Tap {key:talk} to start the call.'), wake: L('Hold {key:talk}, speak and let go. Or say "Hey Balu".'), noHotkeys: L('Set the keys in your system settings.', 'Configure as teclas nas preferências do sistema.') } }),
  step(4, 'p1'),
  step(5, 'p2', { page: 'home', target: '#t5' }), step(6, 'p2', { items: ['remind'] }), step(7, 'p2', { when: ['notLite'] }),
  step(8, 'p2', { when: ['claude'] }), step(9, 'p2', { when: ['snap'], platforms: ['mac', 'windows'] }), step(10, 'p2', { when: ['hands', 'notLite'] }),
  step(11, 'p2'), step(12, 'p2'), step(13, 'p2'),
  step(14, 'p3', { page: 'home', target: '#head-expand' }),
  ...[15, 16, 17, 18, 19, 20, 21, 22, 23].map((n) => step(n, 'p3', { window: 'dashboard', target: `#d${n}` })),
];
const item = (id, theme, title, extra = {}) => ({ id, theme, rev: 1, title, text: L(`About ${title.en}.`, `Sobre ${title.pt}.`), where: L('Panel', 'Painel'), say: null, synonyms: { en: [], pt: [] }, platforms: ALL, when: [], off: null, step: null, tryIt: false, covers: [], ...extra });
const CAT = {
  REV: 2,
  themes: [{ id: 'talk', title: L('Talk', 'Falar') }, { id: 'screen', title: L('Screen', 'Tela') }, { id: 'remind', title: L('Reminders', 'Lembretes') }, { id: 'bridge', title: L('OpenBot team', 'Equipe OpenBot') }],
  items: [
    item('ask', 'talk', L('Ask by voice', 'Perguntar por voz'), { tryIt: true, step: 3 }),
    item('area', 'screen', L('Ask about an area', 'Perguntar sobre uma área'), { platforms: ['mac', 'windows'], when: ['snap'], synonyms: { en: ['screenshot', 'print'], pt: ['print', 'captura'] }, step: 9 }),
    item('circle', 'screen', L('Circle while talking', 'Circular enquanto fala'), { platforms: ['mac'], when: ['circle'] }),
    item('remind', 'remind', L('Reminders', 'Lembretes'), { tryIt: true, step: 6, rev: 2, say: L('Remind me in 10 minutes to stretch.', 'Me lembra em 10 minutos de alongar.') }),
    item('files', 'screen', L('Work with files', 'Mexer em arquivos'), { when: ['notLite'], off: { flag: 'allowActions', where: L('General', 'Geral') }, tryIt: true, step: 10 }),
    item('team', 'bridge', L('Your OpenBot team', 'Sua equipe OpenBot'), { when: ['bridge'], synonyms: { en: ['team'], pt: ['equipe'] } }),
  ],
  parts: [{ id: 'p1', title: L('Talk'), steps: [1, 2, 3, 4] }, { id: 'p2', title: L('Panel'), steps: [5, 6, 7, 8, 9, 10, 11, 12, 13] }, { id: 'p3', title: L('Big window'), steps: [14, 15, 16, 17, 18, 19, 20, 21, 22, 23] }],
  steps,
  ui: REAL.ui,
};
const conds = (o = {}) => ({ snap: true, circle: true, hotkeys: true, wake: false, hands: true, notLite: true, bridge: false, gameMode: false, notch: false, updater: false, live: false, claude: true, ...o });
const stateOf = (o = {}, c = {}) => ({ os: 'mac', actions: true, providers: [{ id: 'anthropic', on: true, models: [{ id: 'm' }] }], tour: { active: false, step: null, resumeStep: null, offer: null, newCount: 0, lang: 'en', conds: conds(c), keys: { talk: '⌃⌥' }, platform: 'mac', hint: false, ...o } });

// ---------- the pure helpers ----------
const box = { BALU_TUTORIAL: CAT, navigator: { onLine: true }, setTimeout, clearTimeout };
box.globalThis = box;
vm.runInNewContext(tourJs, box);
const B = box.BaluTour;
assert.ok(B && typeof B.create === 'function', 'tour.js sets globalThis.BaluTour');
const ctx = (o, c) => B.ctxOf(stateOf(o, c));
const ns = (list) => list.map((s) => s.n);

// Which steps show.
assert.equal(B.visibleSteps(CAT, ctx()).length, 23, 'a Mac with everything: all 23 steps');
const linux = ctx({ platform: 'linux' }, { snap: false, circle: false, hands: false });
assert.ok(!ns(B.visibleSteps(CAT, linux)).includes(9), 'Linux: no "see the screen" step');
assert.ok(!ns(B.visibleSteps(CAT, linux)).includes(10), 'Linux without the helper: no "act in apps" step');
assert.ok(!ns(B.visibleSteps(CAT, ctx({ platform: 'linux' }))).includes(9), 'Linux: step 9 is Mac and Windows only, even if a condition slipped');
const win = ctx({ platform: 'windows' }, { circle: false });
assert.ok(ns(B.visibleSteps(CAT, win)).includes(9), 'Windows keeps Ask about an area');
eq(B.visibleItems(CAT, win).map((i) => i.id).filter((id) => id === 'circle'), [], 'Windows: no Mac-only item');
assert.ok(B.visibleItems(CAT, win).some((i) => i.id === 'area'));
const lite = ctx({}, { notLite: false });
eq(ns(B.visibleSteps(CAT, lite)).filter((n) => n === 7 || n === 10), [], 'Lite: drawings and apps steps hidden');
assert.ok(!B.visibleItems(CAT, lite).some((i) => i.id === 'files'), 'Lite: files item hidden');
assert.equal(B.ctxOf({ lite: true, tour: { conds: {} } }).conds.notLite, false, 'Lite from the panel state when the sidecar sends no notLite');
assert.ok(!B.visibleItems(CAT, ctx()).some((i) => i.id === 'team'), 'no bridge: no OpenBot item');
assert.ok(B.visibleItems(CAT, ctx({}, { bridge: true })).some((i) => i.id === 'team'), 'with the bridge it shows');

// The counter is over the steps that show.
const lin = B.visibleSteps(CAT, linux);
eq(B.counter(lin, 11), { x: 9, y: 21 }, 'Linux: step 11 is "Step 9 of 21"');
eq(B.counter(B.visibleSteps(CAT, ctx()), 14), { x: 14, y: 23 });
assert.equal(B.t('stepOf', 'pt', 9, 21), 'Passo 9 de 21', 'from the content file, in Portuguese');
assert.equal(B.t('skipPart', 'pt'), 'Pular esta parte');
assert.equal(B.t('noSuchKey', 'pt'), 'noSuchKey', 'a key missing from the content shows its own name, never a hidden copy');
REAL.ui.__onlyEn = { en: 'Only English' };
assert.equal(B.t('__onlyEn', 'pt'), 'Only English', 'a key without pt shows its English');
delete REAL.ui.__onlyEn;

// Keys in the text.
const s3 = CAT.steps[2];
assert.equal(B.stepText(s3, ctx()).text, 'Hold ⌃⌥, speak and let go.', 'the person\'s keys');
assert.equal(B.stepText(s3, ctx({ lang: 'pt' })).text, 'Segure ⌃⌥, fale e solte.', 'in Portuguese');
assert.equal(B.stepText(s3, ctx({}, { hotkeys: false })).text, 'Set the keys in your system settings.', 'no global keys: the noHotkeys wording');
assert.equal(B.stepText(s3, ctx({ keys: {} })).text, 'Set the keys in your system settings.', 'a key not set: the noHotkeys wording');
assert.equal(B.stepText(s3, ctx({}, { live: true })).text, 'Tap ⌃⌥ to start the call.', 'Live call wording');
assert.equal(B.stepText(s3, ctx({}, { wake: true })).text, 'Hold ⌃⌥, speak and let go. Or say "Hey Balu".', 'the wake word wording');
assert.equal(B.stepText(s3, ctx({}, { live: true, wake: true })).text, 'Tap ⌃⌥ to start the call.', 'live before wake');
assert.equal(B.stepText(s3, ctx({}, { live: true, hotkeys: false })).text, 'Set the keys in your system settings.', 'noHotkeys before live');
assert.equal(B.stepText({ ...s3, variants: {} }, ctx({}, { hotkeys: false })).text, 'Hold your keys, speak and let go. Set the keys in your system settings (see Shortcuts).', 'no variant and no keys: ui.keys in place and ui.noHotkeysKeys after');
assert.equal(B.stepText({ ...s3, variants: {} }, ctx({ lang: 'pt' }, { hotkeys: false })).text, 'Segure suas teclas, fale e solte. Configure as teclas nas preferências do sistema (veja Atalhos).');
assert.ok(!/\{key:/.test(B.stepText(s3, ctx({ keys: {} })).say ?? ''));

// Search: no accents, no case, synonyms, never the bridge.
const pt = ctx({ lang: 'pt' });
const find = (q, c = pt) => B.search(B.visibleItems(CAT, c), q, c.lang, c).map((i) => i.id);
eq(find('lembrete'), ['remind'], '"lembrete" finds Lembretes');
eq(find('AREA'), ['area'], 'without the accent and in capitals');
eq(find('print'), ['area'], 'by synonym');
eq(find('screenshot', ctx()), ['area'], 'English synonyms in English');
eq(find('equipe'), [], 'the bridge item is not found without the bridge');
eq(find('equipe', ctx({ lang: 'pt' }, { bridge: true })), ['team']);
eq(find('xyzzy'), []);

// Skip this part: the first step that shows in the next part.
const all = B.visibleSteps(CAT, ctx());
assert.equal(B.skipPartTarget(all, 2).n, 5);
assert.equal(B.skipPartTarget(all, 9).n, 14);
assert.equal(B.skipPartTarget(all, 20), null, 'the last part has none');
assert.equal(B.skipPartTarget(B.visibleSteps(CAT, linux), 3).n, 5);
assert.equal(B.ownerOf(all, 0), 'panel', 'a step with no window opens where the tour is');
assert.equal(B.ownerOf(all, 14), 'dashboard');

// Off and Try it.
assert.equal(B.isOff(CAT.items[4], B.ctxOf({ ...stateOf(), actions: false })), true, 'Allow file edits off: the item says so');
assert.equal(B.isOff(CAT.items[4], ctx()), false);
assert.equal(B.tryBlock(CAT.items[0], B.ctxOf({ tour: { conds: conds({ claude: false }) }, providers: [] })) != null, true, 'no model: Try it is off with a reason');
assert.equal(B.tryBlock(CAT.items[0], ctx()), null);

// ---------- the real catalog ----------
{
  const real = (o, c) => B.ctxOf(stateOf(o, c));
  const ids = (list) => list.map((x) => x.id);
  const mac = real(), macSteps = B.visibleSteps(REAL, mac);
  assert.equal(macSteps.length, 23, 'real: a Mac with everything shows all 23 steps');
  const lx = real({ platform: 'linux' }, { snap: false, circle: false, hands: false, hotkeys: false, claude: false }), lxSteps = B.visibleSteps(REAL, lx);
  assert.ok(!ids(lxSteps).includes('screen') && !ids(lxSteps).includes('teach'), 'real Linux without Claude: no screen and no Teach me step');
  eq(B.counter(lxSteps, 11), { x: 9, y: 21 }, 'real Linux: Memory is "Step 9 of 21"');
  assert.ok(!B.visibleItems(REAL, lx).some((i) => i.platforms.every((p) => p !== 'linux')), 'real Linux: no Mac or Windows-only item');
  const wn = real({ platform: 'windows' }, { circle: false });
  assert.ok(ids(B.visibleSteps(REAL, wn)).includes('screen') && !B.visibleItems(REAL, wn).some((i) => !i.platforms.includes('windows')), 'real Windows');
  const lt = real({}, { notLite: false }), ltSteps = ids(B.visibleSteps(REAL, lt));
  assert.ok(!['explain', 'teach', 'screen', 'act'].some((x) => ltSteps.includes(x)), 'real Lite: the steps that need more are hidden');
  assert.ok(!B.visibleItems(REAL, mac).some((i) => i.id === 'bridge'), 'real: no bridge item without the bridge');
  assert.ok(B.visibleItems(REAL, real({}, { bridge: true })).some((i) => i.id === 'bridge'));
  // Keys: the talk step in both languages, and its own wording without global keys.
  const talk = REAL.steps.find((x) => x.id === 'talk');
  assert.match(B.stepText(talk, mac).text, /⌃⌥/);
  assert.match(B.stepText(talk, real({ lang: 'pt' })).text, /^Segure ⌃⌥/);
  assert.equal(B.stepText(talk, lx).text, talk.variants.noHotkeys.en, 'real: no global keys uses the noHotkeys text');
  for (const x of [...REAL.steps.map((st) => B.stepText(st, lx)), ...REAL.items.map((it) => B.itemText(it, lx))]) assert.ok(!/\{key:/.test(JSON.stringify(x)), 'real: never a raw key placeholder');
  // Search: accents, case, synonyms.
  const pc = real({ lang: 'pt' });
  const q = (s, c = pc) => B.search(B.visibleItems(REAL, c), s, c.lang, c).map((i) => i.id);
  assert.ok(q('lembrete').includes('reminders'), 'real: "lembrete"');
  assert.ok(q('LEMBRETE').includes('reminders') && q('area').includes('snap-area'), 'real: no case, no accent');
  assert.ok(q('print').includes('snap-area') && q('screenshot', mac).includes('snap-area'), 'real: synonyms in both languages');
  eq(q('xyzzyq'), [], 'real: nothing found');
  // Skip this part.
  assert.equal(B.skipPartTarget(macSteps, 1).id, 'home');
  assert.equal(B.skipPartTarget(macSteps, 9).id, 'expand');
  assert.equal(B.skipPartTarget(macSteps, 20), null);
  // Items point at steps by id: See in tutorial finds them.
  assert.ok(REAL.items.filter((i) => i.step != null).every((i) => macSteps.some((st) => st.id === i.step) || !B.visibleItems(REAL, mac).includes(i)), 'real: every item step is a step');
}

// ---------- every word the tour shows comes from the content file ----------
{
  const used = new Set([...tourJs.matchAll(/\b[Tt]\('([\w]+)'/g), ...panelJs.matchAll(/\btourT\('([\w]+)'/g)].map((m) => m[1]));
  for (const k of used) assert.ok(B.UI_KEYS.includes(k), `tour.js or panel.js reads ui.${k}, which UI_KEYS doesn't list`);
  for (const k of B.UI_KEYS) {
    const v = REAL.ui[k];
    assert.ok(v && typeof v.en === 'string' && v.en.trim() && typeof v.pt === 'string' && v.pt.trim(), `ui.${k} is in tutorial.js with en and pt`);
    assert.ok(!/—/.test(v.en + v.pt), `ui.${k}: no em dash`);
  }
  assert.ok(!/FALLBACK/.test(tourJs), 'tour.js keeps no copy of the words');
}

// ---------- the engine on a page ----------
function page(bodyHtml) {
  const w = parseHTML(`<!doctype html><html><body>${bodyHtml}</body></html>`);
  w.window.HTMLElement.prototype.getBoundingClientRect = function () { return { left: 10, top: 10, right: 60, bottom: 30, width: 50, height: 20 }; };
  w.window.HTMLElement.prototype.focus = function () {};
  const listeners = [];
  const view = { innerWidth: 420, innerHeight: 560, addEventListener: (type, f, cap) => listeners.push({ type, f, cap }), removeEventListener() {}, requestAnimationFrame: (f) => setTimeout(f, 0) };
  return { doc: w.document, view, listeners };
}
{
  const { doc, view, listeners } = page('<button id="head-expand">Expand</button><div id="t5">x</div>');
  const sent = [], pages = [];
  const st = stateOf();
  const tour = B.create({ win: 'panel', doc, view, send: (m) => sent.push(m), goPage: (p) => pages.push(p), state: () => st });
  tour.update(st);
  // Esc: a capture listener that stops the key there and closes only the tour.
  const esc = listeners.find((l) => l.type === 'keydown');
  assert.ok(esc && esc.cap === true, 'Esc is caught in the capture phase');
  tour.startAt(14);
  await tick(5);
  eq(sent.shift(), { type: 'tour', action: 'start', mode: 'all', step: 14 });
  eq(pages, ['home'], 'it opens the step\'s page');
  const root = doc.querySelector('.bt-root');
  assert.ok(root && !root.hidden, 'the tour is up');
  assert.match(doc.querySelector('.bt-count').textContent, /Step 14 of 23/);
  assert.ok(!doc.querySelector('.bt-hole').hidden, 'the target is lit');
  // Expand: Next tells where it goes on, then does what the Expand button does.
  doc.querySelector('[data-tour="next"]').dispatchEvent(new doc.defaultView.Event('click'));
  eq(sent.splice(0), [{ type: 'tour', action: 'step', step: 15 }, { type: 'dashboard', action: 'expand' }], 'the hand-over to the big window');
  assert.match(panelJs, /\$\('head-expand'\)\.addEventListener\('click', \(\) => send\(\{ type: 'dashboard', action: 'expand' \}\)\)/, 'the same message as the Expand button');
  assert.ok(root.hidden, 'the panel steps aside');
  // The sidecar now says step 15 (in the big window): the panel doesn't open it again.
  tour.update(stateOf({ active: true, step: 15 }));
  eq(sent, [], 'no second hand-over from the state');
  // The big window collapsed mid-tour: the tour closes here too, nothing sent.
  tour.update(stateOf({ active: false, step: null, resumeStep: 15 }));
  assert.equal(tour.open, false);

  // Back in the panel, step 5; Esc closes the tour (and nothing else hears it).
  tour.startAt(5); await tick(5); sent.length = 0;
  let stopped = 0, prevented = 0;
  esc.f({ key: 'Escape', preventDefault: () => prevented++, stopPropagation: () => stopped++, stopImmediatePropagation: () => stopped++ });
  assert.ok(prevented && stopped, 'Esc goes no further');
  eq(sent, [{ type: 'tour', action: 'close', reason: 'esc' }]);
  assert.ok(doc.querySelector('.bt-hint') && !doc.querySelector('.bt-hint').hidden, 'the hint about where to find it again');
  sent.length = 0;
  esc.f({ key: 'Escape', preventDefault() { assert.fail('Esc with the tour closed is left alone'); }, stopPropagation() {} });

  // A step whose place is missing is skipped, without throwing.
  st.tour.conds = conds();
  tour.startAt(6); await tick(5);
  doc.querySelector('[data-tour="skippart"]').dispatchEvent(new doc.defaultView.Event('click'));
  await tick(5);
  eq(sent.filter((m) => m.action === 'step').map((m) => m.step), [14], 'Skip this part goes to the first step of the next part');
  sent.length = 0;
  const gone = { ...CAT.steps[4], target: '#nothing-here' };
  CAT.steps[4] = gone;
  tour.startAt(5); await tick(1200);
  CAT.steps[4] = step(5, 'p2', { page: 'home', target: '#t5' });
  eq(sent.map((m) => m.step), [5, 6], 'step 5 had nothing to light: on to step 6');
  assert.equal(tour.step, 6);
  // Try it sends 'try' only, and the opening card's Start / Not now.
  sent.length = 0;
  doc.querySelector('[data-tour="try"]').dispatchEvent(new doc.defaultView.Event('click'));
  eq(sent, [{ type: 'tour', action: 'try', item: 'remind' }]);
  tour.close('x'); sent.length = 0;
  tour.update(stateOf({ offer: 'welcome' }));
  assert.ok(doc.querySelector('[data-tour="start"]') && doc.querySelector('[data-tour="notnow"]'), 'welcome: Start and Not now');
  doc.querySelector('[data-tour="notnow"]').dispatchEvent(new doc.defaultView.Event('click'));
  eq(sent, [{ type: 'tour', action: 'close', reason: 'notnow' }]);
  tour.update(stateOf({ offer: 'welcome' }));
  assert.ok(doc.querySelector('.bt-root').hidden, 'not asked twice while the sidecar catches up');
  tour.update(stateOf({ offer: null }));
  tour.update(stateOf({ offer: 'update', newCount: 0 }));
  eq(['all', 'new', 'skip', 'later'].map((k) => !!doc.querySelector(`[data-tour="${k}"]`)), [true, false, true, true], 'update: no "Only what\'s new" with nothing new');
  tour.update(stateOf({ offer: null })); tour.update(stateOf({ offer: 'update', newCount: 2 }));
  assert.ok(doc.querySelector('[data-tour="new"]'), 'update with new items: Only what\'s new');
  sent.length = 0;
  doc.querySelector('[data-tour="later"]').dispatchEvent(new doc.defaultView.Event('click'));
  eq(sent, [{ type: 'tour', action: 'close', reason: 'later' }]);
  // Resume: "Continue from step N of M" or "Start from the beginning".
  tour.update(stateOf({ offer: null, resumeStep: 7 }));
  tour.begin('all');
  assert.match(doc.querySelector('[data-tour="resume"]').textContent, /7 of 23/);
  sent.length = 0;
  doc.querySelector('[data-tour="resume"]').dispatchEvent(new doc.defaultView.Event('click'));
  eq(sent[0], { type: 'tour', action: 'start', mode: 'all', step: 7 });
  tour.close('x');
  // The catalog: themes, the Lite line, Off, See in tutorial.
  const offState = { ...stateOf({ resumeStep: null }), actions: false };
  tour.update(offState);
  const cat = tour.catalog(); doc.body.append(cat);
  assert.ok(!cat.querySelector('.bt-lite'), 'no Lite line with Lite off');
  assert.ok(!cat.textContent.includes('OpenBot'), 'nothing about the bridge');
  const files = cat.querySelector('[data-item="files"]');
  assert.match(files.textContent, /It's off\. Turn it on in General\./);
  assert.ok(!files.querySelector('[data-tour^="try"]'), 'off: no Try it');
  sent.length = 0;
  cat.querySelector('[data-tour="see:remind"]').dispatchEvent(new doc.defaultView.Event('click'));
  eq(sent[0], { type: 'tour', action: 'start', mode: 'all', step: 6 }, 'See in tutorial starts at the item\'s step');
  tour.close('x');
  const input = cat.querySelector('input');
  input.value = 'zzz'; input.dispatchEvent(new doc.defaultView.Event('input'));
  assert.equal(cat.querySelector('.bt-empty').textContent, REAL.ui.noResults.en);
  tour.update({ ...offState, tour: { ...offState.tour, conds: conds({ notLite: false }) } });
  assert.ok(tour.catalog().querySelector('.bt-lite'), 'Lite on: the Lite line');
  // The banner on Home.
  tour.update(stateOf({ newCount: 2 }));
  assert.match(tour.banner().textContent, /New in the tutorial: 2 items/);
  assert.equal((tour.update(stateOf({ newCount: 2, offer: 'update' })), tour.banner()), null, 'not with the opening card');
}

// "Only what's new": the first step with a new item; a run with nothing to show is never closed as done unseen.
{
  const { doc, view } = page('<div id="t5">x</div>');
  const sent = [], pages = [];
  let st = stateOf({ offer: 'update', newCount: 1, newItems: ['remind'] });
  const tour = B.create({ win: 'panel', doc, view, send: (m) => sent.push(m), goPage: (p) => pages.push(p), openCatalog: () => pages.push('catalog'), state: () => st });
  const click = (k) => doc.querySelector(`[data-tour="${k}"]`).dispatchEvent(new doc.defaultView.Event('click'));
  tour.update(st);
  click('new'); await tick(5);
  eq(sent, [{ type: 'tour', action: 'start', mode: 'new', step: 6 }], 'Only what\'s new starts at the step with the new item, as step (main.rs owns from)');
  assert.equal(tour.pane, 'step');
  assert.match(doc.querySelector('.bt-count').textContent, /Step 1 of 1/);
  sent.length = 0; tour.close('done');
  eq(sent, [{ type: 'tour', action: 'close', reason: 'done' }], 'done after a step was drawn');
  // New items no step here holds (the sidecar and this content disagree): the whole tour, from its first step.
  st = stateOf({ offer: 'update', newCount: 1, newItems: ['no-such-item'] });
  tour.update(stateOf({ offer: null })); tour.update(st);
  sent.length = 0;
  click('new'); await tick(5);
  eq(sent, [{ type: 'tour', action: 'start', mode: 'all', step: 1 }], 'nothing new to show: See all instead');
  assert.equal(tour.pane, 'step');
  assert.match(doc.querySelector('.bt-count').textContent, /Step 1 of 23/);
  eq(pages, [], 'no page instead');
  tour.close('x');
  // Told to follow a step this run doesn't have, before drawing anything: closed, marked blank (the sidecar keeps it unseen).
  const fresh = B.create({ win: 'panel', doc, view, send: (m) => sent.push(m), goPage() {}, state: () => st });
  sent.length = 0;
  fresh.update(stateOf({ active: true, step: 99, mode: 'new', newItems: ['remind'] }));
  eq(sent, [{ type: 'tour', action: 'close', reason: 'done', blank: true }]);
  tour.destroy(); fresh.destroy();
}

// The real step 14 (Expand) hands over to the big window the same way.
{
  box.BALU_TUTORIAL = REAL;
  const { doc, view } = page('<button id="head-expand">Expand</button>');
  const sent = [];
  const tour = B.create({ win: 'panel', doc, view, send: (m) => sent.push(m), goPage() {}, state: () => stateOf() });
  tour.startAt(14); await tick(5);
  assert.match(doc.querySelector('.bt-count').textContent, /Step 14 of 23/);
  assert.equal(doc.querySelector('.bt-title').textContent, REAL.steps[13].title.en);
  sent.length = 0;
  doc.querySelector('[data-tour="next"]').dispatchEvent(new doc.defaultView.Event('click'));
  eq(sent, [{ type: 'tour', action: 'step', step: 15 }, { type: 'dashboard', action: 'expand' }], 'real: the hand-over at Expand');
  tour.destroy();
  box.BALU_TUTORIAL = CAT;
}

// A press on the lit button that switches windows does what Next does there, once: Expand (the real step 14), and
// Collapse on a step made up for it. A lit place of any other step takes no press.
{
  const press = (doc) => doc.querySelector('.bt-hole').dispatchEvent(new doc.defaultView.Event('click'));
  for (const [win, id, n, to, action] of [['panel', 'head-expand', 14, 15, 'expand'], ['dashboard', 'collapse', 22, 23, 'collapse']]) {
    box.BALU_TUTORIAL = win === 'panel' ? REAL : { ...CAT, steps: CAT.steps.map((s) => (s.n === 22 ? { ...s, target: '#collapse' } : s.n === 23 ? { ...s, window: 'panel', target: null } : s)) };
    const { doc, view } = page(`<button id="${id}">x</button><div id="d21">x</div><button id="nav-memory">x</button>`);
    const sent = [];
    const tour = B.create({ win, doc, view, send: (m) => sent.push(m), goPage() {}, state: () => stateOf() });
    tour.startAt(win === 'panel' ? 11 : 21); await tick(5);
    assert.ok(!doc.querySelector('.bt-hole').hidden);
    sent.length = 0; press(doc);
    eq(sent, [], `${win}: a press on any other lit place does nothing`);
    assert.ok(!doc.querySelector('.bt-hole').classList.contains('press'));
    tour.startAt(n); await tick(5);
    assert.ok(doc.querySelector('.bt-hole').classList.contains('press'), `${win}: the lit ${id} takes a press`);
    sent.length = 0; press(doc); press(doc);
    eq(sent, [{ type: 'tour', action: 'step', step: to }, { type: 'dashboard', action }], `${win}: on to step ${to} in the other window, once`);
    tour.destroy();
  }
  box.BALU_TUTORIAL = CAT;
}

// The page of a step with none of its own is the one its sidebar button opens (step 13 stayed on step 12's page), and
// a state coming in (one follows every step) draws the card again with the focus on the same button.
{
  box.BALU_TUTORIAL = REAL;
  const { doc, view } = page('<button id="nav-model">x</button><button id="nav-abilities">x</button><button id="head-expand">x</button>');
  doc.defaultView.HTMLElement.prototype.focus = function () { doc.__focus = this; };
  Object.defineProperty(doc, 'activeElement', { configurable: true, get: () => (doc.__focus?.isConnected ? doc.__focus : doc.body) });
  const pages = [];
  const tour = B.create({ win: 'panel', doc, view, send() {}, goPage: (p) => pages.push(p), state: () => stateOf() });
  const navs = REAL.steps.filter((s) => s.window === 'panel' && !s.page && /^#nav-/.test(s.target ?? ''));
  for (const s of navs) {
    pages.length = 0;
    tour.startAt(s.n); await tick(5);
    eq(pages, [s.target.slice(5)], `step ${s.n} opens its button's page`);
  }
  tour.startAt(14); await tick(5);
  for (const k of ['next', 'back']) {
    doc.querySelector(`[data-tour="${k}"]`).focus();
    tour.update(stateOf({ active: true, step: 14, mode: 'all' })); await tick(5);
    assert.equal(doc.activeElement?.dataset?.tour, k, `a new state leaves the focus on ${k}`);
  }
  tour.destroy();
  box.BALU_TUTORIAL = CAT;
}

// Every real step card, in each window and language, with the state as the sidecar sends it: no "null" or "undefined"
// in the words (append and replaceChildren write a null child as that text: step 1 showed "nullnull", step 10 "null").
{
  box.BALU_TUTORIAL = REAL;
  const targets = [...new Set(REAL.steps.map((s) => s.target).filter(Boolean))];
  const body = targets.map((sel) => {
    const id = sel.match(/^#([\w-]+)$/)?.[1], k = sel.match(/^\[data-k="([\w-]+)"\]$/)?.[1];
    assert.ok(id || k, `a target this test can draw: ${sel}`);
    return id ? `<div id="${id}">x</div>` : `<div data-k="${k}">x</div>`;
  }).join('');
  const keys = { talk: '⌃⌥', write: '⌥⌘', ask: '⌥⌘', list: '⌃⌥L', snap: '⌃⌥A', pause: '⌃⌥M', summon: '⌃⌥S', circle: '⌃⌘' };
  const bad = (n) => [...n.childNodes].flatMap((c) => (c.nodeType === 3 ? (/\b(null|undefined)\b|nullnull/.test(c.data) ? [c.data] : []) : bad(c)));
  const seen = new Set();
  for (const lang of ['pt', 'en']) {
    for (const win of ['panel', 'dashboard']) {
      const { doc, view } = page(body);
      const st = { ...stateOf({ lang, keys, newItems: [], mode: 'all' }, { notLite: true }), lite: false };
      const tour = B.create({ win, doc, view, send() {}, goPage() {}, state: () => st });
      tour.update(st);
      // Each step in the window that owns it (a step of no window stays with the one before it, as in tour.js).
      for (const s of REAL.steps.filter((x) => (x.n >= Math.min(...REAL.steps.filter((y) => y.window === 'dashboard').map((y) => y.n))) === (win === 'dashboard'))) {
        tour.startAt(s.n); await tick(5);
        const card = doc.querySelector('.bt-card.bt-step');
        if (!card || tour.pane !== 'step' || tour.step !== s.n) continue; // not on this computer (a Mac-only or off step)
        seen.add(s.n);
        eq(bad(card), [], `step ${s.n} (${win}, ${lang}): no "null" or "undefined" in the card`);
        if (s.n === 10) assert.ok(card.querySelector('.bt-say') && !card.querySelector('.bt-try'), 'step 10 has Say and no Try it');
      }
      tour.destroy();
    }
  }
  for (const n of [1, 3, 4, 10, 15, 23]) assert.ok(seen.has(n), `step ${n} was drawn`);
  box.BALU_TUTORIAL = CAT;
}

// ---------- the panel: page, links, scripts ----------
const at = (s) => html.indexOf(s);
assert.ok(at('<script src="../i18n/pt-BR.js"></script>') < at('<script src="../i18n/tutorial.js"></script>') && at('<script src="../i18n/tutorial.js"></script>') > 0, 'tutorial.js after pt-BR.js');
assert.ok(at('<script src="tour.js"></script>') > 0 && at('<script src="tour.js"></script>') < at('<script src="panel.js"></script>'), 'tour.js before panel.js');
assert.ok(html.includes('<link rel="stylesheet" href="tour.css">'));
assert.match(html, /<section class="pane" id="pane-catalog" hidden><\/section>/);
assert.ok(!/nav-catalog/.test(html), 'no sidebar button for it');
const help = panelJs.slice(panelJs.indexOf("group($t('Help'), null, null,"), panelJs.indexOf('// ---------------------------------------------------------------- Second brain'));
assert.match(help, /link\(tourT\('tourTitle'\), \(\) => tour\.begin\('all'\)/, 'General > Help > Guided tour');
assert.match(help, /link\(tourT\('catalogTitle'\), \(\) => show\('catalog'\)/, 'General > Help > What Balu does');
assert.match(panelJs, /if \(name === 'catalog' && changed\) send\(\{ type: 'tour', action: 'catalog' \}\)/, 'opening the page tells the sidecar');
assert.ok(!/\bfetch\(|XMLHttpRequest|WebSocket/.test(tourJs), 'the tour calls no service');

// The real panel with the engine: the catalog page draws, Help has its links, the Home banner shows.
{
  const w = parseHTML(html.replace(/<script[\s\S]*?<\/script>/g, ''));
  const noop = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : noop), apply: () => noop, construct: () => noop });
  const sent = [];
  const capture = (...a) => { const m = a.map(String).join(' ').match(/^\[preview\] would send (.*)$/); if (m) sent.push(JSON.parse(m[1])); };
  const win = {
    ...LANG, BALU_TUTORIAL: REAL,
    matchMedia: () => ({ matches: true, addEventListener() {} }), innerWidth: 420, innerHeight: 560, devicePixelRatio: 1, Jarvis: noop,
    requestAnimationFrame: () => 0, cancelAnimationFrame() {}, performance, Date, Math, JSON, Promise, Map, Set, setTimeout, clearTimeout, setInterval, clearInterval, URLSearchParams,
    location: { search: '?tab=catalog&tournew' }, navigator: { platform: 'MacIntel', userAgent: 'Macintosh', onLine: true },
    console: { log: capture, info() {}, warn() {}, error() {}, debug() {} },
    fetch: () => Promise.resolve({ json: () => ({ updates: [] }) }), CSS: { escape: (s) => String(s).replace(/["\\]/g, '\\$&') },
    getComputedStyle: () => ({ rowGap: '0', getPropertyValue: () => '' }), document: w.document,
  };
  for (const k of ['Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent', 'Node', 'HTMLElement']) if (k in w.window) win[k] = w.window[k];
  win.window = win; win.self = win; win.globalThis = win;
  win.addEventListener = () => {}; win.removeEventListener = () => {};
  w.window.HTMLCanvasElement.prototype.getContext = () => noop;
  w.window.HTMLElement.prototype.focus = function () {};
  w.window.HTMLElement.prototype.getClientRects = () => [];
  w.window.HTMLElement.prototype.getBoundingClientRect = () => ({ top: 0, left: 0, width: 10, height: 10, right: 10, bottom: 10 });
  w.window.HTMLElement.prototype.animate = () => ({ finished: Promise.resolve(), cancel() {} });
  const c = vm.createContext(win);
  vm.runInContext(tourJs, c);
  vm.runInContext(panelJs, c);
  let last = null;
  const real = win.__panel;
  win.__panel = (m) => { if (m.kind === 'state') last = m.state; return real(m); };
  await tick(30);
  const $ = (q) => w.document.querySelector(q);
  assert.ok(!$('#pane-catalog').hidden, 'the catalog page opens by its tab');
  assert.ok($('#pane-catalog .bt-cat [data-item="reminders"]'), 'with the real items');
  assert.ok(sent.some((m) => m.type === 'tour' && m.action === 'catalog'), 'and says it opened');
  win.__panel({ kind: 'state', state: { ...last, tab: 'general' } });
  await tick(5);
  assert.ok($('#pane-general [data-k="tour"]') && $('#pane-general [data-k="catalog"]'), 'General > Help has both links');
  win.__panel({ kind: 'state', state: { ...last, tab: 'home' } });
  await tick(5);
  assert.match($('#pane-home .bt-banner')?.textContent ?? '', last.tour.lang === 'en' ? /New in the tutorial: \d+ items/ : /Novo no tutorial: \d+ itens/, 'the Home banner, in the app\'s language');
}

console.log('tutorial panel tests: passed');
process.exit(0); // the panel's own timers would keep it running
