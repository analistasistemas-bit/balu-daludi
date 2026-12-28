// Ways a message could go to somebody else, or with no yes (tools.mjs settle, typedbefore.mjs): the ones a review found, each
// with what must happen instead. A text of theirs taken away: send-drafts.test.mjs; every combination: send-table-*.test.mjs.
// The windows are rereadapp.mjs's. Run: node test/send-attacks.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { logWith, rows } from './applog.mjs';
import { ALL, LEFT, NEW, OTHER, app, chats, check, click, key, mails, run, swap, two, type } from './rereadapp.mjs';

const BOX = 'Digite uma mensagem', fill = (text = NEW, field = BOX) => ({ do: 'fill', field, text });
const send = [type(NEW), click('Enviar')], ret = [type(NEW), key('return')], swapped = [swap, 'yes'];
const mine = (text) => ({ ...chats(), chats: { Ana: { text } } }), D = 'Rascunho da pessoa';
const second = (text) => ({ ...mine('Rascunho para Ana'), away: true, second: { label: 'Responder', text, focused: true } });
const NOWHERE = { untitled: true, sidebar: true }; // the name is only in the list
const one = (app, text, more = {}) => ({ app, text, unread: false, ...more });

// Nobody can tell whose chat it is: no card, nothing sent, and they are told so (in both places: said, and on the step's card).
const nameless = (r, w, left) => {
  assert.deepEqual([r.cards, r.sent, r.left], [[], [], left], r.result);
  assert.ok(r.said.length === 1 && r.said[0].startsWith(w.noName), String(r.said));
  assert.ok(r.reason?.startsWith(w.noName), r.reason);
  assert.match(r.result, /couldn't tell whose chat is open.*Don't try it another way/);
};

