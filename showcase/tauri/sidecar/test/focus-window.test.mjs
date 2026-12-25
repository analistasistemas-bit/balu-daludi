// Looking at the window they're in: take_screenshot, read_window and list_windows against a stand-in for the Mac helper
// that has real windows and screens (two screens, one with negative coordinates, Balu in front, an app without a Dock
// icon, two Chrome windows, an old helper, a slow one). What each look captured is checked, not only what it says. Also:
// an app by name only when they named it, `focus` never tells the payment marks, clicks after a picture, the log line,
// and the look Balu takes by itself. No network, no real screen. Run: node test/focus-window.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'balu-focus-')));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
const hands = path.join(TMP, 'hands.mjs'), scene = path.join(TMP, 'scene.json'), log = path.join(TMP, 'log');
Object.assign(process.env, { HOME: TMP, USERPROFILE: TMP, JARVIS_DATA_DIR: path.join(TMP, 'data'), JARVIS_LANG: 'en', JARVIS_HANDS: hands });
// A picture is a file that says what was captured. `front` is what the helper has always answered: the app in front as
// macOS tells it, or, with Balu in front or an app without windows, the first ordinary window of the list.
fs.writeFileSync(hands, `import fs from 'node:fs'; const a = process.argv.slice(2), S = JSON.parse(fs.readFileSync(${JSON.stringify(scene)}, 'utf8'));
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(a) + '\\n');
const NONE = { ok: false, error: 'No matching window is open.' }, info = (w) => w && ({ id: w.id, app: w.app, title: w.title, bounds: w.bounds });
const plain = S.windows.filter((w) => !w.layer && !w.ours && !w.noDock), browser = /chrome|safari/i;
const front = () => plain.find((w) => w.app === S.front) ?? plain[0];
const at = (t) => { const [, kind, v] = /^(?:(app|window|display):)?(.*)$/.exec(t); return kind === 'window' ? S.windows.find((w) => w.id === +v && (!w.layer || a[0] === 'capture')) : kind === 'app' ? plain.find((w) => (v === 'browser' ? browser.test(w.app) : w.app.toLowerCase().includes(v.toLowerCase()))) : front(); };
const screens = S.screens.map((bounds, i) => ({ index: i + 1, count: S.screens.length, id: 101 + i, main: !i, bounds }));
const screenOf = (w) => screens.find((d) => w && w.bounds[0] >= d.bounds[0] && w.bounds[0] < d.bounds[0] + d.bounds[2] && w.bounds[1] < d.bounds[1] + d.bounds[3]) ?? screens[0];
const pixels = (b) => { const k = Math.min(1, 1568 / Math.max(b[2], b[3])); return [Math.round(b[2] * k), Math.round(b[3] * k)]; };
let o = { ok: false, error: 'Unknown command.' };
if (a[0] === 'windows') o = { ok: true, windows: plain.map((w) => ({ ...info(w), ...(w === front() ? { frontApp: true } : {}) })) };
if (a[0] === 'front') { const w = front(); o = { ok: true, app: w.app, title: w.title, ...(w.url ? { url: w.url } : {}) }; }
if (a[0] === 'focus' && !S.old) {
  if (S.slow) await new Promise((r) => setTimeout(r, S.slow));
  const w = S.windows.find((x) => x.id === S.focus), d = screenOf(w);
  o = { ok: true, window: info(w) ?? null, layer: w?.layer ?? 0, display: d, displays: screens, own: S.own ?? 'nenhuma', reason: S.reason ?? 'foco', sure: S.sure ?? true, skipped: S.skipped ?? [], record: S.record ?? true, read: S.read ?? true };
}
if (a[0] === 'locate') { const w = at(a[1]); o = w ? { ok: true, window: info(w) } : NONE; }
if (a[0] === 'dialog') o = { ok: true, dialog: null };
if (a[0] === 'ui') { const w = at(a[1]); o = w ? { ok: true, window: info(w), controls: [{ id: 1, role: 'button', label: 'Botão ' + w.id, name: 'Botão ' + w.id, bounds: [w.bounds[0] + 10, w.bounds[1] + 10, 80, 24] }], texts: w.texts ?? ['Texto da ' + w.app], ...(a[2] === 'all' ? { all: w.texts ?? ['Texto da ' + w.app], whole: true, bar: [], url: w.url ?? '', windows: [] } : {}) } : NONE; }
if (a[0] === 'capture') {
  const [, , t] = a, d = /^display:(\\d+)$/.exec(t), w = t === 'screen' || d ? null : at(t);
  const shown = d ? screens.find((x) => x.id === +d[1]) : t === 'screen' ? screens[0] : null;
  if (S.record === false || !(shown || w)) o = { ok: false, error: S.record === false ? 'Screen Recording is off.' : NONE.error };
  else { const b = (shown ?? w).bounds; fs.writeFileSync(a[1], shown ? 'screen ' + shown.index : 'window ' + w.id); o = { ok: true, file: a[1], what: shown ? 'screen' : 'window', bounds: b, pixels: pixels(b), ...(w ? { window: info(w) } : {}) }; }
}
if (a[0] === 'act') { const p = JSON.parse(a[1]); o = { ok: true, done: p.steps.map((s) => s.do), window: info(at(p.window != null ? 'window:' + p.window : p.app ? 'app:' + p.app : 'front')), controls: [], texts: [] }; }
console.log(JSON.stringify(o)); process.exit(o.ok ? 0 : 1);
`);
const { createTools, SLOW_TOOLS } = await import('../tools.mjs');
const { APP_NAME } = await import('../identity.mjs');
const { liveDeclarations, liveGuidance } = await import('../livebrain.mjs');
Object.defineProperty(process, 'platform', { ...Object.getOwnPropertyDescriptor(process, 'platform'), value: 'darwin' });

