// Names too common to ask every time (safety.mjs maybeRisky) wait for a yes where they publish or pay: "Comentar",
// "Comment" and "Tuitar" with a text on the screen; "Confirmar", "Confirm", "Aprovar", "Liquidar" and "Amortizar" on a page
// about money, or one that can't be read. Whichever way the plan presses them, in a browser and in an app. Elsewhere they
// go straight on (a click by its place always asks: secrev-tools.test.mjs). End to end: the real sidecar, a scripted model
// and a stand-in for the hands helper. No network, no real screen, no real money. Run: node test/maybe-click.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as safety from '../safety.mjs';
import { changes } from '../flows.mjs';
import { isAsk, isDone, killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-maybe-')));
process.on('exit', () => { killAll(); fs.rmSync(TMP, { recursive: true, force: true }); });
const failures = [];
const check = async (what, fn) => { try { await fn(); console.log(`${what} ok`); } catch (e) { failures.push(`${what}: ${e.message}`); console.log(`${what} FAILED: ${e.message}`); } };

const POST = ['Comentar', 'Comment', 'Tuitar'], SETTLE = ['Confirmar', 'Confirm', 'Aprovar', 'Liquidar', 'Amortizar'];
await check('the names', () => {
  for (const x of [...POST, ...SETTLE]) for (const y of [x, x.toUpperCase(), ` ${x}… `, `✓ ${x}`, `${x[0]}\u200b${x.slice(1)}`]) {
    assert.equal(safety.maybeRisky?.(y), POST.includes(x) ? 'post' : 'money', y);
    assert.ok(!safety.isRiskyClick(y), `${y}: by its name alone it doesn't ask`);
  }
  assert.equal(safety.maybeRisky('Confirmar R$ 120,00'), 'money');
  for (const x of ['Pix', 'Continuar', 'Continue', 'Confirmar e-mail', 'Comentários', 'Comments', 'Confirmação', 'Aprovados', 'OK', '']) assert.equal(safety.maybeRisky(x), '', x);
  for (const x of ['Pagar com Pix', 'Pagamento', 'Transferência', 'transferência'.normalize('NFD'), 'R$ 10', '$5', '5 €', 'Payment']) assert.ok(safety.aboutMoney(x), x);
  for (const x of ['Apagar', 'Pixels', 'Confirmar presença', '']) assert.ok(!safety.aboutMoney(x), x);
});
await check('a flow says that these change something', () => { for (const x of [...POST, ...SETTLE]) assert.ok(changes({ text: x, change: false }), x); });

// The scene: { app, title, texts (null: the window can't be read), buttons, value (what the field has), on (the button with
// the focus), dialog, front (opens after the first act) }.
const file = path.join(TMP, 'hands.mjs');
fs.writeFileSync(file, `import fs from 'node:fs'; const a = process.argv.slice(2);
fs.appendFileSync(process.env.SCENE + 'l', JSON.stringify(a) + '\\n');
const s = JSON.parse(fs.readFileSync(process.env.SCENE, 'utf8')), window = { id: 7, app: s.app, title: s.title, bounds: [0, 0, 800, 600] };
const controls = [{ id: 1, role: 'text area', label: s.field ?? 'Escreva aqui', bounds: [300, 40, 400, 60], ...(s.value ? { value: s.value } : {}), ...(s.on ? {} : { focused: true }) },
  ...s.buttons.map((label, i) => ({ id: i + 2, role: 'button', label, bounds: [10, 10 + 20 * i, 180, 18], ...(s.on === label ? { focused: true } : {}) }))];
let o = { ok: true, window };
if (a[0] === 'ui') o = s.texts || a[2] === 'controls' ? { ok: true, window, controls, ...(a[2] === 'controls' ? {} : { texts: s.texts, elsewhere: [] }) } : { ok: false, error: 'No.' };
if (a[0] === 'find-text') o = { ok: true, window, matches: [] };
if (a[0] === 'windows') o = { ok: true, windows: [{ ...window, frontApp: true }] };
if (a[0] === 'front') o = { ok: true, app: s.app, title: s.title };
if (a[0] === 'dialog') o = { ok: true, dialog: s.dialog ?? null };
if (a[0] === 'act') o = { ok: true, done: JSON.parse(a[1]).steps.map((x) => x.do), window, controls, texts: s.texts ?? [] };
console.log(JSON.stringify(o)); process.exit(o.ok ? 0 : 1);
`);

const model = await scriptedModel();
let n = 0;
async function part(where, app) {
  const scene = path.join(TMP, `${where}.json`), log = `${scene}l`;
  fs.writeFileSync(scene, '{}'); fs.writeFileSync(log, '');
  const s = await sidecar({ settings: { appLang: 'pt-BR', allowActions: true, skipAllow: where === 'app' }, prefix: 'jarvis-maybe-home-', env: { JARVIS_HANDS: file, SCENE: scene } });
  await ready(s, model.baseUrl);
  const acts = () => fs.readFileSync(log, 'utf8').trim().split('\n').filter((l) => l.startsWith('["act"')).flatMap((l) => JSON.parse(JSON.parse(l)[1]).steps);
  // One request: the plan's calls, one after the other; gives the cards and what ran.
  const request = async (sc, steps, answer = null, read = false) => {
    fs.writeFileSync(scene, JSON.stringify({ app, texts: ['Bem-vindo'], title: 'Cadastro', ...sc }));
    const m = `m${where}${++n}`, from = s.out.length, was = acts().length, cards = [];
    let last;
    // (read: read_window in the same request, first. "m>" is the call after m's result.)
    const plan = read ? `${m}>` : m;
    if (read) model.queue(m, 'read_window', { target: app });
    model.queue(plan, 'act_in_app', { target: app, steps });
    s.send({ type: 'voice', text: `please [[${m}]]` });
    for (let seen = from; ;) {
      const x = await s.next((y) => isAsk(y) || isDone(y), `${m} asking or finishing`, seen, 30000);
      if (isDone(x)) break;
      seen = s.out.indexOf(x) + 1;
      // (Asked again: a card can't be answered too soon after the hands moved.)
      if (last === x.msg.id) await settle(100); else cards.push(x.msg.review);
      last = x.msg.id;
      s.send({ type: 'answer', id: x.msg.id, text: answer, via: 'click', from: 'overlay', nonce: x.msg.review?.nonce });
    }
    return { cards, ran: acts().slice(was), result: String(model.resultFor(plan) ?? '') };
  };
  const asks = async (sc, steps, name, read) => {
    const no = await request(sc, structuredClone(steps), null, read);
    assert.equal(no.cards.length, 1, `one card: ${no.result}`);
    if (name) assert.ok(no.cards[0].action.includes(name), no.cards[0].action);
    assert.ok(!no.ran.some((x) => /click|key/.test(x.do) && x.key !== 'end' && x.key !== 'cmd+right'), `nothing pressed: ${JSON.stringify(no.ran)}`);
    return no;
  };
  const goes = async (sc, steps, read) => {
    const r = await request(sc, steps, null, read);
    assert.deepEqual([r.cards, r.ran.length], [[], steps.length], r.result);
  };
  const click = (text) => ({ do: 'click_text', text }), key = (k) => ({ do: 'key', key: k }), it = (what, fn) => check(`${where}: ${what}`, fn);
  const all = [...SETTLE, ...POST, 'Continuar', 'Pix'];
  const PAY = { title: 'Meu Banco', texts: ['Total R$ 120,00'], buttons: all }, PLAIN = { buttons: all.slice(0, -1) }, WRITTEN = { title: 'Notícias', buttons: all.slice(0, -1), value: 'Texto que eu escrevi' };

  for (const name of SETTLE) await it(`${name}: asks where there is money, not elsewhere`, async () => {
    await asks(PAY, [click(name)], name);
    await asks({ ...PAY, texts: null }, [click(name)], name);
    await goes(PLAIN, [click(name)]);
    const yes = await request(PAY, [click(name)], 'yes');
    assert.deepEqual([yes.cards.length, yes.ran.map((x) => x.text)], [1, [name]], yes.result);
  });
  for (const name of POST) await it(`${name}: asks with a text on the screen, not without`, async () => {
    const card = (await asks(WRITTEN, [click(name)], name)).cards[0];
    assert.equal(card.text, 'Texto que eu escrevi');
    assert.equal((await asks(PLAIN, [{ do: 'type', text: 'Gostei muito' }, click(name)], name)).cards[0].text, 'Gostei muito');
    await asks({ ...PLAIN, texts: null }, [click(name)], name);
    await goes(PLAIN, [click(name)]);
    await goes({ ...PLAIN, field: 'Pesquisar', value: 'gatos' }, [click(name)]);
  });
  await it('money in the title, a field, a button or what is typed', async () => {
    await asks({ ...PLAIN, title: 'Pagar com Pix' }, [click('Confirmar')]);
    await asks({ ...PLAIN, value: 'R$ 50' }, [click('Confirmar')]);
    await asks({ buttons: ['Confirmar', 'Escolher transferência'] }, [click('Confirmar')]);
    await asks(PLAIN, [{ do: 'type', text: 'R$ 50' }, click('Confirmar')]);
    await asks({ buttons: ['Confirmar R$ 120,00'] }, [click('Confirmar')]);
    await asks({ buttons: ['Confirmar R$ 120,00'] }, [click('R$ 120,00')], 'Confirmar', true);
  });
  await it('a page cut short, with no text, or a button that is not in what was read', async () => {
    for (const texts of [[], ['Bem-vindo', '…(40 more lines further down this screen; read_window shows them all)']]) await asks({ ...PLAIN, texts }, [click('Confirmar')]);
    await asks({ buttons: ['Pix'] }, [click('Confirmar')]);
  });
  await it('Pix and Continuar only open the next screen', async () => { for (const x of ['Pix', 'Continuar']) await goes(PAY, [click(x)]); });

  const id = (name) => all.indexOf(name) + 2;
  for (const [name, scene] of [['Confirmar', PAY], ['Comentar', WRITTEN]]) {
    await it(`${name}, by its id`, async () => {
      await asks(scene, [{ do: 'click', id: id(name) }], name, true);
      await goes(PLAIN, [{ do: 'click', id: id(name) }], true);
      await asks(scene, [{ do: 'click', id: 1 }, { do: 'type', text: 'oi' }, { do: 'click', id: id(name) }], name, true);
    });
    await it(`${name} with the focus: Return, Space, a space typed`, async () => {
      for (const read of [false, true]) for (const step of [key('return'), key('space'), { do: 'type', text: ' ' }]) {
        const r = await request({ ...scene, on: name }, [step], null, read);
        assert.deepEqual([r.cards.length, r.ran.filter((x) => x.key !== 'end' && x.key !== 'cmd+right')], [1, []], `${JSON.stringify(step)} ${read} ${r.result}`);
      }
      for (const read of [false, true]) for (const k of ['return', 'space']) await goes({ ...PLAIN, on: name }, [key(k)], read);
      await asks(scene, [{ do: 'focus', id: id(name) }, key('return')], null, true).catch((e) => { if (!/nothing pressed/.test(e.message)) throw e; });
    });
    await it(`${name} in an open dialog`, async () => {
      const d = { web: false, button: { label: name }, focus: null, buttons: [{ label: name }, { label: 'Cancelar' }] };
      await asks({ ...scene, dialog: d }, [key('return')], name);
      await goes({ ...PLAIN, dialog: d, field: 'Nome' }, [key('return')]);
    });
    await it(`${name} after a step that may open another screen`, async () => {
      await asks(PLAIN, [click('Continuar'), click(name)], name);
      await asks(PLAIN, [key('esc'), { do: 'wait', ms: 200 }, click(name)], name);
    });
  }
  await it('Return after a click: on what, nobody knows', async () => { for (const sc of [PAY, PLAIN]) await asks(sc, [click('Continuar'), key('return')]); });
  await it('Return after another key, on Confirmar', async () => {
    const r = await request({ ...PAY, on: 'Confirmar' }, [key('esc'), key('return')]);
    assert.deepEqual([r.cards.length, r.ran.some((x) => x.key === 'return')], [1, false], r.result);
  });
  await it('a form with no money, filled in and confirmed in one go', async () => {
    await goes(PLAIN, [{ do: 'fill', field: 'Escreva aqui', text: 'Ana' }, key('tab'), click('Confirmar')]);
  });
  await it('one yes covers one click', async () => {
    const r = await request(PAY, [click('Confirmar'), click('Aprovar')], 'yes');
    assert.equal(r.cards.length, 2, r.result);
  });
  s.child.kill();
}
try { await Promise.all([part('browser', 'Google Chrome'), part('app', 'Meu Banco')]); } finally { killAll(); model.close(); }
assert.equal(failures.length, 0, `\n- ${failures.join('\n- ')}`);
console.log('maybe-click tests: passed');
process.exit(0);
