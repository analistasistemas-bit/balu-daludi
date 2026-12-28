// Shared by press-lock-app.test.mjs and press-lock-ways.test.mjs (not a test itself): a stand-in for the hands helper whose
// windows are written down in a scene, which logs each step it runs and the screen it landed on, and the rule those tests hold
// the app to, told here on its own (nothing of presslock.mjs is used). No network, no real screen, no real money.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { isAsk, isDone, settle } from './scriptedmodel.mjs';

const READER = new URL('./readlines.mjs', import.meta.url).href;

// Only in what the lock alone reads (`ui … all`): nothing outside it may have it.
export const MARK = 'FRASE-MARCA-7391';
export const BAR = 'Address and search bar';
const TEXT = /^(?:text field|text area|search field|password field)$/i;

export const field = (label, value, role = 'text field') => [role, label, value], button = (label) => ['button', label];
/** A plain screen and a payment one: { app, title, url, all, bar, short (what the everyday reading says), controls: [role,
 *  label, value? ('0' or '1' for a checkbox or a radio)], focus (the control that has it), told: false (the focus isn't told), read: 'cut' | 'fails' | 'old' (an older helper) | 'junk' (no answer at all, only text) |
 *  'none' (no controls), win: 'new' (a window that wasn't there before), over (another window of the app, in front of it), pic (words that are only in an
 *  image), money (is each press there to be asked about?) }. */
export const PLAIN = { app: 'Meu App', title: 'Cadastro', all: ['Bem-vindo', 'Preencha seu nome'], controls: [field('Nome'), button('Continuar'), button('Seguir'), button('OK')], money: false };
export const PAY = { app: 'Meu App', title: 'Revisar', all: ['Você vai enviar', 'R$ 120,00', 'para Ana Souza'], controls: [field('Mensagem'), button('Continuar'), button('Seguir'), button('支付'), button('👍'), button(''), button('Cancelar'), field('Buscar')], money: true };
export const pay = (more) => ({ ...PAY, ...more }), plain = (more) => ({ ...PLAIN, ...more });
export const id = (label, screen = PAY) => screen.controls.findIndex((c) => c[1] === label) + 1;
export const click = (text) => ({ do: 'click_text', text }), byId = (label, screen) => ({ do: 'click', id: id(label, screen) }), key = (k) => ({ do: 'key', key: k }), type = (text) => ({ do: 'type', text }), fill = (name, text) => ({ do: 'fill', field: name, text });

const FREE_KEY = /^(?:esc|escape|(?:shift\+)?tab|up|down|left|right|pageup|pagedown|page_up|page_down|(?:cmd|ctrl)\+c|ctrl\+(?:shift\+)?tab)$/i, BREAK = /[\n\r\v\f\t\u0085\u2028\u2029]/;
/** Is this step, as it landed, one that needs a yes on a screen about money? (All but a closed list.) x: a line of the log. */
export function presses(x) {
  const s = x.step, text = String(s.text ?? '');
  const secret = BREAK.test(text) || /^\s*(?:\d[\s-]*){3,8}$/.test(text);
  if (['wait', 'scroll'].includes(s.do)) return false;
  if (s.do === 'type') return secret || !TEXT.test(x.focusRole ?? '') || /password/i.test(x.focusRole) || /senha|c[oó]digo|cvv/i.test(x.focus ?? '');
  if (s.do === 'fill' || s.do === 'set') return secret || !TEXT.test(x.role ?? '') || /password/i.test(x.role) || /senha|c[oó]digo|cvv/i.test(x.named ?? '');
  if (s.do === 'focus') return !TEXT.test(x.role ?? '');
  if (s.do === 'click' || s.do === 'click_text') return !(TEXT.test(x.role ?? '') || (/^(?:cancelar|cancel|voltar|back)$/i.test(x.named ?? '') && x.same === 1 && !x.renews));
  if (s.do === 'key') return !(FREE_KEY.test(s.key) || (/^(?:return|enter)$/i.test(s.key) && x.focus === BAR) || (/^(?:end|cmd\+right)$/i.test(s.key) && TEXT.test(x.focusRole ?? '')));
  return true; // choose, click_at, anything else
}

