// The card of a Send, in any doubt about the text or who it goes to (typedbefore.mjs): it says the text couldn't be read,
// and never shows the old one. What it shows when it's sure: typedbefore.test.mjs. End to end (typedbeforeapp.mjs).
// Run: JARVIS_LANG=en node test/typedbefore-doubt.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readTyped } from '../typedbefore.mjs';
import { isAsk, isDone, ready, sidecar } from './scriptedmodel.mjs';
import { CHIPS, DOC, EDITED, FIRST, GMAIL, LONG, MAIL, NOBODY, NONE, PHRASE, REPLY, TEXT, TMP, TO, TWICE, WA, all, aside, check, click, file, fill, finish, key, mail, model, toAna, type } from './typedbeforeapp.mjs';

const CASES = [
  // in doubt
  ['another window of the app', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT, { window: { id: 9, title: 'Bia' } }), [click('Enviar')], NONE],
  ['another window of the e-mail app', 'Outlook', MAIL(TEXT), mail, MAIL(TEXT, { window: { id: 9 } }), [click('Programar envio')], NONE],
  ['the text gone', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(''), [click('Enviar')], NONE],
  ['the field gone', 'Outlook', MAIL(TEXT), mail, MAIL('', { fields: [['text field', 'Pesquisar', '']] }), [click('Programar envio')], NONE],
  ['two fields alike', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT, { fields: [['text area', 'Digite uma mensagem', EDITED]] }), [click('Enviar')], NONE],
  ['the cursor in another box with text', 'Google Chrome', DOC(TEXT), [fill('Mensagem', TEXT)], DOC(TEXT, { name: true }), [click('Enviar')], NONE],
  ['too long to be read whole', 'Outlook', MAIL('a b '.repeat(700)), [fill('Corpo da mensagem', 'a b '.repeat(700))], MAIL('a b '.repeat(700)), [click('Enviar')], NONE],
  ['the window not read', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT, { scene: { fail: 'ui' } }), [click('Enviar')], NOBODY],
  ['the window of an e-mail not read', 'Outlook', MAIL(TEXT), mail, MAIL(TEXT, { scene: { fail: 'ui' } }), [click('Enviar')], NONE],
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
  ['a second box alike, empty, with the cursor', 'WhatsApp', WA(TEXT), [type(TEXT)], { ...WA(''), fields: [['text area', 'Digite uma mensagem', TEXT, false, [220, 480, 500, 40]], ['text area', 'Digite uma mensagem', '', true, [220, 540, 500, 40]]] }, [click('Enviar')], NONE],
  ['a second box alike, empty', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT, { fields: [['text area', 'Digite uma mensagem', '']] }), [click('Enviar')], NONE],
  ['a second message, empty, with the cursor', 'Outlook', FIRST, mail, TWICE(TEXT, '', 1), [click('Enviar')], NONE],
  ['a second message, empty, with the cursor, Cmd+Enter', 'Outlook', FIRST, mail, TWICE(TEXT, '', 1), [key('cmd+return')], NONE],
  ['two messages, the other one with a text', 'Outlook', FIRST, mail, TWICE(TEXT, 'Pode pagar.', 0), [click('Enviar')], NONE],
  // typed after what the field had, with a line break
  ['a line break typed after a text', 'WhatsApp', WA(''), [key('esc')], WA('Pode pagar.'), [type('\nOi')], NONE],
  // only the person's text
  ['written by the person, Enviar', 'Telegram', WA('', { window: { app: 'Telegram' } }), [key('esc')], WA('Pode pagar.', { window: { app: 'Telegram' } }), [click('Enviar')], NONE],
  ['written by the person, Enter', 'Telegram', WA('', { window: { app: 'Telegram' } }), [key('esc')], WA('Pode pagar.', { window: { app: 'Telegram' } }), [key('return')], NONE],
  // an e-mail's fields are all read, so its card has the person's text too
  ['an e-mail written by the person', 'Outlook', MAIL(''), [key('esc')], MAIL(EDITED), [click('Enviar')], `${TO}\nResumo\n${EDITED}`],
  ['web e-mail written by the person', 'Google Chrome', GMAIL(''), [key('esc')], GMAIL(EDITED), [click('Enviar')], `${TO}\nResumo\n${EDITED}`],
];

await check('a window that never answers', async () => {
  let asked = 0;
  assert.deepEqual(await readTyped(() => { asked++; return new Promise(() => {}); }, 'app:WhatsApp', { kept: [{ app: 'WhatsApp', items: [{ field: '', text: TEXT, turn: 1, win: 7 }] }], kind: 'chat', sends: true, ms: 20 }), { unread: true });
  assert.equal(asked, 1);
});

// The card doesn't wait for a slow window: it's up while the helper still hangs (until SCENE.go is there, written once the
// card is seen).
async function slow() {
  const scene = path.join(TMP, 'slow.json'), s = await sidecar({ settings: { allowActions: true, skipAllow: true }, prefix: 'jarvis-typed-e2e-', env: { JARVIS_HANDS: file, SCENE: scene, JARVIS_TYPED_MS: '1' } });
  fs.writeFileSync(scene, JSON.stringify(MAIL(TEXT, { scene: { slow: true } })));
  await ready(s, model.baseUrl);
  await check('a slow window', async () => {
    model.queue('slow', 'act_in_app', { target: 'Outlook', steps: [click('Enviar')] });
    s.send({ type: 'voice', text: 'please [[slow]]' });
    const { msg } = await s.next(isAsk, 'the card', 0, 30000);
    assert.equal(msg.review.text, undefined);
    assert.ok(msg.review.risk?.startsWith(PHRASE.en), msg.review.risk);
    fs.writeFileSync(`${scene}.go`, '');
    s.send({ type: 'answer', id: msg.id, text: null, via: 'click', from: 'overlay', nonce: msg.review.nonce });
    await s.next(isDone, 'the end', s.out.findIndex((m) => m.msg?.id === msg.id), 30000);
  });
  await check('a slow chat: nobody can tell whose it is, so no card', async () => {
    fs.rmSync(`${scene}.go`);
    fs.writeFileSync(scene, JSON.stringify(WA(TEXT, { scene: { slow: true } })));
    const from = s.out.length;
    model.queue('slowchat', 'act_in_app', { target: 'WhatsApp', steps: [click('Enviar')] });
    s.send({ type: 'voice', text: 'please [[slowchat]]' });
    await s.next(isDone, 'the end', from, 30000);
    fs.writeFileSync(`${scene}.go`, '');
    assert.ok(!s.out.slice(from).some(isAsk));
    assert.match(model.resultFor('slowchat') ?? '', /couldn't tell whose chat is open, so nothing was sent/);
  });
  s.child.kill();
}
await finish('typedbefore-doubt', [...all(CASES), slow()]);
