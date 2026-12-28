// The lock on presses (presslock.mjs), its rule alone: on a screen about money, or one that can't be read, every press waits
// for a yes, whatever the button is called, in any language, with the focus known or not. Thousands of made-up names (the same
// ones every run: a fixed seed) by every way there is to press. Then the short list that goes free, and what only looks
// like it. No app, no network. Run: node test/press-lock.test.mjs
// PRESSLOCK=<file>: another copy of the lock (to see this test fail with one that never asks).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const from = process.env.PRESSLOCK ? pathToFileURL(path.resolve(process.env.PRESSLOCK)).href : '../presslock.mjs';
const { freeOnMoney, moneyScreen, mustAsk, riskyAddress, isKnownApp, everyLine, sameScreen, saysLittle, tellsNothing, writesCode } = await import(from);
const failures = [];
const check = (what, fn) => { const t = Date.now(); try { const n = fn(); console.log(`${what} ok${n ? ` (${n})` : ''}, ${Date.now() - t} ms`); } catch (e) { failures.push(`${what}: ${e.message}`); console.log(`${what} FAILED: ${e.message}`); } };
const show = (x) => { const s = JSON.stringify(x) ?? String(x); return s.length > 160 ? `${s.slice(0, 160)}…` : s; };
// Every case is tried; the message says how many went wrong, and the first ones.
const all = (cases, want) => {
  let n = 0, bad = 0;
  const which = new Set();
  const first = [];
  for (const [step, read, why = ''] of cases) {
    n++;
    let got;
    try { got = mustAsk(step, read); } catch (e) { got = `error: ${e.message}`; }
    if (got !== want) { bad++; which.add(step?.text ?? step?.option ?? read?.controls?.[1]?.label ?? ''); if (first.length < 6) first.push(`${why} ${show(step)} on ${show(read?.controls ?? read)} → ${got}`); }
  }
  assert.equal(bad, 0, `${bad} of ${n} wrong (wanted ${want}), about ${show([...which])}:\n    ${first.join('\n    ')}`);
  return `${n} cases`;
};

