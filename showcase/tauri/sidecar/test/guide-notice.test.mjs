// Live's two questions (what a call sends to Google, and Switch to Classic) with the setup guide open: they show there
// with real buttons, on whatever step is up, and only a mouse click on the yes counts. Nothing typed or pressed does,
// nor a click from another window or for another question. Not now, Esc, another step or closing the guide say no.
// The real sidecar with a saved (fake) Gemini key and the real guide (onboarding/index.html) in a real Chrome, tied as
// main.rs ties them. Nothing leaves this computer. No Chrome: skipped, or fails with BALU_REQUIRE_CHROME=1. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { apiKeyStorageKeys } from '@kenkaiiii/gg-core';
import { APP_FOLDER, APP_NAME, LOGIN_FOLDER } from '../identity.mjs';
import { LIVE_SCREEN_NOTICE, liveErrorText } from '../livecall.mjs';
import { chrome } from './chromewindow.mjs';
import { killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';
import { wholeRead } from './wholeread.mjs';

const PAGE = new URL('../../../onboarding/index.html', import.meta.url).href, SHOTS = process.env.BALU_SHOTS;
const PT = (await import('../../../i18n/pt-BR.js'), globalThis.JARVIS_PT_BR);
const KEYS = 'keys', AI = 'ai', DEMO = 'demo'; // the guide's steps (onboarding.js ALL)
const ALL = ['welcome', 'perms', 'ai', 'voice', 'chat', 'find', 'personalize', 'looks', 'keys', 'secondbrain', 'demo'];
const W = 780, H = 540; // main.rs, the guide's window
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'balu-guide-notice-')));
process.on('exit', () => { killAll(); fs.rmSync(tmp, { recursive: true, force: true }); });
// The Gemini key of an earlier run, and a network where nothing outside this computer ever answers.
const preload = path.join(tmp, 'offline.mjs');
fs.writeFileSync(preload, `import fs from 'node:fs';
import net from 'node:net';
delete process.env.NODE_OPTIONS; // the sidecar only, not what it starts
const dir = process.env.HOME + '/${LOGIN_FOLDER}';
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
if (!process.env.NO_KEY) fs.writeFileSync(dir + '/auth.json', ${JSON.stringify(JSON.stringify({ [apiKeyStorageKeys('gemini')[0]]: { accessToken: 'FAKE-gemini-0123456789abcdef', refreshToken: '', expiresAt: 4e12 } }))}, { mode: 0o600 });
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...a) {
  const o = [a[0]].flat()[0];
  return !o || typeof o !== 'object' || o.path || /^(localhost|127\\.|::1)/.test(o.host ?? 'localhost') ? connect.apply(this, a) : this;
};
`);
// A hands helper that takes 2 s to act.
const hands = path.join(tmp, 'hands.mjs');
fs.writeFileSync(hands, `import fs from 'node:fs';
const a = process.argv[2], window = { id: 7, app: 'WhatsApp', title: 'Ana', bounds: [0, 0, 800, 600] };
if (a === 'act') { fs.writeFileSync(import.meta.filename + '.acting', ''); await new Promise((r) => setTimeout(r, 2000)); }
const wholeRead = ${wholeRead};
console.log(JSON.stringify(wholeRead(process.argv.slice(2), a === 'windows' ? { ok: true, windows: [{ ...window, frontApp: true }] } : { ok: true, app: 'WhatsApp', title: 'Ana', window, done: ['click_text'], controls: [{ id: 1, role: 'button', label: 'Open', bounds: [10, 10, 80, 24] }], texts: ['Ana'] })));
`);

