// What could still send to the wrong person, or lose a text of theirs, without a card that says so (version 1.3.0): a paste
// by the menu, a notice in the window's title, LINE and KakaoTalk, a change after the yes, an app that doesn't say what its
// field has, a long e-mail, a text cut with the card up, and names that look alike. A stand-in helper; everything is made up.
import assert from 'node:assert/strict';
import { LEFT, NEW, app, chats, check, click, key, mails, run, two, type } from './rereadapp.mjs';

const D = 'Rascunho que era meu', LONG = `Prezados, segue a proposta. ${'Texto comprido da proposta com muitos detalhes. '.repeat(60)}Fim da proposta.`;
const SENDS = [click('Enviar')], RET = [key('return')];
/** Ana's chat open, with her name at its top, and a title that says something else. */
const under = (title, more = {}) => ({ open: 'Ana', header: true, chats: { Ana: { text: '', title, lines: ['Oi, tudo bem?', 'Pode mandar'] }, Bia: { text: '', lines: ['Falou'] } }, ...more });
const one = (r) => r.cards.map((c) => c.app);

async function part(lang, skipAllow) {
  const { s, request, w } = await app(lang, skipAllow);
  const it = (what, fn) => check(`${lang}: ${what}`, fn);
  const all = [key('ctrl+a')];
  // Nobody can tell whose chat it is: no card at all, nothing sent, the text stays, and they're told.
  const unsent = (r, left = NEW, note = '') => {
    assert.deepEqual([r.cards, r.sent, r.left.Ana ?? r.left.A], [[], [], left], `${note} ${r.result}`);
    assert.ok(r.said.length === 1 && r.said[0].startsWith(w.noName), JSON.stringify([note, r.said]));
  };

  for (const [what, steps] of [['Paste', [...all, click('Paste')]], ['Colar, by the Edit menu', [...all, click('Editar'), click('Colar')]], ['Colar e Manter Estilo', [...all, click('Colar e Manter Estilo')]], ['Selecionar tudo, Colar', [click('Selecionar tudo'), click('Colar')]]]) {
    await it(`4.1 ${what} over a text that was there asks first`, async () => {
      const there = chats('', { clip: 'Outra coisa', chats: { Ana: { text: D }, Bia: { text: '' } } });
      const no = await request(there, steps, ['no']);
      assert.deepEqual([no.cards.map((c) => c.draft), no.left.Ana, no.sent], [[D], D, []], no.result);
      const yes = await request(there, steps, ['yes']);
      assert.deepEqual([yes.cards.length, yes.left.Ana, yes.sent], [1, 'Outra coisa', []], yes.result);
    });
  }
  await it('4.1 Paste in an empty box asks nothing', async () => {
    const r = await request(chats('', { clip: 'Outra coisa' }), [click('Colar')], ['no']);
    assert.deepEqual([r.cards, r.left.Ana], [[], 'Outra coisa'], r.result);
  });

  for (const title of ['Bia curtiu sua mensagem', 'Bia liked your message', 'Bia', 'Bia: Falou', 'Canais - Acme - Slack', 'Pesquisa - Acme - Slack', 'Menções e reações - Acme - Slack', 'Mentions & reactions - Acme - Slack', 'Channels - Acme - Slack', 'Novidades da semana']) {
    await it(`4.2 the title "${title}" with Ana's chat open is never the name on the card`, async () => {
      // At odds with the name at the top, it's nobody's.
      const r = await request(under(title), [type(NEW), ...SENDS], ['yes']);
      if (title === 'Bia') unsent(r);
      else assert.deepEqual([one(r), r.cards[0]?.text, r.sent], [['WhatsApp — Ana'], NEW, [['Ana', NEW]]], r.result);
      // Nothing at the top says it's Ana either ("Bia" alone is a name of the list: a card with it).
      if (title !== 'Bia') for (const send of [SENDS, RET]) unsent(await request(under(title, { header: undefined }), [type(NEW), ...send], ['yes', 'yes']));
    });
  }
  await it('4.2 a chat with no name to read: no card, and nothing sent', async () => {
    const there = (text = '') => ({ untitled: true, open: 'Ana', chats: { Ana: { text, lines: ['Oi, tudo bem?'] }, Bia: { text: '', lines: ['Falou'] } } });
    for (const send of [SENDS, RET]) {
      unsent(await request(there(), [type(NEW), ...send], ['yes', 'yes']));
      unsent(await request(there(NEW), send, ['yes', 'yes']));
    }
  });

  for (const name of ['LINE', 'KakaoTalk', '카카오톡']) {
    await it(`4.3 ${name}: a message and a text that would go need a yes, as in any other chat app`, async () => {
      const send = await request(chats('', { app: name }), [type(NEW), ...RET], ['no']);
      assert.deepEqual([send.cards.map((c) => [c.app, c.text]), send.sent], [[[`${name} — Ana`, NEW]], []], send.result);
      const over = await request(chats('', { app: name, chats: { Ana: { text: D }, Bia: { text: '' } } }), [...all, type(NEW)], ['no']);
      assert.deepEqual([over.cards.map((c) => c.draft), over.left.Ana], [[D], D], over.result);
      const broken = await request(chats('', { app: name }), [type('Oi\nTudo bem?')], ['no']);
      assert.deepEqual([broken.cards.length, broken.sent, broken.left.Ana], [1, [], ''], broken.result);
    });
  }

  for (const [what, scene, send] of [['chat', () => chats('', { chats: { Ana: { text: NEW }, Bia: { text: NEW } } }), SENDS], ['chat, Return', () => chats('', { chats: { Ana: { text: NEW }, Bia: { text: '' } } }), RET],
    ['e-mail', () => { const x = mails(NEW); x.chats.Ana.text = NEW; return x; }, SENDS]]) {
    await it(`4.4 ${what}: another one opens, or its text changes, at the very last moment: not sent, and they're told`, async () => {
      for (const at of [{ open: 'Bia' }, { set: { Ana: { text: 'Outra coisa' } } }]) {
        const r = await request({ ...scene(), at: [{ call: 'act', n: 1, ...at }] }, send, ['yes', 'no', 'no']);
        assert.deepEqual([r.cards.length, r.sent], [1, []], r.result);
        assert.ok(r.said.some((t) => t.includes(w.changed)), JSON.stringify(r.said));
      }
    });
  }
  await it('4.4 the text that would be replaced changes at the last moment: it stays', async () => {
    const r = await request(chats('', { chats: { Ana: { text: D }, Bia: { text: '' } }, at: [{ call: 'act', n: 1, set: { Ana: { text: 'Escrevi outra coisa' } } }] }), [{ do: 'fill', field: 'Digite uma mensagem', text: NEW }], ['yes', 'no']);
    assert.deepEqual([r.left.Ana, r.sent], ['Escrevi outra coisa', []], r.result);
  });
  await it('4.4 only the counter in the title changes: it goes', async () => {
    const r = await request({ ...chats('', { header: true, chats: { Ana: { text: NEW, title: 'Ana - WhatsApp', lines: ['Oi'] }, Bia: { text: '' } } }), at: [{ call: 'act', n: 1, set: { Ana: { title: 'Ana - (2) WhatsApp' } } }] }, SENDS, ['yes', 'no']);
    assert.deepEqual([r.cards.length, r.sent], [1, [['Ana', NEW]]], r.result);
  });

  await it('4.5 an app that tells nothing of its field or the cursor: asked before typing', async () => {
    for (const more of [{ mute: true }, { away: true, unread: true }]) {
      const there = () => ({ ...chats('', { ...more, sel: true, chats: { Ana: { text: D, ...(more.unread ? { unread: true } : {}) }, Bia: { text: '' } } }) });
      const no = await request(there(), [type(NEW)], ['no']);
      assert.deepEqual([no.cards.map((c) => !!c.field), no.left.Ana], [[true], D], no.result);
      // And even with a yes, nothing that is selected goes.
      const yes = await request(there(), [type(NEW)], ['yes']);
      assert.deepEqual([yes.cards.length, yes.left.Ana, yes.sent], [1, D + NEW, []], yes.result);
      const over = await request(there(), [key('shift+home'), type(NEW)], ['no']);
      if (more.unread) assert.deepEqual([over.cards.map((c) => !!c.field), over.left.Ana], [[true], D], over.result);
      else unsent(over, D);
      // With no field to go by, nobody can tell whose chat it is: that card shows no name, whatever the title says, and a
      // Send has no card at all.
      if (more.mute) {
        const x = there();
        x.chats.Ana.title = 'Bia curtiu sua mensagem';
        assert.deepEqual([one(no), one(await request(x, [type(NEW)], ['no']))], [['WhatsApp'], ['WhatsApp']]);
        unsent(await request(there(), [type(NEW), ...SENDS], ['yes', 'yes']), D);
      }
    }
  });
  await it('4.5 the text is told but not the cursor: what is selected stays', async () => {
    const r = await request(chats('', { away: true, sel: true, chats: { Ana: { text: D }, Bia: { text: '' } } }), [type(NEW)], ['yes']);
    assert.deepEqual([r.left.Ana, r.sent], [D + NEW, []], r.result);
  });

  await it('4.6 an e-mail with more than 2,000 letters: whole on the card, and it goes', async () => {
    assert.ok(LONG.length > 2500);
    const there = (more = {}) => { const x = mails('', more); x.chats.Ana.text = LONG; return x; };
    const r = await request(there(), SENDS, ['yes']);
    assert.deepEqual([r.cards.map((c) => [c.text, c.unread]), r.sent], [[[`ana@exemplo.com\nResumo\n${LONG}`, false]], [['Ana', LONG]]], r.result);
    // One letter near its end changes while the card is up, or right before it goes.
    const other = LONG.replace(/Fim/, 'Fin');
    const up = await request(there(), SENDS, [[(x) => { x.chats.Ana.text = other; }, 'yes'], 'no']);
    assert.deepEqual([up.cards.length, up.cards[1]?.text.endsWith('Fin da proposta.'), up.sent], [2, true, []], up.result);
    const last = await request(there({ at: [{ call: 'act', n: 1, set: { Ana: { text: other } } }] }), SENDS, ['yes', 'no']);
    assert.deepEqual([last.cards.length, last.sent], [1, []], last.result);
    // An older helper can't read it whole: nothing goes, as before.
    const old = await request(there({ old: true }), SENDS, ['yes', 'no']);
    assert.deepEqual([old.cards[0]?.unread, old.sent], [true, []], old.result);
  });

  await it('4.7 the text is only said to be there when all of it is', async () => {
    for (const [cut, stays] of [[(t) => t, true], [(t) => t.slice(0, 9), false], [(t) => t.slice(0, -1), false], [() => '', false]]) {
      const r = await request(chats(), [click('Bia'), type(NEW), ...SENDS], [[(x) => { x.chats.Bia.text = cut(x.chats.Bia.text); }, 'no']]);
      const said = r.said.join(' ');
      assert.deepEqual([said.includes(w.left), said.includes(w.lost)], [stays, !stays], `${cut(NEW)}: ${said}`);
    }
    const two = await request(chats(), [click('Bia'), type('Bom dia, '), type(NEW), ...SENDS], [[(x) => { x.chats.Bia.text = NEW; }, 'no']]);
    assert.ok(two.said.join(' ').includes(w.lost), two.said.join(' '));
  });

  await it('5 two chats with the same name, one of them out of sight in the list: no card, and nothing sent', async () => {
    for (const sidebar of [false, true]) {
      const r = await request({ open: 'A', sidebar, chats: { A: { name: 'Ana', text: NEW, lines: ['Oi, tudo bem?'] }, B: { name: 'Ana', text: '', hidden: true } } }, SENDS, ['yes']);
      unsent(r);
    }
    const r = await request({ open: 'A', chats: { A: { name: 'Ana', text: NEW }, B: { name: 'Bia', text: '', hidden: true } } }, SENDS, ['no']);
    assert.deepEqual(one(r), ['WhatsApp — Ana'], r.result);
  });
  await it('5 a name with a letter nobody sees, or one that looks just like it: no card, and nothing sent', async () => {
    for (const [a, b] of [['Ana', 'Ana\u200b'], ['Ana\u200b', 'Ana'], ['Ana\u2060', 'Bia'], ['Ana Lima', 'Ana\u00ad Lima'], ['Ana', 'Ana\u3164']]) {
      for (const untitled of [false, true]) {
        const r = await request({ ...two({ name: a, text: NEW, lines: ['Oi, tudo bem?'] }, { name: b, lines: ['Falou'] }), untitled, header: untitled }, SENDS, ['yes']);
        unsent(r, NEW, JSON.stringify([a, b, untitled]));
      }
    }
    // The marks apps put around names, and an emoji's own joiner, are nothing strange.
    const r = await request(two({ name: '\u200eAna 👩‍👧\u200f', text: NEW }, { name: 'Bia' }), SENDS, ['no']);
    assert.ok(r.cards.length === 1 && r.cards[0].app.includes('Ana 👩‍👧'), JSON.stringify(r.cards));
  });
  await it('5 a field whose text can’t be read isn’t an empty one', async () => {
    const there = () => chats('', { chats: { Ana: { text: D, unread: true }, Bia: { text: '' } } });
    const fill = await request(there(), [{ do: 'fill', field: 'Digite uma mensagem', text: NEW }], ['no']);
    assert.deepEqual([fill.cards.map((c) => !!c.field), fill.left.Ana], [[true], D], fill.result);
    const send = await request(there(), [type(NEW), ...SENDS], ['no', 'no']);
    assert.deepEqual([send.cards.length, send.sent, send.cards[0]?.field || send.cards[0]?.unread], [1, [], true], send.result);
  });
  s.child.kill();
}

await run('send-guards', [part('pt-BR', false), part('en', true)]);
