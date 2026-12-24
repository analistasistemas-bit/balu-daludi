// "Ask about an area" with listening paused. In Live, no call opens and the mic stays off, whichever way it was asked
// (the shortcut, the panel's button, a circle the voice helper sent): the notice says how to resume, every time; the
// picture and its temp file go, and resuming opens no call by itself. Classic goes straight to the typing field,
// also when it's paused while already listening for the question.
// The real sidecar as on a Mac (Live is Mac only): its platform set to darwin, with a fake hands helper and no key, so
// a call that does open ends there. No network. Pictures: BALU_SHOTS=<folder>. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chrome } from './chromewindow.mjs';
import { isAsk, killAll, settle, sidecar } from './scriptedmodel.mjs';

const WORDS = {
  en: { resume: 'Resume', no: 'Not now', notice: /^Listening is paused\. (Press .+ or click|Click) Resume/, field: 'What about this?' },
  pt: { resume: 'Retomar', no: 'Agora não', notice: /^A escuta está pausada\. (Aperte .+ ou clique|Clique) em Retomar/, field: null },
};
const box = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-area-paused-')), failed = [], homes = [];
process.on('exit', () => { killAll(); for (const d of [box, ...homes]) fs.rmSync(d, { recursive: true, force: true }); });
const mac = path.join(box, 'mac.mjs'), hands = path.join(box, 'hands.mjs');
fs.writeFileSync(mac, "Object.defineProperty(process, 'platform', { value: 'darwin' });\n");
// select: writes the picture, once the test lets go of it (a "hold" file: still selecting).
fs.writeFileSync(hands, `#!/usr/bin/env node
import fs from 'node:fs';
const [cmd, file] = process.argv.slice(2), dir = process.env.TMPDIR + '/..';
if (cmd === 'select') {
  fs.appendFileSync(dir + '/selects', 'x');
  while (fs.existsSync(dir + '/hold')) await new Promise((r) => setTimeout(r, 30));
  fs.writeFileSync(file, 'a picture');
}
console.log(JSON.stringify(cmd === 'secret-get' ? { ok: true, found: false } : { ok: true }));
`, { mode: 0o755 });

let n = 0;
async function app(mode, { lang = 'en', settings = {} } = {}) {
  const dir = path.join(box, `run${++n}`), tmp = path.join(dir, 'tmp');
  fs.mkdirSync(tmp, { recursive: true });
  const s = await sidecar({
    prefix: 'balu-area-paused-home-',
    settings: { voiceMode: mode, voice: true, micPaused: true, liveScreenNoticed: true, appLang: lang, ...settings },
    env: { JARVIS_LANG: lang, JARVIS_HANDS: hands, TMPDIR: tmp, JARVIS_PAUSED_AFTER_MS: '300', NODE_OPTIONS: `--import=${pathToFileURL(mac).href}` },
  });
  homes.push(s.home);
  await s.next((m) => m.type === 'keybinds', 'startup', 0);
  s.send({ type: 'ui_ready' });
  await settle(300);
  const w = WORDS[lang], isNotice = (m) => isAsk(m) && m.msg.choices?.[0] === w.resume;
  return {
    s, tmp, isNotice, mark: () => s.out.length,
    notice: async (from) => { const m = await s.next(isNotice, 'the notice', from, 6000); assert.match(m.msg.placeholder, w.notice); return m; },
    answer: (m, text) => s.send({ type: 'answer', id: m.msg.id, text, from: 'overlay' }),
    selects: () => { try { return fs.readFileSync(path.join(dir, 'selects'), 'utf8').length; } catch { return 0; } },
    hold: (on) => (on ? fs.writeFileSync(path.join(dir, 'hold'), '') : fs.rmSync(path.join(dir, 'hold'))),
    circle: () => { const f = path.join(tmp, `sidekick-marked-${Date.now()}.png`); fs.writeFileSync(f, 'a picture'); return f; },
    temps: () => fs.readdirSync(tmp).filter((f) => /^sidekick-/.test(f)),
    called: (from) => s.out.slice(from).filter((m) => (m.type === 'ui' && m.msg?.kind === 'live' && m.msg.state !== 'closed') || (m.type === 'live_capture' && m.on)),
    until: async (f, what, ms = 6000) => { for (const t = Date.now(); !f();) { if (Date.now() - t > ms) throw new Error(`timed out: ${what}`); await settle(25); } },
    pause: async (on) => { const from = s.out.length; s.send({ type: 'mic_pause_toggle', via: 'hotkey' }); await s.next((m) => m.type === 'mic_pause' && m.on === on, `paused ${on}`, from); },
    stop: () => new Promise((r) => { s.child.once('exit', r); s.child.kill(); }),
  };
}
async function scenario(name, mode, f, o) {
  const a = await app(mode, o);
  try { await f(a, a.s); console.log(`ok   ${name}`); } catch (e) { failed.push(name); console.error(`FAIL ${name}\n     ${String(e.stack).split('\n').slice(0, 6).join('\n     ')}`); }
  await a.stop();
}

