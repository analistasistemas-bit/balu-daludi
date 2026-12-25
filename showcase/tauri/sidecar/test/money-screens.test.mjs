// Which screens count as being about money (presslock.mjs moneyScreen): made-up payment pages, in Portuguese and in English,
// some with no currency sign, all do; a sign far down a long page does too; one that wasn't read to the end does.
// Everyday screens (mail, calendar, a long article, school marks…) don't: nothing would ask there for no reason (three known ones do).
// Also how long it takes on a page of 1 MB. No app, no network. Run: node test/money-screens.test.mjs
// PRESSLOCK=<file>: another copy of the lock.
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const from = process.env.PRESSLOCK ? pathToFileURL(path.resolve(process.env.PRESSLOCK)).href : '../presslock.mjs';
const { moneyScreen, mustAsk } = await import(from);
const failures = [];
const check = (what, fn) => { try { fn(); console.log(`${what} ok`); } catch (e) { failures.push(`${what}: ${e.message}`); console.log(`${what} FAILED: ${e.message}`); } };

const controlsOf = (names) => names.map((n, i) => (n.startsWith('_') ? { id: i + 1, role: 'text field', label: n.slice(1), name: n.slice(1), value: '' } : { id: i + 1, role: 'button', label: n, name: n }));
// A screen: the app, the title, the page's address, its text and its controls ('_Name': a field). What the controls say is in
// `all` too, as the helper gives it.
const screen = (app, title, url, lines, names) => ({ ok: true, window: { id: 7, app, title }, url, whole: true, bar: [], all: [...lines, ...names.map((n) => n.replace(/^_/, ''))], controls: controlsOf(names) });
const W = 'Google Chrome';

