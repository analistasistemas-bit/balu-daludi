// Clicking a payment button ("Submit payment", "Compre agora") waits for a yes on the pay card, whatever the button calls
// it, with Skip Allow prompts on and off: nothing runs before the answer, a no never clicks, a yes clicks once. End to
// end: the real sidecar, a scripted model and a stand-in for the hands helper. No network, no real screen, no real money.
// Run: JARVIS_LANG=en node test/pay-click.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isAsk, isDone, killAll, ready, scriptedModel, sidecar } from './scriptedmodel.mjs';
import { wholeRead } from './wholeread.mjs';

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-pay-')));
process.on('exit', () => { killAll(); fs.rmSync(TMP, { recursive: true, force: true }); });

const PAY = ['Quitar', 'Quitar tudo', 'Quitar meu saldo', 'Quitar R$ 100', 'Parcelar', 'Parcelar em 3x', 'Quitar com desconto', 'Parcelar no cartão', 'Confirmar o valor', 'Confirm amount', 'Efetivar boleto', 'Devolver dinheiro', 'Estornar Pix', 'Reembolsar', 'Refund', 'Issue refund', 'Return Pix', 'Efetivar Pix', 'Devolver o Pix', 'Confirmar resgate', 'Realizar um investimento', 'Autorizar empréstimo', 'Enviar dinheiro', 'Autorizar fatura', 'Send money', 'Accept loan', 'Confirm investment', 'Move money', 'Solicitar TED', 'Autorizar Pix', 'Aprovar uma TED', 'Liberar DOC', 'Repetir a transferência', 'Aceitar novo saque', 'Autorizar débito automático', 'Confirmar boleto', 'Solicitar empréstimo', 'Fazer um depósito', 'Release the wire', 'Repeat withdrawal', 'Cancel payment', 'Make a deposit', 'Approve bill', 'Submit payment', 'Make a payment', 'Submit your order', 'Order now', 'Rent for $3.99', 'Place bid', 'Start subscription', 'Add funds', 'Launch campaign',
  'Compre agora', 'Pague agora', 'Pague com Pix', 'Enviar pagamento', 'Alugar por R$ 9,90', 'Dar lance', 'Ativar plano', 'Adicionar saldo', 'Ativar campanha',
  'Rent movie HD $3.99', '$4.99 Get', 'Alugar filme por R$ 9,90', 'Obter por 4,99 €', 'Upgrade your plan', 'Resume subscription', 'Assine o plano agora', 'Mudar de plano', 'Top up', 'Recarregar celular', 'Boost post', 'Turbinar publicação', 'Começar campanha', 'Place my first order',
  'Concluir reserva', 'Complete booking', 'Reservar agora', 'Garanta já', 'Compre com 1 clique', 'Pague sua conta agora', 'Submit secure payment', 'Upgrade to Pro', 'Impulsionar', 'Make an offer', 'Sell now', 'Vender agora',
  'Fazer aposta', 'Fazer uma aposta', 'Place bet', 'Place your bet', 'Apostar', 'Apostar agora', 'Aposte agora', 'Bet now',
  'Upgrade', 'Renovar', 'Começar avaliação grátis', 'Fazer oferta', 'Enviar oferta', 'Finish booking', 'Finish order', 'Change plan', 'Get Premium',
  'Confirmar aposta', 'Confirm bet', 'Place bets', 'Fazer apostas', 'Reservar', 'Depositar', 'Upgrade to Max', 'Upgrade to Business', 'Recharge now', 'Recarregar moedas', 'Pedir de novo', 'Order again', 'Confirmar UberX', 'Solicitar viagem', 'Aceitar oferta', 'Finalizar pedido', 'Fazer pedido',
  'Autorizar débito', 'Aceitar a proposta', 'Investir R$ 100', 'Resgatar…', 'Aplicar meu dinheiro', 'Alterar meu plano', 'Trocar de plano', 'Atualizar assinatura', 'Fazer downgrade', 'Agendar Pix', 'Programar transferências', 'Schedule a transfer', 'Reagendar pagamento', 'Reschedule payments',
  'Programar boletos', 'Agendar uma TED', 'Fazer uma TED', 'Fazer novo Pix', 'Mandar um Pix', 'Enviar TED', 'Send a wire', 'Make wire transfers', 'Transferir via TED', 'Make a wire transfer', 'Agendar DOC', 'Agendar saque', 'Schedule a new bill payment', 'Resgatar cupom e pagar', 'Atualizar plano de aula por R$ 10', 'Alterar assinatura do plano', 'Resgatar código e pagar'];