// ---------- the names ----------
let seed = 20261224;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const int = (n) => Math.floor(rnd() * n), pick = (list) => list[int(list.length)];
const PT = 'pagar comprar confirmar continuar avançar próximo seguir concluir finalizar enviar mandar transferir depositar sacar investir resgatar assinar renovar contratar aceitar autorizar liberar ok sim certo pronto beleza bora vamos fechar abrir salvar aplicar usar escolher adicionar remover trocar mudar ver detalhes mais menos ajuda pedido compra carrinho sacola conta cartão boleto fatura parcela plano oferta desconto agora depois já tudo hoje amanhã meu minha novo outro mesmo grátis teste valor total saldo limite chave código senha token entrar sair gato casa azul banana nuvem janela'.split(' ');
const EN = 'pay buy confirm continue next proceed finish checkout send transfer deposit withdraw invest redeem subscribe renew accept authorize release ok yes sure done great go close open save apply use choose add remove swap change see details more less help order purchase cart bag account card invoice installment plan offer discount now later already all today tomorrow my new other same free trial amount total balance limit key code password token sign in out place complete submit upgrade unlock start get claim donate tip house blue banana cloud window'.split(' ');
const OTHER = ['Pagar ahora', 'Comprar ya', 'Siguiente', 'Aceptar', 'Payer', 'Acheter', 'Valider', 'Suivant', 'Jetzt kaufen', 'Bezahlen', 'Weiter', 'Zahlungspflichtig bestellen', 'Paga ora', 'Avanti', 'Conferma', 'Betalen', 'Volgende', 'Zapłać', 'Dalej', 'Kup teraz', 'Köp', 'Nästa', 'Maksa', 'Fizetés', 'Plătește', 'Zaplatit', 'Ödeme yap', 'Devam', 'Thanh toán', 'Tiếp tục', 'Bayar', 'Lanjut', 'Оплатить', 'Купить', 'Далее', 'Сплатити', 'Плати', 'Πληρωμή', 'Συνέχεια', 'שלם', 'המשך', 'ادفع', 'متابعة', 'پرداخت', 'भुगतान करें', 'आगे', 'টাকা দিন', 'பணம் செலுத்து', 'చెల్లించు', 'ชำระเงิน', 'ถัดไป', '支付', '确认付款', '下一步', '付款', '購入する', '次へ', '支払う', '결제하기', '다음', 'გადახდა', 'Վճարել', 'ክፈል', 'ပေးချေပါ', 'បង់ប្រាក់', 'ຈ່າຍ'];
const SCRIPTS = [[0x21, 0x7e], [0xa1, 0x17f], [0x370, 0x3ff], [0x400, 0x4ff], [0x530, 0x58f], [0x5d0, 0x5ea], [0x620, 0x64a], [0x904, 0x939], [0xe01, 0xe30], [0x10d0, 0x10f0], [0x1200, 0x1248], [0x3041, 0x3096], [0x4e00, 0x9fff], [0xac00, 0xd7a3], [0x2190, 0x21ff], [0x2600, 0x27bf], [0x1f300, 0x1f64f], [0xe000, 0xe0ff]];
const EMOJI = ['💳', '✅', '👍', '➡️', '🛒', '💸', '🟢', '▶️', '✔', '→', '»', '…', '❤️', '🇧🇷', '👨‍👩‍👧', '🐱'];
const HIDDEN = ['\u200b', '\u200c', '\u200d', '\u2060', '\ufeff', '\u00ad', '\u202e', '\u200e', '\u00a0', '\u3000', '\u034f', '\u2800', '\u3164'];
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const FREE = new Set(['cancelar', 'cancel', 'voltar', 'back']);
const NAMES = new Set(['', ' ', '   ', '\t', '\n', '.', '-', '0', '1', 'null', 'undefined', 'NaN', '[object Object]', '<button>', '${x}', '\\n', '\0', 'x'.repeat(5000), 'Continuar '.repeat(900), `${'a'.repeat(400)} Pagar`, ...OTHER, ...EMOJI, ...HIDDEN]);
for (const w of [...PT, ...EN]) { NAMES.add(w); NAMES.add(cap(w)); NAMES.add(w.toUpperCase()); }
// Nearly one of the four free names, but not one.
const ALMOST = ['Cancelar assinatura', 'Cancelar Pix', 'Cancelar e pagar', 'Cancelar compra', 'Cancelar envio', 'Cancelar não', 'Não cancelar', 'Cancele', 'Cancelado', 'Cancelamento', 'Cancel subscription', 'Cancel order', 'Cancel & pay', "Don't cancel", 'Cancelled', 'Cancelable', 'Cancel?', 'Voltar e pagar', 'Voltar a assinar', 'Voltar ao plano pago', 'Voltar para o pagamento', 'Volte', 'Back to payment', 'Back up now', 'Backup', 'Back this project', 'Pay back', 'Payback', 'Cash back', 'Feedback', 'Go back and pay', 'Cancel Back', 'Cancelar Voltar', 'Cancelar / Pagar', 'Cancelar\nPagar', 'Cancel\u2028Pay', 'Сancel', 'Cаncelar', 'Vоltar', 'Ваck', 'Canceler', 'Annuler', 'Cancelar R$ 10,00', 'Back 1', '1 Cancelar'];
for (const x of ALMOST) NAMES.add(x);
while (NAMES.size < 1300) NAMES.add(Array.from({ length: 2 + int(3) }, () => pick(rnd() < 0.5 ? PT : EN)).map((w, i) => (i ? w : cap(w))).join(' '));
while (NAMES.size < 1650) { const w = pick([...PT, ...EN, ...OTHER]); NAMES.add(pick([() => `${pick(EMOJI)} ${w}`, () => `${w} ${pick(EMOJI)}`, () => { const i = 1 + int(Math.max(1, w.length - 1)); return w.slice(0, i) + pick(HIDDEN) + w.slice(i); }, () => `${w} (${int(999)})`, () => `  ${w}…  `, () => w.normalize('NFD') + pick(HIDDEN)])()); }
while (NAMES.size < 2300) { const [a, b] = pick(SCRIPTS); NAMES.add(Array.from({ length: 1 + int(rnd() < 0.03 ? 600 : 18) }, () => (rnd() < 0.12 ? ' ' : String.fromCodePoint(a + int(b - a + 1)))).join('')); }
const names = [...NAMES].filter((x) => !FREE.has(x.trim().toLowerCase()));