// ---------- payment screens ----------
const MONEY = {
  'banco: Pix, valor': screen('Meu Banco', 'Pix', '', ['Quanto você quer transferir?', 'R$ 0,00', 'Disponível na conta: R$ 1.250,30'], ['_Valor', 'Continuar']),
  'banco: Pix, revisão': screen('Meu Banco', 'Revisar', '', ['Você vai enviar', 'R$ 120,00', 'para Ana Souza', 'Hoje, sem custo'], ['Está certo', 'Voltar']),
  'banco: Pix sem símbolo': screen('Meu Banco', 'Pix', '', ['Para quem você quer mandar?', 'Ana Souza', 'Chave: ana@example.com'], ['_Chave Pix', 'Avançar']),
  'banco: Pix copia e cola': screen(W, 'Copia e cola', 'https://loja.example.com/fim', ['Copie o código e abra o app do seu banco', 'Pix copia e cola'], ['Copiar código', 'Já fiz']),
  'banco: senha do cartão, sem valor': screen('Meu Banco', 'Confirmação', '', ['Digite a senha do cartão para terminar o pagamento'], ['_Senha', 'Pronto']),
  'banco: transferência, sem símbolo': screen(W, 'Meu Banco', 'https://www.example.com/', ['Transferência', 'De: conta corrente', 'Para: Bruno Lima', 'Quando: hoje'], ['Seguir']),
  'banco: transferência só com número': screen('App', 'Resumo', '', ['Bruno Lima', '1.500,00', 'Hoje'], ['Seguir']),
  'banco: TED': screen('Meu Banco', 'TED', '', ['Agência 0001', 'Conta 12345-6', 'Valor: 300,00'], ['Enviar']),
  'banco: empréstimo': screen('Meu Banco', 'Empréstimo pessoal', '', ['Você recebe 5.000,00 e paga em 24 parcelas'], ['Quero contratar']),
  'banco: investir': screen('Corretora', 'Aplicar', '', ['Tesouro Selic 2029', 'Aplicação mínima R$ 150,00'], ['_Quanto aplicar', 'Aplicar']),
  'boleto, linha digitável': screen('Meu Banco', 'Pagar boleto', '', ['Digite o código de barras', 'Vencimento 10/01/2027'], ['_Código', 'Continuar']),
  'boleto, revisão': screen(W, 'Boleto', '', ['Beneficiário: Escola Modelo', 'Vencimento: 10/01/2027', 'Boleto pronto para pagamento'], ['Agendar', 'Agora']),
  'fatura do cartão': screen('Meu Banco', 'Fatura', '', ['Fatura de dezembro', 'Vence em 5 dias', 'R$ 842,17'], ['Ver opções']),
  'loja: carrinho': screen(W, 'Carrinho', 'https://loja.example.com/carrinho', ['Fone sem fio', 'R$ 199,90', 'Subtotal R$ 199,90'], ['Continuar']),
  'loja: fechar pedido, sem símbolo': screen(W, 'Loja Modelo', 'https://loja.example.com/x', ['Forma de pagamento', 'Cartão de crédito', 'Boleto'], ['Fechar pedido']),
  'loja: campos do cartão': screen(W, 'Loja Modelo', 'https://loja.example.com/x', ['Seus dados'], ['_Número do cartão', '_Validade', '_CVV', 'Pronto']),
  'loja: parcelamento': screen(W, 'Loja Modelo', '', ['Escolha como dividir', '10x de 19,99 sem juros', '12x de 17,45'], ['Escolher']),
  'loja: comprar com 1 clique': screen(W, 'Fone sem fio', '', ['Chega amanhã', 'BRL 199'], ['Comprar agora']),
  'assinatura, pt': screen(W, 'Streaming Modelo', '', ['Plano Família', 'R$ 34,90/mês', 'Renova todo mês'], ['Começar']),
  'assinatura, teste grátis': screen(W, 'Streaming Modelo', '', ['7 dias grátis, depois 34,90 por mês'], ['Começar grátis']),
  'app store, pt': screen('App Store', 'Assinar', '', ['Confirmar assinatura', 'Clique duas vezes para pagar'], ['Assinar']),
  'doação': screen(W, 'Ajude', '', ['Escolha quanto doar', 'R$ 20', 'R$ 50'], ['Doar']),
  'táxi': screen('Corridas', 'Viagem', '', ['Chega em 4 min', 'R$ 18,40'], ['Chamar']),
  'recarga de celular': screen('Meu Banco', 'Recarga', '', ['Número (11) 90000-0000', 'R$ 30'], ['Recarregar']),
  'bank: transfer': screen('My Bank', 'Transfer', '', ['From: Checking', 'To: Alex Doe'], ['_Amount', 'Next']),
  'bank: transfer review, only a number': screen('My Bank', 'Review', '', ['Alex Doe', '1,500.00', 'Today'], ['Looks good']),
  'bank: wire': screen('My Bank', 'Wire', '', ['Recipient: Alex Doe', 'USD 2,000.00', 'Fee: USD 25'], ['Submit']),
  'bank: bill pay': screen(W, 'Bill pay', 'https://bank.example.com/', ['Electric company', 'Due Jan 10'], ['Schedule']),
  'shop: cart': screen(W, 'Cart', 'https://shop.example.com/cart', ['Headphones', '$49.99', 'Subtotal $49.99'], ['Continue']),
  'shop: checkout, no sign': screen(W, 'Example Shop', 'https://shop.example.com/checkout', ['Payment method', 'Shipping address', 'Review'], ['Place order']),
  'shop: card fields': screen(W, 'Example Shop', 'https://shop.example.com/x', ['Your details'], ['_Card number', '_Expiration date', '_Security code', 'Done']),
  'shop: installments': screen(W, 'Example Shop', '', ['4 interest-free payments of 12.50'], ['Choose']),
  'shop: euro': screen(W, 'Example Shop', '', ['Kopfhörer', '49,99 €'], ['Weiter']),
  'shop: pound': screen(W, 'Example Shop', '', ['Headphones', '£39'], ['Next']),
  'shop: yen': screen(W, 'Example Shop', '', ['ヘッドホン', '¥4,980'], ['次へ']),
  'shop: rupee': screen(W, 'Example Shop', '', ['Headphones', '₹1,999'], ['Next']),
  'subscription': screen(W, 'Example Music', '', ['Premium', '$10.99/month', 'Cancel anytime'], ['Get started']),
  'subscription, no sign': screen(W, 'Example Music', '', ['Your subscription renews on January 5', 'Billing: card ending in 4242'], ['Change plan']),
  'app store': screen('App Store', 'Purchase', '', ['Confirm your in-app purchase', 'Double click to pay'], ['Confirm']),
  'wallet: crypto': screen('Wallet', 'Send', '', ['0.05 BTC', 'Network fee 0.0001 BTC'], ['Confirm']),
  'PayPal, sem outro sinal': screen(W, 'Review', 'https://www.paypal.com/x', ['Hi, Alex', 'Example Shop'], ['Continue']),
  'Stripe, só o endereço': screen(W, 'Example', 'https://checkout.stripe.com/c/x', ['Hi, Alex'], ['Continue']),
  'banco, só o endereço': screen(W, 'Bem-vindo', 'https://www.nubank.com.br/', ['Olá, Ana'], ['Seguir']),
  'só um campo de senha': { ...screen(W, 'Quase lá', '', ['Olá, Ana'], ['Seguir']), controls: [{ id: 1, role: 'password field', label: '', name: '' }, { id: 2, role: 'button', label: 'Seguir', name: 'Seguir' }] },
  'só um campo "Senha"': screen('App', 'Quase lá', '', ['Olá, Ana'], ['_Senha', 'Seguir']),
  'só um campo de código por SMS': screen('App', 'Quase lá', '', ['Olá, Ana'], ['_Código por SMS', 'Seguir']),
  'only a code field': screen(W, 'Almost there', '', ['Hi, Alex'], ['_Verification code', 'Next']),
  'assinatura, sem centavos': screen(W, 'Clube Modelo', '', ['Plano Família', '35 por mês'], ['Começar']),
  'assinatura, por ano': screen(W, 'Clube Modelo', '', ['Assinatura anual', 'Renova todo ano'], ['Começar']),
  'subscription, no cents': screen(W, 'Example Music', '', ['Premium', '12 per month'], ['Get started']),
  'subscription, a year': screen(W, 'Example Music', '', ['Yearly plan', '99/year'], ['Get started']),
  'app de banco, só o nome': screen('Nubank', 'Início', '', ['Olá, Ana'], ['Seguir']),
};
check(`payment screens: all of them (${Object.keys(MONEY).length})`, () => {
  const missed = Object.entries(MONEY).filter(([, s]) => moneyScreen(s) !== true).map(([n]) => n);
  assert.deepEqual(missed, [], `${missed.length} not seen as about money: ${missed.join('; ')}`);
});