const failed = [], browser = await chrome(), model = await scriptedModel();
const isLive = (m) => m.type === 'ui' && m.msg?.kind === 'live' && m.msg.state === 'connecting';
const isNotice = (m) => m.type === 'onboard' && m.msg?.kind === 'ask';
const SCREEN = LIVE_SCREEN_NOTICE, MIC = liveErrorText('mic');
const liveMac = `--import=${new URL('./livemac.mjs', import.meta.url)}`; // Live is a Mac's: this sidecar takes itself for one
/** The sidecar with the guide open at the shortcuts step (or step), in Live. box: with the scripted model instead of the key. */
async function scenario(name, f, { lang = 'en', step = KEYS, box: scripted = false, env = {} } = {}) {
  if (!browser) return;
  let s, ctx;
  try {
    s = await sidecar({ prefix: 'balu-guide-notice-', settings: { voiceMode: 'live', appLang: lang, onboardStep: step, allowActions: true }, env: { JARVIS_SESSION: 'x11', JARVIS_LANG: lang, NODE_OPTIONS: `--import=${pathToFileURL(preload)} ${liveMac}`, ...(scripted ? { NO_KEY: '1' } : {}), ...env } });
    if (scripted) await ready(s, model.baseUrl);
    else { s.send({ type: 'ui_ready' }); await s.next((m) => m.type === 'mic_pause' && m.on === false, 'the start', 0); }
    ctx = await browser.newContext({ viewport: { width: W, height: H }, reducedMotion: 'reduce' });
    const page = await ctx.newPage(), sent = [], errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.exposeFunction('__shell', (m) => { sent.push(m); s.send({ ...m, from: 'onboarding' }); });
    await page.addInitScript((l) => {
      window.JARVIS_LANG = l;
      window.__TAURI__ = { core: { invoke: async (c, a) => { if (c === 'sidecar_send') window.__shell(a.msg); if (c === 'guide_aside') window.__aside = a.on; return c === 'perm_status' ? { type: 'perms', mic: 'granted', speech: 'granted', input: true, screen: 'granted', accessibility: 'granted' } : null; } } };
      const real = performance.now.bind(performance); performance.now = () => window.__now ?? real(); // __now: the page's clock held there
      // Every bubble the guide's mascot types out.
      window.__quips = []; addEventListener('DOMContentLoaded', () => new MutationObserver(() => window.__quips.push(document.getElementById('quip').textContent)).observe(document.getElementById('quip'), { childList: true, characterData: true, subtree: true }));
    }, lang);
    let at = s.out.length;
    const pump = setInterval(() => { for (; at < s.out.length; at++) if (s.out[at].type === 'onboard') page.evaluate((m) => window.__onboard?.(m), s.out[at].msg).catch(() => {}); }, 20);
    await page.goto(PAGE);
    await page.locator('section.step:not([hidden])').waitFor();
    const box = page.getByRole('alertdialog'), pt = lang === 'pt-BR';
    const yes = box.getByRole('button').last(), no = box.getByRole('button', { name: pt ? 'Agora não' : 'Not now', exact: true });
    const a = {
      s, page, sent, box, yes, no, mark: () => s.out.length,
      next: (pred, what, from = 0) => s.next(pred, what, from, 8000),
      none: (pred, what, from = 0) => assert.ok(!s.out.slice(from).some(pred), what),
      saved: async () => { await settle(400); return JSON.parse(fs.readFileSync(path.join(s.home, 'data', APP_FOLDER, 'Data', 'settings.json'), 'utf8')); },
      /** Saved with that value, once it's written. */
      kept: async (key, value) => { for (let i = 0; i < 20 && (await a.saved())[key] !== value; i++); assert.equal((await a.saved())[key], value); },
      answers: () => sent.filter((m) => m.type === 'answer'),
      /** The talk shortcut: Live's first question. fail: a call that couldn't use the mic, its Switch to Classic. */
      tap: async () => { const from = s.out.length; s.send({ type: 'live_toggle' }); return a.shown(from); },
      fail: async () => { const from = s.out.length; s.send({ type: 'voice_error', code: 'live_mic', reason: 'x' }); return a.shown(from); },
      shown: async (from) => { const q = await a.next(isNotice, 'the question, in the guide', from); await box.waitFor({ timeout: 5000 }); return q; },
      gone: () => box.waitFor({ state: 'hidden', timeout: 5000 }),
      refused: async (what) => { await a.gone(); const c = await a.saved(); a.none(isLive, `${what}: no call`); assert.ok(!c.liveScreenNoticed, `${what}: not kept as a yes`); assert.equal(c.voiceMode, 'live', `${what}: still Live`); },
    };
    await f(a);
    assert.deepEqual(errors, [], 'no error in the page');
    clearInterval(pump);
    console.log(`ok   ${name}`);
  } catch (e) { failed.push(name); console.error(`FAIL ${name}\n     ${String(e.stack).split('\n').slice(0, 8).join('\n     ')}`); }
  finally { await ctx?.close().catch(() => {}); s?.child.kill(); }
}
const REST = 600; // past the wait that keeps a double click off a question that just showed