const DELETE = ['Clear data', 'Limpar dados', 'Empty Spam', 'Limpar spam', 'Clear cache and data', 'Clear storage', 'Limpar cookies',
  'Não Salvar', 'Nao salvar', 'Don\'t Save', 'Don’t Save', 'Fechar sem salvar', 'Close without saving', 'Limpar Eliminados', 'Limpar mensagens', 'Clear third-party cookies', 'Empty'];
// One or two of each kind: confirm-pt.test.mjs has them all.
const SEND = ['Submit form', 'Enviar o formulário', 'Enviar docs', 'Programar envio…', 'Agendar o seu e-mail', 'Reagendar mensagem', 'Agendar publicação', 'Programar postagens', 'Schedule send', 'Reschedule the email', 'Schedule posts', 'Agendar', 'Schedule', 'Post', 'Repostar', 'Agendar uma nova mensagem', 'Agendar campanha', 'Schedule reply', 'Agendar stories', 'Schedule new post', 'Post a comment', 'Post reply', 'Schedule for later', 'Enviar documento', 'Enviar comprovante do Pix'];
const DIRECT = ['Solicitar reembolso', 'Ver estorno', 'Request a refund', 'Refund policy', 'Efetivar matrícula', 'Devolver produto', 'Confirmar resgate de cupom', 'Ver investimentos', 'Baixar fatura', 'Solicitar Pix', 'View bill', 'Redeem coupon', 'Liberar acesso', 'Aceitar convite', 'Processar DOC', 'Start wireframe', 'Release notes', 'Order history', 'Meus pedidos', 'Payment methods', 'Pagamentos', 'Ver planos', 'Submit feedback', 'Ver parcelas', 'Quitar filtro', 'Quitar 3 filtros', 'Confirmar valor do filtro', 'Baixar formulário', 'Importar dados', 'Spam', 'Get started', 'Tênis R$ 199,90', 'Recarregar página', 'Ativar plano de fundo', 'Minhas reservas', 'Ver ofertas', 'Storage',
  'Não salvar senha', 'Não salvar neste dispositivo', 'Don\'t save password', 'Salvar', 'Save', 'Salvar como', 'Minhas apostas', 'My bets', 'Bet slip', 'Aposta', 'Alphabet now',
  'Submit job offer', 'Submit work order', 'Confirm sort order', 'Confirm reservation details', 'Fazer upgrade do navegador', 'Retomar plano de leitura', 'Make default payment method', 'Oferta do dia', 'Clear all filters', 'Auto-renew subscription',
  'Get $10 off', 'Obter cupom de R$ 20', 'Complete this offer form', 'Top-up history', 'Retomar plano de aula', 'Começar plano de estudos', 'Assine nossa newsletter agora',
  'Agendar reunião', 'Reagendar', 'Schedule a meeting', 'Scheduled posts', 'Post schedule', 'Pagamentos agendados', 'Alterar plano de fundo', 'Minha assinatura', 'Investimentos', 'Empty state', 'Resgatar cupom', 'Atualizar plano de aula', 'Aceitar proposta de horário', 'Alterar plano de fundo da mesa…', 'Resgatar pontos', 'Alterar assinatura de e-mail', 'Alterar o plano de fundo da área de trabalho', 'Atualizar plano de projeto', 'View post comments', 'Agendar nova reunião', 'Baixar DOC', 'Fazer documento', 'Mandar mensagem'];
// These names are about money by themselves, so on a page with them any press waits for a yes (presslock.mjs).
const MONEY = ['Request a refund', 'Refund policy', 'Confirmar resgate de cupom', 'Ver investimentos', 'Baixar fatura', 'Solicitar Pix', 'View bill', 'Order history', 'Meus pedidos', 'Payment methods', 'Pagamentos',
  'Ver parcelas', 'Quitar filtro', 'Quitar 3 filtros', 'Confirmar valor do filtro', 'Tênis R$ 199,90', 'Submit work order', 'Confirm sort order', 'Make default payment method', 'Auto-renew subscription', 'Get $10 off', 'Obter cupom de R$ 20',
  'Assine nossa newsletter agora', 'Pagamentos agendados', 'Minha assinatura', 'Investimentos', 'Resgatar cupom', 'Resgatar pontos', 'Alterar assinatura de e-mail',
  'Aceitar proposta de horário', 'Aposta', 'Bet slip', 'Confirm reservation details', 'Fazer upgrade do navegador', 'Liberar acesso', 'Minhas apostas', 'My bets', 'Oferta do dia', 'Redeem coupon', 'Retomar plano de aula', 'Retomar plano de leitura', 'Solicitar reembolso', 'Top-up history', 'Ver planos'];
