// "Skip Allow prompts" (the panel's General page) goes on only with a yes to its question, and goes off with "Allow file
// edits and commands", never coming back on by itself: not when Allow is switched on again, not from settings 1.1.0
// saved with Allow off and it on. The real sidecar (sidekick.mjs) on a temp home: first over stdin, like the shell; then
// the real panel in a real Chrome (chromewindow.mjs says what's bridged), with the mouse and the keyboard.
// No Chrome: that part is skipped, or fails with BALU_REQUIRE_CHROME=1.
// No network. Run: npm test (or node test/skipallow-ask.test.mjs)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { APP_FOLDER } from '../identity.mjs';
import { chrome, panelWindow } from './chromewindow.mjs';
import { killAll, settle, sidecar } from './scriptedmodel.mjs';

delete process.env.JARVIS_HANDS;
const until = async (f, what, ms = 20000) => {
  for (const end = Date.now() + ms; Date.now() < end; await settle(20)) if (await f()) return;
  assert.fail(`timed out: ${what}`);
};

/** The real sidecar with these settings: state() is [Allow, Skip] as the panel gets them, saved() as they're kept. */
async function app(settings = {}) {
  const s = await sidecar({ settings, prefix: 'balu-skip-home-' });
  const last = () => s.out.findLast((x) => x.type === 'panel' && x.msg?.kind === 'state')?.msg.state;
  const a = {
    s, state: () => { const x = last(); return [x.actions, x.skipAllow]; },
    saved: () => { const x = JSON.parse(fs.readFileSync(path.join(s.home, 'data', APP_FOLDER, 'Data', 'settings.json'), 'utf8')); return [!!x.allowActions, !!x.skipAllow]; },
    /** Sends a message; then one that always answers with a new state, once that one has been through. */
    send: async (m) => { s.send(m); const from = s.out.length; s.send({ type: 'menu', id: 'sound', from: 'panel' }); await s.next((x) => x.type === 'panel' && x.msg?.kind === 'state', 'a state', from); },
    menu: (id, from = 'panel') => a.send({ type: 'menu', id, from }),
    is: async (want, what) => { await until(() => String(a.state()) === String(want) && String(a.saved()) === String(want), `${what}: [Allow, Skip] ${want}, not ${a.state()} (saved ${a.saved()})`); await settle(150); assert.deepEqual([a.state(), a.saved()], [want, want], what); },
    stop: () => new Promise((done) => { s.child.once('exit', done); s.child.kill(); }),
  };
  s.send({ type: 'ui_ready' });
  s.send({ type: 'panel_open' });
  await until(last, 'the sidecar up', 60000); // slow to start on a busy computer
  return a;
}

const failed = [];
async function scenario(name, f) {
  try { await f(); console.log(`ok   ${name}`); } catch (e) { failed.push(name); console.error(`FAIL ${name}\n     ${String(e.stack).split('\n').slice(0, 8).join('\n     ')}`); }
}

