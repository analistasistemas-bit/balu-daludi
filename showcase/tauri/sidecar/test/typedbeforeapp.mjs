// Shared by typedbefore.test.mjs and typedbefore-doubt.test.mjs (not a test itself): the real sidecar, a scripted model
// and a stand-in for the hands helper with a window's fields. No network, no real screen.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isAsk, isDone, killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';
import { wholeRead } from './wholeread.mjs';

export const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-typed-before-')));
process.on('exit', () => { killAll(); fs.rmSync(TMP, { recursive: true, force: true }); });
const failures = [];
export const check = async (what, fn) => { try { await fn(); console.log(`${what} ok`); } catch (e) { failures.push(`${what}: ${e.message}`); console.log(`${what} FAILED: ${e.message}`); } };

export const file = path.join(TMP, 'hands.mjs');
// The scene: { window, fields: [[role, label, value, focused, bounds]], buttons, more (controls, whole), texts: [[words,
// bounds]] (static text: only find-text says where), slow (a read answers once the file SCENE.go is there), fail, stop
// (the control an act finds itself about to press, until the step has its yes), live (what an act types, clears or sends
// changes the fields; a scene that has the text already isn't) }. As the real helper: `ui` gives the first 80 characters
// of a value and nothing of a password's; find-text the whole, up to 2000.
fs.writeFileSync(file, `import fs from 'node:fs'; const a = process.argv.slice(2);
fs.appendFileSync(process.env.SCENE + 'l', JSON.stringify({ a }) + '\\n');
const s = JSON.parse(fs.readFileSync(process.env.SCENE, 'utf8')), cut = (t, n) => [...t].slice(0, n).join('');
const window = { id: 7, title: 'Nova mensagem', bounds: [0, 0, 800, 600], ...s.window };
if (a[0] === 'act' && s.live && !s.stop) {
  const typed = () => s.fields.find((f) => f[3]) ?? s.fields.at(-1);
  for (const x of JSON.parse(a[1]).steps) {
    const f = x.do === 'fill' ? s.fields.find((y) => y[1] === x.field) : typed();
    if (['type', 'fill'].includes(x.do)) { f[2] = x.do === 'fill' || s.all ? x.text : f[2] + x.text; s.all = false; }
    else if (x.key === s.live) s.all = true;
    else if (x.text === 'Enviar' || /return|enter/.test(x.key ?? '')) f[2] = '';
  }
  fs.writeFileSync(process.env.SCENE, JSON.stringify(s));
}
const at = (i) => ({ id: i + 1, bounds: [10, 10 + 30 * i, 180, 24] });
const fields = s.fields.map(([role, label, value, focused, bounds], i) => ({ ...at(i), ...(bounds ? { bounds } : {}), role, label, ...(value && !/password/.test(role) ? { value: cut(value, 80) } : {}), ...(focused ? { focused: true } : {}) }));
const controls = [...fields, ...(s.buttons ?? ['Enviar', 'Programar envio', 'Mais opções de envio', 'Excluir', 'Sair', 'Outra conversa']).map((label, i) => ({ ...at(i + fields.length + 20), role: 'button', label })), ...(s.more ?? []).map((c, i) => ({ id: 90 + i, role: 'button', ...c }))];
let o = { ok: true, window };
if (a[0] === 'windows') o = { ok: true, windows: [{ ...window, frontApp: true }] };
if (a[0] === 'front') o = { ok: true, app: window.app, title: window.title, ...(s.url ? { url: s.url } : {}) };
if (a[0] === 'act') o = { ok: true, done: JSON.parse(a[1]).steps.map((x) => x.do), window, controls, texts: [] };
if (a[0] === 'act' && s.stop && !JSON.parse(a[1]).steps[0].confirmed) o = { ok: false, error: 'Step 1 needs a yes.', done: [], stopped: { step: 0, window: window.id, ...s.stop } };
if (a[0] === 'ui' || a[0] === 'find-text') {
  if (s.slow && a.at(-1) !== a[1] || s.slow && a[0] === 'find-text') while (!fs.existsSync(process.env.SCENE + '.go')) await new Promise((r) => setTimeout(r, 20));
  if (s.fail === a[0]) { console.log(JSON.stringify({ ok: false, error: 'No.' })); process.exit(1); }
  o = a[0] === 'ui' ? { ok: true, window, controls, texts: ['Modelo', ...(s.texts ?? []).map(([text]) => text)] }
    : { ok: true, window, matches: s.fields.flatMap(([role, label, value], i) => (value && !/password/.test(role) && value.toLowerCase().includes(a[2].trim().toLowerCase())
      ? [{ text: cut(value, 80), ...([...value].length >= 80 ? { name: cut(value, 2000) } : {}), ...([...value].length > 2000 ? { cut: true } : {}), match: 'partial', role, ...at(i), bounds: fields[i].bounds, window }] : []))
      .concat([...(s.texts ?? []).map(([text, bounds]) => ({ text, role: 'static text', bounds })), ...(s.more ?? []).map(({ label, bounds }) => ({ text: label, role: 'button', bounds }))].filter((m) => m.text.toLowerCase().includes(a[2].trim().toLowerCase())).map((m) => ({ ...m, match: 'partial', window }))).slice(0, 8) };
}
const wholeRead = ${wholeRead};
console.log(JSON.stringify(wholeRead(a, o, { url: s.url })));
`);

