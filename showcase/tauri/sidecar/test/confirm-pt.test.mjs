// Yes and no in Portuguese and English (a refusal is never a yes), and the risky buttons in Portuguese: both copies of
// the word list (safety.mjs and the macOS helper) catch the same labels.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { dialogAsks, dialogKey, isRiskyClick, isRiskyControl, isYes, makeReview, NAME_MAX, reviewKind, RISKY_CLICK, riskyKind, EMPTY_TRASH, TO_TRASH, UNSEEN } from '../safety.mjs';
import { $t, I18N } from '../i18n.mjs';

const cases = (s) => [s, s.toUpperCase(), s.normalize('NFD')];

// ---------- yes and no ----------
const YES = ['sim', 's', 'pode', 'Pode.', 'pode sim', 'pode ir', 'pode fazer', 'Pode fazer!', 'autorizo', 'Permitir', 'permito', 'confirmo', 'Sim, pode', 'Sim, pode apagar',
  'y', 'yes', 'Yes please', 'yeah', 'ok', 'go', 'Go!', 'go ahead', 'go for it', 'do it', 'allow', 'sure', 'run it', 'approve', 'Approve it', 'aprovar', 'aprovo', 'Aprovo sim'];
const NO = ['não aprovo', 'nao aprovo', 'não aprovar', "don't approve", 'don’t approve', 'do not approve', 'never approve', 'recuso', 'recusar', 'decline', 'aprovo não', 'aprovo, cancela', 'reprovo', 'aprovação', 'approved',
  'sim, mas não apaga', 'sim não', 'confirmo que não', 'permitir não', 'permito nada', 'ok não', 'pode ir embora', 'pode fazer outra coisa', 'pode parar', 'pode não',
  'sim, nunca', 'sim, jamais', 'sim, nem pensar', 'sim, nenhum', 'sim, nenhuma', 'sim, para', 'ok, pare', 'ok, parar', 'sim, espera', 'sim, espere', 'ok cancela', 'ok cancele', 'ok cancelar', 'ok, negativo', 'ok nao',
  'yes but do not', 'go away', 'go back', 'ok, go away', 'go home', "yes, don't", 'yes, don’t', 'yes dont', "ok it doesn't", "ok I can't", "ok I won't", 'yes, never', 'ok stop', 'ok wait', 'ok cancel', 'ok no', 'ok nope', 'yes, not now',
  'não', 'no', 'nope', 'cancel', '', null, undefined, 'simular', 'sábado', "y'all", 'talvez', 'maybe'];
for (const y of YES) for (const t of cases(y)) assert.ok(isYes(t), `"${t}" is a yes`);
for (const n of NO) for (const t of n == null ? [n] : cases(n)) assert.ok(!isYes(t), `"${t}" is not a yes`);

// The question's buttons: the overlay (host.js) answers 'yes' for the first one and null for any other.
const host = fs.readFileSync(new URL('../../../jarvis/host.js', import.meta.url), 'utf8');
assert.equal(host.split("finishAsk(i === 0 ? 'yes' : null)").length, 3, 'the bubble and the notch answer yes or null');
const lang = I18N.lang;
for (const [l, allow, dont] of [['en', 'Approve', 'Decline'], ['pt-BR', 'Aprovar', 'Recusar']]) {
  I18N.set(l);
  assert.deepEqual([$t('Approve'), $t('Decline')], [allow, dont], l);
  for (const t of [...cases($t('Approve')), 'yes']) assert.ok(isYes(t), `${l}: "${t}" allows`);
  for (const t of [...cases($t('Decline')), null]) assert.ok(!isYes(t), `${l}: "${t}" refuses`);
}
I18N.set(lang);

// ---------- risky buttons ----------
// [label, its kind]
const RISKY = [
  ['Deletar', 'deletar'], ['Remover', 'remover'], ['Excluir', 'excluir'], ['Apagar', 'apagar'], ['Enviar', 'enviar'], ['Finalizar compra', 'finalizar compra'], ['Finalizar pedido', 'finalizar pedido'],
  ['Fechar pedido', 'fechar pedido'], ['Fazer pedido', 'fazer pedido'], ['Confirmar pagamento', 'confirmar pagamento'], ['Confirmar pedido', 'confirmar pedido'], ['Confirmar o pedido', 'confirmar o pedido'],
  ['Confirmar compra', 'confirmar compra'], ['Confirmar transferência', 'confirmar transferência'], ['Confirmar transferencia', 'confirmar transferencia'], ['Publicar', 'publicar'], ['Postar', 'postar'],
  ['Transferir', 'transferir'], ['Sacar', 'sacar'], ['Sair', 'sair'], [' Sair… ', 'sair'], ['Sair da conta', 'sair da conta'], ['Sair da minha conta', 'sair da minha conta'], ['Sair de todas as contas', 'sair de todas as contas'],
  ['Encerrar sessão', 'encerrar sessão'], ['Encerrar sessao', 'encerrar sessao'], ['Encerrar a sessão', 'encerrar a sessão'], ['Encerrar todas as outras sessões', 'encerrar todas as outras sessões'], ['Terminar sessão', 'terminar sessão'],
  ['Encerrar conta', 'encerrar conta'], ['Encerrar sua conta', 'encerrar sua conta'], ['Excluir conta', 'excluir conta'], ['Excluir a minha conta', 'excluir a minha conta'], ['Fechar conta', 'fechar conta'],
  ['Desativar conta', 'desativar conta'], ['Desativar', 'desativar'], ['Cancelar assinatura', 'cancelar assinatura'], ['Cancelar a assinatura', 'cancelar a assinatura'], ['Cancelar meu plano', 'cancelar meu plano'],
  ['Cancelar plano', 'cancelar plano'], ['Cancelar conta', 'cancelar conta'], ['Cancelar pedido', 'cancelar pedido'], ['Cancelar seu pedido', 'cancelar seu pedido'], ['Cancelar inscrição', 'cancelar inscrição'], ['Cancelar inscricao', 'cancelar inscricao'],
  ['Desinstalar', 'desinstalar'], ['Esvaziar Lixo', 'esvaziar lixo'], ['Esvaziar o Lixo…', 'esvaziar o lixo'], ['Esvaziar Lixeira', 'esvaziar lixeira'], ['Descartar', 'descartar'], ['Redefinir', 'redefinir'],
  ['Formatar', 'formatar'], ['Formatar disco', 'formatar'], ['Limpar tudo', 'limpar tudo'], ['Revogar', 'revogar'], ['Desconectar', 'desconectar'], ['Cancelar\u00a0 assinatura', 'cancelar assinatura'],
];
const SAFE = ['Formatar texto', 'Formatar o texto', 'Sair da tela cheia', 'Salvar e sair', 'Publicações', 'Publicação', 'Remetente', 'Transferências', 'Cancelar', 'Fechar', 'Encerrar', 'Finalizar', 'Confirmar', 'Configurações', 'Redefinição', 'Formato', 'Pagamentos',
  'Minha conta', 'Sessão', 'Pedidos', 'Assinaturas', 'Settings', 'Information', 'Sender', 'Formatting'];
const ENGLISH = [['Delete', 'delete'], ['Delete account', 'delete'], ['Format', 'format'], ['Close my account', 'close my account'], ['Cancel subscription', 'cancel subscription'], ['Place order', 'place order'], ['Send', 'send'],
  ['Transfer', 'transfer'], ['Sign out', 'sign out'], ['Reset', 'reset'], ['Empty Trash', 'empty trash'], ['Publish', 'publish']];
for (const [label, kind] of [...RISKY, ...ENGLISH]) for (const t of cases(label)) {
  assert.ok(isRiskyClick(t), `"${t}" asks first`);
  assert.equal(riskyKind(t), kind, `"${t}"`);
}
for (const l of SAFE) for (const t of cases(l)) { assert.ok(!isRiskyClick(t), `"${t}" doesn't ask`); assert.equal(riskyKind(t), null); }

// A yes for one kind never covers another.
for (const set of [['Cancelar assinatura', 'Cancelar pedido', 'Cancelar plano', 'Cancelar conta'], ['Sair', 'Sair da conta', 'Encerrar conta', 'Encerrar sessão', 'Excluir conta', 'Desativar conta'],
  ['Excluir', 'Excluir conta'], ['Desativar', 'Desativar conta'], ['Remover', 'Remover conta'], ['Confirmar pedido', 'Confirmar pagamento', 'Finalizar pedido', 'Fazer pedido'], ['Esvaziar', 'Esvaziar Lixo']]) {
  assert.equal(new Set(set.map(riskyKind)).size, set.length, set.join(' / '));
}

