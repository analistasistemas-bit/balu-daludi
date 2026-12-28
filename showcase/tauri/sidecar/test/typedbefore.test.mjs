// The card of a Send shows the text only as that window has it now, and to whom (typedbefore.mjs): what was typed or what
// the person made of it, whole. In any doubt the card says the text couldn't be read, and never shows the old one: that's
// typedbefore-doubt.test.mjs. End to end (typedbeforeapp.mjs). Run: JARVIS_LANG=en node test/typedbefore.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mustLog, now, since } from './applog.mjs';
import { settle } from './scriptedmodel.mjs';
import { ALL, CHIPS, DOC, EDITED, FIRST, LONG, MAIL, MORE, NONE, PHRASE, START, TEXT, TO, WA, all, app, check, click, fill, finish, key, mail, toAna, type } from './typedbeforeapp.mjs';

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
  // a step first that may change the window: the card comes after it, with all the box has then
  ['another chat opened first', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT), [click('Outra conversa'), click('Enviar')], TEXT],
  ['a key that selects nothing here, then more typed', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT), [key(START), type(MORE), click('Enviar')], `${TEXT}${MORE}`],
  ['the box clicked, then more typed', 'WhatsApp', WA(''), [key('esc')], WA('Oi! '), [click('Digite uma mensagem'), type(MORE), click('Enviar')], `Oi! ${MORE}`],
  ['the end of the text, then more typed', 'WhatsApp', WA(''), [key('esc')], WA('Oi! '), [key('cmd+right'), type(MORE), click('Enviar')], `Oi! ${MORE}`],
  ['another chat opened with a text left, then typed', 'WhatsApp', WA(''), [key('esc')], WA('Oi! '), [click('Outra conversa'), type(MORE), click('Enviar')], `Oi! ${MORE}`],
  // typed after what the field had, with nothing opened first: typed there before the card too, never only the new words
  ['more typed in a chat, Enviar', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT), [type(MORE), click('Enviar')], `${TEXT}${MORE}`],
  ['more typed in a chat, Enter', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT), [type(MORE), key('return')], `${TEXT}${MORE}`],
  ['typed after what the person wrote', 'WhatsApp', WA(''), [key('esc')], WA('Oi! '), [type(MORE), click('Enviar')], `Oi! ${MORE}`],
  ['more typed in an e-mail', 'Outlook', FIRST, mail, FIRST, [type(MORE), click('Enviar')], `${TO}\nResumo\n${TEXT}${MORE}`],
  ['more typed in an e-mail, Cmd+Enter', 'Outlook', FIRST, mail, FIRST, [type(MORE), key('cmd+return')], `${TO}\nResumo\n${TEXT}${MORE}`],
];

async function rest() {
  const { s, request, calls } = await app('en', true);
  await check('the text read stays on the card', async () => {
    const t = now();
    await request(WA(TEXT), 'WhatsApp', [type(TEXT)], 'yes');
    const { result } = await request(WA('Texto que só a pessoa escreveu'), 'WhatsApp', [click('Enviar')], 'no');
    assert.ok(!result.includes('Texto que só'), 'the model gets nothing of it');
    await mustLog(s.data, 'request_done', 2, since(t));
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
  s.child.kill();
}
await finish('typedbefore', [...all(CASES), rest()]);
