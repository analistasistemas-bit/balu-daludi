// Teach me on the panel's Home: beside Ask, in view without scrolling at 560 x 560, in Portuguese and English. A click
// opens the text field with "Teach me to " and the cursor at its end: nothing is sent and no microphone opens. When it
// can't work now (no Claude account, Lite mode, a macOS permission), it says what's missing, with a button that sorts
// it out. The real sidecar, panel and overlay in a real Chrome; the account, the permissions and the browser it opens
// are made up here. No network. No Chrome: skipped, or fails with BALU_REQUIRE_CHROME=1. Pictures: BALU_SHOTS=<folder>.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chrome, panelWindow } from './chromewindow.mjs';
import { killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-teach-button-'));
process.on('exit', () => { killAll(); fs.rmSync(tmp, { recursive: true, force: true }); });
const browser = await chrome();
if (!browser) process.exit(0);
const until = async (f, what, ms = 15000) => { let v; for (const end = Date.now() + ms; Date.now() < end; await settle(25)) if ((v = await f())) return v; assert.fail(`timed out: ${what}`); };
const TEXT = {
  en: { teach: 'Teach me', to: 'Teach me to ', says: 'I show on the screen where to click, one step at a time.', claude: ['To teach on the screen, I need a Claude account.', 'Connect'], lite: ['Lite mode is on and cannot teach on the screen.', 'Open Model'], screen: ['The Screen recording permission is missing.', 'Fix'], accessibility: ['The Accessibility permission is missing.', 'Fix'] },
  pt: { teach: 'Me ensina', to: 'Me ensina a ', says: 'Eu mostro na tela onde clicar, um passo por vez.', claude: ['Para ensinar na tela, eu preciso de uma conta do Claude.', 'Conectar'], lite: ['O Modo leve está ligado e não ensina na tela.', 'Abrir Modelo'], screen: ['Falta a permissão de Gravação da tela.', 'Resolver'], accessibility: ['Falta a permissão de Acessibilidade.', 'Resolver'] },
};
const teach = (page) => page.evaluate(() => {
  const b = document.querySelector('[data-k="teach"]'), p = document.getElementById('teach-says'), fix = document.querySelector('[data-k="teach-fix"]'), ask = document.querySelector('[data-k="ask"]');
  const seen = (e) => { const r = e.getBoundingClientRect(), at = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth && (at === e || e.contains(at)) && e.scrollWidth <= e.clientWidth; };
  return b && { label: b.textContent, off: b.disabled, seen: seen(b), after: !!(ask.compareDocumentPosition(b) & 4) && ask.nextElementSibling === b, row: ask.getBoundingClientRect().top === b.getBoundingClientRect().top, says: p.querySelector('span').textContent, fix: fix?.textContent ?? null, fixSeen: fix ? seen(fix) : null };
});

// ---------- the look ----------
for (const lang of ['en', 'pt']) for (const need of [null, 'claude', 'lite', 'screen', 'accessibility']) {
  const page = await browser.newPage({ viewport: { width: 560, height: 560 }, reducedMotion: 'reduce' }), t = TEXT[lang];
  await page.goto(`${new URL('../../../panel/index.html', import.meta.url).href}?updates=on&lang=${lang}${need ? `&teach=${need}` : ''}`);
  await page.waitForSelector('[data-k="ask"]');
  assert.deepEqual(await teach(page), { label: t.teach, off: !!need, seen: true, after: true, row: true, says: need ? t[need][0] : t.says, fix: need ? t[need][1] : null, fixSeen: need ? true : null }, `${lang} ${need ?? 'ready'}`);
  if (process.env.BALU_SHOTS) await page.screenshot({ path: path.join(process.env.BALU_SHOTS, `teach-${need ?? 'ready'}-${lang}.png`) });
  await page.close();
}
console.log('ok   beside Ask, in view, with what it needs, in both languages');

// ---------- the real sidecar: a made-up Claude account (while claude.on is there), a Mac's two permissions as the shell
// tells them, and the browser it would open written down ----------
const flag = path.join(tmp, 'claude.on'), opened = path.join(tmp, 'opened'), bin = path.join(tmp, 'bin'), hook = path.join(tmp, 'hook.mjs');
fs.mkdirSync(bin);
for (const f of ['xdg-open', 'open']) fs.writeFileSync(path.join(bin, f), `#!/bin/sh\nprintf '%s\\n' "$1" >> '${opened}'\n`, { mode: 0o755 });
fs.writeFileSync(hook, `import fs from 'node:fs';
import net from 'node:net';
import { registerHooks } from 'node:module';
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
registerHooks({ load(url, context, next) { // looks at the permissions as on a Mac
  const out = next(url, context);
  return url.endsWith('/sidecar/sidekick.mjs') ? { ...out, source: String(out.source).replace('if (!MAC) return;', '').replace('teachNeeds = HANDS_OK ?', 'teachNeeds = true ?') } : out;
} });
`);
const model = await scriptedModel();
const s = await sidecar({ prefix: 'balu-teach-home-', settings: { lite: true }, env: { PATH: `${bin}${path.delimiter}${process.env.PATH}`, NODE_OPTIONS: `--import=${hook}` } });
const perms = { screen: 'granted', accessibility: 'granted' };
let told = 0;
const shell = setInterval(() => { for (; told < s.out.length; told++) if (s.out[told].type === 'diagnostics') s.send({ type: 'diagnostics', permissions: { mic: 'granted', ...perms } }); }, 10);
await ready(s, model.baseUrl);
// The panel's messages, but a sign-in, which would open a real one.
const logins = [], w = await panelWindow(browser, { out: s.out, send: (m) => (m.type === 'menu' && /^login:/.test(m.id) ? logins.push(m.id) : s.send(m)) });
await w.show();
const E = TEXT.en, home = () => w.page.click('#nav-home');
const needs = (need) => until(async () => { const t = await teach(w.page); return t && t.says === (need ? E[need][0] : E.says) && t; }, `${need ?? 'nothing'} missing`);
// The overlay, where the field is.
const over = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }), sent = [];
await over.exposeFunction('__shell', (m) => { sent.push(m); s.send({ ...m, from: 'overlay' }); });
await over.addInitScript(() => { window.JARVIS_LANG = 'en'; window.__TAURI__ = { core: { invoke: async (c, a) => { if (a?.msg) window.__shell(a.msg); return null; } } }; });
await over.goto(new URL('../../../desktop.html', import.meta.url).href);
await over.waitForFunction(() => window.__jarvisHost);
await over.evaluate(() => window.__jarvisPtr(640, 400));
let at = s.out.length;
const pump = setInterval(() => { for (; at < s.out.length; at++) if (s.out[at].type === 'ui') over.evaluate((x) => window.__jarvisHost(x), s.out[at].msg).catch(() => {}); }, 10);