// ---------- the sidecar ----------
await scenario('sidecar: only the yes turns it on, only the panel sends it, only with Allow on', async () => {
  const a = await app({ allowActions: true });
  await a.menu('skipallow'); await a.is([true, false], 'the plain message only turns it off');
  for (const id of ['skipallow:', 'skipallow:true', 'skipallow:off', 'skipallow:ON']) { await a.menu(id); await a.is([true, false], id); }
  for (const from of ['dashboard', 'overlay', 'onboarding']) { await a.menu('skipallow:on', from); await a.is([true, false], `from ${from}`); }
  await a.menu('skipallow:on'); await a.is([true, true], 'the yes');
  await a.menu('skipallow:on'); await a.is([true, true], 'the yes again');
  await a.menu('skipallow'); await a.is([true, false], 'off, straight away');
  await a.menu('actions'); await a.is([false, false], 'Allow off');
  await a.menu('skipallow:on'); await a.is([false, false], 'with Allow off, refused');
  await a.stop();
});
await scenario('sidecar: Allow going off takes it off, and it stays off as Allow comes back', async () => {
  const a = await app({ allowActions: true, skipAllow: true });
  await a.menu('actions'); await a.is([false, false], 'Allow off on the panel');
  await a.menu('actions'); await a.is([true, false], 'and on again');
  await a.menu('skipallow:on'); await a.is([true, true], 'the yes');
  await a.send({ type: 'set_actions', on: true, from: 'onboarding' }); await a.is([true, true], 'the setup guide leaving Allow on changes nothing');
  await a.send({ type: 'set_actions', on: false, from: 'onboarding' }); await a.is([false, false], 'Allow off in the setup guide');
  await a.send({ type: 'set_actions', on: true, from: 'onboarding' }); await a.is([true, false], 'and on again');
  await a.stop();
});
await scenario('sidecar: settings saved by 1.1.0', async () => {
  const kept = { onboarded: true, seenVersion: '1.1.0' };
  let a = await app({ ...kept, allowActions: false, skipAllow: true });
  assert.deepEqual(a.state(), [false, false], 'Allow off, Skip on: Skip is off');
  await a.menu('actions'); await a.is([true, false], 'Allow on: Skip does not come back by itself');
  await a.stop();
  a = await app({ ...kept, allowActions: true, skipAllow: true });
  await a.menu('sound'); await a.is([true, true], 'both on: nothing changes');
  await a.stop();
  a = await app({ ...kept, allowActions: true, skipAllow: false });
  await a.menu('sound'); await a.is([true, false], 'only Allow on: nothing changes');
  await a.stop();
  a = await app(kept);
  await a.menu('sound'); await a.is([false, false], 'neither: both off, as they come');
  await a.stop();
});

