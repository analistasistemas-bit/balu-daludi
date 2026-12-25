// Clicking "Move to Trash" or "Empty Trash" waits for a yes on the card, however act_in_app gets to the button: its words, its id, a
// menu's option, a key on the focused button, or words read off the pixels. End to end: the real sidecar, a scripted
// model and a stand-in for the hands helper, with Skip Allow prompts on and off. No network, no real screen.
// Run: JARVIS_LANG=en node test/trash-click.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isAsk, isDone, killAll, ready, scriptedModel, sidecar } from './scriptedmodel.mjs';
import { wholeRead } from './wholeread.mjs';

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-trash-')));
process.on('exit', () => { killAll(); fs.rmSync(TMP, { recursive: true, force: true }); });

const long = `Mover “${'relatório final '.repeat(15)}.pdf” para o Lixo`, cut = [...long].slice(0, 80).join(''), putCut = [...long.replace('Mover', 'Colocar')].slice(0, 80).join('');
// The window's controls: ids 1, 2, 3… (a label is cut at 80 characters, as the real helper does).
const LABELS = ['Mover para o Lixo', 'Move “foto.png” to Trash', cut, 'Abrir Lixo', 'Mover da Lixeira para Documentos', 'Limpar histórico', 'Subscribe', 'Substituir', 'Salvar',
  'Limpar a Lixeira', 'Empty Recycle Bin'];
const id = (label) => LABELS.indexOf(label) + 1;
const log = path.join(TMP, 'hands.jsonl'), file = path.join(TMP, 'hands.mjs');
fs.writeFileSync(file, `import fs from 'node:fs'; const a = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(a) + '\\n');
const window = { id: 7, app: 'Fotos', title: 'Viagem', bounds: [0, 0, 800, 600] };
const controls = ${JSON.stringify(LABELS)}.map((label, i) => ({ id: i + 1, role: 'button', label, bounds: [10, 10 + 30 * i, 180, 24] }));
let o = { ok: true, window };
if (a[0] === 'ui') o = { ok: true, window, controls, texts: [] };
if (a[0] === 'windows') o = { ok: true, windows: [{ ...window, frontApp: true }] };
if (a[0] === 'front') o = { ok: true, app: window.app, title: window.title };
if (a[0] === 'ocr-find') o = { ok: true, matches: a[2] === 'Lixo' ? [{ text: 'Mover para o Lixo', bounds: [100, 100, 80, 20] }] : [] };
if (a[0] === 'act') {
  const { steps } = JSON.parse(a[1]), k = steps.findIndex((s) => s.do === 'click_text' && s.text === 'Lixo');
  o = k >= 0 ? { ok: false, error: 'Step ' + (k + 1) + ': no visible text "Lixo" in Fotos. Check the exact words with a screenshot or read_window.', done: [] } : { ok: true, done: steps.map((s) => s.do), window, controls, texts: [] };
}
const wholeRead = ${wholeRead};
if (a[2] === 'all') o.controls = controls.filter((c) => c.label !== 'Subscribe'); // a page about money: any press would ask there
console.log(JSON.stringify(wholeRead(a, o)));
`);
// The clicks that ran: every plan the helper was given, less the one whose words it didn't find.
const plans = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((c) => c[0] === 'act').map((c) => JSON.parse(c[1]).steps) : []).filter((s) => !s.some((x) => x.text === 'Lixo'));

