// The card of a Send shows the text only as that window has it now, and to whom (typedbefore.mjs): what was typed or what
// the person made of it, whole; in any doubt the card says the text couldn't be read, and never shows the old one. End to end: the real sidecar, a scripted model and a stand-in for the hands helper with a window's fields.
// No network, no real screen. Run: JARVIS_LANG=en node test/typedbefore.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readTyped } from '../typedbefore.mjs';
import { isAsk, isDone, killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-typed-before-')));
process.on('exit', () => { killAll(); fs.rmSync(TMP, { recursive: true, force: true }); });
const failures = [];
const check = async (what, fn) => { try { await fn(); console.log(`${what} ok`); } catch (e) { failures.push(`${what}: ${e.message}`); console.log(`${what} FAILED: ${e.message}`); } };

const file = path.join(TMP, 'hands.mjs');
// The scene: { window, fields: [[role, label, value, focused, bounds]], buttons, more (controls, whole), texts: [[words,
// bounds]] (static text: only find-text says where), slow (a read answers once the file SCENE.go is there), fail, stop
// (the control an act finds itself about to press, until the step has its yes) }. As the real
// helper: `ui` gives the first 80 characters of a value and nothing of a password's; find-text the whole, up to 2000.
fs.writeFileSync(file, `import fs from 'node:fs'; const a = process.argv.slice(2);
fs.appendFileSync(process.env.SCENE + 'l', JSON.stringify({ a }) + '\\n');
const s = JSON.parse(fs.readFileSync(process.env.SCENE, 'utf8')), cut = (t, n) => [...t].slice(0, n).join('');
const window = { id: 7, title: 'Nova mensagem', bounds: [0, 0, 800, 600], ...s.window };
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
  o = a[0] === 'ui' ? { ok: true, window, controls, texts: [] }
    : { ok: true, window, matches: s.fields.flatMap(([role, label, value], i) => (value && !/password/.test(role) && value.toLowerCase().includes(a[2].trim().toLowerCase())
      ? [{ text: cut(value, 80), ...([...value].length >= 80 ? { name: cut(value, 2000) } : {}), ...([...value].length > 2000 ? { cut: true } : {}), match: 'partial', role, ...at(i), bounds: fields[i].bounds, window }] : []))
      .concat([...(s.texts ?? []).map(([text, bounds]) => ({ text, role: 'static text', bounds })), ...(s.more ?? []).map(({ label, bounds }) => ({ text: label, role: 'button', bounds }))].filter((m) => m.text.toLowerCase().includes(a[2].trim().toLowerCase())).map((m) => ({ ...m, match: 'partial', window }))).slice(0, 8) };
}
console.log(JSON.stringify(o));
`);

const type = (text) => ({ do: 'type', text }), fill = (field, text) => ({ do: 'fill', field, text }), key = (k) => ({ do: 'key', key: k }), click = (text) => ({ do: 'click_text', text });
const TEXT = 'Oi, Ana! Segue o resumo da reunião.', EDITED = 'Oi, Ana! Segue o resumo de ontem.';
const LONG = Array.from({ length: 12 }, (_, i) => `Parágrafo ${i + 1}: o texto deste parágrafo tem algumas palavras, acentuação e um número, ${1000 + i}.`).join('\n\n');
const WA = (value, more = {}) => ({ window: { app: 'WhatsApp', title: 'Ana', ...more.window }, fields: [['text field', 'Pesquisar', ''], ['text area', 'Digite uma mensagem', value, true], ...(more.fields ?? [])], ...more.scene });
const MAIL = (value, more = {}) => ({ window: { app: 'Microsoft Outlook', ...more.window }, fields: more.fields ?? [['text field', 'Para', 'ana@exemplo.com'], ['text field', 'Assunto', more.subject ?? 'Resumo'], ['text area', 'Corpo da mensagem', value, true]], ...more.scene });
const DOC = (value, more = {}) => ({ window: { app: 'Google Chrome', title: 'Contato' }, url: 'https://www.exemplo.com/contato', fields: [['text field', 'Nome', 'Ana', !!more.name], ['text area', 'Mensagem', value, !more.name]], ...more.scene });
const GMAIL = (value) => ({ ...MAIL(value), window: { app: 'Google Chrome', title: 'Escrever - Gmail' }, url: 'https://mail.google.com/mail/u/0/#inbox?compose=new' });
const mail = [fill('Assunto', 'Resumo'), fill('Corpo da mensagem', TEXT)];
const TO = 'ana@exemplo.com';
// A message whose recipients are chips: the field starts where they end. to: the chips, [who, x, width]; at: the field's x.
const CHIPS = (to, at, more = {}) => ({ window: { app: 'Microsoft Outlook', ...more.window }, texts: [['Para', [10, 12, 36, 20]], ...to.map(([who, x, w]) => [who, [x, 12, w, 20]]), ...(more.texts ?? [])],
  fields: [['text field', 'Para', more.para ?? '', false, [at, 10, 600 - at, 24]], ...(more.cc ?? []), ['text field', 'Assunto', 'Resumo', false, [10, 74, 590, 24]], ['text area', 'Corpo da mensagem', TEXT, !more.away, [10, 104, 590, 200]], ...(more.fields ?? [])], ...more.scene });
const toAna = [fill('Para', TO), ...mail], FIRST = MAIL(TEXT);
const aside = (i, who) => [who, [620, 10 + 30 * i, 160, 20]];
const TWICE = (first, second, cursor) => ({ ...MAIL(first), fields: [['text field', 'Para', TO], ['text field', 'Assunto', 'Resumo'], ['text area', 'Corpo da mensagem', first, cursor === 0], ['text area', 'Corpo da mensagem', second, cursor === 1]] });
const REPLY = (value, cursor) => MAIL(TEXT, { fields: [['text field', 'Para', TO], ['text field', 'Assunto', 'Resumo'], ['text area', 'Corpo da mensagem', TEXT], ['text field', 'Resposta', value, cursor]] });
const MORE = ' Pode pagar 500 reais.', [ALL, START] = process.platform === 'darwin' ? ['cmd+a', 'ctrl+a'] : ['ctrl+a', 'cmd+a']; // on a Mac, Ctrl+A is the start of the line
const NONE = null; // the phrase, and no text
// [what, target, the window as it's typed, the steps typed, the window at the next request, its steps, the card's text]
const CASES = [
  // the same text, in every kind of send
  ['Enviar in a chat', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT), [click('Enviar')], TEXT],
  ['Return in a chat', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT), [key('return')], TEXT],
  ['Programar envio in an e-mail', 'Outlook', MAIL(TEXT), mail, MAIL(TEXT), [click('Programar envio')], `${TO}\nResumo\n${TEXT}`],
  ['the options, then Programar envio', 'Outlook', MAIL(TEXT), mail, MAIL(TEXT), [click('Mais opções de envio'), click('Programar envio')], `${TO}\nResumo\n${TEXT}`],
  ['Enviar in an e-mail', 'Outlook', MAIL(TEXT), mail, MAIL(TEXT), [click('Enviar')], `${TO}\nResumo\n${TEXT}`],
  ['Ctrl+Enter in an e-mail', 'Outlook', MAIL(TEXT), mail, MAIL(TEXT), [key('ctrl+enter')], `${TO}\nResumo\n${TEXT}`],
  ['Enviar on a page', 'Google Chrome', DOC(TEXT), [fill('Mensagem', TEXT)], DOC(TEXT), [click('Enviar')], TEXT],
  ['long text, whole', 'Outlook', MAIL(LONG), [fill('Corpo da mensagem', LONG)], MAIL(LONG), [click('Programar envio')], `${TO}\nResumo\n${LONG}`],
  ['long text in a chat, whole', 'WhatsApp', WA(LONG), [{ do: 'fill', field: 'Digite uma mensagem', text: LONG }], WA(LONG), [click('Enviar')], LONG],
  // the helper stops at a button it finds to be a Send
  ['a button the helper stops at', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT, { scene: { stop: { label: 'Enviar' } } }), [click('Pronto')], TEXT],
  ['a button the helper stops at, edited', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(EDITED, { scene: { stop: { label: 'Enviar' } } }), [click('Pronto')], EDITED],
  ['a button the helper stops at, the text gone', 'WhatsApp', WA(TEXT), [type(TEXT)], WA('', { scene: { stop: { label: 'Enviar' } } }), [click('Pronto')], NONE],
  // typed bit by bit, and more typed in this request
  ['typed in two steps', 'WhatsApp', WA('Oi, Ana! Tudo bem?'), [type('Oi, Ana! '), type('Tudo bem?')], WA('Oi, Ana! Tudo bem?'), [click('Enviar')], 'Oi, Ana! Tudo bem?'],
  ['the subject written again now', 'Outlook', MAIL(TEXT), mail, MAIL(TEXT), [fill('Assunto', 'Outro'), click('Enviar')], `${TO}\nOutro\n${TEXT}`],
  // the person changed it: what's there now
  ['edited in a chat', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(EDITED), [click('Enviar')], EDITED],
  ['edited in an e-mail', 'Outlook', MAIL(TEXT), mail, MAIL(EDITED, { subject: 'Resumo novo' }), [click('Programar envio')], `${TO}\nResumo novo\n${EDITED}`],
  ['a long text with its end edited', 'Outlook', MAIL(LONG), [fill('Corpo da mensagem', LONG)], MAIL(`${LONG}\n\nMais uma linha.`), [click('Enviar')], `${TO}\nResumo\n${LONG}\n\nMais uma linha.`],
  ['who it goes to, in its field', 'Outlook', FIRST, toAna, MAIL(TEXT), [click('Enviar')], `${TO}\nResumo\n${TEXT}`],
  ['who it goes to, changed in its field', 'Outlook', FIRST, toAna, MAIL(TEXT, { fields: [['text field', 'Para', 'bia@exemplo.com'], ['text field', 'Assunto', 'Resumo'], ['text area', 'Corpo da mensagem', TEXT]] }), [click('Enviar')], `bia@exemplo.com\nResumo\n${TEXT}`],
  ['who it goes to, now a chip', 'Outlook', FIRST, toAna, CHIPS([[TO, 56, 110]], 172), [click('Enviar')], `${TO}\nResumo\n${TEXT}`],
  ['a chip with its own remove button', 'Outlook', FIRST, toAna, CHIPS([[TO, 56, 110]], 190, { scene: { more: [{ label: 'Remover', bounds: [168, 14, 14, 14] }] } }), [click('Enviar')], `${TO}\nResumo\n${TEXT}`],
  ['two chips, both typed', 'Outlook', FIRST, [fill('Para', `${TO}, bia@exemplo.com`), ...mail], CHIPS([[TO, 56, 110], ['bia@exemplo.com', 172, 110]], 288), [key('cmd+return')], `${TO}, bia@exemplo.com\nResumo\n${TEXT}`],
  ['a copy to somebody else', 'Outlook', FIRST, toAna, CHIPS([[TO, 56, 110]], 172, { cc: [['text field', 'Cc', 'chefe@exemplo.com', false, [10, 42, 590, 24]]] }), [click('Enviar')], `${TO}\nchefe@exemplo.com\nResumo\n${TEXT}`],
  // more typed in this request
  ['typed and sent in the same request', 'WhatsApp', WA(''), [key('esc')], WA(''), [type('Oi, '), type('Ana!'), click('Enviar')], 'Oi, Ana!'],
  ['filled over what the field had', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT), [{ do: 'fill', field: 'Digite uma mensagem', text: EDITED }, click('Enviar')], EDITED],
  ['everything selected and typed over', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT), [key(ALL), type(EDITED), click('Enviar')], EDITED],
  ['the text of an e-mail selected and typed over', 'Outlook', FIRST, mail, FIRST, [key(ALL), type(EDITED), click('Enviar')], `${TO}\nResumo\n${EDITED}`],
  ['the empty box clicked, then typed', 'WhatsApp', WA(''), [key('esc')], WA(''), [click('Digite uma mensagem'), type(TEXT), click('Enviar')], TEXT],
  ['another chat opened, then typed', 'WhatsApp', WA(''), [key('esc')], WA(''), [click('Outra conversa'), type(TEXT), click('Enviar')], TEXT],
  // in doubt
  ['another window of the app', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT, { window: { id: 9, title: 'Bia' } }), [click('Enviar')], NONE],
  ['another window of the e-mail app', 'Outlook', MAIL(TEXT), mail, MAIL(TEXT, { window: { id: 9 } }), [click('Programar envio')], NONE],
  ['the text gone', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(''), [click('Enviar')], NONE],
  ['the field gone', 'Outlook', MAIL(TEXT), mail, MAIL('', { fields: [['text field', 'Pesquisar', '']] }), [click('Programar envio')], NONE],
  ['two fields alike', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT, { fields: [['text area', 'Digite uma mensagem', EDITED]] }), [click('Enviar')], NONE],
  ['the cursor in another box with text', 'Google Chrome', DOC(TEXT), [fill('Mensagem', TEXT)], DOC(TEXT, { name: true }), [click('Enviar')], NONE],
  ['another chat opened first', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT), [click('Outra conversa'), click('Enviar')], NONE],
  ['too long to be read whole', 'Outlook', MAIL('a b '.repeat(700)), [fill('Corpo da mensagem', 'a b '.repeat(700))], MAIL('a b '.repeat(700)), [click('Enviar')], NONE],
  ['the window not read', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT, { scene: { fail: 'ui' } }), [click('Enviar')], NONE],
  ['the rest of the text not read', 'Outlook', MAIL(LONG), [fill('Corpo da mensagem', LONG)], MAIL(LONG, { scene: { fail: 'find-text' } }), [click('Enviar')], NONE],
  // who it goes to, in doubt
  ['the chip of another, the address in a list aside', 'Outlook', FIRST, toAna, CHIPS([['Bia', 56, 40]], 102, { texts: [aside(0, TO), aside(1, 'chefe@exemplo.com')] }), [click('Enviar')], NONE],
  ['the address in the search box', 'Outlook', FIRST, toAna, CHIPS([], 172, { fields: [['search field', 'Pesquisar', TO, false, [620, 40, 160, 24]]], texts: [aside(0, TO)] }), [click('Enviar')], NONE],
  ['no chip, nor the address in its field', 'Outlook', FIRST, toAna, MAIL(TEXT, { fields: [['text field', 'Para', ''], ['text field', 'Assunto', 'Resumo'], ['text area', 'Corpo da mensagem', TEXT]] }), [click('Enviar')], NONE],
  ['one chip more, by its address', 'Outlook', FIRST, toAna, CHIPS([[TO, 56, 110], ['bia@exemplo.com', 172, 110]], 288), [click('Enviar')], NONE],
  ['one chip more, by its name', 'Outlook', FIRST, toAna, CHIPS([[TO, 56, 110], ['Bia', 172, 40]], 218), [click('Enviar')], NONE],
  ['one chip more, a button', 'Outlook', FIRST, toAna, CHIPS([[TO, 56, 110]], 190, { scene: { more: [{ label: 'Bia', bounds: [168, 12, 20, 20] }] } }), [click('Enviar')], NONE],
  ['one chip less', 'Outlook', FIRST, [fill('Para', `${TO}, bia@exemplo.com`), ...mail], CHIPS([[TO, 56, 110]], 172), [click('Enviar')], NONE],
  ['a chip in the copy of the message', 'Outlook', FIRST, toAna, CHIPS([[TO, 56, 110]], 172, { cc: [['text field', 'Cco', '', false, [172, 42, 428, 24]]], texts: [['Cco', [10, 44, 30, 20]], ['chefe@exemplo.com', [56, 44, 110, 20]]] }), [click('Enviar')], NONE],
  ['a chip with no place', 'Outlook', FIRST, toAna, CHIPS([], 172, { texts: [[TO, null]] }), [click('Enviar')], NONE],
  ['a recipient field with no place', 'Outlook', FIRST, toAna, CHIPS([[TO, 56, 110]], 172, { scene: { fields: [['text field', 'Para', '', false, [0, 0, 0, 0]], ['text field', 'Assunto', 'Resumo', false, [10, 74, 590, 24]], ['text area', 'Corpo da mensagem', TEXT, true, [10, 104, 590, 200]]] } }), [click('Enviar')], NONE],
  ['no recipient field at all', 'Outlook', FIRST, toAna, MAIL(TEXT, { fields: [['text field', 'Assunto', 'Resumo'], ['text area', 'Corpo da mensagem', TEXT, true]] }), [click('Enviar')], NONE],
  // the cursor in another box of an e-mail
  ['the cursor in a reply, Enviar', 'Outlook', FIRST, mail, REPLY('Pode pagar.', true), [click('Enviar')], NONE],
  ['the cursor in a reply, Cmd+Enter', 'Outlook', FIRST, mail, REPLY('Pode pagar.', true), [key('cmd+return')], NONE],
  ['the cursor in an empty reply, Cmd+Enter', 'Outlook', FIRST, mail, REPLY('', true), [key('cmd+return')], NONE],
  ['the cursor in an empty reply, Enter', 'Outlook', FIRST, mail, REPLY('', true), [key('return')], NONE],
  // two alike
  ['a second box alike, empty, with the cursor', 'WhatsApp', WA(TEXT), [type(TEXT)], { window: { app: 'WhatsApp', title: 'Ana' }, fields: [['text area', 'Digite uma mensagem', TEXT], ['text area', 'Digite uma mensagem', '', true]] }, [click('Enviar')], NONE],
  ['a second box alike, empty', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT, { fields: [['text area', 'Digite uma mensagem', '']] }), [click('Enviar')], NONE],
  ['a second message, empty, with the cursor', 'Outlook', FIRST, mail, TWICE(TEXT, '', 1), [click('Enviar')], NONE],
  ['a second message, empty, with the cursor, Cmd+Enter', 'Outlook', FIRST, mail, TWICE(TEXT, '', 1), [key('cmd+return')], NONE],
  ['two messages, the other one with a text', 'Outlook', FIRST, mail, TWICE(TEXT, 'Pode pagar.', 0), [click('Enviar')], NONE],
  // typed after what the field had: never only the new words
  ['more typed in a chat, Enviar', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT), [type(MORE), click('Enviar')], NONE],
  ['more typed in a chat, Enter', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT), [type(MORE), key('return')], NONE],
  ['typed after what the person wrote', 'WhatsApp', WA(''), [key('esc')], WA('Oi! '), [type(MORE), click('Enviar')], NONE],
  ['more typed in an e-mail', 'Outlook', FIRST, mail, FIRST, [type(MORE), click('Enviar')], NONE],
  ['more typed in an e-mail, Cmd+Enter', 'Outlook', FIRST, mail, FIRST, [type(MORE), key('cmd+return')], NONE],
  ['a key that selects nothing here, then more typed', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT), [key(START), type(MORE), click('Enviar')], NONE],
  ['the box clicked, then more typed', 'WhatsApp', WA(''), [key('esc')], WA('Oi! '), [click('Digite uma mensagem'), type(MORE), click('Enviar')], NONE],
  ['the end of the text, then more typed', 'WhatsApp', WA(''), [key('esc')], WA('Oi! '), [key('cmd+right'), type(MORE), click('Enviar')], NONE],
  ['another chat opened with a text left, then typed', 'WhatsApp', WA(''), [key('esc')], WA('Oi! '), [click('Outra conversa'), type(MORE), click('Enviar')], NONE],
  ['a line break typed after a text', 'WhatsApp', WA(''), [key('esc')], WA('Pode pagar.'), [type('\nOi')], NONE],
  // only the person's text
  ['written by the person, Enviar', 'Telegram', WA('', { window: { app: 'Telegram' } }), [key('esc')], WA('Pode pagar.', { window: { app: 'Telegram' } }), [click('Enviar')], NONE],
  ['written by the person, Enter', 'Telegram', WA('', { window: { app: 'Telegram' } }), [key('esc')], WA('Pode pagar.', { window: { app: 'Telegram' } }), [key('return')], NONE],
  ['an e-mail written by the person', 'Outlook', MAIL(''), [key('esc')], MAIL(EDITED), [click('Enviar')], NONE],
  ['web e-mail written by the person', 'Google Chrome', GMAIL(''), [key('esc')], GMAIL(EDITED), [click('Enviar')], NONE],
];
const PHRASE = { en: "I couldn't read the text. Check it in the window before approving.", 'pt-BR': 'Não consegui ler o texto. Confira na janela antes de aprovar.' };
const MAIN = /^(?:Enviar in a chat|Programar envio in|edited in an|another window of the app|the chip of another|more typed in a chat|written by the person)/;

