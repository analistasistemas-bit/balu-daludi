// Shared by the send-table-*.test.mjs (not a test itself): what must hold for every way a plan can write and send, one by
// one: the chat or e-mail open already or opened by the plan, its field empty, with a text or with one that can't be read,
// typed, filled or selected and typed over, with a name, none or the same as another, a yes or a no, another one opened
// with the card up or not. The windows are rereadapp.mjs's.
import assert from 'node:assert/strict';
import { NEW, OTHER, app, check, click, key, run, type } from './rereadapp.mjs';

const LONG = 'Texto comprido da pessoa. '.repeat(120), FIELDS = { empty: '', 'a text': 'Rascunho da pessoa. ', unreadable: LONG };
const pick = (x) => structuredClone(x);

function scene(mail, opened, field, name) {
  const to = name === 'same name' ? 'bia@exemplo.com' : 'caio@exemplo.com', lines = ['Bom dia', '10:32'], at = name === 'same name' ? 11 : 12;
  const chats = {
    A: { name: 'Ana', text: '', lines, ...(mail ? { id: 10, to: 'ana@exemplo.com', lines: [] } : {}) },
    B: { name: 'Bia', text: FIELDS[field], lines, ...(mail ? { id: 11, to: 'bia@exemplo.com', lines: [] } : {}) },
    C: { name: name === 'same name' ? 'Bia' : 'Caio', text: OTHER, lines, ...(mail ? { id: at, to, lines: [] } : {}) },
  };
  // (Read whole by today's helper; an older one can't.)
  return { mail, ...(field === 'unreadable' ? { old: true } : {}), open: opened === 'open already' ? 'B' : 'A', chats, ...(mail ? { noTo: name === 'no name' } : { untitled: true, header: name !== 'no name' }) };
}

/** Every combination of one app, with the chat open already or not, another one opened with the card up or not, and Skip Allow prompts on or off. */
export async function table(what, mail, opened, switched, skip) {
  const cases = [];
  for (const field of Object.keys(FIELDS)) for (const how of ['type', 'fill', 'select all'])
    for (const name of ['name', 'no name', 'same name']) for (const answer of ['yes', 'no']) cases.push({ opened, field, how, name, answer, switched });
  const lang = skip ? 'en' : 'pt-BR';
  let sends = 0;
  const part = async () => {
    const { s, request, w } = await app(lang, skip);
    for (let c; (c = cases.pop());) await check(Object.entries(c).map(([k, v]) => `${k}: ${v}`).join(', '), async () => {
      const box = mail ? 'Corpo da mensagem' : 'Digite uma mensagem', draft = FIELDS[c.field], over = c.how !== 'type', nobody = !mail && c.name !== 'name';
      const write = { type: [type(NEW)], fill: [{ do: 'fill', field: box, text: NEW }], 'select all': [key(process.platform === 'darwin' ? 'cmd+a' : 'ctrl+a'), type(NEW)] }[c.how];
      const seen = [], look = (x) => { seen.push(pick(x.chats)); if (c.switched && seen.length === 1) x.open = 'C'; };
      const r = await request(scene(mail, c.opened, c.field, c.name), [...(c.opened === 'to open' ? [click('Bia')] : []), ...write, click('Enviar')], [[look, c.answer], [look, 'no']]);
      const all = `${JSON.stringify(r.cards)} ${JSON.stringify(r.sent)} ${r.acts.join(' > ')} ${r.result}`.replaceAll(LONG, 'LONG'), now = r.left.B;
      // Nothing with no yes (request checks each send too), nothing to another one, nothing but what the card had.
      if (c.answer === 'no') assert.deepEqual(r.sent, [], all);
      for (const [to, text] of r.sent) {
        assert.equal(to, 'B', all);
        assert.ok(r.cards.at(-1).unread ? text === seen.at(-1).B.text : text === r.cards.at(-1).text.split('\n').at(-1), all);
      }
      // Their own text is there while they are asked, after a no, and in every other chat.
      const kept = (text) => text.startsWith(draft);
      if (seen[0]) assert.ok(kept(seen[0].B.text), `before the yes: ${all}`);
      if (c.answer === 'no' || nobody) assert.ok(kept(now), `after a no: ${all}`);
      assert.ok(r.left.C.startsWith(OTHER) && r.left.A === '', all);
      // Only a text that's really there is said to be.
      const there = Object.values(r.left).some((x) => x.includes(NEW)), says = r.said.join(' ');
      if (says.includes(w.left) || /The text is there|O texto está lá/.test(says) || /stays in the window as a draft/.test(r.result)) assert.ok(there, `${says} ${all}`);
      if (says.includes(w.none) || /Nothing was written\./.test(r.result)) assert.ok(!there, `${says} ${all}`);
      // Nobody can tell whose chat it is: no card, no send.
      if (nobody) assert.deepEqual([r.cards, r.sent, r.said.length], [[], [], 1], all);
      else assert.ok(r.cards.length, all);
      if (over && draft && !nobody) assert.ok(c.field === 'unreadable' ? r.cards[0].field : r.cards[0].draft === draft, `the text it would replace is on the card: ${all}`);
      // And what's sure does go, with that yes.
      if (c.name === 'name' && c.answer === 'yes' && !c.switched && (c.field !== 'unreadable' || over)) { assert.deepEqual([r.sent, r.cards.length], [[['B', over ? NEW : draft + NEW]], 1], all); sends++; }
    });
    s.child.kill();
  };
  await run(what, [part(), part(), part()]);
  assert.equal(sends, switched ? 0 : 8, 'what is sure does go');
}