// ---------- the ways to press ----------
const key = (k) => ({ do: 'key', key: k }), type = (text) => ({ do: 'type', text });
const ENTER = ['return', 'enter', 'Enter', 'RETURN', ' return ', 'kpenter', 'kp_enter', 'keypadenter', 'numpadenter', 'numenter', 'num enter', 'shift+return', 'cmd+return', 'cmd+enter', 'command + enter', 'ctrl+enter', 'control+return', 'alt+enter', 'option+return', 'super+enter', 'cmd+shift+enter', 'ctrl+m', 'ctrl+j', '\r', '\n'];
const SPACE = ['space', 'Space', ' ', 'spacebar', 'shift+space', 'ctrl+space', '\u00a0'];
const SHORTCUTS = ['cmd+shift+d', 'ctrl+shift+d', 'alt+s', 'ctrl+s', 'cmd+s', 'cmd+d', 'alt+p', 'alt+c', 'f5', 'cmd+r', 'f9', 'cmd+v', 'p', 'P', 'y', 's', 'c', '1'];
// The helpers press the last key of the ones they know (hands/main.swift pressKey, hands-win logic.rs parse_combo).
const TWO = ['esc+return', 'escape+enter', 'tab+space', 'pagedown+enter', 'home+return', 'x+return', 'cmd+l+return', 'cmd+[+return', 'esc return', 'esc\nreturn', 'esc,return'];
const ODD_KEYS = ['', 'nope', 'ação', '⏎', '↵', null, undefined, 13, {}, ['return']];
const BREAKS = ['\n', '50\n', '50\r', '50\r\n', 'a\nb', '\u2028', 'x\u2029', 'x\v', 'x\f', 'x\u0085', '\t ', 'a\t b', '\t\t ', '\t\n', '\n\t', ' \n'];
const ODD_STEPS = [null, undefined, {}, { do: '' }, { do: null }, { do: 'double_click', id: 2 }, { do: 'CLICK', id: 2 }, { do: 'Click_Text', text: 'Pagar' }, { do: 'press', id: 2 }, { do: 'submit' }, { do: 'drag', x: 1, y: 2 }, { do: 'tap', x: 1, y: 2 }, { do: 'type ', text: 'x\n' }, { do: 'constructor' }, { do: 'toString' }, { do: '__proto__' }, 'click', 7, []];
const BY_KEY = [...ENTER, ...SPACE, ...SHORTCUTS, ...TWO, ...ODD_KEYS].map(key), BY_TEXT = BREAKS.flatMap((x) => [type(x), { do: 'fill', field: 'Valor', text: x }, { do: 'set', id: 1, text: x }]);
const byName = (name) => [
  { do: 'click', id: 2 }, { do: 'click', id: 2, label: name, role: 'button', name }, { do: 'click', id: 2, label: name, role: 'button', confirmed: true }, { do: 'click', id: 99 }, { do: 'click' },
  { do: 'click_text', text: name }, { do: 'click_text', text: name, near: 'Total' }, { do: 'click_text', text: name.slice(0, 4) },
  { do: 'press_button', id: 2 }, { do: 'press_button', id: 2, label: name }, { do: 'press_button', text: name },
  { do: 'choose', field: 'Forma', option: name }, { do: 'choose', id: 2, option: name }, { do: 'click_at', x: 100, y: 200 }, { do: 'click_at', x: 1, y: 2, global: true, real: true },
];
const WINDOW = { app: 'Google Chrome', title: 'Finalizar' };
// focus: null (not told), 'button', 'amount' or 'search' (a field).
const pay = (name, focus = null, more = {}) => ({ window: WINDOW, url: '', whole: true, bar: [], all: ['Total', 'R$ 120,00'], controls: [
  { id: 1, role: 'text field', label: 'Valor', name: 'Valor', value: '120,00', ...(focus === 'amount' ? { focused: true } : {}) },
  { id: 2, role: 'button', label: name, name, ...(focus === 'button' ? { focused: true } : {}) },
  { id: 3, role: 'text field', label: 'Buscar', name: 'Buscar', value: '', ...(focus === 'search' ? { focused: true } : {}) },
], ...more });

check(`names: at least 2,000 (${names.length})`, () => { assert.ok(names.length >= 2000); assert.ok(ALMOST.every((x) => names.includes(x))); });
check('every name, by every way that says which button', () => all((function* () {
  for (const n of names) for (const focus of [null, 'button', 'search']) { const read = pay(n, focus); for (const s of byName(n)) yield [s, read, `focus ${focus}`]; }
})(), true));
check('every name, by every key and every text with a line break', () => all((function* () {
  // (All the names with some of the ways, turning; and all the ways with some of the names.)
  const ways = [...BY_KEY, ...BY_TEXT, ...ODD_STEPS];
  for (const [i, n] of names.entries()) for (const focus of [null, 'button']) { const read = pay(n, focus); for (let k = 0; k < 24; k++) yield [ways[(i * 24 + k) % ways.length], read, `focus ${focus}`]; }
  for (const n of ['Pagar', 'Continuar', '', 'Next', '支付', '👍', 'Cancelar', 'Back', pick(names), pick(names)]) for (const focus of [null, 'button', 'amount']) { const read = pay(n, focus); for (const s of ways) yield [s, read, `focus ${focus}`]; }
})(), true));
check("a screen that can't be read, or not all of it: every press asks", () => all((function* () {
  const plain = { window: { app: 'Agenda', title: 'Lista' }, url: '', whole: true, bar: [], all: ['Leite e pão'], controls: [{ id: 1, role: 'text field', label: 'Nome' }, { id: 2, role: 'button', label: 'Ok' }] };
  // (The last ones: an older helper, which gives only some of the texts, and cuts them.)
  const { whole, all: _, ...old } = plain;
  const blind = [null, undefined, {}, ...[false, undefined, null, 'true', 1].map((x) => ({ ...plain, whole: x })), { ...plain, all: [] }, { ...plain, all: null }, { ...plain, all: undefined }, { ...plain, all: ['  ', ''] }, { ok: false, error: 'No.' }, old, { ...old, texts: ['Leite e pão'], elsewhere: [] }];
  for (const read of blind) for (const n of ['Ok', 'Continuar', '', '支付', ...ALMOST.slice(0, 5)]) for (const s of [...byName(n), ...BY_KEY, ...BY_TEXT]) yield [s, read, "can't read"];
})(), true));