// An email of several paragraphs, longer than a card shows at once.
const EMAIL = ['Olá, equipe!', ...Array.from({ length: 30 }, (_, i) => `Parágrafo ${i + 1}: ${'o orçamento da reforma, com ação e preço. '.repeat(6)}`), 'Até amanhã 👋\nEquipe'].join('\n\n');
const LABELS = [...PAY, ...DELETE, ...SEND, ...DIRECT];
// A stand-in for each of the two sidecars, with its own log of what ran. Each click is in an app of its own, whose whole
// reading has only that button.
const hands = (name) => {
  const log = path.join(TMP, `${name}.jsonl`), file = path.join(TMP, `${name}.mjs`), shown = path.join(TMP, `${name}.json`);
  fs.writeFileSync(file, `import fs from 'node:fs'; const a = process.argv.slice(2), wholeRead = ${wholeRead};
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(a) + '\\n');
// The message has what this app's acts typed: a field's value comes with 80 characters, its whole text with find-text, up to 2000.
let body = '';
for (const c of fs.readFileSync(${JSON.stringify(log)}, 'utf8').trim().split('\\n').map((l) => JSON.parse(l)).filter((c) => c[0] === 'act')) for (const x of JSON.parse(c[1]).steps) body = x.do === 'type' ? body + x.text : x.text === 'Programar envio' ? '' : body;
const shown = JSON.parse(fs.readFileSync(${JSON.stringify(shown)}, 'utf8'));
const mail = a.some((x) => /Mail|window"?:8(?!\\d)/.test(x)), said = [...body], window = { id: mail ? 8 : shown.id, app: mail ? 'Mail' : 'Loja ' + shown.id, title: mail ? 'Nova mensagem' : 'Vitrine', bounds: [0, 0, 800, 600] };
const controls = ${JSON.stringify(LABELS)}.map((label, i) => ({ id: i + 1, role: 'button', label, bounds: [10, 10 + 20 * i, 180, 18] }));
if (mail) controls.push({ id: 901, role: 'text field', label: 'Para', bounds: [300, 10, 400, 24] }, { id: 902, role: 'text area', label: 'Corpo da mensagem', bounds: [300, 40, 400, 300], focused: true, ...(body ? { value: said.slice(0, 80).join('') } : {}) });
let o = { ok: true, window };
if (a[0] === 'ui') o = { ok: true, window, controls, texts: mail ? ['Para', 'Nova mensagem'] : [] };
if (a[0] === 'find-text') o = { ok: true, window, matches: body.includes(a[2]) ? [{ text: said.slice(0, 80).join(''), name: said.slice(0, 2000).join(''), ...(said.length > 2000 ? { cut: true } : {}), role: 'text area', bounds: [300, 40, 400, 300] }] : [] };
if (a[0] === 'windows') o = { ok: true, windows: [{ ...window, frontApp: true }] };
if (a[0] === 'front') o = { ok: true, app: window.app, title: window.title };
if (a[0] === 'act') o = { ok: true, done: JSON.parse(a[1]).steps.map((s) => s.do), window, controls, texts: [] };
if (a[2] === 'all') o.controls = controls.filter((c) => c.id > 900 || c.label === (mail ? 'Programar envio' : shown.label));
console.log(JSON.stringify(wholeRead(a, o)));
`);
  // Somebody empties the message.
  const clear = () => fs.appendFileSync(log, `${JSON.stringify(['act', JSON.stringify({ steps: [{ do: 'click_text', text: 'Programar envio' }] })])}\n`);
  const show = (label, id) => fs.writeFileSync(shown, JSON.stringify({ label, id }));
  show('', 7);
  return { file, clear, show, plans: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((c) => c[0] === 'act').map((c) => JSON.parse(c[1]).steps) : []) };
};

