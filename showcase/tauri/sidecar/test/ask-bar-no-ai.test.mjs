// Sent from the field beside the mascot with no AI to answer: the words are still there, ready to go on, and the line at
// the bottom has the button that sorts it out, in the big window's words. Whether no AI was ever connected (Connect) or
// the account went away (Sign in), from every way in: the shortcut, the menu, Connect an app, Teach me and the examples.
// Esc still drops them. The button opens the accounts, and once connected nothing goes on its own: one Enter sends it,
// once. The real sidecar and overlay (showcase/desktop.html) in a real Chrome; the account is made up here, as in
// limit-button.test.mjs. No network. Pictures: BALU_SHOTS=<folder>.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chrome } from './chromewindow.mjs';
import { killAll, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-ask-bar-no-ai-'));
process.on('exit', () => { killAll(); fs.rmSync(tmp, { recursive: true, force: true }); });
const browser = await chrome();
if (!browser) process.exit(0);
const model = await scriptedModel(), flag = path.join(tmp, 'claude.on'), hook = path.join(tmp, 'hook.mjs');
fs.writeFileSync(hook, `import fs from 'node:fs';
import net from 'node:net';
import { AuthStorage } from ${JSON.stringify(import.meta.resolve('@kenkaiiii/gg-core'))};
delete process.env.NODE_OPTIONS;
const real = AuthStorage.prototype.hasProviderAuth;
AuthStorage.prototype.hasProviderAuth = function (p, ...a) { return p === 'anthropic' ? Promise.resolve(fs.existsSync(${JSON.stringify(flag)})) : real.call(this, p, ...a); };
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...a) { // nothing leaves this computer
  const o = [a[0]].flat()[0];
  if (!o || typeof o !== 'object' || o.path || /^(localhost|127\\.|::1)/.test(o.host ?? 'localhost')) return connect.apply(this, a);
  process.nextTick(() => this.destroy(Object.assign(new Error('no network in this test'), { code: 'ENOTFOUND' })));
  return this;
};
`);
const until = async (f, what, ms = 20000) => { let v; for (const end = Date.now() + ms; Date.now() < end; await settle(25)) if ((v = await f())) return v; assert.fail(`timed out: ${what}`); };
const T = {
  en: { code: 'en', none: ['Connect an AI so I can answer.', ['Connect']], out: ['Your Claude account signed out. Sign in again.', ['Sign in']], say: 'Sum up this week and tell me what is left for Friday.',
    ways: [['the shortcut', { type: 'write_tap' }, '', 'What time is it?'], ['the menu', { type: 'menu', id: 'ask' }, '', 'What time is it?'], ['Connect an app', { type: 'menu', id: 'askconnect' }, 'Connect my ', 'calendar'],
      ['Teach me', { type: 'menu', id: 'teach' }, 'Teach me to ', 'print a page'], ['an example', { type: 'menu', id: 'example:screen' }, 'What is on my screen?', '']] },
  pt: { code: 'pt-BR', none: ['Falta conectar uma IA para eu responder.', ['Conectar']], out: ['Sua conta do Claude saiu. Entre de novo.', ['Entrar']], say: 'Resuma a minha semana e diga o que ficou para sexta.',
    ways: [['the shortcut', { type: 'write_tap' }, '', 'Que horas são?'], ['the menu', { type: 'menu', id: 'ask' }, '', 'Que horas são?'], ['Connect an app', { type: 'menu', id: 'askconnect' }, 'Conecte o meu ', 'calendário'],
      ['Teach me', { type: 'menu', id: 'teach' }, 'Me ensina a ', 'imprimir uma página'], ['an example', { type: 'menu', id: 'example:screen' }, 'O que tem na minha tela?', '']] },
};
const isStrip = (m) => m.type === 'ui' && m.msg?.kind === 'strip' && !m.msg.gone, isState = (m) => m.type === 'panel' && m.msg?.kind === 'state';
const mine = (m) => m.type === 'panel' && m.msg?.kind === 'chat_add' && m.msg.item.role === 'user';

for (const [lang, t] of Object.entries(T)) for (const was of ['none', 'out']) {
  const at = `${lang}, ${was === 'none' ? 'never connected' : 'the account gone'}`;
  if (was === 'out') fs.writeFileSync(flag, ''); else fs.rmSync(flag, { force: true });
  const s = await sidecar({ prefix: 'balu-ask-bar-home-', settings: { appLang: t.code }, env: { NODE_OPTIONS: `--import=${hook}` } });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.exposeFunction('__shell', (m) => s.send({ ...m, from: 'overlay' }));
  await page.addInitScript((l) => { window.JARVIS_LANG = l; window.__TAURI__ = { core: { invoke: async (c, a) => { if (a?.msg && c === 'sidecar_send') window.__shell(a.msg); return null; } } }; }, t.code);
  await page.goto(new URL('../../../desktop.html', import.meta.url).href);
  await page.waitForFunction(() => window.__jarvisHost && window.__jarvisSafe);
  await page.evaluate(() => { document.documentElement.style.background = '#3b4a5a'; window.__jarvisSafe({ top: 30, right: 0, bottom: 60, left: 0 }); window.__jarvisPtr(520, 380); });
  let got = 0;
  const pump = setInterval(() => { for (; got < s.out.length; got++) if (s.out[got].type === 'ui') page.evaluate((x) => window.__jarvisHost(x), s.out[got].msg).catch(() => {}); }, 10);
  s.send({ type: 'ui_ready' });
  await s.next((m) => m.type === 'mic_pause', 'started', 0);
  await page.waitForTimeout(500);
  const state = async (f, what) => { s.send({ type: 'panel_open' }); await until(() => { const m = s.out.findLast(isState); return m && f(m.msg.state); }, what); s.send({ type: 'panel_closed' }); };
  const claude = (on) => (x) => x.providers.find((p) => p.id === 'anthropic').on === on;
  if (was === 'out') { await state((x) => claude(true)(x) && x.model?.provider === 'anthropic', 'the account'); fs.rmSync(flag); await state(claude(false), 'the account gone'); }

  /** The field when it's open and has the keys. */
  const field = () => page.evaluate(() => { const f = document.querySelector('.ab.on .ab-text'); return f && document.activeElement === f ? f.value : null; });
  const opened = async (value, what) => assert.equal(await until(async () => { const v = await field(); return v !== null && [v]; }, `the field, ${what}`).then(([v]) => v), value, `${at}: ${what}`);
  const shut = (what) => until(() => page.evaluate(() => !document.querySelector('.ab.on')), `closed, ${what}`);
  /** Sends what's in the field, and waits for the line with the button. */
  const send = async (what) => {
    const from = s.out.length;
    await page.keyboard.press('Enter');
    const m = (await s.next(isStrip, `the line, ${at}, ${what}`, from)).msg;
    await page.waitForTimeout(500);
    assert.deepEqual([m.text, m.choices], t[was], `${at}, ${what}: the line`);
    return m;
  };
  /** The words are still in the field, whole and in view, with the line clear of it. */
  const still = async (value, what) => {
    assert.equal(await field(), value, `${at}, ${what}: still in the field`);
    const [cut, over] = await page.evaluate(() => {
      const f = document.querySelector('.ab.on .ab-text'), l = document.getElementById('balu-strip'), a = f.closest('.ab').getBoundingClientRect(), b = l.getBoundingClientRect();
      return [f.scrollHeight > f.clientHeight || l.scrollWidth > l.clientWidth, !l.hidden && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top];
    });
    assert.deepEqual([cut, over], [false, false], `${at}, ${what}: cut, or under the line`);
  };

  // Every way in.
  for (const [what, m, value, more] of t.ways) {
    s.send(m.id ? { ...m, via: 'click', from: 'panel' } : m);
    await opened(value, what);
    await page.keyboard.type(more);
    await send(what);
    await still(value + more, what);
    // Sent again: the same, and there's only one of it. Esc: gone for good, as ever.
    await send(what); await still(value + more, `${what}, again`);
    await page.keyboard.press('Escape'); await shut(what);
    assert.equal(s.out.findLast((x) => x.type === 'ui' && x.msg?.kind === 'status')?.msg.status.teaching ?? false, false, `${at}, ${what}: not teaching`);
  }
  // Low on the screen, where the line is: over the field, not on it.
  await page.evaluate(() => window.__jarvisPtr(560, 690));
  s.send({ type: 'write_tap' }); await opened('', 'after Esc');
  await page.keyboard.type(t.say); await page.waitForTimeout(300);
  await send('low on the screen'); await still(t.say, 'low on the screen');
  await page.keyboard.press('Escape'); await shut('low');

  // The button: the accounts. The panel takes the keys, so the field closes and keeps the words.
  await page.evaluate(() => window.__jarvisPtr(520, 380));
  s.send({ type: 'write_tap' }); await opened('', 'the button');
  await page.keyboard.type(t.say);
  await send('the button');
  if (process.env.BALU_SHOTS) await page.screenshot({ path: path.join(process.env.BALU_SHOTS, `${was === 'none' ? 'nunca-conectou' : 'conta-saiu'}-${lang}.png`) });
  await still(t.say, 'the button');
  let from = s.out.length;
  await page.click('#balu-strip div button');
  await s.next((m) => m.type === 'panel_show', 'the panel', from);
  s.send({ type: 'panel_open' });
  assert.equal((await s.next((m) => isState(m) && m.msg.state.tab, 'its page', from)).msg.state.tab, 'accounts', at);
  await page.evaluate(() => document.activeElement.blur()); await shut('the panel has the keys');
  // Connected: nothing goes on its own, the words come back, and one Enter sends them, once.
  const heard = model.heard.length;
  if (was === 'out') { fs.writeFileSync(flag, ''); await state(claude(true), 'signed in again'); }
  else { s.send({ type: 'panel_local_add', label: 'Fake box', baseUrl: model.baseUrl, images: true }); await s.next((m) => isState(m) && m.msg.state.model?.id?.includes('fake-model'), 'the stand-in AI', from, 30000); }
  s.send({ type: 'panel_closed' });
  await settle(600);
  assert.deepEqual([s.out.filter(mine).length, model.heard.length], [0, heard], `${at}: nothing sent on its own`);
  s.send({ type: 'write_tap' }); await opened(t.say, 'connected');
  from = s.out.length;
  await page.keyboard.press('Enter');
  assert.equal((await s.next(mine, 'in the conversation', from, 30000)).msg.item.text, t.say);
  await settle(800);
  assert.deepEqual([s.out.filter(mine).length, s.out.slice(from).filter(isStrip).length, await field()], [1, 0, null], `${at}: sent once, and the field closed`);
  assert.deepEqual(errors, []);
  clearInterval(pump); await page.close(); s.child.kill(); fs.rmSync(s.home, { recursive: true, force: true });
  console.log(`ok   ${at}`);
}
await browser.close(); model.close();
console.log('ask-bar-no-ai: ok');
process.exit(0);