async function whose() {
  const { s, request, w } = await app('pt-BR', true);
  await check('1 two chats with the same name, another one opened with the card up', async () => {
    const r = await request(two({ name: 'Ana', lines: ['oi mae'] }, { name: 'Ana', lines: ['orcamento'] }, { hide: true, header: true }), send, [swapped, 'no', 'no']);
    assert.deepEqual([r.cards[0], r.cards.length, r.sent], [one('WhatsApp — Ana', NEW), 2, []], r.result);
  });
  await check('1b the same name twice in the list of chats', async () => nameless(await request(two({ name: 'Ana', lines: ['oi mae'] }, { name: 'Ana', lines: ['orcamento'] }), send, [swapped, 'yes']), w, { A: NEW, B: '' }));
  await check('2 "Turma (1)" and "Turma (2)" are two names', async () => {
    const r = await request(two({ name: 'Turma (1)' }, { name: 'Turma (2)' }), send, [swapped, 'no', 'no']);
    assert.deepEqual([r.cards.map((c) => c.app), r.sent], [['WhatsApp — Turma (1)', 'WhatsApp — Turma (2)'], []], r.result);
  });
  await check('2b the unread count next to the name of the app is no name', async () => {
    const r = await request(two({ name: 'Ana', title: 'Ana - WhatsApp (3)' }, {}), send, [[(x) => { x.chats.A.title = '(4) Ana - WhatsApp (4)'; x.chats.A.title = 'Ana - WhatsApp (4)'; }, 'yes']]);
    assert.deepEqual([r.cards, r.sent], [[one('WhatsApp — Ana', NEW)], [['A', NEW]]], r.result);
  });
  for (const [what, a, b, steps = send] of [
    ['3 numbers for names', { name: '+55 11 91111-1111' }, { name: '+55 11 92222-2222' }],
    ['4 nothing said there yet', { name: 'Ana' }, { name: 'Bia' }],
    ['4c only numbers and times', { name: 'Ana', lines: ['10:32', '150'] }, { name: 'Bia', lines: ['09:11', '900'] }],
    ['4d the same words in both', { name: 'Ana', lines: ['Bom dia', 'ok'] }, { name: 'Bia', lines: ['ok', 'Bom dia', 'Fechado'] }],
    ['5 other words in each', { name: 'Ana', lines: ['oi mae'] }, { name: 'Bia', lines: ['orcamento'] }],
    ['the same reply in both', { name: 'Ana', lines: ['Bom dia', NEW] }, { name: 'Bia', lines: ['Bom dia', NEW] }],
  ]) await check(`${what}, no name at the top`, async () => nameless(await request(two(a, b, NOWHERE), steps, [swapped, 'yes', 'yes']), w, { A: NEW, B: '' }));
  await check('4b no name, a text they wrote themselves in both: Return', async () => {
    const r = await request(two({ text: 'Pode vir amanha?', name: 'Ana' }, { text: 'Pode vir amanha?', name: 'Bia' }, NOWHERE), [key('return')], [swapped, 'yes']);
    nameless(r, w, { A: 'Pode vir amanha?', B: 'Pode vir amanha?' });
    assert.ok(!r.result.includes('Pode vir'), 'the model gets nothing of it');
  });
  await check('4e the same chats, with the name at the top: asked, and another one opened is asked about again', async () => {
    const there = () => two({ name: 'Ana', lines: ['Bom dia', 'ok'] }, { name: 'Bia', lines: ['ok', 'Bom dia', 'Fechado'] }, { ...NOWHERE, header: true });
    const yes = await request(there(), send, ['yes']);
    assert.deepEqual([yes.cards, yes.sent], [[one('WhatsApp — Ana', NEW)], [['A', NEW]]], yes.result);
    const r = await request(there(), send, [swapped, 'no']);
    assert.deepEqual([r.cards.map((c) => c.app), r.sent], [['WhatsApp — Ana', 'WhatsApp — Bia'], []], r.result);
  });
  await check('a common word, or one not in the list, at the top is no name', async () => {
    for (const header of ['Detalhes', 'online', 'Pesquisar', 'Bom dia, grupo']) nameless(await request(two({ name: 'Ana', lines: ['ok'] }, { name: 'Bia', lines: ['ok'] }, { ...NOWHERE, header }), send, ['yes']), w, { A: NEW, B: '' });
  });
  await check('two of the names in the list are at the top: nobody can tell which', async () => {
    for (const lines of [['ok'], []]) nameless(await request(two({ name: 'Ana', lines }, { name: 'Bia', lines }, { untitled: true, header: 'Ana', extra: ['Bia'] }), send, [swapped, 'yes']), w, { A: NEW, B: '' });
  });
  await check('the name goes, or is there twice, after the yes', async () => {
    const there = () => two({ name: 'Ana', lines: ['Bom dia'] }, { name: 'Bia', lines: ['Bom dia'] }, { ...NOWHERE, header: true });
    for (const change of [(x) => { x.header = false; }, (x) => { x.chats.B.name = 'Ana'; }]) {
      const r = await request(there(), send, [[change, 'yes'], 'yes']);
      assert.deepEqual([r.cards, r.sent], [[one('WhatsApp — Ana', NEW)], []], r.result);
      assert.ok(r.said.at(-1).startsWith(w.noName), String(r.said));
    }
  });
  await check('23 opened by the plan, the name only at the top, another one opened', async () => {
    const r = await request({ open: 'C', chats: { C: { text: '' }, A: { text: '' }, B: { text: '' } }, untitled: true, header: true }, [click('A'), ...send], [swapped, 'no', 'no']);
    assert.deepEqual([r.cards[0], r.sent], [one('WhatsApp — A', NEW), []], r.result);
  });
  await check('no name and a line break: nothing is typed, and no yes lets it', async () => {
    const r = await request(two({ name: 'Ana', lines: ['ok'] }, { name: 'Bia' }, NOWHERE), [type('Oi\nTudo bem?')], ['yes']);
    nameless(r, w, { A: '', B: '' });
    assert.deepEqual(r.acts, []);
  });
  await check('no name and a text that would be replaced: nothing is typed', async () => {
    for (const plan of [[fill(), click('Enviar')], [ALL, type(NEW), key('return')], [fill()]]) {
      const r = await request(two({ name: 'Ana', text: D }, { name: 'Bia' }, NOWHERE), plan, ['yes']);
      nameless(r, w, { A: D, B: '' });
      assert.deepEqual([r.acts, /Nothing was written\.$/.test(r.result)], [[], true], r.result);
    }
  });
  await check('no name: the next tries, now and when they say "send it", send nothing either', async () => {
    const there = two({ name: 'Ana', lines: ['ok'] }, { name: 'Bia', lines: ['ok'] }, NOWHERE);
    const again = await request(there, [send, [key('return')], [click('Enviar')], [{ do: 'click_at', x: 700, y: 50 }], [click('Pronto')], ret], ['yes', 'yes', 'yes', 'yes', 'yes', 'yes']);
    assert.deepEqual([again.cards, again.sent, again.left.A.startsWith(NEW)], [[], [], true], again.result);
    for (const steps of [[click('Enviar')], [key('return')], [key('cmd+enter')], [{ do: 'click_at', x: 700, y: 50 }], [click('Pronto')]]) {
      const next = await request(null, steps, ['yes', 'yes']);
      assert.deepEqual([next.cards, next.sent], [[], []], next.result);
    }
  });
  await check('the log says why, never the name or the text', async () => {
    await logWith(s.data, (l) => rows(l, 'send_stopped').length > 10);
    const logs = fs.readdirSync(s.home, { recursive: true }).filter((f) => /\d{4}-\d\d-\d\d\.log$/.test(f)).flatMap((f) => fs.readFileSync(path.join(s.home, f), 'utf8').split('\n'));
    const why = logs.filter((l) => / send_stopped /.test(l)).map((l) => l.split(' send_stopped ')[1]);
    assert.ok(why.length > 10 && why.every((x) => x === '{"why":"chat_name_not_read"}'), String([...new Set(why)]));
    // (The log of every tool has what the model asked for, and what the window had after a plan that was done.)
    for (const x of ['Ana', 'Bia', '91111', NEW, D, 'Pode vir', 'orcamento']) assert.ok(!logs.some((l) => !/ (?:tool|tool_done) /.test(l) && l.includes(x)), `"${x}" in the log`);
  });
  s.child.kill();
}

