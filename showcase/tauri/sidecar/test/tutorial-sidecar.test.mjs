// The guided tour, sidecar side: the real sidekick.mjs spawned with a temp home (test/scriptedmodel.mjs) and driven
// over stdin like the shell and the panel. When the tour opens by itself (a fresh install's welcome after the setup
// guide, an update's offer in place of What's new, only while idle), what Skip, See later and Esc keep, the tray item,
// Try it (a scripted local model, no network) and the shell's tour_active. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { APP_FOLDER } from '../identity.mjs';
import { isAsk, isDone, killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';

await import('../../../i18n/tutorial.js');
const T = globalThis.BALU_TUTORIAL;
assert.ok(T && Number.isInteger(T.REV) && T.REV >= 2, 'tutorial.js is there, with a revision');

const FAST = { JARVIS_TOUR_RETRY_MS: '300' };
const UPDATED = { JARVIS_VERSION: '1.2.0', ...FAST };
const isState = (m) => m.type === 'panel' && m.msg?.kind === 'state';
const isShow = (m) => m.type === 'panel_show';
// Offers presented (the log's tour offer lines); a launch with no model also opens the panel on its own, on Model.
const offered = (s) => (logs(s).match(/ tour \{"action":"offer"/g) ?? []).length;
const isActive = (on) => (m) => m.type === 'tour_active' && m.on === on;
const dataDir = (s) => path.join(s.home, 'data', APP_FOLDER, 'Data');
const settings = (s) => JSON.parse(fs.readFileSync(path.join(dataDir(s), 'settings.json'), 'utf8'));
const logs = (s) => { const d = path.join(dataDir(s), 'logs'); return fs.existsSync(d) ? fs.readdirSync(d).map((f) => fs.readFileSync(path.join(d, f), 'utf8')).join('') : ''; };
async function until(pred, what, ms = 10000) {
  for (const end = Date.now() + ms; Date.now() < end; await settle(50)) { try { if (pred()) return; } catch {} }
  assert.fail(`timed out: ${what}`);
}
const state = (s, pred, what, from) => s.next((m) => isState(m) && pred(m.msg.state), what, from).then((m) => m.msg.state);
// The panel opened (as the shell does on panel_show): its states come from now on.
async function openPanel(s, from = s.out.length) { s.send({ type: 'panel_open', from: 'panel' }); return state(s, () => true, 'a panel state', from); }
const tour = (s, m) => s.send({ type: 'tour', from: 'panel', ...m });
// What the sidecar should count as new for someone coming from rev 1, by tour.js's own rule, on this computer.
function expectedNew(st) {
  const c = st.tour.conds, p = st.tour.platform;
  const ok = (w) => (String(w).startsWith('!') ? !c[w.slice(1)] : !!c[w]);
  return T.items.filter((i) => (i.rev ?? 1) > 1 && (i.when ?? []).every(ok) && (!i.platforms?.length || i.platforms.includes(p))
    && (c.bridge || !((i.when ?? []).includes('bridge') || /^(bridge|openbot)/i.test(String(i.theme ?? ''))))).map((i) => i.id);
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
    assert.ok(want.length > 0 && want.every((id) => T.items.find((i) => i.id === id).rev === 2), 'the rev 2 items are new');
    assert.deepEqual(st.tour.newItems, want, 'newItems: the rev 2 items shown here');
    assert.equal(st.tour.newCount, want.length);
    await settle(3000);
    assert.ok(!s.out.some((m) => isState(m) && m.msg.state.tab === 'whatsnew'), "What's new never opened by itself");
    assert.equal(offered(s), 1, 'offered once');
    // Only what's new, a step on, then Esc in the middle.
    let from = s.out.length;
    tour(s, { action: 'start', mode: 'new', from: 2 });
    await s.next(isActive(true), 'tour_active on to the shell', from);
    const on = await state(s, (x) => x.tour.active, 'active in the state', from);
    assert.equal(on.tour.offer, null);
    assert.equal(on.tour.step, 2);
    assert.equal(on.tour.mode, 'new');
    tour(s, { action: 'step', step: 5 });
    await until(() => settings(s).tour.step === 5, 'the step is saved');
    from = s.out.length;
    tour(s, { action: 'close', reason: 'esc' });
    await s.next(isActive(false), 'tour_active off to the shell', from);
    const off = await state(s, (x) => !x.tour.active, 'closed', from);
    assert.equal(off.tour.resumeStep, 5, 'Esc keeps the step to go back to');
    assert.equal(off.tour.step, null);
    assert.equal(off.tour.hint, true, 'the hint once');
    assert.equal(off.tour.newCount, 0, 'seen: nothing new any more');
    await until(() => settings(s).tour.seenRev === T.REV && settings(s).tour.step === 5, 'Esc marks it seen and keeps the step');
    // Collapse (the big window closing mid-tour) keeps the step; done forgets it.
    tour(s, { action: 'start', mode: 'all', from: 5 });
    await s.next(isActive(true), 'on again');
    from = s.out.length;
    tour(s, { action: 'close', reason: 'collapse' });
    await s.next(isActive(false), 'collapse ends it', from);
    await settle(400);
    assert.equal(settings(s).tour.step, 5, 'collapse keeps the step');
    tour(s, { action: 'start', mode: 'all', from: 5 }); await s.next(isActive(true), 'on again');
    from = s.out.length;
    tour(s, { action: 'close', reason: 'done' });
    const fin = await state(s, (x) => !x.tour.active, 'done', from);
    assert.equal(fin.tour.resumeStep, null, 'done forgets the step');
    assert.equal(fin.tour.hint, false, 'the hint never twice');
    await until(() => settings(s).tour.step === null, 'done forgets the saved step');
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
    const s = await sidecar({ settings: { openbotBridge: true, tour: { seenRev: T.REV, step: null, later: 0, hintShown: true } }, prefix: 'jarvis-tour-' });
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
