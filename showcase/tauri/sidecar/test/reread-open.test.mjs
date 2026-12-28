// Write, read the window, and only then ask (reread.test.mjs), when the chat or the message is open already: with a text
// left in it, the plan types first too; with nothing there, the card comes before the typing. And what has one kind of
// window only: line breaks, several chats, several calls at once, names, a stop. Run: node test/reread-open.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mustLog, now, since } from './applog.mjs';
import { KINDS, LEFT, NEW, OTHER, app, chats, check, click, key, name, run, type } from './rereadapp.mjs';

/** The chat or message is open already, with a text left in it: typed there first too, and only then asked. */
async function openAlready(lang, skipAllow, kinds) {
  const { s, request, w } = await app(lang, skipAllow);
  for (const [kind, scene, send, card] of kinds) {
    const is = (what, fn) => check(`${lang}, Skip Allow ${skipAllow ? 'on' : 'off'}, ${kind}, open already: ${what}`, fn);
    const plan = [type(NEW), send], there = (more) => scene(LEFT, { open: 'Bia', ...more }), whole = card('Bia', LEFT + NEW);
    await is('a draft was left there', async () => {
      const r = await request(there(), plan, ['yes']);
      assert.deepEqual([r.cards, r.acts, r.sent], [[whole], [NEW, '(yes)', name(send)], [['Bia', LEFT + NEW]]], r.result);
    });
    await is('nothing left there: asked before it is typed', async () => {
      const r = await request(scene('', { open: 'Bia' }), plan, ['yes']);
      assert.deepEqual([r.cards, r.acts[0], r.sent], [[card('Bia', NEW)], '(yes)', [['Bia', NEW]]], r.result);
      const no = await request(scene('', { open: 'Bia' }), plan, ['no']);
      assert.deepEqual([no.cards, no.acts, no.sent, no.left.Bia, no.said], [[card('Bia', NEW)], ['(no)'], [], '', [w.none]], no.result);
    });
    await is('refused', async () => {
      const r = await request(there(), plan, ['no']);
      assert.deepEqual([r.cards, r.acts, r.sent, r.said], [[whole], [NEW, '(no)'], [], [w.left]], r.result);
      assert.deepEqual(r.left, { Ana: '', Bia: LEFT + NEW, Caio: OTHER }, 'the text stays, the old draft whole');
      assert.ok(r.reason?.endsWith(w.left), r.reason);
      assert.ok(!r.result.includes(LEFT.trim()), 'the model gets nothing of the draft');
    });
    await is('the text changed with the card up', async () => {
      const r = await request(there(), plan, [[(x) => { x.chats.Bia.text = 'Outro texto.'; }, 'yes'], 'yes']);
      assert.deepEqual([r.cards, r.acts, r.sent], [[whole, card('Bia', 'Outro texto.')], [NEW, '(yes)', name(send)], [['Bia', 'Outro texto.']]], r.result);
    });
    await is('another one opened with the card up', async () => {
      const r = await request(there(), plan, [[(x) => { x.open = 'Caio'; }, 'yes'], 'no']);
      assert.deepEqual([r.cards.length, r.cards[0]], [2, whole], r.result);
      assert.ok(r.cards[1].app.endsWith('— Caio'), r.cards[1].app);
      assert.deepEqual([r.sent, r.left], [[], { Ana: '', Bia: LEFT + NEW, Caio: OTHER }]);
    });
    await is('not read: nothing is typed', async () => {
      const r = await request(there({ fail: ['ui', 'find-text'] }), plan, ['no']), chat = scene === chats;
      assert.deepEqual([r.cards, r.acts, r.sent, r.left.Bia], [chat ? [] : [{ ...whole, text: undefined, unread: true }], chat ? [] : ['(no)'], [], LEFT], r.result);
      assert.ok(r.said.length === 1 && r.said[0].startsWith(chat ? w.noName : w.none), String(r.said));
    });
  }
  s.child.kill();
}