const failures = [];
const check = async (what, fn) => { try { await fn(); console.log(`${what} ok`); } catch (e) { failures.push(what); console.log(`${what} FAILED: ${String(e.message).split('\n').slice(0, 6).join(' | ').slice(0, 400)}`); } };
const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const noop = async () => {}, behind = (app) => new RegExp(`In front is ${APP_NAME}'s own window; behind it, ${app}`);
// words: what they said in this request (null: a routine, a background agent).
function make(S, words = '', more = {}) {
  fs.writeFileSync(scene, JSON.stringify(S)); fs.writeFileSync(log, '');
  const asked = [], looks = [];
  const made = createTools({ allowActions: () => true, skipAllow: () => true, ui: () => {}, ask: async (o) => { asked.push(o); return more.answer ?? 'yes'; }, askShell: async () => ({ ok: false }), openUrl: noop, onCommitments: noop, showList: noop, fmtWhen: String, commitmentsText: () => '', userName: 'Ana', workdir: TMP,
    askedWords: typeof words === 'function' ? words : () => words, onLook: (r) => looks.push(r), ...more.deps });
  made.nextTurn();
  const run = async (name, args = {}) => made.tools.find((t) => t.name === name).execute(args, { toolCallId: 't' });
  const parts = (r) => (Array.isArray(r?.content) ? r.content : [{ type: 'text', text: String(r) }]);
  return { ...made, asked, looks, run,
    set: (o) => fs.writeFileSync(scene, JSON.stringify({ ...S, ...o })),
    shot: async (target) => { const p = parts(await run('take_screenshot', target ? { target } : {})); return { text: p.filter((x) => x.type === 'text').map((x) => x.text).join('\n'), saw: p.filter((x) => x.type === 'image').map((x) => Buffer.from(x.data, 'base64').toString()) }; },
    read: async (target) => String(await run('read_window', target ? { target } : {})),
    steps: () => calls().filter((c) => c[0] === 'act').flatMap((c) => JSON.parse(c[1]).steps) };
}

const MAIN = [0, 0, 1512, 982], RIGHT = [1512, 0, 1920, 1080], LEFT = [-1920, -100, 1920, 1080];
const win = (id, app, title, bounds, more = {}) => ({ id, app, title, bounds, ...more });
const HANDY = win(5, 'Handy', 'Handy segredo-h', [100, 100, 800, 600]), NOTES = win(6, 'Notes', 'Lista segredo-n', [40, 40, 700, 500]);
const BALU = win(9, 'Balu', 'Balu', [120, 90, 600, 700], { ours: true });
const CHROME = win(11, 'Google Chrome', 'Loja segredo-c', [1600, 60, 1500, 900], { url: 'https://loja.example/segredo-url' }), CHROME2 = win(12, 'Google Chrome', 'Conta segredo-c2', [80, 60, 1200, 800], { url: 'https://conta.example/' });
const TAIL = win(21, 'Tailscale', 'Tailscale segredo-t', [200, 200, 500, 400]);
const SOME = 'o que tem na minha tela?';

