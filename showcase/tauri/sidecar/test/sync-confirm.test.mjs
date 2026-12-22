// "Sync anyway" (the panel's General page, when memory sync paused because it would remove too much) removes nothing
// without a yes that saw how many. The real sidecar (sidekick.mjs) on a temp data folder and a temp sync folder: this
// computer's reminders and memories, and another computer's file that deleted some of them; every check reads memory.json
// and this computer's file in the sync folder. First over stdin, like the shell; then the real panel in a real Chrome
// (chromewindow.mjs says what's bridged), with the mouse and the keyboard.
// It waits for what it needs to see (LIMIT only ends a test that hangs), so a busy computer makes it slower, not red. The
// short pauses left come after a no, with its answer already here: they give a wrong removal the time to show.
// No Chrome: that part is skipped, or fails with BALU_REQUIRE_CHROME=1. BALU_SHOTS=folder keeps pictures of the question.
// No network. Run: npm test (or node test/sync-confirm.test.mjs)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { APP_FOLDER } from '../identity.mjs';
import { merge, prepareFolder, readRemotes, writeOwn } from '../sync.mjs';
import { createSecrets } from '../secrets.mjs';
import { chrome, panelWindow } from './chromewindow.mjs';
import { killAll, settle, sidecar } from './scriptedmodel.mjs';

const temps = [], temp = (name) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), name)); temps.push(d); return d; };
const LIMIT = 120000;
const until = async (f, what, ms = LIMIT) => {
  for (const end = Date.now() + ms; Date.now() < end; await settle(20)) if (await f()) return;
  assert.fail(`timed out: ${what}`);
};
const HERE = 'aaaaaaaaaaaa', OTHER = 'bbbbbbbbbbbb';
// The sync key goes where the app keeps it. Linux: a fake secret-tool on a file per data folder, never the real keyring.
const bin = temp('balu-bin-');
if (process.platform === 'linux') {
  fs.writeFileSync(path.join(bin, 'secret-tool'), `#!${process.execPath}
const fs = require('fs'); const f = process.env.JARVIS_DATA_DIR + '/keyring.json'; const a = process.argv.slice(2);
const all = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {}, id = a.slice(a.indexOf('service')).join(' ');
if (a[0] === 'lookup') { if (id in all) process.stdout.write(all[id]); else process.exit(1); }
else { if (a[0] === 'store') all[id] = fs.readFileSync(0, 'utf8'); else delete all[id]; fs.writeFileSync(f, JSON.stringify(all)); }
`, { mode: 0o755 });
}
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;
delete process.env.JARVIS_HANDS;

const at = Date.now() - 864e5;
const reminder = (i) => ({ id: `c${i}`, text: `Sample reminder ${i}`, due: null, createdAt: at, status: 'open', remindedAt: null, kind: 'commitment' });
const memory = (i) => ({ id: `f${i}`, text: `Sample memory ${i}`, createdAt: at });
const range = (n) => Array.from({ length: n }, (_, i) => i + 1);

/** Memory here with r reminders and m memories the other computer deleted, plus one of each it didn't: 90 (c90, f90), and
 *  the real sidecar on it. */