for (const [lang, tr, cont, classic] of [['en', (t) => t, 'Continue', 'Switch to Classic'], ['pt-BR', (t) => PT[t], 'Continuar', 'Mudar para o Clássico']]) {
  await scenario(`${lang}: both questions show their own buttons on the shortcuts step; a click on each yes does it`, async (a) => {
    const looks = async (text, label, shot) => {
      assert.ok((await a.box.innerText()).includes(text), 'the question, whole');
      assert.deepEqual((await a.box.getByRole('button').allInnerTexts()).map((t) => t.toLowerCase()), [lang === 'en' ? 'not now' : 'agora não', label.toLowerCase()]);
      assert.equal(await a.page.getByRole('button', { name: label, exact: true }).count(), 1, 'one button with that name');
      assert.ok(await a.page.locator('#step-keys').isVisible(), 'the step stays');
      assert.equal(await a.page.locator('#code-input').isVisible(), false, 'no code field');
      await settle(900);
      if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await a.page.screenshot({ path: path.join(SHOTS, `${shot}-${lang}.png`) }); }
    };
    await a.tap(); await looks(tr(SCREEN), cont, 'google');
    await a.yes.click(); await a.next(isLive, 'the call opens'); await a.gone();
    await a.kept('liveScreenNoticed', true);
    await a.fail(); await looks(tr(MIC), classic, 'classico');
    const from = a.mark(); await a.yes.click(); await a.gone();
    await a.next((m) => m.type === 'onboard' && m.msg?.kind === 'state' && m.msg.voiceMode === 'classic', 'the guide knows it is Classic', from);
    await a.kept('voiceMode', 'classic');
    const quips = await a.page.evaluate(() => window.__quips);
    assert.ok(!quips.some((q) => /^(Paste|Cole)/i.test(q)), 'never asks for a code');
  }, { lang });
}
await scenario('no: Not now, Esc, another step, closing the guide or drawing it again; each asks again next time', async (a) => {
  const WAYS = {
    'Not now': () => a.no.click(),
    'Not now, from the keyboard': async () => { await a.no.focus(); await a.page.keyboard.press('Enter'); },
    Esc: () => a.page.keyboard.press('Escape'),
    'another step': () => a.page.locator('#back').click(),
    'the next step': () => a.page.locator('#next').click(),
    'closing the guide': () => { a.s.send({ type: 'ob_closed' }); setTimeout(() => a.s.send({ type: 'ob_hello', from: 'onboarding' }), 300); },
    'drawing it again': async () => { await a.page.reload(); await a.page.locator('section.step:not([hidden])').waitFor(); },
  };
  for (const [what, go] of Object.entries(WAYS)) {
    await a.tap(); await settle(REST); await go(); await a.refused(what); await settle(300);
    await a.fail(); await settle(REST); await go(); await a.refused(`Switch to Classic, ${what}`); await settle(300);
  }
  await a.tap(); await settle(REST); await a.yes.click(); await a.next(isLive, 'and the next one can still be taken');
});
await scenario('not a yes: keys on the button, a click made by a script, one too soon', async (a) => {
  await a.page.evaluate(() => { window.__now = performance.now(); });
  await a.tap(); await a.yes.click(); await settle(300); // the page's clock hasn't moved since it showed
  assert.deepEqual(a.answers(), [], 'too soon: a double click meant for what was there');
  await a.page.evaluate(() => { window.__now += 10_000; });
  await a.yes.evaluate((b) => b.click());
  for (const k of ['Enter', 'Space']) { await a.yes.focus(); await a.page.keyboard.press(k); }
  await a.page.locator('#h-3').focus();
  for (const k of ['y', 's', 'Enter', 'Space']) await a.page.keyboard.press(k);
  await settle(300); assert.deepEqual(a.answers(), [], 'nothing answered'); assert.ok(await a.box.isVisible(), 'still there');
  a.none(isLive, 'no call');
  await a.yes.click(); await a.next(isLive, 'its click does');
});
await scenario('not a yes: anything but its own click, as the sidecar gets it', async (a) => {
  const WAYS = {
    typed: (q) => ({ text: 'yes', nonce: q.nonce }), 'no nonce': () => ({ text: 'yes', via: 'click' }),
    'another nonce': (q) => ({ text: 'yes', via: 'click', nonce: 'f'.repeat(String(q.nonce).length) }),
    'another window': (q) => ({ text: 'yes', via: 'click', nonce: q.nonce, from: 'overlay' }),
    'other words': (q) => ({ text: 'sim', via: 'click', nonce: q.nonce }),
  };
  for (const [what, m] of Object.entries(WAYS)) for (const ask of [a.tap, a.fail]) {
    const { msg: q } = await ask();
    assert.ok(q.nonce, 'the guide gets a nonce');
    a.s.send({ type: 'answer', id: q.id, from: 'onboarding', ...m(q) }); await a.refused(what);
  }
  // One nonce, one question: the last one's doesn't open the next.
  const { msg: old } = await a.tap(); a.s.send({ type: 'answer', id: old.id, text: null, from: 'onboarding' }); await a.gone();
  const { msg: q } = await a.tap(); a.s.send({ type: 'answer', id: q.id, text: 'yes', via: 'click', nonce: old.nonce, from: 'onboarding' });
  await a.refused('an old nonce');
});
await scenario('a click while the hands helper acts is not taken: the question comes back', async (a) => {
  model.queue('g1', 'act_in_app', { target: 'WhatsApp', steps: [{ do: 'click_text', text: 'Open' }] });
  a.s.send({ type: 'chat_send', text: 'do it [[g1]]', from: 'dashboard' });
  for (let i = 0; i < 400 && !fs.existsSync(`${hands}.acting`); i++) await settle(20);
  assert.ok(fs.existsSync(`${hands}.acting`), 'acting');
  await a.fail(); await settle(REST); await a.yes.click(); await settle(300);
  assert.ok(await a.box.isVisible(), 'back'); assert.equal((await a.saved()).voiceMode, 'live');
  await settle(3500); await a.yes.click(); await a.gone(); await a.kept('voiceMode', 'classic');
}, { box: true, env: { JARVIS_HANDS: hands } });
await scenario('a code or a password still has its field, also with a question of Live\'s up', async (a) => {
  const give = (m) => a.page.evaluate((x) => window.__onboard(x), m), field = a.page.locator('#code-input');
  for (const [id, type, more] of [['x1', 'text', {}], ['x2', 'password', { mask: true }]]) {
    await a.tap(); await give({ kind: 'ask', id, prompt: 'The code', ...more });
    assert.ok(await field.isVisible()); assert.equal(await field.getAttribute('type'), type); assert.ok(await a.box.isVisible());
    await field.fill('yes'); await a.page.keyboard.press('Enter'); await settle(200);
    assert.deepEqual(a.answers().at(-1), { type: 'answer', id, text: 'yes' }, 'answers its own question'); assert.ok(await a.box.isVisible(), 'not this one');
    a.none(isLive, 'no call');
    await a.no.click(); await a.gone();
  }
}, { step: AI });
await scenario('a question while the drawing demo has the guide out of the way brings it back', async (a) => {
  await a.page.locator('#demo-again').click(); await a.page.waitForFunction(() => window.__aside === true);
  await a.tap(); assert.equal(await a.page.evaluate(() => window.__aside), false);
  await settle(REST); await a.yes.click(); await a.next(isLive, 'the call opens');
}, { step: DEMO });
for (const lang of ['en', 'pt-BR']) await scenario(`${lang}: every text fits the guide's window, on every step, and a screen reader gets it`, async (a) => {
  const texts = [SCREEN, ...['key', 'quota', 'network', 'dropped', 'mic', 'mic_permission'].map((r) => liveErrorText(r))];
  const tr = (t) => (lang === 'en' ? t : PT[t] ?? PT[t.replace(APP_NAME, '{0}')].replace('{0}', APP_NAME));
  for (const i of ALL) {
    a.s.send({ type: 'ob_step', step: i, from: 'onboarding' }); await a.page.reload(); await a.page.locator('section.step:not([hidden])').waitFor(); await settle(500);
    for (const [n, t] of texts.entries()) {
      const label = lang === 'en' ? (n ? 'Switch to Classic' : 'Continue') : n ? 'Mudar para o Clássico' : 'Continuar';
      await a.page.evaluate((m) => window.__onboard(m), { kind: 'ask', id: `f${i}${n}`, placeholder: tr(t), choices: [label, lang === 'en' ? 'Not now' : 'Agora não'], notice: true, nonce: 'x' });
      const r = await a.page.evaluate(() => {
        const d = document.querySelector('[role=alertdialog]'), at = (e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; };
        const cut = [d, ...d.querySelectorAll('*')].filter((e) => e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).display !== 'inline').map((e) => e.id);
        const read = (k) => (d.getAttribute(k) ?? '').split(' ').map((x) => document.getElementById(x)?.textContent ?? '').join(' ');
        return { all: [d, ...d.querySelectorAll('p, button'), ...document.querySelectorAll('.nav button:not([hidden])')].map(at), cut, wide: document.documentElement.scrollWidth, name: read('aria-labelledby'), step: document.querySelector('section.step:not([hidden])').clientHeight, focus: document.activeElement?.id };
      });
      const where = `${lang}, step ${i}, ${label}: ${t.slice(0, 30)}`;
      for (const [l, top, right, bottom] of r.all) assert.ok(l >= 0 && top >= 0 && right <= W && bottom <= H, `${where}: inside the window (${[l, top, right, bottom].map(Math.round)})`);
      assert.deepEqual(r.cut, [], `${where}: nothing cut`); assert.ok(r.wide <= W); assert.ok(r.name.includes(tr(t)), `${where}: named by its question`);
      assert.ok(r.step >= 120, `${where}: the step is still readable (${r.step} px)`);
    }
  }
}, { lang });
await browser?.close(); model.close(); killAll();
assert.deepEqual(failed, [], 'every scenario');
console.log('guide-notice tests: passed');
process.exit(0);