/** The helper, in dir: its scene, its log. */
export function lockScene(dir) {
  const file = path.join(dir, 'hands.mjs'), scene = path.join(dir, 'scene.json');
  // Like the real ones: a plan goes to the window it names; a key and a typed text to the one in front; words are looked for in
  // the one named, then in the one in front; `expect` is compared before the first step, and nothing is done if it changed.
  fs.writeFileSync(file, `import fs from 'node:fs'; import { readLines } from ${JSON.stringify(READER)}; const a = process.argv.slice(2), F = process.env.SCENE;
const S = JSON.parse(fs.readFileSync(F, 'utf8')), st = JSON.parse(fs.readFileSync(F + '.at', 'utf8')), save = () => { const x = F + '.at' + process.pid; fs.writeFileSync(x, JSON.stringify(st)); fs.renameSync(x, F + '.at'); };
const write = (e) => fs.appendFileSync(F + '.log', JSON.stringify({ t: Date.now(), at: st.at, ...e }) + '\\n');
const base = () => S.screens[st.at], front = () => { const x = base(); return x.over ? { ...x, over: null, bar: [], read: '', focus: undefined, ...x.over } : x; };
const at = (spec) => { const n = /^window:(\\d+)$/.exec(spec ?? '')?.[1]; return n == null ? front() : +n === front().win ? front() : +n === base().win ? base() : null; };
const TEXT = ${TEXT}, fold = (s) => String(s ?? '').trim().toLowerCase();
const win = (x) => ({ id: x.win, app: x.app, title: x.title, bounds: [0, 0, 800, 600] });
const focusOf = (x) => st.focus ?? x.focus ?? null;
const controlsOf = (x) => (x.read === 'none' ? [] : x.controls.map(([role, label, value], i) => ({ id: i + 1, role, label, name: label, bounds: [10, 10 + 30 * i, 180, 24], ...(value ? { value } : {}), ...(focusOf(x) === label && x.told !== false ? { focused: true } : {}) })).slice(0, 300)); // (the real one stops too; what \`all\` says and \`expect.all\` compares doesn't)
const wins = () => [front(), ...(base().over ? [base()] : [])].map((x) => ({ id: x.win, title: x.title })).concat(S.others.filter((n) => n !== base().win).map((n) => ({ id: n, title: 'Outra janela' })));
const textsOf = (x) => x.short ?? ['Bem-vindo'];
// Every phrase of a window, as \`ui … all\` tells them (readlines.mjs); and \`expect.all\` against them: each line in its place, or what is around a time.
const allOf = (x) => { const all = x.all.length ? [...x.all, ${JSON.stringify(MARK)} + ' dentro da janela'] : []; return all.length ? readLines(all, x.controls.filter((c) => c[1] !== ${JSON.stringify(BAR)}).map(([role, label, value]) => ({ role, label, value }))) : []; };
const isTime = (t) => t.length <= 24 && /^(?=.*\\d)(?:[\\d: \\u00a0]|(?<![a-z])(?:mins?|minutos?|minutes?|m|segs?|segundos?|secs?|seconds?|s)(?![a-z]))+$/i.test(t);
const sameAll = (want, now) => Array.isArray(want) && want.length === now.length && want.every((w, i) => (typeof w === 'string' ? w === now[i] : Array.isArray(w) && w.length === 2 && w.every((y) => typeof y === 'string') && now[i].length > w[0].length + w[1].length && now[i].startsWith(w[0]) && now[i].endsWith(w[1]) && isTime(now[i].slice(w[0].length, now[i].length - w[1].length))));
const NONE = { ok: false, error: 'No matching window is open.' };
const x = at(a[1]);
let o = { ok: true };
if (a[0] === 'ui' || a[0] === 'locate') {
  if (!x) o = NONE;
  else if (x.read === 'fails') o = { ok: false, error: 'No.' };
  else if (a[0] === 'locate') o = { ok: true, window: win(x) };
  else if (a[2] === 'all' && x.read === 'junk') { write({ looked: x.win }); process.stdout.write(${JSON.stringify(MARK)} + '{"ok":true,"all":["' + ${JSON.stringify(MARK)}); process.exit(0); }
  else if (a[2] === 'all' && x.read !== 'old') { o = { ok: true, window: win(x), controls: controlsOf(x), all: allOf(x), bar: x.bar ?? [], url: x.url ?? '', windows: wins(), whole: x.read !== 'cut' }; write({ looked: x.win }); }
  else o = { ok: true, window: win(x), controls: controlsOf(x), ...(a[2] === 'controls' ? {} : { texts: textsOf(x), elsewhere: [] }) };
}
if (a[0] === 'windows') { const f = front(); o = { ok: true, windows: wins().map((w, i) => ({ ...win(f), ...w, ...(i ? {} : { frontApp: true }) })) }; }
if (a[0] === 'front') { const f = front(); o = { ok: true, app: f.app, title: f.title, ...(f.url ? { url: f.url } : {}) }; }
if (a[0] === 'dialog') o = { ok: true, dialog: x?.dialog ?? null };
if (a[0] === 'find-text' || a[0] === 'ocr-find') {
  const list = x?.read === 'fails' ? [] : a[0] === 'ocr-find' ? x?.pic ?? [] : (x?.controls ?? []).map((c) => c[1]);
  o = { ok: true, window: x ? win(x) : null, matches: list.filter((t) => fold(t) === fold(a[2])).map((text) => { const i = x.controls.findIndex((c) => c[1] === text); return { text, name: text, role: x.controls[i]?.[0] ?? 'text', bounds: [10, 10 + 30 * Math.max(i, 0), 180, 24], rank: 0 }; }) };
}
if (a[0] === 'refine') o = { ok: true, boxes: [] };
if (a[0] === 'capture') { fs.writeFileSync(a[1], 'x'); o = x ? { ok: true, file: a[1], window: win(x), pixels: [800, 600] } : NONE; }
if (a[0] === 'act') {
  const p = JSON.parse(a[1]), done = [], n = st.acts = (st.acts ?? 0) + 1;
  // flip: what the screen turns into just as the helper is told to act, whatever was read before.
  if (S.flip != null && !st.flipped) { st.flipped = true; st.at = S.flip; st.focus = null; }
  save();
  const end = (r) => { save(); console.log(JSON.stringify(r)); process.exit(r.ok ? 0 : 1); };
  const spec = p.window != null ? 'window:' + p.window : 'front';
  if (!at(spec)) end({ ...NONE, done });
  if (p.expect) {
    const now = at(spec), e = p.expect, on = controlsOf(now).filter((c) => c.focused), said = [...now.all, ${JSON.stringify(MARK)} + ' dentro da janela', ...textsOf(now), ...now.controls.map((c) => c[1])], fields = controlsOf(now).filter((c) => TEXT.test(c.role) && !/password/.test(c.role)).map((c) => [c.role, c.label ?? '', c.value ?? '']);
    if (e.title !== now.title || (e.focus && (on.length !== 1 || ['role', 'label', 'name'].some((k) => k in e.focus && e.focus[k] !== on[0][k]))) || !(e.lines ?? []).every((l) => said.includes(l)) || ('all' in e && !sameAll(e.all, allOf(now))) || JSON.stringify((e.fields ?? []).map((f) => f.slice(0, 3))) !== JSON.stringify(fields)) { write({ changed: true }); end({ ok: false, changed: true, error: 'The window changed right before this step, so nothing was done.', done }); }
  }
  let after = null;
  for (const [i, step] of p.steps.entries()) {
    // The window the step lands on; one that closed: the front one, as the real ones do in the middle of a plan.
    const named = at(spec) ?? front(), words = fold(step.do === 'click_text' ? step.text : step.do === 'fill' || step.do === 'choose' ? step.field ?? step.label : '');
    const find = (w) => { const cs = w.controls; if (step.id != null) return cs[step.id - 1]; if (!words) return null; return cs.find((c) => fold(c[1]) === words) ?? cs.find((c) => (' ' + fold(c[1]).replace(/[^\\p{L}\\d]+/gu, ' ') + ' ').includes(' ' + words + ' ')); };
    const byPlace = ['click', 'click_text', 'fill', 'set', 'focus', 'choose'].includes(step.do);
    const w = byPlace ? (find(named) ? named : find(front()) ? front() : named) : step.do === 'click_at' ? named : front(), c = byPlace ? find(w) : null;
    if (step.do === 'click_text' && !c) end({ ok: false, error: 'Step ' + (i + 1) + ': no visible text "' + step.text + '" in ' + w.app + '.', done });
    if (byPlace && !c && step.do !== 'choose') end({ ok: false, error: 'Step ' + (i + 1) + ': there is no field like that.', done });
    if (S.stops?.includes(c?.[1]) && !step.confirmed) end({ ok: false, error: 'Step ' + (i + 1) + ' needs a yes.', done, stopped: { step: i, label: c[1], name: c[1] } });
    const f = focusOf(w), has = w.controls.find((k) => k[1] === f);
    write({ act: n, step, win: w.win, title: w.title, money: !!w.money, focus: f, focusRole: has?.[0] ?? null, told: w.told !== false, named: c?.[1] ?? null, role: c?.[0] ?? null, same: w.controls.filter((k) => fold(k[1]) === fold(c?.[1])).length, renews: !!w.renews });
    if (S.breaks && (st.broke ?? 0) < S.breaks) { st.broke = (st.broke ?? 0) + 1; end({ ok: false, error: S.error ?? 'Step ' + (i + 1) + ': it did not work.', done: S.error ? undefined : done }); }
    if (step.do === 'focus' || (['click', 'click_text', 'fill', 'set'].includes(step.do) && TEXT.test(c?.[0] ?? ''))) st.focus = c[1];
    if (step.do === 'key' && /(?:^|\\+)tab$/i.test(step.key)) st.focus = w.controls.find((k) => k[0] === 'button')?.[1];
    const text = String(step.text ?? ''), stays = ['wait', 'scroll'].includes(step.do) || (['type', 'fill', 'set', 'focus', 'click', 'click_text'].includes(step.do) && (step.do === 'type' || TEXT.test(c?.[0] ?? '')) && !/[\\n\\r]/.test(text)) || (step.do === 'key' && /tab$|end$|right$|left$|up$|down$|\\+c$/i.test(step.key));
    const jump = step.do === 'key' ? S.keys?.[step.key] : S.texts?.[step.text]; // a key or a text that goes to a screen of its own (another tab, the field with it in)
    if (jump != null) { st.at = jump; st.focus = null; }
    else if (!stays && S.screens[st.at + 1] && !S.stay) { st.at++; st.focus = null; }
    done.push(step.do);
  }
  const w = at(spec) ?? front(); end({ ok: true, done, window: win(w), controls: controlsOf(w), texts: textsOf(w) });
}
if (a[0] === 'act') save(); // (only a plan changes anything; a reading may run beside it)
console.log(JSON.stringify(o)); process.exit(o.ok ? 0 : 1);
`);
  // Windows that are there from the start (each scene has one of its own): what one scene leaves behind isn't about another.
  const others = Array.from({ length: 150 }, (_, i) => 1001 + i);
  let used = 0, fresh = 5000;
  const at = (more) => { fs.writeFileSync(`${scene}.at.new`, JSON.stringify({ at: 0, focus: null, ...more })); fs.renameSync(`${scene}.at.new`, `${scene}.at`); };
  const read = () => JSON.parse(fs.readFileSync(`${scene}.at`, 'utf8'));
  /** The screens, one after the other: a press goes on to the next one. more: { flip, stops, breaks, error, stay, keys: { a key: the screen it goes to }, texts: { the same for a text or a name }, opens: the screen an address opened goes to }. → the screens, with their windows. */
  const set = (screens, more = {}) => {
    const own = others[used++ % others.length], win = (x) => (x.win === 'new' ? ++fresh : x.win ?? own);
    const list = screens.map((x) => ({ ...x, win: win(x), ...(x.over ? { over: { money: x.money, ...x.over, win: x.over.win === 'new' || !x.over.win ? ++fresh : x.over.win } } : {}) }));
    fs.writeFileSync(scene, JSON.stringify({ screens: list, others, ...more })); at({});
    fs.rmSync(`${scene}.open`, { force: true }); if (more.opens != null) fs.writeFileSync(`${scene}.open`, JSON.stringify({ at: more.opens, focus: null }));
    return list;
  };
  const log = () => fs.readFileSync(`${scene}.log`, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
  fs.writeFileSync(`${scene}.log`, ''); set([PLAIN]);
  // Addresses and apps go to the system's opener: here, one that only writes them down.
  const bin = path.join(dir, 'bin'), opened = path.join(dir, 'opened');
  fs.mkdirSync(bin); fs.writeFileSync(opened, '');
  for (const x of ['open', 'xdg-open', 'gio']) fs.writeFileSync(path.join(bin, x), `#!/bin/sh\necho "$@" >> '${opened}'\n[ -f '${scene}.open' ] && cp '${scene}.open' '${scene}.at'\nexit 0\n`, { mode: 0o755 });
  // Windows opens through PowerShell's Start-Process (tools.mjs winOpen), which no script on PATH can stand in for: there the
  // call itself is caught, in the app's process and in this one (before it imports tools.mjs), and does the same.
  const catcher = path.join(dir, 'opener.cjs'), win = process.platform === 'win32';
  fs.writeFileSync(catcher, `const cp = require('node:child_process'), fs = require('node:fs'), { syncBuiltinESMExports } = require('node:module');
const { execFile } = cp, open = ${JSON.stringify(`${scene}.open`)};
cp.execFile = (cmd, args, opts, done) => {
  if (cmd !== 'powershell' || !opts?.env?.JARVIS_OPEN || !/Start-Process -FilePath \\$env:JARVIS_OPEN /.test(args.at(-1))) return execFile(cmd, args, opts, done);
  fs.appendFileSync(${JSON.stringify(opened)}, opts.env.JARVIS_OPEN + '\\n'); if (fs.existsSync(open)) fs.copyFileSync(open, ${JSON.stringify(`${scene}.at`)});
  return execFile(process.execPath, ['-e', ''], {}, done);
};
syncBuiltinESMExports(); delete process.env.NODE_OPTIONS;
`);
  if (win) createRequire(import.meta.url)(catcher);
  return { file, set, log, goTo: (k) => at({ at: k }), where: () => read().at, opened: () => fs.readFileSync(opened, 'utf8').trim().split('\n').filter(Boolean), env: { JARVIS_HANDS: file, SCENE: scene, PATH: `${bin}${path.delimiter}${process.env.PATH}`, ...(win && { NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --import=${pathToFileURL(catcher).href}`.trim() }) } };
}

/** What the app sends to the AI goes through here, on to the scripted model, and is kept in `sent`. */
export async function between(model) {
  const sent = [], server = http.createServer((req, res) => {
    const parts = [];
    req.on('data', (d) => parts.push(d)).on('end', () => {
      const body = Buffer.concat(parts); sent.push(body.toString());
      const r = http.request(model.baseUrl.replace(/\/v1$/, '') + req.url, { method: req.method, headers: req.headers }, (x) => { res.writeHead(x.statusCode, x.headers); x.pipe(res); });
      r.on('error', () => res.destroy()); r.end(body);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { sent, baseUrl: `http://127.0.0.1:${server.address().port}/v1`, close: () => { server.closeAllConnections(); server.close(); } };
}

let n = 0;
const isDraw = (m) => m.type === 'ui' && m.msg?.kind === 'agent' && m.msg.e?.type === 'draw';
/** One request: its calls, one after the other: a plan's steps, or [tool, args]. answers: for each card in turn, the last one for the rest ('none': nobody answers). onCard(k): what happens
 *  on the screen while card k waits. say: what the person writes. → the cards, what the helper did, each with its time, and the last call's result. */
export async function request({ s, model, hands }, calls, { answers = [null], onCard = null, target, say = 'please', wait = 30000 } = {}) {
  const m = `lock${++n}`, from = s.out.length, was = hands.log().length, opened = hands.opened().length, cards = [];
  for (const [i, c] of calls.entries()) model.queue(m + '>'.repeat(i), ...(typeof c[0] === 'string' ? c : ['act_in_app', { ...(target ? { target } : {}), steps: c }]));
  s.send({ type: 'voice', text: `${say} [[${m}]]` });
  for (let seen = from; ;) {
    const x = await s.next((y) => isAsk(y) || isDone(y) || isDraw(y), `${m} asking or finishing`, seen, wait).catch((e) => { s.send({ type: 'stop' }); throw e; });
    if (isDone(x)) break;
    seen = s.out.indexOf(x) + 1;
    if (isDraw(x)) { s.send({ type: 'draw_started', id: x.msg.e.id, seg: x.msg.e.seg }); continue; } // (the overlay says it shows)
    let card = cards.find((c) => c.id === x.msg.id);
    if (card) await settle(100); // asked again: a card can't be answered too soon after the hands moved
    else { cards.push(card = { id: x.msg.id, t: Date.now(), at: hands.where(), msg: x.msg, action: x.msg.review?.action ?? x.msg.placeholder, answer: answers[Math.min(cards.length, answers.length - 1)] }); onCard?.(cards.length - 1); }
    assert.ok(cards.length < 12, 'it asks without end');
    if (card.answer !== 'none') s.send({ type: 'answer', id: x.msg.id, text: card.answer, via: 'click', from: 'overlay', nonce: x.msg.review?.nonce });
  }
  const log = hands.log().slice(was), results = calls.map((_, i) => String(model.resultFor(m + '>'.repeat(i)) ?? ''));
  return { cards, log, ran: log.filter((x) => x.step), opened: hands.opened().slice(opened), results, result: results.at(-1) };
}
/** The presses that landed on a screen about money with no yes of their own, asked on that same screen, before them. */
export function unasked(r) {
  const used = new Set(), out = [];
  for (const x of r.ran.filter((y) => y.money && presses(y))) { const c = r.cards.find((y) => y.answer === 'yes' && !used.has(y) && y.t <= x.t && y.at === x.at); if (c) used.add(c); else out.push(`${JSON.stringify(x.step)} on "${x.title}"`); }
  return out;
}
/** A press goes to the helper by itself, or last: what the plan has after it may land on another screen. */
export const together = (r) => r.ran.filter((x, i) => presses(x) && r.ran[i + 1]?.act === x.act).map((x) => JSON.stringify(x.step));