async function app({ r = 3, m = 2, settings = {} } = {}) {
  const dir = temp('balu-sync-'), folder = temp('balu-shared-'), data = path.join(dir, APP_FOLDER, 'Data');
  fs.mkdirSync(data, { recursive: true });
  const local = { commitments: [...range(r).map(reminder), reminder(90)], facts: [...range(m).map(memory), memory(90)] };
  const all = [...local.commitments, ...local.facts].map((x) => x.id).sort();
  const { key } = await prepareFolder(folder, 'a sample passphrase');
  const seen = merge({ local, device: HERE }); // the last pass, with everything there
  fs.writeFileSync(path.join(data, 'memory.json'), JSON.stringify({ version: 1, ...local }));
  fs.writeFileSync(path.join(data, 'sync-state.json'), JSON.stringify(seen.state));
  await writeOwn(folder, HERE, seen.out, key);
  /** The other computer deletes these too (or, with only, just these). */
  let dead = [...range(r).map((i) => `c${i}`), ...range(m).map((i) => `f${i}`)];
  const otherDeletes = async (ids, only = false) => {
    dead = only ? ids : [...dead, ...ids];
    const tombs = Object.fromEntries(dead.map((id) => [`${id[0]}:${id}`, Date.now()]));
    const items = Object.fromEntries(Object.entries(seen.out.items).filter(([k]) => !(k in tombs)));
    await writeOwn(folder, OTHER, { version: 1, device: OTHER, name: 'Sample', at: Date.now(), items, tombs }, key);
  };
  await otherDeletes([]);
  process.env.JARVIS_DATA_DIR = dir;
  await createSecrets({ dataDir: data }).set('sync-key', key.toString('base64'));
  const s = await sidecar({ settings: { syncDir: folder, syncDevice: HERE, syncKeySaved: true, ...settings }, prefix: 'balu-sync-home-', env: { JARVIS_DATA_DIR: dir } });
  temps.push(s.home);
  const state = () => s.out.findLast((x) => x.type === 'panel' && x.msg?.kind === 'state')?.msg.state.sync;
  const a = {
    s, folder, all, state, otherDeletes,
    here: () => { const x = JSON.parse(fs.readFileSync(path.join(data, 'memory.json'), 'utf8')); return [...x.commitments, ...x.facts].map((v) => v.id).sort(); },
    /** What this computer gives the others: what it still has, and what it says is deleted. */
    given: async () => { const f = (await readRemotes(folder, OTHER, key)).find((x) => x.device === HERE); return { has: Object.keys(f.items).map((k) => k.slice(2)).sort(), deleted: Object.keys(f.tombs).map((k) => k.slice(2)).sort() }; },
    /** Sends one of the menu's actions; the panel's next state that is as wanted (a pass of its own may send one just
     *  before the answer), which is the last one too. */
    act: async (id, want = () => true) => { const from = s.out.length; s.send({ type: 'menu', id, from: 'panel' }); await s.next((x) => x.type === 'panel' && x.msg?.kind === 'state' && want(x.msg.state.sync), `the answer to ${id}`, from, LIMIT); return state(); },
    /** "Sync anyway": the question it asks. */
    ask: async () => { const had = state()?.ask?.key; s.send({ type: 'menu', id: 'syncallow', from: 'panel' }); await until(() => state()?.ask && state().ask.key !== had, 'a question'); return state().ask; },
    /** The question on is dropped, by its key. */
    drop: async (key) => { const st = await a.act(`syncdrop:${key}`, (x) => x.ask === null); assert.equal(st.ask, null); },
    untouched: async (what) => { assert.deepEqual(a.here(), all, `${what}: nothing removed here`); assert.deepEqual(await a.given(), { has: all, deleted: [] }, `${what}: nothing removed for the others`); },
    stop: () => new Promise((done) => { s.child.once('exit', done); s.child.kill(); }),
  };
  s.send({ type: 'ui_ready' });
  s.send({ type: 'panel_open' });
  await until(() => state(), 'the sidecar up');
  return a;
}
const counts = (q) => [q.reminders, q.memories];

const failed = [];
async function scenario(name, f) {
  try { await f(); console.log(`ok   ${name}`); } catch (e) { failed.push(name); console.error(`FAIL ${name}\n     ${String(e.message).split('\n').slice(0, 6).join('\n     ')}`); }
}