// ---------- the sign is far from the start, or in one place only ----------
const plain = (more = {}) => ({ ...screen('Notas', 'Lista', '', ['Leite e pão', 'Ligar para a Ana'], ['Ok', '_Nome']), ...more });
const WORDS = 'o gato dormiu perto da janela enquanto a chuva caía devagar sobre o jardim e ninguém reparou no barulho das folhas'.split(' ');
const prose = (length, start = 0) => { let s = ''; for (let i = start; s.length < length; i++) s += `${WORDS[(i * 7 + (i >> 4)) % WORDS.length]}${i % 13 === 12 ? '. ' : ' '}`; return s.slice(0, length); };
const FAR = {
  'R$ after letter 160 of one paragraph': plain({ all: [`${prose(170)} o combinado foi R$ 50 por pessoa`] }),
  '120,00 after letter 160 of one paragraph': plain({ all: [`${prose(170)} ficou em 120,00 no fim`] }),
  'R$ in the middle of a paragraph of 20,000 letters': plain({ all: [`${prose(10000)} R$ 50 ${prose(10000)}`] }),
  'the sign ends a page of 200,000 letters, in one piece': plain({ all: [`${prose(200000)} R$ 9,90`] }),
  'the sign ends a page of 200,000 letters, in many lines': plain({ all: [...Array.from({ length: 2000 }, (_, i) => prose(100, i)), 'R$ 9,90'] }),
  "a button's name cut at 80, with the sign in the part left out": plain({ controls: [{ id: 1, role: 'button', label: `${prose(79)}…`, name: `${prose(79)}…`, cut: true }], all: ['Leite e pão', `${prose(120)} por R$ 30,00`] }),
  'only in the title': plain({ window: { id: 7, app: 'Notas', title: 'Total R$ 30,00' } }),
  'only in the app': plain({ window: { id: 7, app: 'PayPal', title: 'Lista' } }),
  'only in the address': plain({ window: { id: 7, app: W, title: 'Lista' }, url: 'https://loja.example.com/checkout/pagamento?x=1' }),
  "only in a button's label": plain({ controls: [{ id: 1, role: 'button', label: 'Confirmar R$ 30,00' }] }),
  "only in a button's whole name": plain({ controls: [{ id: 1, role: 'button', label: 'Confirmar', name: 'Confirmar R$ 30,00' }] }),
  "only in a field's value": plain({ controls: [{ id: 1, role: 'text field', label: 'Nome', value: 'R$ 30,00' }] }),
  'a sign written another way (full width, an invisible letter, a hard space)': plain({ all: ['Ｒ＄ 30'] }),
  'invisible letter in "R$ 30"': plain({ all: ['R\u200b$\u00a030'] }), 'invisible letter in "pagamento"': plain({ all: ['Forma de paga\u00admento'] }),
  'accents apart, in capitals': plain({ all: ['TRANSFERÊNCIA PARA ANA'.normalize('NFD')] }),
  'the amount in two texts': plain({ all: ['R$', '30'] }),
};
for (const [n, s] of Object.entries(FAR)) check(`about money: ${n}`, () => assert.equal(moneyScreen(s), true));
const UNREAD = {
  null: null, undefined: undefined, 'an empty answer': {}, 'a helper that failed': { ok: false, error: 'No matching window' },
  'whole: false': plain({ whole: false }), "whole: 'true'": plain({ whole: 'true' }), 'whole: 1': plain({ whole: 1 }), 'whole: null': plain({ whole: null }),
  'an older helper, with no whole': (({ whole, ...x }) => x)(plain()), 'an older helper, with texts': (({ whole, all, ...x }) => ({ ...x, texts: all, elsewhere: [] }))(plain()),
  'nothing in all': plain({ all: [] }), 'only spaces in all': plain({ all: ['', '  ', '\n'] }), 'no all': plain({ all: undefined }), 'all is not a list': plain({ all: 'Leite' }),
};
for (const [n, s] of Object.entries(UNREAD)) check(`can't be read: ${n}`, () => { assert.equal(moneyScreen(s), true); assert.equal(mustAsk({ do: 'click_text', text: 'Ok' }, s), true); });