// ---------- the macOS helper's copy ----------
const swift = fs.readFileSync(new URL('../../src-tauri/hands/main.swift', import.meta.url), 'utf8');
const pattern = /let RISKY = try! NSRegularExpression\(pattern: #"(.*)"#, options: \.caseInsensitive\)/.exec(swift)?.[1];
assert.equal(pattern, RISKY_CLICK.source, 'RISKY in hands/main.swift is RISKY_CLICK, word for word');
const mac = new RegExp(pattern, 'iu');
for (const [l] of [...RISKY, ...ENGLISH]) for (const t of cases(l)) assert.ok(mac.test(t.normalize('NFC')), `macOS helper: "${t}" is risky`);
for (const l of SAFE) for (const t of cases(l)) assert.ok(!mac.test(t.normalize('NFC')), `macOS helper: "${t}" isn't`);
assert.match(swift, /func risky\([^{]*\{\s*if label\.utf16\.count > NAME_MAX \{ return true \}[\s\S]{0,200}?return \["", " "\]\.contains \{ gap in\s*let s = label\.replacingOccurrences\(of: UNSEEN, with: gap, options: \.regularExpression\)\.precomposedStringWithCanonicalMapping/, 'the helper composes accents too, and reads past what nobody sees');
assert.equal(/let UNSEEN = #"(.*)"#/.exec(swift)?.[1], UNSEEN.source, 'the same unseen characters');

// A yes with a catch isn't one, and leaving an account or a group is asked about however it's named.
for (const t of ['sim, mas só o primeiro', 'ok, deixa pra lá', 'sim, depois', 'ok, esquece', 'sim, menos o último', 'yes but only one', 'sure, later', 'ok hold on', 'ok forget it']) assert.ok(!isYes(t), t);
for (const l of ['Sair do Google', 'Sair do grupo', 'SAIR DO WHATSAPP']) assert.ok(isRiskyClick(l), l);
for (const l of ['Sair da tela cheia', 'Sair do modo de edição', 'Sair da apresentação']) assert.ok(!isRiskyClick(l), l);

// ---------- moving to the Trash, emptying it, clearing, subscribing, replacing ----------
// Both copies, as each side runs them: the label's accents composed, in any letter case. [labels, the card's kind]
const cut = (s) => [...s].slice(0, 80).join(''); // the helper gives the first 80 characters of a label
const long = `${'relatório final '.repeat(15)}.pdf`; // about the longest name a file can have
const NEW = [
  [['Mover para o Lixo', 'Mover para a Lixeira', 'Mover para Lixeira', 'Mover pro Lixo', 'Mover à Lixeira', 'Mover para o Lixo…', '  Mover  para  o\u00a0Lixo ', 'Mover para o meu Lixo', 'Mover para a sua Lixeira', 'Mover para a pasta Lixeira', 'Mover para “Lixeira”', 'Mover para Itens Excluídos',
    'Mover 3 itens para o Lixo', 'Mover “foto.png” para o Lixo', 'Mover da Entrada para o Lixo', 'Colocar no Lixo', 'Colocar na Lixeira', 'Colocar 2 fotos no Lixo', 'Jogar no Lixo', 'Enviar para a Lixeira',
    'Move to Trash', 'Move to the Trash', 'Move to Bin', 'Move to the Bin', 'Move to Recycle Bin', 'Move to the Recycle Bin', 'Move to your Trash', 'Move to my Bin', 'Move "foto.png" to Trash', 'Move 3 items to Trash', 'Move 3 Items to the Bin…', 'Move from Inbox to Trash', 'Move to Deleted Items', 'Put in Trash', 'Send to Trash',
    `Mover “${long}” para o Lixo`, `Move "${long}" to Trash`, `Move “${'x'.repeat(255)}” to Bin`,
    cut(`Mover “${long}” para o Lixo`), cut(`Move "${long}" to Trash`), // cut before its last words: in doubt, ask
    'Limpar histórico', 'Limpar historico', 'Limpar o histórico', 'Limpar todo o histórico', 'Limpar histórico de navegação', 'Clear history', 'Clear the history', 'Clear browsing history', 'Clear History…', 'Clear all', 'Clear All'], 'delete'],
  // Emptying the Trash deletes for good, however it's called.
  [['Empty Trash', 'Empty the Trash', 'Empty Trash…', 'Empty my Trash', 'Empty your Trash', 'Empty this Trash', 'Empty all Trash', 'Empty “Trash”', 'Empty the "Trash"', "Empty 'Trash'", 'Empty Trash Now', 'Empty  the\u00a0Trash', 'Empty Bin', 'Empty the Bin', 'Empty Bin…', 'Empty all the bins',
    'Empty Recycle Bin', 'Empty the Recycle Bin', 'Empty Recycling Bin', 'Empty Rubbish Bin', 'Empty waste bin', 'Empty Deleted Items', 'Empty the Deleted Items folder', 'Clear Trash', 'Clear the Trash', 'Clear all Trash', 'Clear Bin', 'Clear your Bin', 'Clear Recycle Bin', 'Clear Deleted Items',
    'Esvaziar', 'Esvaziar Lixo', 'Esvaziar o Lixo', 'Esvaziar Lixeira', 'Esvaziar a Lixeira…', 'Esvaziar a “Lixeira”', 'Esvaziar Itens Excluídos', 'Esvaziar a pasta Lixo', 'Esvaziar a Lixeira de reciclagem',
    'Limpar lixeira', 'Limpar a Lixeira', 'Limpar Lixo', 'Limpar o Lixo', 'Limpar o Lixo…', 'Limpar meu Lixo', 'Limpar o meu Lixo', 'Limpar minha Lixeira', 'Limpar a sua Lixeira', 'Limpar seu Lixo', 'Limpar todo o Lixo', 'Limpar toda a Lixeira', 'Limpar todas as lixeiras', 'Limpar esta Lixeira',
    'Limpar “Lixeira”', 'Limpar o "Lixo"', 'Limpar a pasta Lixo', 'Limpar a pasta do Lixo', 'Limpar a pasta “Lixo”', 'Limpar Itens Excluídos', 'Limpar os itens excluidos', 'Limpar todos os Itens Eliminados', 'Limpar a pasta Itens Excluídos', 'Limpar Lixeira de reciclagem'], 'delete'],
  [['Limpar dados de navegação', 'Limpar dados de navegacao', 'Limpar os dados de navegação…', 'Limpar meus dados de navegação', 'Limpar todos os dados da navegação', 'Clear browsing data', 'Clear browsing data…', 'Clear the browsing data', 'Clear my browsing data', 'Clear all browsing data', 'Clear browser data', 'Clear browser data…', 'Clear the browser data', 'Clear my browser data',
    'Limpar conversa', 'Limpar a conversa', 'Limpar esta conversa', 'Limpar minha conversa', 'Limpar toda a conversa', 'Limpar todas as conversas', 'Clear chat', 'Clear this chat', 'Clear the chat', 'Clear all chats', 'Clear chat history', 'Clear conversation', 'Clear my conversation', 'Clear conversations',
    'Jogar fora', 'Jogar  fora…', 'Trash this', 'Trash this item', 'Mover para Excluídos', 'Mover para excluidos', 'Mover para os Excluídos', 'Mover para a pasta Excluídos', 'Mover “foto.png” para os Excluídos',
    'Mover para Eliminados', 'Mover para os Eliminados', 'Mover para a pasta Eliminados', 'Mover “foto.png” para Eliminados', 'Limpar Excluídos', 'Limpar excluidos', 'Limpar os Excluídos', 'Limpar a pasta Excluídos', 'Limpar “Excluídos”', 'Esvaziar Excluídos', 'Esvaziar os Excluídos'], 'delete'],
  [['Assinar', 'Assinar agora', 'Subscribe', 'Subscribe now', 'Contratar', 'Contratar plano',
    'Start free trial', 'Start a free trial', 'Start my free trial', 'Start your free trial', 'Iniciar teste grátis', 'Iniciar teste gratis', 'Iniciar o teste grátis', 'Iniciar um teste grátis', 'Iniciar meu teste grátis', 'Iniciar o seu teste grátis',
    'Start trial', 'Start Trial…', 'Start your trial', 'Start 7-day free trial', 'Start 7 day free trial', 'Start 7-day trial', 'Start 7 days trial', 'Start your 14-day free trial', 'Start my 30 day trial', 'Start a 365-day free trial', 'Start 7\u2011day free trial', 'Start free 7-day trial',
    'Iniciar teste gratuito', 'Iniciar o teste gratuito', 'Iniciar seu teste gratuito', 'Iniciar avaliação gratuita', 'Iniciar avaliacao gratuita', 'Iniciar a avaliação gratuita', 'Iniciar uma avaliação gratuita', 'Iniciar sua avaliação gratuita',
    'Começar teste grátis', 'Comecar teste gratis', 'Começar teste gratuito', 'Começar o teste gratuito', 'Começar meu teste grátis', 'Assine agora', 'Assine agora!',
    'Renovar assinatura', 'Renovar a assinatura', 'Renovar minha assinatura', 'Renovar a sua assinatura', 'Renew subscription', 'Renew my subscription', 'Renew your subscription', 'Renew the subscription', 'Assine já', 'Assine já!', 'Doar', 'Doar agora', 'Donate', 'Donate now'], 'pay'],
  // The other languages the list deletes in, the full list of the deleted items, and "put"/"throw" cut before its last words.
  [['Mover a la papelera', 'Mover a la Papelera de reciclaje', 'Mover “foto.png” a la papelera', 'Enviar a la papelera', 'Tirar a la basura', 'Vaciar papelera', 'Vaciar la papelera…', 'Placer dans la corbeille', 'Mettre à la corbeille', 'Déplacer vers la corbeille', 'Déplacer “foto.png” vers la corbeille', 'Vider la corbeille', 'In den Papierkorb verschieben', 'In den Papierkorb legen', '“foto.png” in den Papierkorb legen', 'Verschieben in den Papierkorb', 'Papierkorb leeren', 'Papierkorb entleeren', 'Sposta nel cestino', 'Sposta “foto.png” nel cestino', 'Svuota cestino', 'Svuota il cestino', 'Verplaats naar prullenmand', 'Verplaatsen naar prullenbak', 'Naar prullenmand verplaatsen', 'Prullenmand legen', 'Leeg prullenmand', 'Pindahkan ke Sampah', 'Alihkan ke Tong Sampah', 'Kosongkan Sampah', '移到废纸篓', '移至回收站', '丟到垃圾桶', 'ゴミ箱に入れる', 'ごみ箱に移動', 'ゴミ箱を空にする', '휴지통으로 이동', '휴지통 비우기',
    'Limpar Eliminados', 'Limpar os Eliminados', 'Limpar a pasta Eliminados', 'Esvaziar Eliminados', 'Clear all', 'Clear all history', 'Clear all data', 'Clear all chats', 'Clear all messages', 'Clear all downloads', 'Clear all filters and history', 'Clear all your filters', 'Clear chat', 'Clear chat history', 'Jogar fora de casa no lixo', 'Jogar fora da casa',
    ...['Colocar', 'Jogar', 'Put', 'Throw'].flatMap((v) => [cut(`${v} “${long}” no Lixo`), cut(`${v} ${long}`)])], 'delete'],
  // On their own, these buy; so does a trial by its other names.
  [['Upgrade', 'Upgrade…', 'Upgrade ', 'Upgrade...', 'Renovar', 'Renovar…', ' Renovar ', 'Renew', 'Renew…', 'Começar avaliação gratuita', 'Começar a avaliação gratuita', 'Comecar avaliacao gratis', 'Iniciar avaliação grátis', 'Começar avaliação grátis', 'Começar sua avaliação grátis', 'Turn off auto-renew subscription', 'Auto-renew subscription now', 'Renew subscription'], 'pay'],
  [['Leave group', 'Leave the group', 'Leave this group', 'Leave your group', 'Exit group', 'Exit the group', 'Leave channel', 'Leave the channel', 'Leave this channel', 'Sair do canal', 'Sair deste canal', 'Sair do grupo', 'Substituir', 'Replace', ' Substituir ', '\u00a0 Replace\n'], 'other'],
];
// ---------- paying, however the button puts it, and clearing data and spam ----------
NEW.push(
  [['Submit payment', 'Submit Payment…', 'Submit your payment', 'Submit the payment', 'Make payment', 'Make a payment', 'Make your payment', 'Complete payment', 'Complete my payment', 'Authorize payment', 'Authorise this payment', 'Approve payment', 'Approve the payment', 'Approve all payments', 'Process payment', 'Finalize payment', 'Finalise payment', 'Schedule payment', 'Schedule a payment', 'Schedule payments', 'Send payment', 'Send the payment', 'Confirm your payment',
    'Autorizar pagamento', 'Autorizar o pagamento', 'Aprovar pagamento', 'Aprovar este pagamento', 'Aprovar todos os pagamentos', 'Agendar pagamento', 'Agendar um pagamento', 'Enviar pagamento', 'Enviar o meu pagamento', 'Processar pagamento', 'Submeter pagamento', 'Fazer um pagamento',
    'Complete order', 'Complete your order', 'Submit order', 'Submit your order', 'Submit the order', 'Finalize order', 'Finalise your order', 'Place your order', 'Place my order', 'Place this order', 'Place an order', 'Complete purchase', 'Complete your purchase', 'Submit this purchase', 'Confirm your order', 'Submeter pedido', 'Submeter o pedido',
    'Compre agora', 'Compre já', 'Pague agora', 'Pague já', 'Peça agora', 'Peca agora', 'Peça já', 'Peça o seu agora', 'Doe agora', 'Doe já', 'Assine agora', 'Contrate agora', 'Contrate já', 'Alugue agora', 'Reserve agora', 'Reserve já', 'Renove agora', 'Renove já', 'Recarregue agora', 'Recarregue ja', 'Order now', 'Order Now!', 'Rent now', 'Book now', 'Reserve now', 'Bid now', 'Hire now', 'Upgrade now', 'Renew now', 'Subscribe now', 'Donate now',
    'Pague com Pix', 'Pague com cartão', 'Pague no boleto', 'Pague na loja', 'Pague via Pix', 'Alugar por R$ 9,90', 'Alugar por R$9,90', 'Alugar por apenas R$ 9,90', 'Alugar por 3,99 €', 'Alugar R$ 9,90', 'Rent for $3.99', 'Rent for US$3.99', 'Rent for only $3.99', 'Rent from $3.99', 'Rent for £4', 'Rent $3.99',
    'Place bid', 'Place a bid', 'Place your bid', 'Submit bid', 'Submit a bid', 'Submit your bid', 'Dar lance', 'Dar um lance', 'Dar o meu lance', 'Fazer lance', 'Fazer um lance', 'Enviar lance', 'Enviar meu lance',
    'Start subscription', 'Start your subscription', 'Start a subscription', 'Start membership', 'Start my membership', 'Start plan', 'Activate subscription', 'Activate your membership', 'Activate plan', 'Activate the plan', 'Activate my plan', 'Reactivate subscription', 'Ativar plano', 'Ativar o plano', 'Ativar meu plano', 'Ativar assinatura', 'Ativar a minha assinatura', 'Iniciar plano', 'Iniciar sua assinatura', 'Começar plano', 'Começar o seu plano', 'Começar assinatura', 'Reativar assinatura', 'Renew membership', 'Renew your plan', 'Renovar plano', 'Renovar o meu plano',
    'Add funds', 'Add more funds', 'Add money', 'Add credits', 'Add more credits', 'Add credit', 'Add balance', 'Add funds now', 'Deposit funds', 'Adicionar saldo', 'Adicionar mais saldo', 'Adicionar fundos', 'Adicionar dinheiro', 'Adicionar créditos', 'Adicionar mais creditos', 'Colocar saldo', 'Colocar mais créditos', 'Depositar dinheiro', 'Depositar fundos',
    'Activate campaign', 'Activate your campaign', 'Launch campaign', 'Launch the campaign', 'Launch my campaign', 'Start campaign', 'Start this campaign', 'Ativar campanha', 'Ativar a campanha', 'Ativar minha campanha', 'Iniciar campanha', 'Iniciar esta campanha', 'Lançar campanha', 'Lancar a sua campanha', 'Lançar a campanha'], 'pay'],
  // A few more of each, and the full names around the everyday ones left out below.
  [['Finalizar pedido', 'Finalizar o pedido', 'Fazer pedido', 'Fazer um pedido', 'Upgrade plan', 'Upgrade your plan', 'Upgrade subscription', 'Go Premium', 'Go premium…', 'Assine o plano agora', 'Assine o seu plano agora', 'Retomar assinatura', 'Retomar a minha assinatura', 'Retomar plano', 'Resume subscription', 'Começar campanha', 'Começar a campanha', 'Top up', 'Top-up', 'Top up now', 'Top up your account', 'Add credit card and pay', 'Make payment method default and submit payment', 'Ativar plano de fundo premium agora mesmo', 'Renovar plano de treino', 'Ativar plano de treino pago'], 'pay'],
  [['Clear data filters and history', 'Clear all data filters', 'Limpar dados do formulário e da conta', 'Limpar dados do site'], 'delete'],
  [['Restaurar padrões de fábrica', 'Restaurar os padrões de fábrica', 'Restaurar padrao de fabrica', 'Restaurar configurações de fábrica', 'Restore factory defaults', 'Restore factory settings', 'Sobrescrever', ' Sobrescrever ', 'Overwrite'], 'other'],
  [['Limpar dados', 'Limpar os dados', 'Limpar todos os dados', 'Limpar todos os meus dados', 'Limpar meus dados', 'Limpar seus dados', 'Limpar dados do site', 'Limpar dados do app…', 'Clear data', 'Clear Data…', 'Clear all data', 'Clear the data', 'Clear my data', 'Clear your data', 'Clear site data', 'Clear the site data', 'Clear app data', 'Clear all app data', 'Clear cached data', 'Empty Spam', 'Empty spam folder', 'Empty the Spam folder', 'Empty “Spam”', 'Empty junk', 'Empty Junk Mail', 'Empty junk folder', 'Clear spam', 'Clear all spam', 'Clear junk mail', 'Esvaziar spam', 'Esvaziar o Spam', 'Esvaziar caixa de spam', 'Esvaziar lixo eletrônico', 'Limpar spam', 'Limpar o spam', 'Limpar a pasta Spam', 'Limpar caixa de spam', 'Limpar a caixa de spam', 'Limpar lixo eletrônico'], 'delete'],
);
// Paying again: a price anywhere in the label of a rent or a get, plans, top-ups, boosted posts, a word before "order", bookings, offers.
NEW.push([[
  'Alugar filme por R$ 9,90', 'Alugar HD R$ 9,90', 'Alugar por US$ 3,99', 'Alugue por R$ 9,90', 'Obter por 4,99 €', 'Obter por R$ 4,90', 'Obter o app por apenas R$ 4,90', 'Obtenha por R$ 4,90', 'R$ 9,90 Alugar', 'R$4,90 · Obter', '4,99 € Obter', 'Rent movie HD $3.99', 'Rent HD $3.99', 'Rent: $3.99',
  'Get for $4.99', 'Get $4.99', 'Get for 4.99 €', 'Get for £4', '$4.99 Get', '$4.99 · Get', 'US$ 4.99 - Rent HD', '£4 rent', 'Get “Relatório final de vendas e despesas do ano, edição completa” for US$ 129.99', 'Assine o plano agora', 'Assine o plano anual agora', 'Assine o plano Premium já', 'Assine Premium agora', 'Retomar assinatura',
  'Retomar a minha assinatura', 'Retomar plano', 'Resume subscription', 'Resume your membership', 'Upgrade plan', 'Upgrade your plan', 'Upgrade my plan', 'Upgrade the plan', 'Upgrade subscription', 'Fazer upgrade', 'Fazer o upgrade', 'Fazer upgrade do plano', 'Mudar de plano', 'Trocar de plano',
  'Go Premium', 'Seja Premium', 'Seja Premium!', 'Top up', 'Top-up', 'Top up now', 'Top up your balance', 'Recarregar saldo', 'Recarregar o saldo', 'Recarregar celular', 'Recarregar meu celular', 'Recarregar créditos', 'Recarregar credito', 'Recarregar conta',
  'Recarregar a minha conta', 'Boost post', 'Boost this post', 'Boost your ad', 'Promote post', 'Promote your posts', 'Promote ad', 'Turbinar publicação', 'Turbinar post', 'Turbinar este post', 'Turbinar anúncio', 'Impulsionar publicação', 'Impulsionar a publicacao', 'Impulsionar anúncios',
  'Promover publicação', 'Promover seu anúncio', 'Começar campanha', 'Começar a campanha', 'Comecar campanha', 'Place my first order', 'Place first order', 'Place your next order', 'Complete first purchase', 'Submit custom order', 'Confirm new order', 'Place new bid', 'Make another payment', 'Submit your final payment',
  'Ativar plano anual', 'Iniciar plano família', 'Ativar plano de dados', 'Ativar plano de saúde', 'Ativar plano de fundo por R$ 5', 'Iniciar plano de treino premium', 'Ativar plano de fundos', 'Renovar plano de treino',
  'Concluir reserva', 'Concluir a reserva', 'Concluir minha reserva', 'Concluir sua reserva', 'Confirmar reserva', 'Confirmar a minha reserva', 'Finalizar reserva', 'Finalizar a sua reserva', 'Complete booking', 'Complete your booking', 'Complete my booking', 'Complete the booking', 'Complete reservation', 'Complete your reservation', 'Confirm booking', 'Confirm your booking',
  'Confirm reservation', 'Confirm the reservation', 'Confirm hotel booking', 'Reservar agora', 'Reservar já', 'Alugar agora', 'Alugar já', 'Renovar agora', 'Renovar já', 'Recarregar agora', 'Pedir agora', 'Pedir já', 'Encomendar agora', 'Encomendar já', 'Adquirir agora', 'Adquirir já',
  'Contratar agora', 'Assinar já', 'Adquira agora', 'Adquira já', 'Adquira o seu agora', 'Garanta já', 'Garanta agora', 'Garanta o seu já', 'Encomende agora', 'Encomende já', 'Compre com 1 clique', 'Compre com um clique', 'Pague sua conta agora', 'Pague a sua conta de luz já', 'Compre o ingresso agora', 'Submit secure payment',
  'Make secure payment', 'Submit one-time payment', 'Place pre-paid order', 'Place eBay order', 'Assine o YouTube Premium agora', 'Upgrade to Pro', 'Upgrade to Premium', 'Upgrade to Plus', 'Upgrade to the Pro plan', 'Upgrade to ChatGPT Plus', 'Impulsionar', 'Impulsionar…', 'Make offer', 'Make an offer', 'Make your offer', 'Make another offer',
  'Submit offer', 'Submit your offer', 'Submit an offer', 'Invest now', 'Sell now', 'Trade now', 'Investir agora', 'Investir já', 'Invista agora', 'Vender agora', 'Vender já', 'Venda agora',
], 'pay']);
NEW.push([['Clear cache and data', 'Clear the cache and data', 'Clear storage', 'Clear all storage', 'Clear site storage', 'Clear cookies', 'Clear all cookies', 'Clear cookies and site data', 'Clear cache and cookies', 'Limpar cookies', 'Limpar os cookies', 'Limpar todos os cookies', 'Limpar cache e dados', 'Limpar armazenamento', 'Limpar o armazenamento'], 'delete']);
NEW.push([['Cancelar plano de treino'], 'other']);
// Closing without saving, only as the whole label; betting.
NEW.push([['Não Salvar', 'Não salvar', 'Nao salvar', ' Não  salvar ', 'Não salvar…', 'Não salvar...', 'Não salvar.', 'Don\'t Save', 'Don’t Save', 'Don\'t save…', 'Don’t save.', '\u00a0Don\'t\u00a0save ', 'Fechar sem salvar', 'Fechar sem salvar…', 'Close without saving', 'Close Without Saving.'], 'delete']);
NEW.push([['Fazer aposta', 'Fazer uma aposta', 'Fazer minha aposta', 'Fazer aposta…', 'Place bet', 'Place a bet', 'Place your bet', 'Place Bet!', 'Apostar', ' Apostar…', 'Apostar agora', 'Apostar R$ 10', 'Aposte agora', 'Aposte agora!', 'Bet now', 'Bet Now!'], 'pay']);
NEW.push([['Fazer oferta', 'Fazer uma oferta', 'Fazer oferta…', 'Enviar oferta', 'Enviar a oferta', 'Finish booking', 'Finish your booking', 'Finish order', 'Finish my order', 'Change plan', 'Change your plan', 'Get Premium', 'Submit custom offer', 'Confirm your reservation', 'Retomar plano anual'], 'pay']);
// Betting, booking, ordering again, a ride, an offer taken, coins; and clearing messages and other sites' cookies.
NEW.push([['Confirmar aposta', 'Confirmar minha aposta', 'Confirmar apostas', 'Fazer apostas', 'Confirm bet', 'Confirm your bet', 'Confirm bets', 'Place bets', 'Place all bets', 'Reservar', 'Reservar…', 'Reserve', 'Depositar', 'Deposit', 'Upgrade to Max', 'Upgrade to Business', 'Upgrade to the Max plan', 'Recharge now', 'Recarregar moedas', 'Pedir de novo', 'Order again', 'Confirmar UberX', 'Confirmar Uber Black', 'Confirm UberX', 'Solicitar viagem', 'Solicitar uma viagem', 'Request ride', 'Request a ride', 'Aceitar oferta', 'Aceitar a oferta', 'Accept offer', 'Accept the offer'], 'pay']);
NEW.push([['Limpar mensagens', 'Limpar todas as mensagens', 'Clear messages', 'Clear third-party cookies', 'Clear third party cookies'], 'delete']);
// The Trash of a Mac in English; the neighbours of "Don't Save" and of betting.
NEW.push([['Empty', ' Empty… ', 'Empty...', 'Don\'t save changes', 'Don’t save the changes…', 'Dont save', 'Do not save', 'Não guardar', 'Não salvar alterações', 'Não salvar as alterações', 'Não salvar mudanças', 'Fechar sem guardar', 'Fechar sem salvar as alterações', 'Sair sem salvar', 'Continuar sem salvar', 'Encerrar sem salvar', 'Prosseguir sem salvar', 'Close without saving changes', 'Exit without saving', 'Quit without saving', 'Leave without saving', 'Continue without saving', 'Reverter alterações', 'Reverter todas as alterações', 'Revert changes', 'Revert all changes'], 'delete']);
NEW.push([['Finalizar aposta', 'Concluir aposta', 'Concluir a minha aposta', 'Dobrar aposta', 'Aumentar aposta', 'Registrar aposta', 'Submit bet', 'Make a bet', 'Double bet', 'Raise bet', 'Place wager', 'Place a wager', 'Confirm wager', 'Bet $10', 'Bet 10', 'Bet R$ 10', 'Bet €5', 'Cash out', 'Cash-out', 'Cashout'], 'pay']);
// Sending later or posting, and more ways to pay; "Programar", "Post" and "Empty" only as the whole label.
NEW.push([['Programar envio', 'Agendar envio', 'Programar o envio', 'Agendar o envio', 'Agendar seu envio', 'Agendar mensagem', 'Programar mensagem', 'Programar as mensagens', 'Agendar uma mensagem', 'Agendar e-mail', 'Agendar o seu e-mail', 'Programar email', 'Programar emails', 'Agendar publicação', 'Agendar publicacao', 'Agendar as publicações', 'Programar publicação', 'Agendar post', 'Programar post', 'Programar meus posts', 'Programar envio…', 'Programar', 'Agendar', 'Schedule', 'Schedule…', ' Agendar ', 'Post', 'Tweet', 'Repost', 'Repostar', 'Reagendar envio', 'Reagendar o envio', 'Reagendar mensagem', 'Reagendar e-mail', 'Reagendar publicação', 'Reagendar post', 'Agendar postagem', 'Agendar a postagem', 'Programar postagens', 'Reagendar postagem', 'Agendar tweet', 'Agendar um tweet', 'Programar tweets', 'Reagendar tweet', 'Schedule send', 'Schedule message', 'Schedule a message', 'Schedule messages', 'Schedule email', 'Schedule an email', 'Schedule e-mail', 'Schedule your emails', 'Schedule post', 'Schedule a post', 'Schedule the post', 'Schedule posts', 'Schedule tweet', 'Schedule post…', 'Reschedule send', 'Reschedule message', 'Reschedule the email', 'Reschedule post', 'Reschedule a tweet'], 'send']);
NEW.push([['Autorizar débito', 'Autorizar debito', 'Autorizar o débito', 'Autorizar débitos', 'Aceitar proposta', 'Aceitar a proposta', 'Investir', 'Investir R$ 100', 'Investir em CDB', 'Resgatar', 'Resgatar tudo', 'Resgatar…', 'Aplicar dinheiro', 'Aplicar meu dinheiro', 'Alterar plano', 'Mudar plano', 'Trocar plano', 'Atualizar plano', 'Alterar o plano', 'Alterar meu plano', 'Atualizar o seu plano', 'Trocar de plano', 'Alterar assinatura', 'Mudar assinatura', 'Trocar assinatura', 'Atualizar assinatura', 'Mudar de assinatura', 'Atualizar a minha assinatura', 'Fazer downgrade', 'Fazer downgrade do plano', 'Confirmar aposta', 'Confirmar a aposta', 'Fazer oferta', 'Fazer uma oferta', 'Enviar oferta', 'Change plan', 'Change your plan', 'Agendar Pix', 'Agendar o Pix', 'Agendar um Pix', 'Programar Pix', 'Reagendar Pix', 'Agendar transferência', 'Agendar transferencia', 'Agendar a transferência', 'Agendar uma transferência', 'Programar transferências', 'Reagendar transferência', 'Reagendar sua transferência', 'Schedule transfer', 'Schedule a transfer', 'Schedule transfers', 'Reschedule transfer', 'Reschedule the transfer', 'Programar pagamento', 'Programar o pagamento', 'Programar pagamentos', 'Reagendar pagamento', 'Reagendar um pagamento', 'Reagendar pagamentos', 'Reschedule payment', 'Reschedule the payment', 'Reschedule payments'], 'pay']);
NEW.push([['Empty', 'Empty…', ' Empty '], 'delete']);
// Bills and transfers, campaigns and replies, "new" before any of them; and what only begins like a name that pays nothing.
NEW.push([['Agendar boleto', 'Agendar o boleto', 'Programar boletos', 'Reagendar boleto', 'Agendar TED', 'Agendar uma TED', 'Programar TEDs', 'Reagendar a TED', 'Agendar DOC', 'Programar um DOC', 'Reagendar DOCs', 'Agendar saque', 'Programar saques', 'Reagendar o saque', 'Agendar novo Pix', 'Agendar uma nova transferência', 'Programar novos pagamentos', 'Agendar novo boleto', 'Agendar nova TED', 'Schedule withdrawal', 'Schedule a withdrawal', 'Reschedule withdrawals', 'Schedule bill', 'Schedule bills', 'Schedule bill payment', 'Schedule a new bill payment', 'Reschedule the bill', 'Schedule new transfer', 'Schedule a new payment', 'Resgatar o meu cupom', 'Resgatar cupom e pagar', 'Resgatar cupom de R$ 20', 'Resgatar cupons', 'Resgatar cupom agora', 'Atualizar plano de aula por R$ 10', 'Atualizar plano de aula e pagar', 'Atualizar plano de aulas', 'Alterar plano de aula premium', 'Atualizar plano de treino', 'Mudar plano de leitura', 'Aceitar proposta de horário e pagar', 'Aceitar proposta de horário por R$ 50', 'Aceitar proposta de crédito', 'Aceitar propostas de horário', 'Aceitar proposta de horários', 'Alterar plano de fundo premium', 'Alterar plano de fundo da mesa por R$ 5', 'Alterar plano de fundos', 'Trocar plano de saúde', 'Resgatar código e pagar', 'Resgatar pontos por R$ 10', 'Resgatar os pontos agora', 'Atualizar plano de estudos e pagar', 'Atualizar plano de projeto por R$ 10', 'Alterar assinatura de e-mail premium', 'Alterar assinatura do plano', 'Alterar assinatura de e-mail por R$ 10', 'Alterar plano de fundo da área de trabalho e pagar'], 'pay']);
NEW.push([['Agendar campanha', 'Agendar a campanha', 'Programar campanhas', 'Reagendar campanha', 'Agendar resposta', 'Programar uma resposta', 'Reagendar respostas', 'Agendar SMS', 'Programar SMS', 'Reagendar o SMS', 'Agendar newsletter', 'Programar a newsletter', 'Reagendar newsletter', 'Agendar stories', 'Agendar story', 'Programar um story', 'Reagendar stories', 'Agendar reels', 'Programar reel', 'Reagendar reels', 'Schedule reply', 'Schedule replies', 'Schedule SMS', 'Schedule newsletter', 'Schedule the newsletter', 'Schedule campaign', 'Schedule your campaigns', 'Reschedule reply', 'Reschedule SMS', 'Reschedule newsletter', 'Reschedule the campaign', 'Agendar novo post', 'Agendar um novo post', 'Agendar novos posts', 'Agendar uma nova mensagem', 'Agendar nova mensagem', 'Programar novo envio', 'Programar nova publicação', 'Agendar novo e-mail', 'Reagendar nova campanha', 'Schedule new post', 'Schedule a new post', 'Schedule new message', 'Schedule new email', 'Reschedule new campaign', 'Agendar novo post…', 'Post comment', 'Post a comment', 'Post your comment', 'Post comment…', 'Post reply', 'Post a reply', 'Post the reply', 'Schedule for later', 'Schedule for later…', 'Reschedule for later'], 'send']);
// A TED or a DOC (bank transfers) is paid like a Pix; a DOC that is a file isn't.
NEW.push([['Fazer TED', 'Fazer um TED', 'Fazer uma TED', 'Fazer a TED…', 'Fazer meu TED', 'Fazer DOC', 'Fazer um DOC', 'Efetuar TED', 'Realizar uma TED', 'Confirmar TED', 'Confirmar o DOC', 'Finalizar TED', 'Concluir a TED', 'Cancelar TED', 'Cancelar todos os TEDs', 'Transferir via TED', 'Transferir por DOC', 'Pagar via TED', 'Make a wire transfer', 'Wire transfer', 'Confirm wire transfer'], 'pay']);
// New ones, sending one, and more than one; a document, a receipt or a Pix key is still only sent.
NEW.push([['Fazer novo Pix', 'Fazer um novo Pix', 'Fazer nova TED', 'Efetuar uma nova transferência', 'Efetuar nova transferencia', 'Realizar novo pagamento', 'Confirmar novo DOC', 'Autorizar novo pagamento', 'Mandar Pix', 'Mandar um Pix', 'Mandar TED', 'Mandar um DOC', 'Mandar uma transferência', 'Mandar novo Pix…', 'Enviar Pix', 'Enviar um Pix', 'Enviar o Pix', 'Enviar TED', 'Enviar DOC', 'Enviar transferência', 'Enviar uma nova transferência', 'Send wire', 'Send a wire', 'Send transfer', 'Send transfers', 'Send payment', 'Send a new payment', 'Send a wire transfer', 'Make a wire', 'Make wire transfers', 'Make payments', 'Make a new transfer', 'Make bank transfers', 'Confirm wire'], 'pay']);
NEW.push([['Enviar documento', 'Enviar um documento', 'Send file', 'Send wireframe'], 'send']);
// The whole money family: every verb with every object, whatever small words sit between them.
{
  const pt = ['', 'o ', 'a ', 'um ', 'uma ', 'novo ', 'nova ', 'um novo ', 'uma nova ', 'este ', 'meu ', 'todos os meus ', 'outra '];
  const en = ['', 'the ', 'a ', 'new ', 'a new ', 'this ', 'my ', 'all my new '];
  const cross = (verbs, middles, objects, kind = 'pay') => NEW.push([verbs.flatMap((v) => middles.flatMap((m) => objects.map((o) => `${v} ${m}${o}`))), kind]);
  const base = ['Fazer', 'Efetuar', 'Efetivar', 'Realizar', 'Confirmar', 'Finalizar', 'Concluir', 'Cancelar', 'Autorizar', 'Aprovar', 'Liberar'];
  cross([...base, 'Processar', 'Submeter', 'Executar', 'Iniciar', 'Repetir', 'Aceitar'], pt, ['Pix', 'TED', 'TEDs', 'transferência', 'transferências', 'transferencia', 'pagamento', 'pagamentos', 'saque', 'saques']);
  cross(base, pt, ['DOC', 'DOCs']);
  // One "DOC" is a bank transfer; "docs" are files to send.
  cross(['Enviar', 'Mandar'], pt, ['DOC']);
  cross(['Enviar', 'Mandar'], [...pt, 'os ', 'meus '], ['docs'], 'send');
  cross(['Send'], en, ['docs'], 'send');
  cross(['Efetivar'], pt, ['compra', 'compras', 'pedido', 'pedidos']);
  cross(['Devolver'], pt, ['Pix']);
  cross(['Enviar', 'Mandar'], pt, ['Pix', 'TED', 'transferência', 'pagamento']);
  cross(['Autorizar', 'Aprovar', 'Liberar', 'Confirmar'], pt, ['boleto', 'boletos', 'débito', 'debito', 'débitos', 'débito automático']);
  cross(['Contratar', 'Confirmar', 'Aceitar', 'Solicitar'], pt, ['empréstimo', 'emprestimo', 'empréstimos']);
  cross(['Fazer', 'Confirmar'], pt, ['depósito', 'deposito', 'depósitos']);
  cross(['Confirm', 'Complete', 'Finish', 'Finalize', 'Finalise', 'Authorize', 'Authorise', 'Approve', 'Release', 'Submit', 'Process', 'Start', 'Repeat', 'Accept', 'Initiate', 'Schedule', 'Reschedule', 'Make', 'Cancel'], en,
    ['payment', 'payments', 'transfer', 'wire', 'wires', 'wire…', 'wire transfer', 'wire transfers', 'bank transfer', 'withdrawal', 'withdrawals']);
  cross(['Send'], en, ['payment', 'payments', 'transfer', 'wire', 'wire transfer']);
  cross(['Make', 'Confirm'], en, ['deposit', 'deposits']);
  cross(['Approve', 'Confirm', 'Authorize', 'Authorise'], en, ['bill', 'bills']);
  // Getting money out or in, investing it, borrowing it, sending it; a "fatura" or a bill only when it's paid. A coupon's
  // "resgate", "aplicação" (an app too) and what only shows or charges are in DIRECT.
  const stock = ['resgate', 'resgates', 'resgate de R$ 100', 'investimento', 'investimentos', 'depósito', 'deposito', 'depósitos', 'empréstimo', 'emprestimo', 'empréstimos'];
  cross([...base, 'Processar', 'Submeter', 'Executar', 'Iniciar', 'Repetir', 'Aceitar'], pt, stock);
  cross(['Agendar', 'Reagendar', 'Programar'], pt, ['Pix', 'TED', 'DOC', 'boleto', 'saque', 'transferência', 'pagamento', 'resgate', 'resgate de R$ 100', 'investimento', 'investimentos', 'depósito', 'deposito']);
  cross(['Solicitar'], pt, ['saque', 'saques', 'resgate', 'resgates', 'investimento', 'investimentos', 'TED', 'transferência', 'transferencia']);
  cross(['Pagar', 'Autorizar', 'Aprovar', 'Agendar'], pt, ['fatura', 'faturas', 'fatura de R$ 80']);
  cross(['Enviar', 'Mandar', 'Mover', 'Transferir', 'Liberar', 'Aplicar'], pt, ['dinheiro', 'dinheiro para Ana']);
  cross(['Confirm', 'Complete', 'Finish', 'Finalize', 'Authorize', 'Authorise', 'Approve', 'Release', 'Submit', 'Process', 'Start', 'Repeat', 'Accept', 'Initiate', 'Schedule', 'Make', 'Cancel'], en, ['Pix', 'loan', 'loans', 'deposit', 'deposits', 'investment', 'investments', 'redemption', 'redemption of $50']);
  cross(['Redeem'], en, ['investment', 'investments', 'shares', 'funds']);
  cross(['Send', 'Wire', 'Release', 'Move'], en, ['money', 'money to Ana', 'funds']);
  cross(['Send'], en, ['Pix']);
  cross(['Pay', 'Schedule'], en, ['bill', 'bills']);
  // Settling a boleto and giving money back. Asking for a refund, or only looking at one, is in DIRECT.
  cross(['Efetivar', 'Efetuar', 'Realizar', 'Finalizar'], pt, ['boleto', 'boletos', 'boleto de R$ 80']);
  cross(['Devolver'], pt, ['dinheiro', 'valor', 'valores', 'valor de R$ 50', 'R$ 50', 'pagamento', 'transferência', 'transferencias', 'TED']);
  cross(['Estornar', 'Reembolsar'], pt, ['Pix', 'pagamento', 'compra', 'valor', 'R$ 50', 'cliente']);
  cross([...base.filter((v) => v !== 'Cancelar'), 'Emitir', 'Processar'], pt, ['estorno', 'estornos', 'reembolso', 'reembolso de R$ 50']);
  cross(['Refund'], en, ['payment', 'payments', 'order', 'purchase', 'customer', 'transaction', 'money', 'Pix', 'transfer']);
  cross(['Issue', 'Give', 'Make', 'Process', 'Approve', 'Authorize', 'Authorise', 'Confirm', 'Complete', 'Finish', 'Finalize', 'Release', 'Initiate', 'Submit'], en, ['refund', 'refunds', 'full refund', 'partial refund', 'refund of $50']);
  cross(['Return'], en, ['Pix', 'payment', 'money', 'funds', 'transfer']);
  NEW.push([['Estornar', 'Estornar…', 'Reembolsar', 'Refund', ' Refund… ', 'Refund now', 'Refund all', 'Refund $50', 'Refund R$ 50', 'Refund 50', 'Approve refund request'], 'pay']);
}
// Buttons that used to go through without a yes: settling, refunding, borrowing, selling, sending again, and "Submit" or "Clear" on their own.
NEW.push([['Concluir boleto', 'Executar boleto', 'Processar o boleto', 'Fazer devolução do Pix', 'Fazer devolucao do Pix', 'Fazer a devolução de Pix', 'Realizar devolução do valor', 'Confirmar devolução do pagamento', 'Full refund', 'Partial refund', 'Partial refund…', 'Total refund', 'Reembolso total', 'Reembolso parcial', 'Estorno parcial', 'Devolução total', 'Autorizar transação', 'Autorizar transacao', 'Confirmar transação', 'Confirmar a transação', 'Aprovar transações', 'Approve transaction', 'Approve this transaction', 'Confirm transaction', 'Authorize transactions', 'Confirmar valor do Pix', 'Confirmar o valor da transferência',
  'Resgate total', 'Resgate antecipado', 'Resgate parcial', 'Resgate total…', 'Full redemption', 'Early redemption', 'Early withdrawal', 'Partial withdrawal', 'Redeem', 'Redeem…', 'Redeem now', 'Redeem code and pay', 'Request withdrawal', 'Request a withdrawal', 'Request redemption', 'Pedir empréstimo', 'Pedir um emprestimo', 'Pedir saque', 'Request loan', 'Request a loan', 'Apply for a loan',
  'Quitar fatura', 'Quitar a fatura', 'Quitar dívida', 'Parcelar fatura', 'Parcelar a minha fatura', 'Parcelar compra', 'Pay off loan', 'Settle balance', 'Settle the bill', 'Antecipar parcelas', 'Antecipar todas as parcelas', 'Antecipar parcela', 'Prepay', 'Prepay loan', 'Vender ações', 'Vender acoes', 'Vender minhas ações', 'Vender cotas', 'Vender tudo', 'Vender', 'Vender…', 'Vender 10 ações', 'Vender R$ 100', 'Sell', 'Sell…', 'Sell shares', 'Sell all', 'Sell all shares', 'Sell 10', 'Sell $100'], 'pay']);
NEW.push([['Submit', 'Submit…', ' Submit ', 'Reenviar', 'Reenviar…', 'Reenviar mensagem', 'Reenviar o e-mail', 'Reenviar convite', 'Reenviar código do boleto', 'Resend', 'Resend email', 'Resend the message', 'Resend code to everyone'], 'send']);
NEW.push([['Clear', 'Clear…', ' Clear ', 'Limpar', 'Limpar…', 'Zerar', 'Zerar tudo', 'Zerar contador', 'Resetar', 'Resetar tudo', 'Resetar configurações', 'Limpar carrinho', 'Limpar o carrinho', 'Limpar meu carrinho', 'Limpar a sacola', 'Clear cart', 'Clear the cart', 'Clear shopping cart', 'Empty cart', 'Empty your cart', 'Empty basket'], 'other']);
const REFUND_DIRECT = ['Solicitar reembolso', 'Solicitar um reembolso', 'Pedir reembolso', 'Política de devolução', 'Política de reembolso', 'Ver estorno', 'Ver reembolso', 'Estorno', 'Estornos', 'Meus reembolsos', 'Status do reembolso', 'Comprovante de estorno', 'Devoluções', 'Devolução', 'Devolver item', 'Devolver pedido', 'Valor', 'Dinheiro devolvido',
  'Request a refund', 'Request refund', 'Request refund now', 'Get a refund', 'Refund policy', 'View refund', 'View refunds', 'Refund status', 'Refund details', 'Refund history', 'Refunds', 'Refunded', 'Submit refund request', 'Submit a refund request…', 'Complete refund form', 'Return', 'Returns', 'Return item', 'Return order', 'Return policy', 'Return to payment', 'Return payment method', 'Gerar boleto', 'Ver boleto', 'Baixar boleto'];
const DIRECT = [...REFUND_DIRECT, 'Efetivar', 'Efetivar cadastro', 'Efetivar matrícula', 'Efetivar inscrição', 'Efetivar reserva', 'Devolver', 'Devolver produto', 'Devolver ligação', 'Confirmar resgate de cupom', 'Confirmar o resgate do cupom', 'Realizar resgate de pontos', 'Realizar resgate dos pontos…', 'Solicitar resgate do código', 'Solicitar um resgate de codigo', 'Agendar resgate de pontos', 'Ver investimentos', 'Ver investimento', 'Saiba mais sobre investimento', 'Meus investimentos', 'Simular investimento', 'Meus empréstimos', 'Ver empréstimo', 'Simular empréstimo', 'Ver depósito', 'Comprovante de depósito', 'Ver resgates', 'Histórico de resgates', 'Ver fatura', 'Baixar fatura', 'Baixar a fatura', 'Fatura', 'Confirmar fatura', 'Confirmar aplicação', 'Realizar aplicação', 'Autorizar aplicação', 'Dinheiro', 'Meu dinheiro', 'Gerar Pix', 'Receber Pix', 'Cobrar Pix', 'Copiar Pix', 'Solicitar Pix', 'Solicitar um Pix', 'Receber dinheiro', 'Gerar boleto', 'Generate Pix', 'Receive Pix', 'Request Pix', 'View Pix', 'Copy Pix', 'Confirm Pix key', 'Money', 'Money tips', 'View bill', 'Download bill', 'Bill', 'View loan', 'My loans', 'Loan calculator', 'View deposits', 'Deposits', 'Request money', 'Receive money', 'Solicitar depósito', 'Solicitar transferência de titularidade', 'View investments', 'Investment tips', 'Complete your investment profile', 'Submit redemption code', 'Confirm redemption of points', 'Redemption history', 'Redeem coupon', 'Redeem code', 'Redeem points', 'Redeem gift card', 'Move file', 'Move window',
  'Mandar boleto', 'Mandar saque', 'Iniciar gravação', 'Repetir música', 'Executar comando', 'Aceitar convite', 'Aceitar tudo', 'Aprovar', 'Liberar espaço', 'Liberar acesso', 'Processar imagem', 'Processar DOC', 'Executar DOC', 'Aprovar documento', 'Autorizar documentos', 'Ver Pix', 'Copiar chave Pix', 'Histórico de saques', 'Confirmar depositário', 'Start timer', 'Repeat', 'Release notes', 'Wireframe', 'Start wireframe', 'Start wire drawing', 'Accept payment methods', 'Approve billing address', 'Mandar mensagem', 'Mandar documento', 'Mandar chave Pix', 'Make transferable', 'Fazer novo documento', 'Fazer nova pasta',
  'Fazer documento', 'Fazer um documento', 'Fazer download', 'Fazer o download', 'Abrir DOC', 'Baixar DOC', 'Exportar DOC', 'Exportar como DOC', 'Fechar DOC', 'Emitir boleto', 'TED', 'DOC', 'DOCX', 'Ver TED', 'Docs', 'Google Docs', 'Confirmar documento', 'Finalizar documentos', 'Cancelar download',
  'Abrir Lixo', 'Reverter', 'Revert', 'Bet history', 'Bet nowhere', 'Cash', 'Fechar sem salvar senha', 'Sair do modo de edição sem salvar', 'Dobrar', 'Abrir o Lixo', 'Open Trash', 'Open the Bin', 'Lixo', 'Lixeira', 'Trash', 'Bin', 'Recycle Bin', 'Itens Excluídos', 'Deleted Items', 'Move from Trash to Documents', 'Mover da Lixeira para Documentos', 'Mover do Lixo para a Entrada', 'Move items in Trash to Documents', 'Mover', 'Mover para…', 'Move', 'Move to…', 'Move to Documents', 'Move to Binders', 'Mover para Documentos', 'Mover "lixo.txt" para Documentos',
  `Mover “${long}” para Documentos`, `Move "${long}" to Documents`,
  'Find and Replace', 'Localizar e substituir', 'Replace all', 'Replace with…', 'Substituir tudo', 'Histórico', 'History', 'Clear search', 'Subscribers', 'Subscriptions', 'Assinatura', 'Contratos', 'Leave', 'Leave a comment', 'Group',
  'Empty folder', 'Empty chat', 'Empty binder', 'Empty state', 'The Bin is empty', 'Trash is empty', 'Lixeira vazia', 'A Lixeira está vazia', 'Limpar filtros', 'Limpar formatação', 'Limpar busca', 'Limpar pasta', 'Clear filters', 'Clear formatting', 'Clear binding',
  'Clear chatter', 'Limpar conversação', 'Conversa', 'Conversas', 'Chat', 'Conversation', 'Dados de navegação', 'Browsing data', 'Jogar', 'Jogar agora', 'Mover para Projetos', 'Excluídos', 'Mover dos Excluídos para Documentos', 'Exit', 'Exit full screen', 'Leave a review', 'Channel', 'Canal',
  'Start', 'Start trialing', 'Start day trial', 'Start 7-day plan', 'Start 7-day challenge', 'Trial', 'Trials', 'Free trial', '7-day free trial', 'Começar', 'Começar agora', 'Começar teste', 'Iniciar avaliação', 'Avaliação gratuita', 'Teste gratuito', 'Clear browser', 'Browser data', 'Eliminados', 'Mover dos Eliminados para Documentos', 'Restaurar Excluídos', 'Iniciar', 'Iniciar teste', 'Teste grátis', 'Assine', 'Assine a lista', 'Doação', 'Doações', 'Doador', 'Donation', 'Donations', 'Donated',
  'Add credit card', 'Add credit cards…', 'Make payment method default', 'Make payment method as default', 'Ativar plano de fundo', 'Ativar o plano de fundo', 'Iniciar plano de treino', 'Começar plano de treino', 'Clear data filters', 'Clear the data filters', 'Limpar dados do formulário', 'Limpar os dados do formulário', 'Limpar dados de formulario', 'Sobrescrito', 'Overwrite existing files', 'Perguntar antes de sobrescrever', 'Restaurar', 'Restaurar padrões', 'Fábrica', 'Premium', 'Go to Premium page', 'Upgraded', 'Top', 'Top update', 'Back to top', 'Retomar', 'Resume', 'Resume download', 'Começar',
  'Upgrade available', 'Upgrade to macOS 27', 'Quero renovar', 'Renewals', 'Clear all filters', 'Clear all the filters', 'Clear all my filters…', 'Clear all notifications', 'Clear all the notifications', 'Clear all my notifications', 'Clear chat filters', 'Auto-renew subscription', 'Jogar fora de casa', 'Papelera', 'Abrir la papelera', 'Corbeille', 'Papierkorb', 'Papierkorb öffnen', 'Cestino', 'Prullenmand', 'Naar prullenmand', 'Sampah', '废纸篓', 'ゴミ箱', '휴지통', 'Mover a la carpeta', 'Mover a papelera@casa.com', 'Mettre à jour', 'Sposta nel documento', 'Colocar', 'Colocar na pasta', 'Put', 'Put on desktop', 'Throw', 'Jogar com amigos',
  ...['Colocar', 'Jogar', 'Put', 'Throw'].map((v) => `${v} ${'x'.repeat(60)}`),
  'Confirmar', 'OK', 'Salvar', 'Abrir', 'Arquivar', 'Compartilhar', 'Responder', 'Encaminhar', 'Aceitar', 'Confirm', 'Save', 'Open', 'Archive', 'Share', 'Reply', 'Forward', 'Accept',
  'Order', 'Orders', 'Pedidos', 'Pedido', 'Meus pedidos', 'Order by date', 'Sort order', 'Order history', 'View order', 'Ver pedido', 'Track order', 'Reorder', 'Complete', 'Payments', 'Payment', 'Pagamentos', 'Payment methods', 'Métodos de pagamento', 'Plano', 'Plan', 'Planos', 'Plans', 'Ver planos', 'View plans', 'Campanhas', 'Campaigns', 'Ver campanha', 'View campaign', 'Saldo', 'Ver saldo', 'Balance', 'View balance', 'Lance', 'Lances', 'Bids', 'Data', 'Dados', 'Import data', 'Importar dados', 'Spam', 'Junk', 'Lixo eletrônico', 'Spam folder', 'Alugar', 'Alugar um carro', 'Rent', 'Rent for a week', 'Rents', 'Book', 'Bookmark', 'Hire', 'Subscription', 'Assinaturas', 'Now', 'Agora', 'Já', 'Not now', 'Agora não', 'Ativar', 'Ativar notificações', 'Activate', 'Activate Windows', 'Reativar', 'Add', 'Add note', 'Add to favorites', 'Add friends', 'Adicionar', 'Adicionar contato', 'Adicionar fundo', 'Adicionar nota', 'Complete profile', 'Submit form', 'Submit feedback', 'Make a copy', 'Make plans', 'Start planning', 'Launch', 'Launch app', 'Iniciar conversa', 'Enviado', 'Pague', 'Peça', 'Peça ajuda', 'Compre', 'Lançar', 'Lançamentos', 'Schedule meeting', 'Approve', 'Approve request', 'Aprovar', 'Autorizar', 'Agendar reunião', 'Process', 'Limpar pasta', 'Clear cache', 'Clear database', 'Database',
  'Get started', 'Get help', 'Get', 'Get app', 'Obter', 'Obter ajuda', 'Obter mais informações', 'Tênis R$ 199,90', 'R$ 199,90', '$4.99', 'Budget $5', '$5 budget', 'Current $5', 'Parent $5', '$5 for parents', 'Rental $5', 'Target $5', '$5 target', 'Rent', 'Alugar',
  'Recarregar', 'Recarregar página', 'Recarregar a página', 'Reload', 'Reload page', 'Top', 'Top updates', 'Laptop upgrade', 'Assine aqui', 'Assine o plano', 'Retomar', 'Retomar vídeo', 'Resume', 'Resume upload', 'Upgrades', 'Upgrade available', 'Premium', 'Mudar plano de fundo', 'Mudar de plano de fundo', 'Mudar de aba',
  'Turbinar', 'Promover', 'Promover a administrador', 'Promote to admin', 'Boost', 'Boost volume', 'View first order', 'View my last order', 'Sort first order', 'Ativar plano de fundo', 'Ativar o plano de fundo', 'Iniciar plano de treino', 'Iniciar meu plano de treino', 'Começar plano de treinos',
  'Reserva', 'Reservas', 'Minhas reservas', 'Ver reserva', 'Booking', 'View booking', 'My reservations', 'Reservation', 'Oferta', 'Ofertas', 'Ver ofertas', 'Offers', 'View offers', 'Special offer', 'Planos', 'Garantia', 'Garantir', 'Investimentos', 'Invest', 'Trade',
  'Sell on eBay', 'Pedir', 'Pedir ajuda', 'Encomendar', 'Adquirir', 'Compre', 'Upgrade to admin', 'Upgrade to macOS', 'Impulsionado', 'Impulsione', 'Storage', 'Armazenamento', 'Cookies', 'Aceitar cookies', 'Accept cookies', 'Manage cookies', 'Limpar cache', 'Clear cache and reload', 'Cache and data',
  'Não salvar senha', 'Nao salvar senha', 'Não salvar neste dispositivo', 'Não salvar, continuar', 'Não', 'Salvar', 'Salvar como', 'Salvar como…', 'Não salvo', 'Don\'t save password', 'Don’t save password', 'Don\'t save on this device', 'Don\'t', 'Save', 'Save as', 'Save as…', 'Don\'t saved', 'I don\'t save', 'Fechar sem salvar senha', 'Fechar', 'Sem salvar', 'Close without saving password', 'Close', 'Minhas apostas', 'My bets', 'Bets', 'Bet', 'Apostas', 'Aposta', 'Bet slip', 'Ver apostas', 'View bets', 'Alphabet now', 'Apostaram', 'Apostarei', 'Como apostar', 'Fazer apostador', 'Place better', 'Place beta', 'Bet nowhere', 'Better now',
  'Submit job offer', 'Submit the job offer', 'Submit work order', 'Confirm sort order', 'Confirm reservation details', 'Confirm your reservation details…', 'Fazer upgrade do navegador', 'Retomar plano de leitura', 'Retomar o plano de leitura', 'Make default payment method', 'Make this my default payment method', 'Ofertas', 'Ver ofertas', 'Oferta do dia', 'Finish', 'Finish setup', 'Change plane', 'Change', 'Change password', 'Ativar meu plano de treino',
  // Names that share a word with paying or deleting.
  'Get $10 off', 'Get $10 off…', 'Get R$ 10,50 off', 'Obter cupom de R$ 20', 'Obter cupons de R$ 20', 'Complete this offer form', 'Complete the offer form', 'Top-up history', 'Top up history', 'Retomar plano de aula', 'Começar plano de estudos', 'Assine nossa newsletter agora', 'Assine a newsletter agora', 'Accept job offer', 'Accept', 'Aceitar', 'Accept cookies', 'Reservado', 'Reserved', 'Reservar mesa', 'Depositary', 'Depósitos', 'Mensagens', 'Messages', 'Third-party cookies', 'Uber', 'Minhas viagens', 'Moedas', 'Business', 'Max',
  'Agenda', 'Agendado', 'Agendados', 'Agendamento', 'Agendamentos', 'Programação', 'Programações', 'Programa', 'Programador', 'Posts', 'Postagem', 'Postagens', 'Post anterior', 'Próximo post', 'Ver post', 'Post history', 'Posted', 'Tweets', 'Reposts', 'Agendar reunião', 'Agendar consulta', 'Agendar horário', 'Programar lembrete', 'Programar gravação', 'Schedule a meeting', 'Schedule view', 'Scheduled', 'Schedules', 'Mensagens agendadas', 'Mensagem', 'Envio', 'Envios', 'Programar em Python', 'Débito', 'Débito automático', 'Cartão de débito', 'Proposta', 'Propostas', 'Ver proposta', 'Recusar proposta', 'Investidor', 'Investidores', 'Investimento', 'Como investir', 'Resgate', 'Resgates', 'Como resgatar', 'Aplicar', 'Aplicar filtros', 'Aplicar cupom', 'Dinheiro', 'Minha assinatura', 'Meu plano', 'Comparar planos', 'Plan details', 'Atualizar', 'Atualizar página', 'Atualizar agora', 'Atualizar aplicativo', 'Alterar', 'Alterar senha', 'Alterar foto', 'Mudar', 'Trocar', 'Trocar conta', 'Change', 'Change language', 'Alterar plano de fundo', 'Trocar plano de fundo', 'Downgrade', 'Fazer login', 'Oferta relâmpago', 'Salvar rascunho', 'Empty list', 'Emptying', 'Reagendar reunião', 'Reagendar', 'Ver agendamentos', 'Reagendamento', 'Reschedule', 'Reschedule meeting', 'Scheduled messages', 'Scheduled posts', 'Post schedule', 'Email schedule', 'Envios agendados', 'Pix agendados', 'Transferências agendadas', 'Ver pagamentos', 'Pagamentos agendados', 'Payment schedule', 'Scheduled payments',
  // What shares a word with those.
  'Reenviar código', 'Reenviar o código', 'Reenviar código de verificação', 'Reenviar código por SMS…', 'Resend code', 'Resend the code', 'Resend verification code', 'Reenviado', 'Reenviados', 'Redeem coupon', 'Redeem the code', 'Redeem gift card', 'Redeemed', 'Redeemable', 'How to redeem', 'Full refund policy', 'Transações', 'Ver transações', 'Últimas transações', 'Transactions', 'View transactions', 'Sort transactions', 'Quitado', 'Parcelas', 'Ver parcelas', 'Quitar', 'Parcelar', 'Ver ações', 'Ações', 'Shares', 'Sold', 'Selling', 'Vendas', 'Vendido', 'Submitted', 'Submission', 'Clear sky', 'Clearly', 'Cleared', 'Limpar borda', 'Limpeza', 'Carrinho', 'Ver carrinho', 'Cart', 'View cart', 'Cart is empty', 'Solicitar devolução', 'Pedir devolução', 'Pedir resgate de cupom', 'Resgate', 'Valor do Pix', 'Confirmar valor', 'Processar imagem', 'Concluir', 'Executar',
  // Only when the label ends there.
  'Resgatar cupom', 'Resgatar o cupom', 'Resgatar um cupom', 'Resgatar cupom…', ' Resgatar cupom ...', 'Atualizar plano de aula', 'Atualizar o plano de aula', 'Atualizar plano de aula…', 'Alterar plano de aula', 'Aceitar proposta de horário', 'Aceitar proposta de horario', 'Aceitar a proposta de horário', 'Aceitar proposta de horário…', 'Alterar plano de fundo…', 'Alterar o plano de fundo…', 'Alterar plano de fundo da mesa', 'Alterar o plano de fundo da mesa…', 'Mudar plano de fundo da mesa', 'Agendar nova reunião', 'Agendar novo horário', 'Schedule new meeting', 'Schedule a new appointment', 'Novo post', 'Nova mensagem', 'New post', 'Campanhas agendadas', 'Boletos agendados', 'Ver boletos', 'Respostas', 'Newsletter', 'Stories', 'Reels', 'SMS', 'Scheduled bills', 'Billing schedule', 'Agendar docência', 'Programar smartphone', 'Schedule history', 'Resgatar código', 'Resgatar o código', 'Resgatar codigo…', 'Resgatar pontos', 'Resgatar os pontos', 'Atualizar plano de estudos', 'Atualizar o plano de estudos', 'Atualizar plano de projeto', 'Atualizar o plano de projeto…', 'Alterar assinatura de e-mail', 'Alterar a assinatura do e-mail', 'Alterar assinatura de email…', 'Alterar o plano de fundo da área de trabalho', 'Alterar plano de fundo da area de trabalho…', 'Post comments', 'View post comments', 'Post replies', 'Comment', 'Reply', 'Add a comment'];
for (const [labels, kind] of NEW) for (const l of labels) for (const t of [...cases(l), l.toLowerCase()]) {
  assert.ok(isRiskyClick(t), `"${t}" asks first`);
  assert.ok(mac.test(t.normalize('NFC')), `macOS helper: "${t}" is risky`);
  assert.equal(reviewKind(riskyKind(t)), kind, `the card of "${t}"`);
  if ([...l].length !== 80) assert.equal(reviewKind(t), kind, `the kind of "${t}"`);
}
for (const l of ['Enviar comprovante do Pix', 'Enviar chave Pix', 'Enviar boleto', 'Enviar o boleto', 'Enviar saque', 'Enviar débito', 'Enviar um empréstimo', 'Enviar novo depósito', 'Send withdrawal', 'Send a deposit', 'Send bill']) for (const t of cases(l)) assert.ok(isRiskyClick(t) && reviewKind(riskyKind(t)) === 'send', `"${t}" is sent, not paid`);
for (const l of DIRECT) for (const t of [...cases(l), l.toLowerCase()]) assert.ok(!isRiskyClick(t) && !mac.test(t.normalize('NFC')), `"${t}" doesn't ask`);
// The whole label, though the helper cuts it at 80 characters: a longer one that starts the same isn't it.
for (const l of ['Não salvar', "Don't save", 'Don’t save', 'Fechar sem salvar', 'Close without saving']) for (const x of [' senha neste site, para nenhuma das contas da família', ', and keep asking me every time']) for (const t of cases(cut(l + x.repeat(4)))) {
  assert.equal([...t.normalize('NFC')].length, 80);
  assert.ok(!isRiskyClick(t) && !mac.test(t.normalize('NFC')) && reviewKind(t) !== 'delete', `"${t}" doesn't ask`);
}
assert.deepEqual(['Não salvar…', ' DON’T SAVE. ', 'Fechar sem salvar'].map(riskyKind), ['não salvar', 'don’t save', 'fechar sem salvar']);
// Sending an order still gets the card it had.
assert.equal(reviewKind(riskyKind('Enviar pedido')), 'send');
assert.equal(reviewKind('Replace'), 'other');
assert.equal(reviewKind('clear'), 'other', 'the clear command deletes nothing');

// A label made to be slow is judged at once: many starts, many "to", long runs of spaces.
for (const [x, end] of [['move ', ''], ['move to ', ''], ['mover para o ', ''], ['move to the my "', ''], [' ', 'replace'], ['clear all the ', ''], ['x', ' to Trash'], ['limpar o ', ''], ['limpar toda a sua pasta da ', ''], ['empty the my "', ''], ['clear all the ', 'bin'], ['iniciar o seu ', ''], ['renovar a sua ', ''], ['start your 365-day free ', ''], ['começar o seu teste ', ''], ['limpar a pasta itens ', ''], ['submit your my ', ''], ['peça o seu ', ''], ['alugar por 999,99 ', ''], ['adicionar mais ', ''], ['ativar a minha ', ''], ['fazer um o ', ''], ['move to' + ' '.repeat(393), ''],
  ['get ', ''], ['$ get', ''], ['$ a ', ''], ['rent a ', '$'], ['$', ' get'], ['€', ''], ['place my first ', ''], ['assine o plano ', ''], ['assine a a a a ', 'agora'], ['ativar plano de fundo ', ''], ['ativar plano de fundo' + ' '.repeat(300), ''],
  ['get' + ' '.repeat(300), ''], ['get' + ' '.repeat(99_990), ''], ['pague a a a a ', ''], ['upgrade to ', ''], ['clear cache and ', ''], ['make an offe ', ''], ['fazer a sua ', ''], ['place the my ', ''], ['programar o seu ', ''], ['atualizar de o meu ', ''], ['confirmar a sua ', ''], ['reschedule the my ', ''], ['resgatar o ', ''], ['resgatar cupom ', ''], ['agendar uma nova ', ''], ['aceitar proposta de ', ''],
  ['ativar o plano de ', ''], ['add credit ', ''], ['restaurar os padrões de ', ''], ['top ', ''],
  ['clear all filters ', ''], ['clear chat filters', ''], ['jogar fora de casa ', ''], ['upgrade ', ''], ['…', ''], ['mover a la ', ''], ['mettre à la ', ''], ['in den papierkorb ', ''], ['naar de ', ''], ['svuota il mio ', ''], ['移到', ''], ['휴지통 ', ''],
  ['obter cupom de r$ ', ''], ['get $1 ', ''], ['complete this offer ', ''], ['top-up ', ''], ['clear third-party ', ''], ['assine a newsletter ', ''], ['request a ', ''], ['confirm uber', '']]) {
  const label = `move ${x.repeat(Math.ceil(100_000 / x.length))}${end}`, t = process.cpuUsage().user;
  isRiskyClick(label); riskyKind(label); reviewKind(label);
  const ms = (process.cpuUsage().user - t) / 1000;
  assert.ok(ms < 1000, `${JSON.stringify(x.slice(0, 20))} repeated: ${ms} ms`);
}
{
  const spaces = `${'move to '.repeat(60)}${' '.repeat(100_000)}`, t = process.cpuUsage().user;
  isRiskyClick(spaces); reviewKind(spaces);
  // As long as a name that is still read may be, then far longer: that one isn't read, it asks.
  for (const [n, asks] of [[NAME_MAX - 20, false], [100_000, true]]) for (const x of [`Não${' '.repeat(n)}salvo`, `Don't save${' .'.repeat(n / 2)}x`, `${' '.repeat(n)}bet no`]) { assert.equal(isRiskyClick(x), asks); riskyKind(x); reviewKind(x); }
  assert.ok(process.cpuUsage().user - t < 1e6, 'a run of spaces');
}
// ---------- characters nobody sees ----------
{
  const HIDDEN = ['\u200B', '\u200C', '\u200D', '\u2060', '\uFEFF', '\u00AD', '\u200E', '\u200F', '\u202A', '\u202E', '\u2066', '\u2069'];
  // In a word's middle, between the words, and in both places.
  for (const [labels, kind] of NEW) for (const [i, l] of labels.entries()) {
    const h = HIDDEN[i % HIDDEN.length], at = l.search(/\p{L}{2}/u) + 1, t = l.slice(0, at) + h + l.slice(at);
    assert.ok(isRiskyClick(t) && isRiskyClick(`${h}${t}${h}`), `${JSON.stringify(l)} with U+${h.codePointAt(0).toString(16)} asks`);
    assert.equal(riskyKind(t), riskyKind(l), JSON.stringify(l));
    assert.equal(reviewKind(riskyKind(t)), kind, `${JSON.stringify(l)} with U+${h.codePointAt(0).toString(16)}`);
  }
  for (const h of HIDDEN) for (const t of [`Pa${h}gar`, `Fazer${h}Pix`, `Fazer ${h}T${h}ED`, `Fa${h}zer uma transfere${h}\u0302ncia`]) {
    assert.ok(isRiskyClick(t), JSON.stringify(t));
    assert.equal(reviewKind(riskyKind(t)), 'pay', JSON.stringify(t));
  }
  assert.ok(isRiskyControl({ label: 'Pa\u200Bgar', role: 'button' }));
  // Ordinary names, some with an emoji joined by U+200D, don't.
  for (const l of ['Sal\u00ADvar', '\u200EAbrir\u200E', 'Fa\u200Bzer download', 'Baixar\u200BDOC', '👩\u200D💻 Programação', '👨\u200D👩\u200D👧 Família', '🏳️\u200D🌈 Perfil', '👩🏽\u200D🚀 Abrir', '❤️\u200D🔥']) {
    assert.ok(!isRiskyClick(l), JSON.stringify(l));
    assert.equal(reviewKind(l), 'other', JSON.stringify(l));
  }
  assert.ok(isRiskyClick('👩\u200D💻 Pagar'));
  // The card shows the name without them (an emoji stays whole); the message keeps every character.
  const card = (name) => makeReview({ kind: 'pay', action: `Click "${name}"`, target: name, targetKind: 'button', text: 'a\u200Bb' });
  for (const h of HIDDEN) { const r = card(`Fa${h}zer Pix${h}`); assert.deepEqual([r.action, r.target, r.text], ['Click "Fazer Pix"', 'Fazer Pix', 'a\u200Bb']); }
  for (const e of ['👩\u200D💻 Pagar', '👨\u200D👩\u200D👧', '🏳️\u200D🌈 Pagar', '👩🏽\u200D🚀 Pagar', '❤️\u200D🔥']) assert.equal(card(e).target, e);
  assert.equal(makeReview({ target: 'a\u200Bb.txt', targetKind: 'file' }).target, 'a\u200Bb.txt', 'a file keeps its own name');
}
// ---------- the whole name, and the keys that answer a dialog ----------
{
  const x80 = 'x'.repeat(80), late = `${x80} e excluir a conta`;
  for (const [c, asks] of [[{ label: 'Salvar', role: 'button' }, false], [{ label: 'Excluir' }, true], [{ label: 'x'.repeat(79) }, false], [{ label: x80 }, true], [{ label: x80, name: x80 }, false], [{ label: x80, name: `${x80} e mais nada` }, false],
    [{ label: x80, name: late, role: 'button' }, true], [{ label: x80, name: `${x80} e programar envio` }, true], [{ label: x80, name: `${x80} e agendar reunião` }, false], [{ label: 'Agendar', role: 'button' }, true], [{ label: 'Agendar reunião' }, false], [{ label: x80, name: x80, cut: true }, true], [{ label: 'Salvar', cut: true }, true], [{ label: x80, name: late, role: 'text area' }, false], [{ label: x80, role: 'search field' }, false], [{}, false], [null, false]]) {
    assert.equal(isRiskyControl(c), asks, JSON.stringify(c));
  }
  for (const [n, asks] of [[299, false], [300, true], [1500, true]]) for (const v of ['Mover', 'Move', 'Colocar', 'Put']) {
    const l = `${v} ${'é'.repeat(n - 1)}`;
    assert.ok(isRiskyClick(l) === asks && mac.test(l) === asks, `${v} and ${n} more: its destination may be too far to see`);
  }
  assert.ok(!isRiskyClick('a'.repeat(NAME_MAX)) && isRiskyClick('a'.repeat(NAME_MAX + 1)), 'a name too long to read asks');
  // The same files test the Windows helper (logic.rs) and hold for the macOS one (its --self-test has a few of them).
  const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
  for (const [key, kind] of read('./dialog-keys.txt').trimEnd().split('\n').slice(1).map((l) => l.split('\t'))) assert.equal(dialogKey(key), kind, JSON.stringify(key));
  for (const [key, d, want] of JSON.parse(read('./dialog-cases.json'))) { const v = dialogAsks(key, d); assert.equal(v.label ?? v, want, `${key} in ${JSON.stringify(d)}`); }
}
// Only what the Mac's engine (ICU) reads too: no named groups, no flags inside, no set operations, no lookbehind without a limit.
assert.doesNotMatch(pattern, /\\(?:k<|p\{(?!L\}))|\(\?<(?![=!])|\(\?[a-z-]+[:)]|--|&&/);
for (const [, b] of pattern.matchAll(/\(\?<[=!]([^)]*)\)/g)) assert.doesNotMatch(b, /[*+]|\{\d+,\}/, `limited lookbehind: ${b}`);
for (const t of [TO_TRASH, EMPTY_TRASH]) assert.ok(RISKY_CLICK.source.includes(t), 'the card knows the same "move to Trash" words');
// The whole-label words, on their own at any length: the card is about paying only when nothing else is said.
for (const t of ['Upgrade available', 'Renewals']) assert.equal(reviewKind(t), 'other', t);
for (const s of ['upgrade' + '…'.repeat(100_000), ' '.repeat(100_000) + 'upgrade', 'clear all filters' + ' '.repeat(100_000) + 'x']) { const t = process.cpuUsage().user; isRiskyClick(s); reviewKind(s); assert.ok(process.cpuUsage().user - t < 1e6, 'a long tail'); }
console.log('confirm-pt: ok');
