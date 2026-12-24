// A window's title with somebody else's name (a message that just came) never sends to the chat that's open: only a title
// that the chat's own header or box confirms does. The list of chats confirms nothing. The windows are rereadapp.mjs's.
// Run: node test/send-title.test.mjs
import assert from 'node:assert/strict';
import { NEW, app, check, click, key, run, type } from './rereadapp.mjs';

// Ana's chat is open, whatever the title says; Bia is in the list of chats.
const open = (title, more = {}) => ({ open: 'Ana', chats: { Ana: { text: '', title, lines: ['Oi, tudo bem?', 'Pode mandar'] }, Bia: { text: '', lines: ['Falou'] }, Caio: { text: '' } }, header: false, ...more });
const OFF = { rows: { Ana: 'Arquivadas' } }, ANA = { box: 'Mensagem para Ana' }, BIA = { box: 'Mensagem para Bia' }, TOP = { header: true };
const NEVER = {
  'title Bia, no name at the top': open('Bia'),
  'title Bia, Ana at the top and in the list': open('Bia', TOP),
  'title Bia, Ana at the top, not in the list': open('Bia', { ...TOP, ...OFF }),
  'title "Bia - WhatsApp", Ana at the top, not in the list': open('Bia - WhatsApp', { ...TOP, ...OFF }),
  'title "(2) Bia", Ana at the top, not in the list': open('(2) Bia', { ...TOP, ...OFF }),
  'title "WhatsApp", Ana at the top, not in the list': open('WhatsApp', { ...TOP, ...OFF }),
  'title Bia, Ana at the top and in the box': open('Bia', { ...TOP, ...ANA }),
  'title Bia, Ana in the box, not in the list': open('Bia', { ...ANA, ...OFF }),
  // The top and the box don't agree.
  'title and box Bia, Ana at the top, not in the list': open('Bia', { ...TOP, ...BIA, ...OFF }),
  'title and box Bia, Ana at the top': open('Bia', { ...TOP, ...BIA }),
  'title and top Ana, Bia in the box': open('Ana', { ...TOP, ...BIA }),
  'title "WhatsApp", Ana at the top, Bia in the box': open('WhatsApp', { ...TOP, ...BIA, ...OFF }),
};
const SENDS = {
  'title and top': [open('Ana', TOP), 'Ana'],
  'title and box': [open('Ana', ANA), 'Ana'],
  'title and top, not in the list': [open('Ana', { ...TOP, ...OFF }), 'Ana'],
  'title, top and box': [open('Ana', { ...TOP, ...ANA }), 'Ana'],
  'top and box, title "WhatsApp"': [open('WhatsApp', { ...TOP, ...ANA }), 'Ana'],
  'title "Ana - Acme"': [open('Ana - Acme', TOP), 'Ana - Acme'],
  ...Object.fromEntries(['Bia - WhatsApp', '(2) Bia'].map((t) => [`title "${t}", Bia open`, [{ ...open('', TOP), open: 'Bia', chats: { Ana: { text: '' }, Bia: { text: '', title: t, lines: ['Falou'] } } }, 'Bia']])),
};

async function part(lang) {
  const { s, request, w } = await app(lang, false);
  for (const send of [click('Enviar'), key('return')]) {
    const by = send.text ?? send.key;
    for (const [what, scene] of Object.entries(NEVER)) await check(`${lang}, ${by}: ${what}`, async () => {
      const r = await request(structuredClone(scene), [type(NEW), send], ['yes', 'yes', 'yes']);
      assert.deepEqual([r.sent, r.cards, r.left.Ana], [[], [], NEW], r.result); // written, not sent
      assert.ok(r.said.some((t) => t.startsWith(w.noName)), String(r.said));
    });
    for (const [what, [scene, who]] of Object.entries(SENDS)) await check(`${lang}, ${by}: ${what}`, async () => {
      const no = await request(structuredClone(scene), [type(NEW), send], ['no']);
      assert.deepEqual([no.sent, no.cards.map((c) => [c.app, c.text])], [[], [[`WhatsApp — ${who}`, NEW]]], no.result);
      const yes = await request(structuredClone(scene), [type(NEW), send], ['yes']);
      assert.deepEqual([yes.sent, yes.cards.length], [[[scene.open, NEW]], 1], yes.result);
    });
  }
  // The title turns into a notice while the card is up: the last look before the send sees it.
  await check(`${lang}: a notice comes with the card up`, async () => {
    const r = await request(open('Ana', TOP), [type(NEW), click('Enviar')], [[(x) => { x.chats.Ana.title = 'Bia'; }, 'yes'], 'yes', 'yes']);
    assert.deepEqual([r.sent, r.cards.map((c) => c.app)], [[], ['WhatsApp — Ana']], r.result);
  });
  s.child.kill();
}
await run('send-title', [part('pt-BR'), part('en')]);