// ---------- the panel, in a real Chrome ----------
const browser = await chrome();
if (browser) {
  const k = (id) => `#pane-general [data-k="${id}"]`;
  const focus = (w) => w.page.evaluate(() => document.activeElement?.dataset?.k ?? document.activeElement?.id);
  // Measured in one go: a new state may draw the page again at any time.
  const box = (w, q) => w.page.evaluate((x) => { const n = document.querySelector(x); n.scrollIntoView({ block: 'nearest' }); const b = n.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }, q);
  const click = async (w, q) => w.page.mouse.click(...await box(w, q));
  const asked = (w) => w.page.waitForSelector('#skip-ask', { timeout: 20000 });
  const gone = async (w) => { await w.page.waitForSelector('#skip-ask', { state: 'detached', timeout: 20000 }); };
  const sent = (w) => w.sent.filter((m) => m.type === 'menu' && /^skipallow/.test(m.id)).map((m) => m.id);
  const drawn = (w, on) => w.page.waitForSelector(`${k('skipallow')}[aria-checked="${on}"]`, { timeout: 20000 });
  const general = async (w) => { await until(async () => { await click(w, '#nav-general'); return w.page.locator(k('actions')).isVisible(); }, 'the General page'); };
  const inChrome = (name, f, { lang = 'en', ...settings } = {}) => scenario(`Chrome: ${name}`, async () => {
    const a = await app({ appLang: lang, allowActions: true, ...settings }), w = await panelWindow(browser, a.s, { lang });
    try { await general(w); await f(a, w); assert.deepEqual(w.errors, [], 'no error on the page'); } finally { await w.close(); await a.stop(); }
  });

  await inChrome('a click only asks; every no sends nothing', async (a, w) => {
    const no = async (what, back = 'skipallow') => { await gone(w); assert.deepEqual(sent(w), [], `${what}: nothing sent`); await a.is([true, false], what); if (back) assert.equal(await focus(w), back, `${what}: the focus goes back`); };
    await click(w, k('skipallow')); await asked(w);
    assert.equal(await w.page.locator(k('skipallow')).getAttribute('aria-checked'), 'false', 'still off while it asks');
    assert.equal(await focus(w), 'skipno', 'the focus starts on Not now');
    assert.equal(await w.page.getByRole('group', { name: 'Turn on? I will stop asking on simple steps.' }).count(), 1, 'a group named by the question');
    await click(w, k('skipno')); await no('Not now');
    await w.page.mouse.dblclick(...await box(w, k('skipallow')), { delay: 30 }); await asked(w); await click(w, k('skipno')); await no('a double click on the switch');
    // The keyboard: Enter asks, Enter again is Not now; Esc closes the question and leaves the panel open.
    await w.page.keyboard.press('Enter'); await asked(w); await w.page.keyboard.press('Enter'); await no('Enter twice');
    await w.page.keyboard.press('Enter'); await asked(w); await w.page.keyboard.press('Escape'); await no('Esc'); assert.equal(w.hidden, false);
    // Another page and back; the panel closed and opened again.
    await click(w, k('skipallow')); await asked(w); await click(w, '#nav-home'); await general(w); await no('another page', null);
    await click(w, k('skipallow')); await asked(w); await w.page.evaluate(() => window.__TAURI__.core.invoke('panel_hide')); await until(() => w.hidden, 'hidden'); await w.show(); await general(w); await no('the panel closed', null);
    // The second click of a double one, landing on Turn on, is not a yes.
    await click(w, k('skipallow')); await asked(w);
    await w.page.evaluate(() => document.querySelector('[data-k="skipyes"]').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 })));
    await a.is([true, false], 'the second click of a double click'); assert.deepEqual(sent(w), []); assert.equal(await focus(w), 'skipno');
  });
  await inChrome('Turn on sends one yes; off is direct; Allow off takes it with it', async (a, w) => {
    await click(w, k('skipallow')); await asked(w);
    await w.page.keyboard.press('Tab'); assert.equal(await focus(w), 'skipyes');
    await a.menu('sound'); assert.equal(await w.page.locator('#skip-ask').count(), 1, 'an update keeps the question'); assert.equal(await focus(w), 'skipyes', 'and the focus');
    await click(w, k('skipyes')); await gone(w); await drawn(w, true);
    assert.deepEqual(sent(w), ['skipallow:on']); await a.is([true, true], 'on');
    assert.equal(await focus(w), 'skipallow');
    await click(w, k('skipallow')); await drawn(w, false);
    assert.deepEqual(sent(w), ['skipallow:on', 'skipallow']); await a.is([true, false], 'off'); assert.equal(await w.page.locator('#skip-ask').count(), 0, 'with nothing asked');
    await click(w, k('skipallow')); await asked(w); await click(w, k('skipyes')); await drawn(w, true);
    await click(w, k('actions')); await w.page.waitForSelector(k('skipallow'), { state: 'detached' }); await a.is([false, false], 'Allow off');
    await click(w, k('actions')); await drawn(w, false); await a.is([true, false], 'Allow on again');
    // Allow going off with the question open closes it, for good.
    await click(w, k('skipallow')); await asked(w); await click(w, k('actions')); await gone(w); await click(w, k('actions')); await drawn(w, false);
    assert.equal(await w.page.locator('#skip-ask').count(), 0);
  });
  await inChrome('settings of 1.1.0, Allow off and Skip on: not on by itself', async (a, w) => {
    assert.equal(await w.page.locator(k('skipallow')).count(), 0);
    await click(w, k('actions')); await drawn(w, false); await a.is([true, false], 'Allow on');
  }, { allowActions: false, skipAllow: true, seenVersion: '1.1.0' });
  for (const [lang, want] of [['en', 'Turn on? I will stop asking on simple steps.|Not now|Turn on'], ['pt-BR', 'Ligar? Vou parar de perguntar nos passos simples.|Agora não|Ligar']]) {
    await inChrome(`the words, ${lang}`, async (a, w) => {
      await click(w, k('skipallow')); await asked(w);
      assert.equal([await w.page.locator('#skip-ask').innerText(), ...await w.page.locator('.askbox button').allTextContents()].join('|'), want);
      const at = await w.page.evaluate(() => { const [b, p] = ['.askbox', '#pane-general'].map((q) => document.querySelector(q).getBoundingClientRect()); return { top: b.top - p.top, under: p.bottom - b.bottom, wide: document.documentElement.scrollWidth - innerWidth }; });
      assert.ok(at.top >= 0 && at.under >= -1 && at.wide <= 0, `in view, and it fits: ${JSON.stringify(at)}`);
    }, { lang });
  }
  await browser.close();
}

killAll();
await settle(200);
if (failed.length) { console.error(`\n${failed.length} failed:\n${failed.map((f) => `  ${f}`).join('\n')}`); process.exit(1); }
console.log(`skipallow-ask: all passed${browser ? '' : ' (SKIP: the real Chrome part did not run)'}`);
process.exit(0);
