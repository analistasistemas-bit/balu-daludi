// "Keep conversations for" (the big window's History) never deletes a conversation without a yes. The real sidecar
// (sidekick.mjs) on a temp data folder with conversations of 60, 45 and 10 days; every check looks at the files on disk.
// First over stdin, like the shell: a period that would delete some changes nothing and asks; only that question's key,
// with the same period, once and for the same conversations, deletes. Then the real page in a real Chrome, tied to the
// real sidecar (chromewindow.mjs says what's bridged), with the mouse and the keyboard: Cancel, Esc, leaving, Delete.
// It waits for what it needs to see (LIMIT only ends a test that hangs), so a busy computer makes it slower, not red. The
// short pauses left come after an answer: they give a wrong deletion the time to show.
// No Chrome: that part is skipped, or fails with BALU_REQUIRE_CHROME=1. BALU_SHOTS=folder keeps pictures of the question.
// No network. Run: npm test (or node test/history-retention.test.mjs)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { APP_FOLDER } from '../identity.mjs';
import { bigWindow, chrome } from './chromewindow.mjs';
import { killAll, settle, sidecar } from './scriptedmodel.mjs';

const DAY = 864e5, temps = [];
const temp = (name) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), name)); temps.push(d); return d; };
const pad = (n) => String(n).padStart(2, '0');
const isHistory = (m) => m.type === 'panel' && m.msg?.kind === 'history';
const LIMIT = 120000;
const until = async (f, what, ms = LIMIT) => {
  for (const end = Date.now() + ms; Date.now() < end; await settle(20)) if (await f()) return;
  assert.fail(`timed out: ${what}`);
};
// The sidecar's clock can be moved on (days, from a file), so a conversation can pass the period during a test.
const CLOCK = path.join(temp('balu-clock-'), 'clock.mjs');
fs.writeFileSync(CLOCK, `import fs from 'node:fs'; const real = Date.now; const f = process.env.TEST_CLOCK;
Date.now = () => { let d = 0; try { d = Number(fs.readFileSync(f, 'utf8')) || 0; } catch {} return real() + d * ${DAY}; };`);

