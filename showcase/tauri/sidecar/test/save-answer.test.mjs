// Turning a flow on, pausing, resuming, saving and deleting it, and saving or removing the Composio key, only say it's done
// after the sidecar's answer: "Saving…" before, the error if it failed, and an answer that never comes ends in an error too.
// The real page in a real Chrome with made-up messages and its own clock (no waiting, whatever the machine's speed); then
// flows.mjs and composio.mjs: a change that didn't reach the disk or the keyring is taken back and said. Pictures: BALU_SHOTS=<folder>.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chrome } from './chromewindow.mjs';
import { COMPOSIO, KEY_HEADER, createConnections } from '../composio.mjs';
import { createFlows } from '../flows.mjs';
import { SECRET_MARK, createMcp } from '../mcp.mjs';

const wrong = [], note = (name, e) => wrong.push(`${name}: ${e.message.split('\n').slice(0, 6).join(' ')}`);
const DRAFT = { state: 'draft', approvedAt: null };
const flow = (i, o = {}) => ({ id: `f${i}`, title: `Flow ${i}`, state: 'active', schedule: { label: 'Mon 8:00' }, approvedAt: 1, steps: [{ id: 's1', text: 'Read my notes', change: false }, { id: 's2', text: 'Send me a summary', change: true }], ...o });
const flows = (first, o = {}) => ({ type: 'flows', max: 20, flows: [...(first ? [flow(1, first)] : []), flow(2)], busy: null, error: null, ...o });
const conns = (set, o = {}) => ({ type: 'connections', key: { set, masked: set ? '••••wxyz' : null }, askBeforeChange: true, apps: [], error: null, ...o });

// Each click: where it starts, what's clicked, the answer when it went well, and what's said then.
const KEY = { page: 'connections', card: '#conn-key', any: conns };
const FLOW = { page: 'flows', card: '[data-id="f1"]', any: flows };
const edit = (value, id = '#fe-title') => async (w) => { await w.click('[data-id="f1"] .flow-edit'); await w.page.fill(id, value); await w.click('#fe-save'); };
const CLICKS = {
  'turn on': { ...FLOW, type: 'flow_approve', was: DRAFT, now: {}, said: 'Flow on. It runs on its schedule.', go: (w) => w.click('.flow-approve') },
  pause: { ...FLOW, type: 'flow_pause', was: {}, now: { state: 'paused' }, said: 'Flow paused. It runs again only after you resume it.', go: (w) => w.click('[data-id="f1"] .flow-pause'), focus: 'fb-run-f1' },
  resume: { ...FLOW, type: 'flow_resume', was: { state: 'paused' }, now: {}, said: 'Flow resumed.', go: (w) => w.click('.flow-resume') },
  save: { ...FLOW, type: 'flow_edit', was: {}, now: { ...DRAFT, title: 'Another' }, said: 'Changes saved. The flow is a draft again: approve it with a click.', go: edit('Another'), form: true, focus: 'fb-edit-f1' },
  'save a draft': { ...FLOW, type: 'flow_edit', was: DRAFT, now: { ...DRAFT, title: 'Another' }, said: 'Changes saved.', go: edit('Another'), form: true, focus: 'fb-edit-f1' },
  'save with no time': { ...FLOW, type: 'flow_edit', was: DRAFT, now: { ...DRAFT, schedule: null }, said: 'Changes saved.', go: edit('', '#fe-when'), form: true, focus: 'fb-edit-f1' },
  delete: { ...FLOW, type: 'flow_delete', was: {}, now: null, said: 'Flow deleted.', go: async (w) => { await w.click('[data-id="f1"] .flow-del'); await w.click('.flow-del-yes'); }, focus: 'fb-run-f2' },
  'remove the key': { ...KEY, type: 'composio_key_remove', was: true, now: false, said: 'Key removed.', go: async (w) => { await w.click('#key-remove'); await w.click('#key-del-yes'); }, focus: 'key-input' },
  'save the key': { ...KEY, type: 'composio_key_set', was: false, now: true, said: 'Key saved.', go: async (w) => { await w.page.fill('#key-input', 'made-up-key'); await w.click('#key-save'); } },
};

