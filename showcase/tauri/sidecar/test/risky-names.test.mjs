// Buttons that pay, send or erase and used to be clicked with no yes (version 1.3.0), as a plan clicks them: by name, in
// Portuguese and in English. "Reply" and "Forward" go by what is around them: in an e-mail they open one to be written; in
// a chat, Forward passes a message on, and Reply sends what is already typed. The names alone: confirm-pt.test.mjs.
import assert from 'node:assert/strict';
import { NEW, app, chats, check, click, mails, run, type } from './rereadapp.mjs';

const PAYS = ['Concluir boleto', 'Executar boleto', 'Processar boleto', 'Fazer devolução do Pix', 'Full refund', 'Partial refund', 'Autorizar transação', 'Confirmar transação', 'Approve transaction', 'Confirmar valor do Pix', 'Resgate total', 'Resgate antecipado', 'Redeem', 'Request withdrawal', 'Pedir empréstimo', 'Quitar fatura', 'Parcelar fatura', 'Antecipar parcelas', 'Vender ações', 'Sell'];
const OTHERS = ['Reenviar', 'Submit', 'Clear', 'Zerar', 'Resetar', 'Limpar carrinho'];
const FINE = ['Saldo', 'Ver fatura', 'Minhas ações', 'Transactions', 'Clear filters', 'Reenviar código'];

async function part(lang, skipAllow) {
  const { s, request } = await app(lang, skipAllow);
  const it = (what, fn) => check(`${lang}: ${what}`, fn);
  const bank = (steps, answers) => request({ ...chats('', { app: 'Banco Exemplo' }) }, steps, answers);
  const clicked = (r, name) => r.calls.some((c) => c.a?.[0] === 'act' && c.a[1].includes(JSON.stringify(name)));
  for (const name of [...PAYS, ...OTHERS]) await it(`"${name}" isn't clicked without a yes`, async () => {
    const r = await bank([click(name)], ['no']);
    assert.deepEqual([r.cards.length, clicked(r, name)], [1, false], r.result);
  });
  // (In a bank any press asks: presslock.mjs.)
  for (const name of FINE) await it(`"${name}" asks nothing, but in a bank`, async () => {
    const r = await request(chats('', { app: 'Painel' }), [click(name)], ['no']);
    assert.deepEqual([r.cards.length, clicked(r, name)], [0, true], r.result);
    const there = await bank([click(name)], ['no']);
    assert.deepEqual([there.cards.length, clicked(there, name)], [1, false], there.result);
  });
  for (const name of ['Encaminhar', 'Forward']) {
    await it(`"${name}" in a chat asks, and the card doesn't say it goes to the chat that is open`, async () => {
      const r = await request(chats(), [click(name)], ['no']);
      assert.deepEqual([r.cards.length, clicked(r, name), r.full[0]?.kind], [1, false, 'other'], r.result);
    });
    await it(`"${name}" in an e-mail opens it to be written`, async () => {
      const r = await request(mails(), [click(name)], ['no']);
      assert.deepEqual([r.cards.length, clicked(r, name)], [0, true], r.result);
    });
  }
  for (const name of ['Responder', 'Reply', 'Reply all', 'Responder a todos']) {
    await it(`"${name}" with nothing written opens a box`, async () => {
      const r = await request(chats(), [click(name)], ['no']);
      assert.deepEqual([r.cards.length, clicked(r, name)], [0, true], r.result);
    });
    await it(`"${name}" after a text was typed sends it, so it asks`, async () => {
      const r = await request(chats(), [type(NEW), click(name)], ['no']);
      assert.deepEqual([r.cards.length, clicked(r, name), r.sent], [1, false, []], r.result);
      const next = await request(null, [[type('Mais.')], [click(name)]], ['no', 'no']);
      assert.deepEqual([next.cards.length, clicked(next, name)], [1, false], next.result);
    });
    await it(`"${name}" in an e-mail opens one to be written`, async () => {
      const r = await request(mails(), [click(name)], ['no']);
      assert.deepEqual([r.cards.length, clicked(r, name)], [0, true], r.result);
    });
  }
  s.child.kill();
}

await run('risky-names', [part('pt-BR', false), part('en', true)]);
