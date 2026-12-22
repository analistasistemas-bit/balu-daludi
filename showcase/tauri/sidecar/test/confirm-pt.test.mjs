// Yes and no in Portuguese and English (a refusal is never a yes), and the risky buttons in Portuguese: both copies of
// the word list (safety.mjs and the macOS helper) catch the same labels.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isRiskyClick, isYes, reviewKind, RISKY_CLICK, riskyKind, TO_TRASH } from '../safety.mjs';
import { $t, I18N } from '../i18n.mjs';

const cases = (s) => [s, s.toUpperCase(), s.normalize('NFD')];

// ---------- yes and no ----------
const YES = ['sim', 's', 'pode', 'Pode.', 'pode sim', 'pode ir', 'pode fazer', 'Pode fazer!', 'autorizo', 'Permitir', 'permito', 'confirmo', 'Sim, pode', 'Sim, pode apagar',
  'y', 'yes', 'Yes please', 'yeah', 'ok', 'go', 'Go!', 'go ahead', 'go for it', 'do it', 'allow', 'sure', 'run it'];
const NO = ['sim, mas não apaga', 'sim não', 'confirmo que não', 'permitir não', 'permito nada', 'ok não', 'pode ir embora', 'pode fazer outra coisa', 'pode parar', 'pode não',
  'sim, nunca', 'sim, jamais', 'sim, nem pensar', 'sim, nenhum', 'sim, nenhuma', 'sim, para', 'ok, pare', 'ok, parar', 'sim, espera', 'sim, espere', 'ok cancela', 'ok cancele', 'ok cancelar', 'ok, negativo', 'ok nao',
  'yes but do not', 'go away', 'go back', 'ok, go away', 'go home', "yes, don't", 'yes, don’t', 'yes dont', "ok it doesn't", "ok I can't", "ok I won't", 'yes, never', 'ok stop', 'ok wait', 'ok cancel', 'ok no', 'ok nope', 'yes, not now',
  'não', 'no', 'nope', 'cancel', '', null, undefined, 'simular', 'sábado', "y'all", 'talvez', 'maybe'];
for (const y of YES) for (const t of cases(y)) assert.ok(isYes(t), `"${t}" is a yes`);
for (const n of NO) for (const t of n == null ? [n] : cases(n)) assert.ok(!isYes(t), `"${t}" is not a yes`);