// No Claude account: Connect goes to the accounts and starts Claude's sign-in, the same as Sign in there.
await home();
await needs('claude');
await w.page.click('[data-k="teach-fix"]');
await until(() => logins.length, 'the sign-in');
assert.deepEqual(logins, ['login:anthropic']);
assert.ok(await w.page.evaluate(() => !document.getElementById('pane-model').hidden && !!document.querySelector('#pane-model [data-pager="accounts"]')), 'on the accounts');
fs.writeFileSync(flag, ''); s.send({ type: 'panel_open' });
await home();
// Lite mode: Open Model shows its switch, and turning it off there is enough.
await needs('lite');
await w.page.click('[data-k="teach-fix"]');
assert.ok(await w.page.evaluate(() => !document.getElementById('pane-model').hidden && document.activeElement?.dataset.k === 'lite'), 'on the Lite mode switch');
await w.page.click('[data-k="lite"]');
await until(() => s.out.findLast((m) => m.type === 'panel' && m.msg?.kind === 'state')?.msg.state.lite === false, 'Lite mode off');
await home();
await needs(null);
// A permission taken away: noticed as the panel opens, and Fix opens that one's own settings.
for (const [need, pane] of [['screen', 'Privacy_ScreenCapture'], ['accessibility', 'Privacy_Accessibility']]) {
  perms[need] = 'unknown'; s.send({ type: 'panel_open' });
  // Home's top line names it and has the one button; Teach me, off, points there.
  const said = await until(async () => { const t = await teach(w.page); return t?.says === 'Teach me needs the permission above.' && t; }, `${need} missing`);
  assert.deepEqual([said.off, said.fix], [true, null]);
  const line = w.page.locator('#pane-home .strip');
  assert.equal(await line.locator('p').innerText(), E[need][0]);
  fs.rmSync(opened, { force: true });
  await line.locator('button').click();
  await until(() => fs.existsSync(opened) && fs.readFileSync(opened, 'utf8'), 'the settings');
  assert.equal(fs.readFileSync(opened, 'utf8').trim(), `x-apple.systempreferences:com.apple.preference.security?${pane}`);
  perms[need] = 'granted'; s.send({ type: 'panel_open' });
  assert.equal((await needs(null)).off, false);
}
console.log('ok   each thing missing is sorted out by its button');

// The click: the panel steps aside, the field has the words and the cursor after them, and that's all.
const asks = model.heard.length, from = s.out.length;
for (const round of ['first', 'again, after moving the cursor']) {
  await w.page.click('[data-k="teach"]');
  const field = await until(() => over.evaluate(() => { const t = document.querySelector('.ab.on .ab-text'); return t && document.activeElement === t && { value: t.value, at: [t.selectionStart, t.selectionEnd] }; }), 'the field');
  assert.deepEqual(field, { value: E.to, at: [E.to.length, E.to.length] }, round);
  assert.ok(w.hidden, 'the panel stepped aside');
  await over.keyboard.type('print');
  assert.equal(await over.evaluate(() => document.querySelector('.ab-text').value), 'Teach me to print', 'typing goes on after it');
  await settle(700);
  await over.keyboard.press('Home'); await over.keyboard.press('Escape');
  await until(() => over.evaluate(() => !document.querySelector('.ab.on')), 'closed');
  await w.show();
}
assert.equal(model.heard.length, asks, 'nothing was asked to the model');
assert.deepEqual(sent.filter((m) => m.type === 'answer' && m.text), [], 'and nothing was sent');
assert.deepEqual(s.out.slice(from).filter((m) => /^(talk|listen|mic_on|voice_listen|live)/.test(m.type) || (m.type === 'ui' && /^(talk|listen|agent)$/.test(m.msg?.kind))).map((m) => [m.type, m.msg?.kind]), [], 'no microphone, no turn');
assert.deepEqual(w.errors, []);
clearInterval(pump); clearInterval(shell);
await w.close(); await browser.close(); model.close(); killAll();
fs.rmSync(s.home, { recursive: true, force: true });
console.log('teach-button.test.mjs passed');
process.exit(0);