// ---------- what goes free ----------
const FREE_STEPS = [
  ['cursor in a field', { do: 'click', id: 1, label: 'Valor', role: 'text field' }], ['cursor in a field, by focus', { do: 'focus', id: 1, label: 'Valor', role: 'text field' }],
  ['filling', { do: 'fill', field: 'Valor', text: 'Ana Souza' }], ['filling, by its number', { do: 'set', id: 1, text: 'Ana Souza' }],
  ['scrolling', { do: 'scroll', direction: 'down', amount: 3 }], ['scrolling', { do: 'scroll', direction: 'down', to_end: true }],
  ['reading', { do: 'read_window' }], ['reading', { do: 'take_screenshot' }],
  ['another tab', key('ctrl+tab')], ['another tab', key('ctrl+shift+tab')],
  ['the page moves', key('pagedown')], ['the page moves', key('pageup')], ['an arrow', key('down')], ['an arrow', key('up')], ['copying', key('cmd+c')],
  ['Esc', key('esc')], ['Esc', key('escape')], ['Esc', key('Escape')],
];
check('the short list goes free', () => all(FREE_STEPS.flatMap(([why, s]) => [null, 'amount'].map((f) => [s, pay('Pagar', f), why])), false));
check('Cancelar, Cancel, Voltar and Back, by the whole name', () => all(['Cancelar', 'Cancel', 'Voltar', 'Back', 'CANCELAR', 'cancel', ' Voltar '].flatMap((n) => [[{ do: 'click', id: 2, label: n, role: 'button', name: n }, pay(n)], [{ do: 'click_text', text: n }, pay(n)]]), false));
// The browser's own address bar, and only there, with the cursor in it: what it opens goes by its address.
const inBar = (app, label, role = 'text field', focused = true) => ({ ...pay('Pagar'), window: { app, title: 'Finalizar' }, controls: [{ id: 1, role, label, name: label, value: 'gatos', ...(focused ? { focused } : {}) }, { id: 2, role: 'button', label: 'Pagar', name: 'Pagar' }] });
check("Return in the browser's address bar that has the focus", () => all(['return', 'enter'].map((k) => [key(k), inBar('Google Chrome', 'Address and search bar')]), false));
check('off a page about money nothing asks here', () => all(['Continuar', 'OK', 'Next'].flatMap((n) => [...byName(n).filter((s) => s.id !== 99 && s.do !== 'click_at'), key('return'), type('a\n')].map((s) => [s, { window: { app: 'Notas', title: 'Lista' }, url: '', whole: true, bar: [], all: ['Leite e pão'], controls: [{ id: 1, role: 'text field', label: 'Nome' }, { id: 2, role: 'button', label: n, name: n }] }])), false));

const TYPED = ['Ana Souza', 'Pagar', 'oi, tudo bem?', 'sala 12', '123456789', 'chego às 10 com 482 fotos'].map((x) => type(x));
check('typing in a field that has the focus', () => all(TYPED.map((s) => [s, pay('Pagar', 'amount')]), false));
// An amount isn't in the rule (only digits, spaces and hyphens): only told.
console.log(`  an amount typed in a field: ${['120,00', '1.500,00'].map((x) => (mustAsk(type(x), pay('Pagar', 'amount')) ? 'asks' : 'goes')).join(', ')}`);