const browser = await chrome();
if (browser) {
  const open = async (c, lang = 'en', [width, height] = [1200, 760]) => {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' }), errors = [];
    page.setDefaultTimeout(30000);
    page.on('pageerror', (e) => errors.push(e.message));
    await page.clock.install();
    await page.addInitScript(() => { window.__sent = []; window.__TAURI__ = { core: { invoke: async (_, a) => { window.__sent.push(a?.msg ?? a); } } }; });
    await page.goto(`${new URL('../../../dashboard/index.html', import.meta.url).href}?lang=${lang}&page=${c.page}&reviews=0`);
    await page.waitForFunction(() => window.__dashboard);
    const w = {
      page, errors,
      give: (m) => page.evaluate((x) => window.__dashboard(x), m),
      click: async (sel) => { await page.clock.runFor(1000); await page.locator(sel).click(); await page.clock.runFor(1); }, // the guard after a card shows; then the button let go, which the connections' news waits for
      sent: () => page.evaluate((t) => window.__sent.filter((m) => m.type === t).length, c.type),
      says: () => page.evaluate(() => [...document.querySelectorAll('#conn-note, #conn-error, #flow-note, #flow-error')].map((n) => `${n.id.split('-')[1]}: ${n.textContent}`).join(' | ')),
      saving: () => page.evaluate((card) => (document.querySelector(card)?.textContent ?? '').includes('Saving…'), c.card),
      focus: () => page.evaluate(() => document.activeElement?.id),
    };
    await w.give(c.any(c.was));
    return w;
  };
  const NEVER = "error: Balu didn't answer, so this may not have been saved. Try again.";
  for (const [name, c] of Object.entries(CLICKS)) {
    const scenario = async (what, run) => { const w = await open(c); try { await c.go(w); assert.equal(await w.sent(), 1); await run(w); assert.deepEqual(w.errors, []); } catch (e) { note(`${name}, ${what}`, e); } finally { await w.page.close(); } };
    const waits = async (w, why) => { assert.equal(await w.saving(), true, `${why}: "Saving…"`); assert.doesNotMatch(await w.says(), /error|on\.|saved|removed|deleted|paused|resumed/i, why); };
    const over = async (w) => { assert.equal(await w.says(), `note: ${c.said}`); assert.equal(await w.saving(), false); if (c.focus) assert.equal(await w.focus(), c.focus, 'the focus'); };
    await scenario('it went well', async (w) => {
      await waits(w, 'before the answer');
      assert.equal(await w.page.locator(c.card).count(), 1, 'its card stays meanwhile');
      await w.give(c.any(c.was)); // something else, sent before the sidecar got to it
      if (c.page === 'connections') await w.give(c.any(c.was, { busy: true }));
      await waits(w, 'news that say nothing of it');
      if (c.form) { await w.page.keyboard.press('Enter'); assert.equal(await w.sent(), 1, 'Enter again sends nothing'); await w.page.locator('#flow-edit').waitFor(); }
      await w.give(c.any(c.now));
      await over(w);
      assert.equal(await w.page.locator('#flow-edit').count(), 0);
      await w.page.clock.runFor(300e3);
      assert.equal(await w.says(), `note: ${c.said}`, 'and nothing more later');
    });
    await scenario('it failed', async (w) => {
      await w.give(c.any(c.was, { error: 'It broke.' }));
      assert.equal(await w.says(), 'error: It broke.'); assert.equal(await w.saving(), false);
      if (c.form) assert.equal(await w.page.locator('#flow-edit').count(), 1, 'what was written stays');
      await w.page.clock.runFor(300e3); await w.give(c.any(c.was, { error: 'It broke.' }));
      assert.equal(await w.says(), 'error: It broke.');
    });
    await scenario('no answer', async (w) => {
      await w.page.clock.runFor(100e3);
      assert.equal(await w.says(), NEVER); assert.equal(await w.saving(), false);
      await w.give(c.any(c.was)); assert.equal(await w.says(), NEVER, 'news that say nothing of it');
      await w.give(c.any(c.now)); assert.equal(await w.says(), `note: ${c.said}`, 'a late answer counts');
    });
  }
  // A new time is read by Claude first: that takes longer, and comes back in Claude's words.
  {
    const c = { ...FLOW, type: 'flow_edit', was: DRAFT }, w = await open(c);
    try {
      await edit('every monday, 9 am', '#fe-when')(w);
      await w.give(flows(DRAFT)); assert.equal(await w.saving(), true, 'the old time: not yet');
      await w.give(flows(DRAFT, { busy: 'plan' })); await w.page.clock.runFor(100e3); assert.equal(await w.saving(), true, 'Claude is on it');
      await w.give(flows({ ...DRAFT, schedule: { label: 'Mon 9:00' } })); assert.equal(await w.says(), 'note: Changes saved.');
    } catch (e) { note('a new time', e); } finally { await w.page.close(); }
  }
  if (process.env.BALU_SHOTS) for (const lang of ['pt', 'en']) for (const size of [[1200, 760], [960, 620]]) for (const [shot, c, last] of [
    ['', CLICKS['turn on']], ['-sem-resposta', CLICKS['turn on'], (w) => w.page.clock.runFor(100e3)], ['-chave', CLICKS['remove the key']],
    ['-chave-erro', CLICKS['remove the key'], (w) => w.give(conns(true, { error: lang === 'pt' ? 'Não consegui remover a chave. Tente de novo daqui a pouco.' : "I couldn't remove the key. Try again in a moment." }))],
  ]) {
    const w = await open(c, lang, size);
    await w.give({ kind: 'state', state: { version: '2.0.0', name: 'Balu', look: 'jarvis', appLang: lang, status: { state: 'listening' }, voice: { on: true, paused: false } } });
    await c.go(w); await last?.(w);
    await w.page.waitForTimeout(2500); // Balu drawn
    await w.page.screenshot({ path: path.join(process.env.BALU_SHOTS, `${process.env.BALU_SHOT ?? 'b15-depois'}${shot}-${lang}${size[0] === 960 ? '-960' : ''}.png`) });
    await w.page.close();
  }
  await browser.close();
}

