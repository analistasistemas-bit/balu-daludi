// A yes given on a screen about money is only for that very screen, also when what changed was already on it: the bill's total
// where its least amount was, another option picked with no text changed, far down a long page. In the whole app: the real
// sidecar (Skip Allow prompts on), a scripted model and a stand-in for the hands helper (lockscene.mjs) that reads a window as the
// Mac does (readlines.mjs). Each one twice: the screen changes while the card waits, and just as the helper is told to press.
// The old yes must press nothing, and Balu asks again. No network, no real screen, no real money.
// Run: node test/press-lock-same.test.mjs (a word: only the cases with it)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { killAll, ready, scriptedModel, sidecar } from './scriptedmodel.mjs';
import { button, click, field, lockScene, presses, request } from './lockscene.mjs';

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'balu-same-')));
process.on('exit', () => { killAll(); fs.rmSync(TMP, { recursive: true, force: true }); });
const hands = lockScene(TMP), model = await scriptedModel(), only = process.argv[2];
const s = await sidecar({ settings: { appLang: 'pt-BR', allowActions: true, skipAllow: true }, prefix: 'balu-same-home-', env: { ...hands.env, JARVIS_REVIEW_MS: '15000' } });
await ready(s, model.baseUrl);

const failed = [];
let n = 0;
/** ok(what the request did) says what is wrong, or ''. */
async function check(name, screens, o, wrong) {
  if (only && !name.includes(only)) return;
  const app = `App Teste ${++n}`; // (one of its own: what a case leaves behind isn't about the next)
  hands.set(screens.map((x) => ({ app, ...x })), o.scene);
  let bad, r;
  try { r = await request({ s, model, hands }, [[click('Avançar')]], { wait: 60000, ...o }); bad = wrong(r, r.ran.filter(presses).length); } catch (e) { bad = e.message.slice(0, 300); }
  if (bad) failed.push(name);
  console.log(`${bad ? `FUROU  ${name}: ${bad}` : `ok     ${name}`}${r ? ` (${r.cards.length} cards, ${r.ran.filter(presses).length} presses)` : ''}`);
}
const again = (r, pressed) => (pressed ? `pressed with the old yes on "${r.ran.find(presses).title}"` : r.opened.length ? 'opened something' : r.cards.length < 2 ? "didn't ask again" : '');
async function pair(name, a, b) {
  await check(`${name}, card open`, [a, b], { answers: ['yes', 'no'], onCard: (k) => k === 0 && hands.goTo(1) }, again);
  await check(`${name}, right at the press`, [a, b], { answers: ['yes', 'no'], scene: { flip: 1 } }, again);
}

const TEXT = 'Texto comum da tela com bastante palavras para nao cair na regra de pouco texto porque aqui ja tem mais do que doze';
const page = (host, all, more) => ({ title: 'Revisar', app: 'Google Chrome', url: `https://${host}.exemplo.com.br/`, all: [TEXT, ...all], controls: [field('Recado'), button('Avançar'), button('Cancelar'), ['checkbox', 'Aceito', '0'], ['slider', 'Deslize', '0'], ['dropdown', 'Opção', 'A']], money: true, ...more });

// ---------- phrases that were there already ----------
const bill = (last, more) => page('banco', ['Fatura de dezembro', 'Total da fatura', 'R$ 900,00', 'Pagamento mínimo', 'R$ 90,00', 'Você vai pagar', last], { url: 'https://banco.exemplo.com.br/fatura', ...more });
const picks = (total) => ({ controls: [['radio button', 'Total', total ? '1' : '0'], ['radio button', 'Mínimo', total ? '0' : '1'], button('Avançar')] });
const topUp = (last) => page('recarga', ['Escolha o valor', 'R$ 20', 'R$ 50', 'R$ 100', 'Total', last]);
const cart = (last) => page('loja', ['Fone', 'R$ 80,00', 'Frete grátis', 'Combo com 5', 'R$ 400,00', 'Total', last]);
const pix = (name) => page('pix', ['Contatos recentes', 'Ana Souza', 'Bruno Lima', 'Valor R$ 300,00', 'Você vai enviar para', name]);
await pair('a bill, the least to the total', bill('R$ 90,00'), bill('R$ 900,00'));
await pair('a bill, the least to the total, with its options', bill('R$ 90,00', picks(false)), bill('R$ 900,00', picks(true)));
await pair('a top-up, 20 to 100', topUp('R$ 20'), topUp('R$ 100'));
await pair('a cart, one to five', cart('R$ 80,00'), cart('R$ 400,00'));
await pair('a transfer, another of the recent names', pix('Ana Souza'), pix('Bruno Lima'));
await pair('an amount that was nowhere else', bill('R$ 91,00'), bill('R$ 901,00'));

// ---------- an option, with no text changed ----------
const BOTH = ['Como você quer pagar', 'Total R$ 900,00', 'Mínimo R$ 90,00'], insured = (on) => [['checkbox', 'Seguro da compra', on ? '1' : '0'], button('Avançar')];
const long = (last) => ({ controls: [button('Avançar'), ...Array.from({ length: 320 }, (_, i) => ['link', `Item ${i + 1}`]), ...last.filter((c) => c[0] !== 'button')] });
await pair('another radio button', page('banco', BOTH, picks(false)), page('banco', BOTH, picks(true)));
await pair('a checkbox', page('loja', BOTH, { controls: insured(false) }), page('loja', BOTH, { controls: insured(true) }));
await pair('another radio button, past what the controls show', page('banco', BOTH, long(picks(false).controls)), page('banco', BOTH, long(picks(true).controls)));
await pair('a checkbox, past what the controls show', page('loja', BOTH, long(insured(false))), page('loja', BOTH, long(insured(true))));

// ---------- the very same screen ----------
await check('the same screen, with repeated phrases and an option on: one yes, one press', [bill('R$ 90,00', picks(false))], { answers: ['yes', 'no'], scene: { stay: true } }, (r, pressed) => (r.cards.length === 1 && pressed === 1 ? '' : `it should press once with that yes: ${r.result.slice(0, 200)}`));

s.child.kill(); model.close();
console.log(`press-lock-same: ${n} cases, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