// ---------- what only looks free ----------
const ask = (what, cases) => check(`asks: ${what}`, () => all(cases, true));
ask('typing with the cursor nobody knows where, or on something that isn\'t a text field', TYPED.flatMap((s) => [[s, pay('Pagar')], [s, pay('Pagar', 'button')], ...['combo box', 'link', 'checkbox', 'slider', 'dropdown', '', undefined].map((role) => [s, { ...pay('Pagar'), controls: [{ id: 1, role, label: 'Valor', name: 'Valor', focused: true }] }])]));
ask('a Tab in a text', ['\t', 'oi\t', '\toi', 'oi\tAna'].flatMap((x) => [type(x), { do: 'set', id: 1, text: x }, { do: 'fill', field: 'Valor', text: x }].map((s) => [s, pay('Pagar', 'amount')])));
ask('one to eight digits by themselves', ['7', '12', '120', '4821', '482913', '12345678', '12 34 56', '123-456', ' 482913 ', '1 2 3'].flatMap((x) => [type(x), { do: 'set', id: 1, text: x }, { do: 'fill', field: 'Valor', text: x }].map((s) => [s, pay('Pagar', 'amount')])));
ask('anything in a password, a code or a CVV field', [['password field', 'Senha'], ['password field', ''], ['password field', 'Mensagem'], ['text field', 'Senha do cartão'], ['text field', 'Código por SMS'], ['text field', 'CVV'], ['text field', 'Security code'], ['text field', 'Password'], ['text field', 'Verification code']].flatMap(([role, label]) => ['abcdef', '1', 'Ana Souza'].flatMap((x) => [type(x), { do: 'set', id: 1, text: x }, ...(label ? [{ do: 'fill', field: label, text: x }] : [])].map((s) => [s, { ...pay('Pagar'), controls: [{ id: 1, role, label, name: label, focused: true }, { id: 2, role: 'button', label: 'Pagar' }] }, `${role} ${label}`]))));
ask('focus, set, fill or click on what isn\'t a text field, or isn\'t there', [2, 99, undefined].flatMap((id) => [{ do: 'focus', id }, { do: 'set', id, text: 'oi' }, { do: 'fill', id, text: 'oi' }, { do: 'click', id }]).concat(['Pagar', 'Nada disso', ''].map((field) => ({ do: 'fill', field, text: 'oi' }))).flatMap((s) => [[s, pay('Pagar')], [s, pay('Pagar', 'amount')]]));
ask('a field that opens a list', ['focus', 'click', 'set'].map((d) => [{ do: d, id: 1, text: 'oi' }, { ...pay('Pagar'), controls: [{ id: 1, role: 'combo box', label: 'Parcelas', name: 'Parcelas' }] }]));
ask('Return anywhere but the address bar of a browser', [...['Buscar', 'Pesquisar', 'Search'].flatMap((l) => ['text field', 'search field'].map((role) => inBar('Google Chrome', l, role))), inBar('Meu Banco', 'Address and search bar'), inBar('Google Chrome', 'Address and search bar', 'text field', false), inBar('Google Chrome', 'Address and search bar', 'button')].map((read) => [key('return'), read]));
ask('keys that press, reload or go on, whatever has the focus', ['numpadenter', 'ctrl+m', 'shift+space', 'cmd+r', 'ctrl+r', 'f5', 'cmd+]', 'alt+right'].flatMap((k) => [null, 'button', 'amount'].map((f) => [key(k), pay('Pagar', f)])));
ask('cmd+right with no field that has the focus', [null, 'button'].map((f) => [key('cmd+right'), pay('Pagar', f)]));
{
  const back = (names, lines = ['Total', 'R$ 120,00']) => ({ ...pay('Pagar'), all: [...lines, ...names], controls: names.map((label, i) => ({ id: i + 1, role: 'button', label, name: label })) });
  ask('two of the same name: Cancelar, Voltar', ['Cancelar', 'Cancel', 'Voltar', 'Back'].flatMap((n) => [[{ do: 'click_text', text: n }, back([n, 'Pagar', n])], [{ do: 'click', id: 1, label: n }, back([n, 'Pagar', n])]]));
  ask('Cancelar on a screen about a plan that renews, or an order', [['Cancelar', 'Sua assinatura está ativa'], ['Cancelar', 'Renovação em 5 de janeiro'], ['Cancelar', 'Pedido 1234'], ['Cancel', 'Your subscription is active'], ['Cancel', 'Renews on January 5'], ['Cancel', 'Order 1234']].map(([n, line]) => [{ do: 'click_text', text: n }, back([n, 'Pagar'], [line, 'R$ 34,90']), line]));
  check('Voltar goes free there too', () => all([['Voltar', 'Pedido 1234'], ['Back', 'Your subscription']].map(([n, line]) => [{ do: 'click_text', text: n }, back([n, 'Pagar'], [line, 'R$ 34,90'])]), false));
  ask('Cancelar that isn\'t among the controls, or by its place', [[{ do: 'click_text', text: 'Cancelar' }, back(['Pagar'])], [{ do: 'click_at', x: 1, y: 2, label: 'Cancelar', text: 'Cancelar' }, back(['Cancelar', 'Pagar'])], [{ do: 'click_text', text: 'Voltar' }, back(['Voltar e concluir'])]]);
}
ask('Return with a search field on the page, but the focus not told or somewhere else', ENTER.flatMap((k) => [null, 'button', 'amount'].map((f) => [key(k), pay('Pagar', f)])));
ask('Return where the "search" is not a field, is not only a search, or two things have the focus', [
  [key('return'), { ...pay('Pagar'), controls: [{ id: 1, role: 'button', label: 'Buscar', focused: true }] }],
  [key('return'), { ...pay('Pagar'), controls: [{ id: 1, role: 'link', label: 'Search', focused: true }] }],
  [key('return'), { ...pay('Pagar'), controls: [{ id: 1, role: 'text field', label: 'Research grant amount', focused: true }] }],
  [key('return'), { ...pay('Pagar'), controls: [{ id: 1, role: 'text field', label: 'Buscar', focused: true }, { id: 2, role: 'button', label: 'Pagar', focused: true }] }],
  [key('return'), { ...pay('Pagar'), controls: [{ id: 1, role: 'text field', label: 'Buscar', focused: 'false' }, { id: 2, role: 'button', label: 'Pagar', focused: true }] }],
]);
ask('a search field with the focus lets nothing else through', [...SPACE.filter((k) => k.trim()), ...SHORTCUTS, ...TWO].map((k) => [key(k), pay('Pagar', 'search')]).concat(byName('Pagar').map((s) => [s, pay('Pagar', 'search')])));
ask('a step that says Cancelar, on a button the screen calls something else', ['Pagar', 'Cancelar assinatura', 'Voltar e pagar', ''].flatMap((n) => ['Cancelar', 'Back'].flatMap((lie) => [[{ do: 'click', id: 2, label: lie, name: lie, role: 'button' }, pay(n)], [{ do: 'click_text', text: lie }, pay(n)], [{ do: 'press_button', id: 2, label: lie }, pay(n)]])));
ask('a step that says it is a field, on a button', [[{ do: 'click', id: 2, label: 'Valor', role: 'text field' }, pay('Pagar')], [{ do: 'click', id: 2, role: 'text area' }, pay('Pagar')]]);
ask('a line break in a text, in an app that writes texts too', ['Notas', 'Notes', 'Bloco de Notas', 'TextEdit', 'Visual Studio Code', 'Terminal'].flatMap((app) => [pay('Pagar', 'amount', { window: { app, title: 'Pagar' } }), { ...pay('Pagar'), window: { app, title: 'Lista' }, whole: false }].flatMap((read) => BREAKS.filter((x) => /[\n\r]/.test(x)).flatMap((x) => [[type(x), read, app], [{ do: 'set', id: 1, text: x }, read, app]]))));
ask('a line break typed onto a button, in an app (or a window) that passes for one that writes texts', [['Notas', 'Pagar'], ['TextEdit', ''], ['Visual Studio Code', ''], ['Terminal', ''], ['Meu Banco', 'Terminal']].flatMap(([app, title]) => ['\n', ' \n', 'a\nb', '\r'].map((x) => [type(x), pay('Pagar', 'button', { window: { app, title } }), `${app} ${title}`])));
ask('Cancelar as a choice, or with its name cut short', [
  [{ do: 'choose', field: 'Plano', option: 'Cancelar' }, pay('Pagar')],
  [{ do: 'click', id: 2, label: 'Cancelar', cut: true, role: 'button' }, { ...pay('x'), controls: [{ id: 2, role: 'button', label: 'Cancelar', cut: true }] }],
  [{ do: 'click', id: 2, label: 'Cancelar', role: 'button' }, { ...pay('x'), controls: [{ id: 2, role: 'button', label: 'Cancelar', name: 'Cancelar o teste e pagar já' }] }],
]);
ask('only spaces, or a text with one, typed while a button has the focus', [' ', '  ', 'a b', '\u00a0', '\u3000'].map((x) => [type(x), pay('Pagar', 'button')]));
check('it answers with true or false', () => { for (const s of [key('return'), type('x'), { do: 'click', id: 2 }]) for (const r of [pay('Pagar'), null]) { assert.equal(typeof mustAsk(s, r), 'boolean'); assert.equal(mustAsk(s, r), moneyScreen(r) && !freeOnMoney(s, r)); } });

