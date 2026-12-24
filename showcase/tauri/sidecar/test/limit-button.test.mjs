// The AI in use at its limit, with no backup: the reply says so without sending anyone to look for a page, and a Change
// AI button shows beside the mascot and in the big window. A click opens the panel where the main AI is picked, or on the
// accounts when only one is connected. Only a click there counts, never one of Balu's own, and the button goes once a
// request works. The same with a model per kind of job (hybrid) on; at a heavy job's own model it opens where that one is
// changed. With a backup on, it's as before. Then the big window's other buttons to sort something out: the voice
// turned on (never off), and a missing permission's own settings, only if it is missing.
// The real sidecar and big window, a stand-in AI that answers 429 while told to. No network. Pictures: BALU_SHOTS=<folder>.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { bigWindow, chrome } from './chromewindow.mjs';
import { killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-limit-button-'));
process.on('exit', () => { killAll(); fs.rmSync(tmp, { recursive: true, force: true }); });
const browser = await chrome();
if (!browser) process.exit(0);
const until = async (f, what, ms = 15000) => { let v; for (const end = Date.now() + ms; Date.now() < end; await settle(25)) if ((v = await f())) return v; assert.fail(`timed out: ${what}`); };

// The scripted model, twice (the second one for heavy jobs), with a 429 in front of it while `full` (true, or that model).
const model = await scriptedModel(), to = new URL(model.baseUrl);
let full = false;
const front = http.createServer((req, res) => {
  if (req.method !== 'POST') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ object: 'list', data: ['fake-model', 'fake-heavy'].map((id) => ({ id, object: 'model', max_model_len: 32768 })) })); }
  const body = [];
  req.on('data', (d) => body.push(d)).on('end', () => {
    const raw = Buffer.concat(body);
    if (full === true || (full && JSON.parse(raw).model === full)) { res.writeHead(429, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: { code: 429, message: 'Usage limit reached' } })); }
    http.request({ host: to.hostname, port: to.port, path: req.url, method: req.method, headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); }).end(raw);
  });
});
await new Promise((r) => front.listen(0, '127.0.0.1', r));
const baseUrl = `http://127.0.0.1:${front.address().port}/v1`;