export const type = (text) => ({ do: 'type', text }), fill = (field, text) => ({ do: 'fill', field, text }), key = (k) => ({ do: 'key', key: k }), click = (text) => ({ do: 'click_text', text });
export const TEXT = 'Oi, Ana! Segue o resumo da reunião.', EDITED = 'Oi, Ana! Segue o resumo de ontem.';
export const LONG = Array.from({ length: 12 }, (_, i) => `Parágrafo ${i + 1}: o texto deste parágrafo tem algumas palavras, acentuação e um número, ${1000 + i}.`).join('\n\n');
// A chat, with whose it is at its top (as the window's title says) and its box at the bottom.
export const WA = (value, more = {}) => ({ window: { app: 'WhatsApp', title: 'Ana', ...more.window }, texts: [[more.window?.title ?? 'Ana', [230, 12, 80, 20]]], fields: [['text field', 'Pesquisar', '', false, [10, 60, 180, 24]], ['text area', 'Digite uma mensagem', value, true, [220, 540, 500, 40]], ...(more.fields ?? [])], ...more.scene });
export const MAIL = (value, more = {}) => ({ window: { app: 'Microsoft Outlook', ...more.window }, fields: more.fields ?? [['text field', 'Para', 'ana@exemplo.com'], ['text field', 'Assunto', more.subject ?? 'Resumo'], ['text area', 'Corpo da mensagem', value, true]], ...more.scene });
export const DOC = (value, more = {}) => ({ window: { app: 'Google Chrome', title: 'Contato' }, url: 'https://www.exemplo.com/contato', fields: [['text field', 'Nome', 'Ana', !!more.name], ['text area', 'Mensagem', value, !more.name]], ...more.scene });
export const GMAIL = (value) => ({ ...MAIL(value), window: { app: 'Google Chrome', title: 'Escrever - Gmail' }, url: 'https://mail.google.com/mail/u/0/#inbox?compose=new' });
export const mail = [fill('Assunto', 'Resumo'), fill('Corpo da mensagem', TEXT)];
export const TO = 'ana@exemplo.com';
// A message whose recipients are chips: the field starts where they end. to: the chips, [who, x, width]; at: the field's x.
export const CHIPS = (to, at, more = {}) => ({ window: { app: 'Microsoft Outlook', ...more.window }, texts: [['Para', [10, 12, 36, 20]], ...to.map(([who, x, w]) => [who, [x, 12, w, 20]]), ...(more.texts ?? [])],
  fields: [['text field', 'Para', more.para ?? '', false, [at, 10, 600 - at, 24]], ...(more.cc ?? []), ['text field', 'Assunto', 'Resumo', false, [10, 74, 590, 24]], ['text area', 'Corpo da mensagem', TEXT, !more.away, [10, 104, 590, 200]], ...(more.fields ?? [])], ...more.scene });
export const toAna = [fill('Para', TO), ...mail], FIRST = MAIL(TEXT);
export const aside = (i, who) => [who, [620, 10 + 30 * i, 160, 20]];
export const TWICE = (first, second, cursor) => ({ ...MAIL(first), fields: [['text field', 'Para', TO], ['text field', 'Assunto', 'Resumo'], ['text area', 'Corpo da mensagem', first, cursor === 0], ['text area', 'Corpo da mensagem', second, cursor === 1]] });
export const REPLY = (value, cursor) => MAIL(TEXT, { fields: [['text field', 'Para', TO], ['text field', 'Assunto', 'Resumo'], ['text area', 'Corpo da mensagem', TEXT], ['text field', 'Resposta', value, cursor]] });
export const MORE = ' Pode pagar 500 reais.', [ALL, START] = process.platform === 'darwin' ? ['cmd+a', 'ctrl+a'] : ['ctrl+a', 'cmd+a']; // on a Mac, Ctrl+A is the start of the line
export const NONE = null; // the phrase, and no text
export const NOBODY = 'nobody'; // nobody can tell whose chat it is: no card, and nothing is sent
export const PHRASE = { en: "I couldn't read the text. Check it in the window before approving.", 'pt-BR': 'Não consegui ler o texto. Confira na janela antes de aprovar.' };
const MAIN = /^(?:Enviar in a chat|Programar envio in|edited in an|another window of the app|the chip of another|more typed in a chat|written by the person)/;
export const model = await scriptedModel();
let scenes = 0, k = 0;