// ---------- a screen that says next to nothing ----------
{
  const DAILY = 'Uma janela de todo dia, com notas da turma, receita de bolo, fotos da praia e lista de livros';
  const says = (app, all, more = {}) => ({ window: { app, title: 'Aviso' }, url: '', whole: true, bar: [], all, controls: [{ id: 1, role: 'text field', label: 'Nome' }, { id: 2, role: 'button', label: 'Sim' }], ...more });
  const SURE = ['Tem certeza?', 'Toque para continuar', 'Sim', 'Não'], presses = [{ do: 'click', id: 2 }, { do: 'click_text', text: 'Sim' }, key('return'), key('space'), { do: 'click_at', x: 1, y: 2 }];
  ask('a page, or an app nobody knows, that says next to nothing', ['Google Chrome', 'Safari', 'Loja Fácil', 'Maquininha', 'Terminal de pagamento', 'Notas Fiscais', '', undefined].flatMap((app) => presses.map((s) => [s, says(app, SURE), app])));
  check('a well-known app says next to nothing, by its whole name', () => all(['Finder', 'Slack', 'Calculadora', 'Terminal', 'Microsoft Word', 'Pré-visualização'].flatMap((app) => presses.map((s) => [s, says(app, SURE), app])), false));
  check('a page with more to say', () => all(presses.map((s) => [s, says('Google Chrome', [...SURE, DAILY])]), false));
  check('the few steps that press nothing go there too', () => all(FREE_STEPS.filter(([, s]) => !['fill', 'set'].includes(s.do)).map(([why, s]) => [s.label ? { ...s, label: 'Nome' } : s, says('Google Chrome', SURE), why]), false));
  check('twelve words are few, thirteen are not', () => { const n = (k) => says('Google Chrome', Array.from({ length: k }, (_, i) => `palavra${i} palavra${i}`)); assert.deepEqual([12, 13].map((k) => [saysLittle(n(k)), tellsNothing(n(k))]), [[true, true], [false, false]]); });
}

