// Shared by reread.test.mjs and reread-open.test.mjs (not a test itself): the real sidecar, a scripted model and a
// stand-in for the hands helper with chats and messages of its own, which types, opens and sends as the real one does.
// Its log tells that nothing was sent before a yes. No network, no real screen.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isAsk, isDone, killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';
import { wholeRead } from './wholeread.mjs';

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-reread-')));
process.on('exit', () => { killAll(); fs.rmSync(TMP, { recursive: true, force: true }); });

const file = path.join(TMP, 'hands.mjs');
// The scene: { mail, open (which chat or message), chats: { key: { name (the key, when it has none), text, to, title, lines,
// id } }, untitled (the window's title has no name), header (the chat's name is at the top of the window, as in any chat whose name
// is in the title too; false: it isn't; a text: that one instead), extra (more texts at the top), sidebar (the list of chats is plain text, not buttons), hide (no list), fail (what
// can't be read), sel (all the text is selected), second ({ label, text, focused }: another field), box (the message
// field's label), half (typing stops after this many letters, with an error), tail (this many times, typing or filling leaves
// only the last letter, with the Mac helper's error, as Chrome did), delay (ms, for ui and find-text), at (what changes
// by itself: { call, n, open (which one opens), set: { key: what changes in it } }, before the n-th such call), app (the app's
// name), rows ({ key: how the list shows it }), tops ([text, y]: texts at the top), stuck (this many clicks on a name do nothing), clip (what Paste puts there), mute (the fields aren't told at all), old (a
// helper that has no field-text, nor looks again by itself before a step: act's expect) }. A chat may also be hidden (its row
// is scrolled out of sight) or unread (the helper can't tell what its box has; blind: nor says so).
// A line break typed sends, as Return does. The log has each call, and what was sent.
fs.writeFileSync(file, `import fs from 'node:fs'; const a = process.argv.slice(2), S = process.env.SCENE;
const load = () => JSON.parse(fs.readFileSync(S, 'utf8')), log = (o) => fs.appendFileSync(S + 'l', JSON.stringify(o) + '\\n'), save = () => { fs.writeFileSync(S + process.pid, JSON.stringify(s)); fs.renameSync(S + process.pid, S); };
let s = load();
log({ a, t: Date.now() });
if (s.delay && ['ui', 'find-text'].includes(a[0])) await new Promise((r) => setTimeout(r, s.delay));
// The app looks several times at once: one at a time here, each from what the last one left, or a change is undone by another.
if (s.at?.length) { const L = S + 'k', end = Date.now() + 5000; for (;;) { try { fs.mkdirSync(L); break; } catch { if (Date.now() > end) break; await new Promise((r) => setTimeout(r, 3)); } }
  s = load(); for (const x of s.at) if (x.call === a[0] && --x.n === 0) { if (x.open) s.open = x.open; for (const [c, v] of Object.entries(x.set ?? {})) Object.assign(s.chats[c], v); } save(); fs.rmSync(L, { recursive: true, force: true }); }
const now = () => s.chats[s.open], cut = (t, n = 80) => [...t].slice(0, n).join(''), named = (k) => s.chats[k].name ?? k;
const window = () => ({ id: now().id ?? 7, app: s.app ?? (s.mail ? 'Microsoft Outlook' : 'WhatsApp'), title: now().title ?? (s.untitled ? 'WhatsApp' : named(s.open)), bounds: [0, 0, 800, 600] });
const list = s.hide ? [] : Object.keys(s.chats).map((k, i) => ({ label: s.rows?.[k] ?? named(k), bounds: s.mail ? [620, 100 + 30 * i, 160, 24] : [10, (s.chats[k].hidden ? 900 : 90) + 30 * i, 180, 24], ...(s.chats[k].hidden ? { offscreen: true } : {}) }));
const all = () => { const c = now(), b = s.mail
  ? [...(s.noTo ? [] : [['text field', 'Para', c.to, [60, 60, 540, 24]]]), ['text field', 'Assunto', c.subject ?? 'Resumo', [60, 90, 540, 24]], ['text area', 'Corpo da mensagem', c.text, [10, 120, 590, 200], !s.away]]
  : [['text field', 'Pesquisar', '', [10, 40, 180, 24]], ['text area', s.box ?? 'Digite uma mensagem', c.text, [210, 560, 400, 30], !s.away && !s.second?.focused], ...(s.second ? [['text area', s.second.label, s.second.text, [210, 400, 400, 30], s.second.focused]] : [])];
  return [...(s.mute ? [] : b).map(([role, label, value, bounds, focused], i) => ({ id: i + 1, role, label, bounds, ...(value && !(c.unread && value === c.text) ? { value } : {}), ...(c.unread && value === c.text && !c.blind ? { unread: true } : {}), ...(focused ? { focused } : {}) })),
    ...['Enviar', 'Pronto'].map((label, i) => ({ label, bounds: [620, 40 + 30 * i, 160, 24] })).concat(s.sidebar ? [] : list).map((c, i) => ({ id: 20 + i, role: 'button', ...c }))]; };
const controls = () => all().map((c) => (c.value ? { ...c, value: cut(c.value) } : c));
// Plain texts, from the top down.
const top = s.header ?? !(s.mail || s.untitled);
const words = () => [...(s.sidebar ? list.map((x) => [x.label, x.bounds, x.offscreen]) : []), ...(s.mail ? [['Para', [10, 62, 40, 20]]] : [['Conversas', [10, 10, 80, 20]]]),
  ...(top ? [[top === true ? named(s.open) : top, [220, 20, 60, 20]]] : []), ...(s.tops ?? []).map(([t, y]) => [t, [220, y, 200, 16]]), ...(s.extra ?? []).map((t, i) => [t, [300 + 90 * i, 20, 80, 20]]),
  ...(now().lines ?? []).map((t, i) => [t, [s.mail ? 10 : 220, (s.mail ? 330 : 100) + 30 * i, 300, 20]])].map(([text, bounds, offscreen]) => ({ text, role: 'static text', bounds, ...(offscreen ? { offscreen } : {}) })).sort((x, y) => x.bounds[1] - y.bounds[1] || x.bounds[0] - y.bounds[0]);
const texts = (off = false) => [...new Set(words().filter((x) => !!x.offscreen === off).map((x) => cut(x.text, 160)))];
const FIELD = /field|area/, sum = (t) => { let h = 0x811c9dc5; for (const b of Buffer.from(t)) h = Math.imul(h ^ b, 0x01000193) >>> 0; return h; };
let o;
if (s.fail?.includes(a[0])) { console.log(JSON.stringify({ ok: false, error: 'No.' })); process.exit(1); }
if (a[0] === 'act') {
  const { steps, expect } = JSON.parse(a[1]), done = [], box = () => (s.second?.focused ? s.second : now());
  const send = (x) => { const by = x.do === 'click_text' ? now() : box(); log({ sent: [by === s.second ? s.second.label : s.open, by.text] }); by.text = ''; s.sel = false; };
  let stopped = null;
  if (expect && !s.old) {
    const at = controls().filter((c) => FIELD.test(c.role)), whole = all().filter((c) => FIELD.test(c.role));
    if (window().title !== expect.title || at.length !== expect.fields.length || at.some((c, i) => { const [role, label, value, h] = expect.fields[i]; return role !== c.role || label !== c.label || value !== (c.value ?? '') || (h != null && h !== sum(whole[i].value ?? '')); }) || !expect.lines.every((l) => texts().includes(l) || texts(true).includes(l))) {
      log({ changed: true });
      console.log(JSON.stringify({ ok: false, changed: true, error: 'The window changed before the first step, so nothing was done.', done })); process.exit(1);
    }
  }
  for (const [i, x] of steps.entries()) {
    const key = x.do === 'key' ? x.key.toLowerCase() : '';
    if (s.half != null && x.do === 'type') { box().text += x.text.slice(0, s.half); save(); console.log(JSON.stringify({ ok: false, error: 'Typing stopped.', done })); process.exit(1); }
    if (s.tail > 0 && ['type', 'fill'].includes(x.do)) { s.tail--; box().text = x.text.slice(-1); save(); console.log(JSON.stringify({ ok: false, error: 'Step ' + (i + 1) + ': typed into "Digite uma mensagem" but it shows "' + box().text + '".', done })); process.exit(1); }
    if (x.text === 'Pronto' && x.do === 'click_text' && !x.confirmed) { stopped = { step: i, window: window().id, label: 'Enviar' }; break; }
    if (/^(ctrl|cmd)\\+a$|shift\\+/.test(key)) s.sel = true;
    else if (/^(end|home|left|right|cmd\\+(left|right))$/.test(key)) s.sel = false;
    else if (/^(ctrl|cmd)\\+x$/.test(key)) { if (s.sel) box().text = ''; s.sel = false; }
    else if (/^(backspace|delete)$/.test(key)) { box().text = s.sel ? '' : box().text.slice(0, -1); s.sel = false; }
    else if (['type', 'fill', 'set'].includes(x.do)) { const to = x.do === 'fill' && s.mail && /para/i.test(x.field) ? null : x.do === 'type' ? box() : now(); if (!to) now().to = x.text; else { if (x.do !== 'type' || s.sel) to.text = ''; s.sel = false; x.text.split('\\n').forEach((t, j, l) => { to.text += t; if (j < l.length - 1 && !s.mail) send(x); else if (j < l.length - 1) to.text += '\\n'; }); } }
    else if (['Enviar', 'Pronto'].includes(x.text) || /return|enter/.test(key) || x.do === 'click_at') send(x);
    else if (/^(Selecionar tudo|Select All)$/.test(x.text)) s.sel = true;
    else if (/^(Recortar|Cut)$/.test(x.text)) { if (s.sel) box().text = ''; s.sel = false; }
    else if (/^(Colar|Paste)/.test(x.text)) { if (s.sel) box().text = ''; box().text += s.clip ?? ''; s.sel = false; }
    else if (/^(Editar|Edit)$/.test(x.text));
    else { const k = Object.keys(s.chats).find((k) => named(k) === x.text); if (s.stuck) s.stuck--; else if (k) s.open = k; }
    done.push(x.do);
  }
  save();
  o = stopped ? { ok: false, error: 'Step ' + (stopped.step + 1) + ' needs a yes.', done, stopped } : { ok: true, done, window: window(), controls: controls(), texts: texts() };
} else if (a[0] === 'ui') o = { ok: true, window: window(), ...(a.includes('controls') ? { controls: controls() } : { controls: controls(), texts: texts(), ...(texts(true).length ? { elsewhere: texts(true) } : {}) }) };
else if (a[0] === 'find-text') { const q = a[2].toLowerCase(), its = [...all().map((c) => ({ said: c.value ?? c.label, role: c.role, bounds: c.bounds, offscreen: c.offscreen })), ...words().map((x) => ({ said: x.text, ...x }))].filter((m) => m.said.toLowerCase().includes(q) && (!m.offscreen || a[3] === 'off'));
  o = { ok: true, window: window(), matches: its.sort((x, y) => !!x.offscreen - !!y.offscreen || (y.said.toLowerCase() === q) - (x.said.toLowerCase() === q)).slice(0, 8).map((m) => ({ text: cut(m.said), name: cut(m.said, 2000), ...([...m.said].length > 2000 ? { cut: true } : {}), role: m.role, bounds: m.bounds, ...(m.offscreen ? { offscreen: true } : {}) })) }; }
else if (a[0] === 'field-text' && !s.old) { const c = all().find((c) => FIELD.test(c.role) && String(c.bounds) === a[2]); o = c ? { ok: true, window: window(), text: c.value ?? '' } : { ok: false, error: 'No field there.' }; }
// Balu's own window is in front once a card is up: everything is read in the window the card is about.
else if (a[0] === 'windows') o = { ok: true, windows: [{ id: 1, app: 'Balu', title: 'Balu', frontApp: true }, window()] };
else if (a[0] === 'front') o = { ok: true, app: 'Balu', title: 'Balu' };
else o = { ok: true, window: window() };
const wholeRead = ${wholeRead};
console.log(JSON.stringify(wholeRead(a, o)));
`);