// The question's buttons: the overlay (host.js) answers 'yes' for the first one and null for any other.
const host = fs.readFileSync(new URL('../../../jarvis/host.js', import.meta.url), 'utf8');
assert.equal(host.split("finishAsk(i === 0 ? 'yes' : null)").length, 3, 'the bubble and the notch answer yes or null');
const lang = I18N.lang;
for (const [l, allow, dont] of [['en', 'Allow', "Don't allow"], ['pt-BR', 'Permitir', 'Não permitir']]) {
  I18N.set(l);
  assert.deepEqual([$t('Allow'), $t("Don't allow")], [allow, dont], l);
  for (const t of [...cases($t('Allow')), 'yes']) assert.ok(isYes(t), `${l}: "${t}" allows`);
  for (const t of [...cases($t("Don't allow")), ...cases($t("Don't install")), null]) assert.ok(!isYes(t), `${l}: "${t}" refuses`);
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
assert.match(swift, /func risky\([^{]*\{\s*let s = label\.precomposedStringWithCanonicalMapping/, 'the helper composes accents too');

// A yes with a catch isn't one, and leaving an account or a group is asked about however it's named.
for (const t of ['sim, mas só o primeiro', 'ok, deixa pra lá', 'sim, depois', 'ok, esquece', 'sim, menos o último', 'yes but only one', 'sure, later', 'ok hold on', 'ok forget it']) assert.ok(!isYes(t), t);
for (const l of ['Sair do Google', 'Sair do grupo', 'SAIR DO WHATSAPP']) assert.ok(isRiskyClick(l), l);
for (const l of ['Sair da tela cheia', 'Sair do modo de edição', 'Sair da apresentação']) assert.ok(!isRiskyClick(l), l);

// ---------- moving to the Trash, clearing, subscribing, replacing ----------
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
  [['Assinar', 'Assinar agora', 'Subscribe', 'Subscribe now', 'Contratar', 'Contratar plano'], 'pay'],
  [['Leave group', 'Leave the group', 'Leave this group', 'Substituir', 'Replace', ' Substituir ', '\u00a0 Replace\n'], 'other'],
];
const DIRECT = ['Abrir Lixo', 'Abrir o Lixo', 'Open Trash', 'Open the Bin', 'Lixo', 'Lixeira', 'Trash', 'Bin', 'Recycle Bin', 'Itens Excluídos', 'Deleted Items', 'Move from Trash to Documents', 'Mover da Lixeira para Documentos', 'Mover do Lixo para a Entrada', 'Move items in Trash to Documents', 'Mover', 'Mover para…', 'Move', 'Move to…', 'Move to Documents', 'Move to Binders', 'Mover para Documentos', 'Mover "lixo.txt" para Documentos',
  `Mover “${long}” para Documentos`, `Move "${long}" to Documents`,
  'Find and Replace', 'Localizar e substituir', 'Replace all', 'Replace with…', 'Substituir tudo', 'Histórico', 'History', 'Limpar', 'Clear', 'Clear search', 'Subscribers', 'Subscriptions', 'Assinatura', 'Contratos', 'Leave', 'Leave a comment', 'Group',
  'Confirmar', 'OK', 'Salvar', 'Abrir', 'Arquivar', 'Compartilhar', 'Responder', 'Encaminhar', 'Aceitar', 'Confirm', 'Save', 'Open', 'Archive', 'Share', 'Reply', 'Forward', 'Accept'];
for (const [labels, kind] of NEW) for (const l of labels) for (const t of [...cases(l), l.toLowerCase()]) {
  assert.ok(isRiskyClick(t), `"${t}" asks first`);
  assert.ok(mac.test(t.normalize('NFC')), `macOS helper: "${t}" is risky`);
  assert.equal(reviewKind(riskyKind(t)), kind, `the card of "${t}"`);
  if ([...l].length !== 80) assert.equal(reviewKind(t), kind, `the kind of "${t}"`);
}
for (const l of DIRECT) for (const t of [...cases(l), l.toLowerCase()]) assert.ok(!isRiskyClick(t) && !mac.test(t.normalize('NFC')), `"${t}" doesn't ask`);
assert.equal(reviewKind('Replace'), 'other');
assert.equal(reviewKind('clear'), 'other', 'the clear command deletes nothing');

// A label made to be slow is judged at once: many starts, many "to", long runs of spaces.
for (const [x, end] of [['move ', ''], ['move to ', ''], ['mover para o ', ''], ['move to the my "', ''], [' ', 'replace'], ['clear all the ', ''], ['x', ' to Trash'], ['limpar o ', ''], ['move to' + ' '.repeat(393), '']]) {
  const label = `move ${x.repeat(Math.ceil(100_000 / x.length))}${end}`, t = process.cpuUsage().user;
  isRiskyClick(label); riskyKind(label); reviewKind(label);
  const ms = (process.cpuUsage().user - t) / 1000;
  assert.ok(ms < 1000, `${JSON.stringify(x.slice(0, 20))} repeated: ${ms} ms`);
}
{
  const spaces = `${'move to '.repeat(60)}${' '.repeat(100_000)}`, t = process.cpuUsage().user;
  isRiskyClick(spaces); reviewKind(spaces);
  assert.ok(process.cpuUsage().user - t < 1e6, 'a run of spaces');
}
// Only what the Mac's engine (ICU) reads too: no named groups, no flags inside, no set operations, no lookbehind without a limit.
assert.doesNotMatch(pattern, /\\(?:k<|p\{(?!L\}))|\(\?<(?![=!])|\(\?[a-z-]+[:)]|--|&&/);
for (const [, b] of pattern.matchAll(/\(\?<[=!]([^)]*)\)/g)) assert.doesNotMatch(b, /[*+]|\{\d+,\}/, `limited lookbehind: ${b}`);
assert.ok(RISKY_CLICK.source.includes(TO_TRASH), 'the card knows the same "move to Trash" words');
console.log('confirm-pt: ok');