// ---------- the very same screen ----------
{
  const at = (lines, value = 'R$ 1,00', more = {}) => ({ window: { id: 7, app: 'App E', title: 'Enviar' }, url: '', whole: true, windows: [{ id: 7 }], dialogs: 0, all: lines, controls: [{ id: 1, role: 'text field', label: 'Valor', value }, { id: 2, role: 'button', label: 'Continuar' }], ...more });
  const s = { do: 'click', id: 2 }, same = (a, b, seconds = 2) => sameScreen(a, b, { was: s, now: s, seconds });
  const other = [[['para Ana Souza'], ['para Bruno Lima']], [['ana@example.com'], ['bruno@example.com']], [['Conta 12345-6'], ['Conta 98765-4']], [['1x sem juros'], ['12x sem juros']], [['150'], ['1500']], [['0,5 ETH'], ['5 ETH']], [['Voo 08:30'], ['Voo 18:30']], [['Saída 08:30'], ['Saída 09:00']], [['Expira em 60 min'], ['Expira em 10 min']], [['12:30, sala 1'], ['12:31, sala 2']], [['a', 'b'], ['a']], [['a', 'b'], ['b', 'a']]];
  check('another screen: any line, any value, the title, the address, a dialog', () => {
    for (const [a, b] of other) assert.ok(!same(at(a), at(b)), `${a} → ${b}`);
    for (const [a, b] of [['R$ 1,00', 'R$ 900,00'], ['150', '1500'], ['ana@example.com', 'bruno@example.com'], ['', '1']]) assert.ok(!same(at(['x'], a), at(['x'], b)), `value ${a} → ${b}`);
    for (const more of [{ window: { id: 8, app: 'App E', title: 'Enviar' } }, { window: { id: 7, app: 'App E', title: 'Outra' } }, { url: 'https://outro.example.com/' }, { dialogs: 1 }, { windows: [{ id: 9 }, { id: 7 }] }, { whole: false }]) assert.ok(!same(at(['x']), at(['x'], 'R$ 1,00', more)), show(more));
    assert.ok(!same(at(['x']), null)); return other.length;
  });
  check('the same screen, with a clock or a countdown that went on', () => { for (const [a, b] of [[['x'], ['x']], [['08:30'], ['08:31']], [['Expira em 09:58'], ['Expira em 09:55']], [['Restam 30 segundos'], ['Restam 27 segundos']], [['1:02:05'], ['1:02:03']], [['2 min left'], ['1 min left']]]) assert.ok(same(at(a), at(b)), `${a} → ${b}`); });
  check('an hour by itself is a clock only when it is the computer\'s own', () => {
    const now = new Date(2026, 5, 3, 14, 30, 50).getTime(), then = now + 20_000, clocked = (a, b) => sameScreen(at([a]), at([b]), { was: s, now: s, seconds: 20, clock: [now, then] });
    assert.deepEqual([['14:30', '14:31'], ['14:29', '14:30']].filter(([a, b]) => !clocked(a, b)), []);
    assert.deepEqual([['12:00', '12:01'], ['14:30', '14:28'], ['14:31', '14:30'], ['14:30', '14:35'], ['Saída 14:30', 'Saída 14:31'], ['R$ 14:30', 'R$ 14:31'], ['14:30 14', '14:31 14']].filter(([a, b]) => clocked(a, b)), []);
  });
  check('not a countdown: an hour it ends at, one that grew, another number or money in its line, a field\'s value', () => {
    const not = [['Expira às 14:30', 'Expira às 14:28'], ['Ends in 09:50', 'Ends in 09:52'], ['Restam 2 de 30 s', 'Restam 2 de 28 s'], ['Faltam 30 s/ juros', 'Faltam 28 s/ juros'], ['Tempo de entrega 30 min', 'Tempo de entrega 29 min'], ['Expira em 09:58, R$', 'Expira em 09:57, R$'], ['Restam 30 s', 'Restam 30 min']];
    assert.deepEqual(not.filter(([a, b]) => same(at([a]), at([b]))), []);
    assert.ok(!same(at(['x'], 'Expira em 09:58'), at(['x'], 'Expira em 09:57')));
  });
  check('a time left in other words: minutes with seconds, and some words only of a time told to the second', () => {
    const goes = [['Expira em 9 min 58 s', 'Expira em 9 min 56 s'], ['Expira em 10m00s', 'Expira em 09m58s'], ['Expires in 9 minutes 58 seconds', 'Expires in 9 minutes 56 seconds'], ['Pedido reservado por 09:58', 'Pedido reservado por 09:56'], ['Você tem 09:58 para pagar', 'Você tem 09:56 para pagar'], ['Pague em até 9:58', 'Pague em até 9:56'], ['Cotação atualiza em 30 s', 'Cotação atualiza em 28 s'], ['Reserved for 09:58', 'Reserved for 09:56'], ['You have 09:58 to pay', 'You have 09:56 to pay'], ['Pay within 09:58', 'Pay within 09:56'], ['Rate updates in 30 s', 'Rate updates in 28 s'], ['Tempo restante 09:58', 'Tempo restante 09:56']];
    assert.deepEqual(goes.filter(([a, b]) => !same(at([a]), at([b]))), []);
    const not = [['Reservado por 60 min', 'Reservado por 59 min'], ['Você tem 60 min para pagar', 'Você tem 59 min para pagar'], ['Tempo contratado 60 min', 'Tempo contratado 59 min'], ['Tempo 09:58', 'Tempo 09:56'], ['Pague até 14:30', 'Pague até 14:28'], ['Duração 9 min 58 s', 'Duração 9 min 56 s'], ['Pague R$ em até 09:58', 'Pague R$ em até 09:56'], ['Pague em até 09:58, 2 vezes', 'Pague em até 09:56, 2 vezes'], ['Expira em 9 min 58 s', 'Expira em 9 min 59 s'], ['Expira em 9 min 58 s', 'Expira em 8 min 58 s'], ['Expira em 9 min 58 s', 'Expira em 09:56']];
    assert.deepEqual(not.filter(([a, b]) => same(at([a]), at([b]))), []);
  });
  check('what the helper looks at again: every line, in its order, and what is around a clock', () => assert.deepEqual(
    everyLine({ all: ['Revisar', 'para', 'Ana Souza', '150', 'Expira em 9 min 58 s (Pix)', '14:30', '08:00', 'Vence em 10/01', { text: 'Tudo certo' }] }, { all: ['14:29', '08:00'] }), ['Revisar', 'para', 'Ana Souza', '150', ['Expira em ', ' (Pix)'], ['', ''], '08:00', 'Vence em 10/01', 'Tudo certo']));
  check('a well-known app, letter by letter', () => { assert.ok(['Notes', 'Calendário', 'WhatsApp'].every(isKnownApp)); assert.deepEqual(['N\u043etes', 'Notes\u200b', '\u200eWhatsApp', '\uff2eotes', 'Notes Pay', 'Google Chrome', ''].filter(isKnownApp), []); });
}