// ---------- scenes A to J of the diagnosis ----------
const A = { screens: [MAIN, RIGHT], windows: [CHROME, NOTES], front: 'Google Chrome', focus: 11 };
await check('A: Chrome on the second screen', async () => {
  const t = make(A, SOME);
  for (const target of [undefined, 'front']) { const r = await t.shot(target); assert.deepEqual(r.saw, ['window 11']); assert.match(r.text, /Google Chrome/); assert.match(r.text, /screen 2 of 2/); assert.doesNotMatch(r.text, /certain/i); }
  const r = await t.shot('screen');
  assert.deepEqual(r.saw, ['screen 2'], "the whole screen is the focus's, not the main one");
  assert.match(r.text, /screen 2 of 2/); assert.match(r.text, /focus is on Google Chrome/);
  assert.match(await t.read(), /^Google Chrome — Loja.*screen 2 of 2/);
});
await check("B: the same, with Balu's own window in front", async () => {
  const t = make({ ...A, windows: [BALU, CHROME, NOTES], front: 'Balu', own: 'frente', reason: 'empilhamento' }, SOME), r = await t.shot();
  assert.deepEqual(r.saw, ['window 11']); assert.match(r.text, /screen 2 of 2/); assert.match(r.text, behind('Google Chrome'));
  assert.deepEqual((await t.shot('screen')).saw, ['screen 2']);
});
await check("C: Balu's window in front, the focused window not first in the list", async () => {
  const t = make({ screens: [LEFT, MAIN], windows: [BALU, NOTES, win(31, 'Figma', 'Tela', [-1800, 0, 1000, 700])], front: 'Balu', focus: 31, own: 'cobre' }, SOME), r = await t.shot();
  assert.deepEqual(r.saw, ['window 31']); assert.match(r.text, behind('Figma')); assert.match(await t.read('front'), /^Figma/);
});
await check('D: two Chrome windows, the focus on the second of the list', async () => {
  const t = make({ screens: [MAIN], windows: [{ ...CHROME, bounds: CHROME2.bounds }, CHROME2], front: 'Google Chrome', focus: 12 }, 'olha no Chrome');
  for (const target of [undefined, 'front', 'browser', 'Google Chrome', 'chrome']) assert.deepEqual((await t.shot(target)).saw, ['window 12'], `target ${target}`);
  for (const target of [undefined, 'browser']) assert.match(await t.read(target), /^Google Chrome — Conta/);
});
await check('E: the app in front has no window: the one on top, and it says it is not certain', async () => {
  const t = make({ screens: [MAIN], windows: [NOTES], front: 'Finder', focus: 6, reason: 'empilhamento', sure: false }, SOME), r = await t.shot();
  assert.deepEqual(r.saw, ['window 6']); assert.match(r.text, /Not certain/);
  assert.match(await t.read(), /Not certain/);
});
await check("F: one screen, Balu's window over Handy: it says Balu is in front", async () => {
  const t = make({ screens: [MAIN], windows: [BALU, HANDY], front: 'Balu', focus: 5, own: 'cobre', reason: 'empilhamento' }, 'Veja que tela você está olhando agora.'), r = await t.shot('front');
  assert.deepEqual(r.saw, ['window 5']); assert.match(r.text, behind('Handy')); assert.match(r.text, /screen 1 of 1/);
  assert.match((await t.shot('screen')).text, new RegExp(`${APP_NAME}'s own window`));
});
await check('G: an ordinary app over Handy', async () => {
  const t = make({ screens: [MAIN], windows: [TAIL, HANDY], front: 'Tailscale', focus: 21 }, SOME), r = await t.shot();
  assert.deepEqual(r.saw, ['window 21']); assert.match(r.text, /Tailscale/); assert.match(r.text, /screen 1 of 1/); assert.doesNotMatch(r.text, /Balu/);
});
await check('H: an app without a Dock icon over Handy', async () => {
  const t = make({ screens: [MAIN], windows: [win(41, 'Raycast', '', [300, 200, 700, 400], { layer: 8, noDock: true }), HANDY], front: 'Handy', focus: 41, reason: 'acessorio' }, SOME), r = await t.shot('front');
  assert.deepEqual(r.saw, ['window 41']); assert.match(r.text, /Raycast/);
  await assert.rejects(t.read('front'), /Raycast.*take_screenshot/, "its text can't be read: never Handy's instead");
});
const I = { screens: [MAIN], windows: [TAIL, { ...CHROME, bounds: CHROME2.bounds }], front: 'Tailscale', focus: 21 };
await check('I: the focus on Tailscale, the browser asked for with nobody naming it', async () => {
  const t = make(I, 'Como é que eu faço para pausar a disputa?');
  await t.read(); // (its ids still work after the refusal)
  fs.writeFileSync(log, '');
  const r = await t.read('browser');
  assert.match(r, /^Not looked at/); assert.match(r, /The focus is on Tailscale \(screen 1 of 1\)/); assert.match(r, /'front'/); assert.match(r, /'window:11' \(Google Chrome\)/); assert.doesNotMatch(r, /segredo/, 'no title');
  assert(!calls().some((c) => c[0] === 'ui' || c[0] === 'capture'), 'nothing was read');
  const s = await t.shot('browser'); assert.deepEqual(s.saw, []); assert.match(s.text, /^Not looked at/);
  await t.run('act_in_app', { target: 'front', steps: [{ do: 'click', id: 1 }] });
  assert.equal(t.steps().length, 1, "the refusal left the last reading as it was");
  assert.match(await t.read('window:11'), /^ATTENTION: this is not the window they're in \(the focus is on Tailscale, screen 1 of 1\)\.\nGoogle Chrome/, 'by its id it can be read, and says so first');
  const w = await t.shot('window:11'); assert.deepEqual(w.saw, ['window 11']); assert.match(w.text, /^ATTENTION/);
  assert.match(await make(I, 'o que diz a página do navegador?').read('browser'), /^ATTENTION: this is not the window.*\nGoogle Chrome/, 'named: read, and it says it is another window');
});
await check('J: looking at the screen blocks a Live call', async () => {
  const [{ functionDeclarations }] = liveDeclarations(make(A).tools), of = (n) => functionDeclarations.find((d) => d.name === n).behavior;
  for (const n of ['take_screenshot', 'read_window', 'list_windows']) assert.equal(of(n), 'BLOCKING', n);
  for (const n of ['act_in_app', 'web_search', 'run_command']) assert.equal(of(n), 'NON_BLOCKING', n);
  assert(SLOW_TOOLS.has('take_screenshot'), 'Classic still says a beat first');
  assert.doesNotMatch(liveGuidance(), /slow \([^)]*the screen/); assert.match(liveGuidance(), /don't know what's on their screen until you look in this request/);
});

// ---------- every screen, pictures to points ----------
const L = { screens: [MAIN, LEFT], windows: [win(51, 'Figma', 'Tela', [-1800, 0, 1000, 700]), NOTES], front: 'Figma', focus: 51 };
await check('all: one picture per screen', async () => {
  const t = make(L, SOME), r = await t.shot('all');
  assert.deepEqual(r.saw, ['screen 1', 'screen 2']); assert.match(r.text, /screen 1 of 2/); assert.match(r.text, /screen 2 of 2.*focus is on this one: Figma/);
  await assert.rejects(t.run('act_in_app', { target: 'front', steps: [{ do: 'click_at', x: 10, y: 10 }] }), /screenshot/i, 'a point could be on either');
});
await check('a point in a picture of the screen on the left lands there (negative origin, scaled)', async () => {
  const t = make(L, SOME);
  const r = await t.shot('screen'); assert.deepEqual(r.saw, ['screen 2']);
  await t.run('act_in_app', { target: 'front', steps: [{ do: 'click_at', x: 784, y: 441 }] });
  const s = t.steps()[0]; assert(Math.abs(s.x - -960) < 1.5 && Math.abs(s.y - 440) < 1.5, `${s.x}, ${s.y}`);
  await t.shot(); // the window itself: 1000×700, not scaled
  await t.run('act_in_app', { target: 'front', steps: [{ do: 'click_at', x: 100, y: 50 }] });
  assert.deepEqual([t.steps()[1].x, t.steps()[1].y], [-1700, 50]);
});
await check('list_windows marks the window they are in, with its screen', async () => {
  const lines = String(await make({ ...A, windows: [BALU, NOTES, CHROME], front: 'Balu', own: 'cobre' }, SOME).run('list_windows')).split('\n');
  assert.match(lines.find((l) => l.includes('window:11')), /the window they're in, screen 2 of 2/); assert.doesNotMatch(lines.find((l) => l.includes('window:6 ')), /they're in|frontmost/);
});

// ---------- a helper that doesn't know the focus, or is slow ----------
await check('an older helper: all as before, no error', async () => {
  const t = make({ ...I, old: true }, 'nada a ver');
  assert.deepEqual((await t.shot()).saw, ['screen 1']); assert.deepEqual((await t.shot('front')).saw, ['window 21']); assert.deepEqual((await t.shot('screen')).saw, ['screen 1']); assert.deepEqual((await t.shot('browser')).saw, ['window 11']);
  assert.deepEqual((await t.shot('all')).saw, ['screen 1']);
  assert.match(await t.read('browser'), /^Google Chrome — Loja/); assert.match(String(await t.run('list_windows')), /frontmost app/);
  assert.equal(calls().filter((c) => c[0] === 'focus').length, 1, 'asked once');
  assert.equal(await t.glance(), null);
});
await check('a slow helper: the look goes on in time and says it is not certain', async () => {
  const t = make({ ...I, slow: 20000 }, SOME), t0 = Date.now(), r = await t.shot();
  assert(Date.now() - t0 < 6000, 'in time'); assert.deepEqual(r.saw, ['window 21']); assert.match(r.text, /Not certain/);
  assert.equal(await t.glance(), null);
});

// ---------- an app by name: only what they asked for ----------
const FLOWS = { screens: [MAIN], windows: [TAIL, win(61, 'WhatsApp', 'Ana segredo-w', [0, 0, 900, 700]), win(62, 'Figma', 'Projeto Aurora', [0, 0, 900, 700]), win(63, 'Mail', 'Entrada', [0, 0, 900, 700]), win(64, 'Todoist', 'Hoje', [0, 0, 900, 700]), { ...CHROME, bounds: CHROME2.bounds }], front: 'Tailscale', focus: 21 };
const reads = async (words, target, app, more) => assert.match(await make(FLOWS, words, more).read(target), new RegExp(`^ATTENTION: .*\\n${app}`), `${words} → ${target}`);
const refused = async (words, target) => { const r = await make(FLOWS, words).read(target); assert.match(r, /^Not looked at/, `${words} ✗ ${target}`); };
await check('what they named is read: a message on WhatsApp, their e-mail, a title', async () => {
  await reads('manda mensagem no WhatsApp pra Ana', 'WhatsApp', 'WhatsApp');
  await reads('responde a última mensagem da Ana', 'WhatsApp', 'WhatsApp');
  await reads('resume meu e-mail', 'Mail', 'Mail'); await reads('resume meu e-mail', 'browser', 'Google Chrome');
  await reads('como está o projeto Aurora?', 'Figma', 'Figma');
  await reads('what does the browser say?', 'browser', 'Google Chrome');
});
await check('what they did not name is not', async () => {
  await refused('não estou no navegador', 'browser'); await refused('Eu não tô com a tela do Chrome.', 'Google Chrome'); await refused('que horas são?', 'WhatsApp'); await refused('Como é que eu faço para pausar a disputa?', 'browser');
});
await check('an app the request opened or worked in can be looked at', async () => {
  const t = make(FLOWS, 'faz o que a gente combinou'), opened = t.tools.find((x) => x.name === 'open');
  await t.run('act_in_app', { target: 'Figma', steps: [{ do: 'click_text', text: 'Botão 62' }] }).catch(() => {});
  assert.match(await t.read('Figma'), /^ATTENTION.*\nFigma/); assert.match(await t.read('WhatsApp'), /^Not looked at/);
  t.nextTurn(); assert.match(await t.read('Figma'), /^Not looked at/, 'only in that request'); assert(opened);
});
await check('routines, flows, background agents and Me ensina (nobody spoke): any app', async () => {
  await reads(null, 'Todoist', 'Todoist'); await reads(null, 'browser', 'Google Chrome');
  const { tools } = createTools({ allowActions: () => true, ui: () => {}, ask: async () => 'yes', openUrl: noop, onCommitments: noop, showList: noop, fmtWhen: String, commitmentsText: () => '', userName: 'Ana' });
  fs.writeFileSync(scene, JSON.stringify(FLOWS));
  assert.match(String(await tools.find((t) => t.name === 'read_window').execute({ target: 'WhatsApp' }, {})), /WhatsApp/);
});
await check('a transcript still on its way is waited for, up to 300 ms', async () => {
  const t0 = Date.now(); let words = ''; setTimeout(() => { words = 'olha no WhatsApp'; }, 120);
  assert.match(await make(FLOWS, () => (Date.now() - t0 > 120 ? words : '')).read('WhatsApp'), /^ATTENTION/);
  const t1 = Date.now(); assert.match(await make(FLOWS, '').read('WhatsApp'), /^Not looked at/); assert(Date.now() - t1 < 3000);
});
await check('acting is not held by it', async () => {
  const t = make(FLOWS, 'que horas são?');
  assert.doesNotMatch(String(await t.run('act_in_app', { target: 'WhatsApp', steps: [{ do: 'read_window' }] })), /Not looked at/);
});

// ---------- the payment lock ----------
const marksFile = () => { const all = []; const walk = (d) => { for (const e of fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }) : []) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (e.name === 'money-windows.json') all.push(f); } }; walk(TMP); return all[0]; };
const BANK = win(71, 'Meu Banco', 'Pix', [0, 0, 800, 600], { texts: ['Você vai enviar R$ 120,00 para Ana Souza', 'Confirme o Pix'] });
await check('focus never tells the payment marks; `front` does, as before', async () => {
  const S = { screens: [MAIN], windows: [BANK, TAIL], front: 'Meu Banco', focus: 71 }, t = make(S, SOME, { answer: 'Decline' });
  await t.run('act_in_app', { target: 'front', steps: [{ do: 'click_text', text: 'Botão 71' }] }).catch(() => {});
  assert(t.asked.length >= 1, 'a press on a payment screen asks'); assert.equal(t.steps().length, 0);
  const marks = () => JSON.parse(fs.readFileSync(marksFile(), 'utf8')).filter((m) => m.app === 'meu banco').length;
  assert.equal(marks(), 1);
  t.set({ focus: 21 }); // the focus goes to another app
  await t.shot(); await t.shot('screen'); await t.shot('all'); await t.read(); await t.run('list_windows'); await t.glance(); await t.glance({ text: true });
  assert(calls().filter((c) => c[0] === 'focus').length >= 6, 'looks go by the focus');
  assert(!calls().some((c) => c[0] === 'front'), 'and never by `front`');
  assert.equal(marks(), 1, 'the mark is still there');
  t.set({ focus: 21, front: 'Tailscale' });
  assert.match(await t.whereNow(), /Tailscale/); assert.equal(calls().filter((c) => c[0] === 'front').length, 1);
  assert.equal(marks(), 0, 'the request\'s own `front` is what tells it');
});
await check('a click by its place, after a picture, goes through the lock as before', async () => {
  const S = { screens: [MAIN], windows: [BANK, TAIL], front: 'Meu Banco', focus: 71 };
  for (const target of [undefined, 'screen', 'window:71']) {
    const t = make(S, SOME, { answer: 'Decline' }); await t.shot(target);
    await t.run('act_in_app', { target: 'front', steps: [{ do: 'click_at', x: 50, y: 20 }] }).catch(() => {});
    assert.equal(t.asked.length, 1, `asked after ${target}`); assert.equal(t.steps().length, 0, 'a no: nothing pressed');
  }
});
await check('a picture of another window makes the last reading old, the same window does not', async () => {
  const S = { screens: [MAIN], windows: [TAIL, NOTES], front: 'Tailscale', focus: 21 }, t = make(S, SOME);
  await t.read(); await t.shot(); await t.run('act_in_app', { target: 'front', steps: [{ do: 'click', id: 1 }] }); assert.equal(t.steps().length, 1);
  await t.read(); t.set({ front: 'Notes', focus: 6 }); await t.shot();
  await assert.rejects(t.run('act_in_app', { target: 'front', steps: [{ do: 'click', id: 1 }] }), /read_window/);
});

