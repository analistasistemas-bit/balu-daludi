// A Send they said yes to, where typing went wrong: Chrome's field kept only the last letter ("u" of "oi, teste do Balu"),
// the card said "Nothing was written." and the next text went after that letter. An approved message goes once; when it
// can't go, what's said of the field is true; and what's left there never goes without a yes of its own. Run: npm test
import assert from 'node:assert/strict';
import { app, chats, check, click, key, run, type } from './rereadapp.mjs';

const TEXT = 'oi, teste do Balu', BOX = 'Digite uma mensagem', fill = (text) => ({ do: 'fill', field: BOX, text });
const sends = [['Enviar', click('Enviar')], ['Return', key('return')]];

const part = async (lang) => {
  const a = await app(lang, false), { w } = a;
  for (const [how, send] of sends) for (const write of [fill, type]) {
    const what = `${lang}: ${write(TEXT).do}, ${how}`;
    await check(`${what}: goes once`, async () => {
      const r = await a.request(chats(), [write(TEXT), send], ['yes']);
      assert.deepEqual(r.sent, [['Ana', TEXT]]);
      assert.equal(r.cards.length, 1);
    });
    await check(`${what}: only a letter stayed`, async () => {
      const r = await a.request(chats('', { tail: 1 }), [write(TEXT), send], ['yes', 'yes']);
      assert.deepEqual(r.sent, [], 'nothing goes');
      assert.equal(r.left.Ana, 'u');
      assert.ok(!r.result.includes('Nothing was written'), `not said: ${r.result}`);
      assert.match(r.result, /What was typed couldn't be found in the window/);
      assert.match(r.result, /has something else/);
      assert.ok(!r.reason.includes(w.none), `the card: ${r.reason}`);
      assert.match(r.reason, lang === 'en' ? /Check whether the text is still in the window\.$/ : /Confira se o texto ainda está na janela\.$/);
      // Trying again: filling the field asks before it takes the letter's place, and it goes once, whole.
      const again = await a.request(null, [fill(TEXT), send], ['yes', 'yes', 'yes']);
      assert.deepEqual(again.sent, [['Ana', TEXT]]);
      assert.ok(again.full.some((c) => c.draft === 'u' || JSON.stringify(c).includes('"u"')), `a card shows the letter it replaces: ${JSON.stringify(again.cards)}`);
    });
    await check(`${what}: typed after the letter, the card shows what goes`, async () => {
      await a.request(chats('', { tail: 1 }), [write(TEXT), send], ['yes']);
      const r = await a.request(null, [type(TEXT), send], ['no']);
      assert.deepEqual(r.sent, []);
      assert.ok(r.cards.length >= 1 && r.cards.some((c) => c.text?.includes(`u${TEXT}`) || c.draft === 'u'), JSON.stringify(r.cards));
    });
  }
  // The field is as it was: that is still said.
  await check(`${lang}: nothing written`, async () => {
    const r = await a.request(chats('', { half: 0 }), [type(TEXT), click('Enviar')], ['yes']);
    assert.deepEqual(r.sent, []);
    assert.match(r.result, /Nothing was written\.$/m);
    assert.ok(r.reason.includes(w.none), r.reason);
  });
};
await run('approved-send', [part('en'), part('pt-BR')]);
