// More ways a message could go to somebody else, or a text of theirs be lost, that a review found (tools.mjs settle and
// leaves, typedbefore.mjs asSeen, titleWho, named): what changes after the yes, titles that name nobody, a chat that didn't
// open, the same name twice in the list, a selection made before, and what they are told. The windows are rereadapp.mjs's.
// Run: node test/send-holes.test.mjs
import assert from 'node:assert/strict';
import { NEW, OTHER, app, chats, check, click, key, mails, run, two, type } from './rereadapp.mjs';

const D = 'Rascunho da pessoa', EDITED = 'Outro texto da pessoa', BOX = 'Digite uma mensagem';
const fill = (text = NEW, field = BOX) => ({ do: 'fill', field, text }), send = [type(NEW), click('Enviar')];
const mine = (text, more = {}) => ({ ...chats(), chats: { Ana: { text } }, ...more });
const mail = (text) => ({ ...mails(text), open: 'Bia' });
const NOWHERE = { untitled: true, sidebar: true }; // the window's title has no name, and the list is plain text

// A: whatever changes before any of the reads after the yes, nothing goes that the card didn't show.
async function after() {
  const { s, request } = await app('pt-BR', true);
  const plans = [
    ['chat', () => chats(''), [click('Bia'), ...send], () => ({ Bia: { text: EDITED } })],
    ['chat named at the top', () => ({ ...chats('', { untitled: true, header: true }), open: 'Bia' }), send, () => ({ Bia: { text: EDITED } })],
    ['e-mail', () => mail(''), [type(NEW), key('ctrl+enter')], () => ({ Bia: { text: EDITED } })],
    ['e-mail, To', () => mail(''), [type(NEW), key('ctrl+enter')], () => ({ Bia: { to: 'caio@exemplo.com' } })],
    ['a draft replaced', () => ({ ...chats(D), open: 'Bia' }), [fill()], () => ({ Bia: { text: EDITED } })],
  ];
  for (const [what, scene, steps, set] of plans) for (const change of what === 'e-mail, To' ? ['set'] : ['open', 'set']) for (const call of ['ui', 'find-text']) for (let n = 1; n <= 8; n++) {
    let hit = false;
    await check(`A ${what}, ${change} before ${call} ${n}`, async () => {
      const r = await request(scene(), steps, [[(x) => { x.at = [{ call, n, ...(change === 'open' ? { open: 'Caio' } : { set: set() }) }]; }, 'yes'], 'no', 'no']);
      const from = r.calls.findIndex((c) => c.said === 'yes'), to = r.calls.findIndex((c, i) => i > from && c.a?.[0] === 'act' && /Enviar|enter|fill/.test(c.a[1]));
      hit = r.calls.slice(from, to < 0 ? undefined : to).filter((c) => c.a?.[0] === call).length >= n;
      if (!hit) return;
      assert.deepEqual(r.sent, [], r.result);
      assert.equal(r.left.Caio, OTHER);
      if (what === 'a draft replaced') assert.equal(r.left.Bia, change === 'set' ? EDITED : D);
    });
    if (!hit) break;
  }
  // Nothing changed: one card, one send.
  await check('A nothing changes', async () => { const r = await request(chats(''), [click('Bia'), ...send], ['yes']); assert.deepEqual([r.cards.length, r.sent], [1, [['Bia', NEW]]], r.result); });
  s.child.kill();
}

const nameless = (r, w) => {
  assert.deepEqual([r.cards, r.sent], [[], []], r.result);
  assert.ok(r.said.length === 1 && r.said[0].startsWith(w.noName), String(r.said));
};
const goes = (r, app, who = 'A') => assert.deepEqual([r.cards.map((c) => c.app), r.sent], [[app], [[who, NEW]]], r.result);

