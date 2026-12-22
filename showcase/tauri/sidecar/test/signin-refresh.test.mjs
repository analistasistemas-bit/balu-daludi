// After Connect the sign-in happens in the browser: the apps' state is asked for again when you come back to the window
// and every so often for a few minutes, until the app is connected. Few requests, and none when nobody clicked Connect.
// The real page in a real Chrome with made-up messages and its own clock (no waiting, whatever the machine's speed);
// then composio.mjs: a click during one of those refreshes isn't lost. Pictures: BALU_SHOTS=<folder>.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chrome } from './chromewindow.mjs';
import { COMPOSIO, MANAGE, createConnections } from '../composio.mjs';

const NAMES = { gmail: 'Gmail', googlecalendar: 'Google Calendar', googledrive: 'Google Drive', googledocs: 'Google Docs', googlesheets: 'Google Sheets', youtube: 'YouTube', github: 'GitHub' };
const conns = (on = [], o = {}) => ({ type: 'connections', key: { set: true, masked: '••••wxyz' }, askBeforeChange: true, apps: Object.entries(NAMES).map(([id, name]) => ({ id, name, featured: true, on: true, state: on.includes(id) ? 'connected' : 'not_connected' })), ...o });

const browser = await chrome();
if (browser) {
  const open = async (lang = 'en', [width, height] = [1200, 760]) => {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' }), errors = [];
    page.setDefaultTimeout(30000);
    page.on('pageerror', (e) => errors.push(e.message));
    await page.clock.install();
    await page.addInitScript(() => {
      window.__sent = []; window.__TAURI__ = { core: { invoke: async (_, a) => { window.__sent.push(a?.msg ?? a); } } };
      window.__hid = false; Object.defineProperty(document, 'hidden', { get: () => window.__hid });
    });
    await page.goto(`${new URL('../../../dashboard/index.html', import.meta.url).href}?lang=${lang}&page=connections&reviews=0`);
    await page.waitForFunction(() => window.__dashboard);
    const w = {
      page, errors,
      give: (m) => page.evaluate((x) => window.__dashboard(x), m),
      asked: () => page.evaluate(() => window.__sent.filter((m) => m.type === 'connection_refresh').length),
      // Each answer comes at once, as from a quick Composio: `on` are the apps connected by then.
      pass: async (s, on = []) => { for (let t = 0; t < s; t += 5) { const n = await w.asked(); await page.clock.runFor(5000); if (await w.asked() > n) { await w.give(conns([], { busy: true })); await w.give(conns(on)); } } },
      back: () => page.evaluate(() => { window.dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange')); }),
      hide: (v) => page.evaluate((x) => { window.__hid = x; document.dispatchEvent(new Event('visibilitychange')); }, v),
      connect: (id) => page.locator(`#connect-${id}`).click(),
      chip: (id) => page.locator(`[data-app="${id}"] .chip`).innerText(),
    };
    await w.give(conns());
    return w;
  };
  const wrong = [];
  const scenario = async (name, run) => { const w = await open(); try { await run(w); assert.deepEqual(w.errors, []); } catch (e) { wrong.push(`${name}: ${e.message.split('\n').slice(0, 6).join(' ')}`); } finally { await w.page.close(); } };

  await scenario('nobody clicked Connect: nothing is asked', async (w) => {
    await w.back(); await w.pass(600); await w.back();
    assert.equal(await w.asked(), 0);
  });
  await scenario('coming back shows it connected, and then nothing more is asked', async (w) => {
    await w.connect('gmail'); await w.give(conns([], { busy: true })); await w.give(conns());
    await w.page.clock.runFor(9000);
    assert.equal(await w.asked(), 0, 'not yet');
    await w.back();
    assert.equal(await w.asked(), 1, 'once, though both the focus and the page showing say so');
    assert.equal(await w.page.locator('#conn-note').count(), 1, 'the note stays meanwhile');
    await w.give(conns([], { busy: true })); await w.back();
    assert.equal(await w.asked(), 1, 'not while it is being asked');
    await w.give(conns(['gmail']));
    assert.equal(await w.chip('gmail'), 'Connected');
    assert.equal(await w.page.locator('#conn-note').count(), 0, 'its chip says so');
    await w.pass(600, ['gmail']); await w.back();
    assert.equal(await w.asked(), 1);
  });
  await scenario('with the window in sight it changes on its own', async (w) => {
    await w.connect('gmail'); await w.give(conns()); await w.pass(60, ['gmail']);
    assert.equal(await w.chip('gmail'), 'Connected');
    assert.equal(await w.asked(), 1);
  });
  await scenario('never connected: a few requests for some minutes, then it stops', async (w) => {
    await w.connect('gmail'); await w.give(conns()); await w.pass(900);
    const n = await w.asked();
    assert.ok(n >= 5 && n <= 16, `${n} requests`);
    await w.back(); await w.pass(600);
    assert.equal(await w.asked(), n, 'over');
  });
  await scenario('window out of sight: nothing until you are back, however long the sign-in took', async (w) => {
    await w.connect('gmail'); await w.give(conns()); await w.hide(true); await w.pass(900);
    assert.equal(await w.asked(), 0);
    await w.hide(false);
    assert.equal(await w.asked(), 1);
  });
  await scenario('two apps: it goes on until both are connected', async (w) => {
    await w.connect('gmail'); await w.give(conns()); await w.connect('github'); await w.give(conns());
    await w.pass(20, ['gmail']); assert.equal(await w.asked(), 1);
    await w.pass(20, ['gmail', 'github']); assert.equal(await w.asked(), 2);
    await w.pass(600); assert.equal(await w.asked(), 2);
  });
  await scenario('no sign-in link: the error stays and nothing is asked', async (w) => {
    await w.connect('gmail'); await w.give(conns([], { error: 'No sign-in link.' })); await w.pass(600); await w.back();
    assert.equal(await w.asked(), 0);
    assert.equal(await w.page.locator('#conn-error').innerText(), 'No sign-in link.');
  });
  if (process.env.BALU_SHOTS) for (const lang of ['pt', 'en']) for (const size of [[1200, 760], [960, 620]]) {
    const w = await open(lang, size);
    await w.give({ kind: 'state', state: { version: '2.0.0', name: 'Balu', look: 'jarvis', appLang: lang, status: { state: 'listening' }, voice: { on: true, paused: false } } });
    await w.connect('gmail'); await w.give(conns()); await w.pass(10); await w.back();
    if (await w.asked()) await w.give(conns(['gmail']));
    await w.page.waitForTimeout(2500); // Balu drawn
    await w.page.screenshot({ path: path.join(process.env.BALU_SHOTS, `${process.env.BALU_SHOT ?? 'b14-depois'}-${lang}${size[0] === 960 ? '-960' : ''}.png`) });
    await w.page.close();
  }
  await browser.close();
  assert.deepEqual(wrong, []);
}

// The sidecar: Connect clicked while a refresh is still going opens its sign-in page when that one ends; a second
// refresh meanwhile is the same one; a second Connect still opens only one page.
{
  const calls = [], opened = [], sent = [], answers = [];
  const mcp = {
    has: () => true, secret: async () => 'made-up-key', status: () => [{ name: COMPOSIO, state: 'on' }], remove: async () => {},
    tool: async (_, name) => { assert.equal(name, MANAGE); return { rawInputSchema: {}, execute: (args) => { calls.push(args); return new Promise((r) => { answers.push(r); }); } }; },
  };
  const c = createConnections({ mcp, config: () => ({}), save: async () => {}, emit: (m) => sent.push(m), openUrl: (u) => opened.push(u) });
  const until = async (f) => { for (let i = 0; !f(); i++) { assert.ok(i < 3000, `never: ${f}`); await new Promise((r) => setTimeout(r, 10)); } };
  const going = [c.handle({ type: 'connection_refresh' })];
  await until(() => answers.length === 1);
  going.push(c.handle({ type: 'connection_refresh' }), c.handle({ type: 'connection_connect', app: 'gmail' }), c.handle({ type: 'connection_connect', app: 'gmail' }));
  answers[0](JSON.stringify({ data: { results: { github: { status: 'ACTIVE' } } } }));
  await until(() => answers.length === 2);
  answers[1](JSON.stringify({ data: { results: { gmail: { status: 'INITIATED', redirect_url: 'https://connect.example.test/gmail' } } } }));
  await Promise.all(going);
  assert.equal(calls.length, 2, 'one refresh and one Connect');
  assert.deepEqual(opened, ['https://connect.example.test/gmail']);
  assert.equal(sent.at(-1).busy, undefined);
}
console.log('signin-refresh.test.mjs passed');
process.exit(0);