export const type = (text) => ({ do: 'type', text }), key = (k) => ({ do: 'key', key: k }), click = (text) => ({ do: 'click_text', text });
// Select all and cut, by the keys of the system the test runs on: on a Mac, Ctrl+A is the start of the line and Ctrl+X nothing.
const CMD = process.platform === 'darwin' ? 'cmd' : 'ctrl';
export const ALL = key(`${CMD}+a`), CUT = key(`${CMD}+x`);
export const LEFT = 'Rascunho guardado. ', NEW = 'Segue o resumo de hoje.', OTHER = 'Texto de outra conversa.';
const WORDS = {
  en: { unread: "I couldn't read the text. Check it in the window before approving.", left: 'The text stayed there as a draft, not sent.', field: "I couldn't read the field.", none: 'Nothing was written.', lost: "I didn't send it. Check whether the text is still in the window.", first: "The message before this one was sent. This one wasn't.", noName: "I couldn't tell whose chat this is", three: "I asked 3 times and couldn't confirm the chat and the text, so I didn't send it.", changed: "The chat or the text changed right before sending, so I didn't send it." },
  'pt-BR': { unread: 'Não consegui ler o texto. Confira na janela antes de aprovar.', left: 'O texto ficou lá como rascunho, sem enviar.', field: 'Não consegui ler o campo.', none: 'Nada foi escrito.', lost: 'Não enviei. Confira se o texto ainda está na janela.', first: 'A mensagem anterior foi enviada. Esta não.', noName: 'Não confirmei de quem é esta conversa', three: 'Perguntei 3 vezes e não consegui confirmar a conversa e o texto, então não enviei.', changed: 'A conversa ou o texto mudou logo antes do envio, então não enviei.' },
};
const failures = [], model = await scriptedModel();
let k = 0;