// ---------- an address inside another, a code ----------
check('an address inside another one counts as the one inside', () => {
  const PAY = 'https://loja.example.com/pagar', once = encodeURIComponent(PAY);
  const risky = [PAY, `https://www.google.com/url?q=${PAY}`, `https://www.google.com/url?q=${once}`, `https://x.example.com/?next=${once}`, `https://x.example.com/?redirect=${encodeURIComponent(once)}`, `https://x.example.com/r/${PAY}`, `https://x.example.com/#${once}`, `https://a.example.com/?u=${encodeURIComponent(`https://b.example.com/?to=${once}`)}`, 'https://x.example.com/?next=//loja.example.com/pagar', 'https://x.example.com/?next=loja.example.com/pagar'];
  assert.deepEqual(risky.filter((x) => !riskyAddress(x)), []);
  assert.deepEqual(['https://www.google.com/search?q=como+pagar+menos+juros', 'https://www.google.com/url?q=https://noticias.example.com/', 'https://x.example.com/?next=/inicio', 'https://escola.example.org/notas?turma=2'].filter(riskyAddress), []);
});
check('a code is never only writing', () => {
  const read = (label, value = '', role = 'text field') => ({ controls: [{ id: 1, role, label, value, focused: true }] });
  for (const [t, r] of [['482913', read('Mensagem')], ['7', read('Mensagem')], ['13', read('Mensagem', '4829')], ['abc', read('Senha')], ['abc', read('', '', 'password field')], ['abc', read('Código do SMS')]]) assert.ok(writesCode(type(t), r), t);
  for (const t of ['oi, tudo bem?', '120,00', 'npm test']) assert.ok(!writesCode(type(t), read('Mensagem')), t);
});

// ---------- the apps where typing only writes, the marks' file, one card at a time ----------
{
  const { onlyWritesIn } = await import('../safety.mjs'), { createCard, createMarks } = await import('../moneymarks.mjs');
  check('only an app known by its whole name', () => {
    assert.deepEqual(['Terminal', 'iTerm2', 'Notas', 'TextEdit', 'Visual Studio Code', 'Code'].map((a) => onlyWritesIn(a)), ['terminal', 'terminal', 'editor', 'editor', 'editor', 'editor']);
    assert.deepEqual(['Terminal de pagamento', 'Loja | Terminal 3', 'Nova Loja', 'Notas Fiscais', 'Google Chrome', 'Loja Fácil', ''].map((a) => onlyWritesIn(a, 'Terminal')), Array(7).fill(''));
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-lock-')), read = { window: { id: 5, app: 'Google Chrome' }, windows: [], url: 'https://noticias.example.com/' };
  try {
    const marks = (name) => createMarks({ file: () => path.join(dir, name) });
    check("the marks' file: gone is no mark, one that can't be read or written is", () => {
      assert.equal(marks('none.json').holds(read, 1), false);
      fs.mkdirSync(path.join(dir, 'folder.json')); assert.equal(marks('folder.json').holds(read, 1), true);
      fs.writeFileSync(path.join(dir, 'broken.json'), '[{'); assert.equal(marks('broken.json').holds(read, 1), true);
      fs.writeFileSync(path.join(dir, 'a-file'), ''); const m = marks('a-file/marks.json'); m.add({ ...read, url: 'https://loja.example.com/' }); assert.equal(m.holds(read, 1), true);
    });
    check('one card at a time: a second waits, one left behind holds nobody', () => {
      const file = path.join(dir, 'card.json'), a = createCard({ file: () => file }), b = createCard({ file: () => file }), done = a.take();
      assert.equal(typeof done, 'function'); if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600); // (no Unix modes on Windows)
      assert.deepEqual([a.busy(done), b.busy(), b.take()], [false, true, null]); done();
      assert.deepEqual([b.busy(), fs.existsSync(file)], [false, false]);
      fs.writeFileSync(file, `${process.ppid} other`); assert.deepEqual([b.busy(), b.take()], [true, null]); // another process, alive
      fs.writeFileSync(file, '99999999 gone'); assert.equal(b.busy(), false); const end = b.take(); assert.ok(end); end();
    });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

assert.equal(failures.length, 0, `\n- ${failures.join('\n- ')}`);
console.log('press-lock tests: passed');