// ---------- the look Balu takes by itself ----------
await check('glance: the focused window, in words and in a picture, with nothing else changed', async () => {
  const t = make({ ...A, windows: [BALU, CHROME, NOTES], front: 'Balu', own: 'cobre' }, SOME), g = await t.glance();
  assert.equal(Buffer.from(g.image.data, 'base64').toString(), 'window 11'); assert.match(g.text, /Ana's Google Chrome window/); assert.match(g.text, /screen 2 of 2/); assert.match(g.text, new RegExp(`${APP_NAME}'s own window`));
  await assert.rejects(t.run('act_in_app', { target: 'front', steps: [{ do: 'click_at', x: 5, y: 5 }] }), /screenshot/i, 'not a picture to click by');
  await t.read(); await t.glance(); await t.run('act_in_app', { target: 'front', steps: [{ do: 'click', id: 1 }] });
  assert.equal(t.steps().length, 1, 'the last reading still counts');
  const words = await t.glance({ text: true }); assert.equal(words.image, null); assert.match(words.text, /Texto da Google Chrome/);
});
await check('glance: no permission, no look, and nothing is asked for', async () => {
  const off = make({ ...A, record: false }, SOME); assert.equal(await off.glance(), null);
  assert(!calls().some((c) => c[0] === 'capture'), 'the capture is not even tried'); assert.equal(off.asked.length, 0);
  assert.equal(await make({ ...A, read: false }, SOME).glance({ text: true }), null); assert(!calls().some((c) => c[0] === 'ui'));
});

// ---------- the log ----------
await check('one line per look: kinds, app and screen; never a title, an address or words', async () => {
  const t = make({ ...FLOWS, screens: [MAIN, RIGHT], windows: [{ ...CHROME }, ...FLOWS.windows.slice(0, 5)], front: 'Google Chrome', focus: 11, skipped: [{ app: 'Raycast', layer: 8, why: 'camada', title: 'segredo-x' }] }, 'resume o WhatsApp da frase-dita');
  await t.shot(); await t.shot('screen'); await t.shot('all'); await t.shot('window:61'); await t.shot('WhatsApp'); await t.shot('Figma alvo-livre'); await t.read(); await t.read('Todoist'); await t.run('list_windows'); await t.glance(); await t.shot('window:999').catch(() => {});
  assert.deepEqual(t.looks.map((l) => l.tool), [...Array(6).fill('take_screenshot'), 'read_window', 'read_window', 'list_windows', 'auto', 'take_screenshot']);
  assert.deepEqual(t.looks.map((l) => l.asked), ['front', 'screen', 'all', 'id', 'name', 'name', 'front', 'name', 'all', 'front', 'id']);
  assert.deepEqual(t.looks.map((l) => l.reason), ['foco', 'monitor', 'monitor', 'id', 'nome', 'recusada', 'foco', 'recusada', 'foco', 'foco', 'falhou']);
  const [f] = t.looks; assert.deepEqual({ ...f, ms: 0 }, { tool: 'take_screenshot', asked: 'front', app: 'Google Chrome', layer: 0, display: 2, displays: 2, reason: 'foco', sure: true, skipped: [{ app: 'Raycast', layer: 8, why: 'camada' }], ms: 0 });
  assert(t.looks.every((l) => Number.isFinite(l.ms) && !('title' in l) && !('url' in l) && !('text' in l)));
  assert.doesNotMatch(JSON.stringify(t.looks), /segredo|https?:|\.example|Texto da|frase-dita|alvo-livre|Aurora/);
});

console.log(failures.length ? `FAILED: ${failures.length}: ${failures.join('; ')}` : 'focus-window: all passed');
process.exit(failures.length ? 1 : 0);