await scenario('Live, paused: the shortcut and the button open no call, and each try is answered', 'live', async (a, s) => {
  const start = a.mark();
  for (const [what, m] of [['the shortcut', { type: 'snap' }], ['again', { type: 'snap' }], ["the panel's button", { type: 'menu', id: 'snap', from: 'panel' }]]) {
    const from = a.mark(); s.send(m);
    a.answer(await a.notice(from), 'no');
    await settle(300);
    assert.deepEqual(a.called(start), [], `${what}: no call`);
  }
  let from = a.mark(); s.send({ type: 'snap' }); const up = await a.notice(from);
  from = a.mark(); s.send({ type: 'snap' }); const newer = await a.notice(from); // asked again with it still up
  assert.ok(s.out.some((m) => m.type === 'ui' && m.msg?.kind === 'cancel_ask' && m.msg.id === up.msg.id), 'one at a time');
  assert.equal(a.selects(), 0, 'nothing to select');
  from = a.mark(); a.answer(newer, 'yes');
  await s.next((m) => m.type === 'mic_pause' && m.on === false, 'Resume resumes', from);
  await settle(1000);
  assert.deepEqual(a.called(start), [], 'and opens no call by itself');
  from = a.mark(); s.send({ type: 'snap' });
  await a.until(() => a.called(from).length, 'listening again: an area opens a call, as always');
  assert.equal(a.selects(), 1);
  assert.ok(!s.out.slice(from).some(a.isNotice));
  await a.until(() => !a.temps().length, 'the temp file');
});

await scenario('Live, paused while selecting: no call, the notice, and the temp file goes', 'live', async (a, s) => {
  a.hold(true);
  const from = a.mark(); s.send({ type: 'snap' });
  await a.until(() => a.selects() === 1, 'selecting');
  await a.pause(true);
  a.hold(false);
  await a.notice(from);
  await a.until(() => !a.temps().length, 'the temp file');
  await settle(500);
  assert.deepEqual(a.called(from), []);
}, { settings: { micPaused: false } });

await scenario('Live, paused: a circle the voice helper let through opens no call either', 'live', async (a, s) => {
  for (let i = 0; i < 2; i++) {
    const from = a.mark(), file = a.circle();
    s.send({ type: 'live_look', area: { file, rect: [0, 0, 10, 10] } });
    a.answer(await a.notice(from), 'no');
    await a.until(() => !fs.existsSync(file), 'the temp file');
    await settle(400);
    assert.deepEqual(a.called(from), []);
  }
});

