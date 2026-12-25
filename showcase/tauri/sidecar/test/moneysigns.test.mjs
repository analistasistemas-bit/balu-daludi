// The signs that a screen is about money (moneysigns.mjs): an example or two of each subject, in Portuguese and in English; a few
// everyday texts, apps and sites that aren't about money; and a long page, read in one walk. The whole screens are in
// money-screens.test.mjs. No app, no network. Run: node test/moneysigns.test.mjs
import assert from 'node:assert/strict';
import { fold, readings, speaks, from, hostOf, SECRET, OTHER_CODE, RENEWS } from '../moneysigns.mjs';

const failures = [];
const check = (what, fn) => { try { fn(); console.log(`${what} ok`); } catch (e) { failures.push(what); console.log(`${what} FAILED: ${e.message}`); } };
const all = (list, says, expected) => assert.deepEqual(list.filter((x) => says(x) !== expected), []);

// ---------- texts about money ----------
const MONEY = {
  'paying': ['Pagar agora', 'Efetuar pagamento', 'Boleto', 'Cobrança', 'Place your order', 'Amount due'],
  'buying': ['Finalizar a compra', 'Meu carrinho', 'Ver a sacola', 'Cupom de desconto', 'Frete grátis', 'Add to bag', 'Buy now with 1-Click'],
  'cards and codes': ['Cartão de crédito', 'Validade (MM/AA)', 'Digite sua senha', 'PIN', 'Código de 6 números', '3-D Secure', 'Autorizar com a biometria', 'Card ending in 4242', 'Final 4242', '•••• 4242'],
  'plans': ['Assinatura', 'Assinar o Pro', 'Renovar o plano', 'Mensalidade', 'Anuidade', 'Teste grátis de 7 dias', 'Start your free trial', 'Upgrade to Premium'],
  'moving money': ['Transferência', 'TED', 'Agência e conta', 'Favorecido', 'Depositar', 'Débito automático', 'Send money', 'Wire transfer', 'MB WAY'],
  'saving and owing': ['Empréstimo', 'Saque do FGTS', 'Poupança', 'Consórcio', 'Contratar o seguro', 'Fechar acordo da dívida', 'Refinance your loan'],
  'crypto': ['Bitcoin', 'Comprar USDT', '0x71C7...976F', 'Connect wallet'],
  'taxes and fines': ['IPVA 2026', 'Imposto de renda', 'Multa de trânsito', 'Taxa de inscrição', 'Tax return'],
  'top-ups and gifts': ['Recarga de celular', 'Comprar créditos', 'Fazer uma doação', 'Gorjeta', 'Vaquinha', 'Dízimo', 'Leave a tip'],
  'bets and auctions': ['Fazer aposta', 'Loteria', 'Dar um lance', 'Leilão', 'Place bid'],
  'games': ['1.000 V-Bucks', 'Comprar moedas', 'Buy gems'],
  'trips and food': ['Passagem aérea', 'Reservar e pagar', 'Fazer pedido', 'Book now', 'Checkout - Example'],
  'amounts': ['R$ 10', '€5', '$ 12', '1.234,56', '500 reais', 'Rs. 500', '1500 kr', 'CHF 20', '12x sem juros', 'USD 40'],
  'any place in the text': ['O total é este', 'a sua assinatura vai aqui', 'the order of things'],
  'written to escape the eye': ['P\u200bagar', 'Pаgar', 'ＰＡＧＡＲ', 'PAGAR\u00a0AGORA', 'Pagar\nagora'],
};
for (const [what, texts] of Object.entries(MONEY)) check(what, () => all(texts, speaks, true));

// ---------- names of banks, shops and ways to pay ----------
check('an app of money, by its name', () => all(['Nubank', 'Inter', 'Banco do Brasil', 'Mercado Pago', 'PayPal', 'Binance', 'Revolut'], (app) => from({ app }), true));
check('a window of money, by its title', () => all(['Itaú | Acesse sua conta', 'Mercado Livre', 'Stripe'], (title) => from({ app: 'Google Chrome', title }), true));
check('a site of money, by its address', () => all(['https://www.nubank.com.br/', 'https://meunubank.com/a', 'https://chase.com/', 'https://pay.example.com/', 'https://example.com/finalizarcompra', 'www.paypal.com/x'], (url) => from({ app: 'Safari', url }), true));

// ---------- everyday things ----------
check('everyday texts say nothing', () => all([
  '', 'Bom dia, tudo bem?', 'Criar conta', 'Conta comigo', 'Agência de viagens da Ana', 'Que lance bonito', 'Plano de aula', 'Tip: press Enter', 'A bid to be better',
  'Estou seguro disso', 'Deu crédito ao autor', '50 conto', 'Arquivo, Editar, Exibir', 'Reunião às 15:30 de 24/12/2026', 'Versão 10.15.7', '42%', '12 mensagens',
  'Salvar', 'Next', 'Reply all', 'const x = `${name}`', '~$ ls -la', 'Capítulo 3: a casa', 'The weather is nice today', 'Nota 8,5 em matemática',
], speaks, false));
check('everyday apps and sites say nothing', () => {
  all(['Finder', 'Notas', 'Mail', 'Code', 'Google Chrome', 'Slack', 'WhatsApp', 'Spotify', 'Calendário'], (app) => from({ app }), false);
  all(['https://www.wikipedia.org/wiki/Gato', 'https://github.com/a/b', 'https://mail.google.com/mail/u/0', 'https://docs.example.com/interface', 'https://news.example.com/chaser'], (url) => from({ app: 'Safari', url }), false);
  assert.equal(from({}), false);
});

// ---------- what the rest of the lock uses ----------
check('a text folds: no accents, no capitals, letters that look alike', () => {
  assert.equal(fold('Cartão É'), 'cartao e'); assert.equal(fold('Рix'), 'pix'); assert.equal(fold(null), '');
  assert.deepEqual(readings('Pagar'), ['Pagar']); assert.deepEqual(readings('a\u200bb'), ['ab', 'a b']); assert.equal(hostOf('Example.com/a'), 'example.com');
});
check('a field for a secret, a code of a place, what a "Cancel" ends', () => {
  all(['senha', 'cod. de seguranca', 'cvv', 'pin', 'password'], (s) => SECRET.test(s), true); all(['nome', 'spinner', 'cidade'], (s) => SECRET.test(s), false);
  all(['codigo postal', 'zip code'], (s) => OTHER_CODE.test(s), true); all(['assinatura', 'membership', 'seu pedido'], (s) => RENEWS.test(s), true);
});

// ---------- a long page ----------
// A rule that could get stuck would take minutes here; the limit is wide so that a busy machine doesn't fail it.
check('a page of 1 MB is read in one walk', () => {
  for (const piece of ['Uma frase comum, sem nada de mais, sobre o jardim da casa. ', 'conta plano lance ', '1 2 3 ', 'ação é ', 'a\u200b', '1234-', '. ']) {
    const page = piece.repeat(Math.ceil(1e6 / piece.length)), at = performance.now();
    speaks(page); from({ app: 'Safari', title: page });
    assert.ok(performance.now() - at < 3000, `${JSON.stringify(piece)} took ${Math.round(performance.now() - at)} ms`);
  }
  assert.equal(speaks(`${'Uma frase comum. '.repeat(60000)}Pagar`), true);
});

if (failures.length) { console.error(`moneysigns tests: ${failures.length} failed`); process.exit(1); }
console.log('moneysigns tests: passed');