// ---------- the sidecar ----------
await scenario('sidecar: Sync anyway asks with the counts, and only a yes to that question removes', async () => {
  const a = await app();
  a.s.send({ type: 'menu', id: 'syncallow', from: 'panel' });
  await until(() => a.state().ask, 'a question'); // it comes at the end of the pass: whatever that removed is gone by now
  await a.untouched('Sync anyway');
  const q = a.state().ask;
  assert.deepEqual(counts(q), [3, 2]); assert.equal(a.state().paused, true);
  assert.ok(typeof q.key === 'string' && q.key.length >= 16);
  for (const id of ['syncallow:', 'syncallow:true', 'syncallow:made up', `syncallow:${q.key}0`, 'syncallow:undefined']) {
    const st = await a.act(id);
    await settle(200); await a.untouched(id);
    assert.equal(st.ask?.key, q.key, 'the question is still the same one');
  }
  a.s.send({ type: 'menu', id: `syncallow:${q.key}` });
  await until(() => a.here().join() === 'c90,f90', 'the yes: the 5 are gone');
  await until(async () => (await a.given()).deleted.length === 5, 'and the others are told');
  assert.deepEqual(await a.given(), { has: ['c90', 'f90'], deleted: ['c1', 'c2', 'c3', 'f1', 'f2'] });
  await until(() => a.state().ask === null && !a.state().paused && !a.state().error, 'syncing again');
  await a.stop();
});
await scenario('sidecar: a stale yes (cancelled, asked again, the window closed) removes nothing', async () => {
  const a = await app();
  let q = await a.ask();
  assert.equal((await a.act('syncdrop:another')).ask?.key, q.key, "another question's Cancel leaves this one");
  await a.drop(q.key);
  await a.act(`syncallow:${q.key}`); await settle(300); await a.untouched('after Cancel');
  q = await a.ask();
  const q2 = await a.ask();
  assert.notEqual(q2.key, q.key);
  assert.equal((await a.act(`syncallow:${q.key}`)).ask?.key, q2.key); await settle(300); await a.untouched('an older question');
  a.s.send({ type: 'panel_closed', why: 'esc' }); a.s.send({ type: 'panel_open' });
  await a.act(`syncallow:${q2.key}`, (x) => x.ask === null); await settle(300); await a.untouched('after the window closed');
  assert.equal(a.state().ask, null);
  await a.stop();
});
await scenario('sidecar: what would go changes after the question: nothing removed, asked again', async () => {
  const a = await app();
  const q = await a.ask();
  await a.otherDeletes(['f90']);
  a.s.send({ type: 'menu', id: `syncallow:${q.key}` });
  await until(() => a.state().ask && a.state().ask.key !== q.key, 'a new question');
  await a.untouched('the yes to the first counts');
  const q2 = a.state().ask;
  assert.deepEqual(counts(q2), [3, 3]);
  await a.act(`syncallow:${q.key}`); await settle(300); await a.untouched('the first yes again');
  // The same counts, other items: also another question.
  await a.otherDeletes(['c1', 'c2', 'c90', 'f1', 'f2', 'f90'], true);
  a.s.send({ type: 'menu', id: `syncallow:${q2.key}` });
  await until(() => a.state().ask && a.state().ask.key !== q2.key, 'a third question');
  await a.untouched('the yes to other items');
  assert.deepEqual(counts(a.state().ask), [3, 3]);
  a.s.send({ type: 'menu', id: `syncallow:${a.state().ask.key}` });
  await until(() => a.here().join() === 'c3', 'the yes to what was shown');
  await a.stop();
});
await scenario('sidecar: the folder away as they say yes: that yes is spent, not kept for later', async () => {
  const a = await app(), q = await a.ask(), away = `${a.folder}-away`;
  fs.renameSync(a.folder, away); temps.push(away);
  a.s.send({ type: 'menu', id: `syncallow:${q.key}` });
  await until(() => a.state().error && !a.state().paused, 'the folder missing');
  fs.renameSync(away, a.folder);
  const q2 = await a.ask(); // a new pass, with the folder back
  await a.untouched('the folder back'); assert.deepEqual(counts(q2), [3, 2]);
  await a.stop();
});

