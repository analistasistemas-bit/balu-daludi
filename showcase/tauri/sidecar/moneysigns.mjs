// Every sign that a screen is about money, in one place: words, short phrases, numbers, and names of banks, shops and ways to
// pay, by subject, in Portuguese (Brazil and Portugal) and English. Pure: it takes texts and says yes or no. presslock.mjs asks
// it, and leans to asking: a sign too many costs a question, one too few lets a payment go. A word that is plain in everyday
// screens ("conta", "plano", "lance", "tip") only counts in a phrase, or as a whole line: a button's or a title's only word.
// How it stays quick on a page of megabytes: one walk over the letters, a word looked up in a table, and a phrase tried only
// where its first word is. Every rule takes a bounded number of letters, so none can get stuck.

// ---------- how a text reads ----------
// What nobody sees in a text, and letters of other alphabets that look like ours ("Рix" with a Cyrillic Р).
export const HIDDEN = /[\p{Cf}\u034f\u115f\u1160\u17b4\u17b5\u180b-\u180e\u2800\u3164\uffa0\ufe00-\ufe0f\u{e0100}-\u{e01ef}]+/gu;
const ALIKE = Object.fromEntries([...'аaеeоoрpсcуyхxіiјjѕsкkмmтtвbнhԁdԛqԝwӏlαaεeοoρpνvιiκkτtυuχxγyηnıiⅼl'].flatMap((c, i, a) => (i % 2 ? [] : [[c, a[i + 1]]])));
const LOOKS = new RegExp(`[${Object.keys(ALIKE).join('')}]`, 'g');
const MARKS = /[\u0300-\u036f\u0483-\u0487\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f]+/g;
const ODD = /[^\x00-\x7f]/, SIGN = /(?!\$)\p{Sc}/u;
// Letter by letter, each worked out once: a page of a megabyte has few different ones.
const FOLDED = new Map(), SEEN = new Uint8Array(65536), SAME = 1, OTHER = 2, UNSEEN = 3, MONEY = 4, PAIR = 5;
function learn(c, x) {
  const f = x.toLowerCase().normalize('NFKD').replace(MARKS, '').toLowerCase().replace(LOOKS, (l) => ALIKE[l]);
  const kind = SIGN.test(x) || SIGN.test(f) ? MONEY : x.replace(HIDDEN, '') !== x ? UNSEEN : f === x ? SAME : OTHER;
  FOLDED.set(c, f);
  return kind;
}
const PAIRS = new Map();
/** A text folded, with `gap` for what's hidden in it (kept as it is with no gap). seen: is there a currency's sign, or anything hidden? */
function reading(t, gap, seen) {
  let out = '', from = 0, last = -1;
  for (let i = 0, n = t.length; i < n; i++) {
    let c = t.charCodeAt(i), size = 1;
    if (c < 128) continue;
    let kind = SEEN[c];
    if (!kind) kind = SEEN[c] = c >= 0xd800 && c < 0xe000 ? PAIR : learn(c, t[i]);
    if (kind === SAME) continue;
    if (kind === PAIR) {
      c = t.codePointAt(i); size = c > 0xffff ? 2 : 1;
      kind = size === 1 ? SAME : PAIRS.get(c);
      if (!kind) PAIRS.set(c, kind = learn(c, String.fromCodePoint(c)));
      if (kind === SAME) { i += size - 1; continue; }
    }
    if (kind === MONEY && seen) seen.money = true;
    if (kind === UNSEEN && seen) seen.hidden = true;
    const hides = kind === UNSEEN && gap !== undefined;
    if (i > from) out += t.slice(from, i);
    let times = 1;
    if (size === 1) while (t.charCodeAt(i + times) === c) times++;
    if (!hides) out += times > 1 ? FOLDED.get(c).repeat(times) : FOLDED.get(c);
    else if (gap && last !== i) out += gap;
    i += size * times - 1; from = i + 1;
    if (hides) last = from;
  }
  return (from ? out + t.slice(from) : t).toLowerCase();
}
/** A text as it reads: no accents, no case, nothing hidden, no letter of another alphabet passing for ours. */
export const fold = (s) => { const t = String(s ?? ''); return ODD.test(t) ? reading(t) : t.toLowerCase(); };
/** Its readings: without what's hidden, and with a space there (it may be all that parts two words). */
export const readings = (s) => { const t = String(s ?? ''); if (!ODD.test(t)) return [t]; const bare = t.replace(HIDDEN, ''); return bare === t ? [t] : [bare, t.replace(HIDDEN, ' ')]; };
/** Those, folded, until one of them says yes. seen.money: there's a currency's sign. */
function anyReading(s, says) {
  const t = String(s ?? '');
  if (!ODD.test(t)) return says(t.toLowerCase());
  const seen = {}, bare = reading(t, '', seen);
  return !!seen.money || says(bare) || (!!seen.hidden && says(reading(t, ' ')));
}
/** Any of these words, whole, in a folded text. */
export const word = (list) => new RegExp(String.raw`(?<![a-z])(?:${list})(?![a-z])`);

// ---------- how the lists are written ----------
// words: "pag:ar,a,o" is pagar, paga and pago ("_" is nothing: "boleto:_,s"). A word with no ":" is itself.
// phrases, one a line. "a|b": one of them. "x?": may be missing. "#": a number; "####": four digits (with "=", not a year).
// "<a|b" first: the word after it counts when one of these comes before it. "!a|b": not when these follow. "^" and "$": the
// start and the end of a line. MEU and MY: o, a, seu, minha…, and the, your, my… "_" joins two words in a list.
// Between words: a space, a hyphen, a colon, a quote, a line break.
const MEU = 'o|a|os|as|um|uma|seu|sua|seus|suas|meu|minha|meus|minhas|teu|tua|teus|tuas|este|esta|esse|essa|nosso|nossa', MY = 'a|an|the|your|my|our|this';
const wordsOf = (text) => text.trim().split(/\s+/).filter(Boolean).flatMap((x) => { const [stem, ends] = x.split(':'); return ends ? ends.split(',').map((e) => stem + (e === '_' ? '' : e)) : [stem]; });
const GAP = String.raw`[\s\-_+:/'"“”‘’]`, SEP = `${GAP}{1,3}`;
const NUMBERS = { '#': String.raw`\d{1,9}(?!\d)`, '####': String.raw`\d{4}(?!\d)`, '=####': String.raw`(?!(?:19|20)\d\d(?!\d))\d{4}(?!\d)` };
const anyOf = (list) => `(?:${list.split('|').map((x) => NUMBERS[x] ?? x.replaceAll('_', SEP).replaceAll('#', NUMBERS['#'])).join('|')})`;
const step = (x) => (NUMBERS[x] ? `${GAP}{0,3}${NUMBERS[x]}` : `${SEP}${anyOf(x)}(?![a-z])`);
const START = String.raw`(?:^|\n)[^a-z\d\n]{0,4}`, END = String.raw`[^a-z\d\n]{0,4}(?![^\n])`;
/** A table: each word that counts by itself, or the rule for what must be around it (tried where the word ends). */
function table(lists, own = {}) {
  const map = new Map(), rules = new Map(Object.entries(own).map(([w, r]) => [w, [[r, false]]]));
  // (A first word that may be missing is two phrases: with it, and from the second on.)
  const lines = lists.flatMap(({ phrases = '' }) => phrases.replaceAll('MEU', MEU).replaceAll('MY', MY).split('\n').map((x) => x.trim()).filter(Boolean)).flatMap((x) => { const m = /^(\^ )?(\S+)\? (.+)$/.exec(x); return m ? [`${m[1] ?? ''}${m[2]} ${m[3]}`, `${m[1] ?? ''}${m[3]}`] : [x]; });
  for (const line of lines) {
    const parts = line.split(/\s+/), alone = parts[0] === '^' && parts.shift(), ends = parts.at(-1) === '$' && parts.pop(), before = parts[0][0] === '<' && parts.shift().slice(1);
    const [heads, ...rest] = parts;
    const after = rest.map((x) => (x[0] === '!' ? `(?!${SEP}${anyOf(x.slice(1))}(?![a-z]))` : x.endsWith('?') ? `(?:${step(x.slice(0, -1))})?` : step(x))).join('') + (ends ? END : '');
    // More words must come: the rule isn't worth trying where there is no space.
    const spaced = rest.some((x) => x[0] !== '!' && !x.endsWith('?'));
    for (const h of heads.split('|')) rules.set(h, [...(rules.get(h) ?? []), [(alone ? `(?<=${START}${h})` : before ? `(?<=(?<![a-z])${anyOf(before)}${SEP}${h})` : '') + after, spaced]]);
  }
  for (const [h, list] of rules) map.set(h, { rule: new RegExp([...new Set(list.map((x) => x[0]))].join('|'), 'y'), spaced: list.every((x) => x[1]) });
  for (const { words = '' } of lists) for (const w of wordsOf(words)) map.set(w, true);
  // Which two letters a word can start with, and how long it can be: most words of a page end here.
  const starts = new Uint8Array(27 * 27); let longest = 0;
  for (const w of map.keys()) { starts[(w.charCodeAt(0) - 96) * 27 + (w.length > 1 ? w.charCodeAt(1) - 96 : 0)] = 1; longest = Math.max(longest, w.length); }
  return { map, starts, longest };
}
const inGap = (c) => c === 32 || (c >= 9 && c <= 13) || c === 45 || c === 95 || c === 58 || c === 47 || c === 43 || c === 34 || c === 39 || (c >= 48 && c <= 57) || c > 127;
/** Is any of the table in this folded text? numbers(text, start, end, next letter) is asked of each number, but a short one with a point. */
function walk(t, { map, starts, longest }, numbers) {
  for (let i = 0, n = t.length; i < n;) {
    const from = i;
    let c = t.charCodeAt(i);
    if (c >= 97 && c <= 122) {
      do c = t.charCodeAt(++i); while (c >= 97 && c <= 122);
      if (i - from > longest || !starts[(t.charCodeAt(from) - 96) * 27 + (i - from > 1 ? t.charCodeAt(from + 1) - 96 : 0)]) continue;
      const found = map.get(t.slice(from, i));
      if (found === undefined || (found.spaced && !inGap(c))) continue;
      if (found === true) return true;
      found.rule.lastIndex = i;
      if (found.rule.test(t)) return true;
    } else if (c >= 48 && c <= 57) {
      do c = t.charCodeAt(++i); while (c >= 48 && c <= 57);
      if (i - from < 4 && (c === 46 || c === 44)) continue;
      if (numbers(t, from, i, c)) return true;
    } else i++;
  }
  return false;
}