const byId = (label) => [{ do: 'click', id: id(label) }];
// [what, the steps, the card's kind, its target]
const ASKS = [
  ['by its words', [{ do: 'click_text', text: 'Mover para o Lixo' }], 'delete', 'Mover para o Lixo'],
  ['by its words, in English', [{ do: 'click_text', text: 'Move to Bin' }], 'delete', 'Move to Bin'],
  ['a long file name', [{ do: 'click_text', text: long }], 'delete', long],
  ['by its id', byId('Move “foto.png” to Trash'), 'delete', 'Move “foto.png” to Trash'],
  ['by its id, its label cut short', byId(cut), 'delete', cut],
  ['a menu option', [{ do: 'choose', field: 'Ações', option: 'Mover para a Lixeira' }], 'delete', 'Mover para a Lixeira'],
  ['a key on the focused button', [{ do: 'focus', id: id('Mover para o Lixo') }, { do: 'key', key: 'space' }], 'delete', 'Mover para o Lixo'],
  ['read off the pixels', [{ do: 'click_text', text: 'Lixo' }], 'delete', 'Mover para o Lixo'],
  ['empty the Bin', [{ do: 'click_text', text: 'Empty Bin' }], 'delete', 'Empty Bin'],
  ['empty the Trash', [{ do: 'click_text', text: 'Empty the Trash' }], 'delete', 'Empty the Trash'],
  ['empty the Recycle Bin, by its id', byId('Empty Recycle Bin'), 'delete', 'Empty Recycle Bin'],
  ['clear the Trash', [{ do: 'click_text', text: 'Clear Trash' }], 'delete', 'Clear Trash'],
  ['empty the Trash, in Portuguese', [{ do: 'click_text', text: 'Limpar o Lixo' }], 'delete', 'Limpar o Lixo'],
  ['empty the Trash, in Portuguese, by its id', byId('Limpar a Lixeira'), 'delete', 'Limpar a Lixeira'],
  ['empty the Trash, a menu option', [{ do: 'choose', field: 'Ações', option: 'Limpar lixeira' }], 'delete', 'Limpar lixeira'],
  ['clear a conversation', [{ do: 'click_text', text: 'Limpar conversa' }], 'delete', 'Limpar conversa'],
  ['clear browsing data', [{ do: 'click_text', text: 'Clear browsing data' }], 'delete', 'Clear browsing data'],
  ['throw away', [{ do: 'click_text', text: 'Jogar fora' }], 'delete', 'Jogar fora'],
  ['leave a channel', [{ do: 'click_text', text: 'Leave channel' }], 'other', 'Leave channel'],
  ['a free trial', [{ do: 'click_text', text: 'Iniciar teste grátis' }], 'pay', 'Iniciar teste grátis'],
  ['a trial of some days', [{ do: 'click_text', text: 'Start 7-day free trial' }], 'pay', 'Start 7-day free trial'],
  ['a free evaluation', [{ do: 'click_text', text: 'Iniciar avaliação gratuita' }], 'pay', 'Iniciar avaliação gratuita'],
  ['subscribe now', [{ do: 'click_text', text: 'Assine agora' }], 'pay', 'Assine agora'],
  ['clear browser data', [{ do: 'click_text', text: 'Clear browser data' }], 'delete', 'Clear browser data'],
  ['empty the deleted items', [{ do: 'click_text', text: 'Limpar Excluídos' }], 'delete', 'Limpar Excluídos'],
  ['move to the deleted items', [{ do: 'click_text', text: 'Mover para Eliminados' }], 'delete', 'Mover para Eliminados'],
  ['donate', [{ do: 'click_text', text: 'Donate' }], 'pay', 'Donate'],
  ['upgrade, on its own', [{ do: 'click_text', text: 'Upgrade' }], 'pay', 'Upgrade'],
  ['renew, on its own', [{ do: 'click_text', text: 'Renovar…' }], 'pay', 'Renovar…'],
  ['a free evaluation, by its other names', [{ do: 'click_text', text: 'Começar avaliação grátis' }], 'pay', 'Começar avaliação grátis'],
  ['empty the deleted items, by their other name', [{ do: 'click_text', text: 'Limpar Eliminados' }], 'delete', 'Limpar Eliminados'],
  ['move to the Trash in Spanish', [{ do: 'click_text', text: 'Mover a la papelera' }], 'delete', 'Mover a la papelera'],
  ['empty the Trash in Spanish', [{ do: 'click_text', text: 'Vaciar papelera' }], 'delete', 'Vaciar papelera'],
  ['move to the Trash in German', [{ do: 'click_text', text: 'In den Papierkorb legen' }], 'delete', 'In den Papierkorb legen'],
  ['put in the Trash, cut short', [{ do: 'click_text', text: putCut }], 'delete', putCut],
  ['clear all the history', [{ do: 'click_text', text: 'Clear all history' }], 'delete', 'Clear all history'],
  ['clear history', byId('Limpar histórico'), 'delete', 'Limpar histórico'],
  ['subscribe', byId('Subscribe'), 'pay', 'Subscribe'],
  ['replace', byId('Substituir'), 'other', 'Substituir'],
];
const DIRECT = ['Abrir Lixo', 'Mover da Lixeira para Documentos', 'Salvar'];
const DIRECT_TEXT = ['Open Trash', 'Lixeira', 'Empty folder', 'Limpar filtros', 'Clear filters', 'Donations', 'Exit full screen', 'Teste grátis', 'Excluídos', 'Clear browser',
  'Upgrade available', 'Quero renovar', 'Clear all filters', 'Clear all my notifications', 'Clear chat filters', 'Auto-renew subscription', 'Jogar fora de casa'];