// ---------- the panel, in a real Chrome ----------
const browser = await chrome();
if (browser) {
  const k = (id) => `#pane-general [data-k="${id}"]`;
  const focus = (w) => w.page.evaluate(() => document.activeElement?.dataset?.k ?? document.activeElement?.id);
  const focused = (w, id, what) => until(async () => await focus(w) === id, `${what} (the focus is on ${id})`);
  // Measured in one go: a new state may draw the page again at any time.
  const box = (w, q) => w.page.evaluate((x) => { const n = document.querySelector(x); n.scrollIntoView({ block: 'nearest' }); const b = n.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }, q);
  const click = (w, q) => w.page.locator(q).click(); // the mouse, once the place is there and still
  const words = (w) => w.page.locator('#sync-ask').innerText();
  const question = (w) => w.page.waitForSelector('#sync-ask');
  const noQuestion = async (w) => { await w.page.waitForSelector('#sync-ask', { state: 'detached' }); await settle(150); assert.equal(await w.page.locator('#sync-ask').count(), 0); };
  const general = async (w, a) => {
    await until(() => a.state().paused, 'paused by the pass at launch');
    await click(w, '#nav-general'); await w.page.waitForSelector(k('syncallow'));
  };
  const lastKey = (a) => a.s.out.findLast((x) => x.type === 'panel' && x.msg?.state?.sync?.ask)?.msg.state.sync.ask.key;
  /** The question is gone on both sides (the page's no may still be on its way): a yes with its key does nothing. */
  const dropped = async (a, what) => { const key = lastKey(a); assert.ok(key); await until(() => !a.state().ask, `${what}: the sidecar drops it`); const st = await a.act(`syncallow:${key}`); await settle(200); await a.untouched(what); assert.equal(st.ask, null, `${what}: the sidecar dropped it`); };
  /** The yes to a question that the page sent. */
  const yeses = (w) => w.sent.filter((m) => m.type === 'menu' && m.id?.startsWith('syncallow:')).length;
  const inChrome = (name, f, o = {}) => scenario(`Chrome: ${name}`, async () => {
    const a = await app({ ...o, settings: { appLang: o.lang ?? 'en' } });
    // Paused already, by a question asked and dropped: the pass at launch comes five seconds after it (the first one waits for that).
    if (!o.launch) await a.drop((await a.ask()).key);
    const w = await panelWindow(browser, a.s, o);
    try { await general(w, a); await f(a, w); assert.deepEqual(w.errors, [], 'no error on the page'); } finally { await w.close(); await a.stop(); }
  });

  await inChrome('one click, or a double one, only asks; Cancel and Esc change nothing', async (a, w) => {
    await w.page.mouse.dblclick(...await box(w, k('syncallow')), { delay: 30 });
    await question(w); await a.untouched('Sync anyway'); assert.equal(yeses(w), 0, 'the second click said no yes');
    await click(w, k('syncno')); await noQuestion(w);
    await click(w, k('syncallow')); await question(w);
    assert.equal(await words(w), '3 reminders and 2 memories will be removed from all your synced computers. This cannot be undone.');
    assert.deepEqual(await w.page.locator('.askbox button').allTextContents(), ['Cancel', 'Remove and sync']);
    await focused(w, 'syncno', 'the focus starts on Cancel');
    assert.equal(await w.page.getByRole('group', { name: /^3 reminders and 2 memories/ }).count(), 1, 'a group named by the question');
    await click(w, k('syncno')); await noQuestion(w);
    await focused(w, 'syncallow', 'the focus goes back'); await dropped(a, 'Cancel');
    // The keyboard: Enter asks, Enter again is Cancel; then Esc, which leaves the panel open.
    const enter = async () => { await focused(w, 'syncallow', 'on Sync anyway'); await w.page.keyboard.press('Enter'); await question(w); await focused(w, 'syncno', 'on Cancel'); };
    await enter(); await w.page.keyboard.press('Enter'); await noQuestion(w); await dropped(a, 'Enter twice');
    await enter(); await w.page.keyboard.press('Escape'); await noQuestion(w);
    assert.equal(w.hidden, false, 'Esc closes the question, not the panel'); await focused(w, 'syncallow', 'Esc'); await dropped(a, 'Esc');
    // Esc with the focus elsewhere on the page.
    await enter(); await w.page.evaluate(() => document.activeElement.blur());
    await w.page.keyboard.press('Escape'); await noQuestion(w); assert.equal(w.hidden, false); await dropped(a, 'Esc from the page');
  }, { launch: true });
  await inChrome('leaving the page or closing the panel is a no, also when the question comes late', async (a, w) => {
    await click(w, k('syncallow')); await question(w);
    await click(w, '#nav-home'); await dropped(a, 'another page');
    await general(w, a); await noQuestion(w);
    w.hold(); await click(w, k('syncallow')); await until(() => a.state().ask, 'asked'); await click(w, '#nav-home'); w.release();
    await settle(400); assert.equal(await w.page.locator('#sync-ask').count(), 0); await dropped(a, 'left before the question');
    await general(w, a); await noQuestion(w);
    w.hold(); await click(w, k('syncallow')); await until(() => a.state().ask, 'asked'); await click(w, '#nav-home'); await click(w, '#nav-general'); w.release();
    await noQuestion(w); await dropped(a, 'left and back');
    // The panel closed (a click outside, the icon, or Esc with nothing open).
    await click(w, k('syncallow')); await question(w);
    await w.page.evaluate(() => window.__TAURI__.core.invoke('panel_hide')); await until(() => w.hidden, 'hidden'); await settle(200);
    await a.untouched('closed'); const key = lastKey(a);
    await w.show(); await noQuestion(w); await a.act(`syncallow:${key}`); await settle(200); await a.untouched('closed, and the old yes');
    // The app itself gone with the question open.
    await click(w, k('syncallow')); await question(w); await a.stop(); await a.untouched('the app stopped');
    a.stop = async () => {};
  });
  await inChrome('updates keep the question and the focus; the counts change: asked again; then the yes', async (a, w) => {
    await click(w, k('syncallow')); await question(w); await focused(w, 'syncno', 'on Cancel');
    await w.page.keyboard.press('Tab'); assert.equal(await focus(w), 'syncyes');
    for (let i = 0; i < 3; i++) await a.act('syncdrop:none');
    await settle(150); assert.equal(await focus(w), 'syncyes'); assert.equal(await w.page.locator('#sync-ask').count(), 1);
    await a.otherDeletes(['f90']);
    // A double click: its second click must not say yes to the new question under it.
    await w.page.mouse.dblclick(...await box(w, k('syncyes')), { delay: 60 });
    await until(() => words(w).then((t) => t.startsWith('3 reminders and 3 memories'), () => false), 'asked again, with the new counts');
    await a.untouched('the yes to the first counts'); assert.equal(yeses(w), 1, 'one yes, the one to the first counts');
    await focused(w, 'syncno', 'Cancel focused again');
    await settle(150); await a.untouched('nothing more after it');
    await click(w, k('syncyes')); await noQuestion(w);
    await until(() => a.here().join() === 'c90', 'removed');
    await until(() => w.page.locator(k('syncallow')).count().then((n) => n === 0), 'syncing again');
    await focused(w, 'syncrow', 'the focus on its row');
    assert.match(await w.page.locator(k('syncrow')).innerText(), /Via /);
  });
  // The words for each count, in one app per language: what the other computer deleted changes, and it's asked again. A
  // pass waits only when over half would go, so the memories alone need an app with fewer reminders.
  const END = { 'pt-BR': 'Não dá para desfazer.|Cancelar|Remover e sincronizar', en: 'This cannot be undone.|Cancel|Remove and sync' };
  for (const [lang, o, cases] of [
    ['pt-BR', { r: 3, m: 2 }, [
      [['c1', 'c2', 'c3', 'f1', 'f2'], '3 lembretes e 2 memórias serão removidos de todos os seus computadores sincronizados.', 'sync-confirmar-pt.png'],
      [['c1', 'f1', 'f2', 'f90'], '1 lembrete e 3 memórias serão removidos de todos os seus computadores sincronizados.'],
      [['c1', 'c2', 'c3', 'f1'], '3 lembretes e 1 memória serão removidos de todos os seus computadores sincronizados.'],
      [['c1', 'c2', 'c3', 'c90'], '4 lembretes serão removidos de todos os seus computadores sincronizados.']]],
    ['pt-BR', { r: 0, m: 4 }, [[['f1', 'f2', 'f3', 'f4'], '4 memórias serão removidas de todos os seus computadores sincronizados.']]],
    ['en', { r: 3, m: 2 }, [
      [['c1', 'c2', 'c3', 'f1', 'f2'], '3 reminders and 2 memories will be removed from all your synced computers.', 'sync-confirmar-en.png'],
      [['c1', 'f1', 'f2', 'f90'], '1 reminder and 3 memories will be removed from all your synced computers.'],
      [['c1', 'c2', 'c3', 'c90'], '4 reminders will be removed from all your synced computers.']]],
    ['en', { r: 0, m: 4 }, [[['f1', 'f2', 'f3', 'f4'], '4 memories will be removed from all your synced computers.']]],
  ]) await inChrome(`the words, ${lang}, ${cases.length > 1 ? 'reminders and memories' : 'memories alone'}`, async (a, w) => {
    for (const [ids, want, shot] of cases) {
      await a.otherDeletes(ids, true);
      await click(w, k('syncallow')); await question(w);
      assert.equal([await words(w), ...await w.page.locator('.askbox button').allTextContents()].join('|'), `${want} ${END[lang]}`);
      const at = await w.page.evaluate(() => { const [b, p] = ['.askbox', '#pane-general'].map((q) => document.querySelector(q).getBoundingClientRect()); return { top: b.top - p.top, under: p.bottom - b.bottom, wide: document.documentElement.scrollWidth - innerWidth }; });
      assert.ok(at.top >= 0 && at.under >= -1 && at.wide <= 0, `in view, and it fits: ${JSON.stringify(at)}`);
      if (process.env.BALU_SHOTS && shot) { await settle(1200); await w.page.screenshot({ path: path.join(process.env.BALU_SHOTS, shot) }); }
      await click(w, k('syncno')); await noQuestion(w); await a.untouched('Cancel');
    }
  }, { lang, ...o });
  await browser.close();
}

killAll();
await settle(200);
for (const d of temps) fs.rmSync(d, { recursive: true, force: true });
if (failed.length) { console.error(`\n${failed.length} failed:\n${failed.map((f) => `  ${f}`).join('\n')}`); process.exit(1); }
console.log(`sync-confirm: all passed${browser ? '' : ' (SKIP: the real Chrome part did not run)'}`);
process.exit(0);