async function rest() {
  const { s, request, w } = await app('en', true);
  await check('6 the text there is the same as the new one: typed after it, and asked with both', async () => {
    const r = await request({ ...chats(), chats: { Ana: { text: NEW }, Bia: { text: '' } } }, send, ['no']);
    assert.deepEqual([r.sent.length, r.cards.every((c) => !c.text || c.text === r.left.Ana)], [0, true], `${JSON.stringify(r.cards)} ${r.left.Ana}`);
  });
  for (const [what, steps, text] of [['8 Return', [key('return')], 'Texto da resposta'], ['9 Ctrl+Enter', [key('ctrl+enter')], 'Texto da resposta'], ['10 a click', [click('Enviar')], 'Texto da resposta'], ['11 typed there', ret, '']]) {
    await check(`${what} with the cursor in a second field: what goes is what the card had`, async () => {
      const r = await request(second(text), steps, ['yes', 'no']);
      for (const [, sent] of r.sent) assert.ok(r.cards.at(-1).text === sent || r.cards.at(-1).unread, JSON.stringify(r.cards));
      const changed = await request(second(text || 'Oi'), steps, [[(x) => { x.second.text = 'Outra coisa'; }, 'yes'], 'no']);
      assert.deepEqual([changed.cards.length >= 2, changed.sent], [true, []], changed.result);
    });
  }
  await check('13 a line break after a text left there', async () => {
    const r = await request(mine('Antigo. '), [type('Oi\n')], ['yes', 'no']);
    assert.deepEqual([r.cards, r.sent], [[one('WhatsApp — Ana', undefined, { unread: true })], [['Ana', 'Antigo. Oi']]], r.result);
    const other = await request(mine('Antigo. '), [type('Oi\n')], [[(x) => { x.chats.Ana.text = 'Outro. '; }, 'yes'], 'no']);
    assert.deepEqual([other.cards.length, other.sent, other.left.Ana], [2, [], 'Outro. '], other.result);
  });
  await check('15 the text always changes: 3 cards, nothing sent', async () => {
    const r = await request(chats(LEFT), [click('Bia'), ...send], ['1', '2', '3', '4'].map((n) => [(x) => { x.chats.Bia.text += n; }, 'yes']));
    assert.deepEqual([r.cards.length, r.sent], [3, []], r.result);
  });
  await check('18 nothing of the window can be read: no card, nothing sent', async () => nameless(await request(chats('', { fail: ['ui', 'find-text', 'locate'] }), send, ['yes', 'yes', 'yes']), w, { Ana: '', Bia: '', Caio: OTHER }));
  await check('19 it can not be read after the yes: nothing sent', async () => {
    for (const fail of [['ui'], ['ui', 'find-text'], ['ui', 'find-text', 'locate']]) {
      const r = await request(chats(LEFT), [click('Bia'), ...send], [[(x) => { x.fail = fail; }, 'yes'], 'yes', 'yes']);
      assert.deepEqual([r.cards, r.sent], [[one('WhatsApp — Bia', LEFT + NEW)], []], r.result);
      assert.ok(r.said.at(-1).startsWith(w.noName), String(r.said));
    }
  });
  await check('20 an e-mail that goes to somebody else after the card', async () => {
    const r = await request(mails(LEFT), [click('Bia'), ...send], [[(x) => { x.chats.Bia.to = 'caio@exemplo.com'; }, 'yes'], 'no']);
    assert.deepEqual([r.cards.length, r.sent], [2, []], r.result);
  });
  await check('an e-mail whose To can not be read: the warning, and it only goes if nothing in it changed', async () => {
    const there = () => mails(LEFT, { open: 'Bia', noTo: true });
    const yes = await request(there(), send, ['yes']);
    assert.deepEqual([yes.cards.map((c) => [c.unread, c.text]), yes.sent], [[[true, undefined]], [['Bia', LEFT + NEW]]], yes.result);
    for (const change of [(x) => { x.chats.Bia.text += '!'; }, (x) => { x.chats.Bia.subject = 'Outro'; }, (x) => { x.chats.Bia.title = 'Caio'; }, (x) => { x.open = 'Caio'; }, (x) => { x.chats.Bia.lines = ['caio@exemplo.com']; }, (x) => { x.fail = ['ui']; }]) {
      const r = await request(there(), send, [[change, 'yes'], 'yes']);
      assert.deepEqual([r.cards.length, r.sent], [1, []], `${change} ${r.result}`);
      assert.ok(r.said.length === 1 && /couldn't confirm the e-mail/.test(r.said[0]), String(r.said));
    }
  });
  await check('another chat comes up by itself between a look and the typing', async () => {
    for (const n of [1, 2, 3, 4, 5]) {
      const named = { A: { name: 'Ana', text: '', lines: ['oi'] }, B: { name: 'Bia', text: D, lines: ['ok'] } };
      for (const plan of [send, [fill(), click('Enviar')]]) {
        const r = await request({ open: 'A', chats: structuredClone(named), at: [{ call: 'ui', n, open: 'B' }] }, plan, ['yes', 'no']);
        for (const [to, text] of r.sent) assert.deepEqual([r.cards.at(-1).app, r.cards.at(-1).text], [`WhatsApp — ${named[to].name}`, text], JSON.stringify(r));
        assert.ok(r.sent.some(([to]) => to === 'B') || r.left.B.startsWith(D), `their text is still there: ${JSON.stringify(r.left)}`);
      }
    }
  });
  await check('new lines after the yes are fine, a changed one is not', async () => {
    const there = () => two({ name: 'Ana', lines: ['oi', '150', 'digitando…', 'há 2 min'] }, {});
    const more = await request(there(), send, [[(x) => { x.chats.A.lines = ['oi', '150', 'online', 'há 3 min', 'e aí?']; }, 'yes'], 'no']);
    assert.deepEqual([more.cards.length, more.sent.length], [1, 1], more.result);
    for (const lines of [['oi', '900'], ['150', 'oi'], ['oi'], []]) {
      const r = await request(there(), send, [[(x) => { x.chats.A.lines = lines; }, 'yes'], 'no']);
      assert.deepEqual([r.cards.length, r.sent], [2, []], `${lines}: ${r.result}`);
    }
  });
  s.child.kill();
}

async function slow() {
  const { s, request } = await app('en', false, { JARVIS_TYPED_MS: '900' });
  await check('17 windows that are slow to read: nothing but what a card had goes', async () => {
    for (const [scene, plan] of [[chats(LEFT, { delay: 600 }), [click('Bia'), ...send]], [chats(LEFT, { delay: 600 }), [click('Bia'), fill(), click('Enviar')]]]) {
      const r = await request(scene, plan, [[(x) => { x.open = 'Caio'; }, 'yes'], 'no']);
      assert.deepEqual([r.sent, r.left.Caio], [[], OTHER], r.result);
      assert.ok(r.left.Bia.startsWith(LEFT), r.left.Bia);
    }
  });
  s.child.kill();
}

await run('send-attacks', [whose(), rest(), slow()]);