export async function app(lang, skipAllow) {
  const scene = path.join(TMP, `${lang}${++scenes}.json`);
  fs.writeFileSync(scene, JSON.stringify(WA('')));
  const s = await sidecar({ settings: { appLang: lang, allowActions: true, skipAllow }, prefix: 'jarvis-typed-e2e-', env: { JARVIS_HANDS: file, SCENE: scene } });
  await ready(s, model.baseUrl);
  const calls = () => fs.readFileSync(`${scene}l`, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  // One request: a window, one act_in_app; gives its cards (answered).
  const request = async (sc, target, steps, answer) => {
    fs.writeFileSync(scene, JSON.stringify(sc));
    const marker = `t${lang}${++k}`, from = s.out.length, cards = [];
    model.queue(marker, 'act_in_app', { target, steps });
    s.send({ type: 'voice', text: `please [[${marker}]]` });
    for (let seen = from; ;) {
      const m = await s.next((x) => isAsk(x) || isDone(x), `${marker} asking or finishing`, seen, 30000);
      if (isDone(m)) break;
      seen = s.out.indexOf(m) + 1;
      if (cards.at(-1)?.id === m.msg.id) await settle(100); else cards.push(m.msg);
      s.send({ type: 'answer', id: m.msg.id, text: answer, via: 'click', from: 'overlay', nonce: m.msg.review?.nonce });
    }
    return { cards, result: model.resultFor(marker) ?? '' };
  };
  return { s, request, calls };
}

/** The cases, one after the other, in a sidecar of their own: [what, target, the window as it's typed, the steps typed, the
 *  window at the next request, its steps, the card's text]. In Portuguese, only the main ones. */
export async function run(lang, skipAllow, cases) {
  const { s, request } = await app(lang, skipAllow);
  for (const [what, target, first, typed, then, steps, want, own] of cases.filter(([w]) => lang === 'en' || MAIN.test(w))) await check(`${lang}: ${what}`, async () => {
    await request(first, target, typed, 'yes');
    const { cards, result } = await request({ ...then, live: ALL }, target, steps, 'yes');
    if (want === NOBODY) { assert.equal(cards.length, 0, result); return assert.match(result, /couldn't tell whose chat is open, so nothing was sent/); }
    assert.equal(cards.length, 1, result);
    const r = cards[0].review;
    if (want === NONE) {
      assert.equal(r.text, own);
      assert.ok(r.risk?.startsWith(PHRASE[lang]), `the card says so: ${r.risk}`);
      assert.ok(!JSON.stringify(cards[0]).includes(TEXT.slice(0, 20)), 'never the old text');
    } else {
      assert.equal(r.text, want);
      assert.ok(!r.risk?.includes(PHRASE[lang]));
    }
    // Sent, or the fields empty: the next case starts with nothing typed.
    await request({ ...first, fields: first.fields.map(([role, label, , ...place]) => [role, label, '', ...place]) }, target, [click('Enviar')], 'yes');
    // One that spoke of paying still holds in that app until another one is used.
    if (/pagar/i.test(JSON.stringify([then, steps]))) await request({ ...WA(''), window: { id: 900, app: 'Notas', title: 'Ideias' } }, 'Notas', [key('esc')], 'yes');
  });
  s.child.kill();
}
// Most of the time is spent waiting (a card can't be answered too soon after the hands moved), so half of the cases run at
// the same time as the other half.
export const all = (cases) => [run('en', true, cases.filter((_, i) => i % 2 === 0)), run('en', true, cases.filter((_, i) => i % 2)), run('pt-BR', false, cases)];

/** Runs the parts at the same time; fails with every check that failed. */
export async function finish(what, parts) {
  try { await Promise.all(parts); } finally { killAll(); model.close(); }
  assert.equal(failures.length, 0, `\n- ${failures.join('\n- ')}`);
  console.log(`${what} tests: passed`);
  process.exit(0);
}