// ---------- the words, by subject ----------
const PAYING = {
  words: `pag:ar,a,am,amos,o,os,as,ue,uem,uei,ou,aram,ando,avel,aveis,amento,amentos,arei,aremos,aria,ador,adores,antes pix boleto:_,s fatura:_,s,r,mento parcel:a,as,ar,e,ado,ada,ados,adas,amento,amentos prestacoes checkout
    tota:l,is,ls subtota:l,ls,is cobranca:_,s cobr:ar,ado,ada,ados,adas,ou,ando centavos reais dolar:_,es euro:_,s preco:_,s valor:_,es saldo:_,s quit:ar,ado,ada,acao amortiza:r,cao,coes juros encargos tarifa:_,s maquininha:_,s
    reembols:o,os,ar,avel,ado custas emolumentos recibo:_,s mbway multibanco financia:r,mento,mentos emprestimo:_,s aluguel alugueis aluguer hipoteca:_,s refinanci:ar,amento refinanc:e,ing caucao penhor propinas numerario
    pay:_,s,ing,ment,ments,able,ables,ee,ees,er,ers,out,outs,check,day,wall,roll paid prepa:y,id,yment postpaid repa:y,id,yment,yments unpaid overpay autopay bill:_,s,ing,ed,er,able invoic:e,es,ed,ing instalment:_,s installment:_,s
    balance:_,s price:_,s,d,y pricing amount:_,s refund:_,s,ed,able,ing cents dollar:_,s fee:_,s fare:_,s surcharge owe:_,s,d gratuity escrow reimburse:_,d,s,ment,ments cashout overdraft remit remittance:_,s loan:_,s mortgage:_,s financing debts tuition deductible contactless paypal venmo zelle klarna afterpay picpay pagseguro bizum bankid esocial`,
  phrases: `prestacao mensal|do|da|# !contas|servico|servicos
    <a|ultima|primeira|segunda|terceira|proxima|minha|sua|cada prestacao !de
    a vista com|no|em|por|ou|r|so|sai|parcelado|#
    ^ a vista $
    em|ate # x|vezes|prestacoes
    em ate #x
    ate #x !mais|maior|melhor|menos|menor
    entidade # e? referencia
    referencia # # #
    ir|va|passar|seguir para|ao|pro|no o? caixa !de|preta
    charge MY? customer|client|card|account|now|#
    <we_will|we_ll|will|ll|to charge you
    linha digitavel
    codigo de barras
    por aproximacao
    copia e cola
    conta|contas vencida|vencidas|atrasada|atrasadas|fixa|fixas
    conta|contas de|da|do luz|agua|gas|energia|telefone|internet|telemovel|electricidade|eletricidade|condominio
    contas a pagar|receber
    vencida|vencido em|ha|desde #
    referencia multibanco|mb|de_pagamento
    entidade e? referencia
    guia de recolhimento|arrecadacao
    custa|custam|custou|custo|custaria so|apenas? #
    cost|costs only|just|about? #
    due now|immediately|at_signing|at_checkout|upon_receipt|on_receipt
    <past|amount|balance|rent due
    <will_be|you_be|not_be|be|was|were|get charged
    charged monthly|yearly|annually|weekly|to_your|today|automatically|per
    <service|delivery|extra|additional|cancellation|finance|late|recurring|pending|dispute|no|new charge|charges
    charges may|will|apply
    <your|view|download|email|print|send receipt
    cash on|out|back|advance|app|withdrawal|balance|only|price|payment
    remove|remova|remover|sem os? ads|anuncios
    caixa eletronico
    alugar|alugue MEU? filme|carro|casa|apartamento|quarto|moto|bicicleta|bike|patinete|veiculo|imovel|por|agora|espaco|sala
    rent this|a|an|the|now|movie|car|from|for|is|#
    renew|renovar|renove|registrar|registar|register|transfer MEU|MY? dominio|dominios|domain|domains|hosting|hospedagem|licenca|license|licence
    promover|impulsionar|impulsione|turbinar|destacar|destaque|boost|promote MEU|MY? publicacao|post|posts|perfil|profile|vaga|anuncio|anuncios|ad|ads|video|story|pagina|page|listing
    orcamento diario|vitalicio|semanal|da_campanha|do_anuncio|total
    daily|lifetime|campaign|ad|weekly budget|spend
    ^ you|voce send|receive|get|envia|recebe $
    quanto voce? quer|deseja|vai|queres|quiser mandar|enviar|transferir|ajudar|doar|sacar|investir|guardar|apostar|contribuir|receber|depositar|dar
    how much do|would|will you want|like to send|give|add|transfer|withdraw|donate|move|request|invest|deposit|bet|tip
    escolha|escolher quanto
    fechar|dividir|pedir|pedimos|encerrar MEU? conta
    conta da_mesa|do_restaurante
    <segunda|2a via
    insira|insert|swipe|tap|passe ou|or aproxime|insira|passe|tap|swipe|insert
    aproxime|aproximar ou|do|da|o_celular|o_telemovel|o_relogio|o_dispositivo
    tap|hold to|near|your pay|reader|terminal
    troco para|em
    <de|sem|com|o|seu|meu troco !de|por
    mb way
    expense|expenses report|reports|claim|claims
    fund|release|approve MY? milestone`,
};
const BUYING = {
  words: `compr:a,as,ar,e,em,o,ou,ei,am,amos,ando,ado,ada,ador,adora,adores,aremos pedido:_,s encomend:a,as,ar,e,ou carrinho:_,s sacola:_,s frete:_,s cupom cupons cupao cupoes desconto:_,s cashback ingresso:_,s resgat:e,es,ar,ado,ou
    buy:_,s,er,ers,ing bought purchas:e,es,ed,er,ing cart:_,s orders preorder:_,s,ed shipping sedex ctt coupon:_,s discount:_,s,ed voucher:_,s redeem:_,s,ed,ing,able`,
  phrases: `adicionar|adicione|colocar|por|ver|ir|adicionado ao|no|o|para_o|a|na? cesto|cesta|cabaz
    ^ MEU? cesto|cesta|cabaz $
    <your|my|to|shopping|view|to_your|to_my|the_shopping bag|basket|trolley !of
    ^ bag|basket|sale|shop|loja|vender|sell|alugar $
    ^ check|checking out $
    secure|express|proceed|continue|ready|guest to? check out
    entrega gratis|expressa|rapida|gratuita|economica|normal
    <opcoes_de|opcao_de|endereco_de|morada_de|custo_de|custos_de|metodo_de|forma_de entrega
    <opcao_de|endereco_de|morada_de|custo_de|custos_de|metodo_de|forma_de envio
    portes de? envio|gratis|incluidos
    envio gratis|gratuito|expresso
    delivery fee|fees|address|option|options|cost|method
    free|express|standard|same|next day? delivery|returns
    codigo promocional
    promo|promotional|gift|referral code|codes|card
    oferta|ofertas relampago|especial|especiais|limitada|limitadas|exclusiva|exclusivas|imperdivel|imperdiveis|valida|do_dia|da_semana|do_mes
    ^ ofertas|liquidacao $
    promocao relampago|imperdivel|valida|por
    aproveite|aproveitar MEU? oferta|ofertas|promocao|promocoes
    black friday
    cyber monday
    flash|clearance|on|final|summer|winter|holiday sale|sales
    sale price|ends
    special|limited|exclusive|best time? offer|offers|deal
    make|send|submit|accept|counter MY? offer
    fazer|enviar|faca|envie|aceitar MEU? oferta|proposta
    loja online|virtual|oficial|do_jogo|de_jogos|de_pontos|de_moedas|de_itens|de_apps
    item|game|coin|gem|online|gift store|shop
    in game|app store|shop|purchase|offer
    adquira|adquirir ja|agora|seu|o|a|online|mais|por
    ^ adquirir|adquira|contratar|contrate $
    contratar|contrate agora|ja|online|este|plano|seguro|servico|pacote|por
    quero contratar|adquirir|doar|ajudar|apoiar|esse|este|assinar
    garanta|garantir ja|agora|o|a|seu|sua|meu|minha? desconto|oferta|vaga|lugar|ingresso|bilhete
    peca|pedir|peco ja|agora|online|pelo_app|comida|refeicao|delivery|no_restaurante
    order food
    entrega|delivery em|ate|in # min|minutos|minutes|dias_uteis|mins
    <nova|registrar|registar|finalizar|concluir|a venda !os|dos
    ^ venda $
    pre venda
    sell now|shares|stock|crypto|bitcoin|all|for_#
    alterar|escolher|adicionar|outro|outra MEU? meio|forma|metodo de
    ship|ships|shipped to|from|by !production
    envio para|por|via !analise|revisao
    vendido|vendida|sold|fulfilled por|e_entregue|by !out
    left in stock
    retirada|retirar|retire|retira|coleta|levantar|levantamento|recolha na|em|no loja|balcao
    pick up in|at|from the? store|counter|restaurant
    curbside|store pickup
    combo familia|individual|duplo|casal|#
    lista de presentes|desejos
    ^ presentear|hire $
    hire now|me|freelancer|freelancers|a_freelancer
    accept|send|submit|review MY? proposal
    garantia estendida|adicional
    extended|additional warranty
    finalizar|confirmar|concluir|garantir|garanta MEU? inscricao|matricula`,
};
const CARDS = {
  words: `cart:ao,oes card:_,s mastercard:_,s amex hipercard banricompras unionpay rupay jcb cvv cvc csc securecode validade venc:_,imento,imentos expir:y,ation,es mmaa mmyy ccnumber ccnum ccexp cccsc`,
  phrases: `american express
    master card
    diners club
    cod|codigo de seguranca
    security code
    mm aa|aaaa|yy|yyyy
    cc number|num|exp|csc|cvc|cvv
    d secure
    ds authentication|secure|verification|autenticacao
    verified by visa
    visa debit|credit|debito|credito|ending|final|terminado|electron|infinite|platinum|gold|classic|signature|secure|####
    ^ visa|elo|maestro|discover|diners $
    elo|maestro|discover|diners|hiper debito|credito|final|ending|terminado|####
    final|finais =####
    ^ final #### $
    terminado|terminada|terminando|termina|terminacao em|com? ####
    ending|ends|ended in|with? ####
    last|ultimos four|quatro digits|digitos|numeros|numbers
    last|ultimos # digits|digitos|numeros|numbers
    nome impresso|como_no
    name on card
    xxxx|xxx|xx ####
    debit|credit or|and credit|debit`,
};
const PLANS = {
  words: `assin:ar,e,em,atura,aturas,ei reassinar mensalidade:_,s anuidade:_,s semestralidade subscri:be,bed,ption,ptions,cao,coes,to subscrev:er,a resubscribe membership:_,s autorenew:_,s,al`,
  phrases: `plano|planos mensal|mensais|anual|anuais|semestral|trimestral|semanal|familia|familiar|individual|premium|pro|plus|basico|basic|standard|padrao|gold|vip|essencial|ilimitado|gratis|gratuito|odontologico|dentario|pago|pagos|empresarial|business|duo|estudante|universitario|controle|pos|pre|starter|disponiveis|atual|escolhido|selecionado|vence|expira|inclui|renova
    plano|planos de saude|celular|internet|dados|assinatura|previdencia|fidelidade|#
    trocar|troque|mudar|mude|alterar|altere|escolher|escolha|contratar|cancelar|cancele|gerenciar|gerir|conheca|comparar|compare|atualizar|selecione|melhorar|migrar|veja|ver|todos|nossos|mudanca|troca|upgrade|cancelamento de|do|para|os? o|a|um|seu|meu|outro|todos? plano|planos !de_fundo|de_aula|de_aulas|de_ensino|de_acao|de_voo|de_estudo|de_estudos|de_trabalho|de_corte|de_carreira|de_projeto
    ^ MEU? plano|planos $
    monthly|annual|yearly|weekly|paid|premium|pro|family|individual|student|basic|standard|free|starter|unlimited|data|phone|current|subscription|savings plan|plans
    choose|pick|select|change|switch|upgrade|manage|compare|cancel|see|view to? a|the|your|all|our|my? plan|plans
    ^ your|my|our|all? plans $
    ^ your|my plan $
    seja|sejam|vire|virar|torne|tornar|obter|obtenha|experimente|experimentar|quero|ative|ativar|ser se|ser? MEU? premium|pro|plus|gold|vip|prime|membro|socio|socia|apoiador|apoiadora|assinante|padrinho|madrinha|mecenas|patrono
    go|get|try|join|become|be|unlock|start with|to? MY? premium|pro|plus|gold|vip|prime|member|patron|supporter|sponsor|subscriber|insider
    premium plan|access|version|account|trial|member|members|features|content|gratis|individual|family|familia|mensal|anual|por
    <recurso|recursos|conteudo|versao|conta|acesso premium|paga|pro|vip
    ^ premium|upgrade $
    upgrade now|your|for|today|plan|account|membership|options
    upgrade to !version|macos|windows|ios|android|python|node|the|v|#
    fazer|faca|faz|fazendo MEU? upgrade
    socio|socia torcedor|torcedora
    clube de assinatura|vantagens
    join the? club|now
    renovar|renove|renova|renovacao|renovada|renovado|renovando automatica|automaticamente|automatico|o|a|os|as|agora|em|dia|todo|toda|a_cada|cada|por|mensal|anual|hoje|plano|seguro|apolice|contrato|seu|sua|meu|minha
    auto|automatic|automatically renew|renews|renewal|renewing|renewed|renovacao|renovar|renovavel
    renew|renews|renewal|renewing now|on|automatically|today|your|my|plan|every|at|for|in|date|price|monthly|yearly|annually
    ^ renovar|renove|renovacao|renew|renewal $
    <teste|testar|teste_por|experimente|experimentar|avaliacao|periodo|semana|mes|meses|dia|dias|semanas|e|comece|comecar|assista|ouca gratis|gratuito|gratuita|gratuitos|gratuitas|gratuitamente
    gratis|gratuito|gratuitos|free por|durante|for|ate #
    gratis|gratuito|free|gratuitos depois|then|e_depois
    periodo|dias de avaliacao|teste|experiencia|experimentacao|gratuidade
    teste|testar|experimente|experimentar por? # dias|dia|mes|meses|semanas
    <free|your|start|begin|day|days|month|week|premium|end|no|start_a|start_the trial|trials
    trial period|ends|end|expires|version|days|membership|account|then
    <day|days|week|weeks|month|months|year|try|try_for|try_it|try_it_for|start|start_for|start_your|join|join_for|watch|listen|begin free
    cancele|cancelar|cancela|cancel quando|a|any|at quiser|quiseres|qualquer|time|any
    cancel anytime
    sem fidelidade
    faturado|faturada|cobrado|cobrada|pago|billed mensalmente|anualmente|monthly|yearly|annually
    <do|no|ao|para_o pro|premium|vip !bono|evento|reu
    get|buy|need|add|upgrade more|extra|your? storage !space_by
    <obter|obtenha|adicionar|precisa_de|liberte mais espaco|armazenamento
    reativar|reative|retomar|reactivate|resume|restart MEU|MY? plano|plan|membership
    licenca|licencas anual|vitalicia|perpetua|comercial|profissional|mensal
    annual|yearly|lifetime|commercial|perpetual license|licence|access|deal
    passe|passaporte anual|mensal|semanal|diario
    annual|monthly|weekly|day|season pass
    fidelidade de|por? #
    programa|pontos de? fidelidade
    <seu|teu|meu teste termina|expira|acaba|terminou|acabou|expirou
    try|join|get|for|teste|testar|experimente|experimentar o|amazon? prime !minister|time|number|numbers|suspect|real_estate|example|factor`,
};
const MOVING = {
  words: `transferencia:_,s transfer:_,s,red,ring,ir,e,i,iu,ido,ida,irei transfira:_,m favorecid:o,a,os,as beneficiari:o,a,os,as beneficiar:y,ies iban nib sepa sac:ar,ou,ado,ando saque:_,s
    deposit:_,s,ed,ing,ar,e,ou,ado,ada,ando debit:_,s,ed,o,os,ar,ado,ada,ados extratos cheque:_,s bancari:o,a,os,as banking poupanca:_,s cofrinho:_,s transac:ao,oes transaction:_,s withdraw:_,s,n,al,als,ing remessa:_,s`,
  phrases: `^ ted|extrato|deposito|wire|swap|credito|credit $
    ted|doc ou|e|or|r doc|ted
    <fazer|fazer_um|fazer_uma|enviar|nova|novo|via|por|realizar|confirmar|limite_de ted !talk|talks
    <fazer|fazer_um|por|tarifa_de doc
    ted para|#
    agencia bancaria
    agencia e? n|no|numero|ag|conta|#
    conta corrente|poupanca|salario|digital|destino|origem|conjunta|pagamento|ordenado|remunerada|favorecida|a_ordem|#
    conta de destino|origem|pagamento|pagamentos|deposito
    chave aleatoria|do_recebedor
    extrato consolidado|mensal|completo|detalhado|do|da|dos
    extrato de conta|movimentacao|movimentacoes|pontos|pagamento|pagamentos|rendimentos
    <ver|meu|seu|consultar|exportar|baixar|emitir|abrir extrato !de
    <seu|meu|do_seu|escolha_o|selecione_o|qual_o|app_do|aplicativo_do|outro banco !de
    enviar|envie|mandar|mande|manda|pedir|peca|receber|receba|solicitar|guardar|guarde|colocar|coloque|adicionar|adicione|juntar|movimentar|tirar|retirar|retire|levantar|pegar|passar|mover|devolver|separar|seu|meu|ganhar|ganhe|emprestar um|o|seu|meu|mais? dinheiro|grana|valores|fundos
    dinheiro na|de|em|da|do conta|volta|especie|cofre
    <enviar|receber|sem|adicionar|dinheiro_ou fundos
    fundos insuficientes|disponiveis
    levantamento|levantar de? numerario|euros
    deposito minimo|em|recebido|programado|agendado|inicial|por|via|direto|judicial|r|#
    <fazer|faca|fazer_um|novo|meu|seu|valor_do|realizar|confirmar|comprovante_de|primeiro|efetuar|um|valor_de deposito !de
    send|request|receive|release|move|add|transfer|wire|withdraw|sending|adding|get|raise|borrow|your|collect your|the|more|some? money|cash|funds
    money order|transfer|market|request|sent|received
    wire money|funds|cash|details|instructions|payment
    available|insufficient|mutual|index|hedge|enough funds
    your|my|link|linked|external|choose|select|new|which MY? bank
    bank account|accounts|transfer|details|card|statement|deposit|app|login
    routing number
    account number|holder|ending|and_routing
    checking|savings|brokerage account|accounts
    ^ checking|savings $
    sort code
    swift|bic code|bic|swift
    codigo swift|bic|iban
    standing|direct debit|debits|order|deposit
    account|card|monthly|download|credit statement|statements
    limite do|de|para|pre|noturno|diario do|de|para? cartao|credito|pix|saque|transferencia|transferencias|aprovado
    aumentar|aumento|ajustar|pedir|alterar|meu|seu|novo o|de|do|meu|seu? limite|limites !de_tempo|de_caracteres|de_armazenamento|de_velocidade
    spending|credit|transaction|purchase|token limit|limits|cap|allowance
    autorizar|autorize|aprovar|aprove|liberar|confirmar|confirme MEU? operacao|lancamento|ordem
    lancamentos futuros
    movimentacao|movimentacoes financeira|financeiras|da_conta|na_conta
    <ver|compartilhar|baixar|enviar comprovante
    recipient address|gets|receives|account
    portabilidade de credito|salario
    nome|dados|telemovel|telefone|cpf|conta|banco|nif|numero do|da|de destinatario|destinataria
    tipo de chave
    dinheiro na_hora|rapido|extra|em_conta|vivo
    pre aprovado|aprovada|approved
    open finance|banking
    guardar|poupar|juntar todo|toda|por|cada mes|semana|dia
    chave multicanal|movel_digital
    limite disponivel|utilizado|liberado|total`,
};
const CONFIRM = {
  words: `otp itoken passcode`,
  phrases: `senha|codigo|pin|token|password de|com|with # digitos|numeros|algarismos|caracteres|digits|numbers
    digit|digits|number|digitos|numeros code|pin|passcode|password
    senha do|da|de|para cartao|banco|conta|app|transacao|transacoes|operacao|autorizar|confirmar|caixa
    senha eletronica|transacional|financeira|numerica|bancaria
    digite|informe|insira|confirme|confirmar|use|digitar|informar|inserir|introduza|introduzir|indique|coloque|repita|esqueci|sua|seu|tua|teu|minha|meu MEU? senha|pin|token|codigo|digitos
    palavra passe !cruzada
    enter|type|confirm|verify|use|provide|reenter|forgot|your|my|input|set|create your|the|a|with|my? pin|passcode|token|password
    enter|type|reenter|resend|input MY? code !editor|review|block|snippet
    your code is|expires|#
    pin code|number|de|do|pad|incorreto|invalido|incorrect|required
    ^ pin|token|codigo|senha $
    codigo de|por|via|do|no sms|mensagem|whatsapp|verificacao|confirmacao|autenticacao|autorizacao|acesso|validacao|banco|email|e_mail|telemovel|celular
    enviamos|mandamos|enviaremos|receba|recebeu|receber|reenviar|solicitar|gerar|pedir um|o|seu|novo? codigo|token
    sent|texted|resend|request you|your_phone? MY? new? code !review|editor|block|snippet
    send|get me? a|new code !review|editor|block|snippet
    one time code|password|passcode|pin
    verification|confirmation|authentication|authorization|authorisation|access|auth|sms|approval code|codes|pin
    token de|do|da|digital|bancario|gerado|expirado|expirou uso|cartao|banco|app|transacao|seguranca|autorizacao|digital|no|em|pelo
    token digital|bancario|do_banco|do_app|expirado
    security|hardware|soft|bank|digital token|key
    face|touch id to|para|or|ou
    confirm|authorize|approve|authorise|confirme|confirmar|autorizar|autorize|aprovar|validar|verify com|with|by|via|usando|using|pela|a|o MEU? MEU|MY? face|touch|biometria|digital|impressao|fingerprint|passkey|rosto|reconhecimento|biometrics
    use|usar|usando MEU|MY? face|touch|biometria|digital|fingerprint|impressao|biometrics id|digital? para|to|for autorizar|confirmar|pagar|concluir|continuar|authorize|approve|confirm|pay|continue|finish|complete
    biometria|digital|fingerprint|biometrics facial? para|to|for autorizar|confirmar|concluir|authorize|approve|confirm
    autorize|approve|authorize|authorise|decline MY? charge|login|request|spend|sale|operation
    double|side click|button to? confirm|approve|subscribe|install|to
    clique|pressione|toque duas vezes? para? confirmar|aprovar|instalar|autorizar
    <codigo|code do|from|no|in MY? autenticador|authenticator
    digite|insira|informe|introduza|enter|type MEU|MY? chave|security de|key seguranca|to|here
    autorizar|autorize|aprovar|aprove|confirmar|confirme com|na|pela|no|pelo MEU? app|aplicacao|aplicativo|chave|token|itoken|isafe`,
};
const SAVING = {
  words: `invest:_,s,ir,imento,imentos,ido,ida,idos,idor,idores,idora,ing,ed,ment,ments,e invista investindo cdb:_,s cdi lci lca selic fii:_,s etf:_,s dividend:_,s,o,os debenture:_,s rentabilidade aporte:_,s trading homebroker brokerage pgbl vgbl corretagem
    consignad:o,a,os,as fgts consorcio:_,s seguradora:_,s apolice:_,s insurance insured previdencia renegoci:ar,e,acao,acoes,ado dividas serasa inadimplen:cia,te`,
  phrases: `credito pessoal|imobiliario|pre|aprovado|rotativo|a_vista|parcelado|em_conta|disponivel|liberado|para_celular|para_telemovel|para_jogos|com_garantia|rural|habitacao|automovel|consumo|na_hora|online|especial|para_voce|de_r|de_#|#
    limite|linha|analise|simular|simule|pedir|contratar|oferta|proposta|pedido|quero|mais de|o|um|meu|seu? credito
    credito ou|e|or debito
    credit limit|line|lines|score|union|available|application|report|check|remaining|applied|#
    store|account|promotional|earn|apply|line|use|your|available of|the|your? credit
    antecipar|antecipe|antecipacao|adiantar|adiantamento o|do|de|seu|sua|a|as? fgts|saque|recebiveis|parcelas|salario|ir|restituicao|valor|decimo|#o|#
    renda fixa|variavel
    tesouro direto|ipca|prefixado|educa|renda
    fundo|fundos imobiliario|imobiliarios|cambial|multimercado|garantidor|de_acoes|de_renda|de_reserva
    reserva de emergencia
    rendimento|rendimentos da|do|mensal|bruto|liquido|diario|total|de conta|valor|#|r|mes|cdi
    rendimento|rendimentos mensal|bruto|liquido
    rendendo ate? #
    aplicar|aplicacao|aplicacoes|aplique em|na|no|minima|financeira|financeiras|automatica MEU? fundo|fundos|renda|tesouro|acoes|conta|#|de
    aplicacao|aplicacoes minima|financeira|financeiras
    <na|em_uma|criar|nova|minha|minhas|suas|criar_uma|guardar_na caixinha|caixinhas !de
    ordem|boleta de|a compra|venda|mercado
    enviar|executar|nova a? ordem
    ^ boleta $
    a mercado $
    banco #
    transferir|enviar|para|no|pelo|seu banco !de|central|mundial|da_praca|da_frente|do_carro|do_passageiro|do_motorista|dos_reus
    stop loss|gain|limit
    take profit
    index|retirement fund|account
    day trade
    trade now|stocks|crypto|options|shares
    place|open|close|confirm|execute|review MY? trade|trades|swap|swaps
    vender|encerrar|zerar|fechar|abrir|sell|close|open MEU|MY? posicao|posicoes|position|positions
    get|request|receive|receber|pedir|solicitar a|your|free|uma|um? quote|quotes|cotacao|orcamento
    market|limit|sell order
    certificados de? aforro
    bolsa de valores
    borrow up|money|now|from|against
    apply for a? credit
    seguro de|do|da|para|contra vida|automovel|auto|viagem|residencia|saude|carro|moto|casa|celular|responsabilidade|acidentes|roubo|equipamentos|garantia|pet|telemovel|desemprego|habitacao
    seguro auto|viagem|residencial|residencia|celular|prestamista|fianca|garantia|multirriscos|pet|desemprego|habitacao|automovel|obrigatorio|saude|vida|odontologico|empresarial|carro|moto|bike
    contratar|cotar|cotacao|simular|simule|renovar|cancelar|acionar|ativar|incluir|adicionar|sem|com|meu|seu|proteger|proteja do|de|o|um|seu|meu? seguro|seguros
    ^ MEU? seguro|seguros $
    <a|da|sua|minha|nova|esta|essa|uma|valor_da|outra|toda_a|quitar|negociar divida
    divida ativa|publica|total|vencida|atrasada|de_r|de_#
    negociar|negocie|quitar|quite|limpar|limpe|negociacao|consultar|parcelar sua|o|seu|de|a|as|suas|meu|minha|minhas|os|seus|uma? debitos|acordo|nome
    aceitar|aceito|aceite|fechar|fazer|faca|simular|simule|proposta|propor|parcela|firmar|quebra|formalizar o|um|de|do|seu? acordo|acordos
    acordo de_pagamento|disponivel|fechado
    cotacao do|da|de|online|atual
    cambio do|da|comercial|turismo|de_moeda
    ^ cambio $
    <casa_de|operacao_de|contrato_de|fechar cambio
    exchange rate|rates
    liquidez diaria|imediata|no_vencimento
    protecao contra|de roubo|furto|perda|quebra|compra|renda|pagamento
    adicionar|incluir|contratar|quero protecao
    protection plan
    franquia reduzida|normal|do_seguro
    ^ sinistro|franquia|aporte $
    bind policy
    coverage plan|limit|amount`,
};
const CRYPTO = {
  words: `usd usdt usdc brl eur gbp btc bitcoin:_,s ethereum litecoin dogecoin solana tether stablecoin:_,s satoshi:_,s criptomoeda:_,s criptoativo:_,s cripto cryptocurrenc:y,ies wallet:_,s nft:_,s staking memecoin:_,s altcoin:_,s metamask`,
  phrases: `jpy|chf|cad|aud|ars|clp|uyu|mxn|cny|eth|pln|sek|nok|dkk|czk|huf|ron|inr|idr|krw|sgd|hkd|nzd|zar|ils|aed|sar|cop|bob|pyg|ves|thb|vnd|rub|uah|twd|myr|egp|ngn|kes #
    ^ crypto $
    buy|sell|send|swap|trade|your|my|convert|receive|earn crypto
    crypto wallet|address|assets|exchange|deposit|account|portfolio|prices
    seed|recovery|secret phrase
    frase de|secreta|semente recuperacao|seguranca|secreta
    carteira digital|virtual|de_cripto|de_investimentos|fria !de|do
    <sua|minha|conectar|conecte|abrir carteira !de|do|profissional|nacional|estudantil
    swap tokens|eth|sol|now|for|from|coins
    bridge tokens|assets
    trocar|converter|converta|troque|vender|vende|venda real|moeda|moedas|euro|cripto|tokens
    mint now|nft
    approve|revoke|spend|import|swap|claim|receive|stake|burn MY? token|tokens`,
};
const TAXES = {
  words: `impost:o,os tributos tax:_,es,ed,able vat ipva iptu icms irpf irs iva iuc imi dpvat darf itbi itcmd multa:_,s coima:_,s pedagio:_,s portage:m,ns parquimetro:_,s`,
  phrases: `taxa|taxas de|da|do entrega|servico|servicos|cambio|administracao|juros|juro|inscricao|matricula|emissao|embarque|conveniencia|adesao|saque|rede|cancelamento|condominio|iluminacao|lixo|manutencao|remarcacao|reserva|limpeza|processamento|envio|resgate|corretagem|performance|custodia|urgencia|visita|plataforma|renovacao|licenciamento|deslocamento|esgoto|coleta|vistoria|bagagem|turismo
    taxa|taxas extra|fixa|unica|efetiva|adicional|incluida|incluidas|inclusas|inclusa|nominal|r|#|e_impostos|e_encargos
    sem|mais|isento|isenta|outras|cobramos|nenhuma|com de? taxa|taxas
    ^ taxa|taxas $
    cota|quota unica
    licenciamento do|de|anual|# veiculo|veiculos|#
    licenciamento anual|####
    das do|da|de mei|simples
    guia|guias do|da|de das|gps|inss|iss|ir|mei|gru|dam
    <parking|traffic|speeding|library|late|unpaid fine|fines|ticket|tickets
    parking meter|session|permit|spot|pass
    toll|tolls road|roads|pass|due|charge|booth|charges
    zona azul
    estacionamento rotativo
    interest rate|free|charged|charges|accrued
    nota|cupom fiscal
    simples nacional
    restituicao do|de imposto|ir
    contribuicao|contribuicoes mensal|sindical|minima|previdenciaria|voluntaria|de_r|#|de_melhoria
    ticket|cartao do|de estacionamento
    domain|dominio available|disponivel
    ^ estacionar $
    emitir|gerar|imprimir|baixar MEU? guia|guias
    quota|quotas|cota|cotas do|de? condominio|condominial|mensal|anual|socio
    renda da|de casa`,
};
const TOPUPS = {
  words: `recarga:_,s topup:_,s doac:ao,oes doar doando doador:_,a,es donativo:_,s vaquinha:_,s dizimo:_,s ofertar oferte gorjeta:_,s patrocin:ar,e donat:e,es,ed,ing,ion,ions crowdfunding fundrais:er,ers,ing tith:e,es,ing pledg:e,es,ed tipping airtime`,
  phrases: `recarregar|recarregue|recarregando o|a|seu|sua|meu|minha|mais|de|com? celular|bilhete|credito|creditos|telefone|telemovel|vale|conta|carteira|tag|diamantes|moedas|gemas|fichas|tv|internet|chip|passe|bilhetes|r|jogo
    recarregar|recarregue #
    carregar|carregamento|carregue o|a|de|do|seu|teu|meu? telemovel|passe|navegante|viva|bilhete|creditos|carteira|conta
    top up|ups
    bilhete unico
    vale transporte|alimentacao|refeicao|presente|presentes|gas|combustivel
    adicionar|adicione|colocar|coloque|por|inserir|pacote|pacotes|ganhar|usar|obter|obtenha|seus|meus|mais|suas|minhas|carregar|transferir mais|os|seus|meus|de? creditos|credito|moedas|gemas|diamantes|fichas|cristais|vidas|milhas !finais|academicos|academico
    creditos disponiveis|restantes|para|insuficientes|no|do|ao celular|recarga|conta|jogo
    creditos disponiveis|restantes|insuficientes
    add|load|get|reload|more|extra|earn|need|your|out|use|remaining|bonus|spend|collect more|some|your|of? credit|credits|coins|gems|diamonds|chips|lives
    add|load|reload|move more? funds|value
    credits remaining|left|available
    pre|pos|post pago|paga|paid
    operadora de|do|da? celular|telefone|telemovel
    escolha|selecione|escolher|qual MEU? operadora
    mobile|phone|game|sim recharge|credit|credits|top_up
    recharge now|your|amount|phone|sim
    ^ recharge|recarregue|doe|apoiar|apoie|contribuir|contribua|contribuicao|sponsor|colaborar $
    doe agora|ja|aqui|hoje|qualquer|para|um|uma|seu|sua|mensalmente|r|#
    contribuir|contribua|contribuem|colabore com|agora|financeiramente|mensalmente
    apoie|apoiar|apoia|apoiando com|agora|o|a|este|esta|esse|essa|nosso|nossa|meu|minha|um|uma? projeto|criador|criadora|campanha|causa|canal|artista|jornalismo|mensalmente|#
    <dar|deixar|deixe|adicionar|para_a|dar_uma|deixar_uma|uma caixinha !de
    support us|me|monthly
    support our|this|the|your creator|creators|project|channel|campaign|cause|streamer|artist|journalism|work
    leave|add|give|send|no|include|custom|enter|your MY? tip|tips
    tip amount|jar|your|driver|courier|creator|streamer|now
    tip the driver|courier|creator|streamer|staff|artist
    chip in
    back this|the project|campaign|creator
    tip|tips #%
    make|give|send a|your|us|this|the? gift|contribution
    enviar|envie|mandar|mande MEU? presente|presentes
    por|for|custa|costs #_moedas|#_gemas|#_diamantes|#_coins|#_gems|#_diamonds
    gift subscription|sub|subs
    super chat|thanks
    give once|monthly|today|now|generously
    super like|likes
    get|buy|use|more|activate a|more|your? boosts
    pacote|pacotes de dados|internet|minutos #
    <contratar|ativar|assinar pacote`,
};
const BETS = {
  words: `apost:a,as,ar,e,ou,ando,ador,adores,ei betting wager:_,s,ing parlay jackpot sportsbook bookmaker:_,s casino:_,s cassino:_,s roleta roulette blackjack loteria:_,s loterica:_,s lotofacil lotomania timemania raspadinha:_,s euromilhoes totoloto totobola
    lotter:y,ies lotto powerball raffle:_,s rifa:_,s gambl:e,ing bolao boloes surpresinha freebet:_,s leil:ao,oes,oeiro auction:_,s,eer,ed bidd:ing,er,ers arremat:ar,e,ou,ado,ada,ante,antes`,
  phrases: `mega sena|da_virada
    ^ quina|bet|bets|lance|bid|bids|stake|poker $
    place|your|my|live|max|min|make|confirm|combo|single|open|new|share MY? bet|bets
    ^ odds $
    odds #|boost|boosts|ao_vivo|atualizadas
    <as|melhores|best|live|minhas|decimal odds !of|are|were|that
    bet slip|now|builder|amount|placed|credits|#
    slot machine|machines|games
    <online|play slots
    poker online|chips|room
    stake amount|per|crypto|#
    enter|your|min|minimum|max|maximum MY? stake
    jogo|jogos do|de bicho|azar
    fortune tiger
    jogue com responsabilidade
    scratch card|cards
    dar|fazer|faca|enviar|envie|novo|seu|meu|confirmar|cobrir|aumentar|registrar|registar|efetuar|oferecer|maior um|o|seu|meu|novo|maior? lance|lances|licitacao
    lance minimo|inicial|atual|maximo|embutido|fixo|vencedor|automatico|enviado|aceito|coberto|r|de_r|de_#|#
    lances recebidos|embutidos
    licitacao minima|atual|maxima
    place|submit|make|raise|increase|current|highest|max|maximum|winning|minimum|starting|opening|your|my|new|confirm|enter|next|retract a|your|the|my|new? bid|bids
    bid now|amount|history|increment|again|more|placed|accepted|#
    reserve price
    <confirmar|registrar|registar|salvar|fazer|enviar|meus palpite|palpites
    registrar|registar|confirmar MEU? jogo|bilhete
    cotacao|cotacoes|odd #`,
};
const GAMES = {
  words: `robux vbucks minecoins microtransac:ao,oes lootbox:_,es`,
  phrases: `v bucks
    moedas|gemas|diamantes|cristais|fichas|vidas do_jogo|extras|infinitas|ilimitadas|bonus
    pacote|pacotes|bau de moedas|gemas|diamantes|cristais|fichas|vidas|energia|ouro|figurinhas|estrelas|iniciante
    pacote inicial|iniciante
    passe de|premium batalha|temporada|elite
    battle|season|royal|vip|elite pass
    coin|coins|gem|gems|diamond|starter|value|card|booster pack|packs|bundle
    loot box|boxes
    get|earn|extra|unlimited|free more|extra|free? skins|boosters
    desbloquear|desbloqueie|destravar|liberar|unlock MEU|MY? tudo|todos|todas|recursos|acesso|completo|completa|premium|versao|full|all|everything|now|jogo|access|features|content|unlimited
    in app purchase|purchases
    full version|game for`,
};
const TRIPS = {
  words: `uberx`,
  phrases: `emitir|emita|emissao|reservar|reserve|cancelar|remarcar|alterar|sua|suas|minha|minhas|buscar|busque|valor|escolher|vender|vende da|a|as|de|sua|minha? passagem|passagens|bilhete|bilhetes !biblica|biblicas
    passagem|passagens|bilhete|bilhetes de? aerea|aereas|aereo|aereos|rodoviaria|rodoviarias|onibus|trem|aviao|comboio|autocarro|ida|volta|embarque|eletronico
    milhas aereas|smiles|latam|azul|disponiveis|necessarias|e|ou dinheiro|resgatar
    milhas aereas|smiles|disponiveis|necessarias
    troca|resgate|transferencia de pontos|milhas
    usar|usando|use|trocar|troque|transferir|converter|junte MEU? #? pontos
    com|suas|mil|usar|usando|use|trocar|troque|acumule|ganhe|minhas suas|#? milhas
    use|using|spend|with|your|points|convert your|my|and? #? points|miles
    miles plus|needed|and_points
    reserva paga|garantida|reembolsavel
    nao|non reembolsavel|refundable
    reservar|reserve|reservado e? agora|quarto|hotel|hospedagem|now|a_room|your_room|your_stay|room
    finalizar|concluir|garantir|confirmar|efetuar|fechar MEU? reserva|hospedagem|viagem|corrida|estadia
    book now|room|flight|ticket|tickets|hotel|online|and_pay
    book|reserve your|a|my|this|it stay|room|flight|trip|ride|table|seat|seats|ticket|tickets|hotel|tour|now
    confirm|complete|finish|manage|review|finalize your|the|and|this? booking|reservation|ride|trip|stay
    get|book|select|choose|reserve|find|sell|transfer|your MY? tickets|seats
    <a|valor_da|por diaria !de
    chamar|chame|pedir|solicitar|request|confirm|get|call MEU|MY? uber|taxi|corrida|ride|lyft|motorista|cab|carona|viagem
    ride request|estimate|options
    uber black|comfort|x|pool|eats|flash|moto
    estimated|estimate cost|total
    escolha|escolher|confirmar|selecionar|selecione|marcar MEU? assento|assentos|poltrona|poltronas
    choose|select|pick|confirm|change MY? seat|seats
    round trip|trips
    one way trip|flight|ticket|fare
    <somente|so|apenas ida
    ida e volta
    ^ reservar|reserve $
    room|seat|cabin|paid upgrade|upgrades
    reserva|reservas de hotel|voo|quarto|viagem|carro|mesa|passagem
    bagagem|mala despachada|extra|adicional|de_porao
    checked bag|bags|baggage
    assento|lugar conforto|preferencial|xl
    extra legroom`,
};
const TERMS = String.raw`(?<!(?:semanal|semanalmente|weekly)[^a-z]{1,4}(?:mensal|monthly))${SEP}(?:anual|semestral|trimestral|annual|annually|yearly)(?![a-z])`;
const WORDS = table([PAYING, BUYING, CARDS, PLANS, MOVING, CONFIRM, SAVING, CRYPTO, TAXES, TOPUPS, BETS, GAMES, TRIPS], {
  // "in order to" buys nothing.
  order: String.raw`(?<!(?<![a-z])in order)|(?! to| that| for)`,
  // The choice of a plan's term ("Mensal", "Anual"), not of how often to repeat ("Semanal", "Mensal", "Anual").
  mensal: TERMS, monthly: TERMS,
  // Not a programmer's "technical debt".
  debt: String.raw`(?<!tech(?:nical)? debt)`,
  // An agency and an account ("Ag. 0001 C/C 12345-6"), not letters inside a hash.
  ag: String.raw`(?<!\dag)[.:\s]{1,3}\d{3}`,
  cc: String.raw`(?<!\dcc)[.:\s]{1,3}\d{4}`,
  // A purchase order ("PO 4500012").
  po: String.raw`[ #:\-]{1,3}\d{5}`,
  // Rs. 500, but not a state and its post code or a date ("RS 90010-000"), nor a file ("main.rs 40").
  rs: String.raw`(?<!\.rs)\.\s{0,2}\d|(?<!\.rs)\s?\d{1,3}(?:[.,]\d{2,3}){0,3}(?![\d/:\-])`,
  kr: String.raw`\.?\s{0,2}\d`,
});