await check('a window that never answers', async () => {
  let asked = 0;
  assert.deepEqual(await readTyped(() => { asked++; return new Promise(() => {}); }, 'app:WhatsApp', { kept: [{ app: 'WhatsApp', items: [{ field: '', text: TEXT, turn: 1, win: 7 }] }], kind: 'chat', sends: true, ms: 20 }), { unread: true });
  assert.equal(asked, 1);
});

const model = await scriptedModel();
try {
  await Promise.all([slow(), ...[['en', true], ['pt-BR', false]].map(async ([lang, skipAllow]) => {
    const scene = path.join(TMP, `${lang}.json`);
    fs.writeFileSync(scene, JSON.stringify(WA('')));
    const s = await sidecar({ settings: { appLang: lang, allowActions: true, skipAllow }, prefix: 'jarvis-typed-e2e-', env: { JARVIS_HANDS: file, SCENE: scene } });
    await ready(s, model.baseUrl);
    const calls = () => fs.readFileSync(`${scene}l`, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    let k = 0;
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
    for (const [what, target, first, typed, then, steps, want, own] of CASES.filter(([w]) => lang === 'en' || MAIN.test(w))) await check(`${lang}: ${what}`, async () => {
      await request(first, target, typed, 'yes');
      const { cards, result } = await request(then, target, steps, 'yes');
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
      await request({ ...first, fields: first.fields.map(([role, label]) => [role, label, '']) }, target, [click('Enviar')], 'yes');
    });
    if (lang === 'en') {
      await check('the text read stays on the card', async () => {
        await request(WA(TEXT), 'WhatsApp', [type(TEXT)], 'yes');
        const { result } = await request(WA('Texto que só a pessoa escreveu'), 'WhatsApp', [click('Enviar')], 'no');
        assert.ok(!result.includes('Texto que só'), 'the model gets nothing of it');
        // A file is written aside and renamed (settings.json.tmp): when one goes while the folder is read, read it again.
        const readAll = () => fs.readdirSync(s.home, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.join(f.parentPath, f.name))
          .filter((f) => fs.statSync(f).size < 5e6).map((f) => [f, fs.readFileSync(f, 'utf8')]);
        let files = null;
        for (let n = 1; !files; n++) try { files = readAll(); } catch (e) { if (e.code !== 'ENOENT' || n === 50) throw e; await settle(20); }
        for (const [f, words] of files) assert.ok(!words.includes('Texto que só'), f);
        assert.ok(files.length);
      });
      await check('Excluir and Sair have neither the text nor the phrase', async () => {
        for (const b of ['Excluir', 'Sair']) {
          await request(WA(TEXT), 'WhatsApp', [type(TEXT)], 'yes');
          const { cards } = await request(WA(TEXT), 'WhatsApp', [click(b)], 'yes');
          assert.equal(cards[0].review.text, undefined);
          assert.ok(!cards[0].review.risk?.includes(PHRASE.en));
        }
      });
      await check('a button that sends no message has no phrase for what the person wrote', async () => {
        const wrote = 'Pode pagar.';
        for (const [sc, target, b] of [[WA(wrote), 'WhatsApp', 'Excluir'], [WA(wrote), 'WhatsApp', 'Sair'], [DOC(wrote), 'Google Chrome', 'Enviar']]) {
          const { cards } = await request(sc, target, [click(b)], 'yes');
          assert.equal(cards[0].review.text, undefined);
          assert.ok(!cards[0].review.risk?.includes(PHRASE.en), `${b} in ${target}`);
        }
      });
      await check('another app says nothing of it', async () => {
        await request(WA(TEXT), 'WhatsApp', [type(TEXT)], 'yes');
        const { cards } = await request({ ...WA(''), window: { app: 'Telegram', title: 'Ana' } }, 'Telegram', [click('Enviar')], 'yes');
        assert.equal(cards[0].review.text, undefined);
        assert.ok(!cards[0].review.risk?.includes(PHRASE.en));
      });
      await check('a password is neither kept, read nor shown', async () => {
        const login = { window: { app: 'Google Chrome', title: 'Entrar' }, url: 'https://www.exemplo.com/entrar', fields: [['text field', 'Usuário', 'ana', false], ['password field', 'Senha', 'segredo-123456', true]] };
        await request(login, 'Google Chrome', [fill('Senha', 'segredo-123456')], 'yes');
        const from = calls().length, { cards } = await request(login, 'Google Chrome', [click('Enviar')], 'yes');
        assert.ok(!JSON.stringify(cards).includes('segredo'));
        assert.ok(!JSON.stringify(calls().slice(from)).includes('segredo'), 'nor looked for');
      });
    }
    s.child.kill();
  })]);
} finally { killAll(); model.close(); }
// The card doesn't wait for a slow window: it's up while the helper still hangs (until SCENE.go is there, written once the
// card is seen).
async function slow() {
  const scene = path.join(TMP, 'slow.json'), s = await sidecar({ settings: { allowActions: true, skipAllow: true }, prefix: 'jarvis-typed-e2e-', env: { JARVIS_HANDS: file, SCENE: scene, JARVIS_TYPED_MS: '1' } });
  fs.writeFileSync(scene, JSON.stringify(WA(TEXT, { scene: { slow: true } })));
  await ready(s, model.baseUrl);
  await check('a slow window', async () => {
    model.queue('slow', 'act_in_app', { target: 'WhatsApp', steps: [click('Enviar')] });
    s.send({ type: 'voice', text: 'please [[slow]]' });
    const { msg } = await s.next(isAsk, 'the card', 0, 30000);
    assert.equal(msg.review.text, undefined);
    assert.ok(msg.review.risk?.startsWith(PHRASE.en), msg.review.risk);
    fs.writeFileSync(`${scene}.go`, '');
  });
  s.child.kill();
}
assert.equal(failures.length, 0, `\n- ${failures.join('\n- ')}`);
console.log('typedbefore tests: passed');
process.exit(0);
