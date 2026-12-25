// The guided tour, sidecar side: the real sidekick.mjs spawned with a temp home (test/scriptedmodel.mjs) and driven
// over stdin like the shell and the panel. When the tour opens by itself (a fresh install's welcome after the setup
// guide, an update's offer in place of What's new, only while idle), what Skip, See later and Esc keep, the tray item,
// Try it (a scripted local model, no network) and the shell's tour_active; and the panel's own engine (panel/tour.js,
// on a linkedom page) driven against it, as on the app. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';
import { APP_FOLDER } from '../identity.mjs';
import { isAsk, isDone, killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';

await import('../../../i18n/tutorial.js');
const T = globalThis.BALU_TUTORIAL;
assert.ok(T && Number.isInteger(T.REV) && T.REV >= 2, 'tutorial.js is there, with a revision');

const FAST = { JARVIS_TOUR_RETRY_MS: '300' };
const UPDATED = { JARVIS_VERSION: '1.3.0', ...FAST };
const step = (id) => T.steps.find((x) => x.id === id);
const shownHere = ({ tour: { conds: c, platform } }) => T.steps.filter((x) => (!x.platforms?.length || x.platforms.includes(platform)) && (x.when ?? []).every((k) => (k.startsWith('!') ? !c[k.slice(1)] : c[k])));
const isState = (m) => m.type === 'panel' && m.msg?.kind === 'state';
const isShow = (m) => m.type === 'panel_show';
// Offers presented (the log's tour offer lines); a launch with no model also opens the panel on its own, on Model.
const offered = (s) => (logs(s).match(/ tour \{"action":"offer"/g) ?? []).length;
const isActive = (on) => (m) => m.type === 'tour_active' && m.on === on;
const dataDir = (s) => path.join(s.home, 'data', APP_FOLDER, 'Data');
const settings = (s) => JSON.parse(fs.readFileSync(path.join(dataDir(s), 'settings.json'), 'utf8'));
const logs = (s) => { const d = path.join(dataDir(s), 'logs'); return fs.existsSync(d) ? fs.readdirSync(d).map((f) => fs.readFileSync(path.join(d, f), 'utf8')).join('') : ''; };
async function until(pred, what, ms = 40000) { // a busy machine can take 10 s just to start the sidecar
  for (const end = Date.now() + ms; Date.now() < end; await settle(50)) { try { if (pred()) return; } catch {} }
  assert.fail(`timed out: ${what}`);
}
const state = (s, pred, what, from) => s.next((m) => isState(m) && pred(m.msg.state), what, from).then((m) => m.msg.state);
// The panel opened (as the shell does on panel_show): its states come from now on.
async function openPanel(s, from = s.out.length) { s.send({ type: 'panel_open', from: 'panel' }); return state(s, () => true, 'a panel state', from); }
// As main.rs sends it: `from` is the sending window's kind, over anything the page put there.
const tour = (s, m) => s.send({ type: 'tour', ...m, from: 'panel' });
// What the sidecar should count as new for someone coming from rev 1 (or from the one seen), by tour.js's own rule, on this computer.
function expectedNew(st) {
  const c = st.tour.conds, p = st.tour.platform;
  const ok = (w) => (String(w).startsWith('!') ? !c[w.slice(1)] : !!c[w]);
  return T.items.filter((i) => (i.rev ?? 1) > Math.max(1, st.tour.seenRev) && (i.when ?? []).every(ok) && (!i.platforms?.length || i.platforms.includes(p))
    && (c.bridge || !((i.when ?? []).includes('bridge') || /^(bridge|openbot)/i.test(String(i.theme ?? ''))))).map((i) => i.id);
}
// The steps of "Only what's new" here, in order: those that show and are new themselves or hold a new item.
function expectedNewSteps(st, ids) {
  const c = st.tour.conds, ok = (w) => (String(w).startsWith('!') ? !c[w.slice(1)] : !!c[w]);
  return T.steps.filter((x) => (x.when ?? []).every(ok) && (!x.platforms?.length || x.platforms.includes(st.tour.platform)) && (x.rev > Math.max(1, st.tour.seenRev) || (x.items ?? []).some((id) => ids.includes(id))))
    .map((x) => x.id);
}
// The panel's engine (panel/tour.js with the real tutorial.js) on a page with every place a panel step lights, wired
// as the shell does: each state from `from` on goes to its update(), and what it sends goes on as main.rs sends it.
const tourJs = fs.readFileSync(new URL('../../../panel/tour.js', import.meta.url), 'utf8');
function panelEngine(s, from) {
  const box = { BALU_TUTORIAL: T, navigator: { onLine: true }, setTimeout, clearTimeout };
  box.globalThis = box;
  vm.runInNewContext(tourJs, box);
  // "#id", '[data-k="x"]', '[data-k^="x:"]' (any that starts so), '#pane-page [...]' (inside that
  // page) and '#id .class' (a part of it); of a list, the first.
  const places = T.steps.map((x) => x.target).filter(Boolean).map((q) => {
    const part = q.match(/^#([\w-]+)(?: >)? \.([\w.-]+)/);
    if (part) return `<div id="${part[1]}"><div class="${part[2].replaceAll('.', ' ')}">x</div></div>`;
    const [, id, any, k] = q.split(', ')[0].match(/^(?:#([\w-]+))?(?:\s*\[data-k(\^?)="([^"]+)"\])?$/), option = k ? `<div data-k="${k}${any ? 'x' : ''}">x</div>` : 'x';
    return id ? `<div id="${id}">${option}</div>` : option;
  });
  const w = parseHTML(`<!doctype html><html><body>${places.join('')}</body></html>`);
  w.window.HTMLElement.prototype.getBoundingClientRect = function () { return { left: 10, top: 10, right: 60, bottom: 30, width: 50, height: 20 }; };
  w.window.HTMLElement.prototype.focus = function () {};
  const view = { innerWidth: 420, innerHeight: 560, addEventListener() {}, removeEventListener() {}, requestAnimationFrame: (f) => setTimeout(f, 0) };
  const pages = [];
  let at = from, last = null;
  const create = (win) => box.BaluTour.create({ win, doc: w.document, view, state: () => last, goPage: (p) => pages.push(p), openCatalog: () => pages.push('catalog'),
    handoff() { on = on === panel ? (dash ??= create('dashboard')) : panel; on.update(last); }, // the other window takes it from the sidecar's state
    send: (m) => tour(s, JSON.parse(JSON.stringify(m))) });
  const panel = create('panel');
  let on = panel, dash = null; // the window the tour is in
  const pump = () => { for (; at < s.out.length; at++) if (isState(s.out[at])) { last = s.out[at].msg.state; panel.update(last); dash?.update(last); } };
  pump();
  const timer = setInterval(pump, 5);
  const click = (k) => w.document.querySelector(`[data-tour="${k}"]`).dispatchEvent(new w.window.Event('click'));
  return { get engine() { return on; }, doc: w.document, pages, click, stop: () => { clearInterval(timer); panel.destroy(); dash?.destroy(); } };
}

const model = await scriptedModel();
try {
  // ---------- a fresh install: the welcome once the setup guide is done and closed, not before ----------
  {
    const s = await sidecar({ settings: { onboarded: false }, env: FAST, prefix: 'jarvis-tour-' });
    await s.next((m) => m.type === 'onboarding', 'the setup guide opens');
    const menu = await s.next((m) => m.type === 'menu', 'the tray menu');
    const item = menu.items.find((i) => i.id === 'tour');
    assert.ok(item && item.label === 'Guided tour…' && item.enabled !== false, 'the tray menu has Guided tour…');
    s.send({ type: 'ob_hello', from: 'onboarding' });
    await s.next((m) => m.type === 'onboard' && m.msg?.kind === 'state', 'the guide says hello');
    const done = s.out.length;
    s.send({ type: 'ob_done' });
    await until(() => settings(s).onboarded === true, 'ob_done saves onboarded');
    await settle(1200);
    assert.equal(offered(s), 0, 'nothing opens over the setup guide');
    assert.equal(settings(s).tour.welcome, true, 'the welcome is waiting');
    const closed = s.out.length;
    s.send({ type: 'ob_closed' });
    await until(() => offered(s) === 1, 'the welcome once the guide is closed');
    await s.next(isShow, 'the panel opens with it', closed);
    const st = await openPanel(s);
    assert.equal(st.tour.offer, 'welcome', 'the welcome offer');
    assert.equal(st.tour.newCount, 0, 'a fresh install has nothing "new"');
    assert.deepEqual(st.tour.newItems, []);
    assert.equal(st.tour.active, false);
    assert.equal(st.tour.lang, 'en');
    assert.equal(st.tour.hint, false);
    assert.equal(st.bridge, false, 'state.bridge without openbotBridge');
    assert.deepEqual(Object.keys(st.tour.conds).sort(), [...T.conditions].sort(), 'every condition tutorial.js names');
    assert.equal(st.tour.conds.bridge, false);
    // A fresh install of Speaking: Classic, Text only, Fish Audio, and no key.
    assert.deepEqual(['live', 'geminiKey', 'speaks', 'fish', 'gemini', 'studio', 'voiceKey', 'voiceShared', 'fishFree', 'studioOk', 'studioBusy', 'studioVoices', 'eleven', 'elevenVoices'].filter((k) => st.tour.conds[k]), ['fish']);
    // And of Listening: voice control on, nothing paused, nothing hands-free. The voice model, where one is needed, isn't here.
    const v = st.voice, hears = ['voiceOn', 'voiceDownload', 'voiceLoading', 'voiceError', 'paused', 'pauseKey', 'mics', 'listenOn', 'wakeOn', 'voiceWait', 'snoozeOn', 'speechOnline'];
    assert.deepEqual(hears.filter((k) => st.tour.conds[k]), hears.filter((k) => ({ voiceOn: v.on, voiceDownload: v.download?.status === 'missing', voiceLoading: v.download?.status === 'downloading', voiceWait: v.on && v.download, pauseKey: v.pauseKeys })[k]));
    assert.deepEqual([v.on, v.paused, v.autoListen, v.wakeWord, v.snoozeListen, v.listenEvery, v.mute, v.autoPause, v.listenSecs, v.lang, v.mic], [true, false, false, false, false, false, true, 10, 8, 'app', ''], 'what the texts of Listening say it comes with');
    // And of Shortcuts, as its page is drawn: the keys, or the commands where no app may hold any; circling's pair is a Mac's.
    assert.deepEqual(['hotkeys', 'highlightOn', 'writeOn'].map((k) => !!st.tour.conds[k]), [!st.bind, !!st.shortcuts?.highlight?.value, !!st.writeKeys && st.writeKeys.value !== 'off']);
    // And of the big window: nothing on its pages, no key for the apps, nothing going on or waiting. Its status is Off only with nothing that hears.
    const { conds } = st.tour, empty = ['homeUse', 'homeNumbers', 'chats', 'actionCard', 'history', 'flows', 'flowResult', 'flowDraft', 'flowOn', 'flowHeld', 'files', 'composioKey', 'moreApps', 'busy', 'waiting', 'logged', 'aiLimit', 'statusTeaching', 'statusWorking'];
    assert.deepEqual(empty.filter((k) => conds[k] !== false), [], 'a fresh install has nothing of the big window\'s');
    assert.equal(typeof conds.showsOff, 'boolean'); if (conds.voiceWait) assert.equal(conds.showsOff, true, 'with the voice model still to download, it says Off');
    assert.equal(shownHere(st).some((x) => x.id === 'grande-pausar'), !conds.showsOff, 'and its Pause listening is there only when it hears');
    assert.ok(['mac', 'windows', 'linux'].includes(st.tour.platform));
    for (const k of Object.keys(st.tour.keys)) assert.ok(T.keys.includes(k), `key ${k} is one tutorial.js documents`);
    // Not now: seen, the hint once.
    let from = s.out.length;
    tour(s, { action: 'close', reason: 'notnow' });
    const after = await state(s, (x) => x.tour.offer === null, 'the offer is gone', from);
    assert.equal(after.tour.hint, true, 'the hint goes out with the next state');
    await until(() => settings(s).tour.seenRev === T.REV && settings(s).tour.hintShown === true && settings(s).tour.welcome === false, 'Not now marks it seen');
    // The tray item: the panel again, with the opening card (a step to go back to is offered by its Start).
    from = s.out.length;
    s.send({ type: 'menu', id: 'tour' });
    await s.next(isShow, 'the tray item opens the panel', from);
    const again = await state(s, (x) => x.tour.offer === 'welcome', 'the tray item shows the opening card', from);
    assert.equal(again.tour.hint, false, 'the hint showed once only');
    await until(() => / tour \{"action":"menu"/.test(logs(s)), 'the tray item is logged');
    s.child.kill();
  }

  // ---------- an update with a newer revision: the offer instead of What's new; Esc keeps the step ----------
  let carried;
  {
    const s = await sidecar({ settings: { seenVersion: '1.1.0' }, env: UPDATED, prefix: 'jarvis-tour-' });
    s.send({ type: 'ui_ready' });
    await until(() => offered(s) === 1, 'the offer after the update');
    const st = await openPanel(s);
    assert.equal(st.tour.offer, 'update', 'the update offer');
    assert.equal(st.whatsNewFrom, '1.1.0', "What's new still knows this update's changes");
    assert.notEqual(st.tab, 'whatsnew', "What's new doesn't open with it");
    const want = expectedNew(st);
    assert.ok(want.length > 0 && want.every((id) => T.items.find((i) => i.id === id).rev >= 2), 'the items after rev 1 are new');
    assert.deepEqual(st.tour.newItems, want, 'newItems: those items, shown here');
    assert.equal(st.tour.newCount, want.length);
    await settle(3000);
    assert.ok(!s.out.some((m) => isState(m) && m.msg.state.tab === 'whatsnew'), "What's new never opened by itself");
    assert.equal(offered(s), 1, 'offered once');
    // Only what's new, a step on, then Esc in the middle.
    let from = s.out.length;
    tour(s, { action: 'start', mode: 'new', stepId: 'geral-sons' });
    await s.next(isActive(true), 'tour_active on to the shell', from);
    const on = await state(s, (x) => x.tour.active, 'active in the state', from);
    assert.equal(on.tour.offer, null);
    assert.equal(on.tour.stepId, 'geral-sons');
    assert.equal(on.tour.mode, 'new');
    tour(s, { action: 'step', stepId: 'geral-permitir' });
    tour(s, { action: 'step', stepId: 'no-such-step' }); tour(s, { action: 'step', stepId: 7 }); tour(s, { action: 'step', step: 7 });
    tour(s, { action: 'seen', menu: 'geral' }); tour(s, { action: 'seen', menu: 'geral' }); tour(s, { action: 'seen', menu: 'no-such-menu' });
    await until(() => settings(s).tour.seen.length, 'the menu gone through is saved');
    assert.deepEqual([settings(s).tour.stepId, settings(s).tour.seen], ['geral-permitir', ['geral']], 'the step is saved, by a name it knows; the menu, once');
    from = s.out.length;
    tour(s, { action: 'close', reason: 'esc' });
    await s.next(isActive(false), 'tour_active off to the shell', from);
    const off = await state(s, (x) => !x.tour.active, 'closed', from);
    assert.equal(off.tour.resumeStep, 'geral-permitir', 'Esc keeps the step to go back to');
    assert.equal(off.tour.stepId, null);
    assert.deepEqual(off.tour.seen, ['geral']);
    assert.equal(off.tour.hint, true, 'the hint once');
    assert.equal(off.tour.newCount, 0, 'seen: nothing new any more');
    await until(() => settings(s).tour.seenRev === T.REV && settings(s).tour.stepId === 'geral-permitir', 'Esc marks it seen and keeps the step');
    // Collapse (the big window closing mid-tour) keeps the step; done forgets it.
    tour(s, { action: 'start', mode: 'all', stepId: 'geral-permitir' });
    await s.next(isActive(true), 'on again');
    from = s.out.length;
    tour(s, { action: 'close', reason: 'collapse' });
    await s.next(isActive(false), 'collapse ends it', from);
    await settle(400);
    assert.equal(settings(s).tour.stepId, 'geral-permitir', 'collapse keeps the step');
    tour(s, { action: 'start', mode: 'all', stepId: 'geral-permitir' }); await s.next(isActive(true), 'on again');
    from = s.out.length;
    tour(s, { action: 'close', reason: 'done' });
    const fin = await state(s, (x) => !x.tour.active, 'done', from);
    assert.equal(fin.tour.resumeStep, null, 'done forgets the step');
    assert.equal(fin.tour.hint, false, 'the hint never twice');
    await until(() => settings(s).tour.stepId === null, 'done forgets the saved step');
    assert.deepEqual(settings(s).tour.seen, ['geral'], 'and keeps the menus gone through');
    await until(() => / tour \{"action":"start"/.test(logs(s)) && / tour \{"action":"close","reason":"esc"/.test(logs(s)), 'the actions are logged');
    carried = settings(s);
    s.child.kill();
  }
  // Seen: the next launch opens nothing.
  {
    const s = await sidecar({ settings: { seenVersion: '1.1.0', tour: carried.tour }, env: UPDATED, prefix: 'jarvis-tour-' });
    s.send({ type: 'ui_ready' });
    await settle(3500);
    assert.equal(offered(s), 0, 'no offer once seen');
    s.child.kill();
  }

  // ---------- Only what's new from the update offer, the panel's engine against the sidecar ----------
  // Set up before, no tour in the settings (coming from 1.1.0), rev 1 seen, rev 2 (1.2.0's tour) or 3 (1.3.0's). Only what's new opens the first
  // new step, or the first with a new item (from rev 1 all of them are, so the offer has no button for it), the sidecar keeps that step, and only the end of the run counts as seen.
  for (const seenRev of [null, 1, 2, 3]) {
    const s = await sidecar({ settings: { onboarded: true, seenVersion: '1.1.0', ...(seenRev ? { tour: { seenRev } } : {}) }, env: UPDATED, prefix: 'jarvis-tour-' });
    s.send({ type: 'ui_ready' });
    await until(() => offered(s) === 1, 'the update offer');
    const from = s.out.length;
    const st = await openPanel(s, from);
    assert.equal(st.tour.offer, 'update');
    const want = expectedNewSteps(st, expectedNew(st));
    assert.ok(want.length > 0, `steps with something new (${want})`);
    if (seenRev === 2) { // coming from 1.2.0: this version's own, in both windows
      assert.ok(want.length < shownHere(st).length && want.every((id) => step(id).rev > seenRev || step(id).items.some((i) => T.items.find((x) => x.id === i).rev > seenRev)), `only what is new since then: ${want}`);
      for (const id of ['inicio-ensina', 'memoria-guardar', 'grande-numeros', 'grande-mensagens', 'grande-buscar', 'grande-fluxo-descrever', 'grande-arquivo-aviso', 'grande-chave', 'grande-idioma', 'grande-estado', 'grande-recolher']) assert.ok(want.includes(id), `${id} is in it: ${want}`);
    }
    const fresh = expectedNew(st).map((id) => T.items.find((i) => i.id === id));
    const here = shownHere(st).map((x) => x.id ?? x); // an item can be on every system and its step on a Mac only (gemini-quota)
    for (const i of fresh.filter((x) => here.includes(x.step))) assert.ok(want.some((id) => step(id).items?.includes(i.id)), `the new item ${i.id} is on a step of the run`);
    const p = panelEngine(s, from);
    try {
      const all = shownHere(st).length;
      assert.equal(!!p.doc.querySelector('[data-tour="new"]'), want.length < all, "the offer has Only what's new, unless that is the whole tour");
      if (want.length < all) p.click('new'); else p.engine.begin('new');
      await until(() => settings(s).tour.stepId === want[0], `the sidecar keeps step ${want[0]} (saved: ${JSON.stringify(settings(s).tour)})`);
      await until(() => p.doc.querySelector('.bt-title')?.textContent === step(want[0]).title.en.replace('{name}', st.name), 'its card');
      await until(() => s.out.filter(isState).at(-1).msg.state.tour.active, 'on in the state');
      await settle(600); // nothing closes it after
      const on = s.out.filter(isState).at(-1).msg.state.tour;
      assert.ok(on.active && on.mode === 'new' && on.stepId === want[0], `still open, on step ${want[0]}: ${JSON.stringify({ active: on.active, stepId: on.stepId, mode: on.mode })}`);
      assert.equal(p.engine.pane, 'step', 'a step is up');
      assert.equal(p.engine.step, want[0]);
      assert.equal(p.doc.querySelector('.bt-count span').textContent, `1 of ${want.filter((id) => step(id).menu === step(want[0]).menu).length}`, 'counted in its menu');
      assert.equal(settings(s).tour.seenRev, seenRev ?? 0, 'not seen yet');
      assert.ok(!/ tour \{"action":"close"/.test(logs(s)), 'nothing closed it');
      // Next through the new steps one by one, then the end: seen.
      for (const id of want.slice(1)) { p.engine.next(); await until(() => settings(s).tour.stepId === id && p.engine.step === id, `on to ${id}`); }
      p.engine.next();
      await until(() => settings(s).tour.seenRev === T.REV && settings(s).tour.stepId === null, 'the end of the run is seen');
      assert.deepEqual(p.pages.filter((x) => x === 'catalog'), [], 'no What Balu does page instead');
    } finally { p.stop(); s.child.kill(); }
  }

  // ---------- taken up again at the step it was left on, by its name; one not on this screen now: the nearest ----------
  const kept = (tourCfg) => sidecar({ settings: { onboarded: true, seenVersion: '1.2.0', tour: { seenRev: T.REV, later: 0, hintShown: true, ...tourCfg } }, env: UPDATED, prefix: 'jarvis-tour-' });
  for (const [at, shown] of [['geral-sincronizar', 'geral-sincronizar'], ['geral-pular-pedidos', 'geral-aprender']]) { // Skip Allow prompts isn't there with Allow off
    const s = await kept({ stepId: at, seen: ['geral', 'gone', 3] });
    s.send({ type: 'ui_ready' });
    const from = s.out.length;
    const st = await openPanel(s, from);
    assert.equal(st.tour.resumeStep, at, 'kept from last time');
    assert.deepEqual(st.tour.seen, ['geral'], 'and the menus it knows');
    const p = panelEngine(s, from);
    try {
      p.engine.begin('all');
      assert.equal(p.engine.pane, 'resume', 'it asks: go on, or from the start');
      p.click('resume');
      await state(s, (x) => x.tour.active && x.tour.stepId === shown, `on at ${shown}`, from);
      await until(() => p.engine.step === shown && settings(s).tour.stepId === shown, 'both sides keep it');
      await until(() => p.doc.querySelector('.bt-title')?.textContent === step(shown).title.en, 'its card');
    } finally { p.stop(); s.child.kill(); }
  }
  // Progress kept by number (never released), or by a name there is no longer: from the start, with nothing asked.
  for (const old of [{ step: 10 }, { stepId: 10 }, { stepId: 'geral-gone' }]) {
    const s = await kept(old), from = s.out.length, st = await openPanel(s, from);
    assert.equal(st.tour.resumeStep, null, `${JSON.stringify(old)}: nothing to go back to`);
    const p = panelEngine(s, from);
    try {
      p.engine.begin('all');
      await until(() => p.engine.pane === 'step' && settings(s).tour.stepId === shownHere(st)[0].id, 'the first step on this system');
    } finally { p.stop(); s.child.kill(); }
  }

  // ---------- a run that ends before any step was drawn (blank) is not seen ----------
  {
    const s = await sidecar({ settings: { seenVersion: '1.1.0' }, env: UPDATED, prefix: 'jarvis-tour-' });
    await until(() => offered(s) === 1, 'the update offer');
    await openPanel(s);
    tour(s, { action: 'start', mode: 'new', stepId: 'geral-onde-apareco' });
    await s.next(isActive(true), 'started');
    const from = s.out.length;
    tour(s, { action: 'close', reason: 'done', blank: true });
    const off = await state(s, (x) => !x.tour.active, 'closed', from);
    assert.equal(off.tour.offer, null);
    assert.ok(off.tour.newCount > 0, 'what\'s new is still new');
    await until(() => / tour \{"action":"close","reason":"done".*"blank":true/.test(logs(s)), 'logged as blank');
    await until(() => settings(s).tour.stepId === null, 'saved: nothing to go back to'); // written after the log
    assert.equal(settings(s).tour.seenRev, 0, 'not seen');
    s.child.kill();
  }

  // ---------- Skip: seen, the hint once ----------
  {
    const s = await sidecar({ settings: { seenVersion: '1.1.0' }, env: UPDATED, prefix: 'jarvis-tour-' });
    await until(() => offered(s) === 1, 'the update offer');
    await openPanel(s);
    let from = s.out.length;
    tour(s, { action: 'close', reason: 'skip' });
    const st = await state(s, (x) => x.tour.offer === null, 'skipped', from);
    assert.equal(st.tour.hint, true, 'the hint after Skip');
    await until(() => settings(s).tour.seenRev === T.REV && settings(s).tour.hintShown, 'Skip marks it seen');
    from = s.out.length;
    s.send({ type: 'menu', id: 'sound' });
    const next = await state(s, () => true, 'the next state', from);
    assert.equal(next.tour.hint, false, 'and only once');
    s.child.kill();
  }

  // ---------- See later: back at the next launch, twice at most ----------
  {
    let tourCfg;
    for (let launch = 1; launch <= 4; launch++) {
      const s = await sidecar({ settings: { seenVersion: launch === 1 ? '1.1.0' : '1.2.0', ...(tourCfg ? { tour: tourCfg } : {}) }, env: UPDATED, prefix: 'jarvis-tour-' });
      if (launch <= 3) {
        await until(() => offered(s) === 1, `the offer at launch ${launch}`);
        const st = await openPanel(s);
        assert.equal(st.tour.offer, 'update', `launch ${launch}: the update offer`);
        const from = s.out.length;
        tour(s, { action: 'close', reason: 'later' });
        const after = await state(s, (x) => x.tour.offer === null, 'later', from);
        assert.equal(after.tour.hint, launch === 1, `launch ${launch}: the hint only the first time`);
        await until(() => settings(s).tour.later === launch && settings(s).tour.seenRev === 0, `later counted (${launch}), not seen`);
      } else {
        await settle(3500);
        assert.equal(offered(s), 0, 'after the third See later it no longer opens by itself');
        const st = await openPanel(s);
        assert.equal(st.tour.offer, null);
        assert.ok(st.tour.newCount > 0, `the new items are still there for the banner (saved: ${JSON.stringify(settings(s).tour)})`);
      }
      tourCfg = settings(s).tour;
      s.child.kill();
    }
  }

  // ---------- not while a question waits: offered once it's answered ----------
  {
    const s = await sidecar({ settings: { seenVersion: '1.1.0' }, env: UPDATED, prefix: 'jarvis-tour-' });
    s.send({ type: 'ui_ready' });
    s.send({ type: 'menu', id: 'ask', from: 'panel' });
    const q = await s.next(isAsk, 'the ask bar is up');
    await settle(3800);
    assert.equal(offered(s), 0, 'no offer while a question is waiting');
    const from = s.out.length;
    s.send({ type: 'answer', id: q.msg.id, text: null });
    await until(() => offered(s) === 1, 'offered once idle', 5000);
    await s.next(isShow, 'the panel opens', from);
    assert.equal((await openPanel(s)).tour.offer, 'update');
    s.child.kill();
  }

  // ---------- Try it: a tryIt item goes as a real request; anything else is refused ----------
  {
    const s = await sidecar({ settings: { openbotBridge: true, tour: { seenRev: T.REV, stepId: null, later: 0, hintShown: true } }, prefix: 'jarvis-tour-' });
    await ready(s, model.baseUrl);
    const st = await openPanel(s);
    assert.equal(st.bridge, true, 'state.bridge with openbotBridge');
    assert.equal(st.tour.conds.bridge, true);
    const pick = T.items.find((i) => i.tryIt && !(i.when ?? []).length && i.say);
    assert.ok(pick, 'a tryIt item with no conditions');
    const words = pick.say.en;
    let from = s.out.length;
    tour(s, { action: 'try', item: pick.id });
    await s.next(isDone, 'the reply to Try it', from, 30000);
    assert.ok(JSON.stringify(s.out.slice(from)).includes(words.slice(0, 12)), 'its words went as the request');
    await until(() => logs(s).includes(` tour_try {"item":"${pick.id}"}`), 'tour_try logged');
    from = s.out.length;
    const notTry = T.items.find((i) => !i.tryIt);
    tour(s, { action: 'try', item: notTry.id });
    tour(s, { action: 'try', item: 'no-such-item' });
    const claudeOnly = T.items.find((i) => i.tryIt && (i.when ?? []).includes('claude'));
    if (claudeOnly) tour(s, { action: 'try', item: claudeOnly.id });
    s.send({ type: 'tour', from: 'overlay', action: 'try', item: pick.id });
    await until(() => logs(s).includes(`tour_try_refused {"item":"${notTry.id}","why":"not_try"}`), 'a non-tryIt item is refused');
    await until(() => logs(s).includes('tour_try_refused {"item":"no-such-item","why":"unknown"}'), 'an unknown item is refused');
    if (claudeOnly) await until(() => logs(s).includes(`tour_try_refused {"item":"${claudeOnly.id}","why":"hidden"}`), 'one hidden here is refused');
    await until(() => logs(s).includes(`tour_try_refused {"item":"${pick.id}","why":"window"}`), 'not from another window');
    await settle(800);
    assert.ok(!s.out.slice(from).some(isDone), 'nothing refused was sent');
    // The catalog opens the panel on its page.
    from = s.out.length;
    tour(s, { action: 'catalog' });
    await s.next(isShow, 'catalog opens the panel', from);
    await state(s, (x) => x.tab === 'catalog', 'on What Balu does', from);
    s.child.kill();
  }
  console.log('tutorial sidecar tests: passed');
} finally {
  killAll();
  model.close();
}