const model = await scriptedModel(), failures = [];
try {
  // Skip Allow on and off at once: each has its own sidecar, home and helper.
  await Promise.all([true, false].map(async (skipAllow) => {
    const { file, plans, clear, show } = hands(`hands-${skipAllow}`);
    const s = await sidecar({ settings: { allowActions: true, skipAllow }, prefix: 'jarvis-pay-e2e-', env: { JARVIS_HANDS: file } });
    await ready(s, model.baseUrl);
    let k = 0;
    // One click on the label, by its words or (byId) by the id a read of the window gave it.
    const turn = async (label, answer, byId = false) => {
      const marker = `p${skipAllow}${++k}`, act = byId ? `${marker}>` : marker, from = s.out.length, before = plans().length;
      show(label, 100 + k);
      if (byId) model.queue(marker, 'read_window', {});
      model.queue(act, 'act_in_app', { target: 'front', steps: [byId ? { do: 'click', id: LABELS.indexOf(label) + 1 } : { do: 'click_text', text: label }] });
      s.send({ type: 'voice', text: `please [[${marker}]]` });
      const first = await s.next((m) => isAsk(m) || isDone(m), `${label} asking or finishing`, from, 30000);
      const ask = isAsk(first) ? first.msg : null, early = plans().length - before;
      if (ask) {
        // The app ignores a yes that comes right after a click of its own (HANDS_QUIET_MS, sidekick.mjs), as a person's never does.
        if (answer === 'yes') await new Promise((r) => setTimeout(r, 1000));
        s.send({ type: 'answer', id: ask.id, text: answer, via: 'click', from: 'overlay', nonce: ask.review?.nonce });
        await s.next(isDone, `the reply after ${label}`, from, 30000);
      }
      return { review: ask?.review, early, ran: plans().slice(before), result: model.resultFor(act) ?? '' };
    };
    const check = async (what, fn) => { const name = `Skip Allow ${skipAllow ? 'on' : 'off'}: ${what}`; try { await fn(); console.log(`${name} ok`); } catch (e) { failures.push(`${name}: ${e.message}`); } };
    for (const [i, label] of [...PAY, ...DELETE, ...SEND].entries()) {
      await check(`"${label}" asks`, async () => {
        const no = await turn(label, null, i % 3 === 0);
        assert.ok(no.review, `no card, ${no.ran.length} plan(s) ran`);
        assert.deepEqual([no.review.kind, no.review.target], [PAY.includes(label) ? 'pay' : SEND.includes(label) ? 'send' : 'delete', label]);
        assert.equal(no.early, 0, 'nothing ran before the answer');
        assert.equal(no.ran.length, 0, 'a no never clicks');
        assert.match(no.result, /said no/);
      });
    }
    for (const label of ['Submit payment', 'Compre agora']) {
      await check(`a yes to "${label}" clicks once`, async () => {
        const yes = await turn(label, 'yes');
        assert.equal(yes.review?.kind, 'pay');
        assert.equal(yes.early, 0);
        assert.deepEqual(yes.ran, [[{ do: 'click_text', text: label, confirmed: true }]]);
      });
    }
    for (const [i, label] of DIRECT.entries()) {
      const asks = MONEY.includes(label);
      await check(`"${label}" ${asks ? 'asks, as any press where there is money' : 'goes ahead'}`, async () => {
        const r = await turn(label, null, i % 3 === 0);
        assert.equal(r.review?.target, asks ? label : undefined);
        assert.equal(r.ran.length, asks ? 0 : 1);
      });
    }
    // The email typed, then "Programar envio": the click's card has all of it, and nothing runs before it. Once typed,
    // it's more than the helper reads (2000 characters), so it can't be told to be the one on the card: one more asks,
    // with no text, and not even its yes clicks: nobody can tell that it's still the same.
    for (const answers of [[null], ['yes', 'yes'], ['yes', null]]) {
      await check(`a long email and "Programar envio", ${answers.map((x) => x ?? 'no').join(', ')}`, async () => {
        const marker = `m${skipAllow}${++k}`, before = plans().length, cards = [];
        let from = s.out.length;
        model.queue(marker, 'act_in_app', { target: 'Mail', steps: [{ do: 'type', text: EMAIL }, { do: 'click_text', text: 'Programar envio' }] });
        s.send({ type: 'voice', text: `please [[${marker}]]` });
        for (;;) {
          const m = await s.next((x) => isAsk(x) || isDone(x), 'a card or the reply', from, 30000);
          if (isDone(m)) break;
          assert.deepEqual(plans().slice(before).flat().map((x) => x.do), cards.length ? ['type'] : [], 'what ran before this answer');
          from = s.out.indexOf(m) + 1;
          cards.push(m.msg.review);
          await new Promise((r) => setTimeout(r, 1000));
          s.send({ type: 'answer', id: m.msg.id, text: answers[cards.length - 1] ?? null, via: 'click', from: 'overlay', nonce: m.msg.review.nonce });
        }
        const ran = plans().slice(before).flat();
        clear();
        assert.deepEqual(cards.slice(0, 1).map((c) => [c.kind, c.target, c.text === EMAIL, c.textMore ?? 0]), [['send', 'Programar envio', true, 0]]);
        assert.deepEqual(cards.slice(1).map((c) => [c.kind, c.target, c.text ?? '']), answers.length > 1 ? [['send', 'Programar envio', '']] : []);
        if (answers.length > 1) assert.equal(ran.shift().text, EMAIL);
        assert.deepEqual(ran, []);
        if (answers.at(-1)) assert.match(model.resultFor(marker), /couldn't be confirmed after the yes.*nothing was sent/);
      });
    }
    s.child.kill();
  }));
} finally { killAll(); model.close(); }
assert.equal(failures.length, 0, `\n- ${failures.join('\n- ')}`);
console.log('pay-click tests: passed');
process.exit(0);
