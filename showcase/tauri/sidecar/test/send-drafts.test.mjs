// A text they left in the field is only replaced after a yes, with it on the card, and is whole after a no (tools.mjs touches,
// leaves, settle): the ways a review found to lose it. The others: send-attacks.test.mjs. Run: node test/send-drafts.test.mjs
import assert from 'node:assert/strict';
import { NEW, app, chats, check, click, key, mails, run, type } from './rereadapp.mjs';

const BOX = 'Digite uma mensagem', D = 'Rascunho da pessoa', send = [type(NEW), click('Enviar')];
const fill = (text = NEW, field = BOX) => ({ do: 'fill', field, text }), mine = (text) => ({ ...chats(), chats: { Ana: { text } } });
const one = (app, text) => ({ app, text, unread: false });

async function drafts(lang, skip) {
  const { s, request, w } = await app(lang, skip), is = (what, fn) => check(`${lang}, Skip Allow ${skip ? 'on' : 'off'}: ${what}`, fn);
  const mail = fill(NEW, 'Corpo da mensagem'), to = 'bia@exemplo.com\nResumo\n';
  for (const [what, scene, plan, name, text = NEW] of [
    ['24 a fill in a chat the plan opens', () => chats(D), [click('Bia'), fill(), click('Enviar')], 'Bia'],
    ['the same, with Return', () => chats(D), [click('Bia'), fill(), key('return')], 'Bia'],
    ['27 select all in a chat the plan opens', () => chats(D), [click('Bia'), key('ctrl+a'), type(NEW), click('Enviar')], 'Bia'],
    ['selected with shift', () => chats(D), [click('Bia'), key('shift+home'), type(NEW), click('Enviar')], 'Bia', null],
    ['cut first', () => chats(D), [click('Bia'), key('ctrl+a'), key('ctrl+x'), type(NEW), click('Enviar')], 'Bia', null],
    ['25 a fill in the chat that is open', () => mine(D), [fill(), click('Enviar')], 'Ana'],
    ['a text set in the chat that is open', () => mine(D), [{ do: 'set', label: BOX, text: NEW }, click('Enviar')], 'Ana', null],
    ['26 select all in the chat that is open', () => mine(D), [key('ctrl+a'), type(NEW), click('Enviar')], 'Ana'],
    ['a fill in the text of an e-mail the plan opens', () => mails(D), [click('Bia'), mail, click('Enviar')], 'Bia', to + NEW],
  ]) await is(what, async () => {
    const who = name === 'Ana' ? 'Ana' : 'Bia', where = `${what.includes('e-mail') ? 'Microsoft Outlook' : 'WhatsApp'} — ${name}`;
    const no = await request(scene(), plan, ['no']);
    assert.deepEqual([no.cards.map((c) => [c.app, c.draft]), no.sent, no.left[who], no.said], [[[where, D]], [], D, [w.none]], no.result);
    if (text) assert.equal(no.cards[0].text, text);
    assert.ok(!no.acts.some((x) => x.includes(NEW)), String(no.acts));
    assert.ok(no.reason.endsWith(w.none) && /Nothing was written\.$/.test(no.result), `${no.reason} ${no.result}`);
    assert.ok(!no.result.includes(D), 'the model gets nothing of the draft');
    const yes = await request(scene(), plan, ['yes', 'yes']);
    assert.deepEqual(yes.sent, [[who, NEW]], yes.result);
    // Written over by the person meanwhile: another card, with the text of now.
    const changed = await request(scene(), plan, [[(x) => { x.chats[who].text = 'Outro rascunho.'; }, 'yes'], 'no']);
    assert.deepEqual([changed.cards.map((c) => c.draft), changed.sent, changed.left[who]], [[D, 'Outro rascunho.'], [], 'Outro rascunho.'], changed.result);
  });
  await is('a fill that sends nothing asks before it takes the place of a text', async () => {
    for (const [scene, plan, who] of [[mine(D), [fill()], 'Ana'], [chats(D), [click('Bia'), fill()], 'Bia'], [chats(D), [click('Bia'), fill(), click('Caio')], 'Bia'], [mails(D, { open: 'Bia' }), [mail], 'Bia'], [mails(D, { open: 'Bia' }), [key('ctrl+a'), type(NEW)], 'Bia']]) {
      const no = await request(structuredClone(scene), plan, ['no']);
      assert.deepEqual([no.cards.map((c) => c.draft), no.left[who], no.sent, no.said], [[D], D, [], [w.none]], no.result);
      const yes = await request(structuredClone(scene), plan, ['yes']);
      assert.deepEqual([yes.cards.length, yes.left[who], yes.sent], [1, NEW, []], yes.result);
      const none = scene, at = none.chats[who]; at.text = '';
      const free = await request(none, plan, []);
      assert.deepEqual([free.cards, free.left[who]], [[], NEW], `nothing there: not asked. ${free.result}`);
    }
  });
  await is('keys that only take the text away ask, with the text on the card', async () => {
    for (const plan of [[key('ctrl+a'), key('backspace')], [key('ctrl+a'), key('ctrl+x')]]) {
      const no = await request(mine(D), plan, ['no']);
      assert.deepEqual([no.cards.map((c) => c.draft), no.left.Ana, no.sent], [[D], D, []], no.result);
    }
  });
  await is('a text that is selected already is added to, not replaced', async () => {
    const r = await request({ ...mine('Antigo. '), sel: true }, send, ['yes']);
    assert.deepEqual([r.cards, r.sent], [[one('WhatsApp — Ana', `Antigo. ${NEW}`)], [['Ana', `Antigo. ${NEW}`]]], r.result);
  });
  await is('a text too long to be read whole is never replaced unseen', async () => {
    // (An older helper can't read it whole; the one of now can, and the card has all of it.)
    for (const old of [true, false]) {
      const long = 'Texto comprido. '.repeat(200).trim(), r = await request({ ...mine(long), old }, [fill(), click('Enviar')], ['no']);
      assert.deepEqual([r.cards.map((c) => [c.field, c.draft]), r.left.Ana, r.sent], [[[old || undefined, old ? undefined : long]], long, []], r.result);
    }
  });
  await is('typing that stops halfway: said to be there only when some of it is', async () => {
    for (const [half, there] of [[8, true], [0, false]]) {
      const r = await request({ ...mine(''), half }, send, ['yes', 'yes']);
      assert.deepEqual([r.sent, r.left.Ana], [[], NEW.slice(0, half)], r.result);
      assert.equal(/stays in the window as a draft/.test(r.result), there, r.result);
      assert.equal(/Nothing was written\./.test(r.result), !there, r.result);
    }
  });
  s.child.kill();
}

await run('send-drafts', [drafts('en', true), drafts('pt-BR', false)]);
