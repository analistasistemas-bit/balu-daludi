// Yes and no in Portuguese and English (a refusal is never a yes), and the risky buttons in Portuguese: both copies of
// the word list (safety.mjs and the macOS helper) catch the same labels.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isRiskyClick, isYes, RISKY_CLICK, riskyKind } from '../safety.mjs';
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
console.log('confirm-pt: ok');