// ---------- the browser's own bar ----------
const BARS = ['Fatura do cartão R$ 842,17', 'Meu Banco', 'Pagamento', 'https://receitas.example.org/pao'];
check("money only in the browser's bar (another tab, a favourite): not the page", () => {
  const page = screen(W, 'Pão caseiro', 'https://receitas.example.org/pao', ['Receita de pão', '500 g de farinha'], ['Salvar']);
  assert.deepEqual([moneyScreen(page), moneyScreen({ ...page, bar: BARS })], [false, false]);
});
check('the bar came, the page did not: about money', () => { for (const all of [[], [' ']]) assert.equal(moneyScreen({ ...screen(W, 'Pão caseiro', 'https://receitas.example.org/pao', [], []), all, bar: ['Pão caseiro', 'Favoritos'] }), true); });
check('money on the page counts, whatever the bar says', () => assert.equal(moneyScreen({ ...screen(W, 'Pão', '', ['R$ 120,00'], ['Ok']), bar: ['Pão caseiro'] }), true));

// ---------- everyday screens ----------
const two = (n) => String(n).padStart(2, '0');
const PEOPLE = ['Ana Souza', 'Bruno Lima', 'Carla Dias', 'Diego Reis', 'Elisa Prado', 'Fábio Melo', 'Gabi Nunes', 'Hugo Castro'];
const SUBJECTS = ['Reunião de quinta', 'Fotos do passeio', 'Convite para o aniversário', 'Ata da assembleia', 'Dúvida sobre o trabalho em grupo', 'Re: horário da aula', 'Boletim da escola', 'Sua consulta está confirmada', 'Relatório da semana', 'Lista de presença'];
const FACTS = [(i) => `Em ${1900 + (i % 120)}, uma equipe de ${3 + (i % 40)} pessoas mediu a distância até a estrela: ${2 + (i % 9)},${i % 10} anos-luz.`, (i) => `No dia ${two(1 + (i % 28))}/${two(1 + (i % 12))}/${2000 + (i % 26)}, às ${two(i % 24)}:${two((i * 7) % 60)}, o telescópio registrou ${1 + (i % 9)}.${two(i % 100)}${i % 10} imagens.`, (i) => `A temperatura caiu ${1 + (i % 30)} graus, cerca de ${10 + (i % 80)}% a menos do que os astrônomos esperavam.`, () => 'O trabalho continua no observatório, onde estudantes acompanham as medições durante a noite.', (i) => `Segundo a pesquisadora, a ordem das observações muda pouco o resultado final (veja a figura ${1 + (i % 12)}).`];
const long = (parts, length) => { const out = []; let n = 0; for (let i = 0; n < length; i++) { const p = Array.from({ length: 4 }, (_, k) => parts[(i + k) % parts.length](i * 4 + k)).join(' '); out.push(p); n += p.length; } return out; };
const EVERYDAY = {
  // Short ones.
  'notícias': screen(W, 'Notícias de hoje', 'https://noticias.example.com/', ['Chuva forte deve voltar no fim de semana', 'Time da casa vence por 3 a 1 e assume a ponta', 'Museu reabre com nova exposição'], ['Ler mais', 'Compartilhar']),
  'e-mail aberto': screen(W, 'Reunião de quinta', 'https://mail.example.com/', ['Oi, Ana!', 'A reunião ficou para quinta, às 14:30, na sala 2.', 'Abraços, Bruno'], ['Responder', 'Encaminhar', 'Arquivar']),
  'calendário, dia': screen('Calendário', 'Quinta, 24', '', ['09:00 Dentista', '14:30 Reunião', '18:00 Academia'], ['Novo evento', 'Hoje']),
  'ajustes': screen('Ajustes', 'Geral', '', ['Conta', 'Wi-Fi', 'Bluetooth', 'Bateria 87%', 'Versão 15.2.1'], ['Buscar atualização', 'Sobre']),
  'código': screen('Visual Studio Code', 'app.js', '', ['const list = items.filter((x) => x.on);', 'console.log(`Olá, ${name}!`);', 'for (let i = 0; i < 10; i++) run(i);', 'return total + 1;'], ['Run', 'Terminal']),
  'rede social': screen(W, 'Início', 'https://social.example.com/', ['Carla Dias: que pôr do sol!', '128 curtidas', '12 comentários', 'há 3 horas'], ['Curtir', 'Comentar', 'Seguir']),
  'chat': screen('Mensagens', 'Diego Reis', '', ['Chego em 10 min', 'Beleza!', '19:42'], ['Enviar', '_Mensagem']),
  'mapa': screen(W, 'Mapa', 'https://mapas.example.com/', ['Parque Central', '2,4 km', '12 min a pé', 'Aberto até 18:00', '4,7 estrelas'], ['Rotas', 'Salvar']),
  'tempo': screen('Tempo', 'São Paulo', '', ['23°', 'Máx. 28° Mín. 19°', 'Chuva 60%', 'Vento 12 km/h'], ['Próximos dias']),
  'música': screen('Música', 'Tocando agora', '', ['Canção da manhã', 'Banda Modelo', '3:42'], ['Pausar', 'Próxima']),
  'arquivos': screen('Finder', 'Documentos', '', ['trabalho.docx', '24/12/2026 10:12', '1,2 MB', '38 itens'], ['Nova pasta', 'Abrir']),
  'busca': screen(W, 'como fazer pão - Busca', 'https://busca.example.com/?q=como+fazer+pao', ['Receita de pão caseiro', '500 g de farinha', '10 g de fermento', 'Asse por 40 min'], ['Imagens', 'Mais']),
  'cadastro': screen(W, 'Criar conta', 'https://clube.example.com/novo', ['Preencha seus dados', 'Nome completo', 'Data de nascimento'], ['_Nome', '_E-mail', 'Criar conta']),
  'news, en': screen(W, 'Morning news', 'https://news.example.com/', ['Rain returns this weekend', 'Home team wins 3-1 and takes first place', 'Museum reopens in January'], ['Read more', 'Share']),
  'email, en': screen(W, 'Thursday', 'https://mail.example.com/', ['Hi Alex,', 'The meeting moved to Thursday at 2:30 PM, room 2.', 'Best, Sam'], ['Reply', 'Forward', 'Archive']),
  'code review, en': screen(W, 'Fix the menu by sam · #128', 'https://code.example.com/pr/128', ['2 approvals', '+14 −3', 'All checks have passed', 'if [ -z "$NAME" ]; then exit 1; fi'], ['Merge', 'Comment']),
  'settings, en': screen('System Settings', 'General', '', ['Account', 'Storage: 212 GB of 494 GB used', 'Version 15.2.1'], ['Check for updates']),
  // Long ones.
  'caixa de entrada, 50 linhas': screen(W, 'Entrada (12)', 'https://mail.example.com/entrada', Array.from({ length: 50 }, (_, i) => `${PEOPLE[i % 8]} — ${SUBJECTS[i % 10]} — ${two(8 + (i % 12))}:${two((i * 7) % 60)}`), ['Escrever', 'Atualizar', '_Pesquisar']),
  'inbox, 50 lines': screen(W, 'Inbox (12)', 'https://mail.example.com/inbox', Array.from({ length: 50 }, (_, i) => `${PEOPLE[i % 8]} — ${['Lunch on Friday?', 'Photos from the trip', 'Notes from class', 'Your appointment is confirmed', 'Weekly report', 'Re: schedule'][i % 6]} — Dec ${1 + (i % 28)}`), ['Compose', 'Refresh', '_Search mail']),
  'artigo de 30 mil letras': screen(W, 'A estrela mais próxima', 'https://revista.example.com/estrela', long(FACTS, 30000), ['Compartilhar', 'Imprimir']),
  'documento longo': screen('Word', 'Trabalho de história.docx', '', long([(i) => `${1 + (i % 9)}.${1 + (i % 5)} O período entre ${1820 + (i % 60)} e ${1880 + (i % 40)} mudou a vida nas cidades.`, () => 'O autor descreve a escola, o plano de aula e a ordem dos capítulos.', (i) => `(página ${i + 1})`, () => 'A assinatura do diretor aparece no fim da carta.'], 12000), ['Salvar', 'Comentários']),
  'planilha de notas escolares': screen('Excel', 'Notas 3º ano.xlsx', '', ['Aluno', 'Matemática', 'Português', 'Média', 'Faltas', ...PEOPLE.flatMap((p, i) => [p, `${5 + (i % 5)},${(i * 3) % 10}`, `${6 + (i % 4)},5`, `${6 + (i % 3)},${(i * 7) % 10}`, String(i % 4)])], ['Salvar', 'Inserir']),
  'calendário, mês': screen('Calendário', 'Dezembro de 2026', '', Array.from({ length: 31 }, (_, i) => `${i + 1} de dezembro${i % 3 ? '' : `: ${['Dentista', 'Aula de inglês', 'Aniversário da Carla'][i % 9 / 3]}, ${two(9 + (i % 9))}:00`}`), ['Mês', 'Semana', 'Hoje']),
  'código longo': screen('Visual Studio Code', 'menu.js', '', Array.from({ length: 400 }, (_, i) => [`  if (list[${i}] == null) return ${i};`, `  const line${i} = \`\${left}:\${right}\`;`, `  $('#item-${i}').toggle();`, `  // step ${i}: keep the order of the items`][i % 4]), ['Run', 'Debug']),
  'conversa longa': screen('Mensagens', 'Família', '', Array.from({ length: 200 }, (_, i) => `${PEOPLE[i % 8]}: ${['bom dia!', 'cheguei', 'alguém viu o gato?', 'está na janela', 'kkkk', 'até amanhã'][i % 6]} ${two(7 + (i % 15))}:${two((i * 11) % 60)}`), ['Enviar', '_Mensagem']),
};
/** Which sign it is: the smallest part of the screen that counts by itself, down to the word. */
const why = (s) => {
  const bare = { ok: true, whole: true, url: '', window: { app: '', title: '' }, controls: [], all: ['gato'] }, says = (x) => moneyScreen({ ...bare, ...x });
  if (says({})) return 'even an empty screen counts';
  const small = (t, as) => { let list = t.split(/\s+/); for (let on = true; on && list.length > 1;) { on = false; for (const part of [list.slice(1), list.slice(0, -1)]) if (says(as(part.join(' ')))) { list = part; on = true; break; } } return list.join(' ').slice(0, 80); };
  const found = [];
  for (const [part, text, as] of [['app', s.window.app, (x) => ({ window: { app: x, title: '' } })], ['title', s.window.title, (x) => ({ window: { app: '', title: x } })], ['url', s.url, (x) => ({ url: x })], ...s.controls.map((c) => ['control', c.label, (x) => ({ controls: [{ id: 1, role: c.role, label: x, name: x }] })]), ...s.all.map((t) => ['text', t, (x) => ({ all: [x] })])]) {
    if (text && says(as(text))) found.push(`${part} "${small(text, as)}"`);
    if (found.length >= 4) break;
  }
  return found.join(', ') || 'only several parts together';
};
const report = (list) => Object.entries(list).filter(([, s]) => moneyScreen(s)).map(([n, s]) => `${n}: ${why(s)}`);
{
  const counts = report(EVERYDAY);
  console.log(`everyday screens that count as about money: ${counts.length} of ${Object.keys(EVERYDAY).length}${counts.map((x) => `\n  - ${x}`).join('')}`);
  // Known, and meant to be so: "total", "assinatura" and "order" count wherever they are (decided on 24 Dec 2026). The others: none.
  const KNOWN = ['código', 'documento longo', 'código longo'];
  check(`everyday screens: none counts but the ${KNOWN.length} known ones (${Object.keys(EVERYDAY).length - KNOWN.length} others)`, () => assert.deepEqual(counts.map((x) => x.split(':')[0]), KNOWN, counts.join('; ')));
}
{ // Only told, never a failure: no money here, but close to it. Asking for no reason is the price of never missing.
  const NEAR = {
    'futebol com saldo de gols': screen(W, 'Tabela', '', ['Pontos', 'Vitórias', 'Saldo de gols', '38', '11', '+19'], ['Rodada']),
    'faltas, com "total"': screen('Excel', 'Chamada', '', ['Aluno', 'Total de faltas', 'Ana Souza', '3'], ['Salvar']),
    'número com duas casas': screen(W, 'Astronomia', '', ['A luz leva 4,37 anos até aqui', 'pi vale 3.14'], ['Ler mais']),
    'notas com duas casas': screen('Excel', 'Notas', '', ['Média', '8,25', '7,50'], ['Salvar']),
    'valor de um livro (sentido figurado)': screen(W, 'Resenha', '', ['O valor da amizade é o tema do livro'], ['Ler mais']),
    'transferência de escola': screen(W, 'Secretaria', '', ['Pedido de transferência de turma'], ['Enviar']),
    'transferência de arquivo': screen('Finder', 'Copiando', '', ['Transferindo 38 itens', '2 min restantes'], ['Parar']),
    'notícia que cita dinheiro': screen(W, 'Notícias', '', ['Prefeitura anuncia obra de R$ 2 milhões no parque'], ['Ler mais']),
    'cartão de aniversário': screen('Word', 'Cartão', '', ['Cartão de aniversário para a Carla'], ['Imprimir']),
    'pay attention': screen(W, 'Class', '', ['Please pay attention to the order of the steps'], ['Next']),
    'versão de um programa': screen(W, 'Release notes', '', ['Version 2.10', 'Python 3.12 is supported'], ['Download']),
    'horário com ponto': screen('Calendário', 'Quinta', '', ['Reunião às 14.30'], ['Hoje']),
  };
  const counts = report(NEAR);
  console.log(`close to money, but not (only told): ${counts.length} of ${Object.keys(NEAR).length} would ask${counts.map((x) => `\n  - ${x}`).join('')}`);
}