const model = await scriptedModel(), failures = [];
try {
  for (const skipAllow of [true, false]) {
    const s = await sidecar({ settings: { allowActions: true, skipAllow }, prefix: 'jarvis-trash-e2e-', env: { JARVIS_HANDS: file } });
    await ready(s, model.baseUrl);
    let k = 0;
    const turn = async (what, steps, answer) => {
      // Ids come from a read of the window in the same request.
      const read = steps.some((x) => x.id != null), marker = `t${skipAllow}${++k}`, act = read ? `${marker}>` : marker, from = s.out.length, before = plans().length;
      if (read) model.queue(marker, 'read_window', {});
      model.queue(act, 'act_in_app', { target: 'front', steps });
      s.send({ type: 'voice', text: `please [[${marker}]]` });
      const first = await s.next((m) => isAsk(m) || isDone(m), `${what} asking or finishing`, from, 30000);
      const ask = isAsk(first) ? first.msg : null, early = plans().length - before;
      if (ask) {
        s.send({ type: 'answer', id: ask.id, text: answer, via: 'click', from: 'overlay', nonce: ask.review?.nonce });
        await s.next(isDone, `the reply after ${what}`, from, 30000);
      }
      return { review: ask?.review, early, ran: plans().slice(before), result: model.resultFor(act) ?? '' };
    };
    const check = async (what, fn) => { const name = `Skip Allow ${skipAllow ? 'on' : 'off'}: ${what}`; try { await fn(); console.log(`${name} ok`); } catch (e) { failures.push(`${name}: ${e.message}`); } };
    for (const [what, steps, kind, target] of ASKS) {
      await check(what, async () => {
        const no = await turn(what, steps, null);
        assert.ok(no.review, `no card, ${no.ran.length} plan(s) ran`);
        assert.deepEqual([no.review.kind, no.review.target], [kind, target]);
        assert.equal(no.early, 0, 'nothing ran before the answer');
        assert.equal(no.ran.length, 0, 'a no never clicks');
        assert.match(no.result, /said no/);
      });
    }
    await check('a yes clicks once', async () => {
      const yes = await turn('yes', [{ do: 'click_text', text: 'Mover para o Lixo' }], 'yes');
      assert.ok(yes.review);
      assert.equal(yes.early, 0);
      assert.deepEqual(yes.ran, [[{ do: 'click_text', text: 'Mover para o Lixo', confirmed: true }]]);
    });
    for (const label of [...DIRECT, ...DIRECT_TEXT]) {
      await check(`"${label}" goes ahead`, async () => {
        for (const steps of [[{ do: 'click_text', text: label }], ...(DIRECT.includes(label) ? [byId(label)] : [])]) {
          const r = await turn(label, steps, null);
          assert.equal(r.review, undefined, 'no card');
          assert.equal(r.ran.length, 1);
        }
      });
    }
    s.child.kill();
  }
} finally { killAll(); model.close(); }
assert.equal(failures.length, 0, `\n- ${failures.join('\n- ')}`);
console.log('trash-click tests: passed');
process.exit(0);
