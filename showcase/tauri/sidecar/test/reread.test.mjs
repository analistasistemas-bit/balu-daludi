// Write, read the window, and only then ask (tools.mjs act_in_app, showCard, settle): a plan that opens another chat or
// message and types there runs up to its Send, the card shows what that window has then, and it's read again after the
// yes: only what the card showed goes, to the one it showed (rereadapp.mjs has the windows). For the one that's open
// already, reread-open.test.mjs. Run: node test/reread.test.mjs
import assert from 'node:assert/strict';
import { KINDS, LEFT, NEW, OTHER, app, chats, check, click, mails, name, run, type } from './rereadapp.mjs';

async function common(lang, skipAllow, kinds) {
  const { s, request, w } = await app(lang, skipAllow);
  // Nobody can tell whose chat it is: no card, nothing sent, and they are told (unnamed in typedbefore.mjs).
  const nameless = (r, typed) => {
    assert.deepEqual([r.cards, r.sent, r.left.Bia, r.said.length], [[], [], typed ? LEFT + NEW : LEFT, 1], r.result);
    assert.ok(r.said[0].startsWith(w.noName) && r.reason.startsWith(w.noName), `${r.said} ${r.reason}`);
  };
  // A window nobody can read may be a payment: the click that opens the chat has a card of its own, and so has the typing.
  const PRESS = [false, undefined], cardsOf = (r) => r.cards.map((c) => [c.unread, c.text]);
  for (const [kind, scene, send, card] of kinds) {
    const is = (what, fn) => check(`${lang}, Skip Allow ${skipAllow ? 'on' : 'off'}, ${kind}: ${what}`, fn);
    const plan = [click('Bia'), type(NEW), send], before = ['Bia', NEW]; // looked at in between: is there a text there?
    await is('a draft was left there', async () => {
      const r = await request(scene(LEFT), plan, ['yes']);
      assert.deepEqual(r.cards, [card('Bia', LEFT + NEW)], r.result);
      assert.deepEqual(r.acts, [...before, '(yes)', name(send)]);
      assert.deepEqual(r.sent, [['Bia', LEFT + NEW]]);
    });
    await is('no draft there', async () => {
      const r = await request(scene(), plan, ['yes']);
      assert.deepEqual(r.cards, [card('Bia', NEW)], r.result);
      assert.deepEqual([r.acts, r.sent], [[...before, '(yes)', name(send)], [['Bia', NEW]]]);
    });
    for (const no of ['no', 'esc']) await is(`refused with ${no}`, async () => {
      const r = await request(scene(LEFT), plan, [no]);
      assert.deepEqual([r.cards.length, r.sent, r.acts], [1, [], [...before, `(${no})`]], r.result);
      assert.deepEqual(r.left, { Ana: '', Bia: LEFT + NEW, Caio: OTHER }, 'the text stays, the old draft whole');
      assert.deepEqual(r.said, [w.left]);
      assert.ok(r.reason?.endsWith(w.left), r.reason);
      assert.match(r.result, /said no, so I didn't .*stays in the window as a draft: .*don't type it again/);
      assert.ok(!r.result.includes(LEFT.trim()), 'the model gets nothing of the draft');
    });
    await is('refused with nothing typed', async () => {
      const r = await request(scene(LEFT), [click('Bia'), send], ['no']);
      assert.deepEqual([r.cards, r.sent, r.said], [[{ ...card('Bia', LEFT), ...(r.cards[0].unread ? { text: undefined, unread: true } : {}) }], [], []], r.result);
      assert.ok(!r.reason?.includes(w.left), r.reason);
    });
    await is('another one opened with the card up', async () => {
      const r = await request(scene(LEFT), plan, [[(x) => { x.open = 'Caio'; }, 'yes'], 'no']);
      assert.equal(r.cards.length, 2, r.result);
      assert.deepEqual(r.cards[0], card('Bia', LEFT + NEW));
      assert.ok(r.cards[1].app.endsWith('— Caio'), r.cards[1].app);
      assert.deepEqual([r.sent, r.left], [[], { Ana: '', Bia: LEFT + NEW, Caio: OTHER }]);
    });
    await is('the text changed with the card up', async () => {
      const r = await request(scene(LEFT), plan, [[(x) => { x.chats.Bia.text = 'Outro texto.'; }, 'yes'], 'yes']);
      assert.deepEqual([r.cards, r.sent], [[card('Bia', LEFT + NEW), card('Bia', 'Outro texto.')], [['Bia', 'Outro texto.']]], r.result);
    });
    await is('a plan that opens nothing: the text changed with the card up', async () => {
      const r = await request(scene(), [type(NEW), send], [[(x) => { x.chats.Ana.text = 'Oi! '; }, 'yes'], 'no']);
      assert.deepEqual([r.cards, r.sent, r.left.Ana], [[card('Ana', NEW), card('Ana', `Oi! ${NEW}`)], [], `Oi! ${NEW}`], r.result);
    });
    await is('a plan that opens nothing: another one opened with the card up', async () => {
      const r = await request(scene(), [type(NEW), send], [[(x) => { x.open = 'Bia'; }, 'yes'], 'no']);
      assert.equal(r.cards.length, 2, r.result);
      assert.deepEqual(r.cards[0], card('Ana', NEW));
      assert.ok(r.cards[1].app.endsWith('— Bia'), r.cards[1].app);
      assert.deepEqual([r.sent, r.left.Bia], [[], ''], 'nor typed in the other one');
    });
    await is('not read before the yes', async () => {
      const r = await request(scene(LEFT, { fail: ['ui'] }), plan, ['yes', 'yes', 'yes', 'yes']);
      assert.deepEqual(cardsOf(r)[0], PRESS, r.result);
      if (scene === chats) return nameless({ ...r, cards: r.cards.slice(1) }, false);
      assert.deepEqual([cardsOf(r).slice(1), r.sent, r.left.Bia], [[[true, undefined], [false, NEW], [true, undefined]], [], LEFT + NEW], 'the yes to the warning is for typing: what is there then has its own');
    });
    await is('not read before the yes, another one opened', async () => {
      const r = await request(scene(LEFT, { fail: ['ui'] }), plan, ['yes', [(x) => { x.open = 'Caio'; }, 'yes'], 'no']);
      assert.deepEqual(cardsOf(r)[0], PRESS, r.result);
      if (scene === chats) return nameless({ ...r, cards: r.cards.slice(1) }, false);
      assert.deepEqual([r.cards[1].unread, r.sent, r.left.Bia, r.left.Caio], [true, [], LEFT, OTHER], r.result);
    });
    await is('not read after the yes', async () => {
      const r = await request(scene(LEFT), plan, [[(x) => { x.fail = ['ui', 'find-text']; }, 'yes'], 'no']);
      assert.deepEqual([r.cards[0], r.sent], [card('Bia', LEFT + NEW), []], r.result);
      if (scene === chats) return nameless({ ...r, cards: r.cards.slice(1) }, true);
      assert.deepEqual([r.cards.length, r.cards[1].unread, r.cards[1].text], [2, true, undefined], r.result);
    });
    await is('never the same: 3 cards, then it stops', async () => {
      const change = (n) => [(x) => { x.chats.Bia.text = `Texto ${n}.`; }, 'yes'], r = await request(scene(LEFT), plan, [1, 2, 3, 4].map(change));
      assert.deepEqual([r.cards.map((c) => c.text), r.sent], [[LEFT + NEW, 'Texto 1.', 'Texto 2.'].map((t) => card('Bia', t).text), []], r.result);
      assert.match(r.result, /asked 3 times/);
      assert.ok(r.reason?.startsWith(w.three), r.reason);
    });
  }
  s.child.kill();
}

// The card's 2 minutes, made short: nobody answers it.
async function timedOut() {
  const { s, request, w } = await app('pt-BR', true, { JARVIS_REVIEW_MS: '50' });
  for (const scene of [chats, mails]) await check(`no answer in time, ${scene.name}`, async () => {
    const r = await request(scene(LEFT), [click('Bia'), type(NEW), click('Enviar')], ['timeout']);
    assert.deepEqual([r.cards.length, r.sent, r.left.Bia, r.said], [1, [], LEFT + NEW, [w.left]], r.result);
    assert.ok(r.reason?.endsWith(w.left), r.reason);
  });
  s.child.kill();
}

const [chat, chatKey, mail, mailKey] = KINDS;
await run('reread', [common('en', true, [chat, chatKey]), common('en', true, [mail, mailKey]), common('pt-BR', false, [chatKey, mail]), timedOut()]);
