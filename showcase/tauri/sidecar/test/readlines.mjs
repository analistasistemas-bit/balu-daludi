// The one reader for the stand-ins of the hands helper (not a test itself): the lines of a window as the Mac's own gives them in
// `ui <target> all` (readWhole, wholeTexts and optionMark in main.swift). whole-read-swift.test.mjs runs VECTORS through both.
/** texts: the window's, in order; controls: [{ role, value, label, placeholder }]. → every line, repeated ones too. (Written into other scripts: it uses nothing outside itself.) */
export function readLines(texts = [], controls = []) {
  const space = '[\\t-\\r \\u0085\\u00a0\\u1680\\u2000-\\u200b\\u2028\\u2029\\u202f\\u205f\\u3000]+', edges = new RegExp(`^${space}|${space}$`, 'g'); // (what Swift trims)
  const valueOf = ({ role = '', value }) => {
    const number = value !== '' && Number.isInteger(Number(value ?? NaN));
    if (/password/i.test(role)) return null; // (never asked for)
    if (/^(?:checkbox|radio|radio button|switch)$/i.test(role) && number) return ['○', '◉'][Number(value)] ?? '◐';
    return /^(?:slider|stepper|disclosure)$/i.test(role) ? null : value; // (theirs is a number, which is no line)
  };
  return [...texts, ...controls.flatMap((c) => [valueOf(c), c.label, c.placeholder])].filter((x) => typeof x === 'string').map((x) => x.replace(edges, '')).filter(Boolean);
}

const BILL = ['Fatura', 'R$ 900,00', 'Mínimo', 'R$ 90,00', 'Você vai pagar'], button = { role: 'button', label: 'Continuar' };
const options = (role, ...values) => values.map((value, i) => ({ role, value, label: `Opção ${i + 1}` }));
/** Windows for both readers: { what, texts, controls }. */
export const VECTORS = [
  { what: 'the least of a bill', texts: [...BILL, 'R$ 90,00'], controls: [button] },
  { what: 'all of it', texts: [...BILL, 'R$ 900,00'], controls: [button] },
  { what: 'the same words three times, one a button', texts: ['Continuar', 'Continuar'], controls: [button] },
  { what: 'space around, nothing and only space', texts: ['  R$ 10 ', '', ' \n\t', '\u00a0R$ 10\u200b', '\u0085\u2028Total\u3000', 'a  b'], controls: [{ role: 'button', label: ' ' }, { role: 'link', label: '\u00a0Ajuda ' }] },
  { what: 'checkboxes: off, on, mixed, no value', texts: ['Seguro'], controls: [...options('checkbox', '0', '1', '2', undefined), { role: 'checkbox', value: '1' }] },
  { what: 'radio buttons, by both names', texts: [], controls: [...options('radio', '1', '0'), ...options('radio button', '0', '1')] },
  { what: 'a switch, and numbers as numbers', texts: ['Renovar'], controls: [...options('switch', '1', '0'), ...options('checkbox', 0, 1)] },
  { what: 'an option whose value is a word', texts: [], controls: options('radio', 'ligado') },
  { what: "a password's name, never its value", texts: ['Entrar'], controls: [{ role: 'password field', value: '1234', label: 'Senha', placeholder: 'Sua senha' }] },
  { what: "a field's value, name and hint", texts: ['Pix'], controls: [{ role: 'text field', value: 'R$ 5,00', label: 'Valor', placeholder: 'R$ 0,00' }, { role: 'text field', value: '482', label: 'Sala' }, { role: 'dropdown', value: '3x', label: 'Parcelas' }] },
  { what: "a slider's number is no line", texts: ['Volume'], controls: [{ role: 'slider', value: '1', label: 'Volume' }, { role: 'stepper', value: '2', label: 'Quantidade' }, { role: 'disclosure', value: '1', label: 'Detalhes' }] },
  { what: 'nothing at all', texts: [], controls: [] },
];