async function whose(lang) {
  const { s, request, w } = await app(lang, true), pt = lang !== 'en';
  // B: the title.
  const titled = (title, app, more = {}) => two({ title, name: 'Ana', lines: ['oi'] }, { name: 'Bia' }, { app, ...more });
  for (const [title, name] of pt
    ? [['Bia enviou uma mensagem para você', 'Messenger'], ['Atividade - Acme - Slack', 'Slack'], ['Nova mensagem - Acme - Slack', 'Slack'], ['Amigos - Discord', 'Discord'], ['Bia mandou uma foto', 'Messenger']]
    : [['Bia sent a message', 'Messenger'], ['Threads - Acme - Slack', 'Slack'], ['New message - Acme - Slack', 'Slack'], ['Friends - Discord', 'Discord'], ['Activity | Microsoft Teams', 'Microsoft Teams']]) await check(`B ${lang} "${title}" is nobody`, async () => nameless(await request(titled(title, name, { header: false }), send, ['yes']), w));
  for (const [title, name, app] of [['geral - Acme - Slack', 'Slack', 'Slack — geral - Acme'], ['suporte-whatsapp - Acme - Slack', 'Slack', 'Slack — suporte-whatsapp - Acme'], ['Obra 12 - Cliente', 'WhatsApp', 'WhatsApp — Obra 12 - Cliente'], ['Obra 12 - Fornecedores - WhatsApp', 'WhatsApp', 'WhatsApp — Obra 12 - Fornecedores']]) await check(`B ${lang} "${title}" is somebody`, async () => goes(await request(two({ title, name: app.split(' — ')[1], lines: ['oi'] }, { name: 'Bia' }, { app: name }), send, ['yes']), app));
  // C: Ana's chat was clicked, and didn't open.
  for (const [what, second] of [['typing', pt ? 'Ana está digitando…' : 'Ana is typing…'], ['a pinned message', pt ? 'Almoço da Ana domingo' : "Ana's lunch on Sunday"]]) await check(`C ${lang} ${what}`, async () => {
    const r = await request(two({ name: 'Familia', lines: ['oi gente'] }, { name: 'Ana' }, { ...NOWHERE, stuck: 1, tops: [['Familia', 10], [second, 34]] }), [click('Ana'), ...send], ['yes']);
    assert.ok(r.cards.every((c) => c.app === 'WhatsApp — Familia'), JSON.stringify(r.cards));
    assert.ok(r.sent.length <= r.cards.length, r.result);
  });
  await check(`C ${lang} the chat that opened`, async () => goes(await request(two({ name: 'Familia', lines: ['oi gente'] }, { name: 'Ana' }, { ...NOWHERE, header: true }), [click('Ana'), ...send], ['yes']), 'WhatsApp — Ana', 'B'));
  // D: one name, two people.
  for (const row of ['Ana, 2 mensagens nao lidas', 'Ana\noi', 'Ana 09:11 ok', 'Ana 2']) await check(`D ${lang} ${JSON.stringify(row)}`, async () => nameless(await request(two({ name: 'Ana', lines: ['oi'] }, { name: 'Ana' }, { rows: { B: row } }), send, ['yes']), w));
  for (const row of ['Ana Paula', 'Mariana', 'Ana Paula, 2']) await check(`D ${lang} "Ana" with "${row}" in the list`, async () => goes(await request(two({ name: 'Ana', lines: ['oi'] }, { name: 'Ana Paula' }, { rows: { B: row } }), send, ['yes']), 'WhatsApp — Ana'));
  // E: a text that is selected.
  const all = click(pt ? 'Selecionar tudo' : 'Select All'), cut = click(pt ? 'Recortar' : 'Cut');
  for (const [what, scene, steps] of [
    ['selected by the act before', mine(D), [[key('ctrl+a')], [type(NEW)]]], ['selected with the menu', mine(D), [all, type(NEW)]], ['selected and cut with the menu', mine(D), [all, cut]],
    ['cut by the next act', mine(D), [[key('ctrl+a')], [key('ctrl+x')]]], ['selected and filled', mine(D), [[key('ctrl+a')], [fill()]]], ['selected in part', mine(D), [[key('shift+home')], [type(NEW)]]],
    ['an e-mail, selected by the act before', mail(D), [[key('ctrl+a')], [type(NEW)]]],
  ]) await check(`E ${lang} ${what}`, async () => {
    const r = await request(scene, steps, ['no', 'no']), who = scene.mail ? 'Bia' : 'Ana';
    assert.equal(r.left[who], D, r.result);
    assert.deepEqual(r.cards.map((c) => c.draft), [D], r.result);
  });
  await check(`E ${lang} selected by the person`, async () => {
    const r = await request(mine(D, { sel: true }), [type(NEW)], []);
    assert.deepEqual([r.cards, r.sent, r.left], [[], [], { Ana: D + NEW }], r.result);
  });
  await check(`E ${lang} the plan put the cursor somewhere itself`, async () => {
    const r = await request(mine(D), [key('home'), type(NEW)], []);
    assert.ok(!r.calls.some((c) => c.a?.[0] === 'act' && /"end"|cmd\+right/.test(c.a[1])), JSON.stringify(r.calls));
  });
  // F: what they are told is so.
  const both = (r, text) => { assert.deepEqual(r.said, [text]); assert.ok(r.reason?.endsWith(text === w.lost ? text.split('. ')[1] : text), r.reason); };
  await check(`F ${lang} the text is there`, async () => both(await request(chats(''), [click('Bia'), ...send], ['no']), w.left));
  await check(`F ${lang} the text went away while the card was up`, async () => both(await request(chats(''), [click('Bia'), ...send], [[(x) => { x.chats.Bia.text = ''; }, 'no']]), w.lost));
  await check(`F ${lang} the message before it was sent`, async () => {
    const r = await request(chats(D), [type('Primeira'), click('Enviar'), click('Bia'), fill('Segunda'), click('Enviar')], ['yes', 'no']);
    assert.deepEqual([r.sent, r.left.Bia], [[['Ana', 'Primeira']], D], r.result);
    both(r, w.first);
  });
  await check(`F ${lang} nothing written`, async () => both(await request(mine(D), [fill()], ['no']), w.none));
  s.child.kill();
}

await run('send-holes', [after(), whose('pt-BR'), whose('en')]);