const LONG = 'Texto comprido. '.repeat(200); // more than the helper reads of a field
async function rest() {
  const { s, request, w } = await app('en', true), one = (who, text, app) => KINDS[0][3](who, text, app);
  const plan = [click('Bia'), type(NEW), click('Enviar')];
  await check('a line break is asked before it is typed', async () => {
    const r = await request(chats(LEFT), [click('Bia'), type('Oi\nTudo bem?')], ['no']);
    assert.equal(r.cards.length, 1, r.result);
    assert.ok(!r.acts.some((x) => x.includes('Tudo bem')), String(r.acts));
    assert.deepEqual([r.sent, r.left.Bia, r.said], [[], LEFT, [w.none]]);
    const yes = await request(chats(), [click('Bia'), type('Oi\nTudo bem?')], ['yes']);
    assert.deepEqual([yes.cards.length, yes.acts, yes.sent], [1, ['Bia', '(yes)', 'Oi\nTudo bem?'], [['Bia', 'Oi']]], yes.result);
  });
  await check('two chats in a plan: a yes for each, with its own text', async () => {
    const r = await request(chats(LEFT), [...plan, click('Caio'), type(NEW), key('return')], ['yes', 'yes']);
    assert.deepEqual([r.cards, r.sent], [[one('Bia', LEFT + NEW), one('Caio', OTHER + NEW)], [['Bia', LEFT + NEW], ['Caio', OTHER + NEW]]], r.result);
    const no = await request(chats(LEFT), [...plan, click('Caio'), type(NEW), key('return')], ['yes', 'no']);
    assert.deepEqual([no.sent, no.left.Caio, no.said], [[['Bia', LEFT + NEW]], OTHER + NEW, [w.left]], no.result);
  });
  await check('two sends in a row, nothing opened', async () => {
    const r = await request(chats(), [type('Um.'), key('return'), type('Dois.'), key('return')], ['yes', 'yes']);
    assert.deepEqual([r.cards, r.sent], [[one('Ana', 'Um.'), one('Ana', 'Dois.')], [['Ana', 'Um.'], ['Ana', 'Dois.']]], r.result);
  });
  await check('a line break, then Return: the second card has what is left in the box', async () => {
    const r = await request(chats(), [type('Oi\nTudo bem?'), key('return')], ['yes', 'yes']);
    assert.deepEqual([r.cards, r.sent], [[one('Ana', 'Oi\nTudo bem?'), one('Ana', 'Tudo bem?')], [['Ana', 'Oi'], ['Ana', 'Tudo bem?']]], r.result);
  });
  await check('a button the helper stops at: read again after the yes too', async () => {
    const r = await request(chats(), [type(NEW), click('Pronto')], [[(x) => { x.chats.Ana.text = 'Outro texto.'; }, 'yes'], 'yes']);
    assert.deepEqual([r.cards.map((c) => c.text), r.sent], [[NEW, 'Outro texto.'], [['Ana', 'Outro texto.']]], r.result);
  });
  await check('the name only in the window, not in its title', async () => {
    const r = await request(chats(LEFT, { untitled: true, header: true }), plan, [[(x) => { x.chats.Caio.text = LEFT + NEW; x.chats.Caio.lines = ['oi']; x.open = 'Caio'; }, 'yes'], 'no']);
    assert.deepEqual([r.cards[0], r.cards.length, r.sent], [one('Bia', LEFT + NEW), 2, []], r.result);
  });
  await check('no name anywhere: no card, and nothing sent', async () => {
    const lines = (x) => { for (const [n, c] of Object.entries(x.chats)) c.lines = [`Oi, aqui é ${n}`]; return x; };
    const r = await request(lines(chats(LEFT, { untitled: true })), plan, ['yes']);
    assert.deepEqual([r.cards, r.sent, r.left.Bia, r.said.length, r.said[0]?.startsWith(w.noName)], [[], [], LEFT + NEW, 1, true], r.result);
    const other = await request(lines(chats(LEFT, { untitled: true })), plan, [[(x) => { x.open = 'Caio'; }, 'yes'], 'no']);
    assert.deepEqual([other.cards.length, other.sent], [0, []], other.result);
  });
  await check('nothing of the window can be read: only the click that opens the chat asks (it may be a payment), nothing typed or sent', async () => {
    const r = await request(chats(LEFT, { fail: ['ui', 'find-text', 'locate'] }), plan, ['yes', 'yes', 'yes', 'yes']);
    assert.deepEqual([r.cards.map((c) => [c.unread, c.text]), r.sent, r.left.Bia], [[[false, undefined]], [], LEFT], r.result);
  });
  await check('what was read there goes to no file', async () => {
    const t = now(); await request(chats(LEFT), plan, ['no']); await mustLog(s.data, 'request_done', 1, since(t));
    let seen = 0;
    for (const f of fs.readdirSync(s.home, { recursive: true, withFileTypes: true }).filter((x) => x.isFile())) {
      const at = path.join(f.parentPath, f.name);
      let words = ''; try { if (fs.statSync(at).size < 5e6) { words = fs.readFileSync(at, 'utf8'); seen++; } } catch (e) { if (e.code !== 'ENOENT') throw e; } // renamed as it's saved
      assert.ok(!words.includes(LEFT.trim()), f.name);
    }
    assert.ok(seen);
  });
  await check('open already, a fill that would take the place of a text nobody could read: asked first', async () => {
    const r = await request(chats(LONG, { open: 'Bia', old: true }), [{ do: 'fill', field: 'Digite uma mensagem', text: NEW }, click('Enviar')], ['no']);
    assert.deepEqual([r.cards, r.acts, r.sent, r.left.Bia], [[{ ...one('Bia', NEW), field: true }], ['(no)'], [], LONG], r.result);
  });
  await check('open already, a line break: still asked before it is typed', async () => {
    const r = await request(chats(LEFT, { open: 'Bia' }), [type('Oi\nTudo bem?'), key('return')], ['no']);
    assert.deepEqual([r.cards.map((c) => c.app), r.acts, r.sent, r.left.Bia], [['WhatsApp — Bia'], ['(no)'], [], LEFT], r.result);
  });
  await check('open already, no name anywhere: no card, and nothing sent', async () => {
    const r = await request(chats(LEFT, { open: 'Bia', untitled: true }), [type(NEW), click('Enviar')], ['no']);
    assert.deepEqual([r.cards, r.sent], [[], []], r.result);
  });
  await check('two calls in the same answer: each send only with its own yes', async () => {
    const two = [[type(NEW), click('Enviar')], [click('Caio'), type(NEW), key('return')]], there = () => chats(LEFT, { open: 'Bia' });
    const cards = [one('Bia', LEFT + NEW), one('Caio', OTHER + NEW)], [a, b] = [['Bia', LEFT + NEW], ['Caio', OTHER + NEW]];
    for (const [answers, sent, acts] of [
      [['yes', 'yes'], [a, b], [NEW, '(yes)', 'Enviar', 'Caio', NEW, '(yes)', 'return']],
      [['yes', 'no'], [a], [NEW, '(yes)', 'Enviar', 'Caio', NEW, '(no)']],
      [['no', 'yes'], [b], [NEW, '(no)', 'Caio', NEW, '(yes)', 'return']],
      [['no', 'no'], [], [NEW, '(no)', 'Caio', NEW, '(no)']],
    ]) {
      const r = await request(there(), two, answers);
      assert.deepEqual([r.cards, r.sent, r.acts], [cards, sent, acts], `${answers}: ${r.result}`);
    }
  });
  await check('stopped with the card up', async () => {
    const r = await request(chats(LEFT), plan, ['stop']);
    assert.deepEqual([r.cards.length, r.sent, r.left.Bia, r.said], [1, [], LEFT + NEW, []]);
  });
  s.child.kill();
}

const halves = [KINDS.slice(0, 2), KINDS.slice(2)];
await run('reread-open', [...halves.map((kinds) => openAlready('en', true, kinds)), ...halves.map((kinds) => openAlready('pt-BR', false, kinds)), rest()]);