// ---------- numbers and signs ----------
// "$" is money by a number, after a country's letters, or on its own; not in "${name}", "$(" or a terminal's "~$ ls".
const DOLLAR = /\$\s{0,3}[-+]?[.,]?\d|\d\s?\$|(?<![a-z])(?:r|us|u|au?|ca?|s|rd|nt|hk|nz|mx|cl|cu)\$|(?:^|[:(])[^\S\n]{0,3}\$[^\S\n]{0,3}$/m;
// An amount with its cents: 1.234,56 or 120,00 anywhere, and one like 3,14 only on its own, as a price in a list is. Not a
// percentage, a measure, a date nor a version (10.15).
const AMOUNT = /(?<![\d.,:/]|(?:v|versao|version|release|build|ubuntu|macos|os x|ios|android|python|node|windows|kernel|figur[ae]|fig\.?|tabel[ae]|table|section|secao|chapter|capitulo|item)\s{0,3})(?:\d{1,3}(?:[.,' ]\d{3})+|\d{2,9})[.,]\d{2}(?![\d%]|[.,:/]\d|\s{0,3}(?:%|(?:[kmcg]?m|[kmgt]b|[km]?g|m?l|m?s|[kmg]?hz|h|x|min|sec|seg|px|pt|em|rem|[km]?w|kwh|v|bpm|fps|km\/h|graus|degrees)(?![a-z])))/;
const CENTS = /[.,]\d\d(?!\d)/, PRICE = /^[^\S\n]{0,9}[+\-−]?[^\S\n]{0,3}\d{1,9}[.,]\d{2}[^\S\n]{0,9}$/m;
// A card's number or a boleto's, written out; a card with its digits hidden ("•••• 4242", "**** 4242").
const DIGITS = /(?:\d{4}([ -])\d{4}\1\d{4}\1\d{4}|3\d{3}([ -])\d{6}\2\d{5}|\d{5}\.\d{5} \d{5}\.\d{6} \d{5}\.\d{6} \d \d{14}|\d{11}[- ]\d \d{11}[- ]\d|\d{44}(?:\d{3,4})?)(?!\d)/y;
const MASKED = /(?:[•●∙⋅·・‧∗]{2}|\*{3})[ \-]{0,3}\d{4}(?!\d)|\.{3}(?!(?:19|20)\d\d)\d{4}(?![\d.])/, HIDES = /[•●∙⋅·・‧∗]{2}|\*{3}|\.{3}\d/;
// What comes right after a number: a currency's code or name, "a month", "x sem juros", "vezes", coins of a game, a coin of crypto.
const AFTER = new RegExp(String.raw`\s{0,3}(?:(?:${[
  'jpy|chf|cad|aud|ars|clp|uyu|mxn|cny|eth|pln|sek|nok|dkk|czk|huf|ron|inr|idr|krw|sgd|hkd|nzd|zar|ils|aed|sar|cop|bob|pyg|ves|thb|php|vnd|rub|uah|twd|myr|egp|ngn|kes|kr|kc|tl|zl|kn|bnb|xrp|doge|ltc|matic|trx|avax|shib|dai|sats?|gwei|wei',
  'pesos|libras|rublos|francos|ienes|yen|yuan|rupees?|rupias?|kwanzas?|meticais|escudos|zlotys?|zł|kron[eo]r|rubles?|dirhams?|shekels?|liras?|quid|bucks|soles|pesetas|baht|dong|pounds? sterling|libras esterlinas',
  '(?:mensais|mensal|mensalmente|anuais|monthly|yearly|annually)',
  String.raw`(?:\/|por|per|ao|a|cada|each|every)\s{0,3}(?:mes|month|mo|ano|year|yr)|\/\s?(?:wk|week|semana|noite|night|diaria|pessoa)|(?:por|per|a|each) (?:noite|night|diaria|pessoa|person|passageiro|passenger)`,
  String.raw`x (?:sem|no cartao|de (?!\d{1,4}\s?(?:rep|min|seg|sec|m|km|kg|x)(?:s|eticoes|s?egundos)?(?![a-z]))\d{1,9})|vezes (?:sem|no|de \d{1,9})`,
  String.raw`(?:adultos?|adults?|hospedes?|passageiros?|passengers?)(?=[^\S\n]{0,3}(?:[^a-z\s]|\n|$))|(?:noites?|nights?)[^a-z\d]{1,4}\d{1,2} (?:quartos?|rooms?|hospedes?|guests?|adult)[a-z]{0,3}`,
  'diarias?|shares|acoes d[ae]|cotas d[eo]',
].join('|')})(?![a-z])|%\s?(?:off|apr|apy|a\.\s?[am]\.|p\.\s?a\.|(?:ao|do) (?:ano|mes|dia|cdi))(?![a-z]))`, 'y');
const COINS = /(?<=\d{3}|\d[.,]\d{3}|\(\d{1,2}) (?:moedas|gemas|diamantes|cristais|fichas|creditos|milhas|coins|gems|diamonds|credits|chips|miles)(?![a-z])|(?<=\d[.,]\d{1,12})\s?(?:sol|ada|dot|ton|link|uni)(?![a-z])/y;
// An address on a blockchain: 0x and forty digits, or its two ends ("0x71C7...976F").
const CHAIN = /x(?:[\da-f]{40}(?![\da-z])|[\da-f]{2,8}\.{3}[\da-f]{2})/y;
function sayNumber(t, start, end, c) {
  const size = end - start;
  if (size === 1 && c === 120 && t.charCodeAt(start) === 48) { CHAIN.lastIndex = end; if (CHAIN.test(t)) return true; }
  if (size === 4 || size === 5 || size === 11 || size >= 44) { DIGITS.lastIndex = start; if (DIGITS.test(t)) return true; }
  let i = end;
  while (i < end + 3 && (c === 32 || c === 10 || c === 9)) c = t.charCodeAt(++i);
  if (!((c >= 97 && c <= 122) || c === 47 || c === 37)) return false;
  AFTER.lastIndex = COINS.lastIndex = end;
  return AFTER.test(t) || COINS.test(t);
}
function signs(t) {
  if (t.includes('$') && DOLLAR.test(t)) return true;
  return walk(t, WORDS, sayNumber) || (CENTS.test(t) && (PRICE.test(t) || AMOUNT.test(t))) || (HIDES.test(t) && MASKED.test(t));
}
/** Does this text have a sign of money in it? */
export const speaks = (raw) => anyReading(raw, signs);

// ---------- banks, shops and ways to pay ----------
// By the app, the window's title or the address: only there, where a name says whose screen it is.
// Names nobody uses for anything else. One of six letters or more also counts stuck to others in a site ("meunubank.com").
const BRANDS = `nubank itau itaucard bradesco bradescard santander sicoob sicredi banrisul banestes banpara banese btg btgpactual picpay pagbank pagseguro digio agibank bmg daycoval sofisa cresol unicred ailos viacredi credz trigg will_bank conta_simples superdigital recargapay banqi modalmais
  caixa_tem caixa_economica caixa_loterias neon_pagamentos ame_digital remessa_online contaazul conta_azul cora_bank mercantil_do_brasil nuinvest easynvest toro_investimentos genial_investimentos agora_investimentos ativa_investimentos kinvo empiricus nuconta nupay
  getnet sumup infinitepay hotmart kiwify eduzz monetizze braip perfectpay ticto kirvano cakto lastlink hubla cartpanda appmax yampi asaas iugu vindi gerencianet efipay pagarme wirecard moip ebanx celcoin openpix abacatepay userede safrapay galaxpay pagali
  mercado_pago mercado_livre mercado_libre mercado_credito mercado_bitcoin
  paypal stripe venmo zelle cash_app revolut klarna afterpay clearpay adyen worldpay braintree mollie razorpay paytm phonepe gpay google_pay google_wallet apple_pay samsung_pay amazon_pay shop_pay alipay wechat_pay skrill neteller payoneer paysafe paysafecard payu mpesa m_pesa gcash grabpay kakaopay sezzle splitit chargebee recurly lemonsqueezy lemon_squeezy
  gumroad fastspring squareup western_union moneygram remitly worldremit bizum bancontact mobilepay vipps twint satispay giropay mb_way mbway multibanco paylib
  patreon ko_fi buymeacoffee buy_me_a_coffee gofundme kickstarter indiegogo vakinha catarse apoia_se benfeitoria doare justgiving givebutter donorbox opencollective open_collective liberapay livepix streamelements
  wells_fargo citibank citigroup capital_one pnc_bank truist usaa american_express americanexpress amex goldman_sachs morgan_stanley navy_federal navyfederal barclays barclaycard hsbc lloyds natwest monzo starling_bank tsb rbc scotiabank cibc desjardins commbank westpac bnp_paribas bnpparibas societe_generale credit_agricole boursorama postbank sparkasse commerzbank dkb rabobank abn_amro bunq unicredit intesa_sanpaolo bbva caixabank sabadell bankinter
  openbank kutxabank abanca cgd caixadirecta caixa_directa millenniumbcp millennium_bcp novobanco novo_banco montepio activobank bpi credito_agricola moey eurobic cofidis cetelem oney banamex citibanamex banorte bancolombia davivienda nequi daviplata uala interbank yape hdfc icici ocbc maybank credit_karma
  binance coinbase bitso foxbit novadax ripio bybit okx kucoin bitget gate_io bitfinex bitstamp metamask trust_wallet ledger_live trezor electrum uniswap pancakeswap opensea etoro robinhood etrade e_trade webull ameritrade interactive_brokers ibkr degiro plus500 xtb moonpay bitpay paxful fidelity_investments charles_schwab schwab trading_212 mynt
  shopee shein temu aliexpress alibaba ebay magalu magazine_luiza americanas casas_bahia pontofrio ponto_frio carrefour walmart bestbuy best_buy costco etsy zalando asos netshoes dafiti riachuelo kabum pichau enjoei olx elo7 leroy_merlin madeiramadeira madeira_madeira shopify nuvemshop loja_integrada vtex woocommerce drogasil droga_raia drogaraia ultrafarma petz cobasi fnac worten pingo_doce elcorteingles el_corte_ingles ikea decathlon mediamarkt currys tesco sainsburys asda kroger instacart estante_virtual
  ifood rappi uber_eats ubereats doordash grubhub deliveroo just_eat justeat glovo postmates ze_delivery aiqfome bolt_food foodpanda swiggy zomato pizza_hut cabify lyft indrive blablacar
  booking_com airbnb expedia decolar latam voegol voeazul maxmilhas hurb trivago skyscanner ryanair easyjet flytap clickbus quero_passagem livelo ticketmaster eventim sympla ingresse eventbrite stubhub blueticket seatgeek vivid_seats ticketline trainline omio flixbus
  betano betfair betnacional sportingbet betway superbet betsson betclic esportes_da_sorte esportiva_bet pixbet estrela_bet novibet galera_bet vaidebet parimatch rivalo draftkings fanduel betmgm william_hill ladbrokes paddy_power paddypower bwin unibet pokerstars solverde jogos_santa_casa polymarket kalshi
  porto_seguro tokio_marine mapfre allianz sulamerica youse geico state_farm statefarm allstate ageas lendingtree sem_parar_app semparar conectcar veloe via_verde viaverde ezpass e_zpass zuldigital zul_digital estapar parkmobile paybyphone sefaz portal_das_financas portaldasfinancas turbotax steampowered nuuvem g2a eneba kinguin humble_bundle humblebundle eshop playstation_store epic_games_store`.trim().split(/\s+/);
const PLACES = table([{
  words: `bank:_,s banking banque corretora:_,s broker:_,s financeira:_,s seguradora:_,s seguros crypto wallet:_,s internetbanking ${BRANDS.filter((x) => !/[\d_]/.test(x)).join(' ')} ${BRANDS.filter((x) => /^[a-z_]+$/.test(x) && x.includes('_')).map((x) => x.replaceAll('_', '')).join(' ')}`,
  phrases: `banco|bancos !de_dados|de_horas|de_talentos|de_imagens|de_questoes|de_sangue|de_provas
    carteira|carteiras
    ${BRANDS.filter((x) => /^[a-z_]+$/.test(x) && x.includes('_')).map((x) => x.replaceAll('_', ' ')).join('\n')}`,
}], { n: '26(?![a-z])', c: '6 ?bank', f: '12[ .]?bet', bet: ' ?365', elo: '7(?![a-z])', g: '2a(?![a-z])', plus: '500', ticket: '360', trading: ' ?212' });
const NUMBERED = /(?:99 ?(?:app|pay|food|pop|freelas)|(?:1x|22|888|7k)[ .]?(?:bet|casino|games)|123 ?milhas)(?![a-z])/y;
// Names that are plain words too: only as the whole name of an app (or its first part: "Inter Empresas"), or a part of the site's own ("chase.com").
const NAMED = new Set(`xp xpi rico wise chase avenue nomad nomadglobal clear citi cielo amazon c6 inter bancointer neon next`.split(' '));
const APPS = new Set(`caixa iti original safra bv pan will digio stone ton cora ame modal warren rede vero efi zoop juno paddle square affirm ally chime sofi discover marcus vanguard fidelity nationwide halifax starling tangerine anz nab ing lcl bcp plin sbi dbs uob swish lydia blik xoom ria pnc
  kraken phantom exodus ledger gemini blockchain uphold safepal submarino target wish centauro renner zara natura continente argos uber bolt booking kayak buser smiles esfera azul gol tap stake kto blaze pinnacle placard steam loterias upstart youse pier zul tesouro cash conta trust bizum toro`.split(/\s+/));
const STORES = /^(?:epic games(?: store| launcher)?|sem parar|app store|play store|google play|microsoft store|galaxy store|mac app store|99|bb)$/;
const TAIL = /(?: (?:mobile|app|empresas?|investimentos|invest|business|pj|digital|brasil|portugal|corretora|finance|bank|personnalite|home|web|pro|br|pt|us|uk|global|money|account|conta))+$/;
const isPlace = (app) => { const t = app.replace(/\s+/g, ' ').trim().replace(/\.com(?:\.br)?$/, ''); if (t.length > 200) return false; return [t, t.split(/\s?[:|(–—·]|\s-\s/)[0].trim()].some((x) => [x, x.replace(TAIL, '')].some((y) => NAMED.has(y) || APPS.has(y) || STORES.test(y))); };

// ---------- a site ----------
const STUCK = new RegExp(BRANDS.map((x) => x.replaceAll('_', '-?')).filter((x) => x.replaceAll('-?', '').length >= 6).join('|'));
const SITE = new RegExp(['banco|bank|pagamento|pagar|pagseguro|pagto|pay(?!load|ne|roll-?api)|checkout|billing|invoice|fatura|boleto|(?<![a-z])(?:cart|carrinho|caixa\\.gov|bb\\.com|pix|loja|shop|store)(?![a-z])',
  'loja(?!mento)|(?<!work|photo|bi)shop|(?<!re|fire)store(?![a-z])|compra(?!ss)|ingresso|tickets?(?![a-z])|cartao|cartoes|credito(?!rio)|emprestimo|financiamento|financeira|consorcio|seguradora|seguros|insurance|insure|mortgage|loans?(?![a-z])|credit|money|wallet|carteira',
  'crypto(?!graph)|cripto(?!graf)|bitcoin|trading|broker|corretora|invest(?!ig)|doacao|doacoes|donate|donation|vaquinha|crowdfund|loteria|loterica|lottery|casino|cassino|aposta|betting|sportsbet|\\.bet(?:\\.br)?$|leilao|leiloes|auction|subscri(?!pt)|assinatura|assine|recarga|topup',
  '(?<![a-z])(?:tax|taxes|irs|iptu|ipva|sefaz|fazenda|pedido|pedidos|orders?|donations?|giving|basket|bag|pague|fees?)(?![a-z])|(?<![a-z])gemini\\.com$|pedagio|tesourodireto|^(?:pag\\.ae|apoia\\.se)$|mpago'].join('|'));
// In an address, words stuck together: "/finalizarcompra", "/placeorder", "addToCart".
const JOINED = /\/(?:planos|plans|planform|premium|upgrade|doe|apoie|signup\/plan\w{0,9})(?![a-z\d\-])|(?:add|go|view|my|your|proceed)(?:to)?[-_]?cart|(?:place|my|new|confirm|submit)[-_]?order|(?:buy|pay|order|donate|subscribe|upgrade)now|(?:finalizar|fechar|confirmar|efetuar|realizar|meu|minha|meus|minhas|nova|novo|resumo(?:da|do)?|concluir)[-_]?(?:compra|pedido|carrinho|pagamento|sacola|assinatura|doacao|transferencia|pix|aposta|recarga)/;
export const hostOf = (url) => { for (const u of url ? [url, `https://${url}`] : []) try { const h = new URL(u).hostname; if (h) return h; } catch { /* not whole */ } return ''; };
/** The name the site goes by: "inter" of www.inter.co, "bb" of www.bb.com.br. */
const ownName = (labels) => { const list = labels.slice(0, -1); while (list.length > 1 && /^(?:com?|net|org|gov|edu|bet|ac|uk|br|pt)$/.test(list.at(-1))) list.pop(); return list.at(-1) ?? ''; };
function isMoneySite(url) {
  const host = fold(hostOf(url)).slice(-253), labels = host.split('.');
  return !!host && (SITE.test(host) || STUCK.test(host) || labels.some((x) => NAMED.has(x)) || [ownName(labels)].some((x) => APPS.has(x) || STORES.test(x)));
}
function sayPlace(t, start, end) { if (end - start > 3) return false; NUMBERED.lastIndex = start; return NUMBERED.test(t); }
const isPlaceText = (t) => walk(t, PLACES, sayPlace);
/** Is it the screen of a bank, a shop or a way to pay, by its app, its title or its address? */
export const from = ({ app, title, url, address }) => [app, title, url, address].some((x) => !!x && anyReading(x, isPlaceText))
  || anyReading(app, isPlace) || isMoneySite(url) || [url, address].some((x) => !!x && JOINED.test(fold(x)));

// ---------- fields and pages the free steps look at ----------
// A field for a password or a code, by what it's called. A postal or a country code is neither, nor source code.
export const SECRET = word(String.raw`senhas?|palavras?[- ]passe|passwords?|passcode|passphrase|pin|otp|2fa|mfa|i?tokens?|codigos?|cod\.? (?:de )?(?:seg|verif|conf|acesso)[a-z]*|codes?|cvv2?|cvc2?|csc`);
export const OTHER_CODE = /(?:codigo|code) (?:postal|do pais|de area|editor|cell|block)|(?:zip|postal|post|area|country|source|dial(?:ing)?) code|codigo[- ]fonte/;
// Where "Cancel" ends a plan or an order, not what is on the screen.
export const RENEWS = /(?<![a-z])(?:re)?(?:assina|subscri|renova|renew)|(?<![a-z])(?:pedidos?|(?<!in )orders?|encomendas?|memberships?|mensalidades?|anuidades?)(?![a-z])/;