// The sidecar: a folder that can't be written (a file is in its place) fails every save; the flow stays as it was, on disk
// and in memory, and the page is told (main.rs writes `from`). With the folder back, the same click works.
{
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-save-')), dir = path.join(home, 'data'), file = path.join(dir, 'flows.json');
  fs.mkdirSync(dir);
  const step = { id: 's1', text: 'Read my notes', change: false, app: null }, saved = (id, state) => ({ id, title: `Flow ${id}`, text: 'x', steps: [step], schedule: null, state, approvedAt: null, estimate: { steps: 1, apps: [], changes: 0 }, lastRun: null, runs: [], createdAt: 1 });
  fs.writeFileSync(file, JSON.stringify({ version: 1, flows: [saved('fa', 'draft'), saved('fb', 'active'), saved('fc', 'paused')] }));
  const sent = [], f = createFlows({ file, emit: (m) => sent.push(m), setTimer: () => null, clearTimer: () => {} });
  const state = () => JSON.stringify(sent.at(-1).flows.map((x) => [x.id, x.title, x.state]));
  await f.handle({ type: 'flows_get' });
  const first = state(), log = console.error;
  for (const m of [{ type: 'flow_approve', id: 'fa', via: 'click' }, { type: 'flow_pause', id: 'fb' }, { type: 'flow_resume', id: 'fc', via: 'click' }, { type: 'flow_edit', id: 'fb', title: 'New' }, { type: 'flow_delete', id: 'fa' }]) try {
    fs.renameSync(dir, `${dir}-away`); fs.writeFileSync(dir, ''); console.error = () => {};
    try { await f.handle({ ...m, from: 'dashboard' }); } finally { console.error = log; fs.rmSync(dir); fs.renameSync(`${dir}-away`, dir); }
    assert.equal(sent.at(-1).error, "I couldn't save the change. Try again in a moment.");
    assert.equal(state(), first, 'as it was');
  } catch (e) { note(`disk, ${m.type}`, e); }
  try {
    await f.handle({ type: 'flow_delete', id: 'fa' });
    assert.equal(sent.at(-1).error ?? null, null); assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).flows.length, 2);
  } catch (e) { note('disk back', e); }

  // The key: a keyring that won't delete it keeps it, and says so; then it works.
  const ring = new Map(); let locked = true;
  const secrets = { get: async (n) => ring.get(n) ?? null, set: async (n, v) => { ring.set(n, v); }, delete: async (n) => { if (locked) throw new Error('locked'); ring.delete(n); } };
  fs.writeFileSync(path.join(dir, 'mcp.json'), JSON.stringify({ mcpServers: { [COMPOSIO]: { url: 'http://127.0.0.1:9/mcp', type: 'http', enabled: false, headers: { [KEY_HEADER]: SECRET_MARK } } } }));
  const mcp = createMcp({ file: path.join(dir, 'mcp.json'), secrets, manager: null }), out = [];
  const c = createConnections({ mcp, config: () => ({}), save: async () => {}, emit: (m) => out.push(m), openUrl: () => {} });
  try {
    await c.handle({ type: 'composio_key_remove' });
    assert.equal(out.at(-1).error, "I couldn't remove the key. Try again in a moment."); assert.equal(out.at(-1).key.set, true);
    locked = false; await c.handle({ type: 'composio_key_remove' });
    assert.equal(out.at(-1).error ?? null, null); assert.equal(out.at(-1).key.set, false);
  } catch (e) { note('keyring', e); }
  fs.rmSync(home, { recursive: true, force: true });
}
assert.deepEqual(wrong, []);
console.log('save-answer.test.mjs passed');
process.exit(0);