/** One of a chat app's windows with these chats, the first one open. */
export const two = (a, b, more = {}) => ({ open: 'A', chats: { A: { text: '', ...a }, B: { text: '', ...b } }, ...more });
export const swap = (x) => { x.open = 'B'; };
/** A chat app or an e-mail app with Ana open, Bia (with a text left in it, or none) and Caio. */
export const chats = (left = '', more = {}) => ({ open: 'Ana', chats: { Ana: { text: '' }, Bia: { text: left }, Caio: { text: OTHER } }, ...more });
export const mails = (left = '', more = {}) => ({ mail: true, ...chats(left), chats: { Ana: { to: 'ana@exemplo.com', text: '', id: 11 }, Bia: { to: 'bia@exemplo.com', text: left, id: 12 }, Caio: { to: 'caio@exemplo.com', text: OTHER, id: 13 } }, ...more });

export async function app(lang, skipAllow, env = {}) {
  const S = path.join(TMP, `${++k}.json`), s = await sidecar({ settings: { appLang: lang, allowActions: true, skipAllow }, prefix: 'jarvis-reread-home-', env: { JARVIS_HANDS: file, SCENE: S, ...env } });
  await ready(s, model.baseUrl);
  s.send({ type: 'panel_open' });
  const read = () => JSON.parse(fs.readFileSync(S, 'utf8')), log = (o) => fs.appendFileSync(`${S}l`, `${JSON.stringify(o)}\n`);
  /** One act_in_app, or several in the same answer of the model (steps: a list for each). answers: for each card, what changes in the window while it's up, then 'yes', 'no', 'esc', 'stop' or null (no answer). */
  const request = async (scene, steps, answers) => {
    if (scene) fs.writeFileSync(S, JSON.stringify(scene)); else scene = read(); // none: the windows as they were left
    fs.writeFileSync(`${S}l`, '');
    const marker = `r${++k}`, from = s.out.length, cards = [];
    const plans = Array.isArray(steps[0]) ? steps : [steps];
    model.queue(marker, 'act_in_app', plans.map((p) => ({ target: scene.app ?? (scene.mail ? 'Microsoft Outlook' : 'WhatsApp'), steps: p })));
    s.send({ type: 'voice', text: `please [[${marker}]]` });
    for (let seen = from, say; ;) {
      const m = await s.next((x) => isAsk(x) || isDone(x) || (say === 'stop' && x.msg?.kind === 'stopped'), `${marker} asking or finishing`, seen, 60000);
      if (!isAsk(m)) break;
      seen = s.out.indexOf(m) + 1;
      if (cards.at(-1)?.id === m.msg.id) await settle(100); // put back: answered too soon after the hands moved
      else {
        cards.push(m.msg);
        const answer = answers[cards.length - 1] ?? 'no', [change, last] = Array.isArray(answer) ? answer : [null, answer];
        if (change) { const x = read(); change(x); fs.writeFileSync(S, JSON.stringify(x)); }
        say = last;
      }
      log({ said: say, id: m.msg.id });
      if (say === 'stop') s.send({ type: 'stop_all', via: 'esc2' });
      else if (say !== 'timeout') s.send({ type: 'answer', id: m.msg.id, text: say === 'yes' ? 'yes' : null, via: say === 'esc' ? 'esc' : 'click', from: 'overlay', nonce: m.msg.review?.nonce });
    }
    // (None at all: refused before any look at the window.)
    const calls = fs.readFileSync(`${S}l`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)), out = s.out.slice(from).map((m) => m.msg);
    // Every send has a yes of its own before it.
    const yes = new Set();
    let sends = 0;
    for (const c of calls) { if (c.said === 'yes') yes.add(c.id); if (c.sent) assert.ok(++sends <= yes.size, `sent with no yes: ${JSON.stringify(calls)}`); }
    const { chats: now } = read();
    return {
      cards: cards.map((c) => ({ app: c.review.app, text: c.review.text, unread: !!c.review.risk?.includes(WORDS[lang].unread), ...(c.review.draft ? { draft: c.review.draft } : {}), ...(c.review.risk?.includes(WORDS[lang].field) ? { field: true } : {}) })), full: cards.map((c) => c.review), sent: calls.filter((c) => c.sent).map((c) => c.sent), calls,
      // (The key that puts the cursor at the end, before a text is added to another, isn't in the plan.)
      acts: calls.flatMap((c) => (c.a?.[0] === 'act' ? [JSON.parse(c.a[1]).steps.map((x) => x.text ?? x.key).filter((x) => !['end', 'cmd+right'].includes(x)).join('|')] : c.said ? [`(${c.said})`] : [])).filter((x, i, all) => x && x !== all[i - 1]),
      left: Object.fromEntries(Object.entries(now).map(([n, c]) => [n, c.text])), result: plans.map((_, i) => model.resultFor(i ? `${marker}.${i + 1}` : marker) ?? '').join('\n'),
      said: out.filter((m) => m?.kind === 'say').map((m) => m.text), reason: out.findLast((m) => m?.kind === 'chat_add' && m.item?.role === 'action')?.item.action.reason ?? out.findLast((m) => m?.action?.reason)?.action.reason,
    };
  };
  return { s, request, w: WORDS[lang] };
}
export const check = async (what, fn) => { try { await fn(); console.log(`${what} ok`); } catch (e) { failures.push(`${what}: ${e.message}`); console.log(`${what} FAILED: ${e.message}`); } };

// [what, the windows, the send, the card's app and text for one of them with a text]
export const KINDS = [
  ['chat, Enviar', chats, click('Enviar'), (who, text, app = `WhatsApp — ${who}`) => ({ app, text, unread: false })],
  ['chat, Return', chats, key('return'), (who, text, app = `WhatsApp — ${who}`) => ({ app, text, unread: false })],
  ['e-mail, Enviar', mails, click('Enviar'), (who, text, app = `Microsoft Outlook — ${who}`) => ({ app, text: `${who.toLowerCase()}@exemplo.com\nResumo\n${text}`, unread: false })],
  ['e-mail, Ctrl+Enter', mails, key('ctrl+enter'), (who, text, app = `Microsoft Outlook — ${who}`) => ({ app, text: `${who.toLowerCase()}@exemplo.com\nResumo\n${text}`, unread: false })],
];
export const name = (s) => s.text ?? s.key;

/** Runs the parts at the same time (a sidecar each); fails with every check that failed. */
export async function run(what, parts) {
  try { await Promise.all(parts); } finally { killAll(); model.close(); }
  assert.equal(failures.length, 0, `\n- ${failures.join('\n- ')}`);
  console.log(`${what} tests: passed`);
}