// ---------- how long it takes ----------
const MB = 1024 * 1024;
// (Small first: a rule that gets stuck takes the square of the length, and would never end on the whole page.)
// The processor's time, not the clock's: other work on the computer isn't this code being slow.
const spent = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
const timed = (page) => {
  for (const part of [64, 16, 4, 1]) {
    const s = page(part);
    let best = Infinity;
    for (let i = 0; i < 4 && best > (part === 1 ? 0 : 5); i++) { const t = spent(); moneyScreen(s); best = Math.min(best, spent() - t); }
    if (part === 1) return best;
    assert.ok(best < 100, `it gets stuck: ${best.toFixed(0)} ms with only 1/${part} of it`);
  }
};
const cut = (all, part) => (all.length > 1 ? all.slice(0, Math.ceil(all.length / part)) : [all[0].slice(0, Math.ceil(all[0].length / part)) + all[0].slice(-1)]);
const nums = (n) => { let s = ''; for (let i = 0; s.length < n; i++) s += `${i} ${i % 24}:${two(i % 60)} `; return s.slice(0, n); };
const slowest = [];
const BIG = {
  'prose, in one text': [prose(MB)], 'prose, in 10,000 texts': Array.from({ length: 10000 }, (_, i) => prose(105, i)), 'numbers and times': [nums(MB)],
  spaces: [`a${' '.repeat(MB)}b`], 'hard spaces': [`a${'\u00a0'.repeat(MB)}b`], 'line breaks': [`a${'\n'.repeat(MB)}b`], 'invisible letters': [`a${'\u200b'.repeat(MB)}b`],
  digits: ['1'.repeat(MB)], points: ['.'.repeat(MB)], commas: [','.repeat(MB)], 'digits and points': ['1.'.repeat(MB / 2)], 'digits in threes': [`${'111.'.repeat(MB / 4)}x`], 'digits and spaces': ['1 '.repeat(MB / 2)], 'four digits and spaces': ['1111 '.repeat(MB / 5)], 'digits and dashes': ['1-'.repeat(MB / 2)],
  'one letter': ['a'.repeat(MB)], 'p, over and over': ['pag'.repeat(MB / 3)], 'c, over and over': ['cart '.repeat(MB / 5)], accents: ['e\u0301'.repeat(MB / 2)], 'letters and points': ['a.'.repeat(MB / 2)], slashes: ['/'.repeat(MB)], 'capital letters': ['USB '.repeat(MB / 4)], emoji: ['🐱'.repeat(MB / 2)], '100,000 short texts': Array.from({ length: 100000 }, () => 'gato azul'),
};
for (const [n, all] of Object.entries(BIG)) check(`1 MB of ${n}`, () => { const ms = timed((part) => plain({ all: cut(all, part) })); slowest.push([ms, n]); assert.ok(ms < 100, `${ms.toFixed(0)} ms`); });
for (const [n, x] of [['digits', '1'], ['spaces', ' '], ['points', '.'], ['letters', 'a'], ['digits and points', '1.']]) check(`100,000 ${n} in the address, the title and a button`, () => {
  const ms = timed((part) => { const s = x.repeat(100000 / part); return plain({ url: `https://a.example.com/${s}`, window: { id: 7, app: 'Notas', title: s }, controls: [{ id: 1, role: 'button', label: s, name: s, value: s }] }); });
  assert.ok(ms < 100, `${ms.toFixed(0)} ms`);
});
console.log(`1 MB took, in ms: ${slowest.sort((a, b) => b[0] - a[0]).map(([ms, n]) => `${n} ${ms.toFixed(0)}`).join('; ')}`);

assert.equal(failures.length, 0, `\n- ${failures.join('\n- ')}`);
console.log('money-screens tests: passed');