await scenario('Classic, paused: no listening, straight to the typing field', 'classic', async (a, s) => {
  for (const how of ['the shortcut', 'a circle']) {
    const from = a.mark(), t = Date.now();
    s.send(how === 'a circle' ? { type: 'highlight', area: { file: a.circle(), rect: [0, 0, 10, 10] } } : { type: 'snap' });
    const q = await s.next((m) => isAsk(m) && m.msg.placeholder === WORDS.en.field, 'the field', from, 6000);
    assert.ok(Date.now() - t < 6000);
    assert.ok(!s.out.slice(from).some((m) => m.type === 'listen' || a.isNotice(m)), `${how}: no mic, no notice`);
    a.answer(q, null);
    await settle(400); // the first one over: only one area at a time
    assert.deepEqual(a.temps(), []);
  }
});

await scenario('Classic, paused while it listens for the question: the mic stops and the field opens at once', 'classic', async (a, s) => {
  const from = a.mark(); s.send({ type: 'snap' });
  await s.next((m) => m.type === 'listen', 'the mic', from);
  await settle(300);
  const at = a.mark(), t = Date.now(); await a.pause(true);
  await s.next((m) => isAsk(m) && m.msg.placeholder === WORDS.en.field, 'the field', at, 3000);
  assert.ok(Date.now() - t < 1500, `the field in ${Date.now() - t} ms`);
  assert.ok(s.out.slice(at).some((m) => m.type === 'listen_cancel'), 'the mic is told to stop');
  assert.ok(!s.out.slice(at).some((m) => m.type === 'listen'), 'and does not open again');
}, { settings: { micPaused: false } });

await scenario('Classic, everything stopped (Esc twice) while it listens: no field opens after it', 'classic', async (a, s) => {
  let from = a.mark(); s.send({ type: 'snap' });
  await s.next((m) => m.type === 'listen', 'the mic', from);
  await settle(300);
  from = a.mark(); s.send({ type: 'stop_all', via: 'esc2' });
  await s.next((m) => m.type === 'mic_pause' && m.on, 'paused', from);
  await settle(800);
  assert.ok(!s.out.slice(from).some(isAsk), 'nothing is asked');
  await a.until(() => !a.temps().length, 'the temp file');
}, { settings: { micPaused: false } });

await scenario('Classic, not paused: listens first, as always', 'classic', async (a, s) => {
  const from = a.mark(); s.send({ type: 'snap' });
  await s.next((m) => m.type === 'listen', 'the mic', from);
  await settle(800);
  assert.ok(!s.out.slice(from).some(isAsk), 'no field yet');
}, { settings: { micPaused: false } });

// ---------- what they see, in both languages: the real overlay (desktop.html) tied to that sidecar ----------
const browser = await chrome();
if (browser) {
  for (const lang of ['pt', 'en']) await scenario(`the notice on screen (${lang})`, 'live', async (a, s) => {
    const page = await browser.newPage({ viewport: { width: 760, height: 480 }, reducedMotion: 'reduce' });
    await page.addInitScript((l) => { window.JARVIS_LANG = l; window.__TAURI__ = { core: { invoke: async () => null } }; }, lang);
    await page.goto(new URL('../../../desktop.html', import.meta.url).href);
    await page.waitForFunction(() => window.__jarvisHost);
    await page.evaluate(() => window.__jarvisPtr(380, 330));
    await settle(400);
    const from = a.mark(); s.send({ type: 'snap' });
    const m = await a.notice(from);
    assert.deepEqual(m.msg.choices, [WORDS[lang].resume, WORDS[lang].no]);
    for (const x of s.out.slice(from)) if (x.type === 'ui') await page.evaluate((e) => window.__jarvisHost(e), x.msg);
    await page.waitForFunction(() => Jarvis.tiles.find((t) => t.creature?.agent)?.creature.agent.bubble?.input?.choices?.rects?.length === 2, null, { timeout: 8000 });
    await settle(2500);
    if (process.env.BALU_SHOTS) await page.screenshot({ path: path.join(process.env.BALU_SHOTS, `area-pausada-${lang}.png`), clip: { x: 272, y: 150, width: 366, height: 290 } });
    await page.close();
  }, { lang });
  await browser.close();
}

if (failed.length) { console.error(`${failed.length} failed`); process.exit(1); }
console.log('area while paused tests: passed');
process.exit(0);