/** A data folder with one conversation per age (days), and the real sidecar on it. again(): stopped and started again. */
async function app({ ages = [60, 45, 10], settings = {}, index, dir = temp('balu-ret-') } = {}) {
  const data = path.join(dir, APP_FOLDER, 'Data'), hist = path.join(data, 'history'), clock = path.join(dir, 'clock');
  fs.mkdirSync(hist, { recursive: true });
  for (const [i, age] of ages.entries()) {
    const t = Date.now() - age * DAY, d = new Date(t);
    const id = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-age${String(i).padStart(3, '0')}`;
    fs.writeFileSync(path.join(hist, `${id}.json`), JSON.stringify({ version: 1, id, title: `Sample ${age}`, startedAt: t, updatedAt: t, meta: {}, messages: [{ role: 'user', via: 'text', text: `sample ${age} days`, at: t }] }));
  }
  if (index) fs.writeFileSync(path.join(hist, 'index.json'), JSON.stringify({ version: 1, items: [], ...index }));
  const s = await sidecar({ settings, prefix: 'balu-ret-home-', env: { JARVIS_DATA_DIR: dir, TEST_CLOCK: clock, NODE_OPTIONS: `--import ${pathToFileURL(CLOCK)}` } });
  temps.push(s.home);
  s.send({ type: 'ui_ready' });
  s.send({ type: 'history_list' });
  await s.next(isHistory, 'the sidecar up', 0, LIMIT);
  const json = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return {}; } };
  return {
    s, dir,
    /** The ages of the conversations on disk. */
    left: () => fs.readdirSync(hist).filter((n) => /^\d{8}-/.test(n) && n.endsWith('.json')).map((n) => Number(json(path.join(hist, n)).title.split(' ')[1])).sort((a, b) => b - a),
    /** The period in the settings (90 when they have none) and in the History's index. */
    saved: () => [json(path.join(data, 'settings.json')).historyDays ?? 90, json(path.join(hist, 'index.json')).retentionDays ?? 90],
    moveOn: (days) => fs.writeFileSync(clock, String(days)),
    /** Sends one message; the History that answers it. */
    ask: async (m) => { const from = s.out.length; s.send(m); return (await s.next(isHistory, `the answer to ${JSON.stringify(m)}`, from, LIMIT)).msg; },
    stop: () => new Promise((r) => { s.child.once('exit', r); s.child.kill(); }),
    settings: () => json(path.join(data, 'settings.json')),
  };
}
const keep = (days, more = {}) => ({ type: 'history_retention', days, from: 'dashboard', ...more });
const untouched = (a, what, ages = [60, 45, 10], days = 90) => { assert.deepEqual(a.left(), ages, `${what}: no file deleted`); assert.deepEqual(a.saved(), [days, days], `${what}: the period stays at ${days}`); };

// Each scenario on its own; all of them run, and the failing ones are listed at the end.
const failed = [];
async function scenario(name, f) {
  try { await f(); console.log(`ok   ${name}`); } catch (e) { failed.push(name); console.error(`FAIL ${name}\n     ${String(e.message).split('\n').slice(0, 6).join('\n     ')}`); }
}

// ---------- the sidecar ----------
await scenario('sidecar: a shorter period asks, and only a yes to that question deletes', async () => {
  const a = await app();
  let h = await a.ask(keep(30));
  await settle(300);
  untouched(a, 'asked for 30');
  assert.equal(h.retention, 90); assert.equal(h.items.length, 3);
  assert.equal(h.ask?.days, 30); assert.equal(h.ask.count, 2, 'counted by the sidecar');
  const key = h.ask.key;
  assert.ok(typeof key === 'string' && key.length >= 16);
  // Not a yes: no key, made up, not a text, the right key for another period, or for one that isn't a choice.
  for (const m of [keep(30, { confirm: true }), keep(30, { confirm: '' }), keep(30, { confirm: null }), keep(30, { confirm: 'made up' }), keep(0, { confirm: key }), keep(90, { confirm: key }), keep(7, { confirm: key }), keep('30', { confirm: key })]) {
    h = await a.ask(m);
    await settle(50);
    untouched(a, JSON.stringify(m));
    assert.equal(h.ask?.key, key, 'the question is still the same one');
  }
  assert.equal((await a.ask({ type: 'history_list' })).ask?.key, key, 'any History that comes has the question');
  h = await a.ask(keep(30, { confirm: key }));
  assert.deepEqual(a.left(), [10], 'the yes: the 2 counted are gone');
  await until(() => a.saved().join() === '30,30', '30 saved in the settings and the index');
  assert.equal(h.ask, null); assert.equal(h.retention, 30); assert.equal(h.items.length, 1);
  // Once: the same yes again, back at "always" with an old conversation there, does nothing.
  await a.ask(keep(0));
  a.moveOn(40);
  h = await a.ask(keep(30, { confirm: key }));
  await settle(200);
  untouched(a, 'the same yes twice', [10], 0);
  await a.stop();
});
await scenario('sidecar: nothing to delete switches directly', async () => {
  const a = await app({ ages: [20, 10] });
  for (const days of [30, 0, 90]) {
    const h = await a.ask(keep(days));
    assert.equal(h.retention, days); assert.equal(h.ask, null);
    await until(() => a.saved().join() === `${days},${days}`, `${days} saved`);
    assert.deepEqual(a.left(), [20, 10]);
  }
  await a.stop();
});
await scenario('sidecar: a stale yes (cancelled, another period picked, the window closed) deletes nothing', async () => {
  const a = await app();
  let { key } = (await a.ask(keep(30))).ask;
  assert.equal((await a.ask({ type: 'history_retention', cancel: 'another' })).ask?.key, key, "another question's cancel leaves this one");
  assert.equal((await a.ask({ type: 'history_retention', cancel: key })).ask, null);
  assert.equal((await a.ask(keep(30, { confirm: key }))).ask, null);
  await settle(200); untouched(a, 'after Cancel');
  ({ key } = (await a.ask(keep(30))).ask);
  const again = (await a.ask(keep(30))).ask.key;
  assert.notEqual(again, key, 'a new question, a new key');
  await a.ask(keep(30, { confirm: key }));
  await settle(200); untouched(a, 'an older question');
  await a.ask(keep(90)); // the one in use: the same as Cancel
  await a.ask(keep(30, { confirm: again }));
  await settle(200); untouched(a, 'after picking the one in use');
  ({ key } = (await a.ask(keep(30))).ask);
  a.s.send({ type: 'panel_closed', why: 'dashboard' });
  await a.ask(keep(30, { confirm: key }));
  await settle(200); untouched(a, 'after the window closed');
  // And after a relaunch.
  ({ key } = (await a.ask(keep(30))).ask);
  await a.stop();
  const b = await app({ ages: [], dir: a.dir, settings: a.settings() });
  const h = await b.ask(keep(30, { confirm: key }));
  await settle(200); untouched(b, 'after a relaunch');
  assert.equal(h.ask, null);
  await b.stop();
});
await scenario('sidecar: a conversation that passes the period meanwhile is not covered by the yes', async () => {
  const a = await app({ ages: [60, 45, 29.5, 10] });
  let { ask } = await a.ask(keep(30));
  assert.equal(ask.count, 2);
  a.moveOn(1);
  assert.equal((await a.ask({ type: 'history_list' })).ask.count, 2, 'the question on show stays as it was');
  const h = await a.ask(keep(30, { confirm: ask.key }));
  await settle(200); untouched(a, 'the yes to 2', [60, 45, 29.5, 10]);
  assert.equal(h.ask.count, 3, 'asked again, with the new count'); assert.notEqual(h.ask.key, ask.key);
  await a.ask(keep(30, { confirm: ask.key }));
  await settle(200); untouched(a, 'the first yes again', [60, 45, 29.5, 10]);
  // One of them deleted by hand: the count follows, and the yes still holds.
  const gone = h.items.find((c) => c.title === 'Sample 45').id;
  ({ ask } = await a.ask({ type: 'history_remove', id: gone }));
  assert.equal(ask.count, 2);
  await a.ask(keep(30, { confirm: ask.key }));
  assert.deepEqual(a.left(), [10]);
  await a.stop();
});
await scenario('sidecar: the cleaning at launch goes by the period already picked, and by no other', async () => {
  let a = await app({ settings: { historyDays: 30 } });
  assert.equal((await a.ask({ type: 'history_list' })).retention, 30);
  assert.deepEqual(a.left(), [10], '30 days picked: the older ones go');
  await a.stop();
  a = await app({ ages: [120, 60, 10] });
  await a.ask({ type: 'history_list' });
  assert.deepEqual(a.left(), [60, 10], '90 unless another is picked');
  // A question left open isn't a period picked.
  assert.equal((await a.ask(keep(30))).ask.count, 1);
  await a.stop();
  const b = await app({ ages: [], dir: a.dir, settings: a.settings() });
  assert.equal((await b.ask({ type: 'history_list' })).retention, 90);
  assert.deepEqual(b.left(), [60, 10]);
  await b.stop();
  // The settings lost, "always" picked before (the History's index has it): nothing goes.
  a = await app({ ages: [120, 60, 10], index: { retentionDays: 0 } });
  assert.equal((await a.ask({ type: 'history_list' })).retention, 0);
  assert.deepEqual(a.left(), [120, 60, 10]);
  await a.stop();
});

// ---------- the page, in a real Chrome ----------
const browser = await chrome();
if (browser) {
  const focus = (w) => w.page.evaluate(() => { const a = document.activeElement; return a?.id || (a?.name === 'keep' ? `keep ${a.value}` : a?.tagName); });
  const checked = (w) => w.page.evaluate(() => [...document.querySelectorAll('#hist-keep input:checked')].map((r) => r.value).join());
  const text = (w, q) => w.page.locator(q).innerText();
  const click = (w, q) => w.page.locator(q).click(); // the mouse, once the place is there and still
  const focused = (w, id, what = 'the focus') => until(async () => await focus(w) === id, `${what} on ${id}`);
  const nowChecked = (w, days) => until(async () => await checked(w) === days, `${days} checked`);
  const rows = (w, n, what = `${n} conversations listed`) => until(() => w.page.locator('.hist-row').count().then((x) => x === n), what);
  const pick = (w, days) => click(w, `.keep-opt:has(input[value="${days}"])`);
  const question = (w) => w.page.waitForSelector('#keep-confirm');
  const noQuestion = async (w) => { await w.page.waitForSelector('#keep-confirm', { state: 'detached' }); await settle(150); assert.equal(await w.page.locator('#keep-confirm').count(), 0); };
  const history = async (w, n) => { await click(w, '#nav-history'); await rows(w, n); };
  const keyOf = (a) => a.s.out.findLast((m) => isHistory(m) && m.msg.ask)?.msg.ask.key;
  /** The question is gone on both sides (the page's no may still be on its way): a yes with its key does nothing. */
  const dropped = async (a, what, ages) => { await until(() => a.s.out.findLast(isHistory).msg.ask === null, `${what}: the sidecar drops it`); const h = await a.ask(keep(30, { confirm: keyOf(a) })); await settle(150); untouched(a, what, ages); assert.equal(h.ask, null, `${what}: the sidecar dropped it`); };
  const inChrome = (name, f, opts = {}) => scenario(`Chrome: ${name}`, async () => {
    const a = await app({ settings: { appLang: opts.lang ?? 'en' }, ...opts }), w = await bigWindow(browser, a.s, opts);
    try { await history(w, (opts.ages ?? [60, 45, 10]).length); await f(a, w); assert.deepEqual(w.errors, [], 'no error on the page'); } finally { await w.close(); await a.stop(); }
  });
  const shot = async (w, name) => { if (process.env.BALU_SHOTS) await w.page.screenshot({ path: path.join(process.env.BALU_SHOTS, name) }); };

  await inChrome('a click on 30 days asks; Cancel changes nothing', async (a, w) => {
    await pick(w, 30);
    await question(w); await settle(150); untouched(a, 'a click on 30 days');
    await focused(w, 'keep-cancel', 'the focus starts');
    assert.equal(await checked(w), '90', 'the period in use stays checked');
    assert.equal(await text(w, '#keep-ask'), '2 conversations will be deleted. No messages in more than 30 days. This cannot be undone.');
    assert.equal(await w.page.getByRole('group', { name: /^2 conversations will be deleted\./ }).count(), 1, 'a group named by the question, read out as the focus comes in');
    assert.deepEqual(await w.page.locator('#keep-confirm button').allInnerTexts(), ['Cancel', 'Delete']);
    await click(w, '#keep-cancel');
    await noQuestion(w);
    await nowChecked(w, '90'); await focused(w, 'keep 90', 'the focus goes back');
    untouched(a, 'Cancel'); await dropped(a, 'Cancel');
  });
  await inChrome('the arrow keys ask too; more keys and Esc change nothing', async (a, w) => {
    await w.page.locator('#hist-keep input[value="90"]').focus();
    await w.page.keyboard.press('ArrowLeft');
    await question(w); await settle(150); untouched(a, 'the left arrow');
    await focused(w, 'keep-cancel'); assert.equal(await checked(w), '90');
    for (const k of ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'ArrowLeft']) await w.page.keyboard.press(k);
    await settle(200); untouched(a, 'more arrows');
    assert.equal(await w.page.locator('#keep-confirm').count(), 1);
    await w.page.keyboard.press('Escape');
    await noQuestion(w);
    await nowChecked(w, '90'); await focused(w, 'keep 90');
    await dropped(a, 'Esc');
    // Enter, straight away, is Cancel.
    await w.page.keyboard.press('ArrowLeft'); await question(w); await focused(w, 'keep-cancel'); await w.page.keyboard.press('Enter'); await noQuestion(w);
    await dropped(a, 'Enter');
    // With the question open, back on the choices with the arrows: "always" deletes nothing, so it's taken at once.
    await focused(w, 'keep 90'); await w.page.keyboard.press('ArrowLeft'); await question(w); await focused(w, 'keep-cancel');
    await w.page.keyboard.press('Shift+Tab');
    assert.equal(await focus(w), 'keep 90');
    await w.page.keyboard.press('ArrowRight');
    await noQuestion(w);
    await until(() => a.saved().join() === '0,0', 'always saved');
    await nowChecked(w, '0'); await focused(w, 'keep 0');
    assert.deepEqual(a.left(), [60, 45, 10]);
    // The arrow held down goes round and round: still nothing deleted.
    for (let i = 0; i < 12; i++) await w.page.keyboard.press('ArrowLeft', { delay: 1 });
    await settle(500);
    assert.deepEqual(a.left(), [60, 45, 10]); assert.ok(!a.saved().includes(30));
  });
  await inChrome('a second choice with the question open', async (a, w) => {
    await pick(w, 30); await question(w);
    await pick(w, 90); await noQuestion(w); // the one in use: the same as Cancel
    await nowChecked(w, '90'); await dropped(a, 'picking 90 again');
    await pick(w, 30); await question(w);
    const first = keyOf(a);
    await pick(w, 30); await until(() => keyOf(a) !== first, 'asked again'); await question(w);
    await settle(150); untouched(a, 'picking 30 twice');
    await pick(w, 0); await noQuestion(w);
    await until(() => a.saved().join() === '0,0', 'always saved'); await nowChecked(w, '0');
    await dropped(a, 'picking always', undefined).catch((e) => { if (!/stays at 90/.test(e.message)) throw e; }); // now at 0
    assert.deepEqual(a.left(), [60, 45, 10]); assert.deepEqual(a.saved(), [0, 0]);
  });
  await inChrome('History updates with the question open neither lose it nor take the focus', async (a, w) => {
    await pick(w, 30); await question(w); await focused(w, 'keep-cancel');
    await w.page.evaluate(() => { document.getElementById('keep-confirm').dataset.mine = '1'; });
    await w.page.keyboard.press('Tab');
    assert.equal(await focus(w), 'keep-yes');
    for (let i = 0; i < 3; i++) await a.ask({ type: 'history_list' });
    await settle(200);
    assert.equal(await focus(w), 'keep-yes'); assert.equal(await w.page.locator('#keep-confirm[data-mine]').count(), 1, 'not drawn again'); assert.equal(await checked(w), '90');
    // A search, with the question open and with the answer coming to it.
    await click(w, '#hist-search'); await w.page.keyboard.type('sample 45');
    await rows(w, 1, 'the search');
    assert.equal(await focus(w), 'hist-search', 'still typing'); assert.equal(await w.page.locator('#keep-confirm').count(), 1);
    // The other language: drawn again, the question and the focus still there.
    await w.page.locator('#keep-yes').focus();
    const st = a.s.out.findLast((m) => m.type === 'panel' && m.msg?.kind === 'state').msg;
    await w.page.evaluate((m) => window.__dashboard(m), { ...st, state: { ...st.state, appLang: 'pt-BR' } });
    assert.match(await text(w, '#keep-ask'), /^2 conversas serão apagadas\./); assert.equal(await focus(w), 'keep-yes');
    await click(w, '#keep-cancel'); await noQuestion(w); await dropped(a, 'Cancel');
    await pick(w, 30); await question(w); // the search is still on
    await click(w, '#keep-yes'); await noQuestion(w);
    await until(() => a.saved().join() === '30,30', '30 saved'); assert.deepEqual(a.left(), [10]);
    await nowChecked(w, '30'); await rows(w, 0, 'the search follows');
  });
  await inChrome('leaving the page is Cancel, also when the answer comes late', async (a, w) => {
    await pick(w, 30); await question(w);
    await click(w, '#nav-home');
    await dropped(a, 'another page');
    await history(w, 3); await noQuestion(w); await nowChecked(w, '90');
    // The sidecar slow to answer, and the page left meanwhile.
    const slow = async () => { const late = w.hold(); await pick(w, 30); await until(() => late.some((m) => m.ask), 'the question, on its way'); };
    await slow(); await click(w, '#nav-home');
    assert.ok(w.release().some((m) => m.ask), 'the question came late');
    await settle(300);
    assert.equal(await w.page.locator('#keep-confirm').count(), 0, 'not on another page'); assert.notEqual(await focus(w), 'keep-cancel');
    await dropped(a, 'left before the answer');
    await history(w, 3); await noQuestion(w); await nowChecked(w, '90');
    // Left and back before the answer: no question nobody asked for.
    await slow(); await click(w, '#nav-home'); await click(w, '#nav-history'); w.release();
    await noQuestion(w); await dropped(a, 'left and back');
    // The menu's own History, with the question open.
    await pick(w, 30); await question(w); await click(w, '#nav-history'); await noQuestion(w); await dropped(a, 'History again');
    // Collapse.
    await pick(w, 30); await question(w); await click(w, '#collapse');
    await until(() => w.collapsed, 'collapsed'); await dropped(a, 'Collapse');
  });
  await inChrome('the window closed with the question open', async (a, w) => {
    await pick(w, 30); await question(w);
    const key = keyOf(a);
    await w.close(); await settle(150); untouched(a, 'closed');
    // The compact panel was up too, so the sidecar heard nothing: the next window drops the question, and doesn't show it.
    const w2 = await bigWindow(browser, a.s);
    await history(w2, 3); await noQuestion(w2); await nowChecked(w2, '90');
    assert.equal(keyOf(a), key); await dropped(a, 'the next window');
    await w2.close();
  });
  await inChrome('Delete deletes the ones counted; a new one passing the period asks again', async (a, w) => {
    await pick(w, 30); await question(w);
    a.moveOn(1);
    // A double-click: its second click must not say yes to the new question that comes up under it.
    const b = await w.page.locator('#keep-yes').boundingBox();
    await w.page.mouse.dblclick(b.x + b.width / 2, b.y + b.height / 2, { delay: 40 });
    await until(() => text(w, '#keep-ask').then((t) => t.startsWith('3 conversations')), 'asked again, with 3');
    await settle(300); untouched(a, 'the yes to 2', [60, 45, 29.5, 10]);
    await focused(w, 'keep-cancel'); assert.equal(await checked(w), '90');
    await click(w, '#keep-yes'); await noQuestion(w);
    await until(() => a.saved().join() === '30,30', '30 saved');
    assert.deepEqual(a.left(), [10]);
    await nowChecked(w, '30'); await focused(w, 'keep 30'); await rows(w, 1);
    // Nothing more to delete: 90 again, with no question.
    await pick(w, 90); await until(() => a.saved().join() === '90,90', '90 saved');
    assert.equal(await w.page.locator('#keep-confirm').count(), 0); await nowChecked(w, '90');
  }, { ages: [60, 45, 29.5, 10] });
  // Three of them past the period, then one (two deleted by hand).
  for (const [lang, name, several, one, end] of [
    ['pt-BR', 'historico-prazo-pt', '3 conversas serão apagadas.', '1 conversa será apagada.', 'Sem mensagens há mais de 30 dias. Não dá para desfazer.|Cancelar|Apagar'],
    ['en', 'historico-prazo-en', '3 conversations will be deleted.', '1 conversation will be deleted.', 'No messages in more than 30 days. This cannot be undone.|Cancel|Delete'],
  ]) await inChrome(`the words, ${lang}, several and one`, async (a, w) => {
    const look = async (want, file) => {
      await pick(w, 30); await question(w);
      assert.equal([await text(w, '#keep-ask'), ...await w.page.locator('#keep-confirm button').allInnerTexts()].join('|'), `${want} ${end}`);
      await settle(process.env.BALU_SHOTS ? 1200 : 0); await shot(w, file);
      assert.ok(await w.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits');
    };
    await look(several, `${name}.png`);
    await click(w, '#keep-cancel'); await noQuestion(w);
    const { items } = a.s.out.findLast(isHistory).msg;
    for (const age of [60, 33]) await a.ask({ type: 'history_remove', id: items.find((c) => c.title === `Sample ${age}`).id });
    await rows(w, 4);
    await look(one, `${name}-uma.png`);
  }, { lang, ages: [60, 45, 33, 12, 5, 1] });
  await browser.close();
}

killAll();
await settle(200);
for (const d of temps) fs.rmSync(d, { recursive: true, force: true });
if (failed.length) { console.error(`\n${failed.length} failed:\n${failed.map((f) => `  ${f}`).join('\n')}`); process.exit(1); }
console.log(`history-retention: all passed${browser ? '' : ' (SKIP: the real Chrome part did not run)'}`);
process.exit(0);