// A made-up Claude account while the flag is there, a Mac's permissions as the shell tells them, and the settings it
// would open written down (as teach-button.test.mjs).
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
  return url.endsWith('/sidecar/sidekick.mjs') ? { ...out, source: String(out.source).replace('if (!MAC) return;', '') } : out;
} });
`);
const T = {
  en: { limit: "I hit this AI's usage limit.", ask: 'Want to use another AI now?', go: 'Change AI', where: /Change it in Model/, voice: 'Turn voice on', mic: 'The Microphone permission is missing.', screen: 'The Screen recording permission is missing.' },
  pt: { limit: 'Cheguei ao limite de uso desta IA.', ask: 'Quer usar outra IA agora?', go: 'Trocar IA', where: /Troque em Modelo/, voice: 'Ligar a voz', mic: 'Falta a permissão de Microfone.', screen: 'Falta a permissão de Gravação da tela.' },
};
const isStrip = (m) => m.type === 'ui' && m.msg?.kind === 'strip', isState = (m) => m.type === 'panel' && m.msg?.kind === 'state';
const opens = (s, from) => s.out.slice(from).filter((m) => m.type === 'panel_show').length;

for (const lang of ['en', 'pt']) {
  const t = T[lang], perms = { mic: 'granted', screen: 'granted', accessibility: 'granted', speechNeeded: false };
  fs.rmSync(flag, { force: true }); full = false;
  const s = await sidecar({ prefix: 'balu-limit-home-', settings: { appLang: lang === 'pt' ? 'pt-BR' : 'en', filesAsked: true }, env: { PATH: `${bin}${path.delimiter}${process.env.PATH}`, NODE_OPTIONS: `--import=${hook}` } });
  let told = 0;
  const shell = setInterval(() => { for (; told < s.out.length; told++) if (s.out[told].type === 'diagnostics') s.send({ type: 'diagnostics', permissions: perms }); }, 10);
  await ready(s, baseUrl);
  const w = await bigWindow(browser, s, { lang: lang === 'pt' ? 'pt-BR' : 'en' }), page = w.page;
  await page.click('#nav-chat');
  const bar = () => page.evaluate(() => { const b = document.getElementById('chat-notice'); return b && !b.hidden ? [b.querySelector('.notice-text').textContent, b.querySelector('button').textContent] : null; });
  const say = (text) => { const from = s.out.length; s.send({ type: 'chat_send', text, from: 'dashboard' }); return from; };
  const shows = async (from) => { const m = await s.next((x) => isStrip(x) && !x.msg.gone, 'the line beside the mascot', from, 30000); return m.msg; };

  // At the limit: the reply, the line beside the mascot and the big window's.
  full = true;
  let from = say('oi');
  let strip = await shows(from);
  const said = (await s.next((m) => m.type === 'ui' && m.msg?.kind === 'agent' && m.msg.e?.type === 'error', 'the reply', from)).msg.e.message;
  assert.equal(said, t.limit, 'the reply says the limit and no page to look for');
  assert.deepEqual([strip.text, strip.choices], [t.ask, [t.go]]);
  assert.deepEqual(await until(bar, 'the line in the big window'), [t.limit, t.go]);
  if (process.env.BALU_SHOTS) await page.screenshot({ path: path.join(process.env.BALU_SHOTS, `limit-${lang}.png`) });

  // One account: its button opens the accounts. What isn't a click on it opens nothing.
  const goes = async (press, sub, what) => {
    const at = s.out.length; press();
    await s.next((m) => m.type === 'panel_show', `the panel, ${what}`, at);
    s.send({ type: 'panel_open' });
    const st = await s.next((m) => isState(m) && m.msg.state.tab, 'the page', at);
    assert.deepEqual([st.msg.state.tab, st.msg.state.sub], ['model', sub], what);
  };
  from = s.out.length;
  for (const m of [{ via: 'key', from: 'dashboard' }, { from: 'dashboard' }, { via: 'click', from: 'overlay' }, { via: 'click' }]) s.send({ type: 'fix', what: 'ai', ...m });
  for (const m of [{ via: 'key', from: 'overlay' }, { via: 'click', from: 'dashboard' }]) { s.send({ type: 'answer', id: strip.id, text: 0, ...m }); full = true; await settle(150); const at = say('de novo'); strip = await shows(at); }
  assert.equal(opens(s, from), 0, 'only a click there');
  await goes(() => page.click('#chat-notice button'), 'accounts', 'one account, from the big window');
  await goes(() => s.send({ type: 'answer', id: strip.id, text: 0, via: 'click', from: 'overlay' }), 'accounts', 'one account, beside the mascot');
  // Two accounts: where the main AI is picked.
  fs.writeFileSync(flag, ''); s.send({ type: 'panel_open' });
  await until(() => s.out.findLast(isState)?.msg.state.providers?.find((p) => p.id === 'anthropic')?.on, 'the second account');
  from = say('mais uma'); strip = await shows(from);
  await goes(() => page.click('#chat-notice button'), 'default', 'two accounts, from the big window');
  await goes(() => s.send({ type: 'answer', id: strip.id, text: 0, via: 'click', from: 'overlay' }), 'default', 'two accounts, beside the mascot');
  // A window opened now is told too; a request that works takes both lines away.
  from = say('outra vez'); strip = await shows(from);
  full = false;
  from = say('agora vai');
  await s.next((m) => isStrip(m) && m.msg.id === strip.id && m.msg.gone, 'the line gone', from);
  await until(async () => !(await bar()), "the big window's line gone");
  const replied = (at) => until(() => s.out.slice(at).some((m) => m.type === 'ui' && m.msg?.kind === 'agent' && m.msg.e?.type === 'done'), 'the reply');
  await replied(from);

  // A model per kind of job: the main AI at its limit, as above.
  const menu = async (id, done) => { s.send({ type: 'menu', id, via: 'click', from: 'panel' }); s.send({ type: 'panel_open' }); await until(() => done(s.out.findLast(isState)?.msg.state.hybrid), id); };
  const limited = async (text) => {
    const at = say(text), line = await shows(at), e = (await s.next((m) => m.type === 'ui' && m.msg?.kind === 'agent' && m.msg.e?.type === 'error', 'the reply', at)).msg.e;
    assert.equal(e.message, t.limit); assert.deepEqual([line.text, line.choices], [t.ask, [t.go]]);
    assert.deepEqual(await until(bar, 'the line in the big window'), [t.limit, t.go]);
    return line;
  };
  const heavy = 'local:local/fake-box/fake-heavy';
  await menu('hybrid', (h) => h.on); await menu(`heavy_code:${heavy}`, (h) => h.jobs.find((j) => j.kind === 'code').value === heavy);
  full = 'fake-model'; strip = await limited('oi, tudo bem?');
  await goes(() => page.click('#chat-notice button'), 'default', 'hybrid on, the main AI, from the big window');
  await goes(() => s.send({ type: 'answer', id: strip.id, text: 0, via: 'click', from: 'overlay' }), 'default', 'hybrid on, the main AI, beside the mascot');
  // Only the heavy job's model: chatting works, and its button opens where it is changed, one account or two.
  full = 'fake-heavy'; from = say('oi de novo'); await replied(from);
  assert.equal(await until(async () => (await bar()) === null, 'no line'), true);
  strip = await limited('python: soma de 2 e 2');
  await goes(() => page.click('#chat-notice button'), 'hybrid', "the heavy job's model, from the big window");
  await goes(() => s.send({ type: 'answer', id: strip.id, text: 0, via: 'click', from: 'overlay' }), 'hybrid', "the heavy job's model, beside the mascot");
  strip = await limited('python: soma de 3 e 3');
  for (const m of [{ via: 'key', from: 'overlay' }, { via: 'click', from: 'dashboard' }]) { from = s.out.length; s.send({ type: 'answer', id: strip.id, text: 0, ...m }); await settle(150); assert.equal(opens(s, from), 0, 'only a click there'); strip = await limited('python: de novo'); }
  // Another one picked for it: the lines go.
  from = s.out.length; await menu('heavy_code:', (h) => !h.jobs.find((j) => j.kind === 'code').value);
  await s.next((m) => isStrip(m) && m.msg.id === strip.id && m.msg.gone, 'the line gone', from);
  await until(async () => !(await bar()), "the big window's line gone");
  await menu(`heavy_code:${heavy}`, (h) => h.jobs.find((j) => j.kind === 'code').value === heavy);

  // With a backup on, the words of before, and no button.
  s.send({ type: 'menu', id: 'backups', via: 'click', from: 'panel' }); await settle(300);
  full = true; from = say('com reserva');
  assert.match((await s.next((m) => m.type === 'ui' && m.msg?.kind === 'agent' && m.msg.e?.type === 'error', 'the reply', from, 30000)).msg.e.message, t.where);
  await settle(300);
  assert.equal(s.out.slice(from).filter((m) => isStrip(m) && !m.msg.gone).length, 0); assert.equal(await bar(), null);
  from = say('python: com reserva');
  assert.match((await s.next((m) => m.type === 'ui' && m.msg?.kind === 'agent' && m.msg.e?.type === 'error', 'the reply', from, 30000)).msg.e.message, t.where, "the heavy job's too");
  await settle(300);
  assert.equal(s.out.slice(from).filter((m) => isStrip(m) && !m.msg.gone).length, 0); assert.equal(await bar(), null);
  full = false;

  // A permission taken away: said on Home, one at a time, and Fix opens that one's own settings.
  const home = () => page.evaluate(() => { const b = document.getElementById('home-notice'); return b && !b.hidden ? b.querySelector('.notice-text').textContent : null; });
  perms.mic = perms.screen = 'denied';
  await page.click('#nav-home');
  await until(async () => (await home()) === t.mic, 'the microphone, first');
  await page.click('#home-notice button');
  assert.equal((await until(() => fs.existsSync(opened) && fs.readFileSync(opened, 'utf8'), 'the settings')).trim(), 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone');
  perms.mic = 'granted'; await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await until(async () => (await home()) === t.screen, 'then the screen, on coming back');
  perms.screen = 'granted'; await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await until(async () => (await home()) === null, 'nothing missing');
  fs.rmSync(opened);
  for (const id of ['mic', 'screen', 'nope', '__proto__']) s.send({ type: 'fix', what: 'permission', id, via: 'click', from: 'dashboard' });
  await settle(400);
  assert.ok(!fs.existsSync(opened), 'nothing opens for what is allowed or unknown');

  // Voice off: Turn voice on, and the button only ever turns it on.
  const st = () => s.out.findLast(isState).msg.state;
  if (st().voice.on) { s.send({ type: 'menu', id: 'voice', via: 'click', from: 'panel' }); await until(() => st().voice.on === false, 'voice off'); }
  await until(() => page.evaluate((x) => { const b = document.getElementById('voice-fix'); return !b.hidden && b.textContent === x; }, t.voice), 'the button');
  s.send({ type: 'fix', what: 'voice', from: 'dashboard' }); s.send({ type: 'fix', what: 'voice', via: 'click', from: 'overlay' }); await settle(300);
  assert.equal(st().voice.on, false, 'no microphone without a click there');
  await page.click('#voice-fix');
  await until(() => st().voice.on === true, 'voice on');
  s.send({ type: 'fix', what: 'voice', via: 'click', from: 'dashboard' }); await settle(300);
  assert.equal(st().voice.on, true, 'never off');
  await until(() => page.evaluate(() => document.getElementById('voice-fix').hidden), 'the button gone');

  assert.deepEqual(w.errors, []);
  clearInterval(shell); await w.close(); s.child.kill();
  console.log(`ok   ${lang}`);
}
await browser.close(); front.closeAllConnections(); front.close(); model.close();
console.log('limit-button.test.mjs passed');
process.exit(0);
