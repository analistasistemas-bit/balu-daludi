// The 1.3.0 plan's panel, used for real: with nothing to answer with, Home says so with one button, and only then a
// missing permission, whose Fix opens that one's own settings; asking then shows the same line on the desktop; a real
// server connected is enough. An example goes to the ask field and is never sent. Model has three tabs and each extra a
// switch, Adjust and Back; the old addresses still open, alone or as the tab inside a page (state.sub), and what was
// picked before stays picked. The voice's own button beside its status, no switch on an app that isn't connected,
// Gemini's notice, the sizes drawn, and What's new from 1.0.0 on with the credit to the original. The real sidecar and
// panel in a real Chrome; the Mac's permissions and the browser it opens are made up here. No network. No Chrome:
// skipped, or fails with BALU_REQUIRE_CHROME=1.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chrome, panelWindow } from './chromewindow.mjs';
import { isAsk, killAll, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-panel-plain-')), homes = [];
process.on('exit', () => { killAll(); for (const d of [tmp, ...homes]) fs.rmSync(d, { recursive: true, force: true }); });
const browser = await chrome();
if (!browser) process.exit(0);
const until = async (f, what, ms = 20000) => { let v; for (const end = Date.now() + ms; Date.now() < end; await settle(25)) if ((v = await f())) return v; assert.fail(`timed out: ${what}`); };
const failed = [];
const check = async (name, f) => { try { await f(); console.log(`ok   ${name}`); } catch (e) { failed.push(name); console.error(`FAIL ${name}\n     ${String(e.message).split('\n').slice(0, 14).join('\n     ')}`); } };

// ---------- the real sidecar ----------
const opened = path.join(tmp, 'opened'), bin = path.join(tmp, 'bin'), hook = path.join(tmp, 'hook.mjs');
fs.mkdirSync(bin);
for (const f of ['xdg-open', 'open']) fs.writeFileSync(path.join(bin, f), `#!/bin/sh\nprintf '%s\\n' "$1" >> '${opened}'\n`, { mode: 0o755 });
fs.writeFileSync(hook, `import net from 'node:net';
import { registerHooks } from 'node:module';
delete process.env.NODE_OPTIONS;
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
// What someone had picked before the update: its new names and places change none of it.
const KEPT = { hybrid: true, subagents: true, backups: true, heavy: { code: 'openai:gpt-5.5' }, lite: false };
const model = await scriptedModel();
// filesAsked: a new home on a real Mac was never asked for its folders, and that is a permission missing too.
const s = await sidecar({ prefix: 'balu-plain-home-', settings: { appLang: 'pt-BR', filesAsked: true, ...KEPT }, env: { JARVIS_LANG: 'pt-BR', PATH: `${bin}${path.delimiter}${process.env.PATH}`, NODE_OPTIONS: `--import=${hook}` } });
homes.push(s.home);
const saved = () => JSON.parse(fs.readFileSync(path.join(s.home, 'data', fs.readdirSync(path.join(s.home, 'data'))[0], 'Data', 'settings.json'), 'utf8'));
const perms = { mic: 'granted', screen: 'denied', accessibility: 'granted' };
let told = 0;
const shell = setInterval(() => { for (; told < s.out.length; told++) if (s.out[told].type === 'diagnostics') s.send({ type: 'diagnostics', permissions: { ...perms } }); }, 10);
s.send({ type: 'ui_ready' });
const w = await panelWindow(browser, s, { lang: 'pt' }), { page } = w;
page.setDefaultTimeout(20000);
await w.show();
const lines = () => page.locator('#pane-home .strip').evaluateAll((l) => l.map((n) => [n.querySelector('p').innerText, n.querySelector('button').innerText.toUpperCase()]));
const AI = ['Falta conectar uma IA para eu responder.', 'CONECTAR'];
const on = (sel) => page.evaluate((q) => { const n = document.querySelector(q); return !!n && n.getClientRects().length > 0; }, sel);
const last = () => s.out.findLast((m) => m.type === 'panel' && m.msg?.kind === 'state').msg.state;
const newer = (f, what) => until(() => { const m = s.out.findLast((x) => x.type === 'panel' && x.msg?.kind === 'state'); return m && f(m.msg.state) && m.msg.state; }, what);

await check('nothing connected: one line at a time, the AI before the permission, and its button', async () => {
  await newer((x) => x.permsMissing?.includes('screen'), 'the permission noticed');
  await until(async () => (await lines()).length, 'the line');
  assert.deepEqual(await lines(), [AI]);
  assert.ok(await on('#pane-home:not([hidden])'), 'on Home, not sent to another page');
  await page.click('#home-strip button');
  assert.ok(await on('[data-pager="accounts"]'), 'where accounts are');
  await page.click('#nav-home');
});
await check('asked with nothing connected: the same words and one button, and the panel is not thrown open', async () => {
  const from = s.out.length;
  s.send({ type: 'menu', id: 'ask' });
  const q = await s.next(isAsk, 'the ask field', from);
  s.send({ type: 'answer', id: q.msg.id, text: 'Que horas são?' });
  const strip = await s.next((m) => m.type === 'ui' && m.msg?.kind === 'strip', 'the line', from);
  assert.deepEqual([strip.msg.text, strip.msg.choices], [AI[0], ['Conectar']]);
  assert.ok(!s.out.slice(from).some((m) => m.type === 'panel_show'), 'the panel stays as it was');
});
await check('a server on this computer is an AI too: the line goes, and the permission shows', async () => {
  s.send({ type: 'panel_local_add', label: 'Fake box', baseUrl: model.baseUrl, images: true });
  await until(async () => (await lines()).some(([t]) => /Gravação da tela/.test(t)), 'the permission');
  assert.deepEqual(await lines(), [['Falta a permissão de Gravação da tela.', 'RESOLVER']]);
});
await check('Fix opens the settings of the one it names, and nothing for one that is not missing', async () => {
  for (const [id, name, pane] of [['screen', 'Gravação da tela', 'Privacy_ScreenCapture'], ['mic', 'Microfone', 'Privacy_Microphone'], ['accessibility', 'Acessibilidade', 'Privacy_Accessibility']]) {
    Object.assign(perms, { mic: 'granted', screen: 'granted', accessibility: 'granted', [id]: 'denied' }); s.send({ type: 'panel_open' });
    await until(async () => (await lines()).some(([t]) => t === `Falta a permissão de ${name}.`), name);
    fs.rmSync(opened, { force: true });
    await page.click('#home-strip button');
    await until(() => fs.existsSync(opened) && fs.readFileSync(opened, 'utf8'), 'the settings');
    assert.equal(fs.readFileSync(opened, 'utf8').trim(), `x-apple.systempreferences:com.apple.preference.security?${pane}`);
  }
  Object.assign(perms, { mic: 'granted', screen: 'granted', accessibility: 'granted' }); s.send({ type: 'panel_open' });
  await until(async () => !(await lines()).length, 'no line left');
  fs.rmSync(opened, { force: true });
  s.send({ type: 'menu', id: 'permfix:screen', from: 'panel' }); s.send({ type: 'menu', id: 'permfix:toString', from: 'panel' }); await settle(500);
  assert.ok(!fs.existsSync(opened), 'nothing opened');
});
await check('what was picked before is still picked', async () => {
  const now = saved();
  for (const [k, v] of Object.entries(KEPT)) assert.deepEqual(now[k], v, k);
});
await check('an example goes to the field, for them to send or not: nothing is asked and no microphone opens', async () => {
  const heard = model.heard.length, from = s.out.length;
  await page.evaluate((x) => window.__panel({ kind: 'state', state: { ...x, recent: [] } }), last());
  await page.locator('#pane-home .eg').first().click();
  const q = await s.next(isAsk, 'the field', from);
  assert.equal(q.msg.value, 'Me lembra em 10 minutos de alongar.');
  await settle(700);
  assert.equal(model.heard.length, heard, 'nothing asked');
  assert.ok(!s.out.slice(from).some((m) => /^(talk|listen|mic_on|voice_listen|live)/.test(m.type)), 'no microphone');
  s.send({ type: 'answer', id: q.msg.id, text: null });
  await w.show();
});

// ---------- the page, told what the sidecar tells it ----------
// From here only the test tells it: a real state coming in between would undo the one being looked at.
w.hold(); await settle(200);
const base = last();
const state = (x) => page.evaluate((v) => window.__panel({ kind: 'state', state: v }), { ...base, ...x });
const tabs = () => page.locator('#pane-model .tab').evaluateAll((l) => l.map((n) => [n.innerText, n.getAttribute('aria-selected')]));
const EXTRA = { hybrid: ['IA por tarefa', '[data-k^="heavy_"], [data-k^="heavyall"]'], subagents: ['Ajudantes', null], backups: ['IA reserva', null] };
await check('Model: three tabs; each extra opens with Adjust, two clicks away, and Back returns to its switch', async () => {
  await state({}); await page.click('#nav-home'); await page.click('#nav-model');
  assert.deepEqual((await tabs()).map(([t]) => t), ['IA principal', 'Contas', 'Avançado']);
  await page.getByRole('tab', { name: 'Avançado' }).click();
  assert.deepEqual(await page.locator('#pane-model [role="switch"]').evaluateAll((l) => l.map((n) => [n.dataset.k, n.getAttribute('aria-checked')])), [['hybrid', 'true'], ['subagents', 'true'], ['backups', 'true']]);
  for (const id of ['hybrid', 'crew', 'backups']) {
    await page.click(`[data-k="adjust:${id}"]`);
    assert.ok(await on('#pane-model .viewhead'), id);
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.k), 'back', 'the keyboard is on Back');
    await page.click('[data-k="back"]');
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.k), `adjust:${id}`, 'and back where it was');
  }
  await state({ hybrid: { ...base.hybrid, on: false } });
  assert.equal(await page.locator('[data-k="adjust:hybrid"]').count(), 0, 'nothing to adjust while it is off');
  await state({ providers: base.providers.map((p) => ({ ...p, on: false })), model: null });
  assert.equal(await page.locator('#pane-model [role="switch"][data-k="hybrid"]').isDisabled(), true, 'needs an AI first');
});
await check('the old addresses open, alone or as the tab inside Model', async () => {
  const at = async () => [(await tabs()).find(([, on]) => on === 'true')[0], await page.locator('#pane-model .viewhead h2').count() ? await page.locator('#pane-model .viewhead h2').innerText() : null];
  const WHERE = { default: ['IA principal', null], accounts: ['Contas', null], advanced: ['Avançado', null], hybrid: ['Avançado', 'IA por tarefa'], subagents: ['Avançado', 'Ajudantes'], crew: ['Avançado', 'Ajudantes'], backups: ['Avançado', 'IA reserva'] };
  for (const [name, want] of Object.entries(WHERE)) for (const how of [{ tab: name }, { tab: 'model', sub: name }]) {
    await state({}); await page.click('#nav-home');
    await state(how);
    assert.ok(await on('#pane-model:not([hidden])'), JSON.stringify(how));
    assert.deepEqual(await at(), want, JSON.stringify(how));
  }
  // Again on the page it is on already, and a tab nobody has.
  await state({ tab: 'model', sub: 'accounts' }); assert.deepEqual(await at(), WHERE.accounts);
  await page.click('#nav-home'); await state({ tab: 'model', sub: 'gone' }); assert.deepEqual(await at(), WHERE.default);
  for (const [tab, sub, name] of [['abilities', 'connections', 'Conexões'], ['abilities', 'routines', 'Rotinas'], ['memory', 'commits', null], ['listening', 'handsfree', null]]) {
    await page.click('#nav-home'); await state({ tab, sub });
    const l = await page.locator(`#pane-${tab} .tab`).evaluateAll((n) => n.map((x) => [x.innerText, x.getAttribute('aria-selected')])), i = l.findIndex(([, x]) => x === 'true');
    if (name) assert.equal(l[i][0], name); else assert.equal(i, 1, `${tab} ${sub}`);
  }
});
const v = { on: true, paused: false, autoPause: 0, autoPauseChoices: [0, 5], lang: 'app', langs: [], mics: [], mic: '', micAuto: '', ...base.voice };
await check('beside the status, the one button that brings the voice back; it never says listening while it is not', async () => {
  await page.click('#nav-home');
  const head = async () => [await page.innerText('#head-live'), await page.locator('#head-fix').isVisible() ? (await page.innerText('#head-fix')).toUpperCase() : null];
  const acts = async () => { const n = w.sent.length; await page.click('#head-fix'); await settle(100); return w.sent.slice(n).filter((m) => m.type === 'menu').map((m) => m.id); };
  await state({ status: { state: 'paused', since: 0 }, voice: { ...v, paused: true } });
  assert.deepEqual([(await head())[0], (await head())[1]], ['Pausado', 'RETOMAR']); assert.deepEqual(await acts(), ['micpause']);
  await state({ status: { state: 'listening', since: 0 }, voice: v });
  assert.deepEqual(await head(), ['Ouvindo', null]);
  await state({ status: { state: 'off', since: 0 }, voice: { ...v, on: false } });
  assert.equal((await head())[1], 'LIGAR'); assert.deepEqual(await acts(), ['voice']);
  await state({ status: { state: 'off', since: 0 }, voice: v, permsMissing: ['mic'] });
  assert.equal((await head())[1], 'VER POR QUÊ'); assert.deepEqual(await acts(), [], 'only shows why: nothing is switched on');
  assert.ok(await on('#pane-listening:not([hidden])'));
});
await check('the pause for silence says it only counts with the wake word off; the wake word, that the mic stays open', async () => {
  const show = async (voice, sub) => { await page.click('#nav-home'); await state({ tab: 'listening', sub, voice: { ...v, autoPause: 5, wake: true, wakeWord: false, wakeName: 'Assistente', ...voice } }); };
  const COUNTS = 'Só vale com a palavra de ativação desligada.', NOW = `${COUNTS} Ela está ligada agora, então o silêncio não me pausa.`;
  const pane = page.locator('#pane-listening'), says = (t) => pane.getByText(t, { exact: true }).count();
  for (const [voice, want] of [[{}, [1, 0]], [{ wakeWord: true }, [0, 1]], [{ wake: false }, [0, 0]]]) {
    await show(voice, 'talking');
    assert.deepEqual([await says(COUNTS), await says(NOW)], want, JSON.stringify(voice));
    assert.equal(await pane.locator('[data-k^="autopause:"]').count(), v.autoPauseChoices.length, 'the choices stay');
    assert.equal(await pane.locator('[data-k="autopause:5"]').getAttribute('data-tip'), voice.wake === false ? 'Com a voz ligada e nada ouvido por 5 minutos, eu pauso a escuta.' : 'Com a voz ligada, a palavra de ativação desligada e nada ouvido por 5 minutos, eu pauso a escuta.');
  }
  for (const [voice, want] of [[{}, 'Diga “Ei Assistente”.'], [{ wakeWord: true }, 'Diga “Ei Assistente”.'], [{ on: false }, 'Precisa do Controle por voz ligado.']]) {
    await show(voice, 'handsfree');
    assert.equal(await pane.locator('#lbl-wakeword small').innerText(), `${want} O microfone fica aberto enquanto esta opção estiver ligada.`);
  }
});
await check('at the usage limit: one button to another AI, before a permission; none when a backup takes over', async () => {
  await page.click('#nav-home');
  const at = { atLimit: 'O limite acabou.', permsMissing: ['screen'] };
  await state({ ...at, fallbacks: { ...base.fallbacks, on: false } });
  assert.deepEqual(await lines(), [['O limite acabou.', 'TROCAR IA']]);
  await page.click('#home-strip button'); assert.equal((await tabs()).find(([, x]) => x === 'true')[0], 'Contas', 'one account: where another is connected');
  await page.click('#nav-home');
  await state({ ...at, fallbacks: { ...base.fallbacks, on: true } });
  assert.equal((await lines())[0][1], 'RESOLVER');
});
await check('a switch only on an app that is connected; the rest have Connect, Reconnect or a way out', async () => {
  const x = (name, state, more = {}) => ({ name, remote: true, where: '', enabled: state !== 'off', state, toolCount: 2, error: state === 'error' ? 'Não deu certo.' : null, ...more });
  const list = [x('um', 'connected'), x('dois', 'off'), x('tres', 'needs-login'), x('quatro', 'needs-login', { expired: true }), x('cinco', 'connecting'), x('seis', 'error')], seen = {};
  for (const c of list) {
    await state({ tab: 'connections', connections: [c] });
    seen[c.name] = await page.locator('#pane-abilities li.acct').evaluate((n) => [n.querySelectorAll('[role="switch"]').length, [...n.querySelectorAll('.row-btns .link')].map((b) => b.innerText).filter((t) => t && !/Remover|Confirmar/.test(t))]);
  }
  assert.deepEqual(seen, { um: [1, []], dois: [0, ['Conectar']], tres: [0, ['Conectar', 'Desligar']], quatro: [0, ['Reconectar', 'Desligar']], cinco: [0, ['Desligar']], seis: [0, ['Desligar', 'Tentar de novo', 'Copiar detalhes']] });
});
await check("Gemini's notice where its voice is picked, and nowhere else in Speaking", async () => {
  const SAYS = 'Sobre a voz: no plano grátis do Gemini, o Google pode usar o que você falar com ele.', count = () => page.locator('#pane-speaking').getByText(SAYS, { exact: true }).count();
  for (const [voiceMode, tts, n] of [['classic', 'fish', 0], ['classic', 'gemini', 1], ['live', 'fish', 1]]) { await state({ tab: 'speaking', os: 'mac', voiceMode, tts }); assert.equal(await count(), n, `${voiceMode}, ${tts}`); }
});
await check('the three sizes are drawn, each its own', async () => {
  await state({ tab: 'appearance', sub: 'size' }); await settle(1500);
  const ink = await page.locator('#pane-appearance [data-k^="size:"] canvas').evaluateAll((l) => l.map((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; }));
  assert.equal(ink.length, 3); assert.ok(ink.every((n) => n > 100), String(ink)); assert.equal(new Set(ink).size, 3, String(ink));
});
await check("What's new starts at 1.0.0, with the credit to the original in view", async () => {
  await state({ version: '9.9.9' }); await page.click('#nav-whatsnew'); await page.waitForSelector('#pane-whatsnew .wn');
  const versions = new Set();
  for (;;) {
    for (const t of await page.locator('#pane-whatsnew .wn-date').allInnerTexts()) versions.add(t.match(/v([\d.]+)/)?.[1]);
    const more = page.locator('#pane-whatsnew [data-k$=":next"]:not([disabled])');
    if (!await more.count()) break;
    await more.first().click();
  }
  assert.ok(versions.has('1.0.0')); assert.deepEqual([...versions].filter((x) => x?.startsWith('0.')), []);
  const credit = page.getByText(/^(Baseado no|Based on) Jarvis v.*EricTechPro/); assert.ok(await credit.isVisible());
  assert.ok(await credit.evaluate((n) => { const r = n.getBoundingClientRect(); return r.bottom <= innerHeight && r.right <= innerWidth && n.contains(document.elementFromPoint(r.left + 5, r.top + 5)); }), 'whole, on the first screen');
});
await check('no page broke', async () => assert.deepEqual(w.errors, []));
clearInterval(shell);
await w.close(); await browser.close(); model.close(); killAll();
assert.deepEqual(failed, []);
console.log('panel-plain passed');
process.exit(0);
