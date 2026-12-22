// Shared by reread.test.mjs and reread-open.test.mjs (not a test itself): the real sidecar, a scripted model and a
// stand-in for the hands helper with chats and messages of its own, which types, opens and sends as the real one does.
// Its log tells that nothing was sent before a yes. No network, no real screen.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isAsk, isDone, killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-reread-')));
process.on('exit', () => { killAll(); fs.rmSync(TMP, { recursive: true, force: true }); });

const file = path.join(TMP, 'hands.mjs');
// The scene: { mail, open (which chat or message), chats: { name: { text, to, title, lines, id } }, untitled (the window's
// title has no name), header (the chat's name is in the window), fail (what can't be read), stop (the control a click finds
// itself about to press) }. A line break typed sends, as Return does. The log has each call, and what was sent.
fs.writeFileSync(file, `import fs from 'node:fs'; const a = process.argv.slice(2), S = process.env.SCENE;
const s = JSON.parse(fs.readFileSync(S, 'utf8')), log = (o) => fs.appendFileSync(S + 'l', JSON.stringify(o) + '\\n');
const now = () => s.chats[s.open], cut = (t) => [...t].slice(0, 80).join('');
const window = () => ({ id: now().id ?? 7, app: s.mail ? 'Microsoft Outlook' : 'WhatsApp', title: now().title ?? (s.untitled ? 'WhatsApp' : s.open), bounds: [0, 0, 800, 600] });
const all = () => { const c = now(), b = s.mail
  ? [['text field', 'Para', c.to, [60, 60, 540, 24]], ['text field', 'Assunto', 'Resumo', [60, 90, 540, 24]], ['text area', 'Corpo da mensagem', c.text, [10, 120, 590, 200], !s.away]]
  : [['text field', 'Pesquisar', '', [10, 40, 180, 24]], ['text area', 'Digite uma mensagem', c.text, [210, 560, 400, 30], !s.away]];
  return [...b.map(([role, label, value, bounds, focused], i) => ({ id: i + 1, role, label, bounds, ...(value ? { value } : {}), ...(focused ? { focused } : {}) })),
    ...['Enviar', 'Pronto', ...Object.keys(s.chats)].map((label, i) => ({ id: 20 + i, role: 'button', label, bounds: [620, 40 + 30 * i, 160, 24] }))]; };
const controls = () => all().map((c) => (c.value ? { ...c, value: cut(c.value) } : c));
const words = s.mail ? [{ text: 'Para', role: 'static text', bounds: [10, 62, 40, 20] }] : s.header ? [{ text: s.open, role: 'static text', bounds: [220, 20, 60, 20] }] : [];
const texts = () => ['Conversas', ...(s.header ? [s.open] : []), ...(now().lines ?? [])];
let o;
log({ a });
if (s.fail?.includes(a[0])) { console.log(JSON.stringify({ ok: false, error: 'No.' })); process.exit(1); }
if (a[0] === 'act') {
  const { steps } = JSON.parse(a[1]), done = [], send = () => { log({ sent: [s.open, now().text] }); now().text = ''; };
  let stopped = null;
  for (const [i, x] of steps.entries()) {
    if (x.text === 'Pronto' && !x.confirmed) { stopped = { step: i, window: window().id, label: 'Enviar' }; break; }
    if (x.do === 'type' || x.do === 'fill') { const lines = x.text.split('\\n'); if (x.do === 'fill') now().text = ''; lines.forEach((t, j) => { now().text += t; if (j < lines.length - 1) send(); }); }
    else if (['Enviar', 'Pronto'].includes(x.text) || /return|enter/.test(x.key ?? '')) send();
    else if (s.chats[x.text]) s.open = x.text;
    done.push(x.do);
  }
  fs.writeFileSync(S, JSON.stringify(s));
  o = stopped ? { ok: false, error: 'Step ' + (stopped.step + 1) + ' needs a yes.', done, stopped } : { ok: true, done, window: window(), controls: controls(), texts: texts() };
} else if (a[0] === 'ui') o = { ok: true, window: window(), controls: controls(), texts: texts() };
else if (a[0] === 'find-text') o = { ok: true, window: window(), matches: [...all().filter((c) => c.value).map((c) => ({ text: cut(c.value), name: c.value, role: c.role, bounds: c.bounds })),
  ...words].filter((m) => (m.name ?? m.text).toLowerCase().includes(a[2].toLowerCase())) };
// Balu's own window is in front once a card is up: everything is read in the window the card is about.
else if (a[0] === 'windows') o = { ok: true, windows: [{ id: 1, app: 'Balu', title: 'Balu', frontApp: true }, window()] };
else if (a[0] === 'front') o = { ok: true, app: 'Balu', title: 'Balu' };
else o = { ok: true, window: window() };
console.log(JSON.stringify(o));
`);

export const type = (text) => ({ do: 'type', text }), key = (k) => ({ do: 'key', key: k }), click = (text) => ({ do: 'click_text', text });
export const LEFT = 'Rascunho guardado. ', NEW = 'Segue o resumo de hoje.', OTHER = 'Texto de outra conversa.';
const WORDS = {
  en: { unread: "I couldn't read the text. Check it in the window before approving.", left: 'The text stayed there as a draft, not sent.', three: "I asked 3 times and couldn't confirm the chat and the text, so I didn't send it." },
  'pt-BR': { unread: 'Não consegui ler o texto. Confira na janela antes de aprovar.', left: 'O texto ficou lá como rascunho, sem enviar.', three: 'Perguntei 3 vezes e não consegui confirmar a conversa e o texto, então não enviei.' },
};
const failures = [], model = await scriptedModel();
let k = 0;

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
    fs.writeFileSync(S, JSON.stringify(scene)); fs.writeFileSync(`${S}l`, '');
    const marker = `r${++k}`, from = s.out.length, cards = [];
    const plans = Array.isArray(steps[0]) ? steps : [steps];
    model.queue(marker, 'act_in_app', plans.map((p) => ({ target: scene.mail ? 'Microsoft Outlook' : 'WhatsApp', steps: p })));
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
    const calls = fs.readFileSync(`${S}l`, 'utf8').trim().split('\n').map((l) => JSON.parse(l)), out = s.out.slice(from).map((m) => m.msg);
    // Every send has a yes of its own before it.
    const yes = new Set();
    let sends = 0;
    for (const c of calls) { if (c.said === 'yes') yes.add(c.id); if (c.sent) assert.ok(++sends <= yes.size, `sent with no yes: ${JSON.stringify(calls)}`); }
    const { chats: now } = read();
    return {
      cards: cards.map((c) => ({ app: c.review.app, text: c.review.text, unread: !!c.review.risk?.includes(WORDS[lang].unread) })), sent: calls.filter((c) => c.sent).map((c) => c.sent), calls,
      acts: calls.flatMap((c) => (c.a?.[0] === 'act' ? [JSON.parse(c.a[1]).steps.map((x) => x.text ?? x.key).join('|')] : c.said ? [`(${c.said})`] : [])).filter((x, i, all) => x !== all[i - 1]),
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
